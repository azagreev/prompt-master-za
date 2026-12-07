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
//  - Only the Data, Data and charts and Sections fields are checked (plus the
//    Russian "Данные", "Данные и графики", "Разделы"). If none is found while
//    the sources hold numbers, the result is one 'no-data-sections' violation.
//  - (K2b) Labels are recognised by one rule: normalise the line (NFKC, spaces,
//    line prefixes, emphasis), then compare the NAME. A label-shaped line with
//    an unknown name whose body holds a number is an 'unknown-label' violation
//    (closed on skip). A plain unknown "Name: text" with text after the colon
//    is running text, so an unrecognised synonym written inline
//    ("Slides: 1. Revenue 999") is still not checked.
//  - Look-alike letters are not folded: "Раздeлы" (Latin e) is an unknown name,
//    caught only through 'unknown-label'.

const MODES = ['forbid', 'allow'];
const DATA_LABELS = ['Data and charts', 'Data', 'Sections'];
const OTHER_LABELS = [
  'Role', 'Audience', 'Goal / outcome', 'Key message', 'Delivery', 'Narrative',
  'Card count', 'Target slides', 'Tone', 'Text density', 'Visuals', 'Layout',
  'Exclusions', 'Language', 'Closing', 'Assumed settings', 'Recommended setup',
];
const CURRENCIES = ['USD', 'EUR', 'RUB', 'GBP', 'CNY', 'JPY', 'CHF', 'KZT', 'UAH', 'BYN'];

// ---------------------------------------------------------------- label normalisation

// Step 4 of the rule: the comparable form of a name.
function normalizeName(name) {
  return name
    .toLowerCase()
    .replace(/\s*(?:&amp;|&|\/)\s*/g, ' and ')
    .replace(/\s+и\s+/g, ' and ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Normalised written name -> canonical Template O name.
const KNOWN_NAMES = new Map([
  ...[...DATA_LABELS, ...OTHER_LABELS].map((n) => [normalizeName(n), n]),
  [normalizeName('Данные'), 'Data'],
  [normalizeName('Данные и графики'), 'Data and charts'],
  [normalizeName('Разделы'), 'Sections'],
]);

const OPEN_MARK_RE = /^(?:\*{1,3}|_{1,3}|`+|<(?:b|strong|i|em)>)(?=\S)/i;
const CLOSE_MARK_RE = /(?<=\S)(?:\*{1,3}|_{1,3}|`+|<\/(?:b|strong|i|em)>)$/i;
const LEADING_CLOSE_RE = /^\s*(?:(?:\*{1,3}|_{1,3}|`+|<\/(?:b|strong|i|em)>)\s*)+/i;
// First separator after the name: ':', ' —', ' –', ' -', '(', '[', ',', '|'.
// ('：' is ':' after NFKC.)
const SEPARATOR_RE = /:|\s[—–-](?![\p{L}\d])|[([,|]/u;

const HEADING_RE = /^ {0,3}(#{1,6})(?:[ \t]|$)/;
const FENCE_RE = /^\s*```/;

// Step 2: strips line prefixes; returns null for a line indented 4+ spaces.
function stripPrefixes(text) {
  const indent = /^ */.exec(text)[0].length;
  if (indent > 3) return null;
  const columnZero = indent === 0;
  let s = text.slice(indent);
  let heading = false;
  let table = false;
  for (;;) {
    let m;
    if (!heading && (m = /^#{1,6}(?!#)\s*/.exec(s))) {
      heading = true;
    } else if ((m = /^>\s*/.exec(s))) {
      // block quote
    } else if (!table && (m = /^\|\s*/.exec(s))) {
      table = true;
    } else if ((m = /^[\p{Extended_Pictographic}\uFE0F\u200D]+\s*/u.exec(s))) {
      // "⚙️ Recommended setup:"
    } else {
      m = null;
      if (columnZero) {
        // <K2b:strip-list-prefix>
        m = /^(?:[-*+]|\d{1,3}[.)])\s+/.exec(s);
        // </K2b:strip-list-prefix>
      }
      if (!m) break;
    }
    s = s.slice(m[0].length);
  }
  return { s, heading, table };
}

// Step 3 for the name region: emphasis marks and tags do not belong to a name.
// A '*' or '_' followed by a space is a bullet, not emphasis: it stays, and the
// name then does not start with a letter.
function stripEmphasis(region) {
  let t = region;
  if (/^\s*[*_`]+\s/.test(t)) return t;
  // <K2b:strip-emphasis>
  t = t.replace(/<\/?(?:b|strong|i|em)>/gi, '');
  t = t.replace(/[*_`]+/g, '');
  // </K2b:strip-emphasis>
  return t;
}

// Skips '(…)' / '[…]' groups (nested) starting at i; returns the index after them.
function skipGroups(s, i) {
  let j = i;
  while (s[j] === '(' || s[j] === '[') {
    let depth = 0;
    let k = j;
    for (; k < s.length; k++) {
      if (s[k] === '(' || s[k] === '[') depth++;
      else if (s[k] === ')' || s[k] === ']') depth--;
      if (depth === 0) break;
    }
    if (depth !== 0) return i; // unbalanced: no qualifier, keep everything
    j = k + 1;
    while (s[j] === ' ') j++;
  }
  return j;
}

// Steps 1–4: one line -> { name, rest, heading, table, emphasised, separator } or null.
function normalizeLine(line) {
  const flat = String(line).normalize('NFKC').replace(/[\p{Zs}\t]/gu, ' ');
  const pre = stripPrefixes(flat);
  if (!pre) return null;
  const { s, heading, table } = pre;
  const sep = SEPARATOR_RE.exec(s);
  const region = sep ? s.slice(0, sep.index) : s;
  const name = normalizeName(stripEmphasis(region));
  if (!/^\p{L}/u.test(name)) return null;
  const regionTrim = region.trim();
  const emphasised = OPEN_MARK_RE.test(regionTrim) && (sep !== null || CLOSE_MARK_RE.test(regionTrim));
  let rest = '';
  let colon = false;
  if (sep) {
    const at = sep.index + (sep[0].length === 2 ? 1 : 0); // ' —' -> the dash itself
    if (s[at] === '(' || s[at] === '[') {
      const after = skipGroups(s, at);
      const tail = s.slice(after).replace(LEADING_CLOSE_RE, '');
      colon = after !== at && tail.startsWith(':');
      if (after === at) rest = s.slice(at + 1);
      else rest = colon ? tail.slice(1) : tail;
    } else {
      colon = s[at] === ':';
      rest = s.slice(at + 1);
    }
    rest = rest.replace(LEADING_CLOSE_RE, ' ');
  }
  return { name, rest, heading, table, emphasised, separator: sep !== null, colon };
}

// Step 6: may an unknown name stand as a label?
function unknownLabelShaped(n) {
  const words = n.name.split(' ');
  if (words.length > 4 || /\d/.test(n.name)) return false;
  if (n.heading || n.table || n.emphasised) return true;
  // A plain "Name:" / "Name (…):" with nothing after the colon.
  return n.colon && n.rest.trim() === '';
}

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

// <K2b:match-label>
// Step 5 (known names) and 6 (unknown names): null or { name, rest }, where name
// is the canonical Template O name, or null for an unknown label-shaped line.
function matchLabel(line) {
  const n = normalizeLine(line);
  if (!n) return null;
  const known = KNOWN_NAMES.get(n.name);
  if (known) {
    if (n.separator || n.heading || n.table || n.emphasised) return { name: known, rest: n.rest };
    return null; // bare "Sections" may be running text
  }
  return unknownLabelShaped(n) ? { name: null, rest: n.rest } : null;
}
// </K2b:match-label>

// All label-opened blocks: data sections (name set) and unknown label-shaped
// blocks (name null). Rule 8: inside an open data section only a KNOWN label,
// a closing heading or a fence ends it; an unknown label there is content.
function scanBlocks(prompt) {
  const lines = String(prompt).split(/\r?\n/);
  const blocks = [];
  let current = null;
  let inFence = false; // fence state of the whole prompt
  const close = () => {
    if (current) blocks.push({ name: current.name, text: current.lines.join('\n'), startLine: current.startLine });
    current = null;
  };
  const open = (label, i, headingLevel) => {
    if (label.name !== null && !DATA_LABELS.includes(label.name)) return;
    current = {
      name: label.name,
      startLine: i + 1,
      lines: [label.rest],
      headingLevel,
      labelInFence: inFence,
      innerFence: false,
    };
  };
  const headingCloses = (heading) => heading && current
    && (current.headingLevel === null || heading[1].length <= current.headingLevel);
  lines.forEach((line, i) => {
    const isFence = FENCE_RE.test(line);
    if (current && current.innerFence) {
      // A fence opened inside the block: everything up to its end is content.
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
    const isKnown = Boolean(label && label.name);
    if (current && current.name !== null && !isKnown) {
      if (!headingCloses(heading)) {
        current.lines.push(line);
        return;
      }
      close(); // the heading may itself be an unknown label: handled below
    }
    if (label) {
      close();
      open(label, i, heading ? heading[1].length : null);
      return;
    }
    if (headingCloses(heading)) {
      close();
      return;
    }
    if (current) current.lines.push(line);
  });
  close();
  return blocks;
}

function extractDataSections(prompt) {
  return scanBlocks(prompt).filter((b) => b.name !== null);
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

  const blocks = scanBlocks(prompt || '');
  const sections = blocks.filter((b) => b.name !== null);
  const checked = [];
  const violations = [];
  for (const block of blocks) {
    const numbersAt = [];
    block.text.split('\n').forEach((raw, i) => {
      // An unknown block is masked like Sections (ordinals are not data).
      const text = maskNotData(raw, block.name || 'Sections', names);
      for (const { value } of extractNumbers(text)) numbersAt.push({ value, line: block.startLine + i });
    });
    if (block.name === null) {
      // Rule 7, closed on skip: an unrecognised label with numbers under it.
      if (numbersAt.length > 0) {
        // <K2b:unknown-label>
        violations.push({ value: null, section: null, line: block.startLine, reason: 'unknown-label' });
        // </K2b:unknown-label>
      }
      continue;
    }
    for (const { value, line } of numbersAt) {
      checked.push({ value, section: block.name, line });
      if (messageValues.has(value)) continue;
      const inAttachment = attachmentValues.has(value);
      if (inAttachment && checkNumbers === 'allow') continue;
      violations.push({
        value,
        section: block.name,
        line,
        reason: inAttachment ? 'copied-from-attachment' : 'not-in-sources',
      });
    }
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
