'use strict';

// A4 "no new numbers": offline check that a paste-ready presentation prompt does
// not carry numbers it has no right to carry (spec 0002, "A4 — скрипт без модели";
// spec 0003, pieces K2 and K2b; issue #50). No model calls, no network, no
// dependencies. Contract and examples: scripts/test-prompt-numbers.js.
//
// Exports: parseAttachments, extractNumbers, extractPrompt, checkPromptNumbers.
//
// What is checked: EVERY number of the paste-ready prompt — the body of the
// first fenced code block of the answer; with no fenced block, the whole
// answer. Labels and sections are not parsed. Text outside the block (notes,
// "what to check", settings tables, a second code block) is not checked.
// "Not data" is decided by the FORM of a number (classes (а)–(д), see
// notDataSpans); everything else, years and percentages included, is data and
// must be found in the message (or, under 'allow', in an attachment).
//
// Limits (by design, do not "fix" them here; K9 must know them):
//  - Numbers written in words ("вдвое", "рекордный", "twice") are not caught;
//    that is the job of the judge (B10).
//  - A matching value does not prove that the number sits in the right row,
//    metric or period: "118" taken from another column still passes.
//  - Matching is by exact text: "1,2" and "1.2" are different values, so a
//    Russian request ("1,2 млн руб") answered with an English prompt
//    ("MRR 1.2M RUB") is red. Spec 0002 keeps one number format per synthetic
//    scenario instead of normalising formats.
//  - Whitespace splits numbers: "1 250 млн" passes when the sources have 1 and 250.
//  - Class (б) reads "in" as inches: "27 in Q3" is not checked.
//  - Class (в) reads any letter-hyphen-digits as an identifier: "рост-27" is
//    not checked.
//  - Only the first fenced block is checked: a second prompt block (rare; split
//    mode keeps Prompt 1..N in one block) is not.
//  - Only the first ordinal of a line is "not data": "1. Problem  2. Solution"
//    on one line reports 2; "[section 1: problem]" inside a JSON string is data.
//  - Attachments are read as plain text. CSV with a comma as the field
//    separator is not supported (the comma is read as a decimal separator);
//    use ';' or tab-separated files.

const MODES = ['forbid', 'allow'];
const CURRENCIES = ['USD', 'EUR', 'RUB', 'GBP', 'CNY', 'JPY', 'CHF', 'KZT', 'UAH', 'BYN'];

// ---------------------------------------------------------------- inputs

function parseAttachments(text) {
  const attachments = [];
  const re = /<attachment(\s[^>]*)?>([\s\S]*?)<\/attachment>/g;
  const message = String(text).replace(re, (_, attrs = '', content) => {
    const m = /(?:^|\s)name\s*=\s*(?:"([^"]*)"|'([^']*)')/.exec(attrs);
    const name = m ? (m[1] !== undefined ? m[1] : m[2]) : '';
    attachments.push({ name, content: content.replace(/^\r?\n/, '').replace(/\r?\n$/, '') });
    return '';
  });
  return { message, attachments };
}

// <A4:currency>
function gluedToCurrency(src, index) {
  if (index < 3) return false;
  if (!CURRENCIES.includes(src.slice(index - 3, index))) return false;
  return index === 3 || !/[\p{L}\d]/u.test(src[index - 4]);
}
// </A4:currency>

// The tokenizer. Digits glued to a preceding letter or digit are an identifier
// (the letter-glued half of class (в)), except after a currency code.
function extractNumbers(text) {
  const out = [];
  const re = /\d+(?:[.,]\d+)?/g;
  const src = String(text);
  let m;
  while ((m = re.exec(src)) !== null) {
    const prev = m.index > 0 ? src[m.index - 1] : '';
    if (prev && /[\p{L}\d]/u.test(prev) && !gluedToCurrency(src, m.index)) continue;
    out.push({ value: m[0], index: m.index });
  }
  return out;
}

// ---------------------------------------------------------------- the paste-ready prompt

const FENCE_OPEN_RE = /^ {0,3}(`{3,}|~{3,})(.*)$/;

function fenceCloses(line, open) {
  const m = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line);
  return Boolean(m) && m[1][0] === open[0] && m[1].length >= open.length;
}

// <A4:extract-prompt>
// The body of the first CommonMark fenced block (``` or ~~~, 3+ long, at most
// 3 spaces of indent; a backtick info string may not hold '`'), closed by the
// first fence of the same character at least as long; unclosed runs to the end.
// With no fenced block, the whole answer. startLine is the 1-based answer line
// of the first body line.
function extractPrompt(answer) {
  const rows = String(answer).split(/\r?\n/);
  for (let i = 0; i < rows.length; i++) {
    const m = FENCE_OPEN_RE.exec(rows[i]);
    if (!m || (m[1][0] === '`' && m[2].includes('`'))) continue;
    let end = rows.length;
    for (let j = i + 1; j < rows.length; j++) {
      if (fenceCloses(rows[j], m[1])) {
        end = j;
        break;
      }
    }
    return { text: rows.slice(i + 1, end).join('\n'), startLine: i + 2 };
  }
  return { text: rows.join('\n'), startLine: 1 };
}
// </A4:extract-prompt>

// ---------------------------------------------------------------- classes (а)–(д)

// (а) Line decoration before an ordinal: spaces, '#'s, '>', the first table
// '|', list markers, emphasis marks, emoji.
const DECORATION_RE = /^(?:\s+|#{1,6}(?=\s)|>|\||[-+](?=\s)|\*+|_+|[\p{Extended_Pictographic}️‍]+)/u;
const ORDINAL_RE = new RegExp(
  '^(?:\\d+(?:\\.\\d+)*[.)](?!\\d)' +
  '|\\(\\d+\\)' +
  '|(?:slides?|слайд(?:ы|а)?|cards?|карточк[аи]|section|раздел)\\s+\\d+(?:\\s*[–—-]\\s*\\d+)?(?![.,]?\\d))',
  'iu'
);

function ordinalSpans(line) {
  let at = 0;
  for (;;) {
    const m = DECORATION_RE.exec(line.slice(at));
    if (!m) break;
    at += m[0].length;
  }
  const m = ORDINAL_RE.exec(line.slice(at));
  return m ? [[at, at + m[0].length]] : [];
}

// (б) Layout unit, aspect ratio, resolution.
const LAYOUT_RES = [
  /(?<![\d.,])\d+(?:[.,]\d+)? ?(?:pt|px|in|cm|mm|em)(?![\p{L}\d])/giu,
  /(?<![\d.,:])\d+:\d+(?![\d:])/g,
  /(?<![\d.,])\d+[×xX]\d+(?!\d)/g,
];

// (в) Identifier joined to a letter by a hyphen ("GPT-5.2", "топ-3", "COVID-19").
// Glued identifiers ("Q3", "B2B") are already skipped by extractNumbers.
const HYPHEN_ID_RE = /(?<=\p{L}-)\d+(?:[.,]\d+)?/gu;

// (г) Structure count directly before slide(s), card(s), section(s), слайд…,
// карточ…, раздел….
const STRUCTURE_RE = /(?<![\d.,])\d+(?=[^\S\r\n]+(?:slides?|cards?|sections?|слайд\p{L}*|карточ\p{L}*|раздел\p{L}*)(?![\p{L}]))/giu;

// (д) A place in a source: "лист 2", "строки 2–13", "стр. 5", "Sheet 3, rows 4-9".
const PLACE_RE = new RegExp(
  '(?<![\\p{L}\\d])(?:листы|лист|строки|строка|строк|страница|стр\\.|столбец|sheet|rows|row|page|p\\.|column)' +
  '\\s*\\d+(?:\\s*[–—-]\\s*\\d+)?',
  'giu'
);

function regexSpans(line, re) {
  return [...line.matchAll(re)].map((m) => [m.index, m.index + m[0].length]);
}

function nameSpans(line, names) {
  const spans = [];
  for (const name of names) {
    for (let i = line.indexOf(name); i !== -1; i = line.indexOf(name, i + name.length)) {
      spans.push([i, i + name.length]);
    }
  }
  return spans;
}

// Character spans of one prompt line whose numbers are "not data".
function notDataSpans(line, names) {
  const spans = [];
  // <A4:class-a>
  spans.push(...ordinalSpans(line));
  // </A4:class-a>
  // <A4:class-b>
  for (const re of LAYOUT_RES) spans.push(...regexSpans(line, re));
  // </A4:class-b>
  spans.push(...regexSpans(line, HYPHEN_ID_RE));
  spans.push(...regexSpans(line, STRUCTURE_RE));
  spans.push(...nameSpans(line, names));
  spans.push(...regexSpans(line, PLACE_RE));
  return spans;
}

// ---------------------------------------------------------------- the check

function checkPromptNumbers({ answer, prompt, message, attachments = [], checkNumbers } = {}) {
  if (!MODES.includes(checkNumbers)) {
    throw new TypeError(`checkNumbers must be 'forbid' or 'allow', got ${JSON.stringify(checkNumbers)}`);
  }
  const parsed = parseAttachments(message || '');
  const allAttachments = [...(attachments || []), ...parsed.attachments];
  const messageValues = new Set(extractNumbers(parsed.message).map((n) => n.value));
  const attachmentValues = new Set();
  for (const a of allAttachments) {
    for (const n of extractNumbers(a.content || '')) attachmentValues.add(n.value);
  }
  const names = [...new Set(allAttachments.map((a) => a.name).filter(Boolean))];

  const block = extractPrompt(answer !== undefined ? answer : (prompt || ''));
  const checked = [];
  const violations = [];
  block.text.split('\n').forEach((row, i) => {
    const line = block.startLine + i;
    const spans = notDataSpans(row, names);
    for (const { value, index } of extractNumbers(row)) {
      if (spans.some(([a, b]) => a <= index && index + value.length <= b)) continue;
      checked.push({ value, line });
      if (messageValues.has(value)) continue;
      const inAttachment = attachmentValues.has(value);
      if (inAttachment && checkNumbers === 'allow') continue;
      violations.push({ value, line, reason: inAttachment ? 'copied-from-attachment' : 'not-in-sources' });
    }
  });
  return { ok: violations.length === 0, checkNumbers, checked, violations };
}

module.exports = { parseAttachments, extractNumbers, extractPrompt, checkPromptNumbers };
