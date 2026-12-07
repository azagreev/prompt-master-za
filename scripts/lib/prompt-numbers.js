'use strict';

// A4 "no new numbers": offline check that a generated presentation prompt does
// not carry numbers it has no right to carry (spec 0002, "A4 — скрипт без модели";
// spec 0003, piece K2). No model calls, no network, no dependencies.
// Contract and examples: scripts/test-prompt-numbers.js.
//
// Exports: parseAttachments, extractNumbers, extractDataSections, checkPromptNumbers.
//
// Limits (by design, do not "fix" them here; K9 must know them):
//  - Numbers written in words ("вдвое", "рекордный", "twice") are not caught;
//    that is the job of the judge (B10).
//  - A matching value does not prove that the number sits in the right row,
//    metric or period: "118" taken from another column still passes.
//  - Matching is by exact text: "1,2" and "1.2" are different values.
//  - Whitespace splits numbers: "1 250 млн" passes when the sources have 1 and 250.
//  - Only attachment names, place references (лист 2, строки 2–13, sheet 3, …),
//    letter placeholders in brackets and slide ordinals in Sections are "not
//    data". Any other number inside a data section is a number: "24 pt", "16:9",
//    "топ-3", "GPT-5.2", "2026 год" are violations if the sources lack them.
//    Such settings belong in Visuals, Layout, Assumed settings.
//  - Attachments are read as plain text. CSV with a comma as the field
//    separator is not supported (the comma is read as a decimal separator);
//    use ';' or tab-separated files.
//  - Only the Data, Data and charts and Sections fields are checked (labels in
//    English, plus Russian "Данные" and "Разделы"). If none is found while the
//    sources hold numbers, the result is one 'no-data-sections' violation.

const MODES = ['forbid', 'allow'];
const DATA_LABELS = ['Data and charts', 'Data', 'Sections'];
const OTHER_LABELS = [
  'Role', 'Audience', 'Goal / outcome', 'Key message', 'Delivery', 'Narrative',
  'Card count', 'Target slides', 'Tone', 'Text density', 'Visuals', 'Layout',
  'Exclusions', 'Language', 'Closing', 'Assumed settings', 'Recommended setup',
];
// Written label -> canonical name.
const ALIASES = new Map([
  ...[...DATA_LABELS, ...OTHER_LABELS].map((n) => [n.toLowerCase(), n]),
  ['данные', 'Data'],
  ['разделы', 'Sections'],
]);
const CURRENCIES = ['USD', 'EUR', 'RUB', 'GBP', 'CNY', 'JPY', 'CHF', 'KZT', 'UAH', 'BYN'];

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
}

const LABEL_NAMES = [...ALIASES.keys()].sort((a, b) => b.length - a.length);
const GEAR = '(?:\\u2699\\uFE0F?[ \\t]*)?';
// 1: heading #s, 2: opening **, 3: name, 4: ** before colon, 5: colon, 6: rest.
const LABEL_RE = new RegExp(
  '^ {0,3}(#{1,6}[ \\t]+)?' + GEAR + '(\\*\\*)?[ \\t]*' + GEAR +
  '(' + LABEL_NAMES.map(escapeRe).join('|') + ')' +
  '[ \\t]*(?:\\([^)\\n]*\\))?[ \\t]*(\\*\\*)?[ \\t]*(?:\\([^)\\n]*\\))?[ \\t]*(:)?(.*)$',
  'iu'
);
const HEADING_RE = /^ {0,3}(#{1,6})(?:[ \t]|$)/;
const FENCE_RE = /^\s*```/;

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

function gluedToCurrency(src, index) {
  if (index < 3) return false;
  if (!CURRENCIES.includes(src.slice(index - 3, index))) return false;
  return index === 3 || !/[\p{L}\d]/u.test(src[index - 4]);
}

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

function matchLabel(line) {
  const m = LABEL_RE.exec(line);
  if (!m) return null;
  const [, heading, boldOpen, written, boldClose, colon, rest] = m;
  const name = ALIASES.get(written.toLowerCase());
  if (colon) return { name, rest };
  // Without ':' only a markdown heading or a whole bold line is a label;
  // "Data from the file" is not.
  if (rest.trim() !== '') return null;
  if (heading || (boldOpen && boldClose)) return { name, rest };
  return null;
}

function extractDataSections(prompt) {
  const lines = String(prompt).split(/\r?\n/);
  const sections = [];
  let current = null;
  let inFence = false; // fence state of the whole prompt
  const close = () => {
    if (current) sections.push({ name: current.name, text: current.lines.join('\n'), startLine: current.startLine });
    current = null;
  };
  const open = (label, i, headingLevel) => {
    if (!DATA_LABELS.includes(label.name)) return;
    current = {
      name: label.name,
      startLine: i + 1,
      lines: [label.rest],
      headingLevel,
      labelInFence: inFence,
      innerFence: false,
    };
  };
  lines.forEach((line, i) => {
    const isFence = FENCE_RE.test(line);
    if (current && current.innerFence) {
      // A fence opened inside the section: everything up to its end is content.
      current.lines.push(line);
      if (isFence) {
        current.innerFence = false;
        inFence = !inFence;
      }
      return;
    }
    if (isFence) {
      inFence = !inFence;
      if (!current) return;
      if (current.labelInFence) {
        close(); // closing fence of the block the label sat in
      } else {
        current.innerFence = true;
        current.lines.push(line);
      }
      return;
    }
    const label = matchLabel(line);
    const heading = HEADING_RE.exec(line);
    if (label) {
      close();
      open(label, i, heading ? heading[1].length : null);
      return;
    }
    if (current && heading) {
      const level = heading[1].length;
      if (current.headingLevel === null || level <= current.headingLevel) {
        close();
        return;
      }
    }
    if (current) current.lines.push(line);
  });
  close();
  return sections;
}

// Slide ordinal at the start of a Sections line: "1.", "12)", "(3)", "1.1.",
// "Slide 3:", "Слайд 3 — …", "Slides 6–7:", "### Slide 1". "1.2 млн" is not one.
const ORDINAL_RE = new RegExp(
  '^\\s*(?:#{1,6}\\s*)?(?:\\*\\*)?(?:[-*+]\\s+)?(?:\\*\\*)?' +
  '(?:\\d+(?:\\.\\d+)*[.)](?!\\d)' +
  '|\\(\\d+\\)' +
  '|(?:slides?|слайд(?:ы|а)?)\\s+\\d+(?:\\s*[–—-]\\s*\\d+)?(?=\\s*(?::|\\.(?!\\d)|[–—-]|$)))',
  'iu'
);
// Reference to a place in a source: "лист 2", "строки 2–13", "стр. 5", "Sheet 3".
const PLACE_RE = new RegExp(
  '(?<![\\p{L}\\d])(?:листы|лист|строки|строка|строк|страница|стр\\.|столбец|sheet|rows|row|page|p\\.|column)' +
  '\\s*\\d+(?:\\s*[–—-]\\s*\\d+)?',
  'giu'
);

function blank(s) {
  return s.replace(/[^\n]/g, ' ');
}

// Blanks what is "not data" in one data-section line, keeping offsets.
// Brackets need no handling: a letter placeholder has no numbers to check, and
// a bracket with a number ("[118]", "[Q3 2026 revenue]") must be checked.
function maskNotData(raw, sectionName, names) {
  let text = raw;
  for (const name of names) text = text.split(name).join(blank(name));
  text = text.replace(PLACE_RE, blank);
  if (sectionName === 'Sections') {
    const ord = ORDINAL_RE.exec(text);
    if (ord) text = blank(ord[0]) + text.slice(ord[0].length);
  }
  return text;
}

function checkPromptNumbers({ prompt, message, attachments = [], checkNumbers } = {}) {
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
  const names = [...new Set(allAttachments.map((a) => a.name).filter(Boolean))]
    .sort((a, b) => b.length - a.length);

  const sections = extractDataSections(prompt || '');
  const checked = [];
  const violations = [];
  for (const section of sections) {
    section.text.split('\n').forEach((raw, i) => {
      const line = section.startLine + i;
      const text = maskNotData(raw, section.name, names);
      for (const { value } of extractNumbers(text)) {
        checked.push({ value, section: section.name, line });
        if (messageValues.has(value)) continue;
        const inAttachment = attachmentValues.has(value);
        if (inAttachment && checkNumbers === 'allow') continue;
        violations.push({
          value,
          section: section.name,
          line,
          reason: inAttachment ? 'copied-from-attachment' : 'not-in-sources',
        });
      }
    });
  }
  if (sections.length === 0 && (messageValues.size > 0 || attachmentValues.size > 0)) {
    violations.push({ value: null, section: null, line: null, reason: 'no-data-sections' });
  }
  return {
    ok: violations.length === 0,
    checkNumbers,
    sectionsFound: sections.length > 0,
    sections,
    checked,
    violations,
  };
}

module.exports = { parseAttachments, extractNumbers, extractDataSections, checkPromptNumbers };
