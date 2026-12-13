#!/usr/bin/env node
// Safe local/CI verification. Never calls the real Claude CLI.

const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const REPO_ROOT = path.join(__dirname, '..');
const FAKE_CLAUDE_SCRIPT = path.join(__dirname, 'fake-claude.js');
const DEFAULT_CHECK_TIMEOUT_MS = 120000;
// Grace window applied after a timed-out check has been killed. If the killed child's
// stdio pipes are still held open (a surviving grandchild on Windows, for instance),
// the pool stops waiting for it anyway, so one hung check can never hang the gate.
const TIMEOUT_KILL_GRACE_MS = 5000;

const LIVE_ENV_KEYS = [
  'PROMPT_MASTER_ALLOW_CLAUDE_RUNNER',
  'PROMPT_MASTER_ALLOW_FULL_GOLDEN',
  'PROMPT_MASTER_CLAUDE_BIN',
  'PROMPT_MASTER_TEST_CLAUDE_SCRIPT',
  'PROMPT_MASTER_MAX_LIVE_CALLS',
  'PROMPT_MASTER_SCENARIO_TIMEOUT_MS',
  'PROMPT_MASTER_SUITE_TIMEOUT_MS',
  'FAKE_CLAUDE_MARKER',
  'FAKE_CLAUDE_MODE',
  'FAKE_CLAUDE_DELAY_MS',
];

// Every check below is side-effect isolated: each one builds its fixtures under its own
// directory inside os.tmpdir() (fs.mkdtempSync, or a name with its own pid, as the K3
// prover's pm-k3-snap-<pid>) and only reads from the repository tree.
// That is the precondition for the --jobs pool; no check is exempted from it, so none
// needs a post-pool sequential slot.
//
// Groups (#88). strict-safe used to be one CI job with one timeout-minutes while the
// budgets of its checks added up to twice that limit, so a step budget could never fire
// before the job was cancelled and the cancellation named no step. Every check now
// carries `group`, and each group is its own CI job (.github/workflows/ci.yml runs
// `node scripts/test-safe.js --strict --group <name> [--jobs N] --deadline <timeout-minutes - 1>`,
// --jobs 4 in group fast (PR 165), --jobs 2 in provers, none in release)
// whose timeout-minutes is measured (fast 10, provers 20, release 15). The sum of the
// budgets is not the job limit any more (36 fast steps at 120s gave 74 minutes for a
// 42-44s job): --deadline makes test-safe keep its job's deadline itself, so the step
// it runs out on is named before the runner cancels the job without a name.
// scripts/test-ci-groups.js holds that contract.
//   fast     every check that takes seconds on windows-2025
//   provers  the K4 live-harness test and its mutation prover (and the #88 prover)
//   release  the two checks that drive a real git/pwsh toolchain
// A run without --group runs every check, as before.
//
// Budgets (#88, decision after the PR 90 review). A check runs under its own
// timeoutMs, else DEFAULT_CHECK_TIMEOUT_MS (120s), with or without --group. A check
// with its own timeoutMs is one whose windows-2025 time x3 exceeds 120s; its number
// is the largest duration over >= 15 successful windows-2025 runs, times 3. The
// budget kills the step with its name; there is no ratio rule below it. Every step
// prints `TIME <label> <ms>/<budget>` as a signal in the log.
//
// Deadline (#88, orchestrator after PR 90 round 2). `--deadline <minutes>` (fractions
// allowed) is counted from the start of main(). Each step runs under min(its budget,
// what is left of the deadline), and its TIME line shows that budget. A step killed
// because the deadline ran out prints `FAIL (deadline ...): <label>`; nothing after
// it starts and the run is red. Without --deadline nothing changes.
const CHECK_GROUPS = ['fast', 'provers', 'release'];
const DEFAULT_CHECKS = [
  { command: process.execPath, args: ['scripts/test-safe-self.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/test-registry.js'], group: 'fast' },
  // Added in v1.54.0. Quote-anchored re-verification: the offline half checks
  // that every stored quote points at a real record and a URL it cites; the
  // unit suite proves --fetch --bump only moves dates when every quote is found.
  // --no-calendar: quote dates are checked for structure here; their calendar is
  // the registry-freshness job (S5 review), so strict-safe never reds by date.
  { command: process.execPath, args: ['scripts/check-registry-sources.js', '--offline', '--no-calendar'], group: 'fast' },
  { command: process.execPath, args: ['scripts/test-registry-sources.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/test-registry-attention.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/test-release-workflow.js'], group: 'fast' },
  // Version in the feature PR (2026-12-08): a PR that changes the shipped skill
  // carries a new version itself; release.yml publishes after CI on main.
  { command: process.execPath, args: ['scripts/check-version-bump.js'], group: 'fast' },
  // PR description: level, evidence, gaps, review (docs/PROCESS.md section 1, scripts/lib/pr-body.js).
  { command: process.execPath, args: ['scripts/test-pr-body.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/test-version-bump.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/test-plugin-eval-cases.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/test-loader.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/test-skill-portability.js'], group: 'fast' },
  // Added in v1.47.0, against two defect classes this repo has already paid for.
  // A rule restated in several files drifts apart with nothing watching the
  // copies: validate-rules.js gives every rule exactly one owner and scans the
  // runtime manifest, never a literal list, so a markdown file added to the
  // skill is searched the moment it ships. A file added to the tree also falls
  // outside checkers keyed to literal lists: test-reachability.js asks whether
  // SKILL.md can still reach every shipped file, so a file nothing points at
  // fails here instead of riding along.
  { command: process.execPath, args: ['scripts/validate-rules.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/test-reachability.js'], group: 'fast' },
  // Added in v1.47.0. The offline half of the core-rewrite acceptance: the
  // decision table must stay total and consistent, and every golden scenario
  // must map to a row.
  { command: process.execPath, args: ['scripts/test-decision-table.js'], group: 'fast' },
  // Added in v1.79.1: the live stand's verdicts (scripts/host-question/checks.js) are
  // replayed offline on recorded answers, and only structure may give FAIL there
  // (docs/PROCESS.md section 7).
  { command: process.execPath, args: ['scripts/test-host-question-checks.js'], group: 'fast' },
  // Added in v1.43.0. The check has existed since v1.42.0 but was never wired
  // into a gate, so splitting the GLM routing row broke it silently — precisely
  // the kind of drift it exists to catch. The expected count is derived from
  // this list, not hardcoded, so adding an entry is enough.
  { command: process.execPath, args: ['scripts/w1-harness/v142-binding-audit.js', '--check'], group: 'fast' },
  // Added in v1.45.1. dist/ is gitignored, so four consecutive releases were
  // published without the artefact ever reaching the working copy and the gate
  // stayed green. This proves the delivery check speaks up when that recurs.
  { command: process.execPath, args: ['scripts/w1-harness/v145-prove-dist-delivery.js'], group: 'fast' },
  // Added in v1.52.0. Wave D's tests — decision owners, per-host context files,
  // the decision-table invariants, the near-copy guard — are the whole point of
  // the release, and this repo has already shipped a green gate over a live
  // defect four times. This harness mutates a temp copy of the tree and
  // requires each of those tests to fail with its own tag, so "the suite is
  // green" says something about them. An unmatched anchor fails; never skips.
  { command: process.execPath, args: ['scripts/w1-harness/v152-prove-decision-tests-bite.js'], group: 'fast' },
  // Added for K1 gamma-honesty (docs/specs/0002 AC-6, 0003 path CJ-02): the
  // "card count is a target, not a promise" contract and the deck-gamma golden
  // must each fail on a temp copy that puts the v1.55.0 exact-count promise back
  // or strips one ingredient of the honest rule. Adds a check; weakens none.
  { command: process.execPath, args: ['scripts/w1-harness/k1-prove-gamma-target-bites.js'], group: 'fast' },
  // Added in v1.58.0 (K3 presentations-ref). The harness copies the tree to a
  // temp directory, damages one presentations rule at a time (load condition,
  // manifest, sections, Layout defaults, tie-break, deck golden fixtures) and
  // requires the named check to fail. An unmatched anchor fails; never skips.
  // Budget (#88): 16.2s and 16.4s on windows-2025 (jobs 146903192874,
  // 146890016673); x3 = 49s, under the 120s default.
  { command: process.execPath, args: ['scripts/w1-harness/k3-prove-presentations-bite.js'], group: 'fast' },
  // Added for K6 template-o (spec 0003, row K6; 0002 AC-5, AC-8, AC-10): the
  // pinned Template O and PM-047 text (tests/contract/template-o.json) with its
  // value invariants, the regression route of scripts/live/routes.json and the
  // deck-sales-report-* golden (fails on the main-shaped base answer, every
  // requirement enforced, degenerate answers never pass). The harness copies the
  // tree, damages one requirement at a time and requires the named check to
  // fail; an unapplied mutation fails, never skips. Linux: ~0.3s and ~5s.
  { command: process.execPath, args: ['scripts/test-template-o.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/w1-harness/k6-prove-template-o-bites.js'], group: 'fast' },
  // Added for K8 charts (spec 0003, row K8; 0002 AC-5, AC-10, rubric B3, B4, B6, B9):
  // the pinned Charts section of presentations.md, the K8 lines of Template O
  // and docs/sources.md (tests/contract/charts.json) and the
  // deck-sales-report-sources golden (fails on the main-shaped base answer, every
  // requirement enforced, every corruption family caught, degenerate answers
  // never pass). The harness copies the tree, damages one thing at a time and
  // requires the named check to fail; an unapplied mutation fails, never skips.
  // Linux: ~0.3s and ~5s.
  { command: process.execPath, args: ['scripts/test-charts.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/w1-harness/k8-prove-charts-bites.js'], group: 'fast' },
  // Added for K10 adapters-a (spec 0003, row K10; 0002 AC-7, AC-10; #65): the
  // Adapters rows of Copilot in PowerPoint, Gemini in Slides and Gamma app, the
  // pinned no-adapter rule, the Gemini language record, the K10 live routes and
  // the K10 golden (tests/contract/adapters-a.json). The harness copies the tree,
  // builds a sample implementation from the contract, damages one requirement at
  // a time and requires the named check (or PRS-18/19, deck bite) to fail; an
  // unapplied mutation fails, never skips. Linux: ~0.3s and ~10s.
  { command: process.execPath, args: ['scripts/test-adapters-a.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/w1-harness/k10-prove-adapters-a-bites.js'], timeoutMs: 280000, group: 'fast' },
  // Added for K7 questions (spec 0003, row K7; 0002 AC-2, AC-4, AC-10; paths CJ-01, CJ-13):
  // the pinned Questions section of presentations.md (tests/contract/questions.json), the
  // Express rule against the gamma-app registry modes, the two-step mode threshold, the
  // gamma-assumed-settings request with `no questions`, and the deck-gamma-board-* /
  // deck-large-split golden. The harness copies the tree, damages one thing at a time and
  // requires the named check to fail; an unapplied mutation fails, never skips.
  // Linux: ~0.3s and ~17s.
  { command: process.execPath, args: ['scripts/test-questions.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/w1-harness/k7-prove-questions-bites.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/w1-harness/int49-prove-host-question-bites.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/w1-harness/int50-prove-ask-before-prompt-bites.js'], group: 'fast' },
  // Added for K11 visuals (spec 0003, row K11 — the Visuals slice, owner decision
  // 2026-12-09): the pinned «## Visuals» section, its statuses, the method rows
  // with the scenario layer S (<scenario>:<item>) of PRS-19, the K11 golden and the
  // gate piece (tests/contract/visuals.json). The harness copies the tree, builds
  // the implementation from the contract, damages one requirement at a time and
  // requires the named check (or PRS-19) to fail. Linux: ~0.2s and ~4s.
  { command: process.execPath, args: ['scripts/test-visuals.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/w1-harness/k11-prove-visuals-bites.js'], group: 'fast' },
  // Added for K11 adapters-b (spec 0003, row K11 adapters-b; 0002 AC-12, AC-10, A10–A13):
  // the ChatGPT, Claude and DeepSeek chat rows of Adapters, the pinned decision and
  // layout-block lines, the ChatGPT Slides registry record, the K11b routes, the
  // CJ-07/08/09 golden and the data pair (tests/contract/adapters-b.json). The harness
  // copies the tree, builds BEFORE (without K11b) and AFTER (the tree, or the contract
  // sample), damages one thing at a time and requires the named check to fail.
  { command: process.execPath, args: ['scripts/test-adapters-b.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/w1-harness/k11b-prove-adapters-b-bites.js'], group: 'fast' },
  // Added for K9 grounding (spec 0003, row K9; 0002 «Числа только из данных клиента»):
  // the pinned «## Data grounding» section, its statuses and the reference to
  // Grounding anchors, the method and decision rows of docs/sources.md, the golden
  // field checkNumbers, the CJ-04 scenarios on synthetic attachments, A15e and AC-14
  // of deck-sales-report-read, the offline A4 samples, the A4 wiring of the live
  // verdict and the gate piece (tests/contract/grounding.json). The harness copies
  // the tree, builds the implementation from the contract, damages one requirement
  // at a time and requires the named check to fail. Linux: ~0.4s and ~6s.
  { command: process.execPath, args: ['scripts/test-grounding.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/w1-harness/k9-prove-grounding-bites.js'], group: 'fast' },
  // Added for #139 (review of the shared remainder META): the library rejects a missing
  // trace, an unknown kind and a probe attributed to several checks, and every contract
  // tests/contract/*.json with a list check has a prover above that calls remainderMeta.
  // Static, under a second; each guard is put in front of its defect in the test itself.
  { command: process.execPath, args: ['scripts/test-remainder-meta.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/test-sandbox.js'], group: 'fast' },
  // Added for K4 live-harness (spec 0003): the offline half of scripts/live/ —
  // conditional references by route, attachments[], the second turn, the SET
  // prepared without the CLI, meta.json — and the refusal of the live mode
  // under NO_LIVE_MODEL_CALLS=1, with the claude deny guard. The harness copies
  // the tree, emulates one defect per contract case at the module boundary and
  // requires that case to fail. An unapplied mutation fails; never skips.
  // Budget (#88, PR 90 review): the largest of >= 15 windows-2025 runs x3 -> 185s.
  { command: process.execPath, args: ['scripts/test-live-harness.js'], timeoutMs: 185000, group: 'provers' },
  // Budget (#88, replacing the #68 estimate of ~70s, which was a calculation and
  // was off by 2.5-3.3x): the proof runs ~260 test processes; the largest of >= 15
  // windows-2025 runs x3 (PR 90 review; then 264.3s seen) -> 795s. ubuntu-24.04 took 24.1s.
  { command: process.execPath, args: ['scripts/w1-harness/k4-prove-live-harness-bites.js'], timeoutMs: 795000, group: 'provers', nightlyOn: 'win32' },
  // Added for K5 rubric-judge (spec 0003, 0002 «Слой B»): rubric B in the
  // existing review-rubric.json checked by validateEvals on every entry path of
  // the judge, the blind judge packet (no expected answers, form verdict,
  // commit, read-files), the fail-closed verdict format, the pass rule and the
  // majority of answers over repeats (0003, «Бюджет живых вызовов»), results.jsonl
  // next to the form; the texts the judge reads pinned whole
  // (tests/contract/rubric-b-text.json); the judge is the orchestrator's
  // subagent, the harness never calls a model.
  { command: process.execPath, args: ['scripts/test-live-judge.js'], group: 'provers' },
  // Added for S5 (issue #122): quote dates. The harness copies check-registry-
  // sources.js and its test, damages the date/window/--bump code one way at a
  // time (at most 3 per guard, docs/PROCESS.md section 3) and requires the named
  // case of test-registry-sources.js to fail. Each mutation runs only that case
  // (--only), ~4s on Linux; it stays with the provers.
  { command: process.execPath, args: ['scripts/w1-harness/s5-prove-quote-dates-bites.js'], group: 'provers' },
  // The proof copies the tree, runs one named mutation per contract case and
  // disables every fail('JUDGE_…') site in turn; on a red tree it proves the
  // tests on the sample (scripts/w1-harness/k5-sample). ~35s on ubuntu-24.04, 4 workers.
  // Budget (#88): one windows-2025 measurement, 148.1s (f3ceab5), x3 -> 445s.
  // On windows-2025 nightly only (owner decision 2026-12-10, like K4 and v151): it
  // set the provers job there (90-145s under the --jobs 2 pool, 4 workers of its own);
  // ubuntu-24.04 keeps it on every PR (~35s).
  { command: process.execPath, args: ['scripts/w1-harness/k5-prove-rubric-judge-bites.js'], timeoutMs: 445000, group: 'provers', nightlyOn: 'win32' },
  { command: process.execPath, args: ['scripts/test-patterns.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/test-pattern-routing.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/test-pattern-package.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/test-runtime-inventory.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/test-provenance.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/test-portable-verification.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/test-contracts.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/test-hook.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/test-codex-layout.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/test-codex-hook.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/test-codex-agents.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/validate-skill-evals.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/test-skill-evals.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/lint.js'], group: 'fast' },
  { command: process.execPath, args: ['--check', 'scripts/run-golden.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/test-golden-regex.js'], group: 'fast' },
  // Added for presentations piece K2 (spec 0002, A4 "no new numbers"): the
  // model-free number check. Only its self-test runs here, with bad inputs.
  { command: process.execPath, args: ['scripts/test-prompt-numbers.js'], group: 'fast' },
  // Added for K2b (issues #50, #57): A4 narrowed to decidable checks (allow:
  // table rows against the sources; forbid: distinctive attachment numbers;
  // the rest is unverified signal). This harness mutates a temp copy of the
  // library (first block only, no distinctiveness threshold, markdown-only
  // tables, unverified changes ok, no 'no-data-table') and requires the
  // self-test to fail.
  { command: process.execPath, args: ['scripts/w1-harness/k2b-prove-label-guard-bites.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/test-run-golden-safe.js'], group: 'fast' },
  // Added in v1.51.0 (25 -> 28), against the root causes of the 2026-09-06
  // review. RC-1: release state was read from files and from the working tree,
  // so a tag could name a commit that did not carry its version, a linked
  // worktree reported a released version as untagged, and an unreadable
  // repository reported every version as tagged. test-release-tooling builds a
  // real git repository per case (tens of seconds; hence its own budget) and
  // exercises the procedure end to end instead of the pieces. Budget (#88,
  // PR 90 review): windows-2025 ranged 34.7-79.4s over 16 runs; the largest of
  // >= 15 runs x3 -> 240s.
  { command: process.execPath, args: ['scripts/test-release-tooling.js'], timeoutMs: 240000, toolchain: true, group: 'release' },
  // RC-0: the matrix that says which test holds which finding down is only worth
  // something if the tests it names exist, print the tag they claim, and carry a
  // mutation. This is the cheap half of that proof.
  { command: process.execPath, args: ['scripts/test-traceability.js'], group: 'fast' },
  // RC-0, the expensive half: every new test is put back in front of the defect
  // it was written for, in a throwaway copy of the tree, and must fail there
  // with its own tag. F08 and F10 were both green gates over real defects; a
  // suite that has never been shown to bite says nothing when it is green.
  // Budget (#88, PR 90 review): the largest of >= 15 windows-2025 runs x3 (then 242.6s seen) -> 730s.
  { command: process.execPath, args: ['scripts/w1-harness/v151-prove-review-tests-bite.js'], timeoutMs: 730000, toolchain: true, group: 'release', nightlyOn: 'win32' },
  // Added for #88 (strict-safe cancelled at its job limit, no step named). The
  // contract: every check is in exactly one group, every group is one CI job with a
  // measured timeout-minutes and --deadline one minute short of it, the deadline
  // names the step it runs out on (sequential, --jobs, main()), each
  // job's own command line lists (--list) exactly its group, no group job can
  // swallow a red step, and release.yml loops over a parsed list of every group job
  // on both OSes. Each check prints TIME as a signal; there is no per-step ratio
  // rule (PR 90 review). The second line puts each "must fail" case of that
  // contract in front of the test as a mutation of a throwaway copy. Budgets: no
  // windows-2025 run of the --deadline version exists yet, so local time (Linux, 4
  // cores, node 22; 3 runs: 9.4-9.5s and 28.0-28.1s, dominated by sleeper stubs, the
  // deadline control cases and the 15s cap on the CLI case that the
  // main-ignores-deadline mutation runs into) x 9.5 (the largest windows-2025/local
  // ratio in #88) x 3: 271s -> 275s, 801s -> 805s. Conservative: sleeps do not scale
  // with the runner, and --deadline caps every step at what is left of the job.
  // Replace with the runner rule (>= 15 windows-2025 runs x3) once runs exist.
  { command: process.execPath, args: ['scripts/test-ci-groups.js'], timeoutMs: 275000, group: 'fast' },
  { command: process.execPath, args: ['scripts/w1-harness/ci-prove-time-budget-bites.js'], timeoutMs: 805000, group: 'provers' },
];

function createClaudeDenyGuard(options = {}) {
  const baseDir = path.resolve(options.baseDir || os.tmpdir());
  const dir = fs.mkdtempSync(path.join(baseDir, 'prompt-master-deny-claude-'));
  const markerFile = path.join(dir, 'claude-invoked.marker');
  const posixFile = path.join(dir, 'claude');
  const windowsFile = path.join(dir, 'claude.cmd');
  const record = '{"schema_version":"1.0.0","kind":"blocked-path-claude","executable":"claude"}';
  fs.writeFileSync(posixFile, [
    '#!/bin/sh',
    `printf '%s\\n' '${record}' >> "$PROMPT_MASTER_CLAUDE_DENY_MARKER"`,
    'exit 97',
    '',
  ].join('\n'));
  fs.chmodSync(posixFile, 0o700);
  fs.writeFileSync(windowsFile, [
    '@echo off',
    `>> "%PROMPT_MASTER_CLAUDE_DENY_MARKER%" echo ${record}`,
    'exit /b 97',
    '',
  ].join('\r\n'));
  return { dir, markerFile, posixFile, windowsFile };
}

function removeClaudeDenyGuard(guard) {
  if (guard?.dir && fs.existsSync(guard.dir)) fs.rmSync(guard.dir, { recursive: true, force: true });
}

function claudeMarkerExists(guard) {
  return Boolean(guard?.markerFile && fs.existsSync(guard.markerFile));
}

function nodeRequireOption(file) {
  const normalized = file.replace(/\\/g, '/');
  return `--require=${/\s/.test(normalized) ? `"${normalized.replace(/"/g, '\\"')}"` : normalized}`;
}

function envValueCaseInsensitive(source, name) {
  if (Object.hasOwn(source, name)) return source[name];
  const key = Object.keys(source).find((candidate) => candidate.toLowerCase() === name.toLowerCase());
  return key === undefined ? undefined : source[key];
}

function deleteEnvCaseInsensitive(env, names) {
  const denied = new Set(names.map((name) => name.toLowerCase()));
  for (const key of Object.keys(env)) {
    if (denied.has(key.toLowerCase())) delete env[key];
  }
}

function pathEnvironmentKey(source = process.env) {
  return Object.keys(source).find((key) => key.toLowerCase() === 'path') || 'PATH';
}

function resolveExecutableFromPath(name, source = process.env) {
  const pathValue = source[pathEnvironmentKey(source)] || '';
  const suffixes = process.platform === 'win32' ? ['.exe', ''] : [''];
  for (const rawEntry of pathValue.split(path.delimiter)) {
    const entry = rawEntry.trim().replace(/^"|"$/g, '');
    if (!entry || !path.isAbsolute(entry)) continue;
    for (const suffix of suffixes) {
      const candidate = path.join(entry, `${name}${suffix}`);
      try {
        const stat = fs.statSync(candidate);
        if (!stat.isFile()) continue;
        if (process.platform !== 'win32') fs.accessSync(candidate, fs.constants.X_OK);
        return path.resolve(candidate);
      } catch {
        // Continue searching PATH without invoking a shell or another executable.
      }
    }
  }
  return null;
}

function resolveSafeGit(source = process.env) {
  const configured = envValueCaseInsensitive(source, 'PROMPT_MASTER_SAFE_GIT');
  if (typeof configured === 'string' && configured.length > 0 && path.isAbsolute(configured)) {
    try {
      if (fs.statSync(configured).isFile()) return path.resolve(configured);
    } catch {
      // Fall through to a fresh PATH scan if inherited evidence is stale.
    }
  }
  return resolveExecutableFromPath('git', source);
}

function withClaudeDenyGuard(source = process.env, claudeDenyGuard = null) {
  const env = { ...source };
  deleteEnvCaseInsensitive(env, ['PROMPT_MASTER_DENY_REAL_CLAUDE', 'PROMPT_MASTER_CLAUDE_DENY_MARKER']);
  if (!claudeDenyGuard) return env;
  const requireOption = nodeRequireOption(FAKE_CLAUDE_SCRIPT);
  const existingNodeOptions = envValueCaseInsensitive(env, 'NODE_OPTIONS') || '';
  deleteEnvCaseInsensitive(env, ['NODE_OPTIONS']);
  env.NODE_OPTIONS = existingNodeOptions.includes(FAKE_CLAUDE_SCRIPT.replace(/\\/g, '/'))
    ? existingNodeOptions
    : `${requireOption} ${existingNodeOptions}`.trim();
  env.PROMPT_MASTER_DENY_REAL_CLAUDE = '1';
  env.PROMPT_MASTER_CLAUDE_DENY_MARKER = claudeDenyGuard.markerFile;
  deleteEnvCaseInsensitive(env, ['PATH']);
  // The guard directory is the entire PATH, not merely its first entry. Thus a
  // child remains unable to resolve a real Claude executable even if the Node
  // preload is accidentally absent. Every safe Node child uses process.execPath.
  env.PATH = claudeDenyGuard.dir;
  if (process.platform === 'win32') {
    deleteEnvCaseInsensitive(env, ['PATHEXT', 'NoDefaultCurrentDirectoryInExePath']);
    env.PATHEXT = '.CMD';
    env.NoDefaultCurrentDirectoryInExePath = '1';
  }
  return env;
}

function safeEnv(source = process.env, claudeDenyGuard = null) {
  const safeGit = claudeDenyGuard ? resolveSafeGit(source) : null;
  const env = withClaudeDenyGuard(source, claudeDenyGuard);
  deleteEnvCaseInsensitive(env, [...LIVE_ENV_KEYS, 'NO_LIVE_MODEL_CALLS', 'PROMPT_MASTER_SAFE_GIT']);
  if (safeGit) env.PROMPT_MASTER_SAFE_GIT = safeGit;
  env.NO_LIVE_MODEL_CALLS = '1';
  return env;
}

// Two checks added in v1.51.0 drive a real toolchain — git, pwsh and node — inside
// throwaway repositories under os.tmpdir(): scripts/test-release-tooling.js and the
// v151 mutation harness that runs it. The default guard replaces PATH with the guard
// directory alone, which leaves them unable to run at all, and a check that cannot run
// proves nothing (the v1.42 lesson about skips). For a check marked `toolchain: true`
// the guard directory is PREPENDED to the inherited PATH instead of replacing it:
// `claude` still resolves to the shim first, PROMPT_MASTER_DENY_REAL_CLAUDE and the
// marker file are still set, and the fake-claude NODE_OPTIONS preload is untouched, so
// an attempted real invocation still stops the whole gate through claudeMarkerExists.
function toolchainEnv(env, claudeDenyGuard, source = process.env) {
  if (!claudeDenyGuard) return env;
  const next = { ...env };
  const inheritedPath = envValueCaseInsensitive(source, 'PATH') || '';
  const inheritedPathExt = envValueCaseInsensitive(source, 'PATHEXT');
  deleteEnvCaseInsensitive(next, ['PATH', 'PATHEXT', 'NoDefaultCurrentDirectoryInExePath']);
  next[pathEnvironmentKey(source)] = [claudeDenyGuard.dir, inheritedPath]
    .filter(Boolean)
    .join(path.delimiter);
  if (inheritedPathExt) next.PATHEXT = inheritedPathExt;
  return next;
}

function envForCheck(check, env, claudeDenyGuard) {
  return check.toolchain ? toolchainEnv(env, claudeDenyGuard) : env;
}

function checkLabel(check) {
  const command = check.command === process.execPath ? 'node' : check.command;
  return [command, ...(check.args || [])].join(' ');
}

function hasSkipMarker(stdout, stderr) {
  return /^\s*SKIP(?:PED)?(?:\b|[\s:(])/im.test(`${stdout || ''}\n${stderr || ''}`);
}

function writeOutput(stream, value) {
  if (value && stream && typeof stream.write === 'function') stream.write(value);
}

function emptySummary(checks) {
  return {
    expected: checks.length,
    executed: 0,
    passed: 0,
    failed: 0,
    skipped: 0,
  };
}

// The single judge of a finished check: it maps one child outcome onto counter deltas,
// the failure line, and whether the gate must stop scheduling. Both the sequential loop
// and the --jobs pool call it, so the two modes cannot drift in semantics or wording.
// `byDeadline` says the budget was what was left of --deadline, not the check's own:
// a timeout then means the deadline ran out on this step, which is named, and the
// gate stops scheduling.
function classifyCheckOutcome({ label, result, thrownError = null, timeoutMs, claudeBlocked = false, byDeadline = false }) {
  if (claudeBlocked) {
    return { executed: 1, passed: 0, failed: 1, skipped: 0, message: `FAIL (Claude CLI invocation blocked): ${label}\n`, stop: true };
  }

  if (byDeadline && result?.error?.code === 'ETIMEDOUT') {
    return { executed: 1, passed: 0, failed: 1, skipped: 0, message: `FAIL (deadline ran out: step killed after ${timeoutMs}ms, the rest of --deadline): ${label}\n`, stop: true };
  }

  if (thrownError) {
    return { executed: 0, passed: 0, failed: 1, skipped: 0, message: `FAIL (spawn error): ${label}\n${thrownError.message}\n`, stop: false };
  }

  if (result?.error?.code === 'ETIMEDOUT') {
    return { executed: 1, passed: 0, failed: 1, skipped: 0, message: `FAIL (timeout after ${timeoutMs}ms): ${label}\n`, stop: false };
  }

  const sandboxSkip = result?.error?.code === 'EPERM';
  const reportedSkip = hasSkipMarker(result?.stdout, result?.stderr);
  if (sandboxSkip || reportedSkip) {
    const reason = sandboxSkip ? 'EPERM' : 'reported by check';
    return { executed: 0, passed: 0, failed: 1, skipped: 1, message: `FAIL (skipped: ${reason}): ${label}\n`, stop: false };
  }

  if (result?.error) {
    const code = result.error.code ? ` ${result.error.code}` : '';
    return { executed: 0, passed: 0, failed: 1, skipped: 0, message: `FAIL (spawn error${code}): ${label}\n${result.error.message}\n`, stop: false };
  }

  if (result?.status === 0) {
    return { executed: 1, passed: 1, failed: 0, skipped: 0, message: '', stop: false };
  }

  const outcome = result?.signal ? `signal ${result.signal}` : `exit ${result?.status}`;
  return { executed: 1, passed: 0, failed: 1, skipped: 0, message: `FAIL (${outcome}): ${label}\n`, stop: false };
}

// The one budget a check runs under, in a run and in --list alike: its own timeoutMs,
// else the caller's default (runChecks options.timeoutMs), else
// DEFAULT_CHECK_TIMEOUT_MS. --group never changes it (#88, PR 90 review).
function checkTimeoutMs(check, defaultTimeoutMs = DEFAULT_CHECK_TIMEOUT_MS) {
  return check.timeoutMs || defaultTimeoutMs || DEFAULT_CHECK_TIMEOUT_MS;
}

function checksForGroup(name) {
  if (name === undefined || name === null) return DEFAULT_CHECKS;
  if (!CHECK_GROUPS.includes(name)) throw new Error(`Unknown --group: ${name} (known: ${CHECK_GROUPS.join(', ')})`);
  return DEFAULT_CHECKS.filter((check) => check.group === name);
}

// Nightly-only on one platform (owner decision 2026-12-08, dev-process plan step 2):
// a check marked `nightlyOn: '<process.platform>'` keeps its group, but on that
// platform it leaves the per-PR run and runs only under --nightly (the scheduled
// nightly-windows-provers job in ci.yml). K4 and v151 took 77% of the Windows step
// time; K5 joined them on 2026-12-10 (owner decision). On every other platform they
// still run on every PR. Only in CI
// (GITHUB_ACTIONS=true): a local run on Windows keeps every check.
// What a command line runs: checksForGroup(group) minus that platform's nightly
// checks in CI, or with --nightly exactly that platform's nightly checks.
function checksToRun({ group, nightly = false, platform = process.platform, ci = process.env.GITHUB_ACTIONS === 'true' } = {}) {
  if (nightly) return DEFAULT_CHECKS.filter((check) => check.nightlyOn === platform);
  const base = checksForGroup(group);
  return ci ? base.filter((check) => check.nightlyOn !== platform) : base;
}

// The budget a step starts under: min(its own budget, what is left of the deadline).
// left <= 0 means the deadline ran out before the step could start.
function stepBudget(ownMs, deadlineAt, now = Date.now()) {
  if (deadlineAt === undefined || deadlineAt === null) return { timeoutMs: ownMs, byDeadline: false, left: Infinity };
  const left = deadlineAt - now;
  if (left < ownMs) return { timeoutMs: Math.max(1, Math.ceil(left)), byDeadline: true, left };
  return { timeoutMs: ownMs, byDeadline: false, left };
}

function notStartedOutcome(label) {
  return { executed: 0, passed: 0, failed: 1, skipped: 0, message: `FAIL (deadline ran out before the step started): ${label}\n`, stop: true };
}

function timeLine(label, elapsedMs, timeoutMs) {
  return `TIME ${label} ${elapsedMs}/${timeoutMs}\n`;
}

function applyOutcome(summary, outcome) {
  summary.executed += outcome.executed;
  summary.passed += outcome.passed;
  summary.failed += outcome.failed;
  summary.skipped += outcome.skipped;
}

// Sequential gate. This is the default (--jobs 1) path: one blocking spawnSync at a
// time, output streamed in check order, each check followed by its TIME line (#88).
function runChecks(checks = DEFAULT_CHECKS, options = {}) {
  const spawnCheck = options.spawnSync || spawnSync;
  const stdout = options.stdout || process.stdout;
  const stderr = options.stderr || process.stderr;
  const env = options.env || safeEnv();
  const claudeDenyGuard = options.claudeDenyGuard || null;
  const defaultTimeoutMs = options.timeoutMs || DEFAULT_CHECK_TIMEOUT_MS;
  const deadlineAt = options.deadlineAt;
  const summary = emptySummary(checks);

  for (const check of checks) {
    const label = checkLabel(check);
    // A check may declare its own budget. The default stays 120s; the two checks
    // that build a git repository per case — test-release-tooling and the v151
    // mutation harness — legitimately need minutes, and making them borrow the
    // default would turn an honestly slow check into a spurious gate failure.
    // Under --deadline the budget is capped by what is left of it (#88).
    const { timeoutMs, byDeadline, left } = stepBudget(checkTimeoutMs(check, defaultTimeoutMs), deadlineAt);
    if (left <= 0) {
      const outcome = notStartedOutcome(label);
      applyOutcome(summary, outcome);
      writeOutput(stderr, outcome.message);
      break;
    }
    let result;
    let thrownError = null;
    const startedAt = Date.now();
    try {
      result = spawnCheck(check.command, check.args || [], {
        cwd: REPO_ROOT,
        encoding: 'utf8',
        stdio: 'pipe',
        env: envForCheck(check, env, claudeDenyGuard),
        timeout: timeoutMs,
      });
    } catch (error) {
      thrownError = error;
    }
    const elapsedMs = Date.now() - startedAt;

    if (!thrownError) {
      writeOutput(stdout, result?.stdout || '');
      writeOutput(stderr, result?.stderr || '');
    }
    writeOutput(stdout, timeLine(label, elapsedMs, timeoutMs));

    const outcome = classifyCheckOutcome({
      label,
      result,
      thrownError,
      timeoutMs,
      claudeBlocked: claudeMarkerExists(claudeDenyGuard),
      byDeadline,
    });
    applyOutcome(summary, outcome);
    writeOutput(stderr, outcome.message);
    if (outcome.stop) break;
  }

  return summary;
}

// One check as a promise, normalised into the exact result shape spawnSync produces so
// classifyCheckOutcome remains the only judge. The timeout budget is per check and is
// armed independently for every job, so a hung check never borrows another's budget.
function spawnCheckAsync(spawnCheck, check, options = {}) {
  const timeoutMs = options.timeoutMs || DEFAULT_CHECK_TIMEOUT_MS;
  const killGraceMs = options.killGraceMs || TIMEOUT_KILL_GRACE_MS;
  return new Promise((resolve) => {
    let child;
    try {
      child = spawnCheck(check.command, check.args || [], {
        cwd: REPO_ROOT,
        stdio: 'pipe',
        env: options.env,
      });
    } catch (error) {
      resolve({ result: undefined, thrownError: error });
      return;
    }

    let stdout = '';
    let stderr = '';
    let settled = false;
    let timedOut = false;
    let checkTimer = null;
    let graceTimer = null;

    const settle = (result) => {
      if (settled) return;
      settled = true;
      if (checkTimer) clearTimeout(checkTimer);
      if (graceTimer) clearTimeout(graceTimer);
      resolve({ result, thrownError: null });
    };

    const timedOutResult = () => ({
      status: null,
      signal: 'SIGKILL',
      stdout,
      stderr,
      error: Object.assign(new Error(`check timed out after ${timeoutMs}ms`), { code: 'ETIMEDOUT' }),
    });

    if (child.stdout) {
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk) => { stdout += chunk; });
    }
    if (child.stderr) {
      child.stderr.setEncoding('utf8');
      child.stderr.on('data', (chunk) => { stderr += chunk; });
    }

    child.on('error', (error) => {
      settle(timedOut ? timedOutResult() : { status: null, signal: null, stdout, stderr, error });
    });
    child.on('close', (status, signal) => {
      settle(timedOut ? timedOutResult() : { status, signal, stdout, stderr });
    });

    checkTimer = setTimeout(() => {
      timedOut = true;
      try { child.kill('SIGKILL'); } catch { /* the child already exited on its own */ }
      graceTimer = setTimeout(() => settle(timedOutResult()), killGraceMs);
    }, timeoutMs);
  });
}

// Bounded worker pool for --jobs N (N > 1). Counters are additive so pool order cannot
// change them, and buffered output is flushed strictly in check order, which keeps the
// transcript deterministic. Fail-closed is preserved: any failure still lands in
// summary.failed, and a check that never starts leaves expected > executed.
async function runChecksParallel(checks = DEFAULT_CHECKS, options = {}) {
  const spawnCheck = options.spawn || spawn;
  const stdout = options.stdout || process.stdout;
  const stderr = options.stderr || process.stderr;
  const env = options.env || safeEnv();
  const claudeDenyGuard = options.claudeDenyGuard || null;
  const defaultTimeoutMs = options.timeoutMs || DEFAULT_CHECK_TIMEOUT_MS;
  const killGraceMs = options.killGraceMs || TIMEOUT_KILL_GRACE_MS;
  const deadlineAt = options.deadlineAt;
  const jobs = Math.max(1, Math.min(Math.trunc(options.jobs || 1), checks.length || 1));
  const summary = emptySummary(checks);
  const finished = new Array(checks.length).fill(null);
  let nextIndex = 0;
  let flushIndex = 0;
  let stopped = false;

  const emit = (entry) => {
    writeOutput(stdout, entry.stdout);
    writeOutput(stderr, entry.stderr);
    writeOutput(stdout, entry.time);
    writeOutput(stderr, entry.outcome.message);
  };

  const flushInOrder = () => {
    while (flushIndex < finished.length && finished[flushIndex]) emit(finished[flushIndex++]);
  };

  const worker = async () => {
    while (!stopped) {
      const index = nextIndex++;
      if (index >= checks.length) return;
      const check = checks[index];
      const label = checkLabel(check);
      // Same per-check budget rule as the sequential path (see runChecks), capped by
      // what is left of --deadline when this check starts.
      const { timeoutMs, byDeadline, left } = stepBudget(checkTimeoutMs(check, defaultTimeoutMs), deadlineAt);
      if (left <= 0) {
        const outcome = notStartedOutcome(label);
        applyOutcome(summary, outcome);
        finished[index] = { stdout: '', stderr: '', time: '', outcome };
        stopped = true;
        flushInOrder();
        return;
      }
      const startedAt = Date.now();
      const { result, thrownError } = await spawnCheckAsync(spawnCheck, check, {
        env: envForCheck(check, env, claudeDenyGuard), timeoutMs, killGraceMs,
      });
      const elapsedMs = Date.now() - startedAt;
      const outcome = classifyCheckOutcome({
        label,
        result,
        thrownError,
        timeoutMs,
        claudeBlocked: claudeMarkerExists(claudeDenyGuard),
        byDeadline,
      });
      applyOutcome(summary, outcome);
      finished[index] = {
        stdout: thrownError ? '' : (result?.stdout || ''),
        stderr: thrownError ? '' : (result?.stderr || ''),
        time: timeLine(label, elapsedMs, timeoutMs),
        outcome,
      };
      // A blocked Claude invocation or an exhausted --deadline stops the gate exactly as
      // the sequential break does: nothing further is scheduled and the unstarted checks
      // keep the run fail-closed.
      if (outcome.stop) stopped = true;
      flushInOrder();
    }
  };

  await Promise.all(Array.from({ length: jobs }, () => worker()));

  // Checks that never started leave holes, so the ordered flush above may have stalled.
  // Emit whatever did finish, still in check order.
  for (let index = flushIndex; index < finished.length; index++) {
    if (finished[index]) emit(finished[index]);
  }

  return summary;
}

function isPassingSummary(summary) {
  return (
    summary.expected > 0 &&
    summary.expected === summary.executed &&
    summary.expected === summary.passed &&
    summary.failed === 0 &&
    summary.skipped === 0
  );
}

function exitCodeFor(summary) {
  return isPassingSummary(summary) ? 0 : 1;
}

function formatSummary(summary) {
  return [
    `expected=${summary.expected}`,
    `executed=${summary.executed}`,
    `passed=${summary.passed}`,
    `failed=${summary.failed}`,
    `skipped=${summary.skipped}`,
  ].join(' ');
}

function parseJobs(value) {
  if (typeof value !== 'string' || !/^[0-9]+$/.test(value) || Number(value) < 1) {
    throw new Error(`Invalid --jobs value: ${value === undefined ? '(missing)' : value}`);
  }
  return Number(value);
}

function parseGroup(value) {
  if (typeof value !== 'string' || !CHECK_GROUPS.includes(value)) {
    throw new Error(`Invalid --group value: ${value ? value : '(missing)'} (known: ${CHECK_GROUPS.join(', ')})`);
  }
  return value;
}

// Minutes, a positive decimal number; fractions allowed (0.5 = 30s). No exponent,
// sign or Infinity: ci.yml passes an integer, and anything else is a typo.
function parseDeadline(value) {
  if (typeof value !== 'string' || !/^[0-9]+(\.[0-9]+)?$/.test(value) || !(Number(value) > 0)) {
    throw new Error(`Invalid --deadline value: ${value === undefined || value === '' ? '(missing)' : value} (minutes, a positive number)`);
  }
  return Number(value);
}

function parseArgs(argv) {
  const unknown = [];
  let jobs = 1;
  let group;
  let deadlineMinutes;
  let list = false;
  let nightly = false;
  const setGroup = (value) => {
    if (group !== undefined) throw new Error('--group given twice; a run is one group or all of them');
    group = parseGroup(value);
  };
  const setDeadline = (value) => {
    if (deadlineMinutes !== undefined) throw new Error('--deadline given twice; a run has one deadline');
    deadlineMinutes = parseDeadline(value);
  };
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === '--strict') continue;
    if (arg === '--jobs') { jobs = parseJobs(argv[++index]); continue; }
    if (arg.startsWith('--jobs=')) { jobs = parseJobs(arg.slice('--jobs='.length)); continue; }
    if (arg === '--group') { setGroup(argv[++index]); continue; }
    if (arg.startsWith('--group=')) { setGroup(arg.slice('--group='.length)); continue; }
    if (arg === '--deadline') { setDeadline(argv[++index]); continue; }
    if (arg.startsWith('--deadline=')) { setDeadline(arg.slice('--deadline='.length)); continue; }
    if (arg === '--list') { list = true; continue; }
    if (arg === '--nightly') { nightly = true; continue; }
    unknown.push(arg);
  }
  if (unknown.length) throw new Error(`Unknown argument: ${unknown[0]}`);
  if (nightly && group !== undefined) throw new Error('--nightly runs the nightly checks of this platform; it takes no --group');
  // The gate is always fail-closed; --strict makes that invariant explicit in CI.
  // jobs === 1 is the default and keeps the historical sequential path unchanged.
  // group undefined runs every check (a local run); CI runs one group per job.
  // --list prints what these arguments would run and runs nothing.
  // deadlineMinutes undefined: no deadline, every step under its own budget only.
  // --nightly: only this platform's nightly-only checks (checksToRun).
  return { strict: true, jobs, group, deadlineMinutes, list, nightly };
}

function finishRun(summary, claudeDenyGuard) {
  const markerCreated = claudeMarkerExists(claudeDenyGuard);
  removeClaudeDenyGuard(claudeDenyGuard);
  if (markerCreated && summary.failed === 0) {
    summary.failed++;
    summary.passed = Math.max(0, summary.passed - 1);
  }
  const line = `SUMMARY ${formatSummary(summary)}`;
  const exitCode = exitCodeFor(summary);
  if (exitCode !== 0) {
    console.error(line);
    return exitCode;
  }
  console.log(line);
  return 0;
}

// Returns a number for the sequential default and a promise for --jobs N > 1, so the
// default gate keeps its exact synchronous control flow.
function main(argv = process.argv.slice(2)) {
  // --deadline is counted from here: the start of test-safe (#88).
  const startedAt = Date.now();
  let options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    console.error(error.message);
    return 2;
  }

  const checks = checksToRun({ group: options.group, nightly: options.nightly });
  // `CHECK <budgetMs> <label>` per check, in run order: what this exact command line
  // runs (scripts/test-ci-groups.js holds every ci.yml job to its group with it).
  if (options.list) {
    for (const check of checks) console.log(`CHECK ${checkTimeoutMs(check)} ${checkLabel(check)}`);
    return 0;
  }

  let claudeDenyGuard;
  try { claudeDenyGuard = createClaudeDenyGuard(); }
  catch (error) {
    console.error(`Cannot create Claude deny guard: ${error.message}`);
    return 1;
  }
  const env = safeEnv(process.env, claudeDenyGuard);
  if (!env.PROMPT_MASTER_SAFE_GIT) {
    removeClaudeDenyGuard(claudeDenyGuard);
    console.error('Cannot resolve an absolute Git executable before PATH isolation');
    return 1;
  }

  if (options.group) console.log(`GROUP ${options.group}: ${checks.length} of ${DEFAULT_CHECKS.length} checks`);
  if (options.nightly) console.log(`NIGHTLY ${process.platform}: ${checks.length} of ${DEFAULT_CHECKS.length} checks`);
  const deadlineAt = options.deadlineMinutes === undefined
    ? undefined
    : startedAt + Math.round(options.deadlineMinutes * 60000);
  if (deadlineAt !== undefined) {
    console.log(`DEADLINE ${options.deadlineMinutes} min: each step runs under min(its budget, what is left)`);
  }

  if (options.jobs > 1) {
    return runChecksParallel(checks, { claudeDenyGuard, env, jobs: options.jobs, deadlineAt })
      .then((summary) => finishRun(summary, claudeDenyGuard))
      .catch((error) => {
        removeClaudeDenyGuard(claudeDenyGuard);
        console.error(`Parallel gate aborted: ${error.message}`);
        return 1;
      });
  }

  const summary = runChecks(checks, {
    claudeDenyGuard,
    env,
    deadlineAt,
  });
  return finishRun(summary, claudeDenyGuard);
}

if (require.main === module) {
  const outcome = main();
  if (outcome && typeof outcome.then === 'function') outcome.then((code) => { process.exitCode = code; });
  else process.exitCode = outcome;
}

module.exports = {
  CHECK_GROUPS,
  DEFAULT_CHECKS,
  DEFAULT_CHECK_TIMEOUT_MS,
  FAKE_CLAUDE_SCRIPT,
  LIVE_ENV_KEYS,
  REPO_ROOT,
  TIMEOUT_KILL_GRACE_MS,
  applyOutcome,
  checkTimeoutMs,
  checksForGroup,
  checksToRun,
  classifyCheckOutcome,
  claudeMarkerExists,
  createClaudeDenyGuard,
  deleteEnvCaseInsensitive,
  envValueCaseInsensitive,
  exitCodeFor,
  formatSummary,
  hasSkipMarker,
  isPassingSummary,
  main,
  parseArgs,
  parseDeadline,
  parseJobs,
  nodeRequireOption,
  pathEnvironmentKey,
  removeClaudeDenyGuard,
  resolveExecutableFromPath,
  resolveSafeGit,
  runChecks,
  runChecksParallel,
  safeEnv,
  spawnCheckAsync,
  stepBudget,
  withClaudeDenyGuard,
};
