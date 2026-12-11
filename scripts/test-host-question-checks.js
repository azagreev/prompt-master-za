#!/usr/bin/env node
'use strict';

// Offline check of the live host-question verdicts (scripts/host-question/checks.js).
// No model calls, no network.
//   node scripts/test-host-question-checks.js
//
// [HQC-1] every fixture in tests/host-question/fixtures.json gets its labelled verdict:
//         real answers of live runs (source: live) and synthetic negatives that prove each
//         FAIL check bites. A check that misreads a real answer is red here, before a run.
// [HQC-2] docs/PROCESS.md section 7 for this stand: a list of wordings (isWordList) may
//         stand only in MEANING, whose verdict is SIGNAL; no other regex in checks.js or
//         live.js is a word list. Before this test the stand judged the surface question
//         by a word list and failed a correct «В какой Grok пойдёт промпт?».
// [HQC-3] every case has at least one live fixture and at least one fixture that does
//         not pass, so each check is shown on a real answer and shown to bite.

const fs = require('fs');
const path = require('path');
const { isWordList } = require('./golden-assertions');
const { CASES, MEANING, judge } = require('./host-question/checks');

const ROOT = path.resolve(__dirname, '..');
const FIXTURES = path.join(ROOT, 'tests/host-question/fixtures.json');
const SOURCES = ['scripts/host-question/checks.js', 'scripts/host-question/live.js'];

let failed = 0;
const fail = (tag, msg) => { failed++; console.error(`FAIL [${tag}] ${msg}`); };
const ok = (tag, msg) => console.log(`PASS [${tag}] ${msg}`);

// [HQC-1]
const { fixtures } = JSON.parse(fs.readFileSync(FIXTURES, 'utf8'));
const byCase = new Map(CASES.map((c) => [c.id, c]));
for (const f of fixtures) {
  const c = byCase.get(f.case);
  if (!c) { fail('HQC-1', `${f.id}: unknown case ${f.case}`); continue; }
  const text = `${f.head}${f.fence ? '\n```\n[prompt]\n```\n' : ''}`;
  const v = judge(c, text, f.calls || []);
  if (v.verdict === f.expect) ok('HQC-1', `${f.id} -> ${v.verdict}`);
  else fail('HQC-1', `${f.id}: expected ${f.expect}, got ${v.verdict}${v.why ? ` (${v.why})` : ''}`);
}

// [HQC-2]
const meaning = new Set(Object.values(MEANING).map((r) => r.source));
for (const rel of SOURCES) {
  const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const re = /\/((?:\\\/|\\.|\[[^\]\n]*\]|[^/\n\\[])+)\/[gimsuy]*(?=[.;,)\s])/g;
  let m; let n = 0;
  while ((m = re.exec(src))) {
    let wordList = false;
    try { wordList = isWordList(m[1]); } catch { wordList = false; }
    if (!wordList) continue;
    n++;
    if (rel.endsWith('checks.js') && meaning.has(m[1])) continue;
    fail('HQC-2', `${rel}: a list of wordings outside MEANING judges a model answer: /${m[1].slice(0, 80)}/ (docs/PROCESS.md section 7: FAIL only on structure)`);
  }
  ok('HQC-2', `${rel}: ${n} word list(s) checked`);
}
const signalOnly = fixtures.filter((f) => f.expect === 'SIGNAL').length;
if (!signalOnly) fail('HQC-2', 'no fixture shows a MEANING list giving SIGNAL');

// [HQC-3]
for (const c of CASES) {
  const mine = fixtures.filter((f) => f.case === c.id);
  if (!mine.some((f) => f.source === 'live')) fail('HQC-3', `${c.id}: no live fixture`);
  if (!mine.some((f) => f.expect !== 'PASS')) fail('HQC-3', `${c.id}: no fixture that does not pass, so the check is not shown to bite`);
}

console.log(failed ? `\n${failed} failed` : `\nOK: ${fixtures.length} fixtures, ${CASES.length} cases`);
process.exit(failed ? 1 : 0);
