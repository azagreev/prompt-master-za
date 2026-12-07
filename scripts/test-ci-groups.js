#!/usr/bin/env node
'use strict';

// Issue #88: strict-safe was one CI job with one timeout-minutes, while the sum of
// its checks' own budgets was twice that limit. A step budget could never fire
// before the job was cancelled, the cancellation named no step, and K4 merged at
// 83% of the job limit with nothing saying so. K5 then tipped windows-2025 over.
//
// The fix splits the gate into groups, each its own CI job, and makes the job limit
// cover the sum of its steps' budgets: a slow step is then killed by its own
// timeout, with its name, before the job is cancelled without one. Every step prints
// `TIME <label> <ms>/<budget>` as a signal in the log; there is no per-step ratio
// rule (review of PR 90 in #88: a 60% line on a measurement x2 fired at 1.2x of the
// measurement and was already crossed by a green run). This file is the contract:
//
//   scripts/test-safe.js exports
//     CHECK_GROUPS            array of group names (data, not code)
//     checksForGroup(name)    the DEFAULT_CHECKS objects of that group; with no name
//                             (undefined/null) it returns DEFAULT_CHECKS itself, all
//                             of them, so a local run without --group is unchanged
//     parseArgs(argv)         accepts --group <name> and --group=<name>, returns
//                             { group }; an unknown or missing name throws, and so
//                             does a second --group
//     checkTimeoutMs(check)   the one budget a check runs under, in a run and in
//                             --list alike; the same with and without --group
//     runChecks / runChecksParallel
//                             write `TIME <label> <ms>/<budget>` for every check to
//                             the injected stdout or stderr; a check that passes
//                             inside its budget passes, however close to it
//     main(): `--list`        prints one line `CHECK <budgetMs> <label>` per check
//                             that the same arguments without --list would run, in
//                             run order, runs nothing, exits 0; with a bad argument
//                             (two --group included) it exits 2
//
//   .github/workflows/ci.yml has one job per group; each job's only test-safe step
//   runs exactly
//     node scripts/test-safe.js --strict --group <name>
//   on [ubuntu-24.04, windows-2025], with no job-level `name:` (so the check-run
//   name is `<job id> (<os>)`), no continue-on-error, no `||` and no step-level
//   `if:`; its timeout-minutes is the sum of its group's budgets rounded up to a
//   minute, plus one minute for checkout and setup.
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
// One minute of every group job goes to checkout and Node setup (20-24s on
// windows-2025 in jobs 146890016673 / 146903192874), not to test-safe.js.
const SETUP_MS = 60000;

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
      };
    });
}

function groupJobs(text) {
  return ciJobs(text).filter((job) => job.safeRuns.length > 0);
}

// The #88 invariant as one verdict, used on the real ci.yml and on the #88 control:
// the steps of a group, each killed at its own budget, must all fit in the job
// limit after setup, and the limit is that sum rounded up to a minute plus setup.
function budgetVerdict(job, checks, budgetOf = timeoutOf) {
  const sum = checks.reduce((total, check) => total + budgetOf(check), 0);
  const limit = (job.timeoutMinutes || 0) * 60000;
  const minutes = Math.ceil(sum / 60000) + SETUP_MS / 60000;
  if (sum + SETUP_MS > limit) {
    return `${job.id}: the budgets of its steps add up to ${sum}ms; with ${SETUP_MS}ms of setup that is over timeout-minutes ${job.timeoutMinutes} (${limit}ms), so the job would be cancelled with no step named before a step budget fires (#88); timeout-minutes must be ${minutes}`;
  }
  if (job.timeoutMinutes !== minutes) {
    return `${job.id}: timeout-minutes ${job.timeoutMinutes} is not derived from its steps: ceil(${sum}ms / 1 min) + 1 min setup = ${minutes}`;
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

function runCli(args) {
  const env = { ...process.env, NO_LIVE_MODEL_CALLS: '1' };
  for (const key of [...safe.LIVE_ENV_KEYS, 'NODE_OPTIONS']) delete env[key];
  return spawnSync(process.execPath, [path.join(ROOT, 'scripts/test-safe.js'), ...args], {
    cwd: ROOT, env, encoding: 'utf8', timeout: 60000,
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
      assert(/^node scripts\/test-safe\.js --strict --group [a-z][a-z0-9-]*$/.test(job.safeRuns[0]),
        `${job.id}: the step must run exactly "node scripts/test-safe.js --strict --group <name>", got "${job.safeRuns[0]}"`);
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

  // main(): what each CI job really runs. Its own command line plus --list must name
  // exactly the steps of its group, in order, with the budgets they run under.
  ['main-group-mapping', () => {
    groupNames();
    const jobs = groupJobs();
    assert(jobs.length > 0, 'no ci.yml job runs scripts/test-safe.js');
    for (const job of jobs) {
      const group = job.groups[0];
      assert(group && safe.CHECK_GROUPS.includes(group), `${job.id}: no known --group`);
      sameChecks(listed(cliArgs(job.safeRuns[0])), safe.checksForGroup(group), `ci.yml job ${job.id} ("${job.safeRuns[0]}")`);
    }
    sameChecks(listed(['--strict']), safe.DEFAULT_CHECKS, 'a local run without --group');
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

  ['group-budget-fits-job', () => {
    groupNames();
    for (const job of groupJobs()) {
      const group = job.groups[0];
      assert(group && safe.CHECK_GROUPS.includes(group) && job.timeoutMinutes, `${job.id}: no group or no timeout-minutes`);
      const verdict = budgetVerdict(job, safe.checksForGroup(group));
      assert(!verdict, verdict);
    }
  }],

  // The #88 control case through the same reader and verdict: one strict-safe job at
  // 10 minutes whose steps' budgets add up to 20 minutes (300 + 300 + 180 + 420s)
  // is red; the same steps under their derived limit are green.
  ['group-budget-control-88', () => {
    const yml = (minutes) => [
      'jobs:',
      '  strict-safe:',
      '    strategy:',
      '      matrix:',
      '        os: [ubuntu-24.04, windows-2025]',
      '    runs-on: ${{ matrix.os }}',
      `    timeout-minutes: ${minutes}`,
      '    steps:',
      '      - name: Safe verification',
      '        run: node scripts/test-safe.js --strict --group all',
      '',
    ].join('\n');
    const steps = [300000, 300000, 180000, 420000].map((timeoutMs) => ({ timeoutMs }));
    const budgetOf = (check) => check.timeoutMs;
    const [before] = groupJobs(yml(10));
    assert(before && before.timeoutMinutes === 10, 'control: the #88 job was not read');
    assert(budgetVerdict(before, steps, budgetOf), 'control: the #88 job (budgets 20 min, limit 10 min) must be red');
    const [after] = groupJobs(yml(21));
    assert(!budgetVerdict(after, steps, budgetOf), `control: budgets 20 min + 1 min setup under a 21-minute limit must be green: ${budgetVerdict(after, steps, budgetOf)}`);
    const [tight] = groupJobs(yml(20));
    assert(budgetVerdict(tight, steps, budgetOf), 'control: no minute left for setup must be red');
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

  ['time-sequential', () => timeCase(false)],
  ['time-parallel', () => timeCase(true)],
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

module.exports = { CASES, ciJobs, releaseGateNames };
