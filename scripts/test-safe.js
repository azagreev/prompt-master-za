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
// fs.mkdtempSync directory inside os.tmpdir() and only reads from the repository tree.
// That is the precondition for the --jobs pool; no check is exempted from it, so none
// needs a post-pool sequential slot.
//
// Groups (#88). strict-safe used to be one CI job with one timeout-minutes while the
// budgets of its checks added up to twice that limit, so a step budget could never fire
// before the job was cancelled and the cancellation named no step. Every check now
// carries `group`, and each group is its own CI job (.github/workflows/ci.yml runs
// `node scripts/test-safe.js --strict --group <name>`) whose timeout-minutes covers the
// sum of its checks' budgets. scripts/test-ci-groups.js holds that contract.
//   fast     every check that takes seconds on windows-2025
//   provers  the K4 live-harness test and its mutation prover (and the #88 prover)
//   release  the two checks that drive a real git/pwsh toolchain
// A run without --group runs every check, as before.
//
// Budgets are windows-2025 measurements (the slow OS), doubled: a check that uses more
// than BUDGET_FAIL_RATIO of its budget fails, so a doubled measurement leaves the 60%
// line ~20% above the slowest run seen. Sources: the job logs quoted in #88 and the
// per-step gaps of strict-safe (windows-2025) jobs 146890016673 (a136802) and
// 146903192874 (39a2bc6), read with GET actions/jobs/<id>/logs.
const CHECK_GROUPS = ['fast', 'provers', 'release'];
// A fast check without its own timeoutMs gets this budget instead of the 120s default
// (34 x 120s would force a 68-minute job limit). Slowest fast steps on windows-2025 in
// jobs 146890016673 / 146903192874, k3 excluded (it has its own budget): v152 prover
// 3.9s, k2b prover 2.7s, test-registry-attention 2.6s, test-registry 2.3s, the rest
// under 2.1s. 3.9s x 2 = 7.8s, rounded up to 10s (39% of it on the slowest run).
const GROUP_CHECK_TIMEOUT_MS = { fast: 10000 };
const BUDGET_FAIL_RATIO = 0.6;
const DEFAULT_CHECKS = [
  { command: process.execPath, args: ['scripts/test-safe-self.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/test-registry.js'], group: 'fast' },
  // Added in v1.54.0. Quote-anchored re-verification: the offline half checks
  // that every stored quote points at a real record and a URL it cites; the
  // unit suite proves --fetch --bump only moves dates when every quote is found.
  { command: process.execPath, args: ['scripts/check-registry-sources.js', '--offline'], group: 'fast' },
  { command: process.execPath, args: ['scripts/test-registry-sources.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/test-registry-attention.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/test-release-workflow.js'], group: 'fast' },
  { command: process.execPath, args: ['scripts/test-loader.js'], group: 'fast' },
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
  // 146890016673), 10.4s locally; 16.4s x 2 = 32.8s, rounded up to 35s.
  { command: process.execPath, args: ['scripts/w1-harness/k3-prove-presentations-bite.js'], timeoutMs: 35000, group: 'fast' },
  // Added for K4 live-harness (spec 0003): the offline half of scripts/live/ —
  // conditional references by route, attachments[], the second turn, the SET
  // prepared without the CLI, meta.json — and the refusal of the live mode
  // under NO_LIVE_MODEL_CALLS=1, with the claude deny guard. The harness copies
  // the tree, emulates one defect per contract case at the module boundary and
  // requires that case to fail. An unapplied mutation fails; never skips.
  // Budget (#88): windows-2025 61.6s (a136802), 33.9s (39a2bc6), 40.4s (f3ceab5);
  // 61.6s x 2 = 123.2s, rounded up to 125s. Over the 120s default, hence its own.
  { command: process.execPath, args: ['scripts/test-live-harness.js'], timeoutMs: 125000, group: 'provers' },
  // Budget (#88, replacing the #68 estimate of ~70s, which was a calculation and
  // was off by 2.5-3.3x): the proof runs ~260 test processes; windows-2025 took
  // 182.9s (a136802), 178.4s (39a2bc6) and 231.0s (f3ceab5); ubuntu-24.04 24.1s.
  // 231s x 2 = 462s, rounded up to 480s (48% of it on the slowest run).
  { command: process.execPath, args: ['scripts/w1-harness/k4-prove-live-harness-bites.js'], timeoutMs: 480000, group: 'provers' },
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
  // exercises the procedure end to end instead of the pieces. Budget (#88):
  // windows-2025 41.2s (a48e2d5), 41.8s (a136802), 38.4s (39a2bc6), 52.4s
  // (f3ceab5); 52.4s x 2 = 104.8s, rounded up to 105s (50% on the slowest run).
  { command: process.execPath, args: ['scripts/test-release-tooling.js'], timeoutMs: 105000, toolchain: true, group: 'release' },
  // RC-0: the matrix that says which test holds which finding down is only worth
  // something if the tests it names exist, print the tag they claim, and carry a
  // mutation. This is the cheap half of that proof.
  { command: process.execPath, args: ['scripts/test-traceability.js'], group: 'fast' },
  // RC-0, the expensive half: every new test is put back in front of the defect
  // it was written for, in a throwaway copy of the tree, and must fail there
  // with its own tag. F08 and F10 were both green gates over real defects; a
  // suite that has never been shown to bite says nothing when it is green.
  // Budget (#88): windows-2025 166.1s (a48e2d5), 145.2s (a136802), 178.6s
  // (39a2bc6); 178.6s x 2 = 357.2s, rounded up to 360s (50% on the slowest run).
  { command: process.execPath, args: ['scripts/w1-harness/v151-prove-review-tests-bite.js'], timeoutMs: 360000, toolchain: true, group: 'release' },
  // Added for #88 (strict-safe cancelled at its job limit, no step named). The
  // contract: every check is in exactly one group, every group is one CI job whose
  // timeout-minutes covers its budgets, release.yml requires every such job on both
  // OSes, and each check prints TIME and fails past 60% of its budget. The second
  // line puts each "must fail" case of that contract in front of the test as a
  // mutation of a throwaway copy. Budgets: no windows-2025 run exists yet, so the
  // local time (Linux, 4 cores, node 22; 3 runs each: 4.15s and 7.3s, dominated by
  // 2s sleeper stubs) times the largest windows-2025/local ratio in #88
  // (test-live-harness 61.6s / 6.5s = 9.5x), doubled: 4.15 x 9.5 x 2 = 78.9s -> 80s;
  // 7.3 x 9.5 x 2 = 138.7s -> 140s. Replace with a runner measurement once one exists.
  { command: process.execPath, args: ['scripts/test-ci-groups.js'], timeoutMs: 80000, group: 'fast' },
  { command: process.execPath, args: ['scripts/w1-harness/ci-prove-time-budget-bites.js'], timeoutMs: 140000, group: 'provers' },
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
function classifyCheckOutcome({ label, result, thrownError = null, timeoutMs, claudeBlocked = false }) {
  if (claudeBlocked) {
    return { executed: 1, passed: 0, failed: 1, skipped: 0, message: `FAIL (Claude CLI invocation blocked): ${label}\n`, stop: true };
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

// The budget a check runs under: its own timeoutMs, else its group's, else the
// caller's default (runChecks options.timeoutMs), else DEFAULT_CHECK_TIMEOUT_MS.
function checkTimeoutMs(check, defaultTimeoutMs = DEFAULT_CHECK_TIMEOUT_MS) {
  return check.timeoutMs || GROUP_CHECK_TIMEOUT_MS[check.group] || defaultTimeoutMs || DEFAULT_CHECK_TIMEOUT_MS;
}

function checksForGroup(name) {
  if (name === undefined || name === null) return DEFAULT_CHECKS;
  if (!CHECK_GROUPS.includes(name)) throw new Error(`Unknown --group: ${name} (known: ${CHECK_GROUPS.join(', ')})`);
  return DEFAULT_CHECKS.filter((check) => check.group === name);
}

function timeLine(label, elapsedMs, timeoutMs) {
  return `TIME ${label} ${elapsedMs}/${timeoutMs}\n`;
}

// #88: a check that passed but used more than BUDGET_FAIL_RATIO of its budget fails, so
// lost headroom turns the step red on the change that spent it, instead of the job
// being cancelled without a name on the next one. Applied by both run paths.
function applyBudget(outcome, { label, elapsedMs, timeoutMs }) {
  if (outcome.passed !== 1 || elapsedMs <= timeoutMs * BUDGET_FAIL_RATIO) return outcome;
  const seconds = (ms) => `${(ms / 1000).toFixed(1)}s`;
  return {
    executed: 1,
    passed: 0,
    failed: 1,
    skipped: 0,
    message: `FAIL (budget: ${seconds(elapsedMs)} of ${seconds(timeoutMs)}, over ${Math.round(BUDGET_FAIL_RATIO * 100)}%): ${label}\n`,
    stop: false,
  };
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
  const summary = emptySummary(checks);

  for (const check of checks) {
    const label = checkLabel(check);
    // A check may declare its own budget. The default stays 120s; the two checks
    // that build a git repository per case — test-release-tooling and the v151
    // mutation harness — legitimately need minutes, and making them borrow the
    // default would turn an honestly slow check into a spurious gate failure.
    const timeoutMs = checkTimeoutMs(check, defaultTimeoutMs);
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

    const outcome = applyBudget(classifyCheckOutcome({
      label,
      result,
      thrownError,
      timeoutMs,
      claudeBlocked: claudeMarkerExists(claudeDenyGuard),
    }), { label, elapsedMs, timeoutMs });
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
      // Same per-check budget rule as the sequential path (see runChecks).
      const timeoutMs = checkTimeoutMs(check, defaultTimeoutMs);
      const startedAt = Date.now();
      const { result, thrownError } = await spawnCheckAsync(spawnCheck, check, {
        env: envForCheck(check, env, claudeDenyGuard), timeoutMs, killGraceMs,
      });
      const elapsedMs = Date.now() - startedAt;
      const outcome = applyBudget(classifyCheckOutcome({
        label,
        result,
        thrownError,
        timeoutMs,
        claudeBlocked: claudeMarkerExists(claudeDenyGuard),
      }), { label, elapsedMs, timeoutMs });
      applyOutcome(summary, outcome);
      finished[index] = {
        stdout: thrownError ? '' : (result?.stdout || ''),
        stderr: thrownError ? '' : (result?.stderr || ''),
        time: timeLine(label, elapsedMs, timeoutMs),
        outcome,
      };
      // A blocked Claude invocation stops the gate exactly as the sequential break does:
      // nothing further is scheduled and the unstarted checks keep the run fail-closed.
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

function parseArgs(argv) {
  const unknown = [];
  let jobs = 1;
  let group;
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === '--strict') continue;
    if (arg === '--jobs') { jobs = parseJobs(argv[++index]); continue; }
    if (arg.startsWith('--jobs=')) { jobs = parseJobs(arg.slice('--jobs='.length)); continue; }
    if (arg === '--group') { group = parseGroup(argv[++index]); continue; }
    if (arg.startsWith('--group=')) { group = parseGroup(arg.slice('--group='.length)); continue; }
    unknown.push(arg);
  }
  if (unknown.length) throw new Error(`Unknown argument: ${unknown[0]}`);
  // The gate is always fail-closed; --strict makes that invariant explicit in CI.
  // jobs === 1 is the default and keeps the historical sequential path unchanged.
  // group undefined runs every check (a local run); CI runs one group per job.
  return { strict: true, jobs, group };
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
  let options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    console.error(error.message);
    return 2;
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

  const checks = checksForGroup(options.group);
  if (options.group) console.log(`GROUP ${options.group}: ${checks.length} of ${DEFAULT_CHECKS.length} checks`);

  if (options.jobs > 1) {
    return runChecksParallel(checks, { claudeDenyGuard, env, jobs: options.jobs })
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
  });
  return finishRun(summary, claudeDenyGuard);
}

if (require.main === module) {
  const outcome = main();
  if (outcome && typeof outcome.then === 'function') outcome.then((code) => { process.exitCode = code; });
  else process.exitCode = outcome;
}

module.exports = {
  BUDGET_FAIL_RATIO,
  CHECK_GROUPS,
  DEFAULT_CHECKS,
  DEFAULT_CHECK_TIMEOUT_MS,
  FAKE_CLAUDE_SCRIPT,
  LIVE_ENV_KEYS,
  REPO_ROOT,
  TIMEOUT_KILL_GRACE_MS,
  applyBudget,
  applyOutcome,
  checkTimeoutMs,
  checksForGroup,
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
  withClaudeDenyGuard,
};
