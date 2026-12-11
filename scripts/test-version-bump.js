#!/usr/bin/env node
// Offline tests for scripts/check-version-bump.js: the pure decision, and the
// git path against a throwaway repository (tags, payload diff, facts excluded).

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { compare, decide, inspect } = require('./check-version-bump');
const { descriptionVersionError, gitExecutable } = require('./lib/release-state');

let failures = 0;
let passed = 0;
function check(name, fn) {
  try { fn(); passed += 1; console.log(`PASS ${name}`); }
  catch (error) { failures += 1; console.log(`FAIL ${name}: ${error.message}`); }
}
function assert(condition, message) { if (!condition) throw new Error(message); }

check('description opens with the release version (claude.ai card shows only it)', () => {
  assert(descriptionVersionError('v1.76.0. Generates prompts.', '1.76.0') === null, 'matching prefix must pass');
  assert(/must start with "v1\.76\.0\. "/.test(descriptionVersionError('Generates prompts.', '1.76.0') || ''), 'missing prefix must fail');
  assert(descriptionVersionError('v1.75.0. Generates prompts.', '1.76.0'), 'stale version must fail');
  assert(descriptionVersionError('v1.76.0 Generates prompts.', '1.76.0'), 'prefix without the period must fail');
});

// --- decision ---------------------------------------------------------------

check('compare is numeric, not lexical', () => {
  assert(compare('1.10.0', '1.9.0') > 0 && compare('1.62.0', '1.62.0') === 0 && compare('2.0.0', '10.0.0') < 0, 'wrong order');
});

check('payload unchanged: passes whatever the version', () => {
  assert(decide({ latestTag: 'v1.62.0', payloadChanged: false, version: '1.62.0', versionTagged: true }).ok, 'unchanged must pass');
});

check('payload changed, version already tagged: fails and says what to do', () => {
  const r = decide({ latestTag: 'v1.62.0', payloadChanged: true, version: '1.62.0', versionTagged: true });
  assert(!r.ok && /bump the version/.test(r.message), r.message);
});

check('payload changed, version not greater than the latest tag: fails', () => {
  const r = decide({ latestTag: 'v1.62.0', payloadChanged: true, version: '1.61.5', versionTagged: false });
  assert(!r.ok && /not greater/.test(r.message), r.message);
});

check('payload changed, new version: passes', () => {
  assert(decide({ latestTag: 'v1.62.0', payloadChanged: true, version: '1.63.0', versionTagged: false }).ok, 'new version must pass');
});

check('PR base already carries the same untagged version: fails (two PRs, one number)', () => {
  const r = decide({ latestTag: 'v1.0.0', payloadChanged: true, version: '1.1.0', versionTagged: false, base: { ref: 'origin/main', version: '1.1.0', payloadChanged: true } });
  assert(!r.ok && /not greater than the base/.test(r.message), r.message);
});

check('PR without payload change against its base: base version does not matter', () => {
  assert(decide({ latestTag: 'v1.0.0', payloadChanged: true, version: '1.1.0', versionTagged: false, base: { ref: 'origin/main', version: '1.1.0', payloadChanged: false } }).ok, 'docs-only PR on an unreleased main must pass');
});

check('no tag visible: skip, not pass-as-checked', () => {
  const r = decide({ latestTag: null, payloadChanged: true, version: '1.0.0', versionTagged: false });
  assert(r.ok && r.skip, 'must be a skip');
});

// --- git path ---------------------------------------------------------------

function git(dir, ...args) {
  const r = spawnSync(gitExecutable(), ['-C', dir, ...args], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.error ? r.error.message : r.stderr}`);
  return r.stdout;
}
function write(dir, rel, text) {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, rel), text);
}
function setVersion(dir, v) {
  write(dir, 'plugins/prompt-master/.claude-plugin/plugin.json', JSON.stringify({ name: 'prompt-master', version: v }));
  write(dir, 'plugins/prompt-master/.codex-plugin/plugin.json', JSON.stringify({ name: 'prompt-master', version: v }));
  write(dir, 'packaging/openai-plugin/plugin.json', JSON.stringify({ name: 'prompt-master', version: v }));
  write(dir, '.claude-plugin/marketplace.json', JSON.stringify({ plugins: [{ name: 'prompt-master', version: v }] }));
  write(dir, 'CHANGELOG.md', `# Changelog\n\n## [${v}] - 2026-12-08\n\n- x\n`);
}
function commit(dir, message) {
  git(dir, 'add', '-A');
  git(dir, '-c', 'user.name=t', '-c', 'user.email=t@t.invalid', 'commit', '-q', '-m', message);
}

const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-version-bump-'));
const skill = 'plugins/prompt-master/skills/prompt-master';
try {
  git(repo, 'init', '-q');
  setVersion(repo, '1.9.0');
  write(repo, `${skill}/SKILL.md`, 'v1\n');
  write(repo, `${skill}/references/facts/x.json`, '{"d":1}\n');
  write(repo, 'plugins/prompt-master/runtime-manifest.json', '{}\n');
  commit(repo, 'release 1.9.0');
  git(repo, 'tag', 'v1.9.0');
  setVersion(repo, '1.10.0');
  commit(repo, 'release 1.10.0');
  git(repo, 'tag', 'v1.10.0');

  check('git: latest tag by semver (v1.10.0 after v1.9.0), nothing changed -> ok', () => {
    const r = inspect(repo);
    assert(r.ok && !r.skip && /unchanged since v1\.10\.0/.test(r.message), r.message);
  });

  check('git: a facts-only change does not require a bump', () => {
    write(repo, `${skill}/references/facts/x.json`, '{"d":2}\n');
    commit(repo, 'registry refresh');
    const r = inspect(repo);
    assert(r.ok && /unchanged/.test(r.message), r.message);
  });

  check('git: a skill change without a bump fails', () => {
    write(repo, `${skill}/SKILL.md`, 'v2\n');
    commit(repo, 'feature without bump');
    const r = inspect(repo);
    assert(!r.ok && /already tagged/.test(r.message), r.message);
  });

  check('git: the same change with the next version passes', () => {
    setVersion(repo, '1.11.0');
    commit(repo, 'bump in the feature PR');
    const r = inspect(repo);
    assert(r.ok && /1\.11\.0 is new/.test(r.message), r.message);
  });

  check('git: second PR with the same untagged number fails against its base, passes with the next one', () => {
    // main: v1.11.0 merged, not tagged yet. A branch from it changes the skill again.
    git(repo, 'branch', 'base-main');
    write(repo, `${skill}/SKILL.md`, 'v3\n');
    commit(repo, 'second feature, same number');
    const same = inspect(repo, 'base-main');
    assert(!same.ok && /not greater than the base's 1\.11\.0/.test(same.message), same.message);
    setVersion(repo, '1.12.0');
    commit(repo, 'next number');
    const next = inspect(repo, 'base-main');
    assert(next.ok, next.message);
  });

  check('git: a base without a carrier added later still yields its version (PR 186)', () => {
    // main before packaging/openai-plugin/plugin.json existed; the PR branches from it and adds it.
    git(repo, 'checkout', '-q', '-b', 'old-base');
    fs.rmSync(path.join(repo, 'packaging'), { recursive: true, force: true });
    commit(repo, 'base before the new carrier');
    git(repo, 'checkout', '-q', '-b', 'adds-carrier');
    setVersion(repo, '1.13.0');
    write(repo, `${skill}/SKILL.md`, 'v4\n');
    commit(repo, 'feature that adds the carrier');
    const r = inspect(repo, 'old-base');
    assert(r.ok, r.message);
  });
} finally {
  fs.rmSync(repo, { recursive: true, force: true });
}

console.log(`\n${passed} passed, ${failures} failed`);
process.exitCode = failures ? 1 : 0;
