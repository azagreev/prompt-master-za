'use strict';

// What a pull request description must carry (docs/PROCESS.md section 1; pipeline-gaps
// report 2026-12-12, fix P2). Of 19 merged PRs #143-#191, 11 had no «Уровень:» line and
// 10 named no review; PR 177 shipped a skill change with neither. The rules lived only in
// PROCESS.md and in memory. This module is the one place that reads a description.
//
// Scope: a PR whose changed files touch plugins/ (the skill, its hooks and manifests),
// except the fact registry (references/facts/), which the scheduled registry bot refreshes
// and which ships with the next release (scripts/check-version-bump.js does the same). The
// bot's PRs (#38, #42) change only references/facts/, so the file scope covers them; no
// skip by author or branch name, which would let any change through under that name.
//
// It checks presence, not truth: a «Ревью» section does not prove a review happened. It
// makes the author state level, evidence and gaps where the owner sees them before merge.
// HTML comments (the template's hints) are cut first, and a section must hold text, so
// the unfilled template with «R1» does not pass.

const FACTS = 'plugins/prompt-master/skills/prompt-master/references/facts/';

function inScope(changedFiles) {
  return changedFiles.some((f) => f.startsWith('plugins/') && !f.startsWith(FACTS));
}

const HEADING = /^\s{0,3}#{1,6}\s/;
// Decoration a writer puts before a name: list marker, quote, number, bold, code.
const LEAD = '[-*>#\\s]*(?:\\d+[.)]\\s*)?[*_`]*';

// A label line: «Ревью:», «- **Не проверено:** …» — a short name and a colon.
const LABEL = /^[-*>\s]*[*_]*[\p{L}][\p{L} ]{1,30}[*_]*\s*:[*_]*(?:\s|$)/u;

function sectionText(lines, pattern) {
  // pattern is regex source (callers pass e.g. '(?:Что )?не проверено'), not display text.
  // A heading («## Ревью», «## 1. **Ревью**») or a line that opens with the name and a
  // colon («Ревью: …», «- **Ревью:** …»). Returns the text that belongs to it: the rest
  // of the line and the lines below it. \b is ASCII-only in JS, so the
  // end of a Cyrillic word is a lookahead for a non-letter.
  const head = new RegExp(`^${LEAD}${pattern}(?!\\p{L})[*_\`]*\\s*:?[*_\`]*\\s*(.*)$`, 'iu');
  for (let i = 0; i < lines.length; i++) {
    const isHeading = HEADING.test(lines[i]);
    const m = lines[i].match(head);
    if (!m) continue;
    if (!isHeading && !new RegExp(`${pattern}(?!\\p{L})[*_\`]*\\s*:`, 'iu').test(lines[i])) continue;
    // A heading owns the lines up to the next heading. A «Name:» line owns the lines below
    // it (a list of rounds, a paragraph after a blank line) up to the next heading or the
    // next «Name:» label, so an empty «- **Чем проверено:**» does not borrow the next item.
    const parts = [m[1]];
    for (let j = i + 1; j < lines.length && !HEADING.test(lines[j]); j++) {
      if (!isHeading && LABEL.test(lines[j])) break;
      parts.push(lines[j]);
    }
    return parts.join('\n');
  }
  return null;
}

function hasSection(lines, pattern) {
  const t = sectionText(lines, pattern);
  return t !== null && /[\p{L}\p{N}]/u.test(t);
}

/**
 * @returns {{skip: string|null, level: number|null, problems: string[]}}
 */
function prBodyProblems({ body, changedFiles }) {
  if (!inScope(changedFiles)) return { skip: 'the PR does not change plugins/ outside the fact registry', level: null, problems: [] };
  const text = (body || '').replace(/\r\n?/g, '\n').replace(/<!--[\s\S]*?(?:-->|$)/g, '');
  const lines = text.split('\n');
  const problems = [];
  // «Уровень: R1», «**Уровень:** R2», «- Уровень: `R1`», Cyrillic «Р». A range «R1–R2»
  // counts as its upper end: a reviewer may raise a level, never lower it.
  const levels = [];
  for (const l of lines) {
    const m = l.match(/^[-*>#\s`]*[*_]*Уровень[*_]*\s*:[*_`\s]*(.*)$/iu);
    // Only the level and a range right after it: «R0 (не R1)» is R0.
    const r = m && m[1].match(/^[*_`]*[RР]([0-3])(?![0-9])(?:[*_`]*\s*[-–—/]\s*[*_`]*[RР]([0-3])(?![0-9]))?/iu);
    if (!r) continue;
    levels.push(Math.max(Number(r[1]), r[2] === undefined ? 0 : Number(r[2])));
  }
  const level = levels.length ? Math.max(...levels) : null;
  if (level === null) problems.push('no «Уровень: R0|R1|R2|R3» line at the start of a line (docs/PROCESS.md section 1)');
  if (level !== null && level >= 1) {
    if (!hasSection(lines, 'Чем проверено')) problems.push(`R${level}: no filled «Чем проверено» section (model, host, number of runs)`);
    if (!hasSection(lines, '(?:Что )?не проверено')) problems.push(`R${level}: no filled «Что не проверено» section (hosts and behaviour nobody measured)`);
    if (!hasSection(lines, 'Ревью')) problems.push(`R${level}: no filled «Ревью» section (rounds, effort, what was found)`);
    // README and docs/reference had no keeper: after the README review of 12-12 (PR 191) the
    // next five behaviour releases reached neither (retrospective 2026-12-13, R6). The section
    // makes the author say what was updated or why nothing was; «не нужно» is a valid answer.
    if (!hasSection(lines, 'Документация(?: не нужна)?')) problems.push(`R${level}: no filled «Документация» section (README/reference updated, or «не нужно» and why)`);
  }
  return { skip: null, level, problems };
}

module.exports = { prBodyProblems, inScope, FACTS };
