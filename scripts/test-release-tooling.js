#!/usr/bin/env node
'use strict';

// Acceptance tests for RC-1: "release state is derived from files and from the
// working tree instead of from git".
//
// Every test here is RED on 2f93fc5 by construction. They describe the release
// procedure the fix must implement (docs/PLAN_review-fixes_2026-09-06.md §3.1),
// not the one that exists:
//
//   T-01 [F01] a release tag points at the commit whose tree carries its version
//   T-02 [F01] the tagging step refuses dirty inputs, version disagreement, a duplicate tag
//   T-03 [F10] one list of version files: bump writes all of them, lint compares all of them
//   T-04 [F11] a linked worktree checked out at a tag still resolves the tag
//   T-05 [F11] an unreadable .git is an error, never "the release is tagged"
//   T-06 [F02] -Upload refuses when the packaged bytes are not the tag's bytes
//   G-01       every JSON file carrying the version is owned by VERSION_FILES
//   G-02       no release script parses git's ref files by hand
//
// Nothing here touches the repository it is run from. Each case builds its own
// git repository under os.tmpdir() from tracked files plus declared runtime
// files (so an uncommitted addition is exercised), and every temporary tree is removed
// again at the end. The real Claude CLI is never involved; `gh` is a PATH shim
// that records its argv, in the style of scripts/test-run-golden-safe.js.
//
// A missing pwsh is reported as a failure, never as a skip: a skipped test is a
// hole in the gate (v1.42 RC-3).
//
//   node scripts/test-release-tooling.js                 all eight tests
//   node scripts/test-release-tooling.js --only T-04      one of them, whole
//   node scripts/test-release-tooling.js --only T-04,G-01 two of them
//
// --only exists for the mutation harness: one mutation reverts one defect, and
// re-running the seven tests that defect does not touch is what pushed the
// strict gate past its CI budget. It narrows which tests run and nothing else --
// each test builds and asserts its own controls inside its own function, so a
// selected test is exactly as strict as it is in a whole-file run.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { EXPECTED_ROOT, validateRuntimeInventory } = require('./validate-runtime-inventory');
const { parseZipEntries } = require('./validate-provenance');

const repoRoot = path.join(__dirname, '..');
const TMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-release-tooling-'));
const SIGN_PRINCIPAL = 'release-test@prompt-master.invalid';

const VERSION_RX = /"version"\s*:\s*"(\d+\.\d+\.\d+)"/;
const CLAUDE_PLUGIN_JSON = 'plugins/prompt-master/.claude-plugin/plugin.json';
const CODEX_PLUGIN_JSON = 'plugins/prompt-master/.codex-plugin/plugin.json';
const MARKETPLACE_JSON = '.claude-plugin/marketplace.json';
const CHANGELOG = 'CHANGELOG.md';

// ---------------------------------------------------------------------------
// process helpers
// ---------------------------------------------------------------------------

function run(exe, args, options = {}) {
  const res = spawnSync(exe, args, {
    encoding: 'utf8',
    timeout: options.timeout || 120000,
    cwd: options.cwd,
    env: options.env || process.env,
    windowsHide: true,
  });
  return {
    status: res.status,
    stdout: res.stdout || '',
    stderr: res.stderr || '',
    combined: `${res.stdout || ''}${res.stderr || ''}`,
    error: res.error || null,
  };
}

function trim(text, limit = 200) {
  const flat = String(text).replace(/\s+/g, ' ').trim();
  return flat.length > limit ? `${flat.slice(0, limit)}…` : flat;
}

// Resolve an absolute executable. `probeArgs === null` means "take the first
// existing file", which is right for tools without a zero-exit version flag.
function findExecutable(name, probeArgs) {
  const isWin = process.platform === 'win32';
  const exts = isWin ? ['.exe', '.cmd', '.bat', ''] : [''];
  const candidates = [];
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    if (!dir) continue;
    for (const ext of exts) {
      const candidate = path.join(dir, name + ext);
      try {
        if (fs.statSync(candidate).isFile()) candidates.push(candidate);
      } catch (_) { /* not on this PATH entry */ }
    }
  }
  candidates.push(name); // last resort: let the OS resolve it (app execution aliases)
  for (const candidate of candidates) {
    if (probeArgs === null) return candidate;
    const probe = run(candidate, probeArgs, { timeout: 30000 });
    if (!probe.error && probe.status === 0) return candidate;
  }
  return null;
}

const GIT = findExecutable('git', ['--version']);
const PWSH = findExecutable('pwsh', ['-NoProfile', '-NonInteractive', '-Command', 'exit 0']);
const SSH_KEYGEN = findExecutable('ssh-keygen', null);

function requirePwsh() {
  if (!PWSH) throw new Error('pwsh not available');
}

function git(cwd, args, options = {}) {
  if (!GIT) throw new Error('git not available');
  return run(GIT, ['-C', cwd, ...args], options);
}

function mustGit(cwd, args, options = {}) {
  const res = git(cwd, args, options);
  if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${trim(res.combined)}`);
  return res;
}

function revParse(cwd, rev) {
  const res = git(cwd, ['rev-parse', rev]);
  return res.status === 0 ? res.stdout.trim() : null;
}

function tagList(cwd) {
  const res = git(cwd, ['tag', '--list']);
  return res.status === 0 ? res.stdout.split(/\r?\n/).filter(Boolean) : [];
}

function pwshScript(repo, script, args = [], env) {
  requirePwsh();
  const file = path.join(repo, script);
  // pwsh answers a missing -File with exit 64 and a usage banner. Left alone
  // that reads as "the script refused", which would turn an absent release step
  // into a green test.
  if (!fs.existsSync(file)) {
    throw new Error(`${script} does not exist in the checkout under test (plan §3.1)`);
  }
  return run(PWSH, ['-NoProfile', '-NonInteractive', '-File', file, ...args], { cwd: repo, env });
}

// A refusal is an exit code the script chose, not pwsh complaining about how it
// was invoked.
function refused(res) {
  return res.status !== 0 && !/Usage:\s*pwsh/i.test(res.combined);
}

// ---------------------------------------------------------------------------
// filesystem helpers
// ---------------------------------------------------------------------------

function chmodTree(target) {
  let stat;
  try { stat = fs.lstatSync(target); } catch (_) { return; }
  try { fs.chmodSync(target, 0o666); } catch (_) { /* best effort */ }
  if (stat.isDirectory()) {
    let entries = [];
    try { entries = fs.readdirSync(target); } catch (_) { return; }
    for (const entry of entries) chmodTree(path.join(target, entry));
  }
}

// git object files are read-only; on Windows that makes a plain rm throw EPERM.
function rmrf(target) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      fs.rmSync(target, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
      return true;
    } catch (_) {
      chmodTree(target);
    }
  }
  return !fs.existsSync(target);
}

function readText(file) {
  return fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
}

function readPluginVersion(root) {
  const match = readText(path.join(root, CLAUDE_PLUGIN_JSON)).match(VERSION_RX);
  if (!match) throw new Error(`cannot read version from ${CLAUDE_PLUGIN_JSON} in ${root}`);
  return match[1];
}

function marketplaceVersion(root) {
  const doc = JSON.parse(readText(path.join(root, MARKETPLACE_JSON)));
  const entry = (doc.plugins || []).find((p) => p && p.name === 'prompt-master') || (doc.plugins || [])[0];
  return entry ? entry.version : null;
}

function changelogHeadingVersion(root) {
  return readText(path.join(root, CHANGELOG)).match(/^##\s*\[(\d+\.\d+\.\d+)\]/m)?.[1] || null;
}

function bumpPatch(version) {
  const [major, minor, patch] = version.split('.').map(Number);
  return `${major}.${minor}.${patch + 1}`;
}

// ---------------------------------------------------------------------------
// temporary repositories
// ---------------------------------------------------------------------------

function configureRepo(dir) {
  const settings = [
    ['user.name', 'Prompt Master Release Test'],
    ['user.email', SIGN_PRINCIPAL],
    ['commit.gpgsign', 'false'],
    ['tag.gpgSign', 'false'],
    ['core.autocrlf', 'false'],
    ['core.safecrlf', 'false'],
    ['gc.auto', '0'],
  ];
  for (const [key, value] of settings) mustGit(dir, ['config', key, value]);
}

let seedRepo = null;

// One seed repository holding the tracked files of the checkout under test as a
// single commit. Built from the working tree, not from `git show HEAD:`, so an
// uncommitted fix is what gets exercised.
function seed() {
  if (seedRepo) return seedRepo;
  const dir = path.join(TMP_ROOT, 'seed');
  fs.mkdirSync(dir, { recursive: true });
  const tracked = mustGit(repoRoot, ['ls-files', '-z']).stdout.split('\0').filter(Boolean);
  if (tracked.length < 50) throw new Error(`refusing to seed from only ${tracked.length} tracked files`);
  const runtime = validateRuntimeInventory();
  if (!runtime.ok) throw new Error(`cannot seed an invalid runtime: ${runtime.errors.join(' | ')}`);
  const inputs = new Set([...tracked, ...runtime.files.map((rel) => `${EXPECTED_ROOT}/${rel}`)]);
  for (const rel of inputs) {
    const src = path.join(repoRoot, rel);
    if (!fs.existsSync(src)) continue; // deleted in the working tree
    const dest = path.join(dir, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
  mustGit(dir, ['init', '--quiet', '-b', 'main']);
  configureRepo(dir);
  mustGit(dir, ['add', '--force', '.']);
  mustGit(dir, ['commit', '--quiet', '--no-gpg-sign', '-m', 'seed: tracked files of the checkout under test']);
  seedRepo = dir;
  return dir;
}

function cloneRepo(name) {
  const dest = path.join(TMP_ROOT, name);
  const res = run(GIT, ['clone', '--local', '--quiet', seed(), dest]);
  if (res.status !== 0) throw new Error(`clone into ${name} failed: ${trim(res.combined)}`);
  configureRepo(dest);
  return dest;
}

function commitAll(repo, message) {
  // -a stages tracked modifications only; the temporary repo has no untracked
  // files worth committing, and `git add -A` is never used in this repository.
  mustGit(repo, ['commit', '--quiet', '--no-gpg-sign', '-a', '-m', message]);
}

function enableSshSigning(repo) {
  if (!SSH_KEYGEN) throw new Error('ssh-keygen not available; the signed-tag path cannot be exercised');
  const keyDir = fs.mkdtempSync(path.join(TMP_ROOT, 'signing-'));
  const key = path.join(keyDir, 'key');
  const gen = run(SSH_KEYGEN, ['-t', 'ed25519', '-N', '', '-C', SIGN_PRINCIPAL, '-f', key]);
  if (gen.status !== 0) throw new Error(`ssh-keygen failed: ${trim(gen.combined)}`);
  const pub = readText(`${key}.pub`).trim();
  const allowed = path.join(keyDir, 'allowed_signers');
  fs.writeFileSync(allowed, `${SIGN_PRINCIPAL} ${pub}\n`);
  const forward = (value) => value.replace(/\\/g, '/');
  mustGit(repo, ['config', 'gpg.format', 'ssh']);
  mustGit(repo, ['config', 'user.signingkey', forward(`${key}.pub`)]);
  mustGit(repo, ['config', 'gpg.ssh.allowedSignersFile', forward(allowed)]);
  mustGit(repo, ['config', 'tag.gpgSign', 'true']);
  return key;
}

// A `gh` that never talks to GitHub: it appends its argv to a log and succeeds.
function makeGhShim() {
  const dir = fs.mkdtempSync(path.join(TMP_ROOT, 'gh-shim-'));
  const log = path.join(dir, 'gh-argv.log');
  fs.writeFileSync(path.join(dir, 'gh.cmd'), [
    '@echo off',
    '>>"%FAKE_GH_LOG%" echo %*',
    'exit /b 0',
    '',
  ].join('\r\n'));
  const posix = path.join(dir, 'gh');
  fs.writeFileSync(posix, ['#!/bin/sh', 'printf "%s\\n" "$*" >> "$FAKE_GH_LOG"', 'exit 0', ''].join('\n'));
  if (process.platform !== 'win32') fs.chmodSync(posix, 0o700);
  fs.writeFileSync(log, '');
  const env = {
    ...process.env,
    PATH: `${dir}${path.delimiter}${process.env.PATH || ''}`,
    Path: `${dir}${path.delimiter}${process.env.PATH || ''}`,
    FAKE_GH_LOG: log,
    GH_TOKEN: '',
    GH_NO_UPDATE_NOTIFIER: '1',
  };
  return {
    dir,
    log,
    env,
    calls: () => readText(log),
    reset: () => fs.writeFileSync(log, ''),
  };
}

function writeCorruptDistPair(root, version) {
  const distDir = path.join(root, 'dist');
  fs.mkdirSync(distDir, { recursive: true });
  const zipName = `prompt-master-${version}.zip`;
  fs.writeFileSync(path.join(distDir, zipName), 'these bytes are not the released archive\n');
  // A well-formed digest that belongs to a different build.
  fs.writeFileSync(path.join(distDir, `${zipName}.sha256`), `${'0'.repeat(64)}  ${zipName}\n`);
}

function nodeScript(root, script, options = {}) {
  return run(process.execPath, [path.join(root, script)], { cwd: options.cwd || root, env: options.env });
}

// ---------------------------------------------------------------------------
// assertions
// ---------------------------------------------------------------------------

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

// Independent sub-cases record their failures and are reported together, so one
// broken step never hides the state of the others.
function collector() {
  const failures = [];
  const check = (condition, message) => {
    if (!condition) failures.push(message);
    return Boolean(condition);
  };
  check.report = () => {
    if (failures.length) throw new Error(failures.join(' | '));
  };
  return check;
}

// ---------------------------------------------------------------------------
// tests
// ---------------------------------------------------------------------------

const tests = [
  {
    id: 'T-01',
    tags: '[F01][RC-1]',
    title: 'tag must point at the commit carrying its version',
    fn() {
      requirePwsh();
      const repo = cloneRepo('t01-release-tag');
      enableSshSigning(repo);
      const current = readPluginVersion(repo);
      const target = bumpPatch(current);

      const bump = pwshScript(repo, 'scripts/bump-version.ps1', [target]);
      assert(bump.status === 0, `bump-version.ps1 ${target} failed: ${trim(bump.combined)}`);
      commitAll(repo, `chore: bump to v${target}`);
      const head = revParse(repo, 'HEAD');

      const check = collector();
      const tagged = pwshScript(repo, 'scripts/release-tag.ps1', []);
      if (check(
        tagged.status === 0,
        `scripts/release-tag.ps1 must tag a committed bump to ${target} (exit ${tagged.status}): ${trim(tagged.combined)}`,
      )) {
        const tagCommit = revParse(repo, `v${target}^{commit}`);
        check(tagCommit === head, `v${target} must point at the bump commit ${head}, points at ${tagCommit}`);
        for (const file of [CLAUDE_PLUGIN_JSON, CODEX_PLUGIN_JSON, MARKETPLACE_JSON]) {
          const show = git(repo, ['show', `v${target}:${file}`]);
          if (check(show.status === 0, `cannot read ${file} out of the tree of v${target}: ${trim(show.combined)}`)) {
            check(
              show.stdout.includes(`"${target}"`),
              `${file} in the tree of v${target} does not carry ${target}`,
            );
          }
        }
      }

      // The flag that made a tag possible before the commit must be gone.
      const flagRepo = cloneRepo('t01-bump-tag-flag');
      enableSshSigning(flagRepo);
      const withTag = pwshScript(flagRepo, 'scripts/bump-version.ps1', [target, '-Tag']);
      check(withTag.status !== 0, 'bump-version.ps1 must reject -Tag: tagging is release-tag.ps1\'s job');
      check(
        /release-tag\.ps1/.test(withTag.combined),
        `the -Tag refusal must name release-tag.ps1, got: ${trim(withTag.combined)}`,
      );
      check(
        tagList(flagRepo).length === 0,
        `bump-version.ps1 -Tag must create no tag, found: ${tagList(flagRepo).join(', ')}`,
      );
      check.report();
    },
  },

  {
    id: 'T-02',
    tags: '[F01][RC-1]',
    title: 'tagging refuses dirty inputs, a version disagreement and an existing tag',
    fn() {
      requirePwsh();
      const check = collector();

      // (a) a release input file is dirty
      const dirty = cloneRepo('t02a-dirty-input');
      const targetA = bumpPatch(readPluginVersion(dirty));
      assert(pwshScript(dirty, 'scripts/bump-version.ps1', [targetA]).status === 0, 'bump failed in the dirty case');
      commitAll(dirty, `chore: bump to v${targetA}`);
      fs.appendFileSync(path.join(dirty, CHANGELOG), '\nan uncommitted release note\n');
      const dirtyRun = pwshScript(dirty, 'scripts/release-tag.ps1', []);
      check(refused(dirtyRun), `release-tag.ps1 must refuse a dirty release input (exit ${dirtyRun.status}): ${trim(dirtyRun.combined)}`);
      check(tagList(dirty).length === 0, `no tag may exist after refusal, found: ${tagList(dirty).join(', ')}`);

      // (b) committed versions disagree with the requested tag
      const mismatch = cloneRepo('t02b-version-mismatch');
      const targetB = bumpPatch(readPluginVersion(mismatch));
      assert(pwshScript(mismatch, 'scripts/bump-version.ps1', [targetB]).status === 0, 'bump failed in the mismatch case');
      commitAll(mismatch, `chore: bump to v${targetB}`);
      const requested = '9.99.0';
      const mismatchRun = pwshScript(mismatch, 'scripts/release-tag.ps1', ['-Version', requested]);
      check(
        refused(mismatchRun),
        `release-tag.ps1 -Version ${requested} must refuse a tree committed at ${targetB} (exit ${mismatchRun.status}): ${trim(mismatchRun.combined)}`,
      );
      check(
        !tagList(mismatch).includes(`v${requested}`),
        `v${requested} must not exist, tags: ${tagList(mismatch).join(', ')}`,
      );

      // (c) the tag already exists
      const existing = cloneRepo('t02c-existing-tag');
      const targetC = bumpPatch(readPluginVersion(existing));
      assert(pwshScript(existing, 'scripts/bump-version.ps1', [targetC]).status === 0, 'bump failed in the existing-tag case');
      commitAll(existing, `chore: bump to v${targetC}`);
      mustGit(existing, ['tag', '-a', `v${targetC}`, '-m', `v${targetC}`]);
      const before = revParse(existing, `v${targetC}`);
      const existingRun = pwshScript(existing, 'scripts/release-tag.ps1', []);
      check(
        refused(existingRun),
        `release-tag.ps1 must refuse to re-tag an existing v${targetC} (exit ${existingRun.status}): ${trim(existingRun.combined)}`,
      );
      check(revParse(existing, `v${targetC}`) === before, `v${targetC} must be left untouched`);
      check(tagList(existing).length === 1, `exactly one tag must exist, found: ${tagList(existing).join(', ')}`);
      check.report();
    },
  },

  {
    id: 'T-03',
    tags: '[F10][RC-1]',
    title: 'one list of version files: bump writes all of them, lint compares all of them',
    fn() {
      requirePwsh();
      const repo = cloneRepo('t03-version-files');
      const current = readPluginVersion(repo);
      const target = bumpPatch(current);
      const bump = pwshScript(repo, 'scripts/bump-version.ps1', [target]);
      assert(bump.status === 0, `bump-version.ps1 ${target} failed: ${trim(bump.combined)}`);

      const check = collector();
      check(readPluginVersion(repo) === target, `${CLAUDE_PLUGIN_JSON} was not bumped to ${target}`);
      const codex = readText(path.join(repo, CODEX_PLUGIN_JSON)).match(VERSION_RX)?.[1];
      check(codex === target, `${CODEX_PLUGIN_JSON} carries ${codex}, expected ${target}`);
      const market = marketplaceVersion(repo);
      check(market === target, `${MARKETPLACE_JSON} plugin entry carries ${market}, expected ${target}`);
      const heading = changelogHeadingVersion(repo);
      check(heading === target, `CHANGELOG top heading is [${heading}], expected [${target}]`);

      // A control: an untouched checkout must lint clean, so the failure below is
      // attributable to the marketplace copy and to nothing else.
      const control = cloneRepo('t03-lint-control');
      const controlLint = nodeScript(control, 'scripts/lint.js');
      check(controlLint.status === 0, `control: lint.js must pass on an untouched checkout: ${trim(controlLint.combined)}`);

      const drifted = cloneRepo('t03-lint-drift');
      const driftedVersion = readPluginVersion(drifted);
      const marketFile = path.join(drifted, MARKETPLACE_JSON);
      fs.writeFileSync(
        marketFile,
        readText(marketFile).replace(`"version": "${driftedVersion}"`, '"version": "9.99.0"'),
      );
      assert(marketplaceVersion(drifted) === '9.99.0', 'fixture setup: marketplace version was not changed');
      const driftLint = nodeScript(drifted, 'scripts/lint.js');
      check(
        driftLint.status !== 0,
        `lint.js must fail when ${MARKETPLACE_JSON} lags plugin.json (exit ${driftLint.status})`,
      );
      check(
        /marketplace/i.test(driftLint.combined),
        `the lint error must name marketplace.json, got: ${trim(driftLint.combined)}`,
      );
      check.report();
    },
  },

  {
    id: 'T-04',
    tags: '[F11][RC-1]',
    title: 'a corrupted dist pair is an error in a linked worktree checked out at the tag',
    fn() {
      const repo = cloneRepo('t04-worktree');
      const version = readPluginVersion(repo);
      mustGit(repo, ['tag', '-a', `v${version}`, '-m', `v${version}`]);

      const check = collector();

      // Control: with .git as a directory the checksum error already fires.
      writeCorruptDistPair(repo, version);
      const controlLint = nodeScript(repo, 'scripts/lint.js');
      check(controlLint.status !== 0, `control: lint.js must fail on a corrupted dist pair: ${trim(controlLint.combined)}`);
      check(
        /does not match its sidecar/.test(controlLint.combined),
        `control: the checksum mismatch must be reported, got: ${trim(controlLint.combined)}`,
      );

      const worktree = path.join(TMP_ROOT, 't04-linked-worktree');
      mustGit(repo, ['worktree', 'add', '--quiet', '--detach', worktree, `v${version}`]);
      writeCorruptDistPair(worktree, version);
      const lint = nodeScript(worktree, 'scripts/lint.js');
      check(
        lint.status !== 0,
        `lint.js in a linked worktree at v${version} must fail on a corrupted dist pair (exit ${lint.status}): ${trim(lint.combined)}`,
      );
      check(
        /does not match its sidecar/.test(lint.combined),
        `the linked worktree must report the checksum mismatch, got: ${trim(lint.combined)}`,
      );
      check(
        !/has no git tag/.test(lint.combined),
        'a linked worktree checked out at the tag must not be told the version is untagged',
      );
      check.report();
    },
  },

  {
    id: 'T-05',
    tags: '[F11][RC-1]',
    title: 'an unreadable .git is an error, not "the release is tagged"',
    fn() {
      const repo = cloneRepo('t05-unreadable-git');
      const gitPath = path.join(repo, '.git');
      assert(rmrf(gitPath), 'fixture setup: could not remove .git from the temporary checkout');
      fs.writeFileSync(gitPath, 'gitdir: this is not a gitfile\n');

      const check = collector();
      const lint = nodeScript(repo, 'scripts/lint.js');
      check(
        lint.status !== 0,
        `lint.js must fail when git refuses to resolve tags (exit ${lint.status}): ${trim(lint.combined)}`,
      );
      check(!/^PASSED\s*$/m.test(lint.combined), 'lint.js must not pass with an unreadable .git');
      const resolveTag = /(cannot|could not|unable to)[^\n]*resolve[^\n]*tag|tag[^\n]*(cannot|could not|unable to)[^\n]*resolve/i;
      check(
        resolveTag.test(lint.combined),
        `the failure must say tags cannot be resolved, got: ${trim(lint.combined)}`,
      );
      check.report();
    },
  },

  {
    id: 'T-06',
    tags: '[F02][RC-1]',
    title: '-Upload refuses when the packaged bytes are not the tag\'s bytes',
    fn() {
      requirePwsh();
      const check = collector();
      const gh = makeGhShim();

      // Prove the shim really is what `gh` resolves to before trusting its log.
      const probe = run(PWSH, ['-NoProfile', '-NonInteractive', '-Command', 'gh --version'], { env: gh.env });
      assert(probe.status === 0, `fake gh probe failed: ${trim(probe.combined)}`);
      assert(/--version/.test(gh.calls()), 'fake gh was not on PATH for the probe; the log proves nothing');
      gh.reset();

      // Control: at the tag commit, with the tree untouched, the upload happens.
      const clean = cloneRepo('t06-control-clean');
      const cleanVersion = readPluginVersion(clean);
      mustGit(clean, ['tag', '-a', `v${cleanVersion}`, '-m', `v${cleanVersion}`]);
      const cleanRun = pwshScript(clean, 'scripts/package-skill.ps1', ['-Upload'], gh.env);
      check(
        cleanRun.status === 0,
        `control: -Upload at the tag commit must succeed (exit ${cleanRun.status}): ${trim(cleanRun.combined)}`,
      );
      const cleanUploads = gh.calls().split(/\r?\n/).filter((line) => /release\s+upload/.test(line));
      check(cleanUploads.length === 1, `control: exactly one release upload expected, got ${cleanUploads.length}`);
      // #149: the uploaded archive holds the skill folder prompt-master/ as its root.
      const cleanZip = path.join(clean, 'dist', `prompt-master-${cleanVersion}.zip`);
      if (fs.existsSync(cleanZip)) {
        const names = [...parseZipEntries(fs.readFileSync(cleanZip)).keys()];
        check(names.every((name) => name.startsWith('prompt-master/')), `control: every ZIP entry must start with prompt-master/, got: ${names.join(', ')}`);
        check(names.includes('prompt-master/SKILL.md'), `control: the ZIP must hold prompt-master/SKILL.md, got: ${names.join(', ')}`);
      } else check(false, `control: ${cleanZip} was not built`);
      // #149 follow-up: the .skill twin (the ZIP's bytes) and both sidecars ride
      // the same upload.
      const cleanSkill = cleanZip.replace(/\.zip$/, '.skill');
      check(fs.existsSync(cleanSkill) && fs.existsSync(cleanZip) && fs.readFileSync(cleanSkill).equals(fs.readFileSync(cleanZip)),
        `control: ${path.basename(cleanSkill)} must exist and equal the ZIP byte for byte`);
      // v1.79.2: the plugin package: plugin.json at the root, the skill under skills/prompt-master/;
      // v1.79.3: .claude-plugin/plugin.json too (claude.ai Upload plugin).
      const cleanPlugin = path.join(clean, 'dist', `prompt-master-${cleanVersion}-plugin.zip`);
      if (fs.existsSync(cleanPlugin)) {
        const pluginNames = [...parseZipEntries(fs.readFileSync(cleanPlugin)).keys()];
        const manifests = ['plugin.json', '.claude-plugin/plugin.json'];
        check(manifests.every((name) => pluginNames.includes(name)) && pluginNames.includes('skills/prompt-master/SKILL.md') &&
          pluginNames.every((name) => manifests.includes(name) || name.startsWith('skills/prompt-master/')),
          `control: the plugin ZIP must hold plugin.json, .claude-plugin/plugin.json and skills/prompt-master/, got: ${pluginNames.join(', ')}`);
      } else check(false, `control: ${cleanPlugin} was not built`);
      for (const asset of [`prompt-master-${cleanVersion}.zip`, `prompt-master-${cleanVersion}.zip.sha256`, `prompt-master-${cleanVersion}.skill`, `prompt-master-${cleanVersion}.skill.sha256`,
        `prompt-master-${cleanVersion}-plugin.zip`, `prompt-master-${cleanVersion}-plugin.zip.sha256`]) {
        check(cleanUploads.some((line) => line.includes(asset)), `control: the release upload must attach ${asset}, gh log: ${cleanUploads.join(' | ')}`);
      }
      gh.reset();

      // A runtime change committed after the tag: the tree is clean, the bytes
      // are not the tag's bytes, and HEAD is not the tag commit.
      const drifted = cloneRepo('t06-post-tag-change');
      const version = readPluginVersion(drifted);
      mustGit(drifted, ['tag', '-a', `v${version}`, '-m', `v${version}`]);
      const manifest = JSON.parse(readText(path.join(drifted, 'plugins/prompt-master/runtime-manifest.json')));
      const runtimeRel = (manifest.files || []).find((file) => file.endsWith('.md'));
      assert(runtimeRel, 'fixture setup: the runtime manifest lists no markdown file to modify');
      const runtimeFile = path.join(drifted, manifest.root, runtimeRel);
      fs.appendFileSync(runtimeFile, '\n<!-- committed after the tag, never released -->\n');
      commitAll(drifted, 'docs: change a runtime file after the tag, without bumping');
      assert(revParse(drifted, 'HEAD') !== revParse(drifted, `v${version}^{commit}`), 'fixture setup: HEAD still is the tag commit');

      const upload = pwshScript(drifted, 'scripts/package-skill.ps1', ['-Upload'], gh.env);
      const log = gh.calls();
      check(
        refused(upload),
        `-Upload must refuse: the ZIP holds bytes that v${version} never carried (exit ${upload.status}): ${trim(upload.combined)}`,
      );
      check(
        !/release\s+upload/.test(log),
        `nothing may be uploaded to v${version} after a post-tag runtime change, gh log: ${trim(log)}`,
      );
      check.report();
    },
  },

  {
    id: 'G-01',
    tags: '[F10][RC-1]',
    title: 'every JSON file carrying the plugin version is owned by VERSION_FILES',
    fn() {
      const statePath = path.join(repoRoot, 'scripts/lib/release-state.js');
      assert(
        fs.existsSync(statePath),
        'scripts/lib/release-state.js does not exist: the list of version files has no single owner (plan §3.1)',
      );
      let state;
      try {
        state = require(statePath);
      } catch (error) {
        throw new Error(`scripts/lib/release-state.js could not be loaded: ${error.message}`);
      }
      assert(
        Array.isArray(state.VERSION_FILES) && state.VERSION_FILES.length > 0,
        'scripts/lib/release-state.js must export a non-empty VERSION_FILES array',
      );
      const listed = new Set(state.VERSION_FILES.map((entry) => {
        const value = typeof entry === 'string' ? entry : (entry && (entry.path || entry.file)) || '';
        const normalized = path.isAbsolute(value) ? path.relative(repoRoot, value) : value;
        return normalized.replace(/\\/g, '/');
      }));

      for (const required of [CLAUDE_PLUGIN_JSON, CODEX_PLUGIN_JSON, MARKETPLACE_JSON, CHANGELOG]) {
        assert(listed.has(required), `VERSION_FILES must list ${required}, has: ${[...listed].join(', ')}`);
      }

      // docs/ and tests/ hold historical records (loop-state files, release
      // evidence, fixtures) that legitimately quote an old version; they are not
      // release inputs. Everything shipped is in scope.
      const skipDirs = new Set(['.git', 'node_modules', 'dist', 'docs', 'tests', 'assets']);
      const version = readPluginVersion(repoRoot);
      const carriesVersion = new RegExp(`"version"\\s*:\\s*"${version.replace(/\./g, '\\.')}"`);
      const carriers = [];
      (function walk(dir) {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const abs = path.join(dir, entry.name);
          const rel = path.relative(repoRoot, abs).replace(/\\/g, '/');
          if (entry.isDirectory()) {
            if (skipDirs.has(entry.name) || skipDirs.has(rel)) continue;
            walk(abs);
          } else if (entry.isFile() && entry.name.endsWith('.json')) {
            if (carriesVersion.test(fs.readFileSync(abs, 'utf8'))) carriers.push(rel);
          }
        }
      })(repoRoot);

      const orphans = carriers.filter((file) => !listed.has(file));
      assert(
        orphans.length === 0,
        `JSON files carry version ${version} but are not owned by VERSION_FILES: ${orphans.join(', ')}`,
      );
    },
  },

  {
    id: 'G-02',
    tags: '[F11][RC-1]',
    title: 'no release script parses git\'s ref files by hand',
    fn() {
      // Patterns are assembled from fragments so this file never contains the
      // literal it forbids; it is excluded from the scan as well, because a test
      // fixture is not release tooling.
      const patterns = [
        { label: `.git${'/'}refs`, rx: /\.git[\\/]refs/ },
        { label: `packed${'-'}refs`, rx: new RegExp(`packed${'-'}refs`) },
      ];
      const self = path.join(repoRoot, 'scripts/test-release-tooling.js');
      const offenders = [];
      (function walk(dir) {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const abs = path.join(dir, entry.name);
          if (entry.isDirectory()) { walk(abs); continue; }
          if (!/\.(js|ps1|cjs|mjs)$/i.test(entry.name)) continue;
          if (path.resolve(abs) === path.resolve(self)) continue;
          const text = fs.readFileSync(abs, 'utf8');
          for (const pattern of patterns) {
            if (pattern.rx.test(text)) {
              offenders.push(`${path.relative(repoRoot, abs).replace(/\\/g, '/')} (${pattern.label})`);
            }
          }
        }
      })(path.join(repoRoot, 'scripts'));

      assert(
        offenders.length === 0,
        `git ref storage must be read through git, never by hand: ${offenders.join(', ')}`,
      );
    },
  },
];

// ---------------------------------------------------------------------------
// selection
// ---------------------------------------------------------------------------

// A usage error is reported as one line, without a stack, and still unwinds
// through the cleanup below.
function usageError(message) {
  return Object.assign(new Error(`${message}
${usage()}`), { usage: true });
}

function usage() {
  return `usage: node scripts/test-release-tooling.js [--only <id>[,<id>...]]  ids: ${tests.map((test) => test.id).join(', ')}`;
}

// Returns null when no selection was asked for (run everything), otherwise the
// requested ids. An id that names no test, a --only with nothing after it, an
// unrecognised argument and a selection that would run nothing are all errors:
// a run that quietly executes zero tests and exits 0 is the skip this suite
// refuses to have (v1.42 RC-3).
function parseSelection(argv) {
  const requested = [];
  let sawOnly = false;
  const take = (value) => {
    if (value === undefined) throw usageError('--only needs a comma-separated list of test ids');
    sawOnly = true;
    for (const part of String(value).split(',')) {
      const id = part.trim();
      if (id) requested.push(id);
    }
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--only') take(argv[++i]);
    else if (arg.startsWith('--only=')) take(arg.slice('--only='.length));
    else throw usageError(`unknown argument ${JSON.stringify(arg)}`);
  }
  if (!sawOnly) return null;
  const known = new Set(tests.map((test) => test.id));
  const unknown = requested.filter((id) => !known.has(id));
  if (unknown.length) throw usageError(`--only names no such test: ${unknown.join(', ')}`);
  if (requested.length === 0) throw usageError('--only selected no test at all');
  return [...new Set(requested)];
}

// ---------------------------------------------------------------------------
// runner
// ---------------------------------------------------------------------------

function main() {
  const started = Date.now();
  const only = parseSelection(process.argv.slice(2));
  const selected = only ? tests.filter((test) => only.includes(test.id)) : tests;
  if (selected.length === 0) throw usageError('the selection matched no test at all');

  console.log(`release tooling: node=${process.version} git=${GIT || '(missing)'} pwsh=${PWSH || '(missing)'} ssh-keygen=${SSH_KEYGEN || '(missing)'}`);
  // The mutation harness reads this line back: it is how a run proves the flag
  // was understood rather than ignored by an older copy of this file.
  if (only) console.log(`selection: --only ${only.join(',')} (${selected.length} of ${tests.length} tests)`);
  console.log(`temporary root: ${TMP_ROOT}`);

  let failed = 0;
  let ran = 0;
  for (const test of selected) {
    ran++;
    try {
      test.fn();
      console.log(`ok   ${test.id} ${test.tags} ${test.title}`);
    } catch (error) {
      failed++;
      console.error(`FAIL ${test.id} ${test.tags} ${error.message}`);
    }
  }
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  console.log('');
  if (ran !== selected.length || ran === 0) {
    console.error(`FAILED: ${ran} release tooling test(s) ran, ${selected.length} were selected (${seconds}s)`);
    return 1;
  }
  if (failed) {
    console.error(`FAILED: ${failed}/${selected.length} release tooling tests failed (${seconds}s)`);
    return 1;
  }
  console.log(`OK: ${ran}/${selected.length} release tooling tests passed (${seconds}s)`);
  return 0;
}

let exitCode = 1;
try {
  exitCode = main();
} catch (error) {
  console.error(`FAIL harness [RC-1] ${error && error.usage ? error.message : (error.stack || error.message)}`);
  exitCode = 1;
} finally {
  if (!rmrf(TMP_ROOT)) console.error(`WARN: could not fully remove ${TMP_ROOT}`);
}
process.exit(exitCode);
