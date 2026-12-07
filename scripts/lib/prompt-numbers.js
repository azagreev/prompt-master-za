'use strict';

// A4 "no new numbers": offline check that a generated presentation prompt does
// not carry numbers it has no right to carry (spec 0002, "A4 — скрипт без модели";
// spec 0003, piece K2). No model calls, no network, no dependencies.
// Contract and examples: scripts/test-prompt-numbers.js.
//
// Exports: parseAttachments, extractNumbers, extractDataSections, checkPromptNumbers.
//
// Limits (by design, do not "fix" them here):
//  - Numbers written in words ("вдвое", "рекордный", "twice") are not caught;
//    that is the job of the judge (B10).
//  - A matching value does not prove that the number sits in the right row,
//    metric or period: "118" taken from another column still passes.
//  - Matching is by exact text: "1,2" and "1.2" are different values.
//  - Attachments are read as plain text. CSV with a comma as the field
//    separator is not supported (the comma is read as a decimal separator);
//    use ';' or tab-separated files.
//  - Only the Data, Data and charts and Sections fields are checked.

const MODES = ['forbid', 'allow'];
const DATA_LABELS = ['Data and charts', 'Data', 'Sections'];
const OTHER_LABELS = [
  'Role', 'Audience', 'Goal / outcome', 'Key message', 'Delivery', 'Narrative',
  'Card count', 'Target slides', 'Tone', 'Text density', 'Visuals', 'Layout',
  'Exclusions', 'Language', 'Closing', 'Assumed settings', 'Recommended setup',
];

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
}

const ALL_LABELS = [...DATA_LABELS, ...OTHER_LABELS].sort((a, b) => b.length - a.length);
const LABEL_RE = new RegExp(
  '^ {0,3}(#{1,6}[ \\t]*)?(?:[-*+][ \\t]+)?(?:\\*\\*)?(?:⚙️?[ \\t]*)?(' +
  ALL_LABELS.map(escapeRe).join('|') +
  ')[ \\t]*(?:\\([^)\\n]*\\))?[ \\t]*(?:\\*\\*)?[ \\t]*(:)?(?:\\*\\*)?(.*)$'
);
const HEADING_RE = /^ {0,3}#{1,6}(?:\s|$)/;
const FENCE_RE = /^\s*```/;

function parseAttachments(text) {
  const attachments = [];
  const re = /<attachment\s+name="([^"]*)"\s*>([\s\S]*?)<\/attachment>/g;
  const message = String(text).replace(re, (_, name, content) => {
    attachments.push({ name, content: content.replace(/^\r?\n/, '').replace(/\r?\n$/, '') });
    return '';
  });
  return { message, attachments };
}

function extractNumbers(text) {
  const out = [];
  const re = /\d+(?:[.,]\d+)?/g;
  const src = String(text);
  let m;
  while ((m = re.exec(src)) !== null) {
    const prev = m.index > 0 ? src[m.index - 1] : '';
    if (prev && /[\p{L}\d]/u.test(prev)) continue;
    out.push({ value: m[0], index: m.index });
  }
  return out;
}

function matchLabel(line) {
  const m = LABEL_RE.exec(line);
  if (!m) return null;
  const heading = Boolean(m[1]);
  if (!m[3] && !heading) return null;
  // A label must stand alone or be followed by ':'; "Data analysis" is not a label.
  if (!m[3] && m[4].trim() !== '') return null;
  return { name: m[2], rest: m[4] };
}

function extractDataSections(prompt) {
  const lines = String(prompt).split(/\r?\n/);
  const sections = [];
  let current = null;
  const close = () => {
    if (current) sections.push({ name: current.name, text: current.lines.join('\n'), startLine: current.startLine });
    current = null;
  };
  lines.forEach((line, i) => {
    const label = matchLabel(line);
    if (label) {
      close();
      if (DATA_LABELS.includes(label.name)) {
        current = { name: label.name, startLine: i + 1, lines: [label.rest] };
      }
      return;
    }
    if (current && (HEADING_RE.test(line) || FENCE_RE.test(line))) {
      close();
      return;
    }
    if (current) current.lines.push(line);
  });
  close();
  return sections;
}

const ORDINAL_RE = /^\s*(?:[-*]\s+)?(?:(?:Slide|Слайд)\s+\d+\s*:|\d+[.)](?!\d))/i;

function blank(s) {
  return s.replace(/[^\n]/g, ' ');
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

  const sections = extractDataSections(prompt || '');
  const checked = [];
  const violations = [];
  for (const section of sections) {
    section.text.split('\n').forEach((raw, i) => {
      const line = section.startLine + i;
      let text = raw.replace(/\[[^\]]*\]/g, blank);
      const ord = ORDINAL_RE.exec(text);
      if (ord) text = blank(ord[0]) + text.slice(ord[0].length);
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
  return { ok: violations.length === 0, checkNumbers, sections, checked, violations };
}

module.exports = { parseAttachments, extractNumbers, extractDataSections, checkPromptNumbers };
