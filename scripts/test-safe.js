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
const DEFAULT_CHECKS = [
  { command: process.execPath, args: ['scripts/test-safe-self.js'] },
  { command: process.execPath, args: ['scripts/test-registry.js'] },
  // Added in v1.54.0. Quote-anchored re-verification: the offline half checks
  // that every stored quote points at a real record and a URL it cites; the
  // unit suite proves --fetch --bump only moves dates when every quote is found.
  { command: process.execPath, args: ['scripts/check-registry-sources.js', '--offline'] },
  { command: process.execPath, args: ['scripts/test-registry-sources.js'] },
  { command: process.execPath, args: ['scripts/test-registry-attention.js'] },
  { command: process.execPath, args: ['scripts/test-release-workflow.js'] },
  { command: process.execPath, args: ['scripts/test-loader.js'] },
  // Added in v1.47.0, against two defect classes this repo has already paid for.
  // A rule restated in several files drifts apart with nothing watching the
  // copies: validate-rules.js gives every rule exactly one owner and scans the
  // runtime manifest, never a literal list, so a markdown file added to the
  // skill is searched the moment it ships. A file added to the tree also falls
  // outside checkers keyed to literal lists: test-reachability.js asks whether
  // SKILL.md can still reach every shipped file, so a file nothing points at
  // fails here instead of riding along.
  { command: process.execPath, args: ['scripts/validate-rules.js'] },
  { command: process.execPath, args: ['scripts/test-reachability.js'] },
  // Added in v1.47.0. The offline half of the core-rewrite acceptance: the
  // decision table must stay total and consistent, and every golden scenario
  // must map to a row.
  { command: process.execPath, args: ['scripts/test-decision-table.js'] },
  // Added in v1.43.0. The check has existed since v1.42.0 but was never wired
  // into a gate, so splitting the GLM routing row broke it silently — precisely
  // the kind of drift it exists to catch. The expected count is derived from
  // this list, not hardcoded, so adding an entry is enough.
  { command: process.execPath, args: ['scripts/w1-harness/v142-binding-audit.js', '--check'] },
  // Added in v1.45.1. dist/ is gitignored, so four consecutive releases were
  // published without the artefact ever reaching the working copy and the gate
  // stayed green. This proves the delivery check speaks up when that recurs.
  { command: process.execPath, args: ['scripts/w1-harness/v145-prove-dist-delivery.js'] },
  // Added in v1.52.0. Wave D's tests — decision owners, per-host context files,
  // the decision-table invariants, the near-copy guard — are the whole point of
  // the release, and this repo has already shipped a green gate over a live
  // defect four times. This harness mutates a temp copy of the tree and
  // requires each of those tests to fail with its own tag, so "the suite is
  // green" says something about them. An unmatched anchor fails; never skips.
  { command: process.execPath, args: ['scripts/w1-harness/v152-prove-decision-tests-bite.js'] },
  // Added for K1 gamma-honesty (docs/specs/0002 AC-6, 0003 path CJ-02): the
  // "card count is a target, not a promise" contract and the deck-gamma golden
  // must each fail on a temp copy that puts the v1.55.0 exact-count promise back
  // or strips one ingredient of the honest rule. Adds a check; weakens none.
  { command: process.execPath, args: ['scripts/w1-harness/k1-prove-gamma-target-bites.js'] },
  // Added in v1.58.0 (K3 presentations-ref). The harness copies the tree to a
  // temp directory, damages one presentations rule at a time (load condition,
  // manifest, sections, Layout defaults, tie-break, deck golden fixtures) and
  // requires the named check to fail. An unmatched anchor fails; never skips.
  { command: process.execPath, args: ['scripts/w1-harness/k3-prove-presentations-bite.js'] },
  // Added for K4 live-harness (spec 0003): the offline half of scripts/live/ —
  // conditional references by route, attachments[], the second turn, the SET
  // prepared without the CLI, meta.json — and the refusal of the live mode
  // under NO_LIVE_MODEL_CALLS=1, with the claude deny guard. The harness copies
  // the tree, emulates one defect per contract case at the module boundary and
  // requires that case to fail. An unapplied mutation fails; never skips.
  { command: process.execPath, args: ['scripts/test-live-harness.js'] },
  // Budget (#68): the proof runs ~170 test processes; Linux 34.6s serially,
  // 19.6s on 2 workers, 13.5s on 4 (it runs mutations on one sandbox copy per
  // core, up to 4). windows-2025 ran one test 3.6x slower (9s vs 2.5s), so a
  // two-core runner needs ~70s and a serial run ~125s, over the 120s default:
  // 300s keeps >2x headroom over the serial worst case.
  { command: process.execPath, args: ['scripts/w1-harness/k4-prove-live-harness-bites.js'], timeoutMs: 300000 },
  // Added for K5 rubric-judge (spec 0003, 0002 «Слой B»): rubric B in the
  // existing review-rubric.json checked by validateEvals on every entry path of
  // the judge, the blind judge packet (no expected answers, form verdict,
  // commit, read-files), the fail-closed verdict format, the pass rule and the
  // majority of answers over repeats (0003, «Бюджет живых вызовов»), results.jsonl
  // next to the form; the texts the judge reads pinned whole
  // (tests/contract/rubric-b-text.json); the judge is the orchestrator's
  // subagent, the harness never calls a model.
  { command: process.execPath, args: ['scripts/test-live-judge.js'] },
  // The proof copies the tree, runs one named mutation per contract case and
  // disables every fail('JUDGE_…') site in turn; on a red tree it proves the
  // tests on the sample (scripts/w1-harness/k5-sample). ~5s on Linux, 4 workers.
  { command: process.execPath, args: ['scripts/w1-harness/k5-prove-rubric-judge-bites.js'], timeoutMs: 300000 },
  { command: process.execPath, args: ['scripts/test-patterns.js'] },
  { command: process.execPath, args: ['scripts/test-pattern-routing.js'] },
  { command: process.execPath, args: ['scripts/test-pattern-package.js'] },
  { command: process.execPath, args: ['scripts/test-runtime-inventory.js'] },
  { command: process.execPath, args: ['scripts/test-provenance.js'] },
  { command: process.execPath, args: ['scripts/test-portable-verification.js'] },
  { command: process.execPath, args: ['scripts/test-contracts.js'] },
  { command: process.execPath, args: ['scripts/test-hook.js'] },
  { command: process.execPath, args: ['scripts/test-codex-layout.js'] },
  { command: process.execPath, args: ['scripts/test-codex-hook.js'] },
  { command: process.execPath, args: ['scripts/test-codex-agents.js'] },
  { command: process.execPath, args: ['scripts/validate-skill-evals.js'] },
  { command: process.execPath, args: ['scripts/test-skill-evals.js'] },
  { command: process.execPath, args: ['scripts/lint.js'] },
  { command: process.execPath, args: ['--check', 'scripts/run-golden.js'] },
  { command: process.execPath, args: ['scripts/test-golden-regex.js'] },
  // Added for presentations piece K2 (spec 0002, A4 "no new numbers"): the
  // model-free number check. Only its self-test runs here, with bad inputs.
  { command: process.execPath, args: ['scripts/test-prompt-numbers.js'] },
  // Added for K2b (issues #50, #57): A4 narrowed to decidable checks (allow:
  // table rows against the sources; forbid: distinctive attachment numbers;
  // the rest is unverified signal). This harness mutates a temp copy of the
  // library (first block only, no distinctiveness threshold, markdown-only
  // tables, unverified changes ok, no 'no-data-table') and requires the
  // self-test to fail.
  { command: process.execPath, args: ['scripts/w1-harness/k2b-prove-label-guard-bites.js'] },
  { command: process.execPath, args: ['scripts/test-run-golden-safe.js'] },
  // Added in v1.51.0 (25 -> 28), against the root causes of the 2026-09-06
  // review. RC-1: release state was read from files and from the working tree,
  // so a tag could name a commit that did not carry its version, a linked
  // worktree reported a released version as untagged, and an unreadable
  // repository reported every version as tagged. test-release-tooling builds a
  // real git repository per case (tens of seconds; hence its own budget) and
  // exercises the procedure end to end instead of the pieces. Budget: 36s here,
  // 67s on a two-core windows-2025 runner, so 180s leaves well over 2x headroom.
  { command: process.execPath, args: ['scripts/test-release-tooling.js'], timeoutMs: 180000, toolchain: true },
  // RC-0: the matrix that says which test holds which finding down is only worth
  // something if the tests it names exist, print the tag they claim, and carry a
  // mutation. This is the cheap half of that proof.
  { command: process.execPath, args: ['scripts/test-traceability.js'] },
  // RC-0, the expensive half: every new test is put back in front of the defect
  // it was written for, in a throwaway copy of the tree, and must fail there
  // with its own tag. F08 and F10 were both green gates over real defects; a
  // suite that has never been shown to bite says nothing when it is green.
  // Budget: 83-108s here (jobs=6, and jobs=2 — a two-core runner's job count);
  // doubled again for a runner assumed twice as slow, 420s keeps ~2x headroom.
  { command: process.execPath, args: ['scripts/w1-harness/v151-prove-review-tests-bite.js'], timeoutMs: 420000, toolchain: true },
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

function applyOutcome(summary, outcome) {
  summary.executed += outcome.executed;
  summary.passed += outcome.passed;
  summary.failed += outcome.failed;
  summary.skipped += outcome.skipped;
}

// Sequential gate. This is the default (--jobs 1) path and stays byte-for-byte the
// historical one: one blocking spawnSync at a time, output streamed in check order.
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
    const timeoutMs = check.timeoutMs || defaultTimeoutMs;
    let result;
    let thrownError = null;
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

    if (!thrownError) {
      writeOutput(stdout, result?.stdout || '');
      writeOutput(stderr, result?.stderr || '');
    }

    const outcome = classifyCheckOutcome({
      label,
      result,
      thrownError,
      timeoutMs,
      claudeBlocked: claudeMarkerExists(claudeDenyGuard),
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
  const jobs = Math.max(1, Math.min(Math.trunc(options.jobs || 1), checks.length || 1));
  const summary = emptySummary(checks);
  const finished = new Array(checks.length).fill(null);
  let nextIndex = 0;
  let flushIndex = 0;
  let stopped = false;

  const emit = (entry) => {
    writeOutput(stdout, entry.stdout);
    writeOutput(stderr, entry.stderr);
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
      const timeoutMs = check.timeoutMs || defaultTimeoutMs;
      const { result, thrownError } = await spawnCheckAsync(spawnCheck, check, {
        env: envForCheck(check, env, claudeDenyGuard), timeoutMs, killGraceMs,
      });
      const outcome = classifyCheckOutcome({
        label,
        result,
        thrownError,
        timeoutMs,
        claudeBlocked: claudeMarkerExists(claudeDenyGuard),
      });
      applyOutcome(summary, outcome);
      finished[index] = {
        stdout: thrownError ? '' : (result?.stdout || ''),
        stderr: thrownError ? '' : (result?.stderr || ''),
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

function parseArgs(argv) {
  const unknown = [];
  let jobs = 1;
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === '--strict') continue;
    if (arg === '--jobs') { jobs = parseJobs(argv[++index]); continue; }
    if (arg.startsWith('--jobs=')) { jobs = parseJobs(arg.slice('--jobs='.length)); continue; }
    unknown.push(arg);
  }
  if (unknown.length) throw new Error(`Unknown argument: ${unknown[0]}`);
  // The gate is always fail-closed; --strict makes that invariant explicit in CI.
  // jobs === 1 is the default and keeps the historical sequential path unchanged.
  return { strict: true, jobs };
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

  if (options.jobs > 1) {
    return runChecksParallel(DEFAULT_CHECKS, { claudeDenyGuard, env, jobs: options.jobs })
      .then((summary) => finishRun(summary, claudeDenyGuard))
      .catch((error) => {
        removeClaudeDenyGuard(claudeDenyGuard);
        console.error(`Parallel gate aborted: ${error.message}`);
        return 1;
      });
  }

  const summary = runChecks(DEFAULT_CHECKS, {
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
  DEFAULT_CHECKS,
  DEFAULT_CHECK_TIMEOUT_MS,
  FAKE_CLAUDE_SCRIPT,
  LIVE_ENV_KEYS,
  REPO_ROOT,
  TIMEOUT_KILL_GRACE_MS,
  applyOutcome,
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
