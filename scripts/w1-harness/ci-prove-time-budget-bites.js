#!/usr/bin/env node
'use strict';

// Prove that scripts/test-ci-groups.js bites (issue #88).
//
// #88: strict-safe (windows-2025) was cancelled at its 10-minute job limit with
// no step named, because one job carried every check and the step budgets added
// up to twice the job limit. K4 had already merged at 83% of that limit with a
// green status. The guard splits the gate into groups with a job each, sets each
// job limit by measurement and has test-safe.js keep the job's deadline itself
// (--deadline = timeout-minutes - 1; every step runs under min(its budget, what is
// left), and the step the deadline runs out on is named), checks that each CI job really runs its
// group through main(), that nothing in a group job swallows a red step, and that
// release.yml loops over a parsed list of every group job. There is no per-step
// ratio rule any more (PR 90 review in #88); TIME lines stay as a log signal. A
// guard that is red before the fix proves nothing about its fidelity — a weak
// guard is red too — so every "must fail" case of the contract is put here as a
// mutation of a throwaway copy, and the named case of test-ci-groups.js must fail
// on it with its own tag.
//
// Mutations act at the module boundary (code appended to the copy of
// test-safe.js that rewires its exports, or prepended to rewrite the command line
// main() sees) or on data (ci.yml, release.yml, a constant). An anchor that does
// not match fails the harness: never skips. The unmutated copy must pass the
// whole test first (the control).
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

// Code prepended to test-safe.js runs before main() reads process.argv; it acts
// only when the copy is run as a command, never when the test requires it.
function prepend(dir, code) {
  edit(dir, 'scripts/test-safe.js', (text) => {
    const shebang = text.startsWith('#!') ? text.slice(0, text.indexOf('\n') + 1) : '';
    return `${shebang}if (require.main === module) {\n${code}\n}\n${text.slice(shebang.length)}`;
  });
}

function replaceOnce(pattern, replacement) {
  return (text) => (pattern.test(text) ? text.replace(pattern, replacement) : null);
}

// Group jobs as the test itself reads them, from the copy being mutated.
function groupJobIds(dir) {
  // The group jobs (release.yml waits for them), not the nightly one: one owner of the split.
  const { groupJobs } = require(path.join(ROOT, 'scripts/test-ci-groups.js'));
  const ids = groupJobs(fs.readFileSync(path.join(dir, '.github/workflows/ci.yml'), 'utf8').replace(/\r\n/g, '\n'))
    .map((job) => job.id);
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

// runChecks / runChecksParallel called without options.deadlineAt.
const DROP_DEADLINE = `((k) => { const o = __m[k]; __m[k] = (c, opt = {}) => { const { deadlineAt, ...rest } = opt; return o(c, rest); }; })`;

const scriptOfJs = `const __script = (c) => (c.args || []).find((a) => /\\.js$/.test(a)) || '';`;

// The PR 90 rule put back: a passing step that used more than 60% of its budget
// (read from its own TIME line) is counted as failed.
const RATIO_BACK = `
let __over = 0;
const __seen = (l) => { const m = l.match(/^TIME .* (\\d+)\\/(\\d+)\\s*$/); if (m && Number(m[1]) > Number(m[2]) * 0.6) __over++; return false; };
__wrapRun(__seen, () => {});
for (const k of ['runChecks', 'runChecksParallel']) {
  const f = __m[k];
  __m[k] = (...a) => { __over = 0; const r = f(...a); const fix = (s) => { if (__over) { s.failed += __over; s.passed -= __over; } return s; }; return r && typeof r.then === 'function' ? r.then(fix) : fix(r); };
}`;

const FIRST_GROUP = JSON.stringify(require(path.join(ROOT, 'scripts/test-safe.js')).CHECK_GROUPS[0]);

const MUTATIONS = [
  // --- nightly-only on windows: K4, K5, v151 (2026-12-08, 2026-12-10) -----
  { tag: 'nightly-k5-back-on-windows-pr', expect: 'nightly-windows',
    apply: (d) => edit(d, 'scripts/test-safe.js', replaceOnce(/(k5-prove-rubric-judge-bites\.js'\], timeoutMs: 445000, group: 'provers'), nightlyOn: 'win32'/, '$1')) },
  { tag: 'nightly-flag-not-wired', expect: 'nightly-windows',
    apply: (d) => edit(d, 'scripts/test-safe.js', replaceOnce(/checksToRun\(\{ group: options\.group, nightly: options\.nightly \}\)/, 'checksToRun({ group: options.group })')) },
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
  { tag: 'second-group-wins', expect: 'group-flag-parsed',
    apply: (d) => append(d, `const o = __m.parseArgs; __m.parseArgs = (a) => { const g = a.map((x, i) => (x === '--group' ? i : x.startsWith('--group=') ? -i - 1 : null)).filter((x) => x !== null); if (g.length < 2) return o(a); const k = g[0] >= 0 ? g[0] : -g[0] - 1; return o(a.filter((_, i) => i !== k && !(g[0] >= 0 && i === k + 1))); };`) },
  // --- groups <-> ci.yml jobs ---------------------------------------------
  { tag: 'group-without-ci-job', expect: 'groups-match-ci-jobs',
    apply: (d) => append(d, `__m.CHECK_GROUPS = [...__m.CHECK_GROUPS, 'orphan']; const o = __m.checksForGroup; __m.checksForGroup = (n) => (n === 'orphan' ? [] : o(n));`) },
  { tag: 'ci-job-runs-unknown-group', expect: 'groups-match-ci-jobs',
    apply: (d) => edit(d, '.github/workflows/ci.yml', replaceOnce(/(test-safe\.js[^\n]*--group[ =])(\S+)/, '$1$2-renamed')) },
  { tag: 'ci-job-without-group', expect: 'groups-match-ci-jobs',
    apply: (d) => edit(d, '.github/workflows/ci.yml', replaceOnce(/(test-safe\.js[^\n]*?) --group[ =]\S+/, '$1')) },
  // --- the --jobs pool: fast 4, provers 2, release none (PR 165, 2026-12-10)
  { tag: 'ci-pool-oversized-in-provers', expect: 'groups-match-ci-jobs', // K4/K5 start their own workers
    apply: (d) => edit(d, '.github/workflows/ci.yml', replaceOnce(/(--group provers) --jobs 2 (--deadline)/, '$1 --jobs 4 $2')) },
  { tag: 'ci-pool-dropped-from-provers', expect: 'groups-match-ci-jobs',
    apply: (d) => edit(d, '.github/workflows/ci.yml', replaceOnce(/(--group provers) --jobs 2 (--deadline)/, '$1 $2')) },
  { tag: 'ci-pool-in-release', expect: 'groups-match-ci-jobs',
    apply: (d) => edit(d, '.github/workflows/ci.yml', replaceOnce(/(--group release) (--deadline)/, '$1 --jobs 2 $2')) },
  { tag: 'ci-pool-dropped-from-fast', expect: 'groups-match-ci-jobs',
    apply: (d) => edit(d, '.github/workflows/ci.yml', replaceOnce(/(--group fast) --jobs 4 (--deadline)/, '$1 $2')) },
  { tag: 'ci-pool-oversized', expect: 'groups-match-ci-jobs', // 9 workers on 4 vCPU
    apply: (d) => edit(d, '.github/workflows/ci.yml', replaceOnce(/(--group fast) --jobs 4 (--deadline)/, '$1 --jobs 9 $2')) },
  // --- main(): each CI job runs exactly its group (PR 90 review) ----------
  { tag: 'main-runs-first-group-everywhere', expect: 'main-group-mapping',
    apply: (d) => prepend(d, `const a = process.argv; for (let i = 0; i < a.length; i++) { if (a[i] === '--group') a[i + 1] = ${FIRST_GROUP}; else if (a[i].startsWith('--group=')) a[i] = '--group=' + ${FIRST_GROUP}; }`) },
  { tag: 'main-ignores-group', expect: 'main-group-mapping',
    apply: (d) => prepend(d, `const a = process.argv; for (let i = a.length - 1; i >= 0; i--) { if (a[i] === '--group') a.splice(i, 2); else if (a[i].startsWith('--group=')) a.splice(i, 1); }`) },
  { tag: 'main-second-group-wins', expect: 'main-group-mapping',
    apply: (d) => prepend(d, `const a = process.argv; const i = a.indexOf('--group'); if (i >= 0 && a.indexOf('--group', i + 1) > 0) a.splice(i, 2);`) },
  // --- strict-safe jobs cannot swallow a red step -------------------------
  { tag: 'ci-job-continue-on-error', expect: 'ci-job-hygiene',
    apply: (d) => edit(d, '.github/workflows/ci.yml', replaceOnce(/^(    timeout-minutes:[^\n]*\n)(    steps:\n[\s\S]*?test-safe\.js)/m, '$1    continue-on-error: true\n$2')) },
  { tag: 'ci-step-continue-on-error', expect: 'ci-job-hygiene',
    apply: (d) => edit(d, '.github/workflows/ci.yml', replaceOnce(/^(\s+)(run: node scripts\/test-safe\.js)/m, '$1continue-on-error: true\n$1$2')) },
  // --- workflow names stay valid YAML (PR 92) -----------------------------
  { tag: 'ci-step-name-with-colon', expect: 'workflow-names-are-plain-yaml', // the name that broke ci.yml
    apply: (d) => edit(d, '.github/workflows/ci.yml', replaceOnce(/^(\s+- name: )Temporary files[^\n]*$/m, '$1Temporary files on the workspace drive (windows: D:, several times faster than C:)')) },
  { tag: 'release-step-name-with-comment', expect: 'workflow-names-are-plain-yaml',
    apply: (d) => edit(d, '.github/workflows/release.yml', replaceOnce(/^(\s+- name: Set up Node\.js)$/m, '$1 #22')) },
  { tag: 'ci-step-or-true', expect: 'ci-job-hygiene',
    apply: (d) => edit(d, '.github/workflows/ci.yml', replaceOnce(/^(\s+run: node scripts\/test-safe\.js[^\n]*)$/m, '$1 || true')) },
  { tag: 'ci-step-if', expect: 'ci-job-hygiene',
    apply: (d) => edit(d, '.github/workflows/ci.yml', replaceOnce(/^(\s+)(run: node scripts\/test-safe\.js)/m, "$1if: github.event_name == 'push'\n$1$2")) },
  // --- job limits by measurement, --deadline = timeout-minutes - 1 (#88) -----
  { tag: 'ci-deadline-equals-limit', expect: 'deadline-matches-job-limit', // no minute for setup
    apply: (d) => edit(d, '.github/workflows/ci.yml', replaceOnce(/(test-safe\.js[^\n]*--deadline[ =])(\d+)/, (m, head, n) => `${head}${Number(n) + 1}`)) },
  { tag: 'ci-deadline-dropped', expect: 'deadline-matches-job-limit', // the #88 job: cancelled, no step named
    apply: (d) => edit(d, '.github/workflows/ci.yml', replaceOnce(/(test-safe\.js[^\n]*?) --deadline[ =]\d+/, '$1')) },
  { tag: 'job-limit-back-to-sum', expect: 'job-limits-measured', // 74 min for a 42-44s job, deadline kept consistent
    apply: (d) => {
      const id = groupJobIds(d)[0];
      edit(d, '.github/workflows/ci.yml', (text) => {
        const limit = replaceOnce(new RegExp(`(^  ${id}:\\n[\\s\\S]*?^    timeout-minutes:[ \\t]*)\\d+`, 'm'), (m, head) => `${head}74`)(text);
        return limit && replaceOnce(new RegExp(`(^  ${id}:\\n[\\s\\S]*?--deadline[ =])\\d+`, 'm'), (m, head) => `${head}73`)(limit);
      });
    } },
  { tag: 'k4-budget-back-to-480s', expect: 'measured-budgets',
    apply: (d) => append(d, `${scriptOfJs} const k = __m.DEFAULT_CHECKS.find((c) => __script(c) === '${K4}'); if (!k) throw new Error('no K4'); k.timeoutMs = 480000;`) },
  { tag: 'v151-budget-back-to-360s', expect: 'measured-budgets',
    apply: (d) => append(d, `${scriptOfJs} const k = __m.DEFAULT_CHECKS.find((c) => __script(c) === '${V151}'); if (!k) throw new Error('no v151'); k.timeoutMs = 360000;`) },
  { tag: 'local-default-10s', expect: 'local-budgets',
    apply: (d) => edit(d, 'scripts/test-safe.js', replaceOnce(/const DEFAULT_CHECK_TIMEOUT_MS = \d+;/, 'const DEFAULT_CHECK_TIMEOUT_MS = 10000;')) },
  { tag: 'group-shrinks-budget', expect: 'local-budgets', // the PR 90 fast-group default of 10s
    apply: (d) => edit(d, 'scripts/test-safe.js', replaceOnce(/(function checkTimeoutMs\([^)]*\) \{\n)/, "$1  if (process.argv.some((a) => a === '--group' || a.startsWith('--group='))) return 10000;\n")) },
  { tag: 'k4-in-release-group', expect: 'group-placement',
    apply: (d) => append(d, `${scriptOfJs}
const o = __m.checksForGroup;
const k4 = __m.DEFAULT_CHECKS.find((c) => __script(c) === '${K4}');
const gRel = __m.CHECK_GROUPS.find((g) => o(g).some((c) => __script(c) === '${V151}'));
__m.checksForGroup = (n) => (n == null ? o(n) : n === gRel ? [...o(n), k4] : o(n).filter((c) => c !== k4));`) },
  // --- release.yml requires every job, by its parsed list -----------------
  { tag: 'release-names-wrong-os', expect: 'release-requires-all-jobs',
    apply: (d) => edit(d, '.github/workflows/release.yml', replaceOnce(/\(windows-2025\)'/, "(windows-2022)'")) },
  { tag: 'release-forgets-a-job', expect: 'release-requires-all-jobs',
    apply: (d) => {
      const id = groupJobIds(d).slice(-1)[0];
      edit(d, '.github/workflows/release.yml', replaceOnce(new RegExp(`,?\\s*'${id} \\(windows-2025\\)'`), ''));
    } },
  { tag: 'release-name-only-in-comment', expect: 'release-requires-all-jobs', // a literal search would pass this
    apply: (d) => {
      const id = groupJobIds(d).slice(-1)[0];
      edit(d, '.github/workflows/release.yml', (text) => {
        const cut = replaceOnce(new RegExp(`,?\\s*'${id} \\(windows-2025\\)'`), '')(text);
        return cut && replaceOnce(/^(\s*)(\$requiredChecks = @\()/m, `$1# '${id} (windows-2025)' is covered below\n$1$2`)(cut);
      });
    } },
  { tag: 'release-name-outside-list', expect: 'release-requires-all-jobs',
    apply: (d) => {
      const id = groupJobIds(d).slice(-1)[0];
      edit(d, '.github/workflows/release.yml', (text) => {
        const cut = replaceOnce(new RegExp(`,?\\s*'${id} \\(windows-2025\\)'`), '')(text);
        return cut && replaceOnce(/^(\s*)(Write-Host "ok CI green)/m, `$1Write-Host '${id} (windows-2025)'\n$1$2`)(cut);
      });
    } },
  { tag: 'ci-job-renamed', expect: 'release-requires-all-jobs',
    apply: (d) => {
      const id = groupJobIds(d).slice(-1)[0];
      edit(d, '.github/workflows/ci.yml', replaceOnce(new RegExp(`^  ${id}:$`, 'm'), `  ${id}-renamed:`));
    } },
  { tag: 'release-loop-select-first', expect: 'release-loop-covers-list',
    apply: (d) => edit(d, '.github/workflows/release.yml', replaceOnce(/foreach \(\$required in \$requiredChecks\)/, 'foreach ($required in ($requiredChecks | Select-Object -First 2))')) },
  { tag: 'release-loop-break', expect: 'release-loop-covers-list',
    apply: (d) => edit(d, '.github/workflows/release.yml', replaceOnce(/(foreach \(\$required in \$requiredChecks\) \{\n)/, "$1            if ($required -like '*-release*') { break }\n")) },
  { tag: 'release-list-reassigned', expect: 'release-requires-all-jobs',
    apply: (d) => edit(d, '.github/workflows/release.yml', replaceOnce(/^(\s*)(foreach \(\$required in \$requiredChecks\))/m, '$1$$requiredChecks = $$requiredChecks[0..1]\n$1$2')) },
  // --- --deadline: parsed, counted, min() with the step budget, named, stops --
  { tag: 'deadline-flag-dropped', expect: 'deadline-flag-parsed',
    apply: (d) => append(d, `const o = __m.parseArgs; __m.parseArgs = (a) => { const r = { ...o(a) }; delete r.deadlineMinutes; return r; };`) },
  { tag: 'bad-deadline-accepted', expect: 'deadline-flag-parsed',
    apply: (d) => append(d, `const o = __m.parseArgs; __m.parseArgs = (a) => { try { return o(a); } catch (e) { if (!a.some((x) => String(x).startsWith('--deadline'))) throw e; return { strict: true, jobs: 1, group: undefined, deadlineMinutes: 1 }; } };`) },
  { tag: 'deadline-ignored-seq', expect: 'deadline-sequential',
    apply: (d) => append(d, `${DROP_DEADLINE}('runChecks');`) },
  { tag: 'deadline-ignored-par', expect: 'deadline-parallel',
    apply: (d) => append(d, `${DROP_DEADLINE}('runChecksParallel');`) },
  { tag: 'deadline-runs-on-seq', expect: 'deadline-sequential', // names the step, then starts the next one
    apply: (d) => append(d, `const o = __m.runChecks; __m.runChecks = (c, opt = {}) => { if (!opt.deadlineAt || c.length < 2) return o(c, opt); const s = o(c.slice(0, 1), opt); const { deadlineAt, ...rest } = opt; const t = o(c.slice(1), rest); for (const k of ['executed', 'passed', 'failed', 'skipped']) s[k] += t[k]; s.expected = c.length; return s; };`) },
  { tag: 'deadline-step-unnamed-seq', expect: 'deadline-sequential',
    apply: (d) => append(d, `${STREAM_FILTER}\n__wrapRun((l) => /^FAIL \\(deadline/.test(l), () => {});`) },
  { tag: 'deadline-step-unnamed-par', expect: 'deadline-parallel',
    apply: (d) => append(d, `${STREAM_FILTER}\n__wrapRun((l) => /^FAIL \\(deadline/.test(l), () => {});`) },
  { tag: 'deadline-exit-green', expect: 'deadline-sequential',
    apply: (d) => append(d, `const o = __m.runChecks; __m.runChecks = (c, opt = {}) => { const s = o(c, opt); if (opt.deadlineAt) { s.executed = s.passed = s.expected; s.failed = 0; } return s; };`) },
  { tag: 'deadline-replaces-own-budget', expect: 'deadline-own-budget-first', // timeout = what is left, not min()
    apply: (d) => append(d, `for (const k of ['runChecks', 'runChecksParallel']) { const o = __m[k]; __m[k] = (c, opt = {}) => o(opt.deadlineAt ? c.map((x) => ({ ...x, timeoutMs: 3600000 })) : c, opt); }`) },
  { tag: 'main-ignores-deadline', expect: 'deadline-cli',
    apply: (d) => prepend(d, `const a = process.argv; for (let i = a.length - 1; i >= 0; i--) { if (a[i] === '--deadline' && /^[0-9.]+$/.test(a[i + 1] || '')) a.splice(i, 2); else if (a[i].startsWith('--deadline=')) a.splice(i, 1); }`) },
  // --- runtime: TIME lines are a signal, not a ratio rule -----------------
  { tag: 'ratio-rule-back-seq', expect: 'time-sequential',
    apply: (d) => append(d, `${STREAM_FILTER}\n${RATIO_BACK}`) },
  { tag: 'ratio-rule-back-par', expect: 'time-parallel',
    apply: (d) => append(d, `${STREAM_FILTER}\n${RATIO_BACK}`) },
  { tag: 'time-lines-hidden-seq', expect: 'time-sequential',
    apply: (d) => append(d, `${STREAM_FILTER}\n__wrapRun((l) => /^TIME /.test(l), () => {});`) },
  { tag: 'time-lines-hidden-par', expect: 'time-parallel',
    apply: (d) => append(d, `${STREAM_FILTER}\n__wrapRun((l) => /^TIME /.test(l), () => {});`) },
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
