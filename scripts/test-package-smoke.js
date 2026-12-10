#!/usr/bin/env node
'use strict';

// Exercise the real packager on current tracked working-tree bytes. All writes
// (including Git's seed commit and both ZIP builds) stay in a temporary tree.
// No release upload, remote, model runner, or network request is involved.
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { assertSkillFolderLayout, parseZipEntries, sha256 } = require('./validate-provenance');
const { stalenessWindow } = require('./validate-registry');

const repoRoot = path.resolve(__dirname, '..');
const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-package-smoke-'));
const checkout = path.join(temporaryRoot, 'checkout');
const manifestPath = path.join(checkout, 'plugins/prompt-master/runtime-manifest.json');
const bundledManifest = 'references/runtime-manifest.json';
const today = '2026-12-10';
const env = { ...process.env, NO_LIVE_MODEL_CALLS: '1', PM_LOAD_TODAY: today };
// A caller's Git repository selection must not redirect writes out of the copy.
for (const key of Object.keys(env)) {
  if (/^GIT_(DIR|WORK_TREE|COMMON_DIR|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|CONFIG.*)$/i.test(key)) delete env[key];
}
env.GIT_CONFIG_NOSYSTEM = '1';
env.GIT_CONFIG_GLOBAL = path.join(temporaryRoot, 'empty-git-config');
fs.writeFileSync(env.GIT_CONFIG_GLOBAL, '');

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, env, encoding: 'utf8', windowsHide: true, timeout: 120000 });
  assert.equal(result.error, undefined, `${command}: ${result.error?.message}`);
  assert.equal(result.status, 0, `${command} ${args.join(' ')} failed:\n${result.stdout || ''}${result.stderr || ''}`);
  return result.stdout;
}

function git(root, args) {
  return run('git', ['-C', root, '-c', 'safe.directory=' + root.replace(/\\/g, '/'), '-c', 'core.hooksPath=' + path.join(temporaryRoot, 'no-hooks'), ...args], root);
}

function verifyArtifact(zipPath, manifest) {
  const bytes = fs.readFileSync(zipPath);
  const entries = parseZipEntries(bytes);
  // #149: claude.ai wants the skill folder as the ZIP root, named as the skill.
  const folder = path.posix.basename(manifest.root);
  assert.equal(folder, 'prompt-master', 'the skill folder in the ZIP must be prompt-master/');
  assert([...entries.keys()].every((name) => name.startsWith(`${folder}/`)), `every ZIP entry must start with ${folder}/, got: ${[...entries.keys()].join(', ')}`);
  assert(entries.has(`${folder}/SKILL.md`), `ZIP must hold ${folder}/SKILL.md`);
  assertSkillFolderLayout(entries, folder);
  const expected = [...manifest.files, bundledManifest].map((name) => `${folder}/${name}`).sort();
  assert.deepEqual([...entries.keys()].sort(), expected, 'ZIP must contain only the runtime files and the bundled allowlist');
  assert(entries.get(`${folder}/${bundledManifest}`).equals(fs.readFileSync(manifestPath)), 'bundled allowlist must be the plugin manifest bytes');
  for (const relative of manifest.files) {
    assert(entries.get(`${folder}/${relative}`).equals(fs.readFileSync(path.join(checkout, manifest.root, relative))), `${relative}: ZIP/source bytes differ`);
  }
  const digest = sha256(bytes);
  assert.equal(fs.readFileSync(`${zipPath}.sha256`, 'utf8'), `${digest}  ${path.basename(zipPath)}\n`, 'SHA-256 sidecar must describe the actual ZIP');
  // #149 follow-up: the .skill twin is the ZIP's own bytes under another name.
  const skillPath = zipPath.replace(/\.zip$/, '.skill');
  assert(fs.existsSync(skillPath), `the packager must write ${path.basename(skillPath)} next to the ZIP`);
  assert(fs.readFileSync(skillPath).equals(bytes), `${path.basename(skillPath)} must be byte for byte the ZIP`);
  assert.equal(fs.readFileSync(`${skillPath}.sha256`, 'utf8'), `${digest}  ${path.basename(skillPath)}\n`, 'SHA-256 sidecar must describe the actual .skill');
  return digest;
}

function load(skill, args) {
  return JSON.parse(run(process.execPath, [path.join(skill, 'references/scripts/pm-load.js'), ...args], skill));
}

function compareStandaloneLoaders(zipPath, manifest) {
  const full = path.join(checkout, manifest.root);
  const standalone = [zipPath, zipPath.replace(/\.zip$/, '.skill')].map((artifact) => {
    const destination = path.join(temporaryRoot, path.extname(artifact).slice(1));
    for (const [name, bytes] of parseZipEntries(fs.readFileSync(artifact))) {
      const file = path.join(destination, name);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, bytes, { flag: 'wx' });
    }
    const skill = path.join(destination, path.basename(full));
    assert(!fs.existsSync(path.resolve(skill, '../../runtime-manifest.json')), 'standalone fixture must have no parent plugin manifest');
    return skill;
  });
  function compare(args) {
    const baseline = load(full, args);
    assert.notEqual(baseline.status, 'error', JSON.stringify(baseline));
    for (const skill of standalone) {
      assert.deepEqual(load(skill, args), baseline, `${skill}: ${args.join(' ')} must match the full plugin`);
    }
    return baseline;
  }

  const facts = JSON.parse(fs.readFileSync(path.join(full, 'references/facts/openai.json'), 'utf8'));
  const index = JSON.parse(fs.readFileSync(path.join(full, 'references/facts/index.json'), 'utf8'));
  const policy = JSON.parse(fs.readFileSync(path.join(full, 'references/policy.json'), 'utf8'));
  const row = index.routing.find(({ alias }) => alias === 'codex');
  for (const id of [null, ...row.candidate_record_ids, ...row.capability_record_ids]) {
    const result = compare(id ? ['route', 'codex', '--record', id] : ['route', 'codex']);
    const record = facts.records.find((entry) => entry.id === (id || row.default_record_id));
    assert(record, `expected Codex fact missing: ${id || row.default_record_id}`);
    assert.equal(result.alias, 'codex');
    assert.equal(result.default, row.default_record_id);
    assert.deepEqual(result.candidates, row.candidate_record_ids);
    assert.deepEqual(result.capabilities, row.capability_record_ids);
    assert.equal(result.selected.id, record.id);
    assert.equal(result.selected.model_id, record.model_id);
    assert.equal(result.selected.surface, 'codex');
    const age = (Date.parse(today) - Date.parse(record.last_verified)) / 86400000;
    const window = stalenessWindow(policy.staleness, record);
    assert.deepEqual(result.staleness, {
      last_verified: record.last_verified, age_days: age, window_days: window,
      verdict: window === null ? 'unbounded' : age > window ? 'stale' : 'fresh',
    });
  }

  const file = 'references/templates.md';
  const heading = 'Agentic Prompt Fragments';
  const section = compare(['section', file, heading]);
  assert.equal(section.file, file);
  assert.equal(section.heading, heading);
  assert.match(section.text, /^## Agentic Prompt Fragments\r?\n\s*\S/);
  assert.equal(section.bytes, Buffer.byteLength(section.text));
  const source = fs.readFileSync(path.join(full, file), 'utf8');
  const start = source.search(/^## Agentic Prompt Fragments\r?$/m);
  const end = source.indexOf('\n## Template P — Multi-Agent Developer Message', start);
  assert(start >= 0 && end > start, 'expected the fragments section before Template P');
  assert.equal(section.text, source.slice(start, end), 'section text must match exactly through the line before Template P');

  for (const skill of standalone) {
    const unlisted = 'references/package-smoke-unlisted.md';
    fs.writeFileSync(path.join(skill, unlisted), `## ${heading}\nUnlisted content\n`, { flag: 'wx' });
    const denied = load(skill, ['section', unlisted, heading]);
    assert.equal(denied.status, 'error');
    assert.match(denied.reason, /not listed in the runtime manifest/);
  }
}

try {
  fs.mkdirSync(checkout);
  const tracked = git(repoRoot, ['ls-files', '-z']).split('\0').filter(Boolean);
  assert(tracked.includes('scripts/package-skill.ps1'), 'packager must be tracked');
  for (const relative of tracked) {
    const source = path.resolve(repoRoot, relative);
    const destination = path.resolve(checkout, relative);
    assert(destination.startsWith(checkout + path.sep), `unsafe tracked path: ${relative}`);
    if (!fs.existsSync(source)) continue; // Preserve working-tree deletions.
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(source, destination);
  }
  git(checkout, ['init', '--quiet']);
  git(checkout, ['config', 'core.autocrlf', 'false']);
  git(checkout, ['config', 'core.safecrlf', 'false']);
  git(checkout, ['add', '--force', '.']);
  git(checkout, ['-c', 'user.name=Package Smoke', '-c', 'user.email=package-smoke@prompt-master.invalid', 'commit', '--quiet', '--no-gpg-sign', '-m', 'Temporary package smoke input']);

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const plugin = JSON.parse(fs.readFileSync(path.join(checkout, 'plugins/prompt-master/.claude-plugin/plugin.json'), 'utf8'));
  const zipPath = path.join(checkout, 'dist', `prompt-master-${plugin.version}.zip`);
  const build = () => run('pwsh', ['-NoProfile', '-NonInteractive', '-File', path.join(checkout, 'scripts/package-skill.ps1')], checkout);
  build();
  const firstDigest = verifyArtifact(zipPath, manifest);
  // Source mtimes change between builds so deterministic output cannot rely on
  // a conveniently unchanged filesystem timestamp.
  for (const relative of manifest.files) fs.utimesSync(path.join(checkout, manifest.root, relative), new Date('2020-01-02T03:04:05Z'), new Date('2020-01-02T03:04:05Z'));
  fs.utimesSync(manifestPath, new Date('2020-01-02T03:04:05Z'), new Date('2020-01-02T03:04:05Z'));
  build();
  assert.equal(verifyArtifact(zipPath, manifest), firstDigest, 'repeated ZIP builds must have the same digest');
  compareStandaloneLoaders(zipPath, manifest);
  assert.equal(git(checkout, ['status', '--porcelain=v1', '--untracked-files=all']).trim(), '', 'packaging must not alter source files');
  console.log(`OK: package smoke entries=${manifest.files.length + 1}; inventory, bytes, sidecars, reproducible builds and isolated ZIP/.skill loader parity verified`);
} catch (error) {
  console.error(`FAIL package smoke: ${error.message}`);
  process.exitCode = 1;
} finally {
  assert(path.dirname(temporaryRoot) === path.resolve(os.tmpdir()) && path.basename(temporaryRoot).startsWith('pm-package-smoke-'), 'refusing cleanup outside the owned temporary directory');
  fs.rmSync(temporaryRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
