#!/usr/bin/env node
'use strict';

// Issue #88: strict-safe was one CI job with one timeout-minutes, while the sum of
// its checks' own budgets was twice that limit. A step budget could never fire
// before the job was cancelled, the cancellation named no step, and K4 merged at
// 83% of the job limit with nothing saying so. K5 then tipped windows-2025 over.
//
// The fix splits the gate into groups, each its own CI job with its own limit, and
// makes every check report and defend its own headroom. This file is the contract:
//
//   scripts/test-safe.js exports
//     CHECK_GROUPS            array of group names (data, not code)
//     checksForGroup(name)    the DEFAULT_CHECKS objects of that group; with no name
//                             (undefined/null) it returns DEFAULT_CHECKS itself, all
//                             of them, so a local run without --group is unchanged
//     parseArgs(argv)         accepts --group <name> and --group=<name>, returns
//                             { group }; an unknown or missing name throws
//     BUDGET_FAIL_RATIO       0.6, declared as `const BUDGET_FAIL_RATIO = 0.6`
//     runChecks / runChecksParallel
//                             write `TIME <label> <ms>/<timeoutMs>` for every check
//                             to the injected stdout or stderr, and fail a check that
//                             used more than BUDGET_FAIL_RATIO of its timeoutMs with
//                             a `FAIL (budget...` line naming it
//     checkTimeoutMs(check)   optional; otherwise check.timeoutMs || default
//
//   .github/workflows/ci.yml has one job per group; each job runs
//     node scripts/test-safe.js --strict --group <name>
//   on [ubuntu-24.04, windows-2025], has no job-level `name:` (so the check-run
//   name is `<job id> (<os>)`), and its timeout-minutes covers the sum of the
//   budgets of its group's checks.
//
//   .github/workflows/release.yml "Refuse unless the commit's CI is green" names,
//   as quoted literals, exactly the check runs of those jobs on both OSes.
//
// Every failing case is proven to bite by scripts/w1-harness/ci-prove-time-budget-bites.js.
//
//   node scripts/test-ci-groups.js [--only <tag>[,<tag>...]]

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const safe = require('./test-safe.js');

const REQUIRED_OSES = ['ubuntu-24.04', 'windows-2025'];

// Minimum per-check budgets. Each is a windows-2025 measurement from #88 divided by
// the budget ratio (a check that uses more than 60% of its budget fails), or the
// orchestrator's number where it is larger. A step listed here that is absent from
// DEFAULT_CHECKS (K5 before it merges) is not required, but once present it is held
// to its number and to the K4 prover's group.
const MEASURED_WINDOWS_MS = {
  'scripts/w1-harness/k4-prove-live-harness-bites.js': 231000,
  'scripts/test-live-harness.js': 61600,
  'scripts/w1-harness/k5-prove-rubric-judge-bites.js': 148100,
  'scripts/test-live-judge.js': 19800,
  'scripts/test-release-tooling.js': 52400,
  'scripts/w1-harness/v151-prove-review-tests-bite.js': 178600,
};
const ORCHESTRATOR_MIN_MS = {
  'scripts/w1-harness/k4-prove-live-harness-bites.js': 480000,
};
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
const timeoutOf = (check) => (typeof safe.checkTimeoutMs === 'function'
  ? safe.checkTimeoutMs(check)
  : (check.timeoutMs || safe.DEFAULT_CHECK_TIMEOUT_MS));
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
      const safeRuns = [...body.matchAll(/^\s+run:\s*node scripts\/test-safe\.js(.*)$/gm)].map((m) => m[1].trim());
      const minutes = body.match(/^    timeout-minutes:\s*(\d+)\s*$/m);
      const oses = body.match(/^\s+os:\s*\[([^\]]*)\]/m);
      return {
        id,
        body,
        hasName: /^    name:/m.test(body),
        timeoutMinutes: minutes ? Number(minutes[1]) : null,
        oses: oses ? oses[1].split(',').map((os) => os.trim()).filter(Boolean) : [],
        safeRuns,
        groups: safeRuns.map((args) => (args.match(/--group(?:=|\s+)(\S+)/) || [])[1] || null),
      };
    });
}

function groupJobs() {
  return ciJobs().filter((job) => job.safeRuns.length > 0);
}

function releaseGateNames(text = read('.github/workflows/release.yml')) {
  const step = text.split('\n      - name: ').find((s) => s.startsWith('Refuse unless the commit'));
  assert(step, 'release.yml lost the "Refuse unless the commit\'s CI is green" step');
  return [...step.matchAll(/'([a-z][a-z0-9-]* \([a-z0-9.-]+\))'/g)].map((m) => m[1]);
}

// --- runtime stubs ------------------------------------------------------------

const STUB_BUDGET_MS = 2000;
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

async function budgetCase(parallel) {
  const mode = parallel ? 'runChecksParallel' : 'runChecks';
  // The #88 control case: a step at 70% of its budget is red and named; at 30% green.
  const hot = await runStub(0.7, parallel);
  const hotTime = timeLines(hot.text).filter((line) => line.label === hot.label);
  assert(hotTime.length === 1, `${mode}: expected one "TIME ${hot.label} <ms>/${STUB_BUDGET_MS}" line, got:\n${hot.text}`);
  assert(hotTime[0].budget === STUB_BUDGET_MS && hotTime[0].ms >= STUB_BUDGET_MS * 0.7, `${mode}: TIME line wrong: ${JSON.stringify(hotTime[0])}`);
  assert(hot.summary.failed === 1 && hot.summary.passed === 0, `${mode}: a step at 70% of its budget must fail, summary ${JSON.stringify(hot.summary)}`);
  assert(safe.exitCodeFor(hot.summary) !== 0, `${mode}: a step over its budget ratio must make the gate exit non-zero`);
  const failLine = hot.text.split('\n').find((line) => /^FAIL \(budget/.test(line));
  assert(failLine && failLine.includes(hot.label), `${mode}: expected "FAIL (budget...)" naming ${hot.label}, got:\n${hot.text}`);

  const cool = await runStub(0.3, parallel);
  const coolTime = timeLines(cool.text).filter((line) => line.label === cool.label);
  assert(coolTime.length === 1 && coolTime[0].budget === STUB_BUDGET_MS, `${mode}: a passing step must print its TIME line too, got:\n${cool.text}`);
  assert(cool.summary.passed === 1 && cool.summary.failed === 0, `${mode}: a step at 30% of its budget must pass, summary ${JSON.stringify(cool.summary)}\n${cool.text}`);
  assert(!/FAIL \(budget/.test(cool.text), `${mode}: no budget failure expected at 30%`);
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
  }],

  ['groups-match-ci-jobs', () => {
    const names = groupNames();
    const jobs = groupJobs();
    assert(jobs.length > 0, 'no ci.yml job runs scripts/test-safe.js');
    const jobGroups = [];
    for (const job of jobs) {
      assert(job.safeRuns.length === 1, `${job.id}: runs test-safe.js ${job.safeRuns.length} times`);
      assert(/(^|\s)--strict(\s|$)/.test(job.safeRuns[0]), `${job.id}: test-safe.js must run with --strict`);
      assert(job.groups[0], `${job.id}: runs test-safe.js without --group; every strict-safe job runs one group`);
      assert(!job.hasName, `${job.id}: a job-level name: changes the check-run name release.yml looks for`);
      assert(sameSet(job.oses, REQUIRED_OSES), `${job.id}: matrix os must be [${REQUIRED_OSES.join(', ')}], got [${job.oses.join(', ')}]`);
      assert(/^\s+fetch-depth:\s*0\s*$/m.test(job.body) && /^\s+fetch-tags:\s*true\s*$/m.test(job.body), `${job.id}: checkout must fetch full history and tags`);
      assert(/NO_LIVE_MODEL_CALLS:\s*'1'/.test(job.body), `${job.id}: must force NO_LIVE_MODEL_CALLS`);
      assert(/if: github\.event_name != 'schedule'/.test(job.body), `${job.id}: must skip the scheduled run`);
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

  ['group-budget-fits-job', () => {
    groupNames();
    for (const job of groupJobs()) {
      const group = job.groups[0];
      assert(group && safe.CHECK_GROUPS.includes(group) && job.timeoutMinutes, `${job.id}: no group or no timeout-minutes`);
      const checks = safe.checksForGroup(group);
      const sum = checks.reduce((total, check) => total + timeoutOf(check), 0);
      const limit = job.timeoutMinutes * 60000;
      assert(sum <= limit, `${job.id}: the budgets of group ${group} add up to ${sum}ms, over timeout-minutes ${job.timeoutMinutes} (${limit}ms); a step budget could never fire before the job is cancelled (#88)`);
    }
  }],

  ['measured-budgets', () => {
    groupNames();
    for (const [script, measured] of Object.entries(MEASURED_WINDOWS_MS)) {
      const check = safe.DEFAULT_CHECKS.find((c) => scriptOf(c) === script);
      if (!check) continue;
      const need = Math.max(Math.ceil(measured / 0.6), ORCHESTRATOR_MIN_MS[script] || 0);
      assert(timeoutOf(check) >= need, `${script}: timeoutMs ${timeoutOf(check)} < ${need} (windows-2025 measured ${measured}ms in #88; it must stay under 60% of its budget)`);
    }
    for (const script of Object.keys(ORCHESTRATOR_MIN_MS)) {
      assert(safe.DEFAULT_CHECKS.some((c) => scriptOf(c) === script), `${script} disappeared from DEFAULT_CHECKS`);
    }
  }],

  ['group-placement', () => {
    const names = groupNames();
    assert(names.length === 3, `three groups expected (fast checks, heavy provers, release tooling); got ${names}`);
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
      `release.yml gate must require exactly the strict-safe group jobs on both OSes; missing [${missing.join(', ')}], not in ci.yml [${extra.join(', ')}]`);
  }],

  ['budget-ratio-data', () => {
    assert(safe.BUDGET_FAIL_RATIO === 0.6, `BUDGET_FAIL_RATIO must be exported and equal 0.6, got ${safe.BUDGET_FAIL_RATIO}`);
    const source = read('scripts/test-safe.js');
    assert(/const BUDGET_FAIL_RATIO = 0\.6;/.test(source), 'the ratio must be one declared constant: const BUDGET_FAIL_RATIO = 0.6;');
  }],

  ['budget-sequential', () => budgetCase(false)],
  ['budget-parallel', () => budgetCase(true)],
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
