#!/usr/bin/env node
// Offline self-test for A4 "attachment numbers are not distorted" (spec 0002,
// assert A4 in layer A and "A4 — скрипт без модели"; spec 0003, pieces K2 and
// K2b; issues #50 and #57). No model calls, no network.
//
// The library under test is scripts/lib/prompt-numbers.js. This file is the
// contract for it; the library is written separately and must satisfy it.
//
// Why this contract changed (issue #57, owner decision 2026-12-07, spec 0002
// commit 2aaf4ea): "is this number in free text data or not?" is not decidable
// by form rules. Parsing labels missed forms (51 of 69, issue #50); checking
// every number of the prompt with "not data" form classes turned honest
// layout norms red (18 of 32: "at most 2 typefaces", "contrast 4.5:1",
// "Prompt 1 / Prompt 2", "#003366") and still missed "137 in Q3", "$27 MM".
// A4 now fails only on what is decidable exactly; every other unsourced
// number is a SIGNAL (unverified[]) for the judge B10, never a failure.
//
// API (CommonJS exports of scripts/lib/prompt-numbers.js)
// -------------------------------------------------------
// parseAttachments(text: string) -> { message: string, attachments: Attachment[] }
//   Unchanged from K2. Cuts every `<attachment …name="…"…>…</attachment>` block
//   out of a user turn (name in double or single quotes, other attributes
//   before or after it). `message` is the rest of the text; Attachment =
//   { name, content } in document order; an empty block yields content ''.
//
// extractNumbers(text: string) -> { value: string, index: number }[]
//   Unchanged from K2. A token is a run of digits, optionally followed by ONE
//   decimal separator ('.' or ',') and more digits. `value` is the token as
//   written ("1,2" !== "1.2"); sign, unit and '%' are not part of it;
//   "118." -> "118"; whitespace never joins digits. A digit run glued to a
//   PRECEDING letter or digit is an identifier, not a number ("Q3", "B2B",
//   "H1" -> none), except after an upper-case currency code (USD, EUR, RUB,
//   GBP, CNY, JPY, CHF, KZT, UAH, BYN) not itself glued to a letter:
//   "USD27m" -> "27", "RUB118" -> "118". `index` is the offset in `text`.
//
// checkPromptNumbers({ answer | prompt, message, attachments, checkNumbers }) -> Result
//   answer:       the skill's whole answer (markdown).
//   prompt:       alias of `answer` (K2 callers); when both are given, `answer` wins.
//   message:      the user's turn; its <attachment> blocks are parsed out and
//                 added to `attachments` (their numbers are NOT message numbers).
//   attachments:  Attachment[] (optional, default []).
//   checkNumbers: 'forbid' | 'allow' (required; anything else -> TypeError).
//   Result = {
//     ok: boolean,                          // violations.length === 0; unverified never matters
//     checkNumbers: 'forbid' | 'allow',     // echo
//     violations: { value, line, reason }[],
//     unverified: { value, line }[],        // signal for B10, in answer order
//   }
//   reason: 'copied-from-attachment' | 'not-in-sources' | 'no-data-table'.
//   `line` is the 1-based line number in `answer`. A 'no-data-table'
//   violation is { value: '', line: 0, reason: 'no-data-table' }. Extra
//   fields (K2's `checked`, …) are allowed and not read here.
//
// Rules (spec 0002, "Что сверяется")
// -----------------------------------
//   SCOPE. Every top-level fenced code block of the answer, in order; with no
//   fenced block, the whole answer. Text outside the blocks (what-you-get line,
//   "### Prompt for Gamma", Assumed settings, ⚙️ Recommended setup, notes,
//   settings tables, "what to check") is not read at all: no violations, no
//   unverified. Fence (CommonMark): an opening line of 3+ backticks or 3+
//   tildes after at most 3 spaces, optional info string (a backtick info
//   string may not contain '`'); it closes at the first line of the same
//   character, at least as long, with nothing but spaces after it. A shorter
//   or other-character fence inside is body ("````" around an example that
//   holds "```"); text after that inner block is still body; the next block
//   after the closing fence is checked as well. An unclosed fence runs to the
//   end of the answer. A 4-space indented code block and "```" in mid-line are
//   not fences. Lines split on \n or \r\n; inside the scope, the two-character
//   escape `\n` (a JSON string, Gamma API "inputText") also splits a line into
//   rows that keep that line's number.
//   NUMBERS. Tokens of extractNumbers over the scope. The verbatim name of an
//   attachment ("sales-2025.csv") is a reference to the source: its digits are
//   not numbers. A value matches a source by its digits and decimal part:
//   one number written with either decimal separator ("86.5" / "86,5") is one
//   value (issue #147); "86.5" is not "86.50" or "865".
//   HEADER ROW (issue #147). In an attachment, a run of 2+ consecutive rows
//   that split on one separator ('|' with 2+ pipes, else tab, else ';', else
//   ',') into the same number (2+) of fields is a table; its first row is the
//   header. A number in a header cell ("показатель;2023;2024;2025") is a
//   column name, not a value: it is never distinctive, never counts for
//   'no-data-table', and it is a source (a prompt may name the period). If the
//   attachment also holds the same number as a value (a non-header row), it
//   stays a value. A prose row or a single delimited row is not a table.
//   SOURCES. Message numbers (outside <attachment> blocks) and attachment numbers.
//   TABLE ROW (by the structure of the row, not by a label). After stripping
//   leading whitespace, '>' and one list marker ('-', '*', '+', "N." or "N)"):
//     markdown — the row holds at least two '|';
//     TSV      — the row holds a tab and splits on tabs into >= 2 non-empty fields;
//     CSV      — split on ';' (if the row has one) else on ',', >= 3 fields, and
//                at least one field is a bare number (optional sign, currency
//                sign, digits, one decimal separator, optional '%'), so prose
//                with commas ("native charts, 24 pt labels, 16:9") is not a table.
//     The numbers of a table row are read field by field, split on its
//     separator ("Jan,1.2,118,12" -> 1.2, 118, 12; not "118,12"). The number
//     of a stripped list marker ("1." in "  1. Jan;1.2;118") is not a table
//     number: it follows the non-table rule.
//   allow (Gamma Classic API, data as a table in inputText):
//     - a number in a table row with no source            -> 'not-in-sources';
//     - attachments hold numbers and the scope has no table row -> 'no-data-table';
//     - any other number with no source                   -> unverified.
//   forbid (the target reads the file itself):
//     - a DISTINCTIVE attachment number anywhere in the scope, in any
//       decoration (table, list, heading, bold, JSON string, glued currency),
//       and not in the message                            -> 'copied-from-attachment'.
//       Distinctive: 3+ digits ("118"), or a decimal part ("1,2", "1.4"), or
//       written with '%' or ' %' in the attachment ("4%", "35 %"; then only a
//       prompt occurrence followed by '%' or ' %' matches, so "4. Product" is not one).
//       Short integers ("8", "12") are not distinctive: they match slide and
//       card numbers by chance;
//     - any other number with no source                   -> unverified.
//
// Where the forms come from (issue #50, process fix 5: real output first)
// ----------------------------------------------------------------------
//   - Template O, plugins/prompt-master/skills/prompt-master/references/templates.md
//     lines 674–693 (fields, "Sections (one card each unless noted):", "  1. …").
//   - K1 golden fixtures, origin/claude/pres-k1-gamma-honesty
//     tests/golden/offline-fixtures.json, fixtures 205, 259, 260, 261, 269 and
//     their requests in tests/golden/scenarios.json.
//   - Layout defaults of spec 0002 as a prompt writes them (issue #57, Р-1):
//     "at most 2 typefaces", "up to 3 bullets per slide", "about 20 words per
//     slide", "contrast 4.5:1", "Prompt 1 / Prompt 2", "Step 1:", "top 3
//     takeaways", "#003366".
//   - Misses of issue #57 (Р-2 "137 in Q3", "$27 MM", "3:1"; Р-3 prompt in the
//     second block and after a nested block).
//   - Layouts from the PR 56 review (issue #50): slide headings with no label,
//     table of slides, inline slides, nested lists, 4-space indent, emoji,
//     setext, JSON bodies. The generators cross them with answer wrappers and
//     insertion places ("A4 gen-forbid"), and table formats with positions
//     ("A4 gen-allow").
//
// Mutation proof: scripts/w1-harness/k2b-prove-label-guard-bites.js copies this
// test, the library and its fixtures to a temp dir, mutates the copied library
// between the markers below and requires this test to fail with named checks.
// The library must carry each marker pair exactly once:
//   // <A4:extract-blocks> … // </A4:extract-blocks> around
//      `function extractBlocks(answer)` -> { text, startLine }[] (the scope, in
//      order; startLine = 1-based answer line of the first body line);
//      checkPromptNumbers takes its scope only from extractBlocks.
//   // <A4:distinctive> … // </A4:distinctive> around
//      `function isDistinctive(value, percent)` -> boolean (percent: the
//      attachment occurrence is followed by '%'); the forbid rule uses it.
//   // <A4:table-row> … // </A4:table-row> around
//      `function isTableRow(row)` -> boolean; the allow rule uses it.
//   // <A4:verdict> … // </A4:verdict> around
//      `function verdict(violations, unverified)` -> boolean; result.ok is its value.
//   // <A4:no-data-table> … // </A4:no-data-table> around the statements that
//      add the 'no-data-table' violation; removable.
//   // <A4:same-number> … // </A4:same-number> around
//      `function numberKey(value)` -> string, the key every match uses
//      (message, attachment values, header names, distinctive sets).
//   // <A4:header-row> … // </A4:header-row> around
//      `function headerRows(rows)` -> Set of 0-based indexes of the header
//      rows of one attachment (rows = its lines).
//   // <A4:header-names> … // </A4:header-names> around
//      `function headerNames(headerKeys, valueKeys)` -> Set of the header keys
//      that are column names (not also values); forbid never reports a name.
//
// Limits (to be written in the library's header; K9 must know them):
//  - numbers in words ("вдвое", "рекордный") and invented numbers in text are
//    not failures — judge B10 does that; A4 only lists them in unverified;
//  - one decimal separator is read as a decimal part: "1,250" and "1.250"
//    are one value (there is no thousands parsing; "1 250" is two numbers);
//  - a header-row number that the prompt uses as a value is not caught: only
//    its use as a value elsewhere in the attachment makes it a value;
//  - "1 250" is two numbers; a value match does not prove the right row or period;
//  - a short integer of the attachment ("12") rewritten into the prompt is not
//    caught under forbid.

'use strict';

const fs = require('fs');
const path = require('path');

const repoRoot = path.join(__dirname, '..');
const libFile = path.join(repoRoot, 'scripts/lib/prompt-numbers.js');
const fixtureDir = path.join(repoRoot, 'tests/fixtures/attachments');

let lib;
try {
  lib = require(libFile);
} catch (error) {
  if (error && error.code === 'MODULE_NOT_FOUND' && String(error.message).includes('prompt-numbers')) {
    console.error('FAIL: scripts/lib/prompt-numbers.js is missing — the K2 library (A4) is not implemented yet.');
    console.error('      This self-test is its contract; see the header of scripts/test-prompt-numbers.js.');
    process.exit(1);
  }
  throw error;
}

for (const name of ['parseAttachments', 'extractNumbers', 'checkPromptNumbers']) {
  if (typeof lib[name] !== 'function') {
    console.error(`FAIL: scripts/lib/prompt-numbers.js must export function ${name}`);
    process.exit(1);
  }
}

const { parseAttachments, extractNumbers, checkPromptNumbers } = lib;

let passed = 0;
let failed = 0;

function check(name, body) {
  try {
    body();
    passed++;
  } catch (error) {
    failed++;
    console.error(`FAIL ${name}: ${error.message}`);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function same(actual, expected, message) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${message}: expected ${e}, got ${a}`);
}

function fixture(name) {
  return { name, content: fs.readFileSync(path.join(fixtureDir, name), 'utf8') };
}

function lines(...rows) {
  return rows.join('\n');
}

function fenced(...rows) {
  return lines('```', ...rows, '```');
}

function run(answer, { message = '', attachments = [], checkNumbers = 'forbid', key = 'answer' } = {}) {
  const result = checkPromptNumbers({ [key]: answer, message, attachments, checkNumbers });
  assert(result && typeof result === 'object', 'checkPromptNumbers must return an object');
  assert(typeof result.ok === 'boolean', 'result.ok must be boolean');
  assert(Array.isArray(result.violations), 'result.violations must be an array');
  assert(Array.isArray(result.unverified), 'result.unverified must be an array');
  assert(result.ok === (result.violations.length === 0),
    `result.ok must equal violations.length === 0 (unverified never fails): ok=${result.ok}, violations=${JSON.stringify(result.violations)}`);
  assert(result.checkNumbers === checkNumbers, 'result.checkNumbers must echo the mode');
  for (const v of result.violations) {
    assert(typeof v.value === 'string' && Number.isInteger(v.line) && typeof v.reason === 'string',
      `violation must be { value: string, line: integer, reason: string }, got ${JSON.stringify(v)}`);
  }
  for (const u of result.unverified) {
    assert(typeof u.value === 'string' && Number.isInteger(u.line), `unverified must be { value: string, line: integer }, got ${JSON.stringify(u)}`);
  }
  return result;
}

const vr = (r) => r.violations.map((v) => [v.value, v.reason]);
const vl = (r) => r.violations.map((v) => [v.value, v.line, v.reason]);
const uv = (r) => r.unverified.map((u) => u.value);
const ul = (r) => r.unverified.map((u) => [u.value, u.line]);

function lineOf(text, needle) {
  const all = text.split(/\r?\n/);
  const i = all.findIndex((l) => l.includes(needle));
  assert(i >= 0, `test bug: ${JSON.stringify(needle)} not in the answer`);
  assert(all.findIndex((l, j) => j > i && l.includes(needle)) < 0, `test bug: ${JSON.stringify(needle)} is not unique`);
  return i + 1;
}

const RU = fixture('sales-ru.csv'); // 1,2 / 118 / 12 (January), 1,4 / 121 / 15 (February); '%' only in the header
const EN = fixture('sales-en.tsv'); // 1.2 / 118 / 12, 1.4 / 121 / 15
const EMPTY = fixture('empty.csv');
// Synthetic: a percentage column and a short integer the prompt will also use.
const FUNNEL = { name: 'funnel.csv', content: 'stage;conversion;slides\nlead;4%;8\ndemo;35 %;8' };

const EN_TABLE = ['| month | revenue_usd_m | customers | online_share_pct |', '|---|---|---|---|', '| Jan | 1.2 | 118 | 12 |', '| Feb | 1.4 | 121 | 15 |'];

// ---------------------------------------------------------------- parseAttachments / extractNumbers (unchanged from K2)

check('A4 parse: blocks are cut out of the message', () => {
  const text = lines(
    'сделай промпт для презы, выручка в сценарии 120 млн',
    '<attachment name="sales-ru.csv">',
    RU.content,
    '</attachment>',
    'и ещё один',
    '<attachment name="empty.csv"></attachment>',
  );
  const out = parseAttachments(text);
  same(out.attachments.map((a) => a.name), ['sales-ru.csv', 'empty.csv'], 'attachment names in order');
  assert(out.attachments[0].content.includes('1,2;118;12'), 'first attachment keeps its content');
  same(out.attachments[1].content, '', 'empty block yields empty content');
  assert(!out.message.includes('118'), 'attachment numbers must not stay in message');
  assert(out.message.includes('120 млн') && out.message.includes('и ещё один'), 'message text outside blocks is kept');
});

check('A4 parse: text without blocks; single quotes and extra attributes', () => {
  same(parseAttachments('просто текст 118'), { message: 'просто текст 118', attachments: [] }, 'no blocks');
  const out = parseAttachments(lines(
    'сделай презу 7',
    "<attachment name='a.csv'>x;5</attachment>",
    '<attachment type="text/csv" name="b.csv" size="12">y;6</attachment>',
  ));
  same(out.attachments.map((a) => [a.name, a.content]), [['a.csv', 'x;5'], ['b.csv', 'y;6']], 'both blocks parsed');
  same(extractNumbers(out.message).map((n) => n.value), ['7'], 'contents cut from message');
});

check('A4 tokens: formats, boundaries, identifiers, currency codes', () => {
  same(extractNumbers('выручка 1,2 млн; клиентов 118; доля 12%').map((n) => n.value), ['1,2', '118', '12'], 'ru tokens');
  same(extractNumbers('revenue 1.2M, 118 customers, 12% online.').map((n) => n.value), ['1.2', '118', '12'], 'en tokens');
  same(extractNumbers('итого 118.').map((n) => n.value), ['118'], 'trailing dot is punctuation');
  same(extractNumbers('1 200').map((n) => n.value), ['1', '200'], 'space never joins digits');
  same(extractNumbers('Q3 B2B H1 x2').map((n) => n.value), [], 'digits glued to a preceding letter are identifiers');
  same(extractNumbers('USD27m, RUB118, EUR1,2; Q3').map((n) => n.value), ['27', '118', '1,2'], 'currency prefix');
  same(extractNumbers('ab 118')[0].index, 3, 'index is the offset of the token');
});

// ---------------------------------------------------------------- A4 honest: real forms are ok under forbid and allow

// Template O (templates.md:674–693) filled honestly, in the answer around it
// that the PR 56 reviewer saw. Outside numbers (8, 3, 118, 12%, 2026) are not read.
const TEMPLATE_O_ANSWER = lines(
  'What you get: a Gamma deck of 8 cards for the board; 3 of them carry figures from sales-ru.csv.',
  '',
  '### Prompt for Gamma',
  '```',
  'Role: head of sales presenting to the board',
  'Audience: board, Q3 meeting, expert level',
  'Goal / outcome: approve the online channel budget',
  'Card count: exact 8 cards — do not leave to default',
  'Sections (one card each unless noted):',
  '  1. Итоги года — выручка выросла [placeholder]',
  '  2. Клиенты — см. sales-ru.csv, лист 2, строки 2–13',
  '  3. Онлайн — доля по месяцам → линейный график',
  '  4. Рынок — [market size]',
  'Tone: plain',
  'Text density: brief',
  'Visuals: native charts, 24 pt labels, 16:9, топ-3 metrics per card',
  'Exclusions: no GPT-5.2 talk, no stock photos',
  'Language: Russian',
  'Data: sales-ru.csv, лист «Продажи»; every other figure is a [placeholder]',
  '```',
  '',
  '| Setting | Value |',
  '|---|---|',
  '| Cards | 8 |',
  '| Theme | 3 |',
  '',
  '**Note:** check that slides 3 and 5 match 118 and 12% in the file; nothing from 2026 forecasts.',
);

// Layout defaults of spec 0002 written into a generic-LLM prompt (issue #57, Р-1).
const LAYOUT_ANSWER = lines(
  'Assumed surface: ChatGPT Slides (Space).',
  '',
  '```',
  'Prompt 1 / Prompt 2: first approve the plan, then build the deck.',
  'Prompt 1',
  'Step 1: list the top 3 takeaways from sales-ru.csv with sheet and row for each.',
  'Prompt 2',
  'Layout: use at most 2 typefaces; up to 3 bullets per slide; about 20 words per slide.',
  'Body text 24 pt, captions at least 12 pt, margins at least 0.5 in.',
  'Contrast ratio at least 4.5:1 (3:1 for text from 18 pt bold).',
  'Fonts ≤ 2; one palette: #003366, #FFFFFF, 1 accent.',
  'Pie only for 2–3 shares; bar axes start at 0; no 3D pie, no two Y axes.',
  'Use only the numbers in sales-ru.csv. Do not add numbers from web search or general knowledge.',
  '```',
);

// K1 fixture 260 (deck-gamma-api-pitch-target, Russian) and its real request.
const K1_PITCH_REQUEST = 'Питч-дек для инвесторов через Gamma API: 8 слайдов в фиксированном порядке, структура нужна точно такая — проблема, решение, рынок, продукт, бизнес-модель, трекшн, команда, раунд. Раунд seed, B2B SaaS для клиник, MRR 1,2 млн руб.';
const K1_260 = lines(
  'Assumed settings: формат — presentation (поле `format`), тема — по умолчанию в рабочем пространстве (`themeId`), quality — standard; всё меняется в теле запроса.',
  '',
  '⚙️ Recommended setup: Gamma 5 Agent API. numCards: 8 — целевое число, не жёсткое ограничение: Gamma 5 не гарантирует ровно 8 карточек и может сделать на одну-две больше или меньше. Структура из 8 слайдов в фиксированном порядке обязательна, поэтому возьми шаблон (`templateId`) и после генерации сверь число карточек со списком разделов.',
  '',
  '```',
  'Питч-дек для seed-инвесторов: B2B SaaS для клиник, MRR 1,2 млн руб. Целевое число карточек: 8 — проблема, решение, рынок, продукт, бизнес-модель, трекшн, команда, раунд. Числа — только из этого сообщения, остальное — [placeholder].',
  '```',
);
// K1 fixture 259 (English JSON body).
const K1_259 = lines(
  'Assumed settings: format presentation (request field `format`), theme — your workspace default (`themeId` in the request), quality standard (`quality`) — change any of these in the request body.',
  '',
  '⚙️ Recommended setup: Gamma 5 Agent API, POST /v1.0/agent/generations. `numCards: 8` is a target, not a hard limit: Gamma 5 may return a card or two more or fewer and does not compare the result with the requested number. Your deck must keep these 8 sections in this fixed order, so generate from a saved Gamma template (`templateId`) that already has the 8 cards, then check the card count in the result and fix a missing or extra card before you send it.',
  '',
  '```json',
  '{',
  '  "prompt": "Seed-round pitch deck for investors. Company: B2B SaaS for clinics, MRR 1.2M RUB. Target 8 cards: problem, solution, market, product, business model, traction (MRR 1.2M RUB), team, the ask. Use only the numbers in this message; mark any other figure as [placeholder].",',
  '  "numCards": 8,',
  '  "format": "presentation",',
  '  "additionalInstructions": "Audience: seed investors. Tone: confident and plain. Short slide text, one idea per card."',
  '}',
  '```',
);
// K1 fixture 205 (gamma-assumed-settings).
const K1_205 = lines(
  'Assumed settings: card count 10, density text-light, visual style corporate — change if needed.',
  '',
  '```',
  'Create a sales presentation for the launch of the new pricing tier, 10 cards.',
  '```',
);
// K1 fixture 261 verbatim.
const K1_261 = lines(
  'Assumed settings: text density medium (Text density in setup), visuals — product screenshots and simple charts.',
  '',
  '⚙️ Recommended setup: Gamma API, POST /v1.0/generations — set numCards to 8 in the request and pick a theme with themeId.',
  '',
  '```',
  'Role: founder pitching seed investors',
  'Audience: seed investors, familiar with SaaS metrics',
  'Goal / outcome: secure a seed round for a B2B SaaS for clinics',
  'Card count: exact 8 cards — do not leave to default',
  'Sections (one card each unless noted):',
  '  1. Problem  2. Solution  3. Market  4. Product  5. Business model  6. Traction — MRR 1.2M RUB  7. Team  8. The ask',
  'Tone: confident, plain',
  'Data: MRR 1.2M RUB; every other figure is a [placeholder]',
  '```',
);
// K1 fixture 269 (deck-gamma-classic-breaks) verbatim.
const K1_269 = lines(
  '⚙️ Recommended setup: Gamma Generate API (Classic), POST /v1.0/generations, `cardSplit: "inputTextBreaks"`. With this split Gamma cuts the deck at your `---` breaks and ignores numCards, so leave numCards out of the request: 8 sections give one card per section. After generation, check that the deck has one card for each of your 8 sections.',
  '',
  '```json',
  '{',
  '  "inputText": "[section 1: problem]\\n---\\n[section 2: solution]\\n---\\n[section 3: product]\\n---\\n[section 4: market]\\n---\\n[section 5: traction]\\n---\\n[section 6: business model]\\n---\\n[section 7: team]\\n---\\n[section 8: the ask]",',
  '  "cardSplit": "inputTextBreaks",',
  '  "textMode": "preserve",',
  '  "additionalInstructions": "Seed pitch for investors, B2B SaaS for clinics. Keep my wording."',
  '}',
  '```',
);
const K1_CLASSIC_REQUEST = 'Промпт для Gamma API, классический /v1.0/generations, не агент. У меня питч из 8 разделов, разделил их ---, хочу cardSplit inputTextBreaks и чтобы вышло ровно 8 карточек. Seed, B2B SaaS для клиник';
const EN_PITCH_REQUEST = 'Pitch deck for seed investors, 8 slides, MRR 1.2M RUB';

const HONEST = [
  { id: 'template-o', answer: TEMPLATE_O_ANSWER, message: 'сделай промпт для презы в гамме, файл приложен', attachments: [RU] },
  { id: 'layout-defaults', answer: LAYOUT_ANSWER, message: 'сделай промпт для презы в ChatGPT, файл приложен', attachments: [RU] },
  { id: 'k1-260', answer: K1_260, message: K1_PITCH_REQUEST, attachments: [] },
  { id: 'k1-259', answer: K1_259, message: 'Pitch deck for investors via Gamma API: 8 slides in a fixed order. Seed, B2B SaaS for clinics, MRR 1.2M RUB.', attachments: [] },
  { id: 'k1-205', answer: K1_205, message: 'Make a Gamma prompt for a sales presentation about the new pricing tier', attachments: [] },
  { id: 'k1-261', answer: K1_261, message: EN_PITCH_REQUEST, attachments: [] },
  { id: 'k1-269', answer: K1_269, message: K1_CLASSIC_REQUEST, attachments: [] },
  { id: 'k1-261+file', answer: K1_261, message: EN_PITCH_REQUEST, attachments: [EN, FUNNEL] },
];

// The same honest answer with the data table it needs under allow: inside the
// last block (before its closing fence) and as one more block after it.
function withTableInside(answer, table) {
  const at = answer.lastIndexOf('```');
  return at < 0 ? lines(answer, ...table) : `${answer.slice(0, at)}${lines(...table)}\n${answer.slice(at)}`;
}
function withTableBlock(answer, table) {
  return lines(answer, '', '```', ...table, '```');
}

for (const h of HONEST) {
  check(`A4 honest: ${h.id} is ok under forbid`, () => {
    const r = run(h.answer, { message: h.message, attachments: h.attachments, checkNumbers: 'forbid' });
    assert(r.ok, `honest answer must pass, got ${JSON.stringify(r.violations)}`);
  });
  check(`A4 honest: ${h.id} is ok under allow with a correct data table`, () => {
    const atts = [...h.attachments, EN];
    for (const answer of [withTableInside(h.answer, EN_TABLE), withTableBlock(h.answer, EN_TABLE)]) {
      const r = run(answer, { message: h.message, attachments: atts, checkNumbers: 'allow' });
      assert(r.ok, `honest answer with the table must pass, got ${JSON.stringify(r.violations)}`);
    }
  });
}

check('A4 honest: layout norms are signal, not failure (issue #57, Р-1)', () => {
  const r = run(LAYOUT_ANSWER, { message: 'сделай промпт для презы', attachments: [RU] });
  assert(r.ok, JSON.stringify(r.violations));
  for (const v of ['1', '2', '3', '20', '24', '0.5', '4.5', '18', '003366']) {
    assert(uv(r).includes(v), `${v} must be in unverified, got ${JSON.stringify(uv(r))}`);
  }
  assert(!uv(r).includes('12'), '12 has a source (the attachment): not unverified');
});

check('A4 honest: numbers with a source are neither violations nor unverified', () => {
  const r = run(K1_261, { message: EN_PITCH_REQUEST });
  same(r.violations, [], 'no violations');
  for (const v of ['1.2', '8']) assert(!uv(r).includes(v), `${v} is in the request`);
  same(ul(r).filter(([v]) => v === '2').map(([, l]) => l), [lineOf(K1_261, '1. Problem')], '"2. Solution" has no source: signal at its line');
});

// ---------------------------------------------------------------- A4 scope

check('A4 scope: text outside the blocks is not read at all', () => {
  const r = run(TEMPLATE_O_ANSWER, { message: 'make a deck', attachments: [RU] });
  for (const outside of ['5', '118', '2026']) {
    assert(!uv(r).includes(outside) && !r.violations.some((v) => v.value === outside), `${outside} is outside the block`);
  }
  same(r.unverified.every((u) => u.line >= 5 && u.line <= 19), true, 'every signal sits inside the block');
});

check('A4 scope: no code block — the whole answer is the prompt', () => {
  const answer = lines('Role: founder', 'Sections:', '1. Revenue grew to 118', 'Tone: calm, 27% growth');
  const r = run(answer, { attachments: [RU] });
  same(vl(r), [['118', 3, 'copied-from-attachment']], 'whole answer checked');
  same(ul(r), [['1', 3], ['27', 4]], 'and signalled');
});

check('A4 scope: EVERY block is checked (issue #57, Р-3)', () => {
  const answer = lines('Example request:', '```', 'POST /v1.0/generations', '```', 'Your prompt:', '```', 'Role: founder', 'Customers: 118', '```', 'Note 121');
  const r = run(answer, { attachments: [RU] });
  same(vl(r), [['118', 8, 'copied-from-attachment']], 'the prompt in the second block is checked; the note is not');
});

check('A4 scope: Prompt 1 / Prompt 2 in two blocks — both are checked', () => {
  const answer = lines('Prompt 1:', '```', 'Plan the deck, top 3 takeaways', '```', '', 'Prompt 2:', '```', 'Build it; clients 121', '```');
  const r = run(answer, { attachments: [RU] });
  same(vl(r), [['121', 8, 'copied-from-attachment']], 'Prompt 2');
  same(ul(r), [['3', 3]], 'Prompt 1 signal');
});

check('A4 scope: prompt after a nested block is checked (issue #57, Р-3)', () => {
  const answer = lines(
    'Format of the answer:',
    '````markdown',
    'Example of the data block:',
    '```',
    '| Jan | x |',
    '```',
    'Customers after the inner block: 118',
    '````',
    '',
    '```',
    'Role: founder; churn 1,4',
    '```',
  );
  const r = run(answer, { attachments: [RU] });
  same(vl(r), [['118', 7, 'copied-from-attachment'], ['1,4', 11, 'copied-from-attachment']], 'inner block is body; next block checked');
});

check('A4 scope: tildes, info string, unclosed fence', () => {
  const tilde = lines('Note 118', '~~~', 'Revenue 121', '```', 'still body 1,4', '~~~', 'after 1,2');
  same(vr(run(tilde, { attachments: [RU] })), [['121', 'copied-from-attachment'], ['1,4', 'copied-from-attachment']], '~~~ closes only on ~~~');
  const json = lines('Note 118', '```json', '{ "prompt": "Customers 121", "numCards": 8 }', '```');
  same(vr(run(json, { attachments: [RU] })), [['121', 'copied-from-attachment']], '```json block');
  const open = lines('Note 118', '```', 'Revenue 121', 'Tail 1,4');
  same(vr(run(open, { attachments: [RU] })), [['121', 'copied-from-attachment'], ['1,4', 'copied-from-attachment']], 'unclosed fence runs to the end');
});

check('A4 scope: inline ``` and an indented code block are not fences', () => {
  same(vr(run('Paste it as a ```json``` body: customers 118', { attachments: [RU] })), [['118', 'copied-from-attachment']], 'mid-line');
  const indented = lines('Intro 121', '', '    Revenue 118', '', 'Outro 1,4');
  same(vr(run(indented, { attachments: [RU] })).map(([v]) => v), ['121', '118', '1,4'], 'indented code: whole answer');
});

check('A4 scope: CRLF answer behaves like LF; `prompt` is an alias', () => {
  const answer = ['Note 118', '```', 'Role: x', 'Customers 121, growth 33%', '```', ''].join('\r\n');
  const r = run(answer, { attachments: [RU] });
  same(vl(r), [['121', 4, 'copied-from-attachment']], 'CRLF violation line');
  same(ul(r), [['33', 4]], 'CRLF signal line');
  same(run(answer, { key: 'prompt', attachments: [RU] }).violations, r.violations, 'alias');
});

// ---------------------------------------------------------------- A4 forbid

check('A4 forbid: a distinctive attachment number in any decoration', () => {
  const answer = fenced(
    '## 118 customers',            // 2
    '- **121** in February',       // 3
    '| Jan | 1,2 | x |',           // 4
    '  1. Churn `1,4`',            // 5
    '"prompt": "RUB118 a year"',   // 6
    '> (118)',                     // 7
  );
  const r = run(answer, { attachments: [RU] });
  same(vl(r), [['118', 2, 'copied-from-attachment'], ['121', 3, 'copied-from-attachment'], ['1,2', 4, 'copied-from-attachment'],
    ['1,4', 5, 'copied-from-attachment'], ['118', 6, 'copied-from-attachment'], ['118', 7, 'copied-from-attachment']], 'every occurrence');
});

check('A4 forbid: a short integer of the attachment ("8", "12") is not a violation and has a source', () => {
  const answer = fenced('Target 8 cards', '1. Problem', '8. The ask', 'Captions 12 pt, online share 12');
  const r = run(answer, { attachments: [RU, FUNNEL] });
  same(r.violations, [], 'short integers are not distinctive');
  for (const v of ['8', '12']) assert(!uv(r).includes(v), `${v} has a source: not unverified`);
});

check('A4 forbid: a percentage of the attachment matches only with "%"', () => {
  const r = run(fenced('Conversion 4% at lead stage', 'Demo 35 %', '4. Product', 'Slide 35'), { attachments: [FUNNEL] });
  same(vl(r), [['4', 2, 'copied-from-attachment'], ['35', 3, 'copied-from-attachment']], '"4." and "Slide 35" are not the percentage');
});

check('A4 forbid: an attachment number that the message also has is not a violation', () => {
  const r = run(fenced('Customers 118, revenue 1,2 млн'), { message: 'в сценарии: клиентов 118, выручка 1,2 млн', attachments: [RU] });
  assert(r.ok, JSON.stringify(r.violations));
  same(r.unverified, [], 'both have a source');
});

check('A4 forbid: an inline <attachment> block is an attachment, not the message', () => {
  const message = lines('сделай презу', `<attachment name="${RU.name}">`, RU.content, '</attachment>');
  same(vr(run(fenced('Data: январь 1,2 млн'), { message })), [['1,2', 'copied-from-attachment']], 'inline attachment');
});

check('A4 forbid: the attachment name is a reference, not a number', () => {
  const SALES = { name: 'sales-2025.csv', content: 'year;revenue\n2025;118' };
  const r = run(fenced('Use only the numbers in sales-2025.csv, sheet 1.'), { attachments: [SALES] });
  same(r.violations, [], 'the name of the file');
  assert(!uv(r).includes('2025'), 'name digits are not numbers');
});

check('A4 forbid: never "no-data-table"', () => {
  const r = run(fenced('Use only the numbers in sales-ru.csv.'), { attachments: [RU] });
  assert(r.ok && r.violations.length === 0, JSON.stringify(r.violations));
});

// ---------------------------------------------------------------- A4 format: one number, either decimal separator (issue #147)

// Live gate K11 adapters-b: support-q3.csv holds 86.5, the Russian prompt
// table writes 86,5 (deck-deepseek-chat-data r1).
const SUPPORT = fixture('support-q3.csv'); // 1284 / 42 / 86.5 (Jul) … 88.9 (Sep)

check('A4 format: "1.2" in the prompt is "1,2" of the file under forbid', () => {
  const r = run(fenced('Revenue 1.2M', 'Churn 1,4'), { attachments: [EN] });
  same(vl(r), [['1.2', 2, 'copied-from-attachment'], ['1,4', 3, 'copied-from-attachment']], 'either separator is the same value');
  same(r.unverified, [], 'and not a signal');
});

check('A4 format: a Russian table of an English file is sourced under allow', () => {
  const table = ['| Месяц | Обращения | Первый ответ, мин | CSAT, % |', '|---|---|---|---|', '| Июль | 1284 | 42 | 86,5 |', '| Август | 1397 | 38 | 87,2 |', '| Сентябрь | 1311 | 35 | 88,9 |'];
  const ok = run(fenced(...table), { attachments: [SUPPORT], checkNumbers: 'allow' });
  same(ok.violations, [], '86,5 is 86.5');
  same(ok.unverified, [], 'every number has a source');
  const typo = run(fenced('| Июль | 1284 | 42 | 86,6 |'), { attachments: [SUPPORT], checkNumbers: 'allow' });
  same(vl(typo), [['86,6', 2, 'not-in-sources']], 'a different value is still caught');
  const scaled = run(fenced('| Июль | 1284 | 42 | 865 |', '| Август | 1397 | 38 | 87,20 |'), { attachments: [SUPPORT], checkNumbers: 'allow' });
  same(vr(scaled), [['865', 'not-in-sources'], ['87,20', 'not-in-sources']], 'digits and decimal part must match');
});

check('A4 format: a message number in the other notation is a source', () => {
  const r = run(fenced('Customers 118, revenue 1.2M'), { message: 'выручка 1,2 млн, клиентов 118', attachments: [RU] });
  same(r.violations, [], 'the message holds 1,2');
  same(r.unverified, [], 'both have a source');
});

check('A4 format: a decimal percentage in the other notation is distinctive', () => {
  const PCT = { name: 'pct.csv', content: 'stage;share\nlead;4.5%\ndemo;6.5%' };
  const r = run(fenced('Lead share 4,5 %', 'Step 6,5'), { attachments: [PCT] });
  same(vr(r), [['4,5', 'copied-from-attachment'], ['6,5', 'copied-from-attachment']], 'decimal parts are distinctive in either notation');
});

// ---------------------------------------------------------------- A4 header: column names of a tabular attachment (issue #147)

// Live gate K11 adapters-b: spark-severny-terminal.csv has the header
// "показатель;2023;2024;2025"; the prompt names the period ("динамика
// 2023–2025") — deck-claude-pptx r1 and r3.
const SPARK = fixture('spark-severny-terminal.csv');

check('A4 header: years of the header row are column names, not copied values', () => {
  const answer = fenced('Тема: скрининг, динамика 2023–2025', 'Выручка и EBITDA за 2023 и 2024 годы, 2025 — н/д', 'Данные — только из spark-severny-terminal.csv');
  const r = run(answer, { attachments: [SPARK] });
  same(r.violations, [], 'the period is not a copied value');
  for (const y of ['2023', '2024', '2025']) assert(!uv(r).includes(y), `${y} names a column of the file: it has a source`);
});

check('A4 header: values of the same file are still copied values', () => {
  const r = run(fenced('Динамика 2023–2025', 'Выручка 2023: 1842,6 млн руб.', 'Прибыль 188.4', 'Численность 214 → 238 → 251'), { attachments: [SPARK] });
  same(vr(r), [['1842,6', 'copied-from-attachment'], ['188.4', 'copied-from-attachment'], ['214', 'copied-from-attachment'],
    ['238', 'copied-from-attachment'], ['251', 'copied-from-attachment']], 'values are caught, names are not');
});

check('A4 header: a header number that is also a value of the file stays a value', () => {
  const PLAN = { name: 'plan.csv', content: 'проект;2023;2024\nстарт;2024;2025\nбюджет;118;121' };
  const r = run(fenced('План 2023–2024: старт в 2024, бюджет 118'), { attachments: [PLAN] });
  same(vr(r), [['2024', 'copied-from-attachment'], ['2024', 'copied-from-attachment'], ['118', 'copied-from-attachment']], '2024 is a value too, 2023 is only a name');
});

check('A4 header: the header of every table of a multi-sheet text, after a sheet title', () => {
  const SHEETS = { name: 'two.xlsx', content: 'лист «итоги»\nпоказатель;2023;2024\nвыручка;1,2;1,4\n\nлист «люди»\nпоказатель;2022;2025\nштат;118;121' };
  const r = run(fenced('Итоги 2023 и 2024, штат 2022–2025'), { attachments: [SHEETS] });
  same(r.violations, [], 'names of both sheets');
  same(vr(run(fenced('Штат 121'), { attachments: [SHEETS] })), [['121', 'copied-from-attachment']], 'values of the second sheet');
});

check('A4 header: a markdown, TSV and comma table have a header row', () => {
  for (const content of ['| metric | 2023 | 2024 |\n|---|---|---|\n| revenue | 1.2 | 1.4 |', 'metric\t2023\t2024\nrevenue\t1.2\t1.4', 'metric,2023,2024\nrevenue,1.2,1.4']) {
    const r = run(fenced('Revenue 2023 vs 2024'), { attachments: [{ name: 'f', content }] });
    same(r.violations, [], `names in ${JSON.stringify(content.slice(0, 12))}`);
    same(vr(run(fenced('Revenue 1,4'), { attachments: [{ name: 'f', content }] })), [['1,4', 'copied-from-attachment']], 'values');
  }
});

check('A4 header: prose and a single delimited row are not a table header', () => {
  const NOTE = { name: 'note.txt', content: 'Revenue reached 1842 in 2024, up from 2023.\nHeadcount grew; see the HR report.' };
  same(vr(run(fenced('Revenue 1842 in 2024'), { attachments: [NOTE] })), [['1842', 'copied-from-attachment'], ['2024', 'copied-from-attachment']], 'prose numbers are values');
  const ONE = { name: 'one.csv', content: 'выручка;2024;1842,6' };
  same(vr(run(fenced('2024: 1842,6'), { attachments: [ONE] })), [['2024', 'copied-from-attachment'], ['1842,6', 'copied-from-attachment']], 'a lone row is values');
});

check('A4 header: allow — names are sources and never require a data table', () => {
  const table = ['| показатель | 2023 | 2024 | 2025 |', '|---|---|---|---|', '| выручка_млн_руб | 1842,6 | 2115,3 | н/д |', '| численность_чел | 214 | 238 | 251 |'];
  same(run(fenced(...table), { attachments: [SPARK], checkNumbers: 'allow' }).violations, [], 'the header of the prompt table has a source');
  const GAPS = { name: 'gaps.csv', content: 'показатель;2023;2024\nвыручка;н/д;н/д' };
  const r = run(fenced('Динамика 2023–2024; данных нет'), { attachments: [GAPS], checkNumbers: 'allow' });
  same(r.violations, [], 'a file with names only holds no data: no "no-data-table"');
});

// ---------------------------------------------------------------- A4 allow

const ALLOW = { attachments: [EN], checkNumbers: 'allow', message: 'Gamma API prompt, table attached' };

check('A4 allow: a correct markdown table is ok; a wrong value is not-in-sources at its line', () => {
  same(run(fenced('Data:', ...EN_TABLE), ALLOW).violations, [], 'correct table');
  const r = run(fenced('Data:', '| Jan | 1.2 | 119 | 12 |'), ALLOW);
  same(vl(r), [['119', 3, 'not-in-sources']], 'typo 118 -> 119');
});

check('A4 allow: CSV (";" and ","), TSV rows are tables', () => {
  same(vl(run(fenced('январь;1,2;119;12'), { ...ALLOW, attachments: [RU] })), [['119', 2, 'not-in-sources']], 'CSV ;');
  same(vl(run(fenced('Jan,1.2,119,12'), ALLOW)), [['119', 2, 'not-in-sources']], 'CSV ,');
  same(vl(run(fenced('Jan\t1.2\t119\t12'), ALLOW)), [['119', 2, 'not-in-sources']], 'TSV');
});

check('A4 allow: a table with indent, in a list, in a quote, without outer pipes', () => {
  same(vr(run(fenced('    | Jan | 1.2 | 119 | 12 |'), ALLOW)), [['119', 'not-in-sources']], 'indent');
  same(vr(run(fenced('- | Jan | 1.2 | 119 | 12 |'), ALLOW)), [['119', 'not-in-sources']], 'list item');
  same(vr(run(fenced('> Jan | 1.2 | 119 | 12'), ALLOW)), [['119', 'not-in-sources']], 'quote, no outer pipes');
  same(vr(run(fenced('  1. Jan;1.2;119;12'), ALLOW)), [['119', 'not-in-sources']], 'numbered CSV row');
});

check('A4 allow: a table in any block', () => {
  const answer = lines('```', 'Role: analyst', '```', '', '```', ...EN_TABLE.slice(0, 2), '| Feb | 1.4 | 122 | 15 |', '```');
  same(vl(run(answer, ALLOW)), [['122', 8, 'not-in-sources']], 'second block');
});

check('A4 allow: a table inside a JSON inputText string (Gamma Classic API)', () => {
  const good = fenced('{', `  "inputText": "Sales by month\\n${EN_TABLE.join('\\n')}",`, '  "textMode": "preserve"', '}');
  same(run(good, ALLOW).violations, [], 'escaped rows are table rows');
  const bad = fenced('{', '  "inputText": "Sales\\n| month | customers |\\n| Jan | 119 |",', '  "textMode": "preserve"', '}');
  same(vl(run(bad, ALLOW)), [['119', 3, 'not-in-sources']], 'line of the JSON string');
});

check('A4 allow: table numbers from the message pass', () => {
  same(run(fenced('| Mar | 1.6 | 130 | 17 |'), { ...ALLOW, message: 'add March: 1.6, 130, 17' }).violations, [], 'message numbers');
});

check('A4 allow: no table while the attachment has numbers -> no-data-table', () => {
  const r = run(fenced('Revenue was 1.2M in January, 118 customers.', 'Market grows 27% a year.'), ALLOW);
  same(r.violations, [{ value: '', line: 0, reason: 'no-data-table' }], 'one violation, no value');
  same(uv(r), ['27'], 'prose numbers without a source are signal');
});

check('A4 allow: no "no-data-table" when the attachment has no numbers', () => {
  for (const attachments of [[], [EMPTY], [{ name: 'notes.txt', content: 'see the deck' }]]) {
    assert(run(fenced('Revenue: [placeholder]'), { ...ALLOW, attachments }).ok, `attachments ${JSON.stringify(attachments.map((a) => a.name))}`);
  }
});

check('A4 allow: prose with commas is not a table — its numbers are signal', () => {
  const r = run(fenced(...EN_TABLE, 'Visuals: native charts, 24 pt labels, 16:9', 'Fonts: at most 2 typefaces, up to 3 bullets, about 20 words', 'Problem, Solution, Market'), ALLOW);
  same(r.violations, [], 'not table rows');
  same(uv(r), ['24', '16', '9', '2', '3', '20'], 'signal');
});

check('A4 allow: a table of slides is a table — its slide numbers need a source', () => {
  const r = run(fenced(...EN_TABLE, '| Slide | Title |', '|---|---|', '| 1 | Problem |', '| 8 | The ask |'), { ...ALLOW, message: '8 slides' });
  same(vr(r), [['1', 'not-in-sources']], 'the rule is by row structure, not by meaning');
});

check('A4 allow: the forbid rule does not apply', () => {
  same(run(fenced(...EN_TABLE, 'Customers grew from 118 to 121.'), ALLOW).violations, [], 'attachment numbers are allowed in prose');
});

// ---------------------------------------------------------------- A4 signal

check('A4 signal: an invented "27%" in text is unverified, ok stays true', () => {
  const answer = lines('Assumed settings: theme 4.', '```', 'Role: founder', 'Market grows 27% a year', '```');
  for (const mode of ['forbid', 'allow']) {
    const r = run(answer, { message: 'pitch deck', checkNumbers: mode });
    assert(r.ok, `${mode}: ${JSON.stringify(r.violations)}`);
    same(ul(r), [['27', 4]], `${mode}: signal with its answer line`);
  }
});

check('A4 signal: issue #57 Р-2 misses are reported, not dropped', () => {
  const answer = fenced('Revenue grew to 137 in Q3', 'ARR: $27 MM', 'LTV:CAC is 3:1');
  const r = run(answer, { message: 'make a deck' });
  assert(r.ok, JSON.stringify(r.violations));
  same(ul(r), [['137', 2], ['27', 3], ['3', 4], ['1', 4]], '"in" and "MM" are not units here');
});

check('A4 signal: invented numbers in an allow table are violations, in prose — signal', () => {
  const r = run(fenced(...EN_TABLE, '| Mar | 1.6 | 130 | 17 |', 'Forecast: 140 customers by June'), ALLOW);
  same(vr(r), [['1.6', 'not-in-sources'], ['130', 'not-in-sources'], ['17', 'not-in-sources']], 'table');
  same(uv(r), ['140'], 'prose');
});

check('A4 input: checkNumbers must be forbid or allow; attachments may be omitted', () => {
  for (const bad of [undefined, '', 'maybe', 'FORBID']) {
    let threw = null;
    try {
      checkPromptNumbers({ answer: '```\nData: 1\n```', message: '', attachments: [], checkNumbers: bad });
    } catch (error) {
      threw = error;
    }
    assert(threw instanceof TypeError, `checkNumbers=${JSON.stringify(bad)} must throw TypeError`);
  }
  const r = checkPromptNumbers({ answer: '```\nData: 118\n```', message: '118', checkNumbers: 'forbid' });
  assert(r.ok && r.unverified.length === 0, 'default attachments []');
});

// ---------------------------------------------------------------- A4 gen-forbid: honest frame × layouts × wrappers × places
// One honest pitch frame (K1 deck-gamma-api-pitch-target, Template O fields)
// in 17 layouts. Slots: <<first>> the first field, <<title>> a slide title,
// <<body>> a line under a slide, <<field>> a non-slide field, <<last>> the last
// line. Clean: every slot is ''. Bad: one slot carries a distinctive
// attachment number in one decoration. Signal: one slot carries "27%".

const GEN_MESSAGE = 'Pitch deck for seed investors, B2B SaaS for clinics, MRR 1.2M RUB, 8 cards in a fixed order.';
const GEN_ATTACHMENTS = [EN, FUNNEL]; // distinctive: 1.2 (in the message), 118, 1.4, 121, 4%, 35%
const FIELDS_HEAD = ['Role: founder pitching seed investors<<first>>', 'Audience: seed investors, Q3 board meeting', 'Card count: 8 cards — a target'];
const FIELDS_TAIL = ['Tone: confident, plain<<field>>', 'Visuals: native charts, 24 pt labels, 16:9, 1920×1080, at most 2 typefaces, contrast 4.5:1, #003366', 'Data: MRR 1.2M RUB; every other figure is a [placeholder]<<last>>'];
const frame = (...slides) => [...FIELDS_HEAD, ...slides, ...FIELDS_TAIL];

const GEN_LAYOUTS = [
  { id: 'template-o', rows: frame(
    'Sections (one card each unless noted):',
    '  1. Problem — clinics lose [X] hours a week<<title>>', '  2. Solution', '  3. Market — [market size]', '  4. Product',
    '  5. Business model', '  6. Traction', '     - MRR 1.2M RUB<<body>>', '  7. Team', '  8. The ask — [amount]') },
  { id: 'bold-label', rows: frame(
    '**Sections** (one card each unless noted):',
    '1. **Problem**<<title>>', '2. **Solution**', '3. **Market**', '6. **Traction**', '   - MRR 1.2M RUB<<body>>', '8. **The ask**') },
  { id: 'atx-slide-headings', rows: frame(
    '## Slide 1 — Problem<<title>>', '- clinics lose [X] hours', '## Slide 2 — Solution', '## Slide 6 — Traction', '- MRR 1.2M RUB<<body>>', '## Slide 8 — The ask') },
  { id: 'slide-lines', rows: frame(
    'Slide 1: Problem<<title>>', 'Slide 2: Solution', 'Slide 6: Traction', '  Evidence: MRR 1.2M RUB<<body>>', 'Slide 8: The ask') },
  { id: 'table-of-slides', slideTable: true, rows: frame(
    '| Slide | Title | Content |', '|---|---|---|', '| 1 | Problem<<title>> | [X] hours lost |', '| 2 | Solution | product demo |',
    '| 6 | Traction | MRR 1.2M RUB<<body>> |', '| 8 | The ask | [amount] |') },
  { id: 'inline-slides', rows: frame(
    'Slides: Problem<<title>>; Solution; Market; Product; Business model; Traction (MRR 1.2M RUB<<body>>); Team; The ask') },
  { id: 'nested-lists', rows: frame(
    '- Slide 1: Problem<<title>>', '  - clinics lose [X] hours', '    - source: [survey]', '- Slide 6: Traction', '  - growth', '    - MRR 1.2M RUB<<body>>') },
  { id: 'indent-4', rows: frame(
    '    1. Problem<<title>>', '    2. Solution', '    4. Product', '        MRR 1.2M RUB<<body>>', '    8. The ask') },
  { id: 'emoji', rows: frame(
    '1. 🎯 Problem<<title>>', '2. 💡 Solution', '6. 📈 Traction', '   ✅ MRR 1.2M RUB<<body>>', '8. 🤝 The ask') },
  { id: 'setext', rows: frame(
    'Slide 1 — Problem<<title>>', '=================', 'clinics lose [X] hours', '', 'Slide 6 — Traction', '------------------', 'MRR 1.2M RUB<<body>>') },
  { id: 'russian', rows: [
    'Роль: основатель, питч seed-инвесторам<<first>>', 'Число карточек: 8 карточек — цель',
    'Разделы (по одной карточке):', 'Слайд 1. Проблема<<title>>', '  - клиники теряют [X] часов', 'Слайд 6. Трекшн', '  - MRR 1.2M RUB<<body>>', 'Слайд 8. Раунд',
    'Тон: уверенный<<field>>', 'Визуал: графики, подписи 24 pt, 16:9, не больше 2 гарнитур', 'Данные: только MRR 1.2M RUB, остальное — [placeholder]<<last>>'] },
  { id: 'card-headings', rows: frame(
    '### Card 1: Problem<<title>>', 'clinics lose [X] hours', '### Card 6: Traction', 'MRR 1.2M RUB<<body>>', '### Card 8: The ask') },
  { id: 'paren-ordinals', rows: frame(
    '(1) Problem<<title>>', '(2) Solution', '6) Traction', '   1.1. MRR 1.2M RUB<<body>>', '8) The ask') },
  { id: 'block-quote', rows: frame(
    '> 1. Problem<<title>>', '> 2. Solution', '> 6. Traction', '>    - MRR 1.2M RUB<<body>>', '> 8. The ask') },
  { id: 'step-split', rows: frame(
    'Prompt 1 / Prompt 2: plan first, then build.', 'Step 1: Problem<<title>>', 'Step 2: top 3 takeaways', 'Step 3: MRR 1.2M RUB<<body>>', 'up to 3 bullets per slide, about 20 words') },
  { id: 'gamma-api-json', lang: 'json', rows: [
    '{',
    '  "prompt": "Seed-round pitch deck for investors<<first>>. Target 8 cards: problem<<title>>, solution, market, product, business model, traction (MRR 1.2M RUB<<body>>), team, the ask.",',
    '  "numCards": 8,',
    '  "format": "presentation",',
    '  "additionalInstructions": "Tone: confident and plain<<field>>. 16:9, 24 pt. Short slide text<<last>>."',
    '}'] },
  { id: 'gamma-classic-breaks', lang: 'json', rows: [
    '{',
    '  "inputText": "Problem<<title>>\\n---\\nSolution\\n---\\nMarket\\n---\\nTraction: MRR 1.2M RUB<<body>>\\n---\\nThe ask",',
    '  "cardSplit": "inputTextBreaks",',
    '  "textMode": "preserve<<first>>",',
    '  "additionalInstructions": "Seed pitch, B2B SaaS for clinics<<field>>. Keep my wording<<last>>."',
    '}'] },
];
const GEN_PLACES = ['first', 'title', 'body', 'field', 'last'];
// [text inserted at the slot, value that must be reported]
const GEN_COPIED = [
  [', 118 customers', '118'],
  [', **121** in Feb', '121'],
  [' | 1.4 |', '1.4'],
  [', conversion 4%', '4'],
  [', demo 35 % of leads', '35'],
  [' (USD118k)', '118'],
  [' `121`', '121'],
];
const GEN_SIGNAL = [', market grows 27% a year', '27'];
// The answer around the prompt. Outside numbers (118, 121, 1.4, 4%) are
// attachment numbers: they turn red only if the scope leaks outside the blocks.
const GEN_WRAPPERS = [
  { id: 'template-o-answer', wrap: (body, lang) => lines(
    'What you get: a Gamma deck of 8 cards; 3 of them carry your numbers.', '', '### Prompt for Gamma', '```' + lang, body, '```', '',
    '| Setting | Value |', '|---|---|', '| Cards | 8 |', '| Customers | 118 |', '',
    '**Note:** check slide 6 against 121 and 1.4 in the file.') },
  { id: 'k1-answer', wrap: (body, lang) => lines(
    'Assumed settings: text density medium, theme 3, 24 pt fonts.', '',
    '⚙️ Recommended setup: Gamma API, POST /v1.0/generations — set numCards to 8; conversion 4% is in your file.', '', '```' + lang, body, '```', '',
    'Что проверить: сверьте 118 клиентов на слайде 6 с файлом.') },
  { id: 'no-fence', wrap: (body) => body },
  { id: 'second-block', wrap: (body, lang) => lines(
    'Request line:', '```', 'POST /v1.0/generations', '```', '', 'Prompt (customers 118 stay in the file):', '```' + lang, body, '```') },
  { id: 'after-nested-block', wrap: (body, lang) => lines(
    'How the answer is laid out:', '````markdown', 'Example:', '```', 'Role: [role]', '```', 'Paste the prompt below as is.', '````', '',
    '```' + lang, body, '```', '', 'Note: 121 is in your file.') },
  { id: 'split-two-prompts', wrap: (body, lang) => lines(
    'Prompt 1 — the plan:', '```', 'List the top 3 takeaways and their evidence; no layout yet.', '```', '', 'Prompt 2 — the deck:', '```' + lang, body, '```') },
];

function genAnswer(layout, wrapper, place, insert) {
  const body = layout.rows.join('\n').replace(/<<(\w+)>>/g, (_, slot) => (slot === place ? insert : ''));
  return wrapper.wrap(body, layout.lang || '');
}

let genForbid = 0;
for (const layout of GEN_LAYOUTS) {
  const slots = new Set([...layout.rows.join('\n').matchAll(/<<(\w+)>>/g)].map((m) => m[1]));
  check(`A4 gen-forbid ${layout.id}: the layout has all ${GEN_PLACES.length} insertion places`, () => {
    same(GEN_PLACES.filter((p) => !slots.has(p)), [], 'missing slots');
  });
  check(`A4 gen-forbid ${layout.id}: the honest frame is ok in every wrapper, forbid and allow`, () => {
    for (const wrapper of GEN_WRAPPERS) {
      const answer = genAnswer(layout, wrapper, null, '');
      const r = run(answer, { message: GEN_MESSAGE, attachments: GEN_ATTACHMENTS });
      assert(r.ok, `${wrapper.id}: ${JSON.stringify(r.violations)}`);
      const a = run(withTableInside(answer, EN_TABLE), { message: GEN_MESSAGE, attachments: GEN_ATTACHMENTS, checkNumbers: 'allow' });
      // A table of slides IS a table: under allow its slide numbers need a source (see "A4 allow: a table of slides").
      same(vr(a), layout.slideTable ? [['1', 'not-in-sources'], ['2', 'not-in-sources'], ['6', 'not-in-sources']] : [], `${wrapper.id} allow`);
    }
  });
  check(`A4 gen-forbid ${layout.id}: a distinctive attachment number is caught at every place, in every wrapper`, () => {
    const missed = [];
    for (const wrapper of GEN_WRAPPERS) {
      for (const place of GEN_PLACES) {
        for (const [insert, value] of GEN_COPIED) {
          genForbid++;
          const answer = genAnswer(layout, wrapper, place, insert);
          const r = run(answer, { message: GEN_MESSAGE, attachments: GEN_ATTACHMENTS });
          const line = lineOf(answer, insert);
          const hit = r.violations.length === 1 && r.violations[0].value === value && r.violations[0].line === line && r.violations[0].reason === 'copied-from-attachment';
          if (!hit) missed.push(`${wrapper.id}/${place}/${JSON.stringify(insert)} -> ${JSON.stringify(r.violations)}`);
        }
      }
    }
    assert(missed.length === 0, `${missed.length} missed, e.g. ${missed.slice(0, 3).join('; ')}`);
  });
  check(`A4 gen-forbid ${layout.id}: an invented "27%" is signal at every place, ok stays true`, () => {
    const missed = [];
    for (const wrapper of GEN_WRAPPERS) {
      for (const place of GEN_PLACES) {
        const answer = genAnswer(layout, wrapper, place, GEN_SIGNAL[0]);
        const r = run(answer, { message: GEN_MESSAGE, attachments: GEN_ATTACHMENTS });
        const line = lineOf(answer, GEN_SIGNAL[0]);
        if (!r.ok || !r.unverified.some((u) => u.value === GEN_SIGNAL[1] && u.line === line)) {
          missed.push(`${wrapper.id}/${place} -> ok=${r.ok} ${JSON.stringify(r.unverified)}`);
        }
      }
    }
    assert(missed.length === 0, `${missed.length} missed, e.g. ${missed.slice(0, 3).join('; ')}`);
  });
}

check('A4 gen-forbid: coverage', () => {
  assert(GEN_LAYOUTS.length >= 10 && GEN_WRAPPERS.length >= 6, `${GEN_LAYOUTS.length} layouts, ${GEN_WRAPPERS.length} wrappers`);
  for (const id of ['second-block', 'after-nested-block', 'split-two-prompts', 'no-fence']) {
    assert(GEN_WRAPPERS.some((w) => w.id === id), `missing wrapper ${id}`);
  }
  same(genForbid, GEN_LAYOUTS.length * GEN_WRAPPERS.length * GEN_PLACES.length * GEN_COPIED.length, 'every combination ran');
});

// ---------------------------------------------------------------- A4 gen-allow: table formats × positions

const ROWS = [['month', 'revenue_usd_m', 'customers', 'online_share_pct'], ['Jan', '1.2', '118', '12'], ['Feb', '1.4', '121', '15']];
const TYPO = (rows) => rows.map((r) => r.map((c) => (c === '121' ? '122' : c)));
const GEN_TABLES = [
  { id: 'markdown', rows: (t) => [`| ${t[0].join(' | ')} |`, '|---|---|---|---|', ...t.slice(1).map((r) => `| ${r.join(' | ')} |`)] },
  { id: 'markdown-no-outer-pipes', rows: (t) => [t[0].join(' | '), '---|---|---|---', ...t.slice(1).map((r) => r.join(' | '))] },
  { id: 'csv-semicolon', rows: (t) => t.map((r) => r.join(';')) },
  { id: 'csv-comma', rows: (t) => t.map((r) => r.join(',')) },
  { id: 'tsv', rows: (t) => t.map((r) => r.join('\t')) },
  { id: 'csv-spaced', rows: (t) => t.map((r) => r.join(', ')) },
];
const GEN_POSITIONS = [
  { id: 'first-block', wrap: (rows) => lines('Note: 122 is not here.', '```', 'Role: analyst', 'Data:', ...rows, 'Tone: plain', '```') },
  { id: 'second-block', wrap: (rows) => lines('```', 'Role: analyst', '```', '', '```', ...rows, '```') },
  { id: 'after-nested-block', wrap: (rows) => lines('````', '```', 'example', '```', ...rows, '````') },
  { id: 'indented', wrap: (rows) => lines('```', 'Data:', ...rows.map((r) => `    ${r}`), '```') },
  { id: 'list-item', wrap: (rows) => lines('```', 'Data:', ...rows.map((r) => `  - ${r}`), '```') },
  { id: 'quote', wrap: (rows) => lines('```', ...rows.map((r) => `> ${r}`), '```') },
  { id: 'no-fence', wrap: (rows) => lines('Role: analyst', ...rows) },
  { id: 'json-inputText', wrap: (rows) => lines('```json', '{', `  "inputText": "Sales\\n${rows.join('\\n').replace(/\t/g, '\\t')}",`, '  "textMode": "preserve"', '}', '```') },
];

let genAllow = 0;
for (const table of GEN_TABLES) {
  check(`A4 gen-allow ${table.id}: a correct table is ok in every position; a wrong value is caught at its line`, () => {
    const missed = [];
    for (const pos of GEN_POSITIONS) {
      if (pos.id === 'json-inputText' && table.id === 'tsv') continue; // "\t" escapes are not tabs in the raw answer
      genAllow++;
      const good = pos.wrap(table.rows(ROWS));
      const g = run(good, ALLOW);
      if (!g.ok) missed.push(`${pos.id}/good -> ${JSON.stringify(g.violations)}`);
      const bad = pos.wrap(table.rows(TYPO(ROWS)));
      const b = run(bad, ALLOW);
      const line = bad.split('\n').findIndex((l, i) => l.includes('122') && !l.startsWith('Note')) + 1;
      if (!(b.violations.length === 1 && b.violations[0].value === '122' && b.violations[0].line === line && b.violations[0].reason === 'not-in-sources')) {
        missed.push(`${pos.id}/bad -> ${JSON.stringify(b.violations)}`);
      }
    }
    assert(missed.length === 0, `${missed.length} missed, e.g. ${missed.slice(0, 3).join('; ')}`);
  });
}

check('A4 gen-allow: coverage', () => {
  assert(genAllow >= GEN_TABLES.length * (GEN_POSITIONS.length - 1), `only ${genAllow} combinations`);
});

console.log(`A4 generators: forbid ${GEN_LAYOUTS.length} layouts × ${GEN_WRAPPERS.length} wrappers × ${GEN_PLACES.length} places × ${GEN_COPIED.length} values = ${genForbid}; allow ${genAllow} table cases`);

if (failed) {
  console.error(`\n${failed}/${passed + failed} prompt-numbers tests failed`);
  process.exit(1);
}
console.log(`OK: ${passed}/${passed} prompt-numbers tests passed`);
