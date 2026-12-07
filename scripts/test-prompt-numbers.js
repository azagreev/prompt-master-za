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
//   Cuts every `<attachment name="…">…</attachment>` block out of a user turn.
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
//   `index` is the offset of the token in `text`.
//
// extractDataSections(prompt: string) -> Section[]
//   Section = { name: 'Data' | 'Data and charts' | 'Sections', text: string, startLine: number }
//   A section starts at a line that, after optional leading `#`s, `**` or list
//   marker, begins with exactly one of those labels, optionally followed by a
//   parenthetical, then ':' — e.g. "Data:", "**Data:**", "**Data**:",
//   "Data and charts:", "Sections (one card each unless noted):"; in a markdown
//   heading ("## Sections") the colon is optional. Text after the colon on the same
//   line belongs to the section. "Data and charts" is its own name, never "Data".
//   A section ends at the next line that starts another Template O field
//   (Role, Audience, Goal / outcome, Key message, Delivery, Narrative,
//   Card count, Target slides, Sections, Tone, Text density, Visuals, Layout,
//   Exclusions, Language, Data, Data and charts, Closing, Assumed settings,
//   Recommended setup — with the same optional decoration, incl. "⚙️"), a
//   markdown heading, a code fence (```), or end of text. An arbitrary
//   "Label: value" line (e.g. "Выручка: 118 млн") does NOT end a section.
//   startLine is 1-based (line of the label).
//
// checkPromptNumbers({ prompt, message, attachments, checkNumbers }) -> Result
//   prompt:       the skill's answer (or just the prompt block).
//   message:      the user's turn; may itself contain <attachment> blocks, which
//                 are parsed out and added to `attachments` (their numbers are
//                 NOT message numbers).
//   attachments:  Attachment[] (optional, default []).
//   checkNumbers: 'forbid' | 'allow' (required; anything else -> throws TypeError).
//   Only numbers inside extractDataSections(prompt) are checked. Inside a
//   section are skipped: anything in square brackets ("[placeholder]",
//   "[Q3 2026 revenue]"), and a slide ordinal at the start of a line
//   ("1.", "12)", "Slide 3:", "Слайд 3:", optionally after "-" or "*").
//   Each remaining occurrence is checked by exact `value`:
//     in message numbers                       -> fine (both modes);
//     forbid: else in attachment numbers       -> violation 'copied-from-attachment';
//     allow:  else in attachment numbers       -> fine;
//     else                                     -> violation 'not-in-sources'.
//   Result = {
//     ok: boolean,                      // violations.length === 0
//     checkNumbers: 'forbid' | 'allow',
//     sections: Section[],
//     checked:    { value, section, line }[],          // every checked occurrence
//     violations: { value, section, line, reason }[],  // one per bad occurrence
//   }
//   line is the 1-based line number in `prompt`.
//
// Limits (to be written in the library's header): numbers in words ("вдвое",
// "рекордный") are not caught — judge B10 does that; a matching value does not
// prove the number sits in the right row, metric or period.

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
  assert(r.ok && r.sections.length === 0, 'numbers outside Data / Data and charts / Sections are not checked');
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
