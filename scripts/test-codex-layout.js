#!/usr/bin/env node
// Deterministic Codex discovery/layout validation. Local files only; no CLI/model/network.

'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { validateRuntimeInventory } = require('./validate-runtime-inventory');
const { SKILL_BODY_BUDGET_BYTES, measureSkillBodyBytes, validateSkillBodyBudget } = require('./lib/skill-body-budget');

const defaultRepoRoot = path.join(__dirname, '..');
const REPO_ENTRY = '.agents/skills/prompt-master';
const REPO_LOCATOR = '.agents/skills/prompt-master/SKILL.md';
const CHATGPT_DESCRIPTION_MAX = 500;
const PLUGIN_ROOT = 'plugins/prompt-master';
const PLUGIN_SKILL = 'plugins/prompt-master/skills/prompt-master';
const CODEX_MANIFEST = 'plugins/prompt-master/.codex-plugin/plugin.json';
// Root manifest of the ChatGPT/Codex plugin ZIP (Plugin Creator upload, v1.79.2).
const OPENAI_PLUGIN_MANIFEST = 'packaging/openai-plugin/plugin.json';
// v1.79.3: shipped as .claude-plugin/plugin.json in the plugin ZIP (claude.ai Upload plugin).
const CLAUDE_PLUGIN_MANIFEST = 'plugins/prompt-master/.claude-plugin/plugin.json';
const AGENT_PLUGINS_SCHEMA = 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json';
// developers.openai.com/plugins/deploy/submission, Listing metadata: displayName
// and shortDescription at most 30 characters.
const OPENAI_LISTING_TEXT_MAX = 30;
const SHARED_MANIFEST_FIELDS = ['name', 'version', 'description', 'author', 'homepage', 'repository', 'license', 'keywords'];
const RUNTIME_MANIFEST = 'plugins/prompt-master/runtime-manifest.json';
const PACKAGE_SCRIPT = 'scripts/package-skill.ps1';
const TRIGGER_VERBS = ['write', 'fix', 'improve', 'adapt', 'break down', 'analyze', 'simplify', 'split'];
const MEMORY_FILES = ['CLAUDE.md', 'AGENTS.md', 'CURSOR.md', '.cursor/rules', '.claude/rules/*'];

function normalize(value) {
  return value.replace(/\\/g, '/');
}

function relative(root, value) {
  return normalize(path.relative(root, value)) || '.';
}

function readJson(file, label, errors) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  } catch (error) {
    errors.push(`${label}: ${error.message}`);
    return null;
  }
}

function parseFrontmatter(text, errors) {
  const match = text.replace(/^\uFEFF/, '').match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) {
    errors.push('SKILL.md: missing leading YAML frontmatter block');
    return {};
  }
  const fields = {};
  for (const line of match[1].split(/\r?\n/)) {
    if (!line.trim() || /^\s/.test(line)) continue;
    const field = line.match(/^([A-Za-z][A-Za-z0-9_-]*):\s*(.*?)\s*$/);
    if (field) fields[field[1]] = field[2].replace(/^(['"])([\s\S]*)\1$/, '$2');
  }
  return fields;
}

function validateCodexSkill(skillDir, errors) {
  const skillFile = path.join(skillDir, 'SKILL.md');
  if (!fs.existsSync(skillFile) || !fs.statSync(skillFile).isFile()) {
    errors.push('Codex skill: SKILL.md is missing');
    return;
  }
  const fields = parseFrontmatter(fs.readFileSync(skillFile, 'utf8'), errors);
  errors.push(...validateSkillBodyBudget(skillFile).errors);
  const fieldNames = Object.keys(fields).sort();
  if (JSON.stringify(fieldNames) !== JSON.stringify(['description', 'name'])) {
    errors.push(`Codex skill frontmatter: fields must be exactly name and description, got ${fieldNames.join(', ') || '(none)'}`);
  }
  if (!fields.name) errors.push("Codex skill frontmatter: required 'name' is missing");
  else {
    if (fields.name !== 'prompt-master') errors.push(`Codex skill frontmatter: name must be prompt-master, got ${fields.name}`);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(fields.name) || fields.name.length > 64) {
      errors.push('Codex skill frontmatter: name must be a lowercase hyphenated identifier of at most 64 characters');
    }
  }
  if (!fields.description) errors.push("Codex skill frontmatter: required 'description' is missing");
  else if (fields.description.length > 1024) errors.push('Codex skill frontmatter: description exceeds 1024 characters');
}

function validateLocator(repoRoot, errors) {
  const entry = path.join(repoRoot, REPO_ENTRY);
  const locator = path.join(repoRoot, REPO_LOCATOR);
  const canonicalFile = path.resolve(repoRoot, PLUGIN_SKILL, 'SKILL.md');
  let resolvedSkill = null;
  let entryStat;
  try { entryStat = fs.lstatSync(entry); }
  catch (error) {
    errors.push(`Codex repo discovery: locator directory is missing: ${error.message}`);
    return null;
  }
  if (!entryStat.isDirectory() || entryStat.isSymbolicLink()) {
    errors.push('Codex repo discovery: selected locator mode requires a real prompt-master directory; plain-text or symlink entries are forbidden');
    return null;
  }
  const entries = fs.readdirSync(entry, { withFileTypes: true });
  if (entries.length !== 1 || entries[0].name !== 'SKILL.md' || !entries[0].isFile()) {
    errors.push('Codex repo discovery: thin locator must contain only one regular SKILL.md and no copied runtime/references');
  }
  let text = '';
  try { text = fs.readFileSync(locator, 'utf8'); }
  catch (error) { errors.push(`Codex repo discovery locator: ${error.message}`); return null; }
  const locatorErrors = [];
  const fields = parseFrontmatter(text, locatorErrors);
  for (const error of locatorErrors) errors.push(`Codex repo discovery locator: ${error}`);
  if (fields.name !== 'prompt-master') errors.push('Codex repo discovery locator: name must be prompt-master');
  if (!fields.description) errors.push("Codex repo discovery locator: required 'description' is missing");
  const fieldNames = Object.keys(fields).sort();
  if (JSON.stringify(fieldNames) !== JSON.stringify(['description', 'name'])) {
    errors.push(`Codex repo discovery locator: frontmatter fields must be exactly name and description, got ${fieldNames.join(', ') || '(none)'}`);
  }
  const links = [...text.matchAll(/\[[^\]]+\]\(([^)]+\/SKILL\.md)\)/g)].map((match) => match[1]);
  if (links.length !== 1) {
    errors.push('Codex repo discovery locator: body must contain exactly one canonical SKILL.md link');
  } else {
    const candidate = path.resolve(path.dirname(locator), links[0]);
    if (!candidate.startsWith(`${repoRoot}${path.sep}`)) errors.push('Codex repo discovery locator: canonical link escapes repository root');
    if (candidate !== canonicalFile) {
      errors.push(`Codex repo discovery locator: link must target canonical SKILL.md, got ${relative(repoRoot, candidate)}`);
    }
    try {
      if (!fs.statSync(candidate).isFile()) throw new Error('target is not a file');
      resolvedSkill = candidate;
    } catch (_) { errors.push('Codex repo discovery locator: canonical SKILL.md link is broken'); }
  }
  if (!/load and follow the complete canonical instructions/i.test(text)) {
    errors.push('Codex repo discovery locator: body must instruct Codex to load the complete canonical instructions');
  }
  return resolvedSkill;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\function validateCodexManifest(repoRoot, errors) {');
}

function descriptionTokens(description) {
  const text = String(description || '');
  return {
    verbs: TRIGGER_VERBS.filter((verb) => new RegExp(`\\b${escapeRegExp(verb)}\\b`, 'i').test(text)),
    files: MEMORY_FILES.filter((name) => text.includes(name)),
  };
}

function validateDescriptionParity(repoRoot, errors) {
  const surfaces = [];
  for (const [label, file] of [
    ['canonical SKILL.md', path.join(repoRoot, PLUGIN_SKILL, 'SKILL.md')],
    ['Codex locator', path.join(repoRoot, REPO_LOCATOR)],
  ]) {
    let text = '';
    try { text = fs.readFileSync(file, 'utf8'); }
    catch (error) { errors.push(`Description parity: ${label} is unreadable: ${error.message}`); return; }
    const description = parseFrontmatter(text, []).description;
    if (!description) { errors.push(`Description parity: ${label} has no description to compare`); return; }
    // ChatGPT skills editor caps the description at 500 characters (owner's upload, 2026-12-09;
    // javiersaezhurtado.com/guia-ia/skills-chatgpt). Codex and the Agent Skills spec allow 1024.
    if ([...description].length > CHATGPT_DESCRIPTION_MAX) {
      errors.push(`Description length: ${label} description is ${[...description].length} characters, ChatGPT accepts at most ${CHATGPT_DESCRIPTION_MAX}`);
    }
    const tokens = descriptionTokens(description);
    const missingVerbs = TRIGGER_VERBS.filter((verb) => !tokens.verbs.includes(verb));
    const missingFiles = MEMORY_FILES.filter((name) => !tokens.files.includes(name));
    if (missingVerbs.length) errors.push(`Description parity: ${label} description is missing trigger verb(s): ${missingVerbs.join(', ')}`);
    if (missingFiles.length) errors.push(`Description parity: ${label} description is missing memory file(s): ${missingFiles.join(', ')}`);
    surfaces.push([label, tokens]);
  }
  const [[firstLabel, first], [secondLabel, second]] = surfaces;
  for (const key of ['verbs', 'files']) {
    if (JSON.stringify(first[key]) !== JSON.stringify(second[key])) {
      errors.push(`Description parity: ${firstLabel} and ${secondLabel} descriptions disagree on ${key} (${first[key].join(', ') || '(none)'} vs ${second[key].join(', ') || '(none)'})`);
    }
  }
}

function validateCodexManifest(repoRoot, errors, pluginRoot = path.join(repoRoot, PLUGIN_ROOT)) {
  const file = path.join(pluginRoot, '.codex-plugin/plugin.json');
  const manifest = readJson(file, 'Codex plugin manifest', errors);
  if (!manifest) return;
  if (manifest.name !== 'prompt-master') errors.push('Codex plugin manifest: name must be prompt-master');
  if (typeof manifest.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(manifest.version)) {
    errors.push('Codex plugin manifest: version must be semantic X.Y.Z');
  }
  if (typeof manifest.description !== 'string' || !manifest.description.trim()) {
    errors.push('Codex plugin manifest: description is required');
  }
  if (manifest.skills !== './skills/') {
    errors.push("Codex plugin manifest: skills must be exactly './skills/'");
  } else {
    const root = path.resolve(pluginRoot);
    const resolved = path.resolve(root, manifest.skills);
    if (resolved !== path.resolve(root, 'skills') || !resolved.startsWith(`${root}${path.sep}`)) {
      errors.push('Codex plugin manifest: skills path escapes the plugin root');
    }
  }
}

// The plugin ZIP's manifest repeats the Codex manifest, so the two cannot drift:
// the shared fields and the whole interface must be equal, and the listing text
// must fit the 30-character limit in both.
function validateOpenAiPluginManifest(repoRoot, errors) {
  const codex = readJson(path.join(repoRoot, CODEX_MANIFEST), 'Codex plugin manifest', []);
  const portable = readJson(path.join(repoRoot, OPENAI_PLUGIN_MANIFEST), 'OpenAI plugin package manifest', errors);
  if (!codex || !portable) return;
  const label = `OpenAI plugin package manifest (${OPENAI_PLUGIN_MANIFEST})`;
  if (portable.$schema !== AGENT_PLUGINS_SCHEMA) errors.push(`${label}: $schema must be ${AGENT_PLUGINS_SCHEMA}`);
  for (const field of SHARED_MANIFEST_FIELDS) {
    if (JSON.stringify(portable[field]) !== JSON.stringify(codex[field])) errors.push(`${label}: ${field} differs from ${CODEX_MANIFEST}`);
  }
  const ui = portable.extensions && portable.extensions['com.openai'] && portable.extensions['com.openai'].interface;
  if (!ui || JSON.stringify(ui) !== JSON.stringify(codex.interface)) {
    errors.push(`${label}: extensions["com.openai"].interface must equal the interface of ${CODEX_MANIFEST}`);
  }
  for (const key of ['displayName', 'shortDescription']) {
    const value = ui && ui[key];
    if (typeof value !== 'string' || !value || [...value].length > OPENAI_LISTING_TEXT_MAX) {
      errors.push(`${label}: interface.${key} must be 1-${OPENAI_LISTING_TEXT_MAX} characters`);
    }
  }
}

// The plugin ZIP carries the Claude manifest too, so it is checked here like
// the other two rather than only when package-skill.ps1 runs.
function validateClaudePluginManifest(repoRoot, errors) {
  const claude = readJson(path.join(repoRoot, CLAUDE_PLUGIN_MANIFEST), 'Claude plugin manifest', errors);
  if (!claude) return;
  const label = `Claude plugin manifest (${CLAUDE_PLUGIN_MANIFEST})`;
  if (claude.name !== 'prompt-master') errors.push(`${label}: name must be prompt-master`);
  if (typeof claude.description !== 'string' || !claude.description.trim()) errors.push(`${label}: description must be a non-empty string`);
}

function runtimeFiles(repoRoot, errors) {
  const manifest = readJson(path.join(repoRoot, RUNTIME_MANIFEST), 'Runtime manifest', errors);
  if (!manifest || !Array.isArray(manifest.files) || manifest.root !== PLUGIN_SKILL) {
    if (manifest) errors.push(`Runtime manifest: root must be ${PLUGIN_SKILL} and files must be an array`);
    return [];
  }
  return manifest.files;
}

function hashTree(root, files, label, errors) {
  const hashes = {};
  for (const name of files) {
    const file = path.resolve(root, name);
    if (!file.startsWith(`${path.resolve(root)}${path.sep}`) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      errors.push(`${label}: runtime file missing or escaping root: ${name}`);
      continue;
    }
    hashes[name] = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  }
  return hashes;
}

function validatePackageSource(repoRoot, errors) {
  const file = path.join(repoRoot, PACKAGE_SCRIPT);
  let text = '';
  try { text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''); }
  catch (error) { errors.push(`Claude ZIP package source: ${error.message}`); return; }
  for (const [label, pattern] of [
    ['canonical skill tree', /\$skillDir\s*=\s*Join-Path \$repoRoot 'plugins\/prompt-master\/skills\/prompt-master'/],
    ['tracked runtime manifest', /\$runtimeManifest\s*=\s*Join-Path \$repoRoot 'plugins\/prompt-master\/runtime-manifest\.json'/],
    ['standalone loader manifest', /\$archiveSources\.Add\('references\/runtime-manifest\.json', \$runtimeManifest\)/],
    ['ZIP entries under the skill folder', /foreach \(\$relativePath in \$archiveSources\.Keys\) \{ \$skillEntries\.Add\("\$skillFolder\/\$relativePath",/],
    ['plugin ZIP entries under skills/', /foreach \(\$relativePath in \$archiveSources\.Keys\) \{\s*\$pluginSources\.Add\("skills\/\$skillFolder\/\$relativePath",/],
    ['plugin ZIP manifests', /\$pluginSources\s*=\s*\[ordered\]@\{ 'plugin\.json' = \$openaiManifest; '\.claude-plugin\/plugin\.json' = \$pluginJson \}/],
    ['ZIP/source byte hashing', /ComputeHash\(\$entryStream\)[\s\S]{0,300}ComputeHash\(\$sourceStream\)/],
    ['versioned artifact name', /\$zipName\s*=\s*"prompt-master-\$version\.zip"/],
    ['versioned .skill twin name', /\$skillName\s*=\s*"prompt-master-\$version\.skill"/],
    // v1.79.3: one plugin ZIP for claude.ai, ChatGPT and Codex (was -openai-plugin.zip).
    ['Claude manifest source', /\$pluginJson\s*=\s*Join-Path \$repoRoot 'plugins\/prompt-master\/\.claude-plugin\/plugin\.json'/],
    ['versioned plugin ZIP name', /\$pluginZipName\s*=\s*"prompt-master-\$version-plugin\.zip"/],
  ]) {
    if (!pattern.test(text)) errors.push(`Claude ZIP package source: missing ${label} contract`);
  }
  if (/codex\s+plugin\s+add/i.test(text)) errors.push('Claude ZIP package source: unsupported Codex install claim found');
}

function validateLayout(options = {}) {
  const repoRoot = path.resolve(options.repoRoot || defaultRepoRoot);
  const errors = [];
  const canonical = path.resolve(repoRoot, PLUGIN_SKILL);
  const locatorTarget = validateLocator(repoRoot, errors);

  validateCodexManifest(repoRoot, errors);
  validateOpenAiPluginManifest(repoRoot, errors);
  validateClaudePluginManifest(repoRoot, errors);
  validateCodexSkill(canonical, errors);
  validateDescriptionParity(repoRoot, errors);
  const files = runtimeFiles(repoRoot, errors);
  validatePackageSource(repoRoot, errors);
  if (files.length && fs.existsSync(canonical)) {
    const pluginHashes = hashTree(canonical, files, 'plugin runtime', errors);
    const zipSourceHashes = hashTree(path.resolve(repoRoot, PLUGIN_SKILL), files, 'Claude ZIP source', errors);
    if (locatorTarget) {
      const repoHashes = hashTree(path.dirname(locatorTarget), files, 'repo discovery runtime', errors);
      if (JSON.stringify(repoHashes) !== JSON.stringify(pluginHashes)) errors.push('Runtime parity: repo discovery hashes differ from plugin runtime');
    }
    if (JSON.stringify(zipSourceHashes) !== JSON.stringify(pluginHashes)) errors.push('Runtime parity: Claude ZIP source hashes differ from plugin runtime');
  }

  return { ok: errors.length === 0, errors, repoRoot, locatorTarget, canonical, files };
}

// Repository lint cannot attest to a cache modified after the release. Validate
// the explicit staged/source/cache directory instead, without invoking Codex.
function validateInstalledPlugin(pluginDirectory) {
  const pluginRoot = path.resolve(pluginDirectory);
  const skillDir = path.join(pluginRoot, 'skills/prompt-master');
  const errors = [];
  validateCodexManifest(defaultRepoRoot, errors, pluginRoot);
  validateCodexSkill(skillDir, errors);
  const inventory = validateRuntimeInventory({
    manifestFile: path.join(pluginRoot, 'runtime-manifest.json'),
    rootDir: skillDir,
  });
  errors.push(...inventory.errors);
  const budget = validateSkillBodyBudget(path.join(skillDir, 'SKILL.md'));
  return { ok: errors.length === 0, errors, pluginRoot, files: inventory.files, bodyBytes: budget.bodyBytes };
}

const FIXTURE_DESCRIPTION = 'Use when the user asks to write, fix, improve, adapt, break down, analyze, simplify, or split a prompt, or to create or improve an agent memory or context file (CLAUDE.md, AGENTS.md, CURSOR.md, .cursor/rules, .claude/rules/*).';

function makeFixture() {
  const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'prompt-master-codex-layout-'));
  const canonical = path.join(repoRoot, PLUGIN_SKILL);
  fs.mkdirSync(path.join(canonical, 'references'), { recursive: true });
  fs.mkdirSync(path.join(repoRoot, REPO_ENTRY), { recursive: true });
  fs.mkdirSync(path.join(repoRoot, 'plugins/prompt-master/.codex-plugin'), { recursive: true });
  fs.mkdirSync(path.join(repoRoot, 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(canonical, 'SKILL.md'), `---\nname: prompt-master\ndescription: ${FIXTURE_DESCRIPTION}\n---\n\nBody.\n`);
  fs.writeFileSync(path.join(canonical, 'references/test.md'), 'reference\n');
  fs.writeFileSync(path.join(repoRoot, RUNTIME_MANIFEST), `${JSON.stringify({
    schema_version: '1.0.0', root: PLUGIN_SKILL, files: ['SKILL.md', 'references/test.md'],
  }, null, 2)}\n`);
  const fixtureInterface = { displayName: 'Prompt Master', shortDescription: 'Write and refine AI prompts' };
  fs.writeFileSync(path.join(repoRoot, CODEX_MANIFEST), `${JSON.stringify({
    name: 'prompt-master', version: '1.34.0', description: 'Prompt skill.', skills: './skills/', interface: fixtureInterface,
  }, null, 2)}\n`);
  fs.mkdirSync(path.join(repoRoot, path.dirname(OPENAI_PLUGIN_MANIFEST)), { recursive: true });
  fs.writeFileSync(path.join(repoRoot, OPENAI_PLUGIN_MANIFEST), `${JSON.stringify({
    $schema: AGENT_PLUGINS_SCHEMA, name: 'prompt-master', version: '1.34.0', description: 'Prompt skill.',
    extensions: { 'com.openai': { interface: fixtureInterface } },
  }, null, 2)}\n`);
  fs.mkdirSync(path.join(repoRoot, path.dirname(CLAUDE_PLUGIN_MANIFEST)), { recursive: true });
  fs.writeFileSync(path.join(repoRoot, CLAUDE_PLUGIN_MANIFEST), `${JSON.stringify({
    name: 'prompt-master', version: '1.34.0', description: 'Prompt skill.',
  }, null, 2)}\n`);
  fs.writeFileSync(path.join(repoRoot, PACKAGE_SCRIPT), [
    "$runtimeManifest = Join-Path $repoRoot 'plugins/prompt-master/runtime-manifest.json'",
    "$skillDir = Join-Path $repoRoot 'plugins/prompt-master/skills/prompt-master'",
    '$zipName = "prompt-master-$version.zip"',
    '$skillName = "prompt-master-$version.skill"',
    '$pluginZipName = "prompt-master-$version-plugin.zip"',
    "$pluginJson = Join-Path $repoRoot 'plugins/prompt-master/.claude-plugin/plugin.json'",
    "$archiveSources.Add('references/runtime-manifest.json', $runtimeManifest)",
    'foreach ($relativePath in $archiveSources.Keys) { $skillEntries.Add("$skillFolder/$relativePath", $archiveSources[$relativePath]) }',
    "$pluginSources = [ordered]@{ 'plugin.json' = $openaiManifest; '.claude-plugin/plugin.json' = $pluginJson }",
    'foreach ($relativePath in $archiveSources.Keys) {',
    '    $pluginSources.Add("skills/$skillFolder/$relativePath", $archiveSources[$relativePath])',
    '}',
    '$entryHash = $h.ComputeHash($entryStream); $sourceHash = $h.ComputeHash($sourceStream)',
  ].join('\n'));
  fs.writeFileSync(path.join(repoRoot, REPO_LOCATOR), [
    '---',
    'name: prompt-master',
    `description: ${FIXTURE_DESCRIPTION}`,
    '---',
    '',
    'Load and follow the complete canonical instructions in [the tracked Prompt Master skill](../../../plugins/prompt-master/skills/prompt-master/SKILL.md).',
    '',
  ].join('\n'));
  return repoRoot;
}

function runAdversarialTests() {
  const cases = [
    ['broken-link', (root) => {
      const file = path.join(root, REPO_LOCATOR);
      fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('plugins/prompt-master/skills/prompt-master/SKILL.md', 'plugins/prompt-master/skills/missing/SKILL.md'));
    }, /broken|missing/],
    ['plain-text-link', (root) => {
      fs.rmSync(path.join(root, REPO_ENTRY), { recursive: true });
      fs.writeFileSync(path.join(root, REPO_ENTRY), '../../plugins/prompt-master/skills/prompt-master\n');
    }, /plain-text or symlink/],
    ['escaping-link', (root) => {
      const file = path.join(root, REPO_LOCATOR);
      fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('../../../plugins/prompt-master/skills/prompt-master/SKILL.md', '../../../../outside/SKILL.md'));
    }, /escapes repository root/],
    ['duplicate-runtime-copy', (root) => {
      fs.copyFileSync(path.join(root, PLUGIN_SKILL, 'SKILL.md'), path.join(root, REPO_LOCATOR));
      fs.cpSync(path.join(root, PLUGIN_SKILL, 'references'), path.join(root, REPO_ENTRY, 'references'), { recursive: true });
    }, /only one regular SKILL\.md|exactly one canonical/],
    ['missing-codex-description', (root) => {
      const file = path.join(root, PLUGIN_SKILL, 'SKILL.md');
      fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/^description:.*\n/m, ''));
    }, /required 'description'/],
    ['wrong-codex-name', (root) => {
      const file = path.join(root, PLUGIN_SKILL, 'SKILL.md');
      fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('name: prompt-master', 'name: Prompt Master'));
    }, /name must be prompt-master/],
    ['unsupported-frontmatter-field', (root) => {
      const file = path.join(root, PLUGIN_SKILL, 'SKILL.md');
      fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('name: prompt-master\n', 'name: prompt-master\nversion: 1.34.0\n'));
    }, /fields must be exactly name and description/],
    ['description-drift', (root) => {
      const file = path.join(root, REPO_LOCATOR);
      fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('adapt, break down', 'break down').replace('.cursor/rules, ', ''));
    }, /Description parity/],
    ['description-over-chatgpt-limit', (root) => {
      const file = path.join(root, PLUGIN_SKILL, 'SKILL.md');
      fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/^(description: .*)$/m, `$1 ${'x'.repeat(CHATGPT_DESCRIPTION_MAX)}`));
    }, /ChatGPT accepts at most 500/],
    ['escaping-manifest-path', (root) => {
      const file = path.join(root, CODEX_MANIFEST);
      const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
      manifest.skills = '../skills/';
      fs.writeFileSync(file, `${JSON.stringify(manifest)}\n`);
    }, /skills must be exactly/],
    ...[
      ['openai-plugin-version-drift', (m) => { m.version = '1.34.1'; }, /version differs/],
      ['openai-plugin-interface-drift', (m) => { m.extensions['com.openai'].interface.displayName = 'Other'; }, /interface must equal/],
      ['openai-plugin-without-schema', (m) => { delete m.$schema; }, /\$schema must be/],
    ].map(([name, edit, expected]) => [name, (root) => {
      const file = path.join(root, OPENAI_PLUGIN_MANIFEST);
      const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
      edit(manifest);
      fs.writeFileSync(file, `${JSON.stringify(manifest)}\n`);
    }, expected]),
    ['openai-plugin-manifest-missing', (root) => fs.rmSync(path.join(root, OPENAI_PLUGIN_MANIFEST)), /OpenAI plugin package manifest/],
    ['listing-text-over-thirty', (root) => {
      for (const [rel, pick] of [[CODEX_MANIFEST, (m) => m.interface], [OPENAI_PLUGIN_MANIFEST, (m) => m.extensions['com.openai'].interface]]) {
        const file = path.join(root, rel);
        const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
        pick(manifest).shortDescription = 'Generate and refine paste-ready AI prompts';
        fs.writeFileSync(file, `${JSON.stringify(manifest)}\n`);
      }
    }, /shortDescription must be 1-30/],
    ['plugin-zip-skill-prefix-missing', (root) => {
      const file = path.join(root, PACKAGE_SCRIPT);
      fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('"skills/$skillFolder/$relativePath"', '"$skillFolder/$relativePath"'));
    }, /plugin ZIP entries under skills\//],
    // Regression (v1.79.3): without .claude-plugin/plugin.json claude.ai Upload plugin refuses the ZIP.
    ['plugin-zip-without-claude-manifest', (root) => {
      const file = path.join(root, PACKAGE_SCRIPT);
      fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace("; '.claude-plugin/plugin.json' = $pluginJson", ''));
    }, /plugin ZIP manifests/],
    ['claude-manifest-wrong-name', (root) => {
      const file = path.join(root, CLAUDE_PLUGIN_MANIFEST);
      fs.writeFileSync(file, `${JSON.stringify({ name: 'other', version: '1.34.0', description: 'Prompt skill.' })}\n`);
    }, /Claude plugin manifest .*name must be prompt-master/],
    ['claude-manifest-missing', (root) => fs.rmSync(path.join(root, CLAUDE_PLUGIN_MANIFEST)), /Claude plugin manifest/],
    ['claude-manifest-source-moved', (root) => {
      const file = path.join(root, PACKAGE_SCRIPT);
      fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace("'plugins/prompt-master/.claude-plugin/plugin.json'", "'plugin.json'"));
    }, /Claude manifest source/],
    ['plugin-zip-openai-only-name', (root) => {
      const file = path.join(root, PACKAGE_SCRIPT);
      fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('-plugin.zip"', '-openai-plugin.zip"'));
    }, /versioned plugin ZIP name/],
  ];
  let failed = 0;
  const clean = validateLayout({ repoRoot: makeFixture() });
  if (!clean.ok) {
    console.error(`FAIL clean-fixture: ${clean.errors.join('; ')}`);
    failed++;
  }
  for (const [name, mutate, expected] of cases) {
    const root = makeFixture();
    mutate(root);
    const result = validateLayout({ repoRoot: root });
    if (result.ok || !result.errors.some((error) => expected.test(error))) {
      console.error(`FAIL ${name}: ${result.errors.join('; ') || 'mutation passed unexpectedly'}`);
      failed++;
    }
  }
  return { failed, total: cases.length + 1 };
}

function runInstalledPluginTests() {
  let failed = 0;
  let total = 0;
  const check = (name, run) => {
    total++;
    try { run(); }
    catch (error) { console.error(`FAIL installed-${name}: ${error.message}`); failed++; }
  };
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const repoRoot = makeFixture();
  try {
    const sourceSkill = path.join(repoRoot, PLUGIN_SKILL, 'SKILL.md');
    const header = fs.readFileSync(sourceSkill, 'utf8').match(/^---\n[\s\S]*?\n---\n/)[0];
    // Reproduce the installation failure: a 23,944-byte source passes, then
    // an intentional 181-byte personalization takes the installed copy over.
    fs.writeFileSync(sourceSkill, `${header}\n${'x'.repeat(23943)}`);
    const installedRoot = path.join(repoRoot, 'standalone-cache');
    fs.cpSync(path.join(repoRoot, PLUGIN_ROOT), installedRoot, { recursive: true });
    const installedSkill = path.join(installedRoot, 'skills/prompt-master/SKILL.md');
    const longHook = '- For targetless prompt generation, load [references/user-defaults.md](references/user-defaults.md) before target resolution; it does not apply to targetless Decompiler operations.\n';
    const shortHook = '- Before routing, read references/user-defaults.md.\n';
    fs.writeFileSync(path.join(installedRoot, 'skills/prompt-master/references/user-defaults.md'), 'Local defaults apply only to targetless prompt generation.\n');
    const manifestFile = path.join(installedRoot, 'runtime-manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
    manifest.files.push('references/user-defaults.md');
    manifest.files.sort();
    fs.writeFileSync(manifestFile, `${JSON.stringify(manifest)}\n`);
    fs.appendFileSync(installedSkill, longHook);

    check('oversized-cache-with-green-source', () => {
      assert(validateLayout({ repoRoot }).ok, 'the unchanged source fixture must still pass');
      assert(validateRuntimeInventory({ manifestFile, rootDir: path.dirname(installedSkill) }).ok, 'inventory alone must still pass the oversized cache fixture');
      const result = validateInstalledPlugin(installedRoot);
      assert(!result.ok && result.bodyBytes === 24125, 'the installed copy must fail at exactly 24125 bytes');
      assert(result.errors.some((error) => error.includes('[SKILL_BODY_BUDGET]') && error.includes(installedSkill)), 'failure must name the installed file and byte-budget guard');
    });
    check('oversized-cache-cli', () => {
      const result = spawnSync(process.execPath, [__filename, '--plugin-root', installedRoot], { encoding: 'utf8' });
      assert(result.status === 1 && result.stderr.includes('[SKILL_BODY_BUDGET]'), `CLI must reject oversized cache: ${result.error || result.stderr}`);
    });
    fs.writeFileSync(installedSkill, fs.readFileSync(sourceSkill, 'utf8') + shortHook);
    check('repaired-cache', () => {
      const result = validateInstalledPlugin(installedRoot);
      assert(result.ok && result.bodyBytes === 23996, `repaired cache must pass at 23996 bytes: ${result.errors.join('; ')}`);
    });
    check('repaired-cache-cli', () => {
      const result = spawnSync(process.execPath, [__filename, '--plugin-root', installedRoot], { encoding: 'utf8' });
      assert(result.status === 0 && result.stdout.includes('body_bytes=23996/24000'), `CLI must validate the explicit cache: ${result.error || result.stderr}`);
    });
    for (const [label, body, expectedOk, newline, bom] of [
      ['exact-cap', 'x'.repeat(SKILL_BODY_BUDGET_BYTES), true, '\n', ''],
      ['over-cap', 'x'.repeat(SKILL_BODY_BUDGET_BYTES + 1), false, '\n', ''],
      ['utf8-over-cap', 'я'.repeat(12000) + 'x', false, '\n', ''],
      ['crlf-bom-exact-cap', 'x'.repeat(SKILL_BODY_BUDGET_BYTES), true, '\r\n', '\uFEFF'],
    ]) {
      check(label, () => {
        const text = bom + header.replace(/\n/g, newline) + body;
        fs.writeFileSync(installedSkill, text);
        const result = validateInstalledPlugin(installedRoot);
        assert(result.ok === expectedOk, `unexpected budget result: ${result.errors.join('; ')}`);
        assert(result.bodyBytes === Buffer.byteLength(body, 'utf8'), 'must count body UTF-8 bytes, excluding frontmatter/BOM');
      });
    }
    check('empty-body-without-final-newline', () => {
      assert(measureSkillBodyBytes('---\nname: prompt-master\n---') === 0, 'empty body must not have negative length');
    });
    fs.rmSync(installedSkill);
    check('missing-cache-skill', () => {
      assert(!validateInstalledPlugin(installedRoot).ok, 'a missing installed SKILL.md must fail');
    });
  } finally {
    fs.rmSync(repoRoot, { recursive: true, force: true });
  }
  return { failed, total };
}

function main(argv = process.argv.slice(2)) {
  if (argv[0] === '--plugin-root' && argv.length === 2 && argv[1]) {
    const installed = validateInstalledPlugin(argv[1]);
    for (const error of installed.errors) console.error(`ERROR: ${error}`);
    if (!installed.ok) return 1;
    console.log(`OK installed Codex plugin: root=${installed.pluginRoot} runtime_files=${installed.files.length} body_bytes=${installed.bodyBytes}/${SKILL_BODY_BUDGET_BYTES}`);
    return 0;
  }
  const unknown = argv.filter((arg) => arg !== '--production-only');
  if (unknown.length) { console.error(`Unknown argument: ${unknown[0]}`); return 2; }
  const production = validateLayout();
  for (const error of production.errors) console.error(`ERROR: ${error}`);
  const adversarial = argv.includes('--production-only') ? { failed: 0, total: 0 } : runAdversarialTests();
  const installed = argv.includes('--production-only') ? { failed: 0, total: 0 } : runInstalledPluginTests();
  if (!production.ok || adversarial.failed || installed.failed) {
    console.error(`FAILED Codex layout: production_errors=${production.errors.length} adversarial_failed=${adversarial.failed} installed_failed=${installed.failed}`);
    return 1;
  }
  console.log(`OK Codex layout: runtime_files=${production.files.length} adversarial=${adversarial.total}/${adversarial.total} installed=${installed.total}/${installed.total}`);
  return 0;
}

if (require.main === module) process.exitCode = main();

module.exports = { parseFrontmatter, validateCodexSkill, validateInstalledPlugin, validateLayout };
