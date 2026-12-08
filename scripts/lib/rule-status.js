'use strict';

// One parser of the AC-10 status tag of a reference rule (docs/specs/0002
// AC-10, 0003:72; issues #55, #100). Used by PRS-18/PRS-19 in
// scripts/test-contracts.js (presentations.md) and by K6-15/K6-17/K6-18 in
// scripts/test-template-o.js (Template O of templates.md), so the rule
// "exactly one status per rule" and the method rules table of docs/sources.md
// are read the same way everywhere. No dependencies, no I/O.
//
// Exports:
//   statusTagRegex(statuses, flags)  RegExp of one status tag: [doc …], [design], …
//   statusTags(text, statuses)       every status tag of the text, in order
//   methodRuleRows(sourcesText)      rows of "| Rule (section) | Status | Layer | Source |"
//                                    as { line, cells, section, status }; null if the table is absent
//   methodTagKey(source)             the source key of a [research|practice|heuristic: …] tag

function statusTagRegex(statuses, flags = 'g') {
  if (!Array.isArray(statuses) || !statuses.length) throw new Error('statusTagRegex: statuses must be a non-empty array');
  return new RegExp(`\\[(${statuses.join('|')})\\b[^\\]]*\\]`, flags);
}

function statusTags(text, statuses) {
  return [...String(text).matchAll(statusTagRegex(statuses, 'g'))].map((m) => m[0]);
}

const METHOD_HEADER = /^\|\s*Rule \(section\)\s*\|\s*Status\s*\|\s*Layer\s*\|\s*Source\s*\|/;

function methodRuleRows(sourcesText) {
  const lines = String(sourcesText).replace(/\r\n?/g, '\n').split('\n');
  const at = lines.findIndex((l) => METHOD_HEADER.test(l));
  if (at < 0) return null;
  const rows = [];
  for (let i = at + 2; i < lines.length && /^\|/.test(lines[i]); i++) {
    const line = lines[i];
    const cells = line.split('|').slice(1, -1).map((c) => c.trim());
    const section = (((cells[0] || '').match(/\(([^(),]+)(?:,[^()]*)?\)\s*$/) || [])[1] || '').trim();
    rows.push({ line, cells, section, status: ((cells[1] || '').match(/^(research|practice|heuristic)\b/) || [])[1] || '' });
  }
  return rows;
}

function methodTagKey(source) {
  return source ? ((String(source).match(/[\p{L}][\p{L}.\-–]{2,}/u) || [])[0] || '') : '';
}

module.exports = { statusTagRegex, statusTags, methodRuleRows, methodTagKey };
