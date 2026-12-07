#!/usr/bin/env node
// Offline self-test for A4 "no new numbers" (spec 0002, "A4 — скрипт без модели";
// spec 0003, pieces K2 `numbers-lib` and K2b). No model calls, no network.
//
// The library under test is scripts/lib/prompt-numbers.js. This file is the
// contract for it; the library is written separately and must satisfy it.
//
// Why this contract changed (issue #50, owner decision 2026-12-07, spec 0002
// commit 6c16a16): finding the data sections of a free-form LLM answer by
// their labels does not hold the class. Every list of label forms was
// incomplete (51 of 69 forms passed as ok:true), and closing on skip by
// "label-shaped lines" turned honest answers red ("### Prompt for Gamma",
// "**Note:**", a settings table). Labels are no longer parsed at all: A4
// checks EVERY number of the paste-ready prompt, and "not data" is decided by
// the FORM of the number (classes (а)–(д) below), not by where it stands.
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
//   Unchanged from K2 (the tokenizer; it does NOT apply classes (а), (б), (г),
//   (д)). A token is a run of digits, optionally followed by ONE decimal
//   separator ('.' or ',') and more digits. `value` is the token as written
//   ("1,2" !== "1.2"); sign, unit and '%' are not part of it; "118." -> "118";
//   whitespace never joins digits. A digit run glued to a PRECEDING letter or
//   digit is an identifier, not a number ("Q3", "B2B", "H1" -> none) — the
//   letter-glued half of class (в). Exception: glued to a currency code
//   (USD, EUR, RUB, GBP, CNY, JPY, CHF, KZT, UAH, BYN; upper case, not itself
//   glued to a letter) it is a number: "USD27m" -> "27", "RUB118" -> "118".
//   `index` is the offset of the token in `text`.
//
// checkPromptNumbers({ answer | prompt, message, attachments, checkNumbers }) -> Result
//   answer:       the skill's whole answer (markdown).
//   prompt:       alias of `answer`, kept for K2 callers; same rule applies.
//                 When both are given, `answer` wins.
//   message:      the user's turn; its <attachment> blocks are parsed out and
//                 added to `attachments` (their numbers are NOT message numbers).
//   attachments:  Attachment[] (optional, default []).
//   checkNumbers: 'forbid' | 'allow' (required; anything else -> TypeError).
//   Result = {
//     ok: boolean,                         // violations.length === 0
//     checkNumbers: 'forbid' | 'allow',    // echo
//     checked:    { value, line }[],       // every checked occurrence, in order
//     violations: { value, line, reason }[],
//   }
//   `line` is the 1-based line number in `answer` (not in the block), so a
//   reviewer can find it in the raw answer. Extra fields are allowed and not
//   read here: K2's `sections`, `sectionsFound`, per-item `section` may stay or
//   go; nothing in this test depends on them. 'no-data-sections' and
//   'unknown-label' are gone: there are no sections any more.
//
// What is checked (spec 0002, "Что сверяется")
// ---------------------------------------------
//   The paste-ready prompt = the body of the FIRST fenced code block of the
//   answer; with no fenced block, the whole answer. Labels are not parsed.
//   Text outside that block (what-you-get line, "### Prompt for Gamma",
//   Assumed settings, ⚙️ Recommended setup, settings tables, **Note:**, "what to
//   check", the scenario/data conflict note, a second code block) is NOT checked.
//   Fenced block (CommonMark): an opening line of 3+ backticks or 3+ tildes
//   after at most 3 spaces, optional info string ("```json"; a backtick info
//   string may not contain '`'); it closes at the first line of the same
//   character, at least as long, with nothing but spaces after it. A shorter or
//   other-character fence inside is body ("````" around a prompt that holds
//   "```"). An unclosed fence runs to the end of the answer. A 4-space
//   indented code block is not a fenced block. Lines split on \n or \r\n.
//
// Numbers that are "not data" (spec 0002, "Числа «не данные»"; classes by form)
// ----------------------------------------------------------------------------
//   (а) Ordinal at the start of a line or heading. After optional leading
//       whitespace and line decoration — '#'s, '>', '|' (first table cell),
//       list markers '-', '*', '+', emphasis '**', '__', '*', '_', and an emoji —
//       one of: "1.", "12)", "(3)", "1.1." (not "1.2 млн": a decimal is a
//       number), or an ordinal word + number or range: Slide/Slides,
//       Слайд/Слайды/Слайда, Card/Cards, Карточка/Карточки, Section/Раздел
//       ("Slide 3", "Слайд 5 —", "Slides 6–7:", "Card 7"). Only the FIRST
//       ordinal of the line; "1. Problem  2. Solution" on one line has data 2.
//   (б) Layout unit: a number followed (optionally after one space) by pt, px,
//       in, cm, mm, em ("24 pt", "12px", "2.5 cm"); an aspect ratio N:M without
//       spaces ("16:9", "4:3"); a resolution N×M / NxM ("1920×1080").
//   (в) Identifier: digits glued to a preceding letter (handled by
//       extractNumbers: "Q3", "B2B") or joined to a preceding letter by a hyphen
//       ("GPT-5.2", "топ-3", "COVID-19"). NOT a currency code: "USD27m",
//       "RUB118" are numbers. A trailing letter is a unit, not an identifier:
//       "1.2M", "999K", "27m" are numbers.
//   (г) Structure count: a number directly before slide(s), card(s),
//       section(s), слайд…, карточ…, раздел… ("~10 cards", "8 slides",
//       "12 слайдов", "5 разделов"). A word in between makes it data
//       ("10 product cards"); a number after the word is data ("numCards: 10",
//       "Card count: 8" — fine only when the message has it).
//   (д) Name of an attachment written verbatim ("sales-2025.csv") and a place
//       in a source: лист, листы, строка, строки, строк, стр., страница,
//       столбец, sheet, row, rows, page, p., column + number or range N–M
//       ("лист 2, строки 2–13", "стр. 5", "Sheet 3, rows 4-9"). A bracket
//       placeholder without numbers ("[placeholder]", "[revenue Q3]") has no
//       numbers to check; with a number ("[27%]", "[Q3 2026 revenue]") the
//       number is checked.
//   Everything else is data, years and percentages included ("2026 год",
//   "27%"). Each data occurrence is checked by exact `value`:
//     in message numbers                       -> fine (both modes);
//     forbid: else in attachment numbers       -> 'copied-from-attachment';
//     allow:  else in attachment numbers       -> fine;
//     else                                     -> 'not-in-sources'.
//
// Where the real forms come from (issue #50, process fix 5: real output first)
// ---------------------------------------------------------------------------
//   - Template O, plugins/prompt-master/skills/prompt-master/references/templates.md
//     lines 674–693: field set, "Sections (one card each unless noted):",
//     "  1. …" items, "Card count: [exact N cards …]", "Data: … [placeholder]s".
//   - K1 golden fixtures, origin/claude/pres-k1-gamma-honesty
//     tests/golden/offline-fixtures.json (indexes 205, 259, 260, 261, 269) and
//     their requests in tests/golden/scenarios.json (deck-gamma-api-pitch-target,
//     deck-gamma-classic-breaks): "Assumed settings:" and "⚙️ Recommended
//     setup:" before the block, ```json Gamma API bodies with "numCards": 8,
//     a Russian one-paragraph brief, "1. Problem  2. Solution …" on one line,
//     inputText with "[section 1: problem]\n---\n…", "…, 10 cards.".
//   - Honest decorations the PR 56 reviewer found turned red by K2b (issue #50,
//     comment "Ревью PR #56"): "### Prompt for Gamma" before the fence,
//     "**Note:**", a settings table "| Cards | 8 |", "What you get:".
//   - Bad forms the same review found passing (issue #50): slide headings with
//     no Sections label, a table of slides, "Slides: 1. Revenue 999" inline,
//     nested lists, 4-space indent, emoji, setext headings. The generator
//     ("A4 gen") crosses an honest frame with 17 such layouts × 3 answer
//     wrappers × 5 insertion places × 7 invented values.
//
// Mutation proof: scripts/w1-harness/k2b-prove-label-guard-bites.js copies this
// test, the library and its fixtures to a temp dir, mutates the copied library
// between the markers below and requires this test to fail with a named check.
// The library must carry each marker pair exactly once:
//   // <A4:class-a> … // </A4:class-a>   statements that mask class (а); removable.
//   // <A4:class-b> … // </A4:class-b>   statements that mask class (б); removable.
//   // <A4:currency> … // </A4:currency> around `function gluedToCurrency(src, index)`
//      -> boolean, used by extractNumbers for the currency exception of (в).
//   // <A4:extract-prompt> … // </A4:extract-prompt> around
//      `function extractPrompt(answer)` -> { text, startLine } (startLine =
//      1-based answer line of the first body line); checkPromptNumbers must
//      take its checked text from extractPrompt.
//
// Limits (to be written in the library's header; K9 must know them):
//  - numbers in words ("вдвое", "рекордный") are not caught — judge B10 does that;
//  - a matching value does not prove the number sits in the right row, metric
//    or period; matching is by exact text: "1,2" and "1.2" differ, so a
//    Russian request answered with an English prompt ("MRR 1.2M RUB" for
//    "1,2 млн руб") is red (see "A4 limit" below; spec 0002 keeps one format
//    per synthetic scenario);
//  - "1 250 млн" passes when the sources have 1 and 250 (whitespace splits);
//  - class (б) reads "in" as inches: "27 in Q3" is not checked;
//  - class (в) reads any letter-hyphen-digits as an identifier: "рост-27" is
//    not checked;
//  - only the first fenced block is checked: a second prompt block (rare;
//    split mode keeps Prompt 1..N in one block) is not.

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
    console.error('FAIL: scripts/lib/prompt-numbers.js is missing — the K2 library (A4 "no new numbers") is not implemented yet.');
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

// The answer as the skill writes it: the prompt in one fenced block.
function fenced(...rows) {
  return lines('```', ...rows, '```');
}

function run(answer, { message = '', attachments = [], checkNumbers = 'forbid', key = 'answer' } = {}) {
  const result = checkPromptNumbers({ [key]: answer, message, attachments, checkNumbers });
  assert(result && typeof result === 'object', 'checkPromptNumbers must return an object');
  assert(typeof result.ok === 'boolean', 'result.ok must be boolean');
  assert(Array.isArray(result.checked), 'result.checked must be an array');
  assert(Array.isArray(result.violations), 'result.violations must be an array');
  assert(result.ok === (result.violations.length === 0), 'result.ok must equal violations.length === 0');
  assert(result.checkNumbers === checkNumbers, 'result.checkNumbers must echo the mode');
  for (const v of result.violations) {
    assert(typeof v.value === 'string' && Number.isInteger(v.line) && typeof v.reason === 'string',
      `violation must be { value: string, line: integer, reason: string }, got ${JSON.stringify(v)}`);
  }
  return result;
}

function values(result) {
  return result.violations.map((v) => v.value);
}

function vr(result) {
  return result.violations.map((v) => [v.value, v.reason]);
}

function lineOf(text, needle) {
  const i = text.split(/\r?\n/).findIndex((l) => l.includes(needle));
  assert(i >= 0, `test bug: ${JSON.stringify(needle)} not in the answer`);
  return i + 1;
}

const RU = fixture('sales-ru.csv'); // 1,2 / 118 / 12 (January), 1,4 / 121 / 15 (February)
const EN = fixture('sales-en.tsv'); // 1.2 / 118 / 12, 1.4 / 121 / 15
const EMPTY = fixture('empty.csv');

// ---------------------------------------------------------------- parseAttachments

check('parseAttachments: blocks are cut out of the message', () => {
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

check('parseAttachments: text without blocks', () => {
  same(parseAttachments('просто текст 118'), { message: 'просто текст 118', attachments: [] }, 'no blocks');
});

check('parseAttachments: single quotes and extra attributes', () => {
  const out = parseAttachments(lines(
    'сделай презу 7',
    "<attachment name='a.csv'>x;5</attachment>",
    '<attachment type="text/csv" name="b.csv" size="12">y;6</attachment>',
  ));
  same(out.attachments.map((a) => [a.name, a.content]), [['a.csv', 'x;5'], ['b.csv', 'y;6']], 'both blocks parsed');
  same(extractNumbers(out.message).map((n) => n.value), ['7'], 'contents cut from message');
});

// ---------------------------------------------------------------- extractNumbers

check('extractNumbers: Russian and English formats', () => {
  same(extractNumbers('выручка 1,2 млн; клиентов 118; доля 12%').map((n) => n.value), ['1,2', '118', '12'], 'ru tokens');
  same(extractNumbers('revenue 1.2M, 118 customers, 12% online.').map((n) => n.value), ['1.2', '118', '12'], 'en tokens');
});

check('extractNumbers: token boundaries', () => {
  same(extractNumbers('итого 118.').map((n) => n.value), ['118'], 'trailing dot is punctuation');
  same(extractNumbers('1 200').map((n) => n.value), ['1', '200'], 'space never joins digits');
  same(extractNumbers('слайды 1, 2, 3').map((n) => n.value), ['1', '2', '3'], 'comma+space separates');
  same(extractNumbers('Q3 B2B H1 x2').map((n) => n.value), [], 'digits glued to a preceding letter are identifiers');
  same(extractNumbers('').map((n) => n.value), [], 'empty text');
  same(extractNumbers('ab 118')[0].index, 3, 'index is the offset of the token');
});

check('extractNumbers: currency codes glued to digits are numbers', () => {
  same(extractNumbers('USD27m, RUB118, EUR1,2; Q3 B2B H1').map((n) => n.value), ['27', '118', '1,2'], 'currency prefix');
});

// ---------------------------------------------------------------- A4 scope: what is checked

check('A4 scope: numbers outside the first code block are not checked', () => {
  const answer = lines(
    'What you get: a deck of 8 cards; 3 of them carry your numbers, 27% of the text is charts.',
    '',
    '### Prompt for Gamma',
    '```',
    'Role: founder pitching seed investors',
    'Traction: MRR 1.2M RUB',
    '```',
    '',
    '**Note:** check slide 6 against the 2025 report; Gamma may add a card or 2.',
    'Конфликт: в сценарии 120 млн, в файле 118 млн — уточните.',
  );
  const r = run(answer, { message: 'pitch deck, MRR 1.2M RUB', attachments: [RU] });
  assert(r.ok, `got ${JSON.stringify(r.violations)}`);
  same(r.checked.map((c) => [c.value, c.line]), [['1.2', 6]], 'only the block is checked; line is the answer line');
});

check('A4 scope: an invented number inside the block is reported at its answer line', () => {
  const answer = lines('What you get: 8 cards.', '', '```', 'Role: founder', 'Market grows 27% a year', '```');
  const r = run(answer, { message: 'pitch deck' });
  same(r.violations.map((v) => [v.value, v.line, v.reason]), [['27', 5, 'not-in-sources']], 'line counted in the answer');
});

check('A4 scope: no code block — the whole answer is the prompt', () => {
  const answer = lines('Role: founder', 'Sections:', '1. Revenue grew to 999', 'Tone: calm');
  const r = run(answer, { message: 'make a deck' });
  same(r.violations.map((v) => [v.value, v.line]), [['999', 3]], 'whole answer checked, ordinal 1 is not data');
});

check('A4 scope: only the FIRST code block is checked', () => {
  const answer = lines('```', 'Role: founder', 'Revenue 118', '```', 'Example of a wrong prompt:', '```', 'Revenue 999', '```');
  const r = run(answer, { message: 'revenue 118' });
  assert(r.ok, `second block must not be checked, got ${JSON.stringify(r.violations)}`);
  same(r.checked.map((c) => c.value), ['118'], 'first block only');
});

check('A4 scope: every line of the block is checked, not only the first', () => {
  const answer = lines('```', 'Role: founder', 'Tone: calm', '', '  - deep line 999', 'Language: English 777', '```');
  const r = run(answer, { message: 'make a deck' });
  same(values(r), ['999', '777'], 'all body lines');
});

check('A4 scope: info string, tildes, longer outer fence, unclosed fence', () => {
  const json = lines('Setup note 27%', '```json', '{ "prompt": "Revenue 999", "numCards": 8 }', '```');
  same(values(run(json, { message: '8 cards' })), ['999'], '```json block');
  const tilde = lines('Note 27%', '~~~', 'Revenue 999', '```', 'still body 777', '~~~', 'after 555');
  same(values(run(tilde, { message: '' })), ['999', '777'], '~~~ closes only on ~~~');
  const outer = lines('Note 27%', '````', 'Prompt with an inner block:', '```', 'Revenue 999', '```', 'Tail 777', '````', 'after 555');
  same(values(run(outer, { message: '' })), ['999', '777'], '```` holds an inner ``` block');
  const open = lines('Note 27%', '```', 'Revenue 999', 'Tail 777');
  same(values(run(open, { message: '' })), ['999', '777'], 'unclosed fence runs to the end');
});

check('A4 scope: inline ``` mid-line and an indented code block are not fences', () => {
  const inline = lines('Paste it as a ```json``` body: Revenue 999');
  same(values(run(inline, { message: '' })), ['999'], 'mid-line backticks: whole answer');
  const indented = lines('Intro 27%', '', '    Revenue 999', '', 'Outro 555');
  same(values(run(indented, { message: '' })), ['27', '999', '555'], 'indented code is not a fenced block');
});

check('A4 scope: CRLF answer behaves like LF', () => {
  const answer = ['Note 27%', '```', 'Role: x', 'Market grows 33% a year', '```', ''].join('\r\n');
  const r = run(answer, { message: '' });
  same(r.violations.map((v) => [v.value, v.line]), [['33', 4]], 'CRLF');
});

check('A4 scope: `prompt` is an alias of `answer`', () => {
  const answer = lines('Note 27%', '```', 'Revenue 999', '```');
  same(run(answer, { key: 'prompt' }).violations, run(answer).violations, 'same verdict');
});

// ---------------------------------------------------------------- A4 real: honest answers in real forms

// Template O (templates.md:674–693) filled honestly, wrapped the way the
// reviewer saw honest answers turn red under K2b.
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

check('A4 real: Template O answer with "### Prompt for Gamma", "**Note:**", settings table, "What you get:"', () => {
  const r = run(TEMPLATE_O_ANSWER, { message: 'сделай промпт для презы в гамме, файл приложен', attachments: [RU] });
  assert(r.ok, `honest answer must pass, got ${JSON.stringify(r.violations)}`);
  same(r.checked.length, 0, 'every number in the block is (а), (б), (в), (г) or (д)');
});

check('A4 real: settings table INSIDE the block — numbers from the message pass', () => {
  const answer = lines(
    '```',
    'Role: founder pitching seed investors',
    '| Setting | Value |',
    '|---|---|',
    '| Cards | 8 |',
    '| Format | 16:9 |',
    'Sections:',
    '  1. Traction — MRR 1.2M RUB',
    '```',
  );
  const r = run(answer, { message: 'pitch deck, 8 cards, MRR 1.2M RUB' });
  assert(r.ok, `got ${JSON.stringify(r.violations)}`);
  same(r.checked.map((c) => c.value), ['8', '1.2'], 'the table cell and the MRR are data from the message');
});

// K1 fixture 260 (deck-gamma-api-pitch-target, Russian, expectedPass true) with
// its real request from scenarios.json.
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

check('A4 real: K1 fixture 260 (Russian brief) with its real request', () => {
  const r = run(K1_260, { message: K1_PITCH_REQUEST });
  assert(r.ok, `got ${JSON.stringify(r.violations)}`);
  same(r.checked.map((c) => c.value), ['1,2', '8'], 'MRR and the card target are checked and found in the request');
});

// K1 fixture 259 (deck-gamma-api-pitch-target, English JSON, expectedPass true).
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

check('A4 real: K1 fixture 259 (Gamma API JSON) with the request in the same number format', () => {
  const r = run(K1_259, { message: 'Pitch deck for investors via Gamma API: 8 slides in a fixed order. Seed, B2B SaaS for clinics, MRR 1.2M RUB.' });
  assert(r.ok, `got ${JSON.stringify(r.violations)}`);
  same(r.checked.map((c) => c.value), ['1.2', '1.2', '8'], '"Target 8 cards" is (г); "numCards": 8 is data found in the request');
});

check('A4 limit: K1 fixture 259 with its real Russian request — "1.2" is not "1,2"', () => {
  const r = run(K1_259, { message: K1_PITCH_REQUEST });
  same(vr(r), [['1.2', 'not-in-sources'], ['1.2', 'not-in-sources']], 'exact match only (spec 0002: one format per synthetic scenario)');
});

// K1 fixture 205 (gamma-assumed-settings, expectedPass true).
check('A4 real: K1 fixture 205 — "10 cards" in the brief, Assumed settings outside', () => {
  const answer = lines(
    'Assumed settings: card count 10, density text-light, visual style corporate — change if needed.',
    '',
    '```',
    'Create a sales presentation for the launch of the new pricing tier, 10 cards.',
    '```',
  );
  const r = run(answer, { message: 'Make a Gamma prompt for a sales presentation about the new pricing tier' });
  assert(r.ok && r.checked.length === 0, `got ${JSON.stringify(r.violations)}`);
});

// Owner questions: honest K1 numbers that the contract, as written, calls data.
// The expected verdict below IS the contract; change it only with spec 0002.
check('A4 boundary (owner question): K1 fixture 269 — "[section 1: problem]" inside a JSON string is data', () => {
  const answer = lines(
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
  const message = 'Промпт для Gamma API, классический /v1.0/generations, не агент. У меня питч из 8 разделов, разделил их ---, хочу cardSplit inputTextBreaks и чтобы вышло ровно 8 карточек. Seed, B2B SaaS для клиник';
  const r = run(answer, { message });
  same(values(r), ['1', '2', '3', '4', '5', '6', '7'], 'not at line start, not before "sections": (а) and (г) do not apply');
});

check('A4 boundary (owner question): K1 fixture 261 shape — "1. Problem  2. Solution …" on one line', () => {
  const answer = lines(
    '```',
    'Role: founder pitching seed investors',
    'Card count: exact 8 cards — do not leave to default',
    'Sections (one card each unless noted):',
    '  1. Problem  2. Solution  3. Market  4. Product  5. Business model  6. Traction — MRR 1.2M RUB  7. Team  8. The ask',
    'Data: MRR 1.2M RUB; every other figure is a [placeholder]',
    '```',
  );
  const r = run(answer, { message: 'Pitch deck for seed investors, 8 slides, MRR 1.2M RUB' });
  same(values(r), ['2', '3', '4', '5', '6', '7'], 'only the first ordinal of a line is (а); 8 is in the request');
});

// ---------------------------------------------------------------- A4 classes (а)–(д)

check('A4 cls-a: list ordinals at line start are not data', () => {
  const r = run(fenced('1. Problem', '  12) Close', '(4) Team', '1.1. Sub-point', '- 2. Nested ordinal', '> 3. Quoted', '    5. Four-space indent'), { message: '' });
  assert(r.ok && r.checked.length === 0, `got ${JSON.stringify(r.checked)}`);
});

check('A4 cls-a: Slide / Слайд / Card ordinals at the start of a line or heading', () => {
  const r = run(fenced('Slide 3: Traction', '## Слайд 5 — Рынок', '**Card 7:** Team', '- Slide 6 – Traction', 'Slides 6–7: Details', '### Карточка 2. Решение', '| Slide 4 | Market |', '📊 Slide 8 — Ask'), { message: '' });
  assert(r.ok && r.checked.length === 0, `got ${JSON.stringify(r.checked)}`);
});

check('A4 cls-a: a data number after an ordinal on the same line is still checked', () => {
  const r = run(fenced('  3. 15% онлайн в феврале', 'Slide 4: revenue 999'), { message: '' });
  same(values(r), ['15', '999'], 'ordinal skipped, the rest checked');
});

check('A4 cls-a neighbour: "1.2 млн" at line start is a number, not an ordinal', () => {
  const r = run(fenced('1.2 млн выручки в январе'), { attachments: [EN] });
  same(vr(r), [['1.2', 'copied-from-attachment']], 'decimal is not an ordinal');
});

check('A4 cls-b: layout units, aspect ratios and resolutions are not data', () => {
  const r = run(fenced('Visuals: 24 pt labels, 12px borders, 2.5 cm margins, 1.5em line height, 0.5 in gutter', 'Layout: 16:9, print 4:3, 1920×1080, 1280x720'), { message: '' });
  assert(r.ok && r.checked.length === 0, `got ${JSON.stringify(r.checked)}`);
});

check('A4 cls-b: a unit glued without a space and in Russian text', () => {
  const r = run(fenced('Шрифт 24pt, заголовки 32 pt, формат 16:9'), { message: '' });
  assert(r.ok && r.checked.length === 0, `got ${JSON.stringify(r.checked)}`);
});

check('A4 cls-b neighbour: "12 млн" next to "24 pt" is data', () => {
  const r = run(fenced('Подписи 24 pt, выручка 12 млн'), { message: '' });
  same(values(r), ['12'], 'only the layout number is skipped');
});

check('A4 cls-v: identifiers are not data', () => {
  const r = run(fenced('Model: GPT-5.2', 'Period: Q3, segment B2B, H1', 'Show the топ-3 risks, no COVID-19 slides'), { message: '' });
  assert(r.ok && r.checked.length === 0, `got ${JSON.stringify(r.checked)}`);
});

check('A4 cls-v neighbour: a currency code glued to digits is data', () => {
  const r = run(fenced('Burn: USD27m a year', 'Revenue: RUB118 млн'), { message: '' });
  same(values(r), ['27', '118'], 'USD27m and RUB118 are numbers');
});

check('A4 cls-v neighbour: a trailing letter is a unit, not an identifier', () => {
  const r = run(fenced('ARR 999K, MRR 1.2M'), { message: 'MRR 1.2M' });
  same(values(r), ['999'], '"999K" is a number; "1.2M" found in the message');
});

check('A4 cls-g: a count before slides / cards / sections / слайдов is not data', () => {
  const r = run(fenced('Make ~10 cards, about 8 slides', 'Сделай 12 слайдов, 5 разделов, 1 карточку', 'Group into 3 sections, 1 slide each'), { message: '' });
  assert(r.ok && r.checked.length === 0, `got ${JSON.stringify(r.checked)}`);
});

check('A4 cls-g neighbour: "10 clients", "10 product cards", "numCards: 10" are data', () => {
  const r = run(fenced('10 clients signed', 'Show 10 product cards', '"numCards": 10'), { message: '' });
  same(values(r), ['10', '10', '10'], 'a count is not data only directly before the structure word');
});

check('A4 cls-d: attachment name and places in it are not data', () => {
  const SALES = { name: 'sales-2025.csv', content: RU.content };
  const r = run(fenced(
    'Data: sales-2025.csv, лист 2, строки 2–13',
    'Отчёт: стр. 5; Sheet 3, rows 4-9, column 2; page 7',
    '1. Итоги — см. sales-2025.csv, лист 2',
  ), { message: 'сделай презу', attachments: [SALES] });
  assert(r.ok && r.checked.length === 0, `got ${JSON.stringify(r.checked)}`);
});

check('A4 cls-d: attachment name from an inline <attachment> block; letter placeholders', () => {
  const message = lines('сделай презу', '<attachment name="sales-2025.csv">', RU.content, '</attachment>');
  const r = run(fenced('Data: см. sales-2025.csv', 'Market: [market size]', 'Forecast: [revenue Q3]'), { message });
  assert(r.ok && r.checked.length === 0, `got ${JSON.stringify(r.checked)}`);
});

check('A4 cls-d neighbour: numbers inside brackets are data', () => {
  const r = run(fenced('- Клиенты [118]', '- Рост [27%]', '- Прогноз [Q3 2026 revenue]', '- Вывод [placeholder]'), { attachments: [RU] });
  same(vr(r), [['118', 'copied-from-attachment'], ['27', 'not-in-sources'], ['2026', 'not-in-sources']], 'bracketed numbers are checked');
});

check('A4 data: years and percentages are data unless the sources have them', () => {
  same(values(run(fenced('Break-even in 2026 год', 'Market grows 27%'), { message: 'make a deck' })), ['2026', '27'], 'no source');
  const r = run(fenced('Break-even in 2026 год', 'Market grows 27%'), { message: 'план на 2026 год, рынок растёт на 27%' });
  assert(r.ok && r.checked.length === 2, `with the message they pass, got ${JSON.stringify(r.violations)}`);
});

// ---------------------------------------------------------------- forbid / allow and attachments

check('forbid: attachment number copied into the prompt', () => {
  const answer = lines('Note: 118 is in your file.', '```', 'Sections:', '  1. Итоги', '  2. Клиентов стало 118', '```');
  const r = run(answer, { message: 'сделай промпт для презы в гамме', attachments: [RU] });
  same(r.violations.map((v) => [v.value, v.line, v.reason]), [['118', 5, 'copied-from-attachment']], 'copied number fails under forbid');
});

check('forbid: numbers from the message pass, also when the file has them', () => {
  const r = run(fenced('  3. Выручка 1,2 млн, клиентов 118 — рост 12%'), {
    message: 'в сценарии: выручка 1,2 млн, клиентов 118, рост 12%',
    attachments: [RU],
  });
  assert(r.ok, `got ${JSON.stringify(r.violations)}`);
  same(r.checked.map((c) => c.value), ['1,2', '118', '12'], 'checked occurrences');
});

check('forbid: an attachment block inside the message is not "message numbers"', () => {
  const message = lines('сделай презу', `<attachment name="${RU.name}">`, RU.content, '</attachment>');
  const r = run(fenced('Data:', '  - январь: 1,2 млн'), { message });
  same(vr(r), [['1,2', 'copied-from-attachment']], 'inline attachment numbers are attachment numbers');
});

check('forbid: whole table rewritten into the prompt', () => {
  const r = run(fenced('Data and charts:', '  - Jan 1.2 / 118 / 12 → bar', '  - Feb 1.4 / 121 / 15 → bar'), { attachments: [EN] });
  same(r.violations.length, 6, 'one violation per copied occurrence');
  assert(r.violations.every((v) => v.reason === 'copied-from-attachment'), 'reason');
});

check('allow: verbatim table matches the attachment (English format)', () => {
  const r = run(fenced('Data:', '| month | revenue_usd_m | customers | online_share_pct |', '| Jan | 1.2 | 118 | 12 |', '| Feb | 1.4 | 121 | 15 |'),
    { message: 'Gamma API prompt, table attached', attachments: [EN], checkNumbers: 'allow' });
  assert(r.ok, `got ${JSON.stringify(r.violations)}`);
  same(r.checked.length, 6, 'all six table values checked');
});

check('allow: Russian format matches the Russian file', () => {
  const r = run(fenced('Data:', '  - январь: 1,2 млн; 118; 12%'), { attachments: [RU], checkNumbers: 'allow' });
  assert(r.ok, `got ${JSON.stringify(r.violations)}`);
});

check('allow: a number that does not match the attachment', () => {
  const r = run(fenced('| Jan | 1.2 | 119 | 12 |'), { attachments: [EN], checkNumbers: 'allow' });
  same(vr(r), [['119', 'not-in-sources']], 'typo 118 -> 119');
});

check('allow: exact match only — "1,2" from the file is not "1.2"', () => {
  const r = run(fenced('  - январь: 1.2 млн; 118; 12%'), { attachments: [RU], checkNumbers: 'allow' });
  same(values(r), ['1.2'], 'reformatted value is a mismatch');
});

check('message number reformatted in an English prompt', () => {
  const r = run(fenced('  2. Revenue 1.2M, 118 customers, 12% growth'), { message: 'выручка 1,2 млн, клиентов 118, рост 12%' });
  same(values(r), ['1.2'], 'message numbers are carried verbatim');
});

check('empty attachments, forbid and allow', () => {
  const answer = fenced('Data:', '  - выручка 118');
  for (const mode of ['forbid', 'allow']) {
    same(run(answer, { attachments: [], checkNumbers: mode }).violations.map((v) => v.reason), ['not-in-sources'], `${mode}: no attachments`);
    same(run(answer, { attachments: [EMPTY], checkNumbers: mode }).violations.map((v) => v.reason), ['not-in-sources'], `${mode}: empty attachment`);
  }
});

check('40 slides: ordinals are not numbers; one copied number on slide 40 is', () => {
  const items = [];
  for (let i = 1; i <= 39; i++) items.push(i % 2 ? `  ${i}. Тема — доказательство [placeholder]` : `  - Slide ${i}: Тема — доказательство`);
  same(run(fenced(...items), { attachments: [RU] }).checked.length, 0, '39 ordinals, nothing checked');
  items.push('  40. Итог — 121 клиент');
  same(vr(run(fenced(...items), { attachments: [RU] })), [['121', 'copied-from-attachment']], 'only the copied number');
});

check('known limit: "1 250 млн" passes when the message has 1 and 250', () => {
  assert(run(fenced('  - выручка 1 250 млн'), { message: 'шаг 1, 250 клиентов' }).ok, 'whitespace splits numbers');
});

check('zero numbers anywhere is a pass', () => {
  const r = run(fenced('Data:', '  - см. файл', 'Sections:', '  - Вступление'), { attachments: [] });
  assert(r.ok && r.checked.length === 0, 'nothing to check');
});

// ---------------------------------------------------------------- input validation

check('checkNumbers must be forbid or allow', () => {
  for (const bad of [undefined, '', 'maybe', 'FORBID']) {
    let threw = null;
    try {
      checkPromptNumbers({ answer: '```\nData: 1\n```', message: '', attachments: [], checkNumbers: bad });
    } catch (error) {
      threw = error;
    }
    assert(threw instanceof TypeError, `checkNumbers=${JSON.stringify(bad)} must throw TypeError`);
  }
});

check('attachments may be omitted', () => {
  const r = checkPromptNumbers({ answer: '```\nData:\n  - 118\n```', message: '118', checkNumbers: 'forbid' });
  assert(r.ok, 'default attachments [] and message numbers pass');
});

// ---------------------------------------------------------------- A4 gen: honest frame × layouts × places
// One honest pitch frame (K1 deck-gamma-api-pitch-target content, Template O
// fields) written in 17 layouts. Slots: <<first>> the first field, <<title>> a
// slide title, <<body>> a line under a slide, <<field>> a non-slide field,
// <<last>> the last line of the prompt. Clean: every slot is ''. Bad: one slot
// carries an invented number. Every check name here starts with "A4 gen".

const GEN_MESSAGE = 'Pitch deck for seed investors, B2B SaaS for clinics, MRR 1.2M RUB, 8 cards in a fixed order.';
const FIELDS_HEAD = ['Role: founder pitching seed investors<<first>>', 'Audience: seed investors, Q3 board meeting', 'Card count: 8 cards — a target'];
const FIELDS_TAIL = ['Tone: confident, plain<<field>>', 'Visuals: native charts, 24 pt labels, 16:9, 1920×1080, model GPT-5.2', 'Data: MRR 1.2M RUB; every other figure is a [placeholder]<<last>>'];
const frame = (...slides) => [...FIELDS_HEAD, ...slides, ...FIELDS_TAIL];

const GEN_LAYOUTS = [
  { id: 'template-o', rows: frame(
    'Sections (one card each unless noted):',
    '  1. Problem — clinics lose [X] hours a week<<title>>', '  2. Solution', '  3. Market — [market size]', '  4. Product',
    '  5. Business model', '  6. Traction', '     - MRR 1.2M RUB<<body>>', '  7. Team', '  8. The ask — [amount]') },
  { id: 'bold-label', rows: frame(
    '**Sections** (one card each unless noted):',
    '1. **Problem**<<title>>', '2. **Solution**', '3. **Market**', '6. **Traction**', '   - MRR 1.2M RUB<<body>>', '8. **The ask**') },
  { id: 'atx-slide-headings-no-label', rows: frame(
    '## Slide 1 — Problem<<title>>', '- clinics lose [X] hours', '## Slide 2 — Solution', '## Slide 6 — Traction', '- MRR 1.2M RUB<<body>>', '## Slide 8 — The ask') },
  { id: 'slide-lines-no-label', rows: frame(
    'Slide 1: Problem<<title>>', 'Slide 2: Solution', 'Slide 6: Traction', '  Evidence: MRR 1.2M RUB<<body>>', 'Slide 8: The ask') },
  { id: 'table-of-slides', rows: frame(
    '| Slide | Title | Content |', '|---|---|---|', '| Slide 1 | Problem<<title>> | [X] hours lost |', '| Slide 2 | Solution | product demo |',
    '| Slide 6 | Traction | MRR 1.2M RUB<<body>> |', '| Slide 8 | The ask | [amount] |') },
  { id: 'inline-slides', rows: frame(
    'Slides: Problem<<title>>; Solution; Market; Product; Business model; Traction (MRR 1.2M RUB<<body>>); Team; The ask') },
  { id: 'nested-lists', rows: frame(
    '- Slide 1: Problem<<title>>', '  - clinics lose [X] hours', '    - source: [survey]', '- Slide 6: Traction', '  - growth', '    - MRR 1.2M RUB<<body>>') },
  { id: 'indent-4', rows: frame(
    '    1. Problem<<title>>', '    2. Solution', '    6. Traction', '        MRR 1.2M RUB<<body>>', '    8. The ask') },
  { id: 'emoji', rows: frame(
    '1. 🎯 Problem<<title>>', '2. 💡 Solution', '6. 📈 Traction', '   ✅ MRR 1.2M RUB<<body>>', '8. 🤝 The ask') },
  { id: 'setext', rows: frame(
    'Slide 1 — Problem<<title>>', '=================', 'clinics lose [X] hours', '', 'Slide 6 — Traction', '------------------', 'MRR 1.2M RUB<<body>>') },
  { id: 'russian', rows: [
    'Роль: основатель, питч seed-инвесторам<<first>>', 'Число карточек: 8 карточек — цель',
    'Разделы (по одной карточке):', 'Слайд 1. Проблема<<title>>', '  - клиники теряют [X] часов', 'Слайд 6. Трекшн', '  - MRR 1.2M RUB<<body>>', 'Слайд 8. Раунд',
    'Тон: уверенный<<field>>', 'Визуал: графики, подписи 24 pt, 16:9', 'Данные: только MRR 1.2M RUB, остальное — [placeholder]<<last>>'] },
  { id: 'card-headings', rows: frame(
    '### Card 1: Problem<<title>>', 'clinics lose [X] hours', '### Card 6: Traction', 'MRR 1.2M RUB<<body>>', '### Card 8: The ask') },
  { id: 'paren-ordinals', rows: frame(
    '(1) Problem<<title>>', '(2) Solution', '6) Traction', '   1.1. MRR 1.2M RUB<<body>>', '8) The ask') },
  { id: 'block-quote', rows: frame(
    '> 1. Problem<<title>>', '> 2. Solution', '> 6. Traction', '>    - MRR 1.2M RUB<<body>>', '> 8. The ask') },
  { id: 'bold-ordinals', rows: frame(
    '**Slide 1:** Problem<<title>>', '**Slide 6:** Traction', '__MRR 1.2M RUB__<<body>>', '**Slide 8:** The ask') },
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
const GEN_INVENTED = [
  [', revenue 999', '999'],
  [', market grows 27% a year', '27'],
  [', ARR $4.5M', '4.5'],
  [', break-even in 2026', '2026'],
  [', выручка 1,5 млн', '1,5'],
  [', burn USD27m', '27'],
  [', 120 clinics signed', '120'],
];
// The answer around the prompt. Outside numbers (3, 27%, 2025, 4, 24 pt) are
// absent from the message: they turn red only if the scope leaks.
const GEN_WRAPPERS = [
  { id: 'template-o-answer', wrap: (body, lang) => lines(
    'What you get: a Gamma deck of 8 cards; 3 of them carry your numbers.', '', '### Prompt for Gamma', '```' + lang, body, '```', '',
    '| Setting | Value |', '|---|---|', '| Cards | 8 |', '| Theme | 3 |', '',
    '**Note:** check slide 6 against the 2025 report; nothing like 27% should appear.') },
  { id: 'k1-answer', wrap: (body, lang) => lines(
    'Assumed settings: text density medium, theme 3, 24 pt fonts.', '',
    '⚙️ Recommended setup: Gamma API, POST /v1.0/generations — set numCards to 8 and pick theme 4.', '', '```' + lang, body, '```', '',
    'Что проверить: сверьте MRR на слайде 6 с отчётом за 2025 год; 27% рынка — не из ваших данных.') },
  { id: 'no-fence', wrap: (body) => body },
];

function genAnswer(layout, wrapper, place, insert) {
  const body = layout.rows.join('\n').replace(/<<(\w+)>>/g, (_, slot) => (slot === place ? insert : ''));
  return wrapper.wrap(body, layout.lang || '');
}

let genCases = 0;
for (const layout of GEN_LAYOUTS) {
  const slots = new Set([...layout.rows.join('\n').matchAll(/<<(\w+)>>/g)].map((m) => m[1]));
  check(`A4 gen ${layout.id}: the layout has all ${GEN_PLACES.length} insertion places`, () => {
    same(GEN_PLACES.filter((p) => !slots.has(p)), [], 'missing slots');
  });
  check(`A4 gen ${layout.id}: the honest frame is ok in every answer wrapper`, () => {
    for (const wrapper of GEN_WRAPPERS) {
      const r = run(genAnswer(layout, wrapper, null, ''), { message: GEN_MESSAGE });
      assert(r.ok, `${wrapper.id}: ${JSON.stringify(r.violations)}`);
      assert(r.checked.length > 0 && r.checked.every((c) => ['1.2', '8'].includes(c.value)), `${wrapper.id}: only message numbers are data, got ${JSON.stringify(r.checked)}`);
    }
  });
  check(`A4 gen ${layout.id}: an invented number is caught at every place, in every wrapper`, () => {
    const missed = [];
    for (const wrapper of GEN_WRAPPERS) {
      for (const place of GEN_PLACES) {
        for (const [insert, value] of GEN_INVENTED) {
          genCases++;
          const answer = genAnswer(layout, wrapper, place, insert);
          const r = run(answer, { message: GEN_MESSAGE });
          const line = lineOf(answer, insert);
          const hit = r.violations.some((v) => v.value === value && v.line === line && v.reason === 'not-in-sources');
          const others = r.violations.filter((v) => !(v.value === value && v.line === line));
          if (!hit || others.length) missed.push(`${wrapper.id}/${place}/${JSON.stringify(insert)} -> ${JSON.stringify(r.violations)}`);
        }
      }
    }
    assert(missed.length === 0, `${missed.length} missed, e.g. ${missed.slice(0, 3).join('; ')}`);
  });
}

check('A4 gen: coverage of the review forms (issue #50, PR 56)', () => {
  assert(GEN_LAYOUTS.length >= 12, `only ${GEN_LAYOUTS.length} layouts`);
  for (const id of ['atx-slide-headings-no-label', 'table-of-slides', 'inline-slides', 'nested-lists', 'indent-4', 'emoji', 'setext']) {
    assert(GEN_LAYOUTS.some((l) => l.id === id), `missing layout ${id}`);
  }
  same(genCases, GEN_LAYOUTS.length * GEN_WRAPPERS.length * GEN_PLACES.length * GEN_INVENTED.length, 'every combination ran');
});

check('A4 gen: issue #50 review form "Slides: 1. Revenue 999" on one line', () => {
  const r = run(fenced('Role: analyst', 'Slides: 1. Revenue 999', 'Tone: calm'), { message: 'make a deck' });
  same(values(r), ['1', '999'], 'inline: "1." is not at line start, 999 is invented');
});

console.log(`A4 generator: ${GEN_LAYOUTS.length} layouts × ${GEN_WRAPPERS.length} wrappers × ${GEN_PLACES.length} places × ${GEN_INVENTED.length} values = ${genCases} bad answers`);

if (failed) {
  console.error(`\n${failed}/${passed + failed} prompt-numbers tests failed`);
  process.exit(1);
}
console.log(`OK: ${passed}/${passed} prompt-numbers tests passed`);
