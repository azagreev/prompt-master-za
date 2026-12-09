'use strict';

// A4 "attachment numbers are not distorted": offline check of the paste-ready
// presentation prompt in the skill's answer (spec 0002, "A4 — скрипт без
// модели", owner decision 2026-12-07 after issues #50 and #57; spec 0003,
// pieces K2 and K2b). No model calls, no network, no dependencies.
// Contract and examples: scripts/test-prompt-numbers.js.
//
// Exports: parseAttachments, extractNumbers, extractBlocks, isTableRow,
// isDistinctive, checkPromptNumbers.
//
// What is decided (only what is decidable exactly):
//  - scope: every top-level fenced code block of the answer, in order; with no
//    fenced block, the whole answer. Text outside the blocks is not read.
//  - allow: every number of a TABLE ROW (by row structure: markdown '|', TSV,
//    CSV with a bare-number field) has a source (message or attachment), else
//    'not-in-sources'; numbers in the attachments but no table row in the
//    scope -> 'no-data-table'.
//  - forbid: a DISTINCTIVE attachment number (3+ digits, a decimal part, or
//    written with '%') that the message does not hold -> 'copied-from-attachment'.
//  - every other number with no source is a SIGNAL: unverified[] for judge
//    B10; it never changes ok.
//  - a match compares digits and decimal part: "86.5" and "86,5" are one value
//    (issue #147).
//  - the numbers of the header row of a tabular attachment are column names
//    ("показатель;2023;2024;2025"): a source, never distinctive, not counted
//    for 'no-data-table'; a header number that the file also holds as a value
//    stays a value (issue #147).
//
// Limits (by design, do not "fix" them here; K9 must know them):
//  - Numbers in words ("вдвое", "рекордный", "twice") and invented numbers in
//    free text are not failures: judge B10 does that; A4 lists them in
//    unverified only.
//  - One decimal separator is a decimal part: "1,250" and "1.250" are one
//    value; there is no thousands parsing ("1 250" is two numbers, below).
//  - A header-row number that the prompt uses as a value ("2024" as a
//    revenue) is not caught unless the file also holds it as a value.
//  - A header row is recognised by shape (the first of 2+ consecutive rows
//    with one separator and one field count), not by meaning.
//  - Whitespace splits numbers: "1 250" is two numbers. A matching value does
//    not prove that the number sits in the right row, metric or period.
//  - A short integer of the attachment ("12") rewritten into the prompt is not
//    caught under forbid: it matches slide and card numbers by chance.
//  - A table row is recognised by structure, not meaning: under allow a table
//    of slides needs a source for its slide numbers; prose with commas and a
//    bare number field ("a, b, 5") reads as a CSV row.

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

function gluedToCurrency(src, index) {
  if (index < 3) return false;
  if (!CURRENCIES.includes(src.slice(index - 3, index))) return false;
  return index === 3 || !/[\p{L}\d]/u.test(src[index - 4]);
}

// A run of digits with at most one decimal separator. Digits glued to a
// preceding letter or digit are an identifier ("Q3", "B2B"), except after a
// currency code ("USD27m").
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

// <A4:same-number>
// The key every match uses: one number in either decimal notation ("86.5",
// "86,5") is one value. Digits and decimal part must still be equal.
function numberKey(value) {
  return String(value).replace(',', '.');
}
// </A4:same-number>

// ---------------------------------------------------------------- scope

const FENCE_OPEN_RE = /^ {0,3}(`{3,}|~{3,})(.*)$/;

function fenceCloses(line, open) {
  const m = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line);
  return Boolean(m) && m[1][0] === open[0] && m[1].length >= open.length;
}

// <A4:extract-blocks>
// Every top-level CommonMark fenced block (``` or ~~~, 3+ long, at most 3
// spaces of indent; a backtick info string may not hold '`'), closed by the
// first fence of the same character at least as long; a shorter or
// other-character fence inside is body; unclosed runs to the end. With no
// fenced block, the whole answer. startLine: 1-based answer line of the first
// body line.
function extractBlocks(answer) {
  const rows = String(answer).split(/\r?\n/);
  const blocks = [];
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
    blocks.push({ text: rows.slice(i + 1, end).join('\n'), startLine: i + 2 });
    i = end;
  }
  return blocks.length ? blocks : [{ text: rows.join('\n'), startLine: 1 }];
}
// </A4:extract-blocks>

// ---------------------------------------------------------------- table rows

// Leading whitespace and '>' (quote), then one list marker ('-', '*', '+',
// "N." or "N)") followed by whitespace. Returns the offset where the row body
// starts.
function rowBodyStart(row) {
  const lead = /^[\s>]*/.exec(row)[0].length;
  const marker = /^(?:[-*+]|\d+[.)])(?=\s)\s*/.exec(row.slice(lead));
  return lead + (marker ? marker[0].length : 0);
}

const BARE_NUMBER_RE = /^[+\-−]?[$€£₽¥]?\d+(?:[.,]\d+)?\s?%?$/;

// The field separator of a table row body, or null for prose.
function tableSeparator(body) {
  if ((body.match(/\|/g) || []).length >= 2) return '|';
  if (body.includes('\t') && body.split('\t').filter((f) => f.trim() !== '').length >= 2) return '\t';
  const sep = body.includes(';') ? ';' : ',';
  const fields = body.split(sep);
  if (fields.length >= 3 && fields.some((f) => BARE_NUMBER_RE.test(f.trim()))) return sep;
  return null;
}

// <A4:table-row>
// A table row by structure, not by label: markdown (2+ '|'), TSV (tab, 2+
// non-empty fields), CSV (';' else ',', 3+ fields, one of them a bare number).
function isTableRow(row) {
  const s = String(row);
  return tableSeparator(s.slice(rowBodyStart(s))) !== null;
}
// </A4:table-row>

// Numbers of one row: { value, index, table }. A table row is read field by
// field ("Jan,1.2,118,12" -> 1.2, 118, 12); its stripped list-marker number is
// not a table number.
function rowNumbers(row) {
  if (!isTableRow(row)) return extractNumbers(row).map((n) => ({ ...n, table: false }));
  const start = rowBodyStart(row);
  const sep = tableSeparator(row.slice(start)) || '|';
  const out = extractNumbers(row.slice(0, start)).map((n) => ({ ...n, table: false }));
  let offset = start;
  for (const field of row.slice(start).split(sep)) {
    for (const n of extractNumbers(field)) out.push({ value: n.value, index: offset + n.index, table: true });
    offset += field.length + sep.length;
  }
  return out;
}

const followedByPercent = (row, n) => /^ ?%/.test(row.slice(n.index + n.value.length));

// ---------------------------------------------------------------- attachment header rows

// The shape of an attachment row as a delimited record: its separator ('|'
// with 2+ pipes, else tab, else ';', else ',') and field count (2+), or null.
function rowShape(row) {
  const body = String(row).trim();
  if (!body) return null;
  let sep = null;
  if ((body.match(/\|/g) || []).length >= 2) sep = '|';
  else if (body.includes('\t')) sep = '\t';
  else if (body.includes(';')) sep = ';';
  else if (body.includes(',')) sep = ',';
  if (!sep) return null;
  const inner = sep === '|' ? body.replace(/^\|/, '').replace(/\|$/, '') : body;
  const fields = inner.split(sep).length;
  return fields >= 2 ? `${sep}${fields}` : null;
}

// <A4:header-row>
// The header rows of one attachment (rows = its lines): the first row of
// every run of 2+ consecutive rows with one shape (separator, field count).
// Its cells are column names. A prose row or a lone delimited row is none.
function headerRows(rows) {
  const shapes = rows.map(rowShape);
  const out = new Set();
  for (let i = 0; i + 1 < rows.length; i++) {
    if (!shapes[i] || shapes[i] !== shapes[i + 1]) continue;
    if (i > 0 && shapes[i - 1] === shapes[i]) continue;
    out.add(i);
  }
  return out;
}
// </A4:header-row>

// <A4:header-names>
// A header-row number is a column name unless the attachment also holds it
// as a value (a non-header row).
function headerNames(headerKeys, valueKeys) {
  return new Set([...headerKeys].filter((k) => !valueKeys.has(k)));
}
// </A4:header-names>

// ---------------------------------------------------------------- rules

// <A4:distinctive>
// An attachment number that cannot match a slide or card number by chance:
// 3+ digits, a decimal part, or written with '%' in the attachment.
function isDistinctive(value, percent) {
  return /[.,]/.test(value) || value.length >= 3 || Boolean(percent);
}
// </A4:distinctive>

// <A4:verdict>
// Only violations fail; unverified is a signal for the judge (B10).
function verdict(violations, unverified) {
  return violations.length === 0;
}
// </A4:verdict>

function maskNames(row, names) {
  let out = row;
  for (const name of names) out = out.split(name).join(' '.repeat(name.length));
  return out;
}

function checkPromptNumbers({ answer, prompt, message, attachments = [], checkNumbers } = {}) {
  if (!MODES.includes(checkNumbers)) {
    throw new TypeError(`checkNumbers must be 'forbid' or 'allow', got ${JSON.stringify(checkNumbers)}`);
  }
  const parsed = parseAttachments(message || '');
  const allAttachments = [...(attachments || []), ...parsed.attachments];
  // Every set holds numberKey() keys.
  const messageValues = new Set(extractNumbers(parsed.message).map((n) => numberKey(n.value)));
  const attachmentValues = new Set();
  const headerKeys = new Set();
  const distinctive = new Set(); // matches anywhere
  const distinctivePercent = new Set(); // matches only when followed by '%'
  for (const a of allAttachments) {
    const rows = String(a.content || '').split(/\r?\n/);
    const headers = headerRows(rows);
    rows.forEach((row, i) => {
      for (const n of rowNumbers(row)) {
        const key = numberKey(n.value);
        if (headers.has(i)) { headerKeys.add(key); continue; }
        attachmentValues.add(key);
        if (isDistinctive(n.value, false)) distinctive.add(key);
        else if (followedByPercent(row, n) && isDistinctive(n.value, true)) distinctivePercent.add(key);
      }
    });
  }
  const columnNames = headerNames(headerKeys, attachmentValues);
  const names = [...new Set(allAttachments.map((a) => a.name).filter(Boolean))].sort((x, y) => y.length - x.length);

  const blocks = extractBlocks(answer !== undefined ? answer : (prompt || ''));
  const checked = [];
  const violations = [];
  const unverified = [];
  let hasTable = false;
  for (const block of blocks) {
    block.text.split('\n').forEach((text, i) => {
      const line = block.startLine + i;
      // The escape `\n` (a JSON string, Gamma "inputText") splits a line into rows.
      for (const raw of text.split('\\n')) {
        const row = maskNames(raw, names);
        if (isTableRow(row)) hasTable = true;
        for (const n of rowNumbers(row)) {
          const { value } = n;
          const key = numberKey(value);
          checked.push({ value, line });
          const sourced = messageValues.has(key) || attachmentValues.has(key) || columnNames.has(key);
          if (checkNumbers === 'allow') {
            if (sourced) continue;
            if (n.table) violations.push({ value, line, reason: 'not-in-sources' });
            else unverified.push({ value, line });
            continue;
          }
          const copied = !messageValues.has(key) && !columnNames.has(key) &&
            (distinctive.has(key) || (distinctivePercent.has(key) && followedByPercent(row, n)));
          if (copied) violations.push({ value, line, reason: 'copied-from-attachment' });
          else if (!sourced) unverified.push({ value, line });
        }
      }
    });
  }
  // <A4:no-data-table>
  if (checkNumbers === 'allow' && attachmentValues.size > 0 && !hasTable) {
    violations.push({ value: '', line: 0, reason: 'no-data-table' });
  }
  // </A4:no-data-table>
  return { ok: verdict(violations, unverified), checkNumbers, checked, violations, unverified };
}

module.exports = { parseAttachments, extractNumbers, extractBlocks, isTableRow, isDistinctive, checkPromptNumbers };
