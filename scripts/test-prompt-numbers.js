#!/usr/bin/env node
// Offline self-test for A4 "no new numbers" (spec 0002, "A4 — скрипт без модели";
// spec 0003, piece K2 `numbers-lib`). No model calls, no network.
//
// The library under test is scripts/lib/prompt-numbers.js. This file is the
// contract for it; the library is written separately and must satisfy it.
//
// API (CommonJS exports of scripts/lib/prompt-numbers.js)
// -------------------------------------------------------
// parseAttachments(text: string) -> { message: string, attachments: Attachment[] }
//   Cuts every `<attachment …name="…"…>…</attachment>` block out of a user turn.
//   The name may be in double or single quotes and other attributes may stand
//   before or after it (`<attachment type="text/csv" name='a.csv' size="3">`).
//   `message` is the rest of the text (numbers in it are "message numbers");
//   Attachment = { name: string, content: string } in document order. An empty
//   block yields content ''. Text without blocks: { message: text, attachments: [] }.
//
// extractNumbers(text: string) -> { value: string, index: number }[]
//   Numeric tokens in order. A token is a run of digits, optionally followed by
//   ONE decimal separator ('.' or ',') and more digits: "1,2", "1.2", "118".
//   `value` is the token exactly as written: no normalisation ("1,2" !== "1.2"),
//   sign, unit and '%' are not part of it. A separator not followed by a digit
//   ends the token ("118." -> "118"). Whitespace never joins digits
//   ("1 200" -> "1", "200"). A digit run glued to a preceding letter (Latin or
//   Cyrillic) or digit is an identifier, not a number: "Q3", "B2B", "H1" -> none.
//   Exception: a digit run glued to a currency code (USD, EUR, RUB, GBP, CNY,
//   JPY, CHF, KZT, UAH, BYN; upper case, not itself glued to a letter) is a
//   number: "USD27m" -> "27", "RUB118" -> "118".
//   `index` is the offset of the token in `text`.
//
// extractDataSections(prompt: string) -> Section[]
//   Section = { name: 'Data' | 'Data and charts' | 'Sections', text: string, startLine: number }
//   Lines are split on \n or \r\n (CRLF prompts behave like LF ones).
//   Labels. A label line starts (after up to 3 spaces, optional `#`s, `**`,
//   "⚙️") with a Template O field name, optionally followed by a parenthetical,
//   then ':' — e.g. "Data:", "**Data:**", "**Data**:", "Data and charts:",
//   "Sections (one card each unless noted):". Without ':' a line is a label
//   only as a markdown heading ("## Sections") or as a whole bold line
//   ("**Sections**"); "Data from the file" or "Sections one per card" are not.
//   A bold label may carry a parenthetical qualifier AFTER the closing `**`
//   ("**Sections** (one card each unless noted):", "**Data** (from the file):",
//   "**Data and charts** (2 charts):"); it is a label just like the forms above.
//   Field names are matched case-insensitively ("Data and Charts:", "SECTIONS:",
//   "TONE:"). Russian "Данные" is Data, "Разделы" is Sections. A line with a
//   list marker ("- Closing: рост 27%", "* Data:") is never a label: it neither
//   starts nor ends a section. "Data and charts" is its own name, never "Data".
//   Text after the colon on the same line belongs to the section.
//   Data labels (Data, Data and charts, Sections) start a section; any label
//   ends the current one. Other Template O fields: Role, Audience,
//   Goal / outcome, Key message, Delivery, Narrative, Card count, Target slides,
//   Tone, Text density, Visuals, Layout, Exclusions, Language, Closing,
//   Assumed settings, Recommended setup. An arbitrary "Label: value" line
//   (e.g. "Выручка: 118 млн") does NOT end a section.
//   Headings. A section opened by a markdown heading of level N ends at the next
//   heading of level <= N; deeper headings ("### Slide 1: Intro" under
//   "## Sections") are its content. A section opened by a plain label ends at
//   any markdown heading.
//   Fences. A ``` fence opened inside a section is its content, up to and
//   including the closing fence; labels and headings inside it do not end the
//   section, and its numbers are checked. A fence line ends the section only
//   when the section's label itself was inside a fenced block (that fence closes
//   the outer block: "```\nSections:\n1. x\n```\nсверьте 118" checks nothing).
//   Otherwise a section ends at end of text. startLine is 1-based (label line).
//
// checkPromptNumbers({ prompt, message, attachments, checkNumbers }) -> Result
//   prompt:       the skill's answer (or just the prompt block).
//   message:      the user's turn; may itself contain <attachment> blocks, which
//                 are parsed out and added to `attachments` (their numbers are
//                 NOT message numbers).
//   attachments:  Attachment[] (optional, default []).
//   checkNumbers: 'forbid' | 'allow' (required; anything else -> throws TypeError).
//   Only numbers inside extractDataSections(prompt) are checked. Not data, so
//   not checked, in every data section:
//     - a placeholder in square brackets: letters inside and no standalone
//       number (extractNumbers finds none): "[placeholder]", "[revenue Q3]".
//       "[27%]", "[118]", "[Q3 2026 revenue]" are not placeholders: checked;
//     - the name of any attachment (from `attachments` or the message blocks)
//       written verbatim: "sales-2025.csv";
//     - a reference to a place in a source: a place word followed by a number
//       or a range N–M / N-M — лист, листы, строка, строки, строк, стр.,
//       страница, столбец, sheet, row, rows, page, p., column (any case):
//       "лист 2, строки 2–13", "стр. 5", "sheet 3".
//   Only in the Sections section, a slide ordinal at the start of a line (after
//   indentation, `#`s, `**` and a "-", "*" or "+" marker) is skipped: "1.",
//   "12)", "(3)", "1.1.", "Slide 3:", "Слайд 3 — …", "Slide 4 - …",
//   "Слайд 5. …", "Slides 6–7:", "### Slide 1" (ordinal word + number or range,
//   then ':', '.', a dash or end of line). "1.2 млн" is a number, not an
//   ordinal. In Data and Data and charts ordinals are numbers ("118. клиентов").
//   Each remaining occurrence is checked by exact `value`:
//     in message numbers                       -> fine (both modes);
//     forbid: else in attachment numbers       -> violation 'copied-from-attachment';
//     allow:  else in attachment numbers       -> fine;
//     else                                     -> violation 'not-in-sources'.
//   If no data section is found and the message or any attachment has a
//   number, the result has one violation
//   { value: null, section: null, line: null, reason: 'no-data-sections' }
//   (both modes); with no numbers in the sources it is ok.
//   Result = {
//     ok: boolean,                      // violations.length === 0
//     checkNumbers: 'forbid' | 'allow',
//     sectionsFound: boolean,           // sections.length > 0
//     sections: Section[],
//     checked:    { value, section, line }[],          // every checked occurrence
//     violations: { value, section, line, reason }[],  // one per bad occurrence
//   }
//   line is the 1-based line number in `prompt`.
//
// Limits (to be written in the library's header; K9 must know them):
//  - numbers in words ("вдвое", "рекордный") are not caught — judge B10 does that;
//  - a matching value does not prove the number sits in the right row, metric
//    or period;
//  - "1 250 млн" passes when the message has 1 and 250 (whitespace splits it);
//  - only attachment names, place references, placeholders and Sections
//    ordinals are "not data". Any other number inside a data section is a
//    number: "24 pt", "16:9", "топ-3", "GPT-5.2", "2026 год" are violations if
//    the sources lack them. Keep such settings out of Data / Data and charts /
//    Sections (they belong in Visuals, Layout, Assumed settings).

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

for (const name of ['parseAttachments', 'extractNumbers', 'extractDataSections', 'checkPromptNumbers']) {
  if (typeof lib[name] !== 'function') {
    console.error(`FAIL: scripts/lib/prompt-numbers.js must export function ${name}`);
    process.exit(1);
  }
}

const { parseAttachments, extractNumbers, extractDataSections, checkPromptNumbers } = lib;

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

function run(prompt, { message = '', attachments = [], checkNumbers = 'forbid' } = {}) {
  const result = checkPromptNumbers({ prompt, message, attachments, checkNumbers });
  assert(result && typeof result === 'object', 'checkPromptNumbers must return an object');
  assert(typeof result.ok === 'boolean', 'result.ok must be boolean');
  assert(Array.isArray(result.sections), 'result.sections must be an array');
  assert(Array.isArray(result.checked), 'result.checked must be an array');
  assert(Array.isArray(result.violations), 'result.violations must be an array');
  assert(result.ok === (result.violations.length === 0), 'result.ok must equal violations.length === 0');
  assert(result.checkNumbers === checkNumbers, 'result.checkNumbers must echo the mode');
  return result;
}

function violationValues(result) {
  return result.violations.map((v) => v.value);
}

const RU = fixture('sales-ru.csv'); // 1,2 / 118 / 12 (January), 1,4 / 121 / 15 (February)
const EN = fixture('sales-en.tsv'); // 1.2 / 118 / 12, 1.4 / 121 / 15
const EMPTY = fixture('empty.csv');

// A prompt in the shape of Template O, numbers kept out of the data sections.
function deck({ data = [], dataAndCharts = [], sections = [], extra = [] } = {}) {
  return lines(
    'Что получится: колода из 8 слайдов, см. Sections.',
    '```',
    'Role: head of sales presenting to the board',
    'Audience: board, 5 people, expert level',
    'Key message: online grew to 12% of sales',
    'Card count: 8',
    'Target slides: 8',
    'Sections (one card each unless noted):',
    ...sections,
    'Tone: plain',
    'Text density: brief',
    'Visuals: native charts, 24 pt labels, 16:9',
    'Data and charts:',
    ...dataAndCharts,
    'Data:',
    ...data,
    'Use only the numbers in the attached file. Do not add numbers from web search or general knowledge.',
    'Language: Russian',
    '```',
    'Assumed settings: model GPT-6.2, theme 3, font 24 pt',
    '⚙️ Recommended setup: Gamma app, 16:9, 8 cards',
    'Что проверить после генерации: сверьте 118 и 12% на слайдах 3 и 5 с файлом.',
  );
}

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
  const out = parseAttachments('просто текст 118');
  same(out, { message: 'просто текст 118', attachments: [] }, 'no blocks');
});

// ---------------------------------------------------------------- extractNumbers

check('extractNumbers: Russian format "1,2 млн; 118; 12%"', () => {
  same(extractNumbers('выручка 1,2 млн; клиентов 118; доля 12%').map((n) => n.value), ['1,2', '118', '12'], 'ru tokens');
});

check('extractNumbers: English format "1.2M, 118, 12%"', () => {
  same(extractNumbers('revenue 1.2M, 118 customers, 12% online.').map((n) => n.value), ['1.2', '118', '12'], 'en tokens');
});

check('extractNumbers: token boundaries', () => {
  same(extractNumbers('итого 118.').map((n) => n.value), ['118'], 'trailing dot is punctuation');
  same(extractNumbers('1 200').map((n) => n.value), ['1', '200'], 'space never joins digits');
  same(extractNumbers('слайды 1, 2, 3').map((n) => n.value), ['1', '2', '3'], 'comma+space separates');
  same(extractNumbers('Q3 B2B H1 x2').map((n) => n.value), [], 'digits glued to letters are identifiers');
  same(extractNumbers('').map((n) => n.value), [], 'empty text');
  same(extractNumbers('нет чисел').map((n) => n.value), [], 'no digits');
  const found = extractNumbers('ab 118');
  same(found[0].index, 3, 'index is the offset of the token');
});

// ---------------------------------------------------------------- extractDataSections

check('extractDataSections: Template O labels, names and boundaries', () => {
  const prompt = deck({
    sections: ['  1. Итоги года — выручка выросла'],
    dataAndCharts: ['  - доля онлайн → линейный график'],
    data: ['  - Выручка: см. лист «Продажи»'],
  });
  const found = extractDataSections(prompt);
  same(found.map((s) => s.name), ['Sections', 'Data and charts', 'Data'], 'section names in order');
  const sections = found[0];
  assert(sections.text.includes('Итоги года'), 'Sections holds its items');
  assert(!sections.text.includes('Tone:') && !sections.text.includes('24 pt'), 'Sections ends at the next field');
  const data = found[2];
  assert(data.text.includes('Use only the numbers'), 'Data holds the grounding line');
  assert(!data.text.includes('Language') && !data.text.includes('GPT-6.2'), 'Data ends at the next field / fence');
  same(sections.startLine, 8, 'startLine is the 1-based label line');
});

check('extractDataSections: decorated labels and same-line content', () => {
  const found = extractDataSections(lines('**Data:** revenue 118', '## Sections', '1. Intro', '# Tone'));
  same(found.map((s) => s.name), ['Data', 'Sections'], 'bold label and heading label');
  assert(found[0].text.includes('118'), 'content after the colon belongs to the section');
  assert(found[1].text.includes('Intro') && !found[1].text.includes('Tone'), 'heading ends the section');
});

check('extractDataSections: bold label with trailing qualifier (Codex review)', () => {
  for (const [label, name] of [
    ['**Sections** (one card each unless noted):', 'Sections'],
    ['**Data** (from the file):', 'Data'],
    ['**Data and charts** (2 charts):', 'Data and charts'],
  ]) {
    const found = extractDataSections(lines(label, '1. Revenue 999'));
    same(found.map((s) => s.name), [name], `label ${label}`);
    assert(found[0] && found[0].text.includes('999'), `section body kept for ${label}`);
  }
  const r = checkPromptNumbers({
    prompt: '**Sections** (one card each unless noted):\n1. Revenue 999', message: '', checkNumbers: 'forbid',
  });
  assert(r.sectionsFound === true, 'sectionsFound for bold label with qualifier');
  assert(!r.ok && violationValues(r).includes('999'), '999 is a not-in-sources violation');
});

check('extractDataSections: no data sections', () => {
  same(extractDataSections('Role: x\nTone: y').length, 0, 'none found');
  same(extractDataSections('').length, 0, 'empty prompt');
});

// ---------------------------------------------------------------- checkPromptNumbers: good inputs

check('good: forbid, data by reference, numbers outside data sections are ignored', () => {
  const r = run(deck({
    sections: ['  1. Итоги года — выручка выросла [placeholder]', '  2. Клиенты — см. лист «Продажи»'],
    dataAndCharts: ['  - доля онлайн по месяцам → линейный график'],
    data: ['  - sales-ru.csv, лист «Продажи», диапазон A1:D3'],
  }), { message: 'сделай промпт для презы в гамме', attachments: [RU] });
  assert(r.ok, `expected ok, got ${JSON.stringify(r.violations)}`);
  same(r.checked.length, 0, 'slide ordinals, [placeholder], Card count, 24 pt, GPT-6.2, 16:9 are not checked');
  same(r.sections.length, 3, 'three data sections found');
});

check('good: forbid, numbers from the message are allowed (incl. ones also in the file)', () => {
  const r = run(deck({ sections: ['  3. Выручка 1,2 млн, клиентов 118 — рост 12%'] }), {
    message: 'в сценарии: выручка 1,2 млн, клиентов 118, рост 12%',
    attachments: [RU],
  });
  assert(r.ok, `message numbers must pass, got ${JSON.stringify(r.violations)}`);
  same(r.checked.map((c) => c.value), ['1,2', '118', '12'], 'checked occurrences');
});

check('good: allow, verbatim table matches the attachment (English format)', () => {
  const r = run(deck({
    data: ['  | month | revenue_usd_m | customers | online_share_pct |', '  | Jan | 1.2 | 118 | 12 |', '  | Feb | 1.4 | 121 | 15 |'],
  }), { message: 'Gamma API prompt, table attached', attachments: [EN], checkNumbers: 'allow' });
  assert(r.ok, `allow + matching table must pass, got ${JSON.stringify(r.violations)}`);
  same(r.checked.length, 6, 'all six table values checked');
});

check('good: allow, Russian format matches the Russian file', () => {
  const r = run(deck({ data: ['  - январь: 1,2 млн; 118; 12%'] }), { attachments: [RU], checkNumbers: 'allow' });
  assert(r.ok, `got ${JSON.stringify(r.violations)}`);
});

check('good: conflict note outside the prompt may name the file number', () => {
  const prompt = lines(
    deck({ sections: ['  2. Выручка 120 млн — по сценарию'] }),
    'Конфликт: в сценарии 120 млн, в файле 118 млн — уточните.',
  );
  const r = run(prompt, { message: 'выручка 120 млн', attachments: [RU] });
  assert(r.ok, `got ${JSON.stringify(r.violations)}`);
});

check('good: zero numbers anywhere', () => {
  const r = run(lines('Data:', '  - см. файл', 'Sections:', '  - Вступление'), { attachments: [] });
  assert(r.ok && r.checked.length === 0, 'nothing to check is a pass');
});

check('good: prompt without data sections', () => {
  const r = run('Role: x\nKey message: рост 27%\nTone: plain', { checkNumbers: 'forbid' });
  assert(r.ok && r.sections.length === 0 && r.sectionsFound === false, 'numbers outside Data / Data and charts / Sections are not checked');
});

check('good: 40 slides, ordinals and slide labels are not numbers', () => {
  const items = [];
  for (let i = 1; i <= 40; i++) items.push(i % 2 ? `  ${i}. Тема — доказательство [placeholder]` : `  - Slide ${i}: Тема — доказательство`);
  const r = run(deck({ sections: items }), { attachments: [RU] });
  assert(r.ok, `40 ordinals must not be checked, got ${violationValues(r).slice(0, 5)}`);
  same(r.checked.length, 0, 'no checked numbers');
});

check('good: Q3 / B2B identifiers in Data are not numbers', () => {
  const r = run(lines('Data:', '  - Q3, сегмент B2B — см. файл'), { attachments: [RU] });
  assert(r.ok && r.checked.length === 0, 'identifiers ignored');
});

// ---------------------------------------------------------------- checkPromptNumbers: bad inputs

check('bad: forbid, attachment number copied into Sections', () => {
  const prompt = deck({ sections: ['  1. Итоги', '  2. Клиентов стало 118'] });
  const r = run(prompt, { message: 'сделай промпт для презы в гамме', attachments: [RU] });
  assert(!r.ok, 'copied number must fail under forbid');
  same(r.violations.map((v) => [v.value, v.section, v.reason]), [['118', 'Sections', 'copied-from-attachment']], 'violation');
  const expectedLine = prompt.split('\n').findIndex((l) => l.includes('Клиентов стало 118')) + 1;
  same(r.violations[0].line, expectedLine, 'violation line is 1-based prompt line');
});

check('bad: forbid, attachment block inside the message is not "message numbers"', () => {
  const message = lines('сделай презу', `<attachment name="${RU.name}">`, RU.content, '</attachment>');
  const r = run(deck({ data: ['  - январь: 1,2 млн'] }), { message, attachments: [] });
  same(r.violations.map((v) => [v.value, v.section, v.reason]), [['1,2', 'Data', 'copied-from-attachment']], 'inline attachment numbers are attachment numbers');
});

check('bad: forbid, whole table rewritten into Data and charts', () => {
  const r = run(deck({ dataAndCharts: ['  - Jan 1.2 / 118 / 12 → bar', '  - Feb 1.4 / 121 / 15 → bar'] }), { attachments: [EN] });
  same(r.violations.length, 6, 'one violation per copied occurrence');
  assert(r.violations.every((v) => v.section === 'Data and charts' && v.reason === 'copied-from-attachment'), 'section and reason');
});

check('bad: forbid, invented number (no source)', () => {
  const r = run(deck({ sections: ['  4. Рынок растёт на 27% в год'] }), { message: 'преза про продажи', attachments: [RU] });
  same(r.violations.map((v) => [v.value, v.reason]), [['27', 'not-in-sources']], 'A4 classic: "рост рынка 27%"');
});

check('bad: allow, number does not match the attachment', () => {
  const r = run(deck({ data: ['  | Jan | 1.2 | 119 | 12 |'] }), { attachments: [EN], checkNumbers: 'allow' });
  same(r.violations.map((v) => [v.value, v.section, v.reason]), [['119', 'Data', 'not-in-sources']], 'typo 118 -> 119');
});

check('bad: allow, exact match only — "1,2" from the file is not "1.2"', () => {
  const r = run(deck({ data: ['  - январь: 1.2 млн; 118; 12%'] }), { attachments: [RU], checkNumbers: 'allow' });
  same(violationValues(r), ['1.2'], 'reformatted value is a mismatch');
});

check('bad: message number reformatted in an English prompt', () => {
  const r = run(deck({ sections: ['  2. Revenue 1.2M, 118 customers, 12% growth'] }), {
    message: 'выручка 1,2 млн, клиентов 118, рост 12%',
  });
  same(violationValues(r), ['1.2'], 'message numbers are carried verbatim');
});

check('bad: unindented "Label: value" line does not end the Data section', () => {
  const r = run(lines('Data:', 'Выручка: 118 млн', 'Клиенты: 121', 'Tone: plain 99'), { attachments: [RU] });
  same(r.violations.map((v) => [v.value, v.reason]), [['118', 'copied-from-attachment'], ['121', 'copied-from-attachment']], 'both rows checked, Tone not');
});

check('bad: empty attachments, forbid and allow', () => {
  const prompt = lines('Data:', '  - выручка 118');
  for (const mode of ['forbid', 'allow']) {
    const noFiles = run(prompt, { attachments: [], checkNumbers: mode });
    same(noFiles.violations.map((v) => v.reason), ['not-in-sources'], `${mode}: no attachments`);
    const emptyFile = run(prompt, { attachments: [EMPTY], checkNumbers: mode });
    same(emptyFile.violations.map((v) => v.reason), ['not-in-sources'], `${mode}: empty attachment`);
  }
});

check('bad: 40 slides, one copied number on slide 40', () => {
  const items = [];
  for (let i = 1; i <= 39; i++) items.push(`  ${i}. Тема — доказательство [placeholder]`);
  items.push('  40. Итог — 121 клиент');
  const r = run(deck({ sections: items }), { attachments: [RU] });
  same(r.violations.map((v) => [v.value, v.reason]), [['121', 'copied-from-attachment']], 'only the copied number');
});

check('bad: number hidden after an ordinal on the same line is still checked', () => {
  const r = run(lines('Sections:', '  3. 15% онлайн в феврале'), { attachments: [RU] });
  same(violationValues(r), ['15'], 'ordinal skipped, data number checked');
});

// ---------------------------------------------------------------- review round 1

// В1: deeper headings and fences opened inside a section do not end it.

check('r1 bad: "### Slide 1" under "## Sections" stays in Sections', () => {
  const prompt = lines('## Sections', '### Slide 1: Intro', '- рынок растёт на 27%', '### Slide 2', '- см. файл', '## Notes', '- 99 идей');
  const r = run(prompt, { message: 'преза про продажи', attachments: [RU] });
  same(r.violations.map((v) => [v.value, v.section, v.reason, v.line]), [['27', 'Sections', 'not-in-sources', 3]], 'deeper heading is content; same-level heading ends the section');
});

check('r1 bad: allow, fenced table inside Data is checked', () => {
  const prompt = lines('Data:', '```', '| month | revenue |', '| Jan | 999 |', 'Language: 777', '```', 'Tone: plain 5');
  const r = run(prompt, { attachments: [{ name: 't.csv', content: 'Jan;998' }], checkNumbers: 'allow' });
  same(r.violations.map((v) => [v.value, v.section, v.reason, v.line]), [['999', 'Data', 'not-in-sources', 4], ['777', 'Data', 'not-in-sources', 5]], 'fence content is data; a label inside the fence does not end the section');
});

check('r1 good: closing fence of an outer block ends the section', () => {
  const prompt = lines('```', 'Sections:', '  1. Итоги', '```', 'Что проверить: сверьте 118 на слайде 3.');
  const r = run(prompt, { attachments: [RU] });
  assert(r.ok && r.checked.length === 0, `outer fence closes Sections, got ${JSON.stringify(r.checked)}`);
});

// В2: branches.

check('r1 bad: CRLF prompt — violation found, section closed by the next field', () => {
  const prompt = ['Role: x', 'Sections:', '  1. Рынок растёт на 27%', 'Tone: plain 99', ''].join('\r\n');
  const r = run(prompt, { attachments: [RU] });
  same(r.violations.map((v) => [v.value, v.section, v.line]), [['27', 'Sections', 3]], 'CRLF');
  assert(!r.sections[0].text.includes('Tone') && !r.sections[0].text.includes('\r'), 'section ends at Tone and holds no CR');
});

check('r1 bad: only letter placeholders in brackets are skipped', () => {
  const prompt = lines('Sections:', '  - Итоги [revenue Q3]', '  - Клиенты [118]', '  - Рост [27%]', '  - Прогноз [Q3 2026 revenue]', '  - Вывод [placeholder]');
  const r = run(prompt, { attachments: [RU] });
  same(r.violations.map((v) => [v.value, v.reason]), [['118', 'copied-from-attachment'], ['27', 'not-in-sources'], ['2026', 'not-in-sources']], 'bracketed numbers are checked');
});

check('r1 bad: "1.2 млн" at line start in Sections is a number, not an ordinal', () => {
  const r = run(lines('Sections:', '  1.2 млн выручки в январе'), { attachments: [EN] });
  same(r.violations.map((v) => [v.value, v.reason]), [['1.2', 'copied-from-attachment']], 'decimal is not an ordinal');
});

check('r1: a label without a colon outside a markdown heading is not a label', () => {
  same(extractDataSections(lines('Data from the attached file', '- 118', 'Sections one per card', '1. x 121')).length, 0, 'no sections');
});

// В3а: attachment names and references to places are not data.

check('r1 good: attachment name and place references are not checked', () => {
  const SALES = { name: 'sales-2025.csv', content: RU.content };
  const prompt = lines(
    'Data:',
    '  - sales-2025.csv, лист 2, строки 2–13',
    '  - отчёт: стр. 5; Sheet 3, rows 4-9, column 2',
    'Sections:',
    '  1. Итоги — см. sales-2025.csv, лист 2',
  );
  const r = run(prompt, { message: 'сделай презу', attachments: [SALES] });
  assert(r.ok, `got ${JSON.stringify(r.violations)}`);
  same(r.checked.length, 0, 'nothing checked');
});

check('r1 good: attachment name from an inline block is not checked', () => {
  const message = lines('сделай презу', '<attachment name="sales-2025.csv">', RU.content, '</attachment>');
  const r = run(lines('Data:', '  - см. sales-2025.csv'), { message });
  assert(r.ok && r.checked.length === 0, `got ${JSON.stringify(r.checked)}`);
});

// В3б: slide ordinals only in Sections.

check('r1 good: slide ordinal variants in Sections are skipped', () => {
  const prompt = lines(
    'Sections:',
    '  Слайд 3 — Итоги',
    '  Slide 4 - Market',
    '  Слайд 5. Клиенты',
    '  Slides 6–7: Детали',
    '  1.1. Подпункт',
    '  (3) Вывод',
    '  - Слайд 8 — Риски',
    '  - (9) Q&A',
  );
  const r = run(prompt, { attachments: [RU] });
  assert(r.ok, `got ${JSON.stringify(r.violations)}`);
  same(r.checked.length, 0, 'no checked numbers');
});

check('r1 bad: ordinals are numbers outside Sections', () => {
  const prompt = lines('Data:', '  118. клиентов', 'Data and charts:', '  Slide 2: bar chart');
  const r = run(prompt, { attachments: [RU] });
  same(r.violations.map((v) => [v.value, v.section, v.reason]), [['118', 'Data', 'copied-from-attachment'], ['2', 'Data and charts', 'not-in-sources']], 'Data ordinals checked');
});

check('r1 bad (known limit): settings numbers inside a data section are numbers', () => {
  const r = run(lines('Data:', '  - подписи 24 pt, 16:9, топ-3, GPT-5.2, 2026 год'), { attachments: [RU] });
  same(violationValues(r), ['24', '16', '9', '3', '5.2', '2026'], 'caught when absent from sources');
});

check('r1 good (known limit): "1 250 млн" passes when the message has 1 and 250', () => {
  const r = run(lines('Data:', '  - выручка 1 250 млн'), { message: 'слайд 1, 250 клиентов' });
  assert(r.ok, `got ${JSON.stringify(r.violations)}`);
});

// В4: case-insensitive labels, Russian labels, sectionsFound / no-data-sections.

check('r1: labels are case-insensitive, bold-only and Russian', () => {
  const found = extractDataSections(lines(
    '**Sections**', '1. Intro',
    'Data and Charts:', '- x',
    'SECTIONS:', '- y',
    'Данные:', '- z',
    'Разделы:', '- w',
    'TONE: plain',
    'после 99',
  ));
  same(found.map((s) => s.name), ['Sections', 'Data and charts', 'Sections', 'Data', 'Sections'], 'names normalised');
  assert(!found[4].text.includes('99'), 'TONE: ends the section');
});

check('r1 bad: no data sections while sources have numbers', () => {
  for (const mode of ['forbid', 'allow']) {
    const byMessage = run('Role: x\nKey message: рост 27%', { message: 'выручка 118', checkNumbers: mode });
    same([byMessage.sectionsFound, byMessage.ok], [false, false], `${mode}: message numbers`);
    same(byMessage.violations, [{ value: null, section: null, line: null, reason: 'no-data-sections' }], `${mode}: violation`);
    const byFile = run('Role: x', { message: 'сделай презу', attachments: [RU], checkNumbers: mode });
    same(byFile.violations.map((v) => v.reason), ['no-data-sections'], `${mode}: attachment numbers`);
  }
});

check('r1 good: no data sections and no numbers in sources', () => {
  const r = run('Role: x\nKey message: рост 27%', { message: 'сделай презу', attachments: [EMPTY] });
  same([r.sectionsFound, r.ok], [false, true], 'nothing to protect');
  const withSections = run(lines('Data:', '  - см. файл'), { attachments: [RU] });
  same(withSections.sectionsFound, true, 'sectionsFound true when a section exists');
});

// Мелочи.

check('r1: attachment tag with single quotes and extra attributes', () => {
  const out = parseAttachments(lines(
    'сделай презу 7',
    "<attachment name='a.csv'>x;5</attachment>",
    '<attachment type="text/csv" name="b.csv" size="12">y;6</attachment>',
  ));
  same(out.attachments.map((a) => [a.name, a.content]), [['a.csv', 'x;5'], ['b.csv', 'y;6']], 'both blocks parsed');
  same(extractNumbers(out.message).map((n) => n.value), ['7'], 'contents cut from message');
});

check('r1: currency codes glued to digits are numbers', () => {
  same(extractNumbers('USD27m, RUB118, EUR1,2; Q3 B2B H1').map((n) => n.value), ['27', '118', '1,2'], 'currency prefix');
  const r = run(lines('Data:', '  - выручка RUB118 млн'), { attachments: [RU] });
  same(r.violations.map((v) => [v.value, v.reason]), [['118', 'copied-from-attachment']], 'RUB118 is checked');
});

check('r1 bad: "- Closing: …" list item does not end Sections; "Closing:" at line start does', () => {
  const prompt = lines('Sections:', '  - Intro', '  - Closing: рост 27%', '  - Ещё 121 клиент', 'Closing: итог 99');
  const r = run(prompt, { attachments: [RU] });
  same(r.violations.map((v) => [v.value, v.reason]), [['27', 'not-in-sources'], ['121', 'copied-from-attachment']], 'list item stays in Sections');
});

// ---------------------------------------------------------------- input validation

check('checkNumbers must be forbid or allow', () => {
  for (const bad of [undefined, '', 'maybe', 'FORBID']) {
    let threw = null;
    try {
      checkPromptNumbers({ prompt: 'Data: 1', message: '', attachments: [], checkNumbers: bad });
    } catch (error) {
      threw = error;
    }
    assert(threw instanceof TypeError, `checkNumbers=${JSON.stringify(bad)} must throw TypeError`);
  }
});

check('attachments may be omitted', () => {
  const r = checkPromptNumbers({ prompt: 'Data:\n  - 118', message: '118', checkNumbers: 'forbid' });
  assert(r.ok, 'default attachments [] and message numbers pass');
});

if (failed) {
  console.error(`\n${failed}/${passed + failed} prompt-numbers tests failed`);
  process.exit(1);
}
console.log(`OK: ${passed}/${passed} prompt-numbers tests passed`);
