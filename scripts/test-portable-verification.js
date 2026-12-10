#!/usr/bin/env node
// Source contracts for the v1.37 cross-platform, offline verification path.

const fs = require('fs');
const path = require('path');

const repoRoot = path.join(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(repoRoot, relative), 'utf8');
const sources = {
  ci: read('.github/workflows/ci.yml'),
  fake: read('scripts/fake-claude.js'),
  runner: read('scripts/run-golden.js'),
  runnerTest: read('scripts/test-run-golden-safe.js'),
  safe: read('scripts/test-safe.js'),
  safeSelf: read('scripts/test-safe-self.js'),
  hookTest: read('scripts/test-hook.js'),
};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const cases = [
  function scheduleRunsOnlyTheFreshnessJob() {
    const jobs = [...sources.ci.matchAll(/^  ([a-z][a-z0-9-]*):\r?\n([\s\S]*?)(?=^  [a-z][a-z0-9-]*:|$(?![\s\S]))/gm)]
      .filter((match) => /^    runs-on:|^    strategy:/m.test(match[2]));
    // #88: strict-safe is split into one job per test-safe.js group; the other four
    // jobs stay as they were. scripts/test-ci-groups.js owns the group <-> job contract,
    // and the nightly Windows job (K4, K5 and v151 off the push/PR path) with it.
    const fixed = ['codex-layout-portable', 'package-dry', 'registry-freshness', 'registry-sources', 'nightly-windows-provers'];
    const groupJobs = jobs.filter(([, name]) => !fixed.includes(name));
    assert(fixed.every((name) => jobs.some(([, jobName]) => jobName === name)), 'CI must retain codex-layout-portable, package-dry, registry-freshness, registry-sources and nightly-windows-provers');
    assert(groupJobs.length === require('./test-safe.js').CHECK_GROUPS?.length, 'every other CI job must be one strict-safe group job, one per test-safe.js group');
    for (const [, name, body] of groupJobs) {
      assert(/run:\s*node scripts\/test-safe\.js --strict --group \S+/.test(body), `${name} must run one test-safe.js group`);
    }
    for (const [, name, body] of jobs) {
      const condition = body.match(/^    if:\s*(.+)$/m)?.[1].trim();
      if (name === 'registry-freshness') assert(!condition, 'registry freshness must remain available on every event');
      // The only job with write permissions and network fetches must never run
      // on a push or a pull request (a fork PR must not reach its token).
      else if (name === 'nightly-windows-provers') assert(condition === "github.event_name == 'schedule' || github.event_name == 'workflow_dispatch'", 'the nightly Windows provers must run only on the schedule or by hand');
      else if (name === 'registry-sources') assert(condition === "github.event_name == 'schedule' || github.event_name == 'workflow_dispatch'", 'registry-sources must run only on the schedule or by hand');
      else assert(condition === "github.event_name != 'schedule'", `${name} must skip the scheduled run`);
    }
    assert(/group:.*github\.event_name/.test(sources.ci), 'a scheduled run must not cancel push or PR verification');
  },

  function ciBuildsAndVerifiesARealPackage() {
    assert(/run:\s*node scripts\/test-package-smoke\.js/.test(sources.ci), 'CI must execute the ZIP smoke test');
    assert(!/run:.*package-skill\.ps1.*-DryRun/.test(sources.ci), 'a dry run cannot replace ZIP verification');
  },

  function sameStrictGateOnUbuntuAndWindows() {
    assert(/os:\s*\[ubuntu-24\.04, windows-2025\]/.test(sources.ci), 'strict CI matrix must contain Ubuntu and Windows');
    // #88: one strict-safe job per group; each runs on both OSes (test-ci-groups.js
    // checks the matrix per job) and no CI step runs the whole gate in one job.
    const runs = (sources.ci.match(/run:\s*node scripts\/test-safe\.js[^\n]*/g) || []).filter((run) => !/--nightly\b/.test(run));
    assert(runs.length === require('./test-safe.js').CHECK_GROUPS?.length, 'strict safe command must appear once per group job');
    assert(runs.every((run) => /--strict --group \S+/.test(run)), 'every strict safe command must name its group');
  },

  function historicalTagsAreAvailableToStrictJobs() {
    assert(/fetch-depth:\s*0/.test(sources.ci), 'strict checkout must fetch full history');
    assert(/fetch-tags:\s*true/.test(sources.ci), 'strict checkout must fetch historical tags');
  },

  function ciContainsNoLiveOptIn() {
    assert(!/PROMPT_MASTER_ALLOW_CLAUDE_RUNNER|PROMPT_MASTER_ALLOW_FULL_GOLDEN|claude\s+-p/.test(sources.ci), 'CI must not enable a live runner');
    assert(/NO_LIVE_MODEL_CALLS:\s*'1'/.test(sources.ci), 'CI must force NO_LIVE_MODEL_CALLS');
  },

  function fakeUsesAbsoluteNodeAdapter() {
    const safeNodeChecks = sources.safe.match(/\{ command: process\.execPath, args:/g) || [];
    const expectedSafeChecks = require('./test-safe.js').DEFAULT_CHECKS.length;
    assert(safeNodeChecks.length === expectedSafeChecks, `every strict-safe child check must use absolute process.execPath (regex-counted ${safeNodeChecks.length} vs single-source ${expectedSafeChecks})`);
    assert(/command:\s*process\.execPath/.test(sources.runner), 'test adapter must launch process.execPath');
    assert(/path\.isAbsolute\(testScript\)/.test(sources.runner), 'test adapter path must be absolute');
    assert(/path\.isAbsolute\(fakeClaudeScript\)/.test(sources.runnerTest), 'fake test must assert an absolute script path');
    assert(/spawnSync\(process\.execPath, \[HOOK\]/.test(sources.hookTest), 'hook smoke test must use absolute process.execPath');
    assert(!/spawnSync\(['"]node['"]/.test(sources.hookTest), 'safe hook test must not resolve Node through PATH');
  },

  function productionDefaultRemainsClaude() {
    assert(/PROMPT_MASTER_CLAUDE_BIN\s*\|\|\s*'claude'/.test(sources.runner), 'production default Claude resolution changed');
    assert(/cannot be combined with PROMPT_MASTER_CLAUDE_BIN/.test(sources.runner), 'ambiguous fake/production config must fail');
  },

  function nodeFakeHasCrossPlatformPathFallback() {
    assert(/command:\s*process\.execPath/.test(sources.runner), 'scenario fake must remain Node-only');
    assert(/const posixFile = path\.join\(dir, 'claude'\)/.test(sources.safe), 'POSIX PATH sentinel missing');
    assert(/const windowsFile = path\.join\(dir, 'claude\.cmd'\)/.test(sources.safe), 'Windows PATH sentinel missing');
    assert(!/claude\.exe|linkSync|copyFileSync/.test(sources.safe), 'safe gate must not disguise or copy Node as claude.exe');
    assert(!/\/bin\/sleep/.test(sources.runnerTest), 'fake timeout must not depend on /bin/sleep');
  },

  function safeGateUsesPreloadAndRestrictedPath() {
    assert(/env\.PATH\s*=\s*claudeDenyGuard\.dir/.test(sources.safe), 'safe PATH must contain only the guard directory');
    assert(/resolveSafeGit\(source\)/.test(sources.safe), 'Git must be resolved or validated before PATH isolation');
    assert(/PROMPT_MASTER_SAFE_GIT/.test(sources.safe), 'absolute safe Git contract must be passed to validators');
    assert(/deleteEnvCaseInsensitive/.test(sources.safe), 'sensitive environment keys must be removed case-insensitively');
    assert(/isolatedEnvKeys\.map\(\(key\) => key\.toLowerCase\(\)\)/.test(sources.runnerTest), 'runner test isolation must be case-insensitive');
    assert(/NODE_OPTIONS/.test(sources.safe), 'safe gate must install the Node preload guard');
  },

  function fakeEvidenceIsRedacted() {
    assert(/safeValueEvidence/.test(sources.fake), 'fake marker must hash prompt values');
    assert(!/\bargv\s*:/.test(sources.fake), 'fake marker must not persist raw argv');
    assert(/argv_sha256/.test(sources.fake), 'deny marker must retain a redacted argv digest');
  },

  function realClaudeGuardIsExercised() {
    assert(/productionDefaultResolutionIsBlockedByGuard/.test(sources.runnerTest), 'fake suite must test the production default guard');
    assert(/isolatedPathBlocksProductionDefaultWithoutPreload/.test(sources.runnerTest), 'fake suite must test isolated PATH without preload');
    assert(/temporaryPathSentinelBlocksShellFallback/.test(sources.runnerTest), 'fake suite must test the inert shell fallback');
    assert(/shellBypassesAreBlockedBeforeHarmlessClaudeCanRun/.test(sources.runnerTest), 'fake suite must prove shell bypasses cannot execute a harmless Claude fixture');
    assert(/\['exec', 'execSync'\]/.test(sources.fake), 'preload guard must deny shell APIs');
    assert(/options\.shell/.test(sources.fake), 'preload guard must deny shell:true');
    assert(/argsOrOptions == null \? \(maybeOptions \|\| \{\}\)/.test(sources.fake), 'shell:true guard must preserve undefined/null args overload options');
    assert(/shellCommandMentionsClaude/.test(sources.fake), 'preload guard must inspect direct shell -c//c commands');
    assert(/blocked-real-claude/.test(sources.fake), 'preload guard must emit a blocked marker');
  },

  function provenanceRunsInsideStrictGate() {
    assert(/scripts\/test-provenance\.js/.test(sources.safe), 'provenance tests must be part of the strict gate');
  },

  function everySafeCheckHasATimeout() {
    assert(/DEFAULT_CHECK_TIMEOUT_MS\s*=\s*120000/.test(sources.safe), 'safe check timeout must be fixed');
    assert(/timeout:\s*timeoutMs/.test(sources.safe), 'safe coordinator must pass the per-check timeout');
    assert(/ETIMEDOUT/.test(sources.safe), 'safe coordinator must classify timeout failures');
    assert(/planned=\$\{toRun\.length\} executed=\$\{executed\} passed=\$\{passed\} failed=\$\{failed\} not_run=\$\{notRun\}/.test(sources.runner), 'suite summary must separate executed and unexecuted scenarios');
    assert(/suiteTimeoutDoesNotCountUnexecutedScenarioAsPassed/.test(sources.runnerTest), 'fake suite must cover suite-timeout accounting');
    assert(/case 'pass-slow'/.test(sources.fake), 'suite-timeout test must use a deterministic slow-pass fake mode');
  },
];

let failed = 0;
for (const testCase of cases) {
  try { testCase(); }
  catch (error) {
    failed++;
    console.error(`FAIL ${testCase.name}: ${error.message}`);
  }
}

if (failed) {
  console.error(`\n${failed}/${cases.length} portable verification contracts failed`);
  process.exitCode = 1;
} else {
  console.log(`OK: ${cases.length}/${cases.length} portable verification contracts passed`);
}
