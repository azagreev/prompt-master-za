#!/usr/bin/env node
'use strict';

// Prove that scripts/test-ci-groups.js bites (issue #88).
//
// #88: strict-safe (windows-2025) was cancelled at its 10-minute job limit with
// no step named, because one job carried every check and the step budgets added
// up to twice the job limit. K4 had already merged at 83% of that limit with a
// green status. The guard splits the gate into groups with a job each, and makes
// every check print and defend its headroom. A guard that is red before the fix
// proves nothing about its fidelity — a weak guard is red too — so every "must
// fail" case of the contract is put here as a mutation of a throwaway copy, and
// the named case of test-ci-groups.js must fail on it with its own tag.
//
// Mutations act at the module boundary (code appended to the copy of
// test-safe.js that rewires its exports) or on data (ci.yml, release.yml, the
// declared ratio). An anchor that does not match fails the harness: never skips.
// The unmutated copy must pass the whole test first (the control).
//
//   node scripts/w1-harness/ci-prove-time-budget-bites.js

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const FILES = [
  'scripts/test-safe.js',
  'scripts/fake-claude.js',
  'scripts/test-ci-groups.js',
  '.github/workflows/ci.yml',
  '.github/workflows/release.yml',
];
const K4 = 'scripts/w1-harness/k4-prove-live-harness-bites.js';
const V151 = 'scripts/w1-harness/v151-prove-review-tests-bite.js';
const WORKERS = Math.max(1, Math.min(4, (os.availableParallelism ? os.availableParallelism() : os.cpus().length) || 1));

const temps = [];
function cleanup() {
  for (const dir of temps.splice(0)) {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* best effort */ }
  }
}
process.on('exit', cleanup);
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) {
  process.on(signal, () => { cleanup(); process.exit(1); });
}

function copyTree() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-ci-budget-'));
  temps.push(dir);
  for (const rel of FILES) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.copyFileSync(path.join(ROOT, rel), path.join(dir, rel));
  }
  return dir;
}

function edit(dir, rel, fn) {
  const file = path.join(dir, rel);
  const before = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const after = fn(before);
  if (typeof after !== 'string' || after === before) throw new Error(`anchor not found in ${rel}`);
  fs.writeFileSync(file, after);
}

// Code appended to test-safe.js runs after module.exports is set and rewires it.
function append(dir, code) {
  edit(dir, 'scripts/test-safe.js', (text) => `${text}\n;(() => {\nconst __m = module.exports;\n${code}\n})();\n`);
}

function replaceOnce(pattern, replacement) {
  return (text) => (pattern.test(text) ? text.replace(pattern, replacement) : null);
}

// Group jobs as the test itself reads them, from the copy being mutated.
function groupJobIds(dir) {
  const { ciJobs } = require(path.join(ROOT, 'scripts/test-ci-groups.js'));
  const ids = ciJobs(fs.readFileSync(path.join(dir, '.github/workflows/ci.yml'), 'utf8').replace(/\r\n/g, '\n'))
    .filter((job) => job.safeRuns.length > 0).map((job) => job.id);
  if (!ids.length) throw new Error('anchor not found: no ci.yml job runs test-safe.js');
  return ids;
}

const STREAM_FILTER = `
const __filter = (stream, drop, onDrop) => ({ write(chunk) {
  const kept = String(chunk).split('\\n').filter((line) => { if (drop(line)) { onDrop(); return false; } return true; }).join('\\n');
  return stream.write(kept);
} });
const __wrapRun = (drop, fix) => {
  const seq = __m.runChecks;
  __m.runChecks = (checks, opt = {}) => {
    let dropped = 0;
    const o = { ...opt, stdout: __filter(opt.stdout || process.stdout, drop, () => dropped++), stderr: __filter(opt.stderr || process.stderr, drop, () => dropped++) };
    const s = seq(checks, o); fix(s, dropped); return s;
  };
  const par = __m.runChecksParallel;
  __m.runChecksParallel = async (checks, opt = {}) => {
    let dropped = 0;
    const o = { ...opt, stdout: __filter(opt.stdout || process.stdout, drop, () => dropped++), stderr: __filter(opt.stderr || process.stderr, drop, () => dropped++) };
    const s = await par(checks, o); fix(s, dropped); return s;
  };
};`;

const scriptOfJs = `const __script = (c) => (c.args || []).find((a) => /\\.js$/.test(a)) || '';`;

const MUTATIONS = [
  // --- every check is in exactly one group --------------------------------
  { tag: 'new-step-without-group', expect: 'groups-cover-all', // the K5 merge, done wrong
    apply: (d) => append(d, `__m.DEFAULT_CHECKS.push({ command: process.execPath, args: ['scripts/new-unassigned-step.js'], timeoutMs: 1000 });`) },
  { tag: 'groups-overlap', expect: 'groups-cover-all',
    apply: (d) => append(d, `const o = __m.checksForGroup; __m.checksForGroup = (n) => (n == null ? o(n) : o(null));`) },
  { tag: 'no-flag-runs-one-group', expect: 'no-flag-runs-all',
    apply: (d) => append(d, `const o = __m.checksForGroup; __m.checksForGroup = (n) => (n == null ? o(__m.CHECK_GROUPS[0]) : o(n));`) },
  // --- --group flag -------------------------------------------------------
  { tag: 'group-flag-ignored', expect: 'group-flag-parsed',
    apply: (d) => append(d, `const o = __m.parseArgs; __m.parseArgs = (a) => { const r = { ...o(a) }; delete r.group; return r; };`) },
  { tag: 'unknown-group-accepted', expect: 'group-flag-parsed',
    apply: (d) => append(d, `const o = __m.parseArgs; __m.parseArgs = (a) => { try { return o(a); } catch (e) { const i = a.indexOf('--group'); if (i < 0) throw e; return { strict: true, jobs: 1, group: a[i + 1] }; } };`) },
  // --- groups <-> ci.yml jobs ---------------------------------------------
  { tag: 'group-without-ci-job', expect: 'groups-match-ci-jobs',
    apply: (d) => append(d, `__m.CHECK_GROUPS = [...__m.CHECK_GROUPS, 'orphan']; const o = __m.checksForGroup; __m.checksForGroup = (n) => (n === 'orphan' ? [] : o(n));`) },
  { tag: 'ci-job-runs-unknown-group', expect: 'groups-match-ci-jobs',
    apply: (d) => edit(d, '.github/workflows/ci.yml', replaceOnce(/(test-safe\.js[^\n]*--group[ =])(\S+)/, '$1$2-renamed')) },
  { tag: 'ci-job-without-group', expect: 'groups-match-ci-jobs',
    apply: (d) => edit(d, '.github/workflows/ci.yml', replaceOnce(/(test-safe\.js[^\n]*?) --group[ =]\S+/, '$1')) },
  // --- budgets ------------------------------------------------------------
  { tag: 'job-limit-below-group-sum', expect: 'group-budget-fits-job',
    apply: (d) => {
      for (const id of groupJobIds(d)) {
        edit(d, '.github/workflows/ci.yml', replaceOnce(
          new RegExp(`(^  ${id}:\\n[\\s\\S]*?^    timeout-minutes:[ \\t]*)\\d+`, 'm'),
          (match, head) => `${head}1`,
        ));
      }
    } },
  { tag: 'k4-budget-back-to-300s', expect: 'measured-budgets',
    apply: (d) => append(d, `${scriptOfJs} const k = __m.DEFAULT_CHECKS.find((c) => __script(c) === '${K4}'); if (!k) throw new Error('no K4'); k.timeoutMs = 300000;`) },
  { tag: 'k4-in-release-group', expect: 'group-placement',
    apply: (d) => append(d, `${scriptOfJs}
const o = __m.checksForGroup;
const k4 = __m.DEFAULT_CHECKS.find((c) => __script(c) === '${K4}');
const gRel = __m.CHECK_GROUPS.find((g) => o(g).some((c) => __script(c) === '${V151}'));
__m.checksForGroup = (n) => (n == null ? o(n) : n === gRel ? [...o(n), k4] : o(n).filter((c) => c !== k4));`) },
  // --- release.yml requires every job -------------------------------------
  { tag: 'release-names-wrong-os', expect: 'release-requires-all-jobs',
    apply: (d) => edit(d, '.github/workflows/release.yml', replaceOnce(/\(windows-2025\)'/, "(windows-2022)'")) },
  { tag: 'release-forgets-a-job', expect: 'release-requires-all-jobs',
    apply: (d) => {
      const id = groupJobIds(d).slice(-1)[0];
      edit(d, '.github/workflows/release.yml', replaceOnce(new RegExp(`,?\\s*'${id} \\(windows-2025\\)'`), ''));
    } },
  { tag: 'ci-job-renamed', expect: 'release-requires-all-jobs',
    apply: (d) => {
      const id = groupJobIds(d).slice(-1)[0];
      edit(d, '.github/workflows/ci.yml', replaceOnce(new RegExp(`^  ${id}:$`, 'm'), `  ${id}-renamed:`));
    } },
  // --- runtime: TIME lines and the 60% rule (#88 control case) ------------
  { tag: 'ratio-raised-to-1-seq', expect: 'budget-sequential',
    apply: (d) => edit(d, 'scripts/test-safe.js', replaceOnce(/const BUDGET_FAIL_RATIO = 0\.6;/, 'const BUDGET_FAIL_RATIO = 1;')) },
  { tag: 'ratio-raised-to-1-par', expect: 'budget-parallel',
    apply: (d) => edit(d, 'scripts/test-safe.js', replaceOnce(/const BUDGET_FAIL_RATIO = 0\.6;/, 'const BUDGET_FAIL_RATIO = 1;')) },
  { tag: 'ratio-not-exported', expect: 'budget-ratio-data',
    apply: (d) => append(d, `__m.BUDGET_FAIL_RATIO = undefined;`) },
  { tag: 'time-lines-hidden-seq', expect: 'budget-sequential',
    apply: (d) => append(d, `${STREAM_FILTER}\n__wrapRun((l) => /^TIME /.test(l), () => {});`) },
  { tag: 'time-lines-hidden-par', expect: 'budget-parallel',
    apply: (d) => append(d, `${STREAM_FILTER}\n__wrapRun((l) => /^TIME /.test(l), () => {});`) },
  { tag: 'budget-branch-off-seq', expect: 'budget-sequential',
    apply: (d) => append(d, `${STREAM_FILTER}\n__wrapRun((l) => /^FAIL \\(budget/.test(l), (s, n) => { s.failed -= n; s.passed += n; });`) },
  { tag: 'budget-branch-off-par', expect: 'budget-parallel',
    apply: (d) => append(d, `${STREAM_FILTER}\n__wrapRun((l) => /^FAIL \\(budget/.test(l), (s, n) => { s.failed -= n; s.passed += n; });`) },
];

function runTest(dir, only) {
  return new Promise((resolve) => {
    const args = [path.join(dir, 'scripts/test-ci-groups.js'), ...(only ? ['--only', only] : [])];
    const env = { ...process.env, NO_LIVE_MODEL_CALLS: '1' };
    const child = spawn(process.execPath, args, { cwd: dir, env, stdio: 'pipe' });
    let out = '';
    child.stdout.on('data', (c) => { out += c; });
    child.stderr.on('data', (c) => { out += c; });
    child.on('error', (error) => resolve({ status: null, out: `${out}\n${error.message}` }));
    child.on('close', (status) => resolve({ status, out }));
  });
}

async function main() {
  let failures = 0;

  const control = await runTest(copyTree());
  if (control.status === 0) console.log('ok   control: unmutated copy passes test-ci-groups.js');
  else { failures++; console.log(`FAIL control: unmutated copy must pass test-ci-groups.js (exit ${control.status})\n${control.out}`); }

  let next = 0;
  const results = new Array(MUTATIONS.length);
  const worker = async () => {
    while (next < MUTATIONS.length) {
      const index = next++;
      const m = MUTATIONS[index];
      const dir = copyTree();
      try { m.apply(dir); }
      catch (error) { results[index] = `FAIL ${m.tag}: mutation not applied (${error.message})`; continue; }
      const run = await runTest(dir, m.expect);
      const caught = run.status === 1 && new RegExp(`^FAIL ${m.expect}:`, 'm').test(run.out);
      results[index] = caught
        ? `CAUGHT ${m.tag} -> ${m.expect}`
        : `FAIL ${m.tag}: ${m.expect} did not fail (exit ${run.status})\n${run.out.trim()}`;
    }
  };
  await Promise.all(Array.from({ length: WORKERS }, () => worker()));
  for (const line of results) {
    if (!line.startsWith('CAUGHT')) failures++;
    console.log(line);
  }

  const caught = results.filter((l) => l.startsWith('CAUGHT')).length;
  console.log(`\n${caught}/${MUTATIONS.length} mutations caught, control ${control.status === 0 ? 'ok' : 'FAILED'}`);
  return failures ? 1 : 0;
}

main().then((code) => { cleanup(); process.exitCode = code; });
