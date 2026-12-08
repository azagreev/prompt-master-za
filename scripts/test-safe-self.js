#!/usr/bin/env node
// Dependency-free unit tests for the fail-closed safe-test coordinator.
// Child-process outcomes are injected; this file never starts nested processes.

const { EventEmitter } = require('events');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { PassThrough } = require('stream');

const {
  FAKE_CLAUDE_SCRIPT,
  DEFAULT_CHECK_TIMEOUT_MS,
  LIVE_ENV_KEYS,
  REPO_ROOT,
  createClaudeDenyGuard,
  exitCodeFor,
  formatSummary,
  isPassingSummary,
  parseArgs,
  removeClaudeDenyGuard,
  resolveExecutableFromPath,
  runChecks,
  runChecksParallel,
  safeEnv,
  withClaudeDenyGuard,
} = require('./test-safe');
const { invocationArgsAndOptions, isClaudeCommand, shellCommandMentionsClaude } = require('./fake-claude');

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function sink() {
  return { write() {} };
}

function recorder() {
  const chunks = [];
  return {
    write(value) { chunks.push(value); },
    text() { return chunks.join(''); },
    // The check transcript without the per-check `TIME <label> <ms>/<budget>` lines
    // (#88): their order is the check order too, but their values are wall time.
    checkText() { return chunks.join('').replace(/^TIME .*\n/gm, ''); },
  };
}

function checks(count) {
  return Array.from({ length: count }, (_, index) => ({
    command: `fake-command-${index + 1}`,
    args: [],
  }));
}

function runWith(results, options = {}) {
  let index = 0;
  return runChecks(checks(results.length), {
    spawnSync() {
      const result = results[index++];
      if (result instanceof Error) throw result;
      return result;
    },
    stdout: sink(),
    stderr: sink(),
    env: options.env || safeEnv({}),
    claudeDenyGuard: options.claudeDenyGuard,
  });
}

// Injected asynchronous child factory for the --jobs pool. It reproduces only the parts
// of a ChildProcess that the pool consumes, so these tests still start no real process.
//
// Every child appends a start/close/kill marker to one ordered ledger. The pool cases
// below assert over that ledger's ordering rather than over wall-clock samples such as
// "how many checks were live at time T". That distinction matters: this suite is itself
// one of the gate's 19 checks, so it runs *inside* an outer --jobs pool, where CPU
// contention stretches every timer unpredictably (defect D-007).
//
// A spec finishes in exactly one of three ways:
//   settleImmediately - closes on the process.nextTick drain. Node drains that queue
//                       before the loop can reach any timers phase, so such a child is
//                       ordered before every kill no matter how loaded the host is.
//   delayMs           - closes on a timer. Only for cases with no per-check budget.
//   hang              - never closes on its own. 'dies-on-kill' exits when killed;
//                       'ignores-kill' keeps its pipes open, so the pool's grace belt
//                       has to settle it.
function fakeSpawner(specs, telemetry) {
  telemetry.maxConcurrent = 0;
  telemetry.events = [];
  let running = 0;
  let index = 0;
  const mark = (type, id) => telemetry.events.push({ type, id });

  return function fakeSpawn() {
    const spec = specs[index++];
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    running++;
    telemetry.maxConcurrent = Math.max(telemetry.maxConcurrent, running);
    mark('start', spec.id);

    const close = (status, signal) => {
      running--;
      let ended = 0;
      const done = () => {
        if (++ended < 2) return;
        mark('close', spec.id);
        child.emit('close', status, signal);
      };
      child.stdout.on('end', done);
      child.stderr.on('end', done);
      child.stdout.end(spec.stdout || '');
      child.stderr.end(spec.stderr || '');
    };

    child.kill = () => {
      mark('kill', spec.id);
      if (spec.hang === 'dies-on-kill') close(null, 'SIGKILL');
      return true;
    };

    if (spec.settleImmediately) process.nextTick(() => close(spec.status ?? 0, null));
    else if (!spec.hang) setTimeout(() => close(spec.status ?? 0, null), spec.delayMs ?? 0);
    return child;
  };
}

// Ledger readers. Each returns the position of an event, or -1 when it never happened,
// so assertions can be written as "A is ordered before B" instead of "A happened at T".
function ledger(telemetry) {
  const events = telemetry.events;
  const at = (type, id) => events.findIndex((event) => event.type === type && event.id === id);
  return {
    events,
    started: (id) => at('start', id),
    closed: (id) => at('close', id),
    killed: (id) => at('kill', id),
    firstKill: events.findIndex((event) => event.type === 'kill'),
    startCount: events.filter((event) => event.type === 'start').length,
  };
}

const pass = { status: 0, stdout: '', stderr: '' };

const cases = [
  function directClaudeNameDetectionIsPrecise() {
    for (const value of ['claude', '/usr/local/bin/claude', 'C:\\tools\\claude.exe', 'claude.cmd']) {
      assert(isClaudeCommand(value), `expected Claude executable detection for ${value}`);
    }
    for (const value of ['notclaude', 'claude.md', 'echo', 'git', 'echo claude']) {
      assert(!isClaudeCommand(value), `unexpected Claude executable detection for ${value}`);
    }
  },

  function shellClaudeDetectionIsPrecise() {
    assert(invocationArgsAndOptions(undefined, { shell: true }).options.shell === true, 'undefined args overload must retain options');
    assert(invocationArgsAndOptions(null, { shell: true }).options.shell === true, 'null args overload must retain options');
    for (const [command, args] of [
      ['/bin/sh', ['-c', '/tmp/fixture/claude --version']],
      ['/bin/bash', ['-lc', '"/tmp/fixture/claude" --version']],
      ['cmd.exe', ['/d', '/s', '/c', 'C:\\fixture\\claude.cmd --version']],
      ['powershell.exe', ['-Command', '& C:\\fixture\\claude.exe --version']],
    ]) {
      assert(shellCommandMentionsClaude(command, args), `expected shell Claude detection for ${command}`);
    }
    for (const [command, args] of [
      ['/bin/sh', ['-c', 'echo safe']],
      ['/bin/sh', ['-c', 'echo claude.md']],
      ['not-a-shell', ['-c', 'claude --version']],
      ['cmd.exe', ['/d', '/s', '/c', 'echo notclaude']],
    ]) {
      assert(!shellCommandMentionsClaude(command, args), `unexpected shell Claude detection for ${command}: ${args.join(' ')}`);
    }
  },

  function removesLiveOptIns() {
    const source = { KEEP_ME: 'yes', no_live_model_calls: '0', prompt_master_safe_git: 'unsafe' };
    for (const key of LIVE_ENV_KEYS) source[key.toLowerCase()] = 'unsafe';
    const env = safeEnv(source);
    assert(env.KEEP_ME === 'yes', 'safeEnv must preserve unrelated variables');
    assert(env.NO_LIVE_MODEL_CALLS === '1', 'safeEnv must force NO_LIVE_MODEL_CALLS=1');
    const remaining = new Set(Object.keys(env).map((key) => key.toLowerCase()));
    for (const key of LIVE_ENV_KEYS) {
      assert(!remaining.has(key.toLowerCase()), `safeEnv must remove every case variant of ${key}`);
    }
    assert(!remaining.has('prompt_master_safe_git'), 'safeEnv without a guard must remove inherited safe Git evidence');
  },

  function childrenRunFromRepositoryRoot() {
    let observedCwd;
    const summary = runChecks(checks(1), {
      spawnSync(command, args, options) {
        observedCwd = options.cwd;
        return pass;
      },
      stdout: sink(),
      stderr: sink(),
      env: safeEnv({}),
    });
    assert(isPassingSummary(summary), 'cwd probe must otherwise pass');
    assert(path.resolve(observedCwd) === path.resolve(REPO_ROOT), `child cwd must be repo root, got ${observedCwd}`);
  },

  function claudeDenyGuardIsPathIsolatedAndInjected() {
    const guard = createClaudeDenyGuard();
    const toolDir = fs.mkdtempSync(path.join(path.dirname(guard.dir), 'prompt-master-safe-git-'));
    try {
      const gitFile = path.join(toolDir, process.platform === 'win32' ? 'git.exe' : 'git');
      fs.writeFileSync(gitFile, 'inert test fixture\n');
      if (process.platform !== 'win32') fs.chmodSync(gitFile, 0o700);
      const source = {
        Path: toolDir,
        node_options: '--trace-warnings',
        prompt_master_deny_real_claude: 'unsafe',
        prompt_master_claude_deny_marker: 'unsafe',
      };
      const env = safeEnv(source, guard);
      assert(fs.existsSync(guard.dir), 'Claude deny guard directory missing');
      assert(fs.existsSync(guard.posixFile), 'POSIX PATH sentinel missing');
      assert(fs.existsSync(guard.windowsFile), 'Windows PATH sentinel missing');
      assert(!fs.existsSync(path.join(guard.dir, 'claude.exe')), 'guard must never disguise Node as claude.exe');
      assert(fs.existsSync(FAKE_CLAUDE_SCRIPT), 'tracked Node fake/guard script missing');
      assert(path.isAbsolute(FAKE_CLAUDE_SCRIPT), 'tracked Node fake/guard path must be absolute');
      assert(!fs.existsSync(guard.markerFile), 'deny marker must not exist before execution');
      assert(env.PATH === guard.dir, 'safe PATH must contain only the temporary guard directory');
      assert(env.PROMPT_MASTER_SAFE_GIT === path.resolve(gitFile), 'safe Git path must be resolved before PATH isolation');
      const inherited = safeEnv({ PATH: 'relative-only', PROMPT_MASTER_SAFE_GIT: gitFile }, guard);
      assert(inherited.PROMPT_MASTER_SAFE_GIT === path.resolve(gitFile), 'valid inherited safe Git path must survive nested isolation');
      assert(env.NODE_OPTIONS.includes('--trace-warnings'), 'existing NODE_OPTIONS must be preserved');
      assert(env.NODE_OPTIONS.includes(FAKE_CLAUDE_SCRIPT.replace(/\\/g, '/')), 'Node deny preload missing');
      assert(env.PROMPT_MASTER_DENY_REAL_CLAUDE === '1', 'Node deny guard flag missing');
      assert(env.PROMPT_MASTER_CLAUDE_DENY_MARKER === guard.markerFile, 'deny marker env mismatch');
      const normalizedKeys = Object.keys(env).map((key) => key.toLowerCase());
      assert(normalizedKeys.filter((key) => key === 'node_options').length === 1, 'NODE_OPTIONS case variants must collapse to one key');
      assert(normalizedKeys.filter((key) => key === 'prompt_master_deny_real_claude').length === 1, 'deny flag case variants must collapse');
      assert(normalizedKeys.filter((key) => key === 'prompt_master_claude_deny_marker').length === 1, 'deny marker case variants must collapse');
      const reinjected = withClaudeDenyGuard(env, guard);
      const occurrences = reinjected.NODE_OPTIONS.split(FAKE_CLAUDE_SCRIPT.replace(/\\/g, '/')).length - 1;
      assert(occurrences === 1, 'Node deny preload must not be duplicated');
    } finally {
      removeClaudeDenyGuard(guard);
      fs.rmSync(toolDir, { recursive: true, force: true });
    }
  },

  function executableResolutionDoesNotInvokeACommand() {
    const toolDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prompt-master-resolve-tool-'));
    try {
      const executable = path.join(toolDir, process.platform === 'win32' ? 'git.exe' : 'git');
      fs.writeFileSync(executable, 'inert test fixture\n');
      if (process.platform !== 'win32') fs.chmodSync(executable, 0o700);
      assert(resolveExecutableFromPath('git', { PATH: toolDir }) === path.resolve(executable), 'absolute Git resolution failed');
      assert(resolveExecutableFromPath('claude', { PATH: toolDir }) === null, 'resolver must not invent a Claude path');
      assert(resolveExecutableFromPath('git', { PATH: 'relative-only' }) === null, 'relative PATH entries must be rejected');
    } finally {
      fs.rmSync(toolDir, { recursive: true, force: true });
    }
  },

  function claudeDenyMarkerFailsClosed() {
    const guard = createClaudeDenyGuard();
    try {
      const summary = runChecks(checks(2), {
        spawnSync() {
          fs.writeFileSync(guard.markerFile, 'blocked\n');
          return pass;
        },
        stdout: sink(),
        stderr: sink(),
        env: safeEnv({}, guard),
        claudeDenyGuard: guard,
      });
      assert(!isPassingSummary(summary), 'Claude deny marker must fail the gate');
      assert(exitCodeFor(summary) !== 0, 'Claude deny marker must return non-zero');
      assert(
        formatSummary(summary) === 'expected=2 executed=1 passed=0 failed=1 skipped=0',
        `unexpected Claude-marker summary: ${formatSummary(summary)}`
      );
    } finally {
      removeClaudeDenyGuard(guard);
    }
  },

  function allEpermFailsClosed() {
    const eperm = () => ({
      status: null,
      stdout: '',
      stderr: '',
      error: Object.assign(new Error('operation not permitted'), { code: 'EPERM' }),
    });
    const summary = runWith([eperm(), eperm(), eperm()]);
    assert(!isPassingSummary(summary), 'all-EPERM run must fail');
    assert(exitCodeFor(summary) !== 0, 'all-EPERM run must return non-zero');
    assert(
      formatSummary(summary) === 'expected=3 executed=0 passed=0 failed=3 skipped=3',
      `unexpected all-EPERM summary: ${formatSummary(summary)}`
    );
  },

  function timedOutCheckFailsClosed() {
    const timeout = Object.assign(new Error('synthetic timeout'), { code: 'ETIMEDOUT' });
    const summary = runWith([{ status: null, stdout: '', stderr: '', error: timeout }]);
    assert(!isPassingSummary(summary), 'timed-out check must fail');
    assert(exitCodeFor(summary) !== 0, 'timed-out check must return non-zero');
    assert(
      formatSummary(summary) === 'expected=1 executed=1 passed=0 failed=1 skipped=0',
      `unexpected timeout summary: ${formatSummary(summary)}`
    );
    assert(DEFAULT_CHECK_TIMEOUT_MS > 0, 'default check timeout must be positive');
  },

  function oneSkippedFailsClosed() {
    const summary = runWith([
      pass,
      { status: 0, stdout: '', stderr: 'SKIP: nested execution unavailable\n' },
    ]);
    assert(!isPassingSummary(summary), 'a reported skip must fail');
    assert(exitCodeFor(summary) !== 0, 'a reported skip must return non-zero');
    assert(
      formatSummary(summary) === 'expected=2 executed=1 passed=1 failed=1 skipped=1',
      `unexpected one-skip summary: ${formatSummary(summary)}`
    );
  },

  function missingExecutableFailsClosed() {
    const missing = Object.assign(new Error('spawn ENOENT'), { code: 'ENOENT' });
    const summary = runWith([{
      status: null,
      stdout: '',
      stderr: '',
      error: missing,
    }]);
    assert(!isPassingSummary(summary), 'missing executable must fail');
    assert(exitCodeFor(summary) !== 0, 'missing executable must return non-zero');
    assert(summary.executed === 0 && summary.failed === 1, 'missing executable counts are wrong');
  },

  function thrownSpawnErrorFailsClosed() {
    const summary = runWith([new Error('synthetic spawn failure')]);
    assert(!isPassingSummary(summary), 'thrown spawn error must fail');
    assert(exitCodeFor(summary) !== 0, 'thrown spawn error must return non-zero');
    assert(summary.executed === 0 && summary.failed === 1, 'spawn error counts are wrong');
  },

  function allPassedIsOnlySuccess() {
    const summary = runWith([pass, pass]);
    assert(isPassingSummary(summary), 'all executed checks should pass');
    assert(exitCodeFor(summary) === 0, 'all executed checks must return zero');
    assert(
      formatSummary(summary) === 'expected=2 executed=2 passed=2 failed=0 skipped=0',
      `unexpected passing summary: ${formatSummary(summary)}`
    );
  },

  function emptyGateFailsClosed() {
    const summary = runWith([]);
    assert(exitCodeFor(summary) !== 0, 'an empty gate must return non-zero');
  },

  function jobsFlagParsesAndDefaultsToOne() {
    assert(parseArgs([]).jobs === 1, 'the default gate must stay sequential');
    assert(parseArgs(['--strict']).jobs === 1, '--strict alone must stay sequential');
    assert(parseArgs(['--strict', '--jobs', '4']).jobs === 4, '--jobs 4 must be parsed');
    assert(parseArgs(['--jobs=4', '--strict']).jobs === 4, '--jobs=4 must be parsed');
    assert(parseArgs(['--jobs', '1']).jobs === 1, '--jobs 1 must remain the sequential path');
    for (const argv of [['--jobs'], ['--jobs', '0'], ['--jobs', '-1'], ['--jobs', 'many'], ['--jobs=']]) {
      let rejected = false;
      try { parseArgs(argv); } catch { rejected = true; }
      assert(rejected, `invalid job count must be rejected: ${argv.join(' ')}`);
    }
    let unknownRejected = false;
    try { parseArgs(['--parallel']); } catch { unknownRejected = true; }
    assert(unknownRejected, 'unknown arguments must still be rejected');
  },

  // W2/O5-21 acceptance 3: fail-closed under concurrency.
  async function parallelFailingCheckFailsClosed() {
    const telemetry = {};
    const specs = [
      { id: 0, status: 0, delayMs: 30, stdout: 'out-0\n' },
      { id: 1, status: 0, delayMs: 5, stdout: 'out-1\n' },
      { id: 2, status: 1, delayMs: 0, stdout: 'out-2\n' },
      { id: 3, status: 0, delayMs: 15, stdout: 'out-3\n' },
    ];
    const stdout = recorder();
    const stderr = recorder();
    const summary = await runChecksParallel(checks(specs.length), {
      spawn: fakeSpawner(specs, telemetry),
      stdout,
      stderr,
      env: safeEnv({}),
      jobs: 4,
    });
    const log = ledger(telemetry);
    assert(telemetry.maxConcurrent === 4, `--jobs 4 must occupy four slots at once, saw ${telemetry.maxConcurrent}`);
    assert(log.startCount === specs.length, `every check must start, saw ${log.startCount}`);
    assert(!isPassingSummary(summary), 'one failing check under --jobs 4 must fail the gate');
    assert(exitCodeFor(summary) !== 0, 'one failing check under --jobs 4 must return non-zero');
    assert(
      formatSummary(summary) === 'expected=4 executed=4 passed=3 failed=1 skipped=0',
      `unexpected parallel-failure summary: ${formatSummary(summary)}`
    );
    assert(stderr.text().includes('FAIL (exit 1): fake-command-3\n'), `parallel failure line missing: ${stderr.text()}`);
    // Children finish out of order; the transcript must still be emitted in check order.
    assert(
      stdout.checkText() === 'out-0\nout-1\nout-2\nout-3\n',
      `parallel output must stay in check order: ${JSON.stringify(stdout.checkText())}`
    );
  },

  // W2/O5-21 acceptance 4: a hung check is killed by its own per-check budget while the
  // rest of the pool still finishes. The second hung check ignores the kill, proving the
  // grace belt settles a child whose pipes outlive it instead of hanging the gate.
  //
  // Every assertion is an ordering invariant over the spawner's event ledger, so the case
  // holds while it is itself running inside an outer --jobs pool (defect D-007). The
  // surviving checks settle on the nextTick drain, which Node orders ahead of any timer,
  // so no amount of host load can turn one of them into a timeout.
  async function parallelTimeoutIsKilledWhileOthersFinish() {
    const telemetry = {};
    const timeoutMs = 60;
    const hungIds = [1, 3];
    const survivingIds = [0, 2, 4];
    const specs = [
      { id: 0, settleImmediately: true, status: 0, stdout: 'fast-0\n' },
      { id: 1, hang: 'dies-on-kill', stdout: 'hung-1\n' },
      { id: 2, settleImmediately: true, status: 0, stdout: 'fast-2\n' },
      { id: 3, hang: 'ignores-kill' },
      { id: 4, settleImmediately: true, status: 0, stdout: 'fast-4\n' },
    ];
    const stdout = recorder();
    const stderr = recorder();
    const summary = await runChecksParallel(checks(specs.length), {
      spawn: fakeSpawner(specs, telemetry),
      stdout,
      stderr,
      env: safeEnv({}),
      jobs: 4,
      timeoutMs,
      killGraceMs: 40,
    });
    const log = ledger(telemetry);
    // (a) Every pool slot was occupied simultaneously, and no check was skipped.
    assert(telemetry.maxConcurrent === 4, `--jobs 4 must occupy four slots at once, saw ${telemetry.maxConcurrent}`);
    assert(log.startCount === specs.length, `every check must start, saw ${log.startCount}`);
    // (b) Each hung check was killed by its own budget, and both were already running
    // before the first kill was issued. A shared or serialised budget could not have
    // started the second hung check before killing the first, so this ordering is what
    // proves the budgets are per check.
    assert(log.firstKill !== -1, 'a hung check must be killed by its own budget');
    for (const id of hungIds) {
      assert(log.killed(id) !== -1, `hung check ${id} must be killed by its own budget`);
      assert(log.started(id) < log.firstKill, `hung check ${id} must already be running when the first kill is issued`);
      assert(log.closed(id) === -1 || log.closed(id) > log.killed(id), `hung check ${id} must never finish on its own`);
    }
    // (c) The surviving checks all finished, none of them was killed, and each closed
    // before the pool began killing.
    for (const id of survivingIds) {
      assert(log.killed(id) === -1, `surviving check ${id} must never be killed`);
      assert(log.closed(id) !== -1, `surviving check ${id} must finish`);
      assert(log.closed(id) < log.firstKill, `surviving check ${id} must finish before the pool starts killing`);
    }
    // (d) Fail-closed, with exact accounting.
    assert(!isPassingSummary(summary), 'a timed-out check under --jobs 4 must fail the gate');
    assert(exitCodeFor(summary) !== 0, 'a timed-out check under --jobs 4 must return non-zero');
    assert(
      formatSummary(summary) === 'expected=5 executed=5 passed=3 failed=2 skipped=0',
      `unexpected parallel-timeout summary: ${formatSummary(summary)}`
    );
    const reported = stderr.text().match(new RegExp(`FAIL \\(timeout after ${timeoutMs}ms\\)`, 'g')) || [];
    assert(reported.length === 2, `both hung checks must report the per-check timeout: ${stderr.text()}`);
    assert(
      stdout.checkText() === 'fast-0\nhung-1\nfast-2\nfast-4\n',
      `surviving checks must finish and stay in check order: ${JSON.stringify(stdout.checkText())}`
    );
  },
];

async function runAll() {
  let failed = 0;
  for (const testCase of cases) {
    try {
      await testCase();
    } catch (error) {
      failed++;
      console.error(`FAIL ${testCase.name}: ${error.message}`);
    }
  }

  if (failed) {
    console.error(`\n${failed}/${cases.length} safe-gate self-tests failed`);
    process.exitCode = 1;
  } else {
    console.log(`OK: ${cases.length}/${cases.length} safe-gate self-tests passed`);
  }
}

runAll().catch((error) => {
  console.error(`FAIL safe-gate self-test harness: ${error.message}`);
  process.exitCode = 1;
});
