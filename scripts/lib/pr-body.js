'use strict';

// What a pull request description must carry (docs/PROCESS.md section 1; pipeline-gaps
// report 2026-12-12, fix P2). Of 19 merged PRs #143-#191, 11 had no «Уровень:» line and
// 10 named no review; PR 177 shipped a skill change with neither. The rules lived only in
// PROCESS.md and in memory. This module is the one place that reads a description.
//
// Scope: a PR whose changed files touch plugins/ (the skill, its hooks and manifests),
// except the fact registry (references/facts/), which the scheduled registry bot refreshes
// and which ships with the next release (scripts/check-version-bump.js does the same).
// Bot authors and registry/* branches are skipped: they are not written by hand.
//
// It checks presence, not truth: a «Ревью» section does not prove a review happened. It
// makes the author state level, evidence and gaps where the owner sees them before merge.

const FACTS = 'plugins/prompt-master/skills/prompt-master/references/facts/';

function inScope(changedFiles) {
  return changedFiles.some((f) => f.startsWith('plugins/') && !f.startsWith(FACTS));
}

function section(body, name) {
  // A heading («## Ревью») or a line that opens with the name and a colon («Ревью: …»).
  // \b is ASCII-only in JS, so the end of a Cyrillic word is a lookahead for a non-letter.
  return new RegExp(`^(?:#{1,6}\\s*${name}(?!\\p{L})|\\s*(?:[-*]\\s+)?\\*{0,2}${name}\\*{0,2}\\s*:)`, 'imu').test(body);
}

/**
 * @returns {{skip: string|null, level: number|null, problems: string[]}}
 */
function prBodyProblems({ body, changedFiles, author = '', headRef = '' }) {
  if (/\[bot\]$/.test(author)) return { skip: `author ${author} is a bot`, level: null, problems: [] };
  if (headRef.startsWith('registry/')) return { skip: `branch ${headRef} is a registry refresh`, level: null, problems: [] };
  if (!inScope(changedFiles)) return { skip: 'the PR does not change plugins/ outside the fact registry', level: null, problems: [] };
  const text = (body || '').replace(/\r\n?/g, '\n');
  const problems = [];
  const levels = [...text.matchAll(/^\s*Уровень:\s*R([0-3])\b/gmu)].map((m) => Number(m[1]));
  const level = levels.length ? Math.max(...levels) : null;
  if (level === null) problems.push('no «Уровень: R0|R1|R2|R3» line (docs/PROCESS.md section 1)');
  if (level !== null && level >= 1) {
    if (!section(text, 'Чем проверено')) problems.push(`R${level}: no «Чем проверено» section (model, host, number of runs)`);
    if (!section(text, '(?:Что )?не проверено')) problems.push(`R${level}: no «Что не проверено» section (hosts and behaviour nobody measured)`);
    if (!section(text, 'Ревью')) problems.push(`R${level}: no «Ревью» section (rounds, effort, what was found)`);
  }
  return { skip: null, level, problems };
}

module.exports = { prBodyProblems, inScope, FACTS };
