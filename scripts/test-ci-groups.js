#!/usr/bin/env node
'use strict';

// Issue #88: strict-safe was one CI job with one timeout-minutes, while the sum of
// its checks' own budgets was twice that limit. A step budget could never fire
// before the job was cancelled, the cancellation named no step, and K4 merged at
// 83% of the job limit with nothing saying so. K5 then tipped windows-2025 over.
//
// The fix splits the gate into groups, each its own CI job. The first round made
// each job limit cover the sum of its steps' budgets; with 36 fast steps at 120s that
// was a 74-minute limit for a 42-44s job, so a hung job would burn 74 minutes
// (orchestrator, #88 after PR 90 round 2). The target fix instead: test-safe.js knows
// its own job's deadline. `--deadline <minutes>` is counted from test-safe's start;
// every step runs under min(its own budget, what is left of the deadline); when the
// deadline runs out, the step it ran out on is named, nothing after it starts, and
// the run exits non-zero. Job limits are then set by measurement and the static rule
// is: every group job passes --deadline = timeout-minutes - 1. Every step prints
// `TIME <label> <ms>/<budget>` as a signal in the log; there is no per-step ratio
// rule (review of PR 90 in #88). This file is the contract:
//
//   scripts/test-safe.js exports
//     CHECK_GROUPS            array of group names (data, not code)
//     checksForGroup(name)    the DEFAULT_CHECKS objects of that group; with no name
//                             (undefined/null) it returns DEFAULT_CHECKS itself, all
//                             of them, so a local run without --group is unchanged
//     parseArgs(argv)         accepts --group <name> and --group=<name>, returns
//                             { group }; an unknown or missing name throws, and so
//                             does a second --group. Accepts --deadline <minutes>
//                             and --deadline=<minutes>, returns { deadlineMinutes }
//                             (undefined without the flag): a positive decimal
//                             number of minutes, fractions allowed (0.5 = 30s);
//                             zero, negative, non-decimal (1e3, Infinity, abc), a
//                             missing value or a second --deadline throws
//     checkTimeoutMs(check)   the one budget a check runs under, in a run and in
//                             --list alike; the same with and without --group
//     runChecks / runChecksParallel
//                             write `TIME <label> <ms>/<budget>` for every check to
//                             the injected stdout or stderr; a check that passes
//                             inside its budget passes, however close to it.
//                             options.deadlineAt (epoch ms, Date.now() clock): each
//                             step runs under min(checkTimeoutMs, deadlineAt - now)
//                             and its TIME line shows that budget; a step killed
//                             because the deadline ran out (or not started because
//                             none is left) prints `FAIL (deadline<...>): <label>`,
//                             no later step starts, and the summary is not passing.
//                             A step killed by its own, smaller budget is an
//                             ordinary `FAIL (timeout after <ms>ms)`. Without
//                             deadlineAt nothing changes.
//     main(): `--list`        prints one line `CHECK <budgetMs> <label>` per check
//                             that the same arguments without --list would run, in
//                             run order, runs nothing, exits 0; with a bad argument
//                             (two --group, a bad --deadline) it exits 2.
//             `--deadline m`  deadlineAt = the time main() started + m minutes.
//
//   Why fractional minutes, not a hidden millisecond switch: the unit stays the one
//   ci.yml speaks (timeout-minutes), and the control case below can drive the real
//   command line with a deadline of a fraction of a second; a test-only seam would
//   be a second path that CI never takes. The library takes deadlineAt directly.
//
//   .github/workflows/ci.yml has one job per group; each job's only test-safe step
//   runs exactly
//     node scripts/test-safe.js --strict --group <name> [--jobs N]
//       --deadline <timeout-minutes - 1>
//   (--jobs 4 in group fast, PR 165; --jobs 2 in provers, 2026-12-10; none in
//   release) on [ubuntu-24.04, windows-2025], with no job-level `name:` (so the check-run
//   name is `<job id> (<os>)`), no continue-on-error, no `||` and no step-level
//   `if:`; its timeout-minutes is the measured job limit of its group (JOB_LIMITS),
//   and the one minute short of it is for checkout and setup (20-24s on
//   windows-2025) and the kill grace.
//
//   .github/workflows/release.yml "Refuse unless the commit's CI is green" assigns
//   one PowerShell array `$requiredChecks = @( '<name>', ... )` holding exactly the
//   check runs of those jobs on both OSes, and loops over all of it:
//   `foreach ($required in $requiredChecks) {` with no Select-Object, -First/-Last/
//   -Skip, indexing, break, continue or return in the step. A name in a comment or
//   anywhere outside that array does not count.
//
// Every failing case is proven to bite by scripts/w1-harness/ci-prove-time-budget-bites.js.
//
//   node scripts/test-ci-groups.js [--only <tag>[,<tag>...]]

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const safe = require('./test-safe.js');

const REQUIRED_OSES = ['ubuntu-24.04', 'windows-2025'];
// A local run without --group must not give any step less than the historical 120s.
const LOCAL_MIN_BUDGET_MS = 120000;
// Job limits by measurement (#88, orchestrator after PR 90 round 2), in minutes:
// fast took 42-44s on windows-2025, provers 244.5-271.4s, release 187-217s.
const JOB_LIMITS = { fast: 10, provers: 20, release: 15 };
// The minute between --deadline and timeout-minutes: checkout and Node setup (20-24s
// on windows-2025 in jobs 146890016673 / 146903192874) and the kill grace.
const DEADLINE_MARGIN_MINUTES = 1;

// Minimum per-step budgets (#88, decision after the PR 90 review): the largest
// duration of the step over at least 15 successful windows-2025 runs, times 3.
// A step listed here that is absent from DEFAULT_CHECKS (K5 before it merges) is not
// required, but once present it is held to its number and to the K4 prover's group;
// K5 has one windows-2025 measurement (148.1s, f3ceab5), x3.
const MIN_BUDGET_MS = {
  'scripts/w1-harness/k4-prove-live-harness-bites.js': 700000,
  'scripts/test-live-harness.js': 185000,
  'scripts/test-release-tooling.js': 240000,
  'scripts/w1-harness/v151-prove-review-tests-bite.js': 580000,
  'scripts/w1-harness/k5-prove-rubric-judge-bites.js': 445000,
  // K10 prover: 92.7s, the largest of 30 successful windows-2025 runs (CI, 2026-12-09), x3.
  // It runs test-registry-sources.js once per registry-sources mutation, and S5 (#122) added
  // spawned cases there, so the step went over the 120s default on PR 142.
  'scripts/w1-harness/k10-prove-adapters-a-bites.js': 280000,
};
const ALWAYS_PRESENT = [
  'scripts/w1-harness/k4-prove-live-harness-bites.js',
  'scripts/test-live-harness.js',
  'scripts/test-release-tooling.js',
  'scripts/w1-harness/v151-prove-review-tests-bite.js',
];
const LIVE_STEPS = [
  'scripts/w1-harness/k4-prove-live-harness-bites.js',
  'scripts/test-live-harness.js',
  'scripts/w1-harness/k5-prove-rubric-judge-bites.js',
  'scripts/test-live-judge.js',
];
const RELEASE_STEPS = ['scripts/test-release-tooling.js', 'scripts/w1-harness/v151-prove-review-tests-bite.js'];
const FAST_ANCHOR = 'scripts/test-safe-self.js';

function assert(condition, message) { if (!condition) throw new Error(message); }
const read = (relative) => fs.readFileSync(path.join(ROOT, relative), 'utf8').replace(/\r\n/g, '\n');
const scriptOf = (check) => (check.args || []).find((arg) => /\.js$/.test(arg)) || '';
const labelOf = (check) => [check.command === process.execPath ? 'node' : check.command, ...(check.args || [])].join(' ');
const timeoutOf = (check) => {
  assert(typeof safe.checkTimeoutMs === 'function', 'test-safe.js must export checkTimeoutMs(check), the one budget a check runs under');
  return safe.checkTimeoutMs(check);
};
const sameSet = (a, b) => a.length === b.length && [...a].sort().join('\n') === [...b].sort().join('\n');

function groupNames() {
  assert(Array.isArray(safe.CHECK_GROUPS) && safe.CHECK_GROUPS.length > 0, 'test-safe.js must export CHECK_GROUPS, a non-empty array of group names');
  assert(new Set(safe.CHECK_GROUPS).size === safe.CHECK_GROUPS.length, `duplicate group name in CHECK_GROUPS: ${safe.CHECK_GROUPS}`);
  assert(typeof safe.checksForGroup === 'function', 'test-safe.js must export checksForGroup(name)');
  return safe.CHECK_GROUPS;
}

function groupOfStep(script) {
  for (const name of groupNames()) {
    if (safe.checksForGroup(name).some((check) => scriptOf(check) === script)) return name;
  }
  return null;
}

// --- ci.yml, read line by line: no YAML dependency --------------------------

function ciJobs(text = read('.github/workflows/ci.yml')) {
  const jobsText = text.split(/^jobs:\n/m)[1];
  assert(jobsText, 'ci.yml has no jobs: section');
  return [...jobsText.matchAll(/^  ([a-z][a-z0-9-]*):\n([\s\S]*?)(?=^  [a-z][a-z0-9-]*:\n|(?![\s\S]))/gm)]
    .filter(([, , body]) => /^    runs-on:/m.test(body))
    .map(([, id, body]) => {
      const safeRuns = [...body.matchAll(/^\s+run:\s*(node scripts\/test-safe\.js.*)$/gm)].map((m) => m[1].trim());
      const minutes = body.match(/^    timeout-minutes:\s*(\d+)\s*$/m);
      const oses = body.match(/^\s+os:\s*\[([^\]]*)\]/m);
      return {
        id,
        body,
        hasName: /^    name:/m.test(body),
        timeoutMinutes: minutes ? Number(minutes[1]) : null,
        oses: oses ? oses[1].split(',').map((os) => os.trim()).filter(Boolean) : [],
        safeRuns,
        groups: safeRuns.map((run) => (run.match(/--group(?:=|\s+)(\S+)/) || [])[1] || null),
        deadlines: safeRuns.map((run) => (run.match(/--deadline(?:=|\s+)(\S+)/) || [])[1] || null),
      };
    });
}

// Group jobs: every job that runs test-safe.js per group. The nightly job runs
// --nightly instead (nightlyJobs) and is not a group job: release.yml must not wait
// for it, and it runs on schedule only.
function groupJobs(text) {
  return ciJobs(text).filter((job) => job.safeRuns.length > 0 && !job.safeRuns.some((run) => /--nightly\b/.test(run)));
}
function nightlyJobs(text) {
  return ciJobs(text).filter((job) => job.safeRuns.some((run) => /--nightly\b/.test(run)));
}

// The #88 static rule as one verdict, used on the real ci.yml and on its control:
// the job's only test-safe command passes --deadline, an integer number of minutes,
// one minute short of the job's timeout-minutes, so test-safe names the step the
// deadline ran out on before the runner cancels the job without one.
function deadlineVerdict(job) {
  if (!job.timeoutMinutes) return `${job.id}: no timeout-minutes`;
  const want = job.timeoutMinutes - DEADLINE_MARGIN_MINUTES;
  const got = job.deadlines[0];
  if (got === null || got === undefined) {
    return `${job.id}: "${job.safeRuns[0]}" has no --deadline; with timeout-minutes ${job.timeoutMinutes} it must pass --deadline ${want}, or a slow job is cancelled with no step named (#88)`;
  }
  if (!/^\d+$/.test(got) || Number(got) !== want) {
    return `${job.id}: --deadline ${got} must be timeout-minutes ${job.timeoutMinutes} - ${DEADLINE_MARGIN_MINUTES} = ${want}`;
  }
  return null;
}

// --- release.yml: the required check names as the step's PowerShell sees them --

function releaseGateStep(text = read('.github/workflows/release.yml')) {
  const step = text.split('\n      - name: ').find((s) => s.startsWith('Refuse unless the commit'));
  assert(step, 'release.yml lost the "Refuse unless the commit\'s CI is green" step');
  return step;
}

// Code lines of the step with comments removed (names never contain '#').
function releaseGateCode(step) {
  return step.split('\n').map((line) => {
    let quote = null;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (quote) { if (ch === quote) quote = null; continue; }
      if (ch === '\'' || ch === '"') quote = ch;
      else if (ch === '#') return line.slice(0, i);
    }
    return line;
  }).join('\n');
}

// Parses `$requiredChecks = @( 'a', 'b', ... )`: only single-quoted strings, commas,
// whitespace and comments may stand between the parentheses.
function releaseGateNames(text) {
  const step = releaseGateStep(text);
  const code = releaseGateCode(step);
  const assignments = code.match(/\$requiredChecks\s*\+?=/g) || [];
  assert(assignments.length === 1, `release.yml must assign $requiredChecks exactly once, found ${assignments.length}`);
  const start = code.search(/\$requiredChecks\s*=\s*@\(/);
  assert(start >= 0, 'release.yml: $requiredChecks must be an array literal @( ... )');
  const names = [];
  let i = code.indexOf('@(', start) + 2;
  let expectName = true;
  for (;;) {
    assert(i < code.length, 'release.yml: $requiredChecks @( is never closed');
    const ch = code[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === ')') break;
    if (ch === ',') { assert(!expectName, `release.yml: empty element in $requiredChecks at offset ${i}`); expectName = true; i++; continue; }
    if (ch === '\'') {
      assert(expectName, 'release.yml: two names in $requiredChecks without a comma');
      const end = code.indexOf('\'', i + 1);
      assert(end > i, 'release.yml: unterminated name in $requiredChecks');
      names.push(code.slice(i + 1, end));
      expectName = false;
      i = end + 1;
      continue;
    }
    throw new Error(`release.yml: $requiredChecks may hold only single-quoted names, found ${JSON.stringify(code.slice(i, i + 30))}`);
  }
  return names;
}

// --- test-safe.js main(), run as CI runs it ------------------------------------

function cliArgs(run) {
  const words = run.split(/\s+/).filter(Boolean);
  assert(words[0] === 'node' && words[1] === 'scripts/test-safe.js', `not a test-safe.js command: ${run}`);
  return words.slice(2);
}

function runCli(args, timeout = 60000) {
  const env = { ...process.env, NO_LIVE_MODEL_CALLS: '1' };
  for (const key of [...safe.LIVE_ENV_KEYS, 'NODE_OPTIONS']) delete env[key];
  return spawnSync(process.execPath, [path.join(ROOT, 'scripts/test-safe.js'), ...args], {
    cwd: ROOT, env, encoding: 'utf8', timeout,
  });
}

function listed(args) {
  const run = runCli([...args, '--list']);
  const shown = `node scripts/test-safe.js ${[...args, '--list'].join(' ')}`;
  assert(run.status === 0, `${shown} exited ${run.status}${run.error ? ` (${run.error.message})` : ''}:\n${run.stdout}${run.stderr}`);
  assert(!/^(TIME|SUMMARY|FAIL)\b/m.test(run.stdout + run.stderr), `${shown} must list, not run:\n${run.stdout}${run.stderr}`);
  return run.stdout.split(/\r?\n/).filter((line) => line.startsWith('CHECK ')).map((line) => {
    const m = line.match(/^CHECK (\d+) (.+)$/);
    assert(m, `${shown}: malformed line ${JSON.stringify(line)}; expected "CHECK <budgetMs> <label>"`);
    return { budget: Number(m[1]), label: m[2].trimEnd() };
  });
}

function sameChecks(rows, checks, what) {
  const want = checks.map((check) => `${timeoutOf(check)} ${labelOf(check)}`);
  const got = rows.map((row) => `${row.budget} ${row.label}`);
  assert(got.length === want.length && got.every((row, i) => row === want[i]),
    `${what} must run exactly these steps in this order with these budgets:\n  ${want.join('\n  ')}\ngot:\n  ${got.join('\n  ') || '(nothing)'}`);
}

// --- runtime stubs ------------------------------------------------------------

const STUB_BUDGET_MS = 3000;
function sleeper(fraction) {
  return {
    command: process.execPath,
    args: ['-e', `setTimeout(() => {}, ${Math.round(STUB_BUDGET_MS * fraction)}) /* ${fraction} */`],
    timeoutMs: STUB_BUDGET_MS,
  };
}
function sink() {
  let text = '';
  return { stream: { write(chunk) { text += String(chunk); return true; } }, text: () => text };
}
function plainEnv() {
  const env = { ...process.env };
  for (const key of [...safe.LIVE_ENV_KEYS, 'NODE_OPTIONS']) delete env[key];
  env.NO_LIVE_MODEL_CALLS = '1';
  return env;
}

async function runStub(fraction, parallel) {
  const out = sink();
  const err = sink();
  const check = sleeper(fraction);
  const options = { env: plainEnv(), stdout: out.stream, stderr: err.stream };
  const summary = parallel
    ? await safe.runChecksParallel([check], { ...options, jobs: 2 })
    : safe.runChecks([check], options);
  return { summary, text: `${out.text()}\n${err.text()}`, label: labelOf(check) };
}

function timeLines(text) {
  return [...text.matchAll(/^TIME (.+) (\d+)\/(\d+)\s*$/gm)].map((m) => ({ label: m[1], ms: Number(m[2]), budget: Number(m[3]) }));
}

// A step that passes inside its budget passes, however close to it it came (no
// ratio rule), and it still prints its TIME line: the signal stays in the log.
async function timeCase(parallel) {
  const mode = parallel ? 'runChecksParallel' : 'runChecks';
  const hot = await runStub(0.7, parallel);
  const hotTime = timeLines(hot.text).filter((line) => line.label === hot.label);
  assert(hotTime.length === 1, `${mode}: expected one "TIME ${hot.label} <ms>/${STUB_BUDGET_MS}" line, got:\n${hot.text}`);
  assert(hotTime[0].budget === STUB_BUDGET_MS && hotTime[0].ms >= STUB_BUDGET_MS * 0.7, `${mode}: TIME line wrong: ${JSON.stringify(hotTime[0])}`);
  assert(hot.summary.passed === 1 && hot.summary.failed === 0, `${mode}: a step that passes at 70% of its budget must pass (no per-step ratio rule), summary ${JSON.stringify(hot.summary)}\n${hot.text}`);
  assert(safe.exitCodeFor(hot.summary) === 0, `${mode}: a step inside its budget must leave the gate green`);
  assert(!/^FAIL/m.test(hot.text), `${mode}: no FAIL line expected for a step inside its budget:\n${hot.text}`);
}

// --- --deadline (#88, orchestrator after PR 90 round 2) ----------------------

// A stub step that sleeps `ms` under its own budget `own`; `tag` keeps labels apart.
function napper(tag, ms, own) {
  return { command: process.execPath, args: ['-e', `setTimeout(() => {}, ${ms}) /* ${tag} */`], timeoutMs: own };
}
const DEADLINE_MS = 1500;
// Long enough that a run which ignores the deadline overshoots DEADLINE_MS +
// DEADLINE_SLACK_MS, short enough that the prover's mutations stay cheap.
const LONG_SLEEP_MS = 6000;
const OWN_BUDGET_MS = 60000;
// The --jobs pool's kill grace, shortened for the stubs (they hold no pipes open),
// plus scheduling slack.
const KILL_GRACE_MS = 500;
const DEADLINE_SLACK_MS = 2500;

function deadlineLines(text) {
  return [...text.matchAll(/^FAIL \(deadline[^)\n]*\): (.+?)\s*$/gm)].map((m) => m[1]);
}

async function runWith(checks, parallel, extra) {
  const out = sink();
  const err = sink();
  const options = { env: plainEnv(), stdout: out.stream, stderr: err.stream, ...extra };
  const startedAt = Date.now();
  const summary = parallel
    ? await safe.runChecksParallel(checks, { ...options, jobs: 2, killGraceMs: KILL_GRACE_MS })
    : safe.runChecks(checks, options);
  return { summary, text: `${out.text()}\n${err.text()}`, elapsed: Date.now() - startedAt };
}

// The control case: a step that sleeps far past what is left of the deadline (and
// inside its own budget) is killed when the deadline runs out, named, and nothing
// after it starts; the gate is red, long before the step's own budget.
async function deadlineCase(parallel) {
  const mode = parallel ? 'runChecksParallel' : 'runChecks';
  const slow = parallel
    ? [napper('slow-a', LONG_SLEEP_MS, OWN_BUDGET_MS), napper('slow-b', LONG_SLEEP_MS, OWN_BUDGET_MS)]
    : [napper('slow', LONG_SLEEP_MS, OWN_BUDGET_MS)];
  const after = napper('after-deadline', 10, OWN_BUDGET_MS);
  const checks = [...slow, after];
  const deadlineAt = Date.now() + DEADLINE_MS;
  const run = await runWith(checks, parallel, { deadlineAt });
  const named = deadlineLines(run.text);
  const slowLabels = slow.map(labelOf);
  assert(named.includes(slowLabels[0]), `${mode}: the step the deadline ran out on must be named in "FAIL (deadline...): ${slowLabels[0]}", got:\n${run.text}`);
  assert(named.every((label) => slowLabels.includes(label)), `${mode}: only the running step(s) may be named as out of deadline, got ${JSON.stringify(named)}`);
  assert(!run.text.includes(labelOf(after)), `${mode}: the step after the deadline must not start (no TIME, no FAIL for it):\n${run.text}`);
  assert(safe.exitCodeFor(run.summary) !== 0 && run.summary.executed < run.summary.expected,
    `${mode}: an exhausted deadline must leave the gate red with an unstarted step, summary ${JSON.stringify(run.summary)}`);
  assert(run.elapsed >= DEADLINE_MS * 0.9, `${mode}: the step was stopped after ${run.elapsed}ms, before the ${DEADLINE_MS}ms deadline`);
  assert(run.elapsed < DEADLINE_MS + DEADLINE_SLACK_MS, `${mode}: the step was stopped after ${run.elapsed}ms; the deadline was ${DEADLINE_MS}ms (own budget ${OWN_BUDGET_MS}ms)`);
  const time = timeLines(run.text).filter((line) => line.label === slowLabels[0]);
  assert(time.length === 1 && time[0].budget > 0 && time[0].budget <= DEADLINE_MS,
    `${mode}: the step must run under min(own ${OWN_BUDGET_MS}ms, ${DEADLINE_MS}ms left), its TIME line says ${JSON.stringify(time)}`);
}

// min(): a step whose own budget is smaller than what is left of the deadline is
// killed by its own budget, as an ordinary timeout, and the next step still runs.
async function ownBudgetFirstCase(parallel) {
  const mode = parallel ? 'runChecksParallel' : 'runChecks';
  const own = napper('own-budget', 2500, 800);
  const next = napper('next', 10, OWN_BUDGET_MS);
  const run = await runWith([own, next], parallel, { deadlineAt: Date.now() + 15000 });
  assert(new RegExp(`^FAIL \\(timeout after 800ms\\): ${labelOf(own).replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}\\s*$`, 'm').test(run.text),
    `${mode}: a step over its own 800ms budget, with 15s of deadline left, must fail "FAIL (timeout after 800ms)":\n${run.text}`);
  assert(deadlineLines(run.text).length === 0, `${mode}: no deadline ran out, none may be reported:\n${run.text}`);
  const time = timeLines(run.text);
  assert(time.some((line) => line.label === labelOf(own) && line.budget === 800), `${mode}: TIME of the step must show its own 800ms budget:\n${run.text}`);
  assert(time.some((line) => line.label === labelOf(next)), `${mode}: the next step must still run when only a step budget fired:\n${run.text}`);
}

// What the CI job runs: main() with --deadline, counted from its own start. A
// deadline of a fraction of a second runs out on one of the group's first steps,
// which is named; no later step of the group starts; the exit code is not 0.
const CLI_DEADLINE_TIMEOUT_MS = 15000;
function deadlineCliCase() {
  groupNames();
  const group = groupOfStep(FAST_ANCHOR);
  assert(group, `${FAST_ANCHOR} is in no group`);
  const labels = safe.checksForGroup(group).map(labelOf);
  const startedAt = Date.now();
  // 15s: the run should end in well under a second; a run that ignores --deadline
  // would go on through the whole group (in the prover's copy, recursing into this
  // file), and that must fail here, quickly, not at a long timeout.
  const run = runCli(['--strict', '--group', group, '--deadline', '0.002'], CLI_DEADLINE_TIMEOUT_MS);
  const elapsed = Date.now() - startedAt;
  const text = `${run.stdout}${run.stderr}`;
  const shown = `node scripts/test-safe.js --strict --group ${group} --deadline 0.002`;
  assert(!run.error, `${shown} did not finish: ${run.error && run.error.message}\n${text}`);
  assert(run.status !== 0 && run.status !== null, `${shown} must exit non-zero when its deadline runs out, got ${run.status}:\n${text}`);
  const named = deadlineLines(text);
  assert(named.length > 0 && named.every((label) => labels.includes(label)),
    `${shown} must name the step of group ${group} the deadline ran out on as "FAIL (deadline...): <label>", got ${JSON.stringify(named)}:\n${text}`);
  const last = Math.max(...named.map((label) => labels.indexOf(label)));
  const started = new Set(timeLines(text).map((line) => line.label));
  const late = labels.slice(last + 1).filter((label) => started.has(label));
  assert(late.length === 0, `${shown}: steps started after the deadline ran out: ${late.join('; ')}`);
  assert(elapsed < CLI_DEADLINE_TIMEOUT_MS, `${shown} took ${elapsed}ms for a 120ms deadline`);
  for (const bad of [['--deadline', '0'], ['--deadline', 'abc'], ['--deadline']]) {
    const refused = runCli(['--strict', '--group', group, ...bad, '--list']);
    assert(refused.status === 2, `${bad.join(' ')} must exit 2 before running anything, got ${refused.status}:\n${refused.stdout}${refused.stderr}`);
  }
}

// --- cases --------------------------------------------------------------------

const CASES = [
  ['groups-cover-all', () => {
    const names = groupNames();
    const seen = new Map();
    for (const name of names) {
      const checks = safe.checksForGroup(name);
      assert(Array.isArray(checks) && checks.length > 0, `group ${name} is empty`);
      for (const check of checks) {
        assert(safe.DEFAULT_CHECKS.includes(check), `group ${name} returns a check that is not in DEFAULT_CHECKS: ${labelOf(check)}`);
        assert(!seen.has(check), `${labelOf(check)} is in two groups: ${seen.get(check)} and ${name}`);
        seen.set(check, name);
      }
    }
    const orphans = safe.DEFAULT_CHECKS.filter((check) => !seen.has(check)).map(labelOf);
    assert(orphans.length === 0, `checks in no group (no CI job runs them): ${orphans.join('; ')}`);
  }],

  ['no-flag-runs-all', () => {
    groupNames();
    for (const none of [undefined, null]) {
      const all = safe.checksForGroup(none);
      assert(Array.isArray(all) && all.length === safe.DEFAULT_CHECKS.length && all.every((check, i) => check === safe.DEFAULT_CHECKS[i]),
        `checksForGroup(${none}) must return every check in order, so a local run without --group is unchanged`);
    }
  }],

  ['group-flag-parsed', () => {
    const names = groupNames();
    const plain = safe.parseArgs(['--strict']);
    assert(plain.group === undefined || plain.group === null, `no --group must select no group, got ${plain.group}`);
    assert(plain.jobs === 1 && plain.strict === true, 'parseArgs without flags changed');
    for (const name of names) {
      assert(safe.parseArgs(['--strict', '--group', name]).group === name, `--group ${name} not parsed`);
      assert(safe.parseArgs([`--group=${name}`, '--strict']).group === name, `--group=${name} not parsed`);
    }
    const refuses = (argv) => { try { safe.parseArgs(argv); } catch { return true; } return false; };
    assert(refuses(['--strict', '--group', 'no-such-group']), 'an unknown group must be refused, not run as an empty gate');
    assert(refuses(['--strict', '--group']), '--group without a value must be refused');
    assert(refuses(['--group=']), '--group= without a value must be refused');
    assert(refuses(['--group', names[0], '--group', names[names.length - 1]]), 'two --group flags must be refused, not resolved to one of them');
    assert(refuses([`--group=${names[0]}`, `--group=${names[0]}`]), 'a repeated --group must be refused');
  }],

  ['groups-match-ci-jobs', () => {
    const names = groupNames();
    const jobs = groupJobs();
    assert(jobs.length > 0, 'no ci.yml job runs scripts/test-safe.js');
    const jobGroups = [];
    for (const job of jobs) {
      assert(job.safeRuns.length === 1, `${job.id}: runs test-safe.js ${job.safeRuns.length} times`);
      assert(/^node scripts\/test-safe\.js --strict --group [a-z][a-z0-9-]*( --jobs [24])? --deadline \d+$/.test(job.safeRuns[0]),
        `${job.id}: the step must run exactly "node scripts/test-safe.js --strict --group <name> [--jobs 4|2] --deadline <minutes>", got "${job.safeRuns[0]}"`);
      // The --jobs pool where it pays: fast on 4 workers for the 4 vCPU of ubuntu-24.04
      // and windows-2025 (public repositories; PR 165), many independent steps; provers
      // on 2 (2026-12-10), since K4/K5 start their own workers and 4 lanes would put up
      // to 16 processes on 4 vCPU; release sequential, it has two steps.
      const POOL = { fast: ' --jobs 4 ', provers: ' --jobs 2 ' };
      const want = POOL[job.groups[0]] || null;
      const got = (job.safeRuns[0].match(/ --jobs \d+ /) || [null])[0];
      assert(got === want, `${job.id}: group ${job.groups[0]} runs ${want ? `with${want.trimEnd()}` : 'without --jobs'}, got "${job.safeRuns[0]}"`);
      assert(!job.hasName, `${job.id}: a job-level name: changes the check-run name release.yml looks for`);
      assert(sameSet(job.oses, REQUIRED_OSES), `${job.id}: matrix os must be [${REQUIRED_OSES.join(', ')}], got [${job.oses.join(', ')}]`);
      assert(/^\s+fetch-depth:\s*0\s*$/m.test(job.body) && /^\s+fetch-tags:\s*true\s*$/m.test(job.body), `${job.id}: checkout must fetch full history and tags`);
      assert(/NO_LIVE_MODEL_CALLS:\s*'1'/.test(job.body), `${job.id}: must force NO_LIVE_MODEL_CALLS`);
      assert(/^    if: github\.event_name != 'schedule'\s*$/m.test(job.body), `${job.id}: must skip the scheduled run`);
      assert(job.timeoutMinutes, `${job.id}: needs its own timeout-minutes`);
      jobGroups.push(job.groups[0]);
    }
    const dup = jobGroups.filter((g, i) => jobGroups.indexOf(g) !== i);
    assert(dup.length === 0, `group run by more than one job: ${dup}`);
    const noJob = names.filter((g) => !jobGroups.includes(g));
    assert(noJob.length === 0, `group with no CI job (its checks never run in CI): ${noJob}`);
    const unknown = jobGroups.filter((g) => !names.includes(g));
    assert(unknown.length === 0, `ci.yml runs a group test-safe.js does not define: ${unknown}`);
  }],

  // A red step must turn its job red: nothing in a group job may swallow the exit
  // code or skip the step.
  ['ci-job-hygiene', () => {
    for (const job of groupJobs()) {
      assert(!/continue-on-error/.test(job.body), `${job.id}: continue-on-error lets a red group pass`);
      assert(!/\|\|/.test(job.body), `${job.id}: "||" in a step swallows the gate's exit code`);
      assert(!/^ {6,}(- )?if:/m.test(job.body), `${job.id}: a step-level if: can skip the gate; only the job-level schedule condition is allowed`);
    }
  }],

  // PR 92: an unquoted step name with ": " in it ("... (windows: D:, ...)") made
  // ci.yml invalid YAML, so no job ran at all, and every case above still passed,
  // because they read the file with regular expressions. There is no YAML parser
  // here (no dependencies), so this holds the one construction that broke it: a
  // plain `name:` value may not contain ": " or " #", nor end with ":".
  ['workflow-names-are-plain-yaml', () => {
    for (const file of ['.github/workflows/ci.yml', '.github/workflows/release.yml']) {
      const lines = read(file).split('\n');
      let names = 0;
      lines.forEach((line, i) => {
        const m = line.match(/^\s*(?:- )?name:\s*(.*?)\s*$/);
        if (!m) return;
        names++;
        const value = m[1];
        if (/^['"]/.test(value)) return;
        assert(!/: | #|:$/.test(value), `${file}:${i + 1}: unquoted name "${value}" is not a plain YAML scalar (": ", " #" or a trailing ":"); quote it or reword it`);
      });
      assert(names > 0, `${file}: no name: lines found, so nothing was checked`);
    }
  }],

  // main(): what each CI job really runs. Its own command line plus --list must name
  // exactly the steps of its group, in order, with the budgets they run under.
  ['main-group-mapping', () => {
    groupNames();
    const jobs = groupJobs();
    assert(jobs.length > 0, 'no ci.yml job runs scripts/test-safe.js');
    for (const job of jobs) {
      const group = job.groups[0];
      assert(group && safe.CHECK_GROUPS.includes(group), `${job.id}: no known --group`);
      sameChecks(listed(cliArgs(job.safeRuns[0])), safe.checksToRun({ group }), `ci.yml job ${job.id} ("${job.safeRuns[0]}")`);
    }
    sameChecks(listed(['--strict']), safe.checksToRun({}), 'a run without --group');
    const names = safe.CHECK_GROUPS;
    const twice = runCli(['--strict', '--group', names[0], '--group', names[names.length - 1], '--list']);
    assert(twice.status === 2, `two --group flags must exit 2 before running anything, got ${twice.status}:\n${twice.stdout}${twice.stderr}`);
  }],

  // Local runs keep the historical floor; a group never shrinks a step's budget.
  ['local-budgets', () => {
    groupNames();
    assert(safe.DEFAULT_CHECK_TIMEOUT_MS >= LOCAL_MIN_BUDGET_MS, `DEFAULT_CHECK_TIMEOUT_MS ${safe.DEFAULT_CHECK_TIMEOUT_MS} < ${LOCAL_MIN_BUDGET_MS}`);
    const local = new Map(listed(['--strict']).map((row) => [row.label, row.budget]));
    const low = [...local].filter(([, budget]) => budget < LOCAL_MIN_BUDGET_MS);
    assert(low.length === 0, `a local run without --group gives steps under ${LOCAL_MIN_BUDGET_MS}ms: ${low.map(([l, b]) => `${l}=${b}`).join('; ')}`);
    for (const name of safe.CHECK_GROUPS) {
      for (const row of listed(['--strict', '--group', name])) {
        assert(local.get(row.label) === row.budget, `--group ${name} runs ${row.label} under ${row.budget}ms, a local run under ${local.get(row.label)}ms; a group must not change a step's budget`);
      }
    }
  }],

  ['deadline-matches-job-limit', () => {
    groupNames();
    const jobs = groupJobs();
    assert(jobs.length > 0, 'no ci.yml job runs scripts/test-safe.js');
    for (const job of jobs) {
      const verdict = deadlineVerdict(job);
      assert(!verdict, verdict);
    }
  }],

  // The #88 control through the same reader and verdict: a job at 10 minutes with
  // --deadline 9 is green; no --deadline, --deadline equal to the limit, over it, or
  // a fraction are red.
  ['deadline-control-88', () => {
    const yml = (minutes, run) => [
      'jobs:',
      '  strict-safe:',
      '    strategy:',
      '      matrix:',
      '        os: [ubuntu-24.04, windows-2025]',
      '    runs-on: ${{ matrix.os }}',
      `    timeout-minutes: ${minutes}`,
      '    steps:',
      '      - name: Safe verification',
      `        run: ${run}`,
      '',
    ].join('\n');
    const job = (minutes, tail) => {
      const [read] = groupJobs(yml(minutes, `node scripts/test-safe.js --strict --group all${tail}`));
      assert(read && read.timeoutMinutes === minutes, 'control: the job was not read');
      return read;
    };
    assert(!deadlineVerdict(job(10, ' --deadline 9')), `control: timeout-minutes 10 with --deadline 9 must be green: ${deadlineVerdict(job(10, ' --deadline 9'))}`);
    assert(!deadlineVerdict(job(10, ' --deadline=9')), 'control: --deadline=9 is the same flag');
    assert(deadlineVerdict(job(10, '')), 'control: no --deadline must be red (the #88 job: cancelled with no step named)');
    assert(deadlineVerdict(job(10, ' --deadline 10')), 'control: --deadline equal to timeout-minutes leaves no minute for setup; must be red');
    assert(deadlineVerdict(job(10, ' --deadline 12')), 'control: --deadline over timeout-minutes must be red');
    assert(deadlineVerdict(job(10, ' --deadline 8.5')), 'control: a fractional --deadline in ci.yml must be red');
  }],

  // Job limits by measurement, not by the sum of the step budgets (that gave fast 74
  // minutes for a 42-44s job).
  ['job-limits-measured', () => {
    groupNames();
    const jobs = groupJobs();
    assert(sameSet(Object.keys(JOB_LIMITS), safe.CHECK_GROUPS), `JOB_LIMITS names [${Object.keys(JOB_LIMITS)}], CHECK_GROUPS [${safe.CHECK_GROUPS}]`);
    for (const job of jobs) {
      const group = job.groups[0];
      assert(group in JOB_LIMITS, `${job.id}: group ${group} has no measured job limit`);
      assert(job.timeoutMinutes === JOB_LIMITS[group], `${job.id}: timeout-minutes ${job.timeoutMinutes}, the measured limit of group ${group} is ${JOB_LIMITS[group]}`);
    }
  }],

  ['measured-budgets', () => {
    groupNames();
    for (const [script, need] of Object.entries(MIN_BUDGET_MS)) {
      const check = safe.DEFAULT_CHECKS.find((c) => scriptOf(c) === script);
      if (!check) {
        assert(!ALWAYS_PRESENT.includes(script), `${script} disappeared from DEFAULT_CHECKS`);
        continue;
      }
      assert(timeoutOf(check) >= need, `${script}: budget ${timeoutOf(check)}ms < ${need}ms (the largest of >= 15 windows-2025 runs x3, #88)`);
    }
  }],

  ['group-placement', () => {
    const names = groupNames();
    assert(names.length >= 3, `at least three groups expected (fast checks, heavy provers, release tooling); got ${names}`);
    const live = LIVE_STEPS.filter((s) => safe.DEFAULT_CHECKS.some((c) => scriptOf(c) === s)).map((s) => [s, groupOfStep(s)]);
    const rel = RELEASE_STEPS.map((s) => [s, groupOfStep(s)]);
    const fast = groupOfStep(FAST_ANCHOR);
    assert(live.length >= 2 && live.every(([, g]) => g && g === live[0][1]), `K4/K5 harness steps must share one group: ${JSON.stringify(live)}`);
    assert(rel.every(([, g]) => g && g === rel[0][1]), `release tooling and v151 must share one group: ${JSON.stringify(rel)}`);
    assert(fast && new Set([fast, live[0][1], rel[0][1]]).size === 3, `fast (${fast}), provers (${live[0][1]}) and release (${rel[0][1]}) must be three different groups`);
    const toolchain = safe.DEFAULT_CHECKS.filter((c) => c.toolchain).map((c) => groupOfStep(scriptOf(c)));
    assert(toolchain.every((g) => g === rel[0][1]), `toolchain checks outside the release group: ${toolchain}`);
  }],

  ['release-requires-all-jobs', () => {
    const expected = groupJobs().flatMap((job) => job.oses.map((os) => `${job.id} (${os})`));
    const named = releaseGateNames();
    assert(expected.length >= REQUIRED_OSES.length, 'no strict-safe jobs found in ci.yml');
    assert(new Set(named).size === named.length, `release.yml names a check twice: ${named}`);
    const missing = expected.filter((n) => !named.includes(n));
    const extra = named.filter((n) => !expected.includes(n));
    assert(missing.length === 0 && extra.length === 0,
      `release.yml $requiredChecks must hold exactly the strict-safe group jobs on both OSes; missing [${missing.join(', ')}], not in ci.yml [${extra.join(', ')}]`);
  }],

  // The list only counts if every element reaches the check.
  ['release-loop-covers-list', () => {
    const code = releaseGateCode(releaseGateStep());
    const loops = code.match(/\bforeach\s*\(/g) || [];
    assert(loops.length === 1, `release.yml gate must have exactly one foreach, found ${loops.length}`);
    assert(/\bforeach \(\$required in \$requiredChecks\) \{/.test(code), 'release.yml gate must loop "foreach ($required in $requiredChecks) {" over the whole list');
    const cut = code.match(/Select-Object|-First\b|-Last\b|-Skip\b|\$requiredChecks\s*\[|\bbreak\b|\bcontinue\b|\breturn\b/);
    assert(!cut, `release.yml gate must not cut the list or the loop short: found "${cut && cut[0]}"`);
    const body = code.slice(code.search(/\bforeach \(/));
    assert(/throw "\$required has no successful run/.test(body) && /throw "\$required failed/.test(body), 'release.yml gate loop must throw for a required check without a success and for one that failed');
  }],

  // Plan step 2 (owner decision 2026-12-08): K4 and v151 leave the per-PR run on
  // windows-2025 and run nightly there; K5 joins them (owner decision 2026-12-10); every other platform and every local run
  // keep them. One nightly job, windows only, schedule or manual dispatch only.
  ['nightly-windows', () => {
    const nightly = safe.DEFAULT_CHECKS.filter((c) => c.nightlyOn).map(scriptOf).sort();
    assert(JSON.stringify(nightly) === JSON.stringify(['scripts/w1-harness/k4-prove-live-harness-bites.js', 'scripts/w1-harness/k5-prove-rubric-judge-bites.js', 'scripts/w1-harness/v151-prove-review-tests-bite.js']),
      `nightly-only checks must be exactly K4, K5 and v151, got ${nightly}`);
    assert(safe.DEFAULT_CHECKS.filter((c) => c.nightlyOn).every((c) => c.nightlyOn === 'win32'), 'nightly-only is a windows decision');
    const run = (opts) => safe.checksToRun(opts).map(scriptOf);
    assert(sameSet(run({ nightly: true, platform: 'win32' }), nightly), 'windows --nightly must run exactly K4, K5 and v151');
    assert(run({ nightly: true, platform: 'linux' }).length === 0, 'linux --nightly runs nothing');
    for (const c of safe.DEFAULT_CHECKS.filter((x) => x.nightlyOn)) {
      const script = scriptOf(c);
      assert(!run({ group: c.group, platform: 'win32', ci: true }).includes(script), `${script} must leave the windows CI ${c.group} job`);
      assert(run({ group: c.group, platform: 'linux', ci: true }).includes(script), `${script} must stay in the ubuntu CI ${c.group} job`);
      assert(run({ group: c.group, platform: 'win32', ci: false }).includes(script), `${script} must stay in a local windows run`);
    }
    const refuses = (argv) => { try { safe.parseArgs(argv); } catch { return true; } return false; };
    assert(refuses(['--nightly', '--group', 'provers']), '--nightly with --group must be refused');
    // The command line passes --nightly on (PR 173 review): on this platform it lists
    // exactly this platform's nightly checks (none on linux, K4/K5/v151 on win32).
    sameChecks(listed(['--strict', '--nightly']), safe.checksToRun({ nightly: true }), `node scripts/test-safe.js --strict --nightly on ${process.platform}`);
    const jobs = nightlyJobs();
    assert(jobs.length === 1, `ci.yml must have exactly one --nightly job, found ${jobs.length}`);
    const [job] = jobs;
    assert(/^    runs-on: windows-2025\s*$/m.test(job.body) && job.oses.length === 0, `${job.id}: runs on windows-2025 only`);
    assert(/^    if: github\.event_name == 'schedule' \|\| github\.event_name == 'workflow_dispatch'\s*$/m.test(job.body), `${job.id}: schedule or manual dispatch only`);
    assert(job.safeRuns.length === 1 && /^node scripts\/test-safe\.js --strict --nightly --deadline \d+$/.test(job.safeRuns[0]), `${job.id}: must run "node scripts/test-safe.js --strict --nightly --deadline <minutes>"`);
    assert(deadlineVerdict(job) === null, deadlineVerdict(job) || '');
    assert(!/continue-on-error/.test(job.body) && !/\|\|/.test(job.safeRuns.join('\n')) && !/^ {6,}(- )?if:/m.test(job.body), `${job.id}: nothing may swallow the exit code`);
    assert(/NO_LIVE_MODEL_CALLS:\s*'1'/.test(job.body) && /fetch-depth:\s*0/.test(job.body), `${job.id}: offline, full history`);
    assert(!releaseGateNames().some((n) => n.startsWith(`${job.id} `)), 'release.yml must not wait for the nightly job');
  }],

  ['time-sequential', () => timeCase(false)],
  ['time-parallel', () => timeCase(true)],

  ['deadline-flag-parsed', () => {
    const plain = safe.parseArgs(['--strict']);
    assert(plain.deadlineMinutes === undefined, `no --deadline must leave deadlineMinutes undefined (behaviour as before), got ${plain.deadlineMinutes}`);
    assert(safe.parseArgs(['--strict', '--deadline', '9']).deadlineMinutes === 9, '--deadline 9 not parsed');
    assert(safe.parseArgs(['--deadline=14', '--strict']).deadlineMinutes === 14, '--deadline=14 not parsed');
    assert(safe.parseArgs(['--deadline', '0.5']).deadlineMinutes === 0.5, '--deadline 0.5 (30s) not parsed; fractions of a minute are allowed');
    const both = safe.parseArgs(['--strict', '--group', safe.CHECK_GROUPS[0], '--deadline', '19']);
    assert(both.deadlineMinutes === 19 && both.group === safe.CHECK_GROUPS[0], '--group and --deadline together not parsed');
    const refuses = (argv) => { try { safe.parseArgs(argv); } catch { return true; } return false; };
    for (const bad of [['--deadline'], ['--deadline='], ['--deadline', '0'], ['--deadline', '0.0'], ['--deadline', '-1'],
      ['--deadline', 'abc'], ['--deadline', '1e3'], ['--deadline', 'Infinity'], ['--deadline', '9m'], ['--deadline', '.5'],
      ['--deadline', '9', '--deadline', '9'], ['--deadline=9', '--deadline', '14']]) {
      assert(refuses(bad), `${bad.join(' ')} must be refused`);
    }
  }],
  ['deadline-sequential', () => deadlineCase(false)],
  ['deadline-parallel', () => deadlineCase(true)],
  ['deadline-own-budget-first', async () => { await ownBudgetFirstCase(false); await ownBudgetFirstCase(true); }],
  ['deadline-cli', () => deadlineCliCase()],
];

async function main(argv = process.argv.slice(2)) {
  let only = null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--only') only = (argv[++i] || '').split(',').filter(Boolean);
    else if (argv[i].startsWith('--only=')) only = argv[i].slice(7).split(',').filter(Boolean);
    else { console.error(`Unknown argument: ${argv[i]}`); return 2; }
  }
  const tags = CASES.map(([tag]) => tag);
  if (only && (!only.length || only.some((tag) => !tags.includes(tag)))) {
    console.error(`--only: unknown case among ${only}; known: ${tags.join(', ')}`);
    return 2;
  }
  let failed = 0;
  let passed = 0;
  for (const [tag, fn] of CASES) {
    if (only && !only.includes(tag)) continue;
    try { await fn(); passed++; console.log(`PASS ${tag}`); }
    catch (error) { failed++; console.log(`FAIL ${tag}: ${error.message}`); }
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  return failed ? 1 : 0;
}

if (require.main === module) main().then((code) => { process.exitCode = code; });

module.exports = { CASES, ciJobs, groupJobs, nightlyJobs, releaseGateNames };
