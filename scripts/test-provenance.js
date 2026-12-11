#!/usr/bin/env node
// Offline mutation and ZIP-parser tests for historical release provenance.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const {
  DEFAULT_RECORD,
  SAFE_GIT_ENV,
  parseZipEntries,
  resolveGitCommand,
  sha256,
  validateRecord,
  verifyAsset,
} = require('./validate-provenance');
const provenance = require('./validate-provenance');
const { buildZip } = require('./lib/zip-fixture');

const repoRoot = path.join(__dirname, '..');
const mutationsPath = path.join(repoRoot, 'tests/provenance/mutations.json');
const schemaPath = path.join(repoRoot, 'tests/provenance/schema.json');

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function location(root, dottedPath) {
  const parts = dottedPath.split('.');
  const key = parts.pop();
  let parent = root;
  for (const part of parts) parent = parent[Number.isInteger(Number(part)) && String(Number(part)) === part ? Number(part) : part];
  return { parent, key: Number.isInteger(Number(key)) && String(Number(key)) === key ? Number(key) : key };
}

function applyMutation(record, mutation) {
  if (mutation.op === 'sequence') {
    for (const change of mutation.changes) applyMutation(record, change);
    return;
  }
  const source = location(record, mutation.path);
  if (mutation.op === 'delete') delete source.parent[source.key];
  else if (mutation.op === 'set') source.parent[source.key] = clone(mutation.value);
  else if (mutation.op === 'copy') {
    const target = location(record, mutation.target);
    target.parent[target.key] = clone(source.parent[source.key]);
  } else if (mutation.op === 'swap') {
    const target = location(record, mutation.target);
    const saved = clone(source.parent[source.key]);
    source.parent[source.key] = clone(target.parent[target.key]);
    target.parent[target.key] = saved;
  } else throw new Error(`unsupported mutation op: ${mutation.op}`);
}

const base = JSON.parse(fs.readFileSync(DEFAULT_RECORD, 'utf8'));
const mutationBundle = JSON.parse(fs.readFileSync(mutationsPath, 'utf8'));
const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
assert(mutationBundle.schema_version === '1.0.0', 'unsupported mutation schema');

let passed = 0;
let failed = 0;

function run(name, fn) {
  try {
    fn();
    passed++;
  } catch (error) {
    failed++;
    console.error(`FAIL ${name}: ${error.message}`);
  }
}

run('canonicalRecordMatchesGit', () => validateRecord(base));

run('canonicalSchemaPinsHistoricalRecord', () => {
  assert(schema.properties.release.const === base.release, 'schema release const drifted');
  assert(schema.properties.repository.const === base.repository, 'schema repository const drifted');
  assert(JSON.stringify(schema.properties.canonical_ref.const) === JSON.stringify(base.canonical_ref), 'schema canonical_ref const drifted');
  assert(JSON.stringify(schema.properties.published_asset.const) === JSON.stringify(base.published_asset), 'schema published_asset const drifted');
  const contentProperties = schema.properties.content_verification.properties;
  assert(contentProperties.verified_at.const === base.content_verification.verified_at, 'schema verified_at const drifted');
  assert(contentProperties.status.const === base.content_verification.status, 'schema status const drifted');
  assert(contentProperties.entry_count.const === 5, 'schema entry_count must be exactly five');
  assert(JSON.stringify(contentProperties.files.const) === JSON.stringify(base.content_verification.files), 'schema five-file inventory drifted');
  assert(
    JSON.stringify(schema.properties.container_reproducibility.const) === JSON.stringify(base.container_reproducibility),
    'schema container reason-code contract drifted',
  );
});

run('safeGitOverrideRequiresAbsoluteExistingFile', () => {
  assert(resolveGitCommand({}) === 'git', 'unset safe Git override must preserve the git default');
  let relativeRejected = false;
  try { resolveGitCommand({ [SAFE_GIT_ENV]: 'git' }); } catch { relativeRejected = true; }
  assert(relativeRejected, 'relative safe Git override must fail');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prompt-master-safe-git-'));
  try {
    let directoryRejected = false;
    try { resolveGitCommand({ [SAFE_GIT_ENV]: dir }); } catch { directoryRejected = true; }
    assert(directoryRejected, 'directory safe Git override must fail');
    let missingRejected = false;
    try { resolveGitCommand({ [SAFE_GIT_ENV]: path.join(dir, 'missing-git') }); } catch { missingRejected = true; }
    assert(missingRejected, 'missing safe Git override must fail');
    assert(resolveGitCommand({ [SAFE_GIT_ENV]: process.execPath }) === process.execPath, 'absolute file override must pass');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

for (const mutation of mutationBundle.mutations) {
  run(`rejects:${mutation.id}`, () => {
    const record = clone(base);
    applyMutation(record, mutation);
    let rejected = false;
    let rejectionMessage = '';
    try { validateRecord(record); } catch (error) {
      rejected = true;
      rejectionMessage = error.message;
    }
    assert(rejected, `mutation unexpectedly passed: ${mutation.id}`);
    if (mutation.expected_error) {
      assert(rejectionMessage.includes(mutation.expected_error), `mutation ${mutation.id} missed expected branch: ${rejectionMessage}`);
    }
  });
}

run('verifiesSyntheticZipWithoutExternalTools', () => {
  const zip = buildZip([
    ['SKILL.md', 'synthetic skill\n', 0],
    ['references/test.md', 'deflated evidence\n', 8],
  ]);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prompt-master-provenance-'));
  const assetPath = path.join(dir, 'synthetic.zip');
  try {
    fs.writeFileSync(assetPath, zip);
    const record = clone(base);
    record.published_asset.api_asset_id = 1;
    record.published_asset.size_bytes = zip.length;
    record.published_asset.sha256 = sha256(zip);
    record.published_asset.digest_source = 'downloaded_asset';
    record.content_verification.entry_count = 2;
    record.content_verification.files = [
      {
        path: 'SKILL.md',
        tag_path: 'SKILL.md',
        tag_blob_oid: '0000000000000000000000000000000000000000',
        sha256: sha256(Buffer.from('synthetic skill\n')),
      },
      {
        path: 'references/test.md',
        tag_path: 'references/test.md',
        tag_blob_oid: '1111111111111111111111111111111111111111',
        sha256: sha256(Buffer.from('deflated evidence\n')),
      },
    ];
    verifyAsset(record, assetPath);
    record.published_asset.sha256 = '0000000000000000000000000000000000000000000000000000000000000000';
    let rejected = false;
    try { verifyAsset(record, assetPath); } catch { rejected = true; }
    assert(rejected, 'tampered synthetic asset hash must fail');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function rejectsZip(name, mutate, expectedError = null) {
  run(name, () => {
    const original = buildZip([['SKILL.md', 'bounded\n', 8]]);
    const damaged = Buffer.from(original);
    mutate(damaged);
    let rejected = false;
    let rejectionMessage = '';
    try { parseZipEntries(damaged); } catch (error) {
      rejected = true;
      rejectionMessage = error.message;
    }
    assert(rejected, `${name} must fail closed`);
    if (expectedError) assert(expectedError.test(rejectionMessage), `${name} missed expected branch: ${rejectionMessage}`);
  });
}

rejectsZip('rejectsMalformedEocd', (zip) => zip.writeUInt16LE(1, zip.length - 2));
rejectsZip('rejectsLocalCentralNameMismatch', (zip) => { zip[30] ^= 1; });
rejectsZip('rejectsCrcMismatch', (zip) => {
  const central = zip.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  zip.writeUInt32LE(0, 14);
  zip.writeUInt32LE(0, central + 16);
}, /^ZIP CRC mismatch:/);
rejectsZip('rejectsCorruptedDeflatePayload', (zip) => {
  const dataStart = 30 + zip.readUInt16LE(26) + zip.readUInt16LE(28);
  zip[dataStart] = 0x07;
}, /invalid|corrupt|unexpected/i);
rejectsZip('rejectsOversizedEntryDeclaration', (zip) => {
  const central = zip.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  zip.writeUInt32LE(16 * 1024 * 1024 + 1, 22);
  zip.writeUInt32LE(16 * 1024 * 1024 + 1, central + 24);
});

run('rejectsTraversalAndEncryption', () => {
  let rejectedTraversal = false;
  try { parseZipEntries(buildZip([['../escape', 'x', 0]])); } catch { rejectedTraversal = true; }
  assert(rejectedTraversal, 'traversal entry must fail');
  const encrypted = buildZip([['SKILL.md', 'x', 0]]);
  const central = encrypted.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  encrypted.writeUInt16LE(1, 6);
  encrypted.writeUInt16LE(1, central + 8);
  let rejectedEncrypted = false;
  try { parseZipEntries(encrypted); } catch { rejectedEncrypted = true; }
  assert(rejectedEncrypted, 'encrypted entry must fail');
});

// #149: claude.ai accepts a skill ZIP only when "the ZIP should contain the
// skill folder as its root (not a subfolder)" and "the folder name matches
// your skill's name"; files directly in the ZIP root are "Incorrect structure".
// The release archive therefore holds every entry under prompt-master/.
const SKILL_FOLDER_ROOT = 'plugins/prompt-master/skills/prompt-master';
const SKILL_FOLDER_FILES = [
  ['SKILL.md', '---\nname: prompt-master\ndescription: synthetic\n---\n\nBody.\n'],
  ['references/test.md', 'reference\n'],
];
const FOLDER_ENTRIES = SKILL_FOLDER_FILES.map(([name, body]) => [`prompt-master/${name}`, body, 8]);
const MANIFEST_BYTES = `${JSON.stringify({
  schema_version: '1.0.0', root: SKILL_FOLDER_ROOT, files: SKILL_FOLDER_FILES.map(([name]) => name),
}, null, 2)}\n`;
const MANIFEST_ENTRY = 'prompt-master/references/runtime-manifest.json';
const PACKAGED_ENTRIES = [...FOLDER_ENTRIES, [MANIFEST_ENTRY, MANIFEST_BYTES, 8]];

function pluginManifestText(tag, edit = (manifest) => manifest) {
  return `${JSON.stringify(edit({
    $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json',
    name: 'prompt-master',
    version: tag.slice(1),
    description: 'fixture',
    extensions: { 'com.openai': { interface: { displayName: 'Prompt Master', shortDescription: 'Write and refine AI prompts' } } },
  }), null, 2)}\n`;
}

function claudeManifestText(tag, edit = (manifest) => manifest) {
  return `${JSON.stringify(edit({ name: 'prompt-master', version: tag.slice(1), description: 'fixture' }), null, 2)}\n`;
}

function tagFixture(label, tag, pluginEdit, claudeEdit) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `prompt-master-folder-${label}-`));
  const gitRun = (args) => {
    const result = spawnSync(resolveGitCommand(), ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args], { encoding: 'utf8' });
    assert(!result.error && result.status === 0, `git ${args.join(' ')} failed: ${result.stderr || result.error?.message}`);
  };
  for (const [name, body] of SKILL_FOLDER_FILES) {
    const file = path.join(dir, SKILL_FOLDER_ROOT, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, body);
  }
  const manifestPath = path.join(dir, 'plugins/prompt-master/runtime-manifest.json');
  fs.writeFileSync(manifestPath, MANIFEST_BYTES);
  fs.mkdirSync(path.join(dir, 'packaging/openai-plugin'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'packaging/openai-plugin/plugin.json'), pluginManifestText(tag, pluginEdit));
  fs.mkdirSync(path.join(dir, 'plugins/prompt-master/.claude-plugin'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'plugins/prompt-master/.claude-plugin/plugin.json'), claudeManifestText(tag, claudeEdit));
  gitRun(['init', '--quiet']);
  gitRun(['add', '.']);
  gitRun(['commit', '--quiet', '-m', 'fixture']);
  gitRun(['tag', tag]);
  return { dir, manifestPath };
}

function verifyFixtureZip(label, entries, { tag = 'v1.77.2', workingManifest, explicitManifest = true } = {}) {
  const fixture = tagFixture(label, tag);
  try {
    if (workingManifest !== undefined) fs.writeFileSync(fixture.manifestPath, workingManifest);
    const assetPath = path.join(fixture.dir, 'asset.zip');
    fs.writeFileSync(assetPath, buildZip(entries));
    return provenance.verifyAssetAgainstTag({
      tag, assetPath, repoRoot: fixture.dir, manifestPath: explicitManifest ? fixture.manifestPath : undefined,
    });
  } finally {
    fs.rmSync(fixture.dir, { recursive: true, force: true });
  }
}

function rejectsFixtureZip(name, entries, expected, options) {
  run(name, () => {
    let message = '';
    try { verifyFixtureZip(name, entries, options); } catch (error) { message = error.message; }
    assert(message, `${name}: the archive must be refused`);
    assert(expected.test(message), `${name}: wrong refusal: ${message}`);
  });
}

run('skillFolderArchiveMatchesTag', () => {
  const result = verifyFixtureZip('control', PACKAGED_ENTRIES);
  assert(result.entryCount === PACKAGED_ENTRIES.length, `control: entry count ${result.entryCount}`);
});

for (const tag of ['v1.77.0', 'v1.77.1']) {
  // v1.77.1 is published without the embedded manifest (53 entries); the packager adds it from v1.77.2.
  run(`earlierTagUsesTheLegacyInventory ${tag}`, () => {
    const result = verifyFixtureZip('legacy', FOLDER_ENTRIES, { tag });
    assert(result.entryCount === FOLDER_ENTRIES.length, `legacy: entry count ${result.entryCount}`);
  });
  rejectsFixtureZip(`rejectsEmbeddedManifestOnLegacyTag ${tag}`, PACKAGED_ENTRIES,
    /\+references\/runtime-manifest\.json/, { tag });
}
rejectsFixtureZip('rejectsMissingEmbeddedManifest', FOLDER_ENTRIES, /-references\/runtime-manifest\.json/);
rejectsFixtureZip('rejectsModifiedEmbeddedManifest',
  [...FOLDER_ENTRIES, [MANIFEST_ENTRY, MANIFEST_BYTES.trimEnd(), 8]],
  /references\/runtime-manifest\.json \(bytes differ from v1\.77\.2\)/);
rejectsFixtureZip('rejectsUnlistedArchiveEntry',
  [...PACKAGED_ENTRIES, ['prompt-master/references/unlisted.md', 'extra\n', 8]], /\+references\/unlisted\.md/);

const REDUCED_MANIFEST = JSON.stringify({ ...JSON.parse(MANIFEST_BYTES), files: ['SKILL.md'] });
run('defaultInventoryComesFromTheTagInTheRequestedRepo', () => {
  const result = verifyFixtureZip('tagged-inventory', PACKAGED_ENTRIES, {
    workingManifest: REDUCED_MANIFEST, explicitManifest: false,
  });
  assert(result.entryCount === PACKAGED_ENTRIES.length, 'working-tree changes must not alter the tagged inventory');
});
rejectsFixtureZip('rejectsExplicitManifestSubstitution',
  [FOLDER_ENTRIES[0], [MANIFEST_ENTRY, REDUCED_MANIFEST, 8]], /supplied manifest differs from v1\.77\.2/,
  { workingManifest: REDUCED_MANIFEST });

run('skillFolderLayoutOfARealArchive', () => {
  const entries = new Map(SKILL_FOLDER_FILES.map(([name, body]) => [`prompt-master/${name}`, Buffer.from(body)]));
  provenance.assertSkillFolderLayout(entries, 'prompt-master');
  assert([...entries.keys()].every((name) => name.startsWith('prompt-master/')), 'control: every entry under prompt-master/');
  assert(entries.has('prompt-master/SKILL.md'), 'control: prompt-master/SKILL.md present');
});

rejectsFixtureZip('rejectsFilesAtZipRoot',
  SKILL_FOLDER_FILES.map(([name, body]) => [name, body, 8]),
  /not under prompt-master\//);
rejectsFixtureZip('rejectsWrongFolderName',
  SKILL_FOLDER_FILES.map(([name, body]) => [`skill/${name}`, body, 8]),
  /not under prompt-master\//);
rejectsFixtureZip('rejectsNestedSkillFolder',
  SKILL_FOLDER_FILES.map(([name, body]) => [`release/prompt-master/${name}`, body, 8]),
  /not under prompt-master\//);
rejectsFixtureZip('rejectsMixedRootAndFolder',
  [...SKILL_FOLDER_FILES.map(([name, body]) => [`prompt-master/${name}`, body, 8]), ['SKILL.md', SKILL_FOLDER_FILES[0][1], 8]],
  /not under prompt-master\//);

run('rejectsSkillNameThatDiffersFromFolder', () => {
  const entries = new Map(SKILL_FOLDER_FILES.map(([name, body]) => [`prompt-master/${name}`, Buffer.from(body.replace('name: prompt-master', 'name: other-skill'))]));
  let message = '';
  try { provenance.assertSkillFolderLayout(entries, 'prompt-master'); } catch (error) { message = error.message; }
  assert(/name/.test(message) && /other-skill/.test(message), `a SKILL.md name other than the folder must be refused, got: ${message || 'accepted'}`);
});

run('rejectsFolderWithoutSkillMd', () => {
  const entries = new Map([['prompt-master/references/test.md', Buffer.from('reference\n')]]);
  let message = '';
  try { provenance.assertSkillFolderLayout(entries, 'prompt-master'); } catch (error) { message = error.message; }
  assert(/prompt-master\/SKILL\.md/.test(message), `a folder without SKILL.md must be refused, got: ${message || 'accepted'}`);
});

// #149 follow-up: the release also carries prompt-master-<version>.skill. The
// owner's claude.ai "Update" form took a .skill and refused the .zip; the help
// page lists both for a new skill ("You can also add a `.skill` file"). The
// .skill is not a second build: it is the ZIP's own bytes under another name,
// and -Upload passes it to the tag check as --twin.
const TWIN_ZIP = 'prompt-master-9.9.9.zip';
const TWIN_SKILL = 'prompt-master-9.9.9.skill';

function verifyWithTwin(label, twin) {
  const fixture = tagFixture(label, 'v9.9.9');
  try {
    const assetPath = path.join(fixture.dir, TWIN_ZIP);
    const zipBytes = buildZip(PACKAGED_ENTRIES);
    fs.writeFileSync(assetPath, zipBytes);
    let twinPath = null;
    if (twin) {
      twinPath = path.join(fixture.dir, twin.name || TWIN_SKILL);
      if (twin.bytes !== null) fs.writeFileSync(twinPath, twin.bytes ? twin.bytes(zipBytes) : zipBytes);
    }
    return provenance.verifyAssetAgainstTag({
      tag: 'v9.9.9', assetPath, twinPath, repoRoot: fixture.dir, manifestPath: fixture.manifestPath,
    });
  } finally {
    fs.rmSync(fixture.dir, { recursive: true, force: true });
  }
}

function rejectsTwin(name, twin, expected) {
  run(name, () => {
    let message = '';
    try { verifyWithTwin(name, twin); } catch (error) { message = error.message; }
    assert(message, `${name}: the .skill twin must be refused`);
    assert(expected.test(message), `${name}: wrong refusal: ${message}`);
  });
}

run('skillTwinWithTheZipBytesIsAccepted', () => {
  const result = verifyWithTwin('twin-control', {});
  assert(result.twin === TWIN_SKILL, `control: the result must name the verified .skill twin, got ${result.twin}`);
});

run('cliTakesTwinPath', () => {
  const options = provenance.parseArgs(['--tag', 'v9.9.9', '--asset', 'a.zip', '--twin', 'a.skill']);
  assert(options.twinPath === path.resolve('a.skill'), `--twin must set twinPath, got ${options.twinPath}`);
});

rejectsTwin('rejectsMissingSkillTwin', { bytes: null }, /\.skill/);
rejectsTwin('rejectsSkillTwinThatDiffersFromZip',
  { bytes: (zip) => Buffer.concat([zip, Buffer.from('x')]) },
  /differ/);
rejectsTwin('rejectsSkillTwinWithOneFlippedByte',
  { bytes: (zip) => { const copy = Buffer.from(zip); copy[copy.length - 1] ^= 1; return copy; } },
  /differ/);
rejectsTwin('rejectsSkillTwinWithAnotherName', { name: 'prompt-master-9.9.8.skill' }, /prompt-master-9\.9\.9\.skill/);
rejectsTwin('rejectsTwinThatIsNotASkillFile', { name: 'prompt-master-9.9.9.zip.bak' }, /\.skill/);

// v1.79.2: the plugin ZIP (Plugin Creator upload). plugin.json at the root, the
// skill ZIP's entries under skills/, byte for byte; -Upload passes it to the
// tag check as --plugin-asset. v1.79.3: .claude-plugin/plugin.json too, so
// claude.ai Upload plugin takes the same file.
const PLUGIN_ZIP = 'prompt-master-9.9.9-plugin.zip';
const PLUGIN_ENTRIES = [
  ['plugin.json', pluginManifestText('v9.9.9'), 8],
  ['.claude-plugin/plugin.json', claudeManifestText('v9.9.9'), 8],
  ...PACKAGED_ENTRIES.map(([name, body, method]) => [`skills/${name}`, body, method]),
];

function verifyWithPlugin(label, entries, name = PLUGIN_ZIP, pluginEdit, claudeEdit) {
  const fixture = tagFixture(label, 'v9.9.9', pluginEdit, claudeEdit);
  try {
    const assetPath = path.join(fixture.dir, TWIN_ZIP);
    fs.writeFileSync(assetPath, buildZip(PACKAGED_ENTRIES));
    const pluginPath = path.join(fixture.dir, name);
    if (entries) fs.writeFileSync(pluginPath, buildZip(entries));
    return provenance.verifyAssetAgainstTag({
      tag: 'v9.9.9', assetPath, pluginPath, repoRoot: fixture.dir, manifestPath: fixture.manifestPath,
    });
  } finally {
    fs.rmSync(fixture.dir, { recursive: true, force: true });
  }
}

function rejectsPlugin(name, entries, expected, zipName, pluginEdit, claudeEdit) {
  run(name, () => {
    let message = '';
    try { verifyWithPlugin(name, entries, zipName, pluginEdit, claudeEdit); } catch (error) { message = error.message; }
    assert(message, `${name}: the plugin ZIP must be refused`);
    assert(expected.test(message), `${name}: wrong refusal: ${message}`);
  });
}

const replacePluginManifest = (text) => PLUGIN_ENTRIES.map((entry) => (entry[0] === 'plugin.json' ? ['plugin.json', text, 8] : entry));
const CLAUDE_ENTRY = '.claude-plugin/plugin.json';
const replaceClaudeManifest = (text) => PLUGIN_ENTRIES.map((entry) => (entry[0] === CLAUDE_ENTRY ? [CLAUDE_ENTRY, text, 8] : entry));

run('pluginZipWithSkillBytesAndTagManifestIsAccepted', () => {
  const result = verifyWithPlugin('plugin-control', PLUGIN_ENTRIES);
  assert(result.plugin && result.plugin.name === PLUGIN_ZIP, `control: the result must name the plugin ZIP, got ${JSON.stringify(result.plugin)}`);
  assert(result.plugin.entryCount === PLUGIN_ENTRIES.length, `control: plugin entry count ${result.plugin.entryCount}`);
});

run('cliTakesPluginAssetPath', () => {
  const options = provenance.parseArgs(['--tag', 'v9.9.9', '--asset', 'a.zip', '--plugin-asset', 'p.zip']);
  assert(options.pluginPath === path.resolve('p.zip'), `--plugin-asset must set pluginPath, got ${options.pluginPath}`);
});

run('cliRefusesPluginAssetOrTwinWithoutTag', () => {
  for (const argv of [['--plugin-asset', 'p.zip'], ['--twin', 'a.skill']]) {
    let message = '';
    try { provenance.parseArgs(argv); } catch (error) { message = error.message; }
    assert(/require --tag/.test(message), `${argv[0]} without --tag must be refused, got: ${message || 'accepted'}`);
  }
});

rejectsPlugin('rejectsMissingPluginZip', null, /missing/);

// Tags before v1.79.3 published the v1.79.2 layout (-openai-plugin.zip, no Claude
// manifest); that asset must still verify against its own tag, and only it.
function verifyLegacyPlugin(label, entries, name) {
  const fixture = tagFixture(label, 'v1.79.2');
  try {
    const assetPath = path.join(fixture.dir, 'prompt-master-1.79.2.zip');
    fs.writeFileSync(assetPath, buildZip(PACKAGED_ENTRIES));
    const pluginPath = path.join(fixture.dir, name);
    fs.writeFileSync(pluginPath, buildZip(entries));
    return provenance.verifyAssetAgainstTag({
      tag: 'v1.79.2', assetPath, pluginPath, repoRoot: fixture.dir, manifestPath: fixture.manifestPath,
    });
  } finally {
    fs.rmSync(fixture.dir, { recursive: true, force: true });
  }
}
const LEGACY_PLUGIN_ENTRIES = [
  ['plugin.json', pluginManifestText('v1.79.2'), 8],
  ...PACKAGED_ENTRIES.map(([name, body, method]) => [`skills/${name}`, body, method]),
];
run('v1792PluginLayoutStillVerifiesAgainstItsTag', () => {
  const result = verifyLegacyPlugin('legacy-plugin', LEGACY_PLUGIN_ENTRIES, 'prompt-master-1.79.2-openai-plugin.zip');
  assert(result.plugin && result.plugin.name === 'prompt-master-1.79.2-openai-plugin.zip', `legacy: got ${JSON.stringify(result.plugin)}`);
});
for (const [name, entries, zipName, expected] of [
  ['rejectsNewNameOnV1792Tag', LEGACY_PLUGIN_ENTRIES, 'prompt-master-1.79.2-plugin.zip', /must be named prompt-master-1\.79\.2-openai-plugin\.zip/],
  ['rejectsClaudeManifestOnV1792Tag', [...LEGACY_PLUGIN_ENTRIES, ['.claude-plugin/plugin.json', claudeManifestText('v1.79.2'), 8]],
    'prompt-master-1.79.2-openai-plugin.zip', /\+\.claude-plugin\/plugin\.json/],
]) {
  run(name, () => {
    let message = '';
    try { verifyLegacyPlugin(name, entries, zipName); } catch (error) { message = error.message; }
    assert(expected.test(message), `${name}: wrong refusal: ${message || 'accepted'}`);
  });
}
rejectsPlugin('rejectsPluginZipWithAnotherName', PLUGIN_ENTRIES, /prompt-master-9\.9\.9-plugin\.zip/, 'prompt-master-9.9.9-openai-plugin.zip');
rejectsPlugin('rejectsPluginZipWithoutManifest', PLUGIN_ENTRIES.filter(([name]) => name !== 'plugin.json'), /-plugin\.json/);
rejectsPlugin('rejectsPluginZipWithoutClaudeManifest',
  PLUGIN_ENTRIES.filter(([name]) => name !== CLAUDE_ENTRY), /-\.claude-plugin\/plugin\.json/);
rejectsPlugin('rejectsClaudeManifestThatDiffersFromTag',
  replaceClaudeManifest(claudeManifestText('v9.9.9', (m) => ({ ...m, description: 'other' }))),
  /\.claude-plugin\/plugin\.json differs from v9\.9\.9/);
for (const [name, edit, expected] of [
  ['rejectsTaggedClaudeManifestWithAnotherVersion', (m) => ({ ...m, version: '9.9.8' }), /claude-plugin\/plugin\.json version is 9\.9\.8/],
  ['rejectsTaggedClaudeManifestWithAnotherName', (m) => ({ ...m, name: 'other' }), /claude-plugin\/plugin\.json name is other/],
]) {
  rejectsPlugin(name, replaceClaudeManifest(claudeManifestText('v9.9.9', edit)), expected, undefined, undefined, edit);
}
rejectsPlugin('rejectsSkillZipLayoutAsPlugin', PACKAGED_ENTRIES, /\+prompt-master\/SKILL\.md/);
rejectsPlugin('rejectsPluginZipMissingASkillFile',
  PLUGIN_ENTRIES.filter(([name]) => name !== 'skills/prompt-master/SKILL.md'), /-skills\/prompt-master\/SKILL\.md/);
rejectsPlugin('rejectsPluginZipWithAnExtraFile',
  [...PLUGIN_ENTRIES, ['hooks/hooks.json', '{}\n', 8]], /\+hooks\/hooks\.json/);
rejectsPlugin('rejectsPluginSkillBytesThatDiffer',
  PLUGIN_ENTRIES.map(([name, body, method]) => [name, name === 'skills/prompt-master/SKILL.md' ? `${body}x` : body, method]),
  /differ from the skill ZIP: prompt-master\/SKILL\.md/);
rejectsPlugin('rejectsPluginManifestThatDiffersFromTag',
  replacePluginManifest(pluginManifestText('v9.9.9', (m) => ({ ...m, description: 'other' }))), /plugin\.json differs from v9\.9\.9/);

// The tag's own manifest is checked too: a plugin.json equal to a bad tag blob is still refused.
for (const [name, edit, expected] of [
  ['rejectsTaggedManifestWithAnotherVersion', (m) => ({ ...m, version: '9.9.8' }), /version is 9\.9\.8/],
  ['rejectsTaggedManifestWithoutAgentPluginsSchema', (m) => { const { $schema, ...rest } = m; return rest; }, /\$schema/],
  ['rejectsTaggedManifestWithAnotherName', (m) => ({ ...m, name: 'other' }), /name is other/],
  ['rejectsTaggedManifestWithoutOpenAiInterface', (m) => ({ ...m, extensions: {} }), /interface/],
  ['rejectsShortDescriptionOverThirtyCharacters', (m) => ({
    ...m, extensions: { 'com.openai': { interface: { displayName: 'Prompt Master', shortDescription: 'Generate and refine paste-ready AI prompts' } } },
  }), /shortDescription must be 1-30/],
]) {
  rejectsPlugin(name, replacePluginManifest(pluginManifestText('v9.9.9', edit)), expected, undefined, edit);
}

if (failed) {
  console.error(`\n${failed}/${passed + failed} provenance tests failed`);
  process.exitCode = 1;
} else {
  console.log(`OK: ${passed}/${passed} provenance tests passed`);
}
