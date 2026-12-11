#!/usr/bin/env node
// Dependency-free validator for release provenance. Network access is never
// used. An already downloaded ZIP may be supplied.
//
// Two modes, one question — do the published bytes come from the tag?
//   * the historical record for v1.29.0 (the default), pinned field by field;
//   * `--tag vX.Y.Z --asset <zip>`: every entry `prompt-master/<file>` of the
//     archive must be the blob the tag's own tree carries at
//     <runtime manifest root>/<file> (#149: skill folder as the ZIP root).
//     From v1.77.2 the archive also includes the tagged plugin manifest at
//     prompt-master/references/runtime-manifest.json.
//     With `--twin <prompt-master-X.Y.Z.skill>` the .skill asset must be the
//     ZIP's exact bytes (#149 follow-up).
//     With `--plugin-asset <prompt-master-X.Y.Z-plugin.zip>` the plugin ZIP
//     must hold the skill ZIP's entries under skills/, byte for byte, plus
//     plugin.json equal to the tag's packaging/openai-plugin/plugin.json and
//     .claude-plugin/plugin.json equal to the tag's
//     plugins/prompt-master/.claude-plugin/plugin.json (v1.79.2: the skill ZIP
//     has no plugin manifest, so ChatGPT's Plugin Creator could not take it;
//     v1.79.3: one archive carries both manifests, so claude.ai Upload plugin
//     and ChatGPT Plugin Creator take the same file).
//     This is the generalisation of the hardcoded record: the same comparison,
//     for whatever release is being packaged (plan §3.1, RC-1).

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { spawnSync } = require('child_process');
const releaseState = require('./lib/release-state');

const REPO_ROOT = path.join(__dirname, '..');
const DEFAULT_RECORD = path.join(REPO_ROOT, 'docs/provenance/v1.29.0-release-asset.json');
const SHA1_RX = /^[0-9a-f]{40}$/;
const SHA256_RX = /^[0-9a-f]{64}$/;
const SAFE_PATH_RX = /^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/;
const MAX_ARCHIVE_BYTES = 128 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 256;
const MAX_ENTRY_BYTES = 16 * 1024 * 1024;
const MAX_TOTAL_UNCOMPRESSED_BYTES = 64 * 1024 * 1024;
const SAFE_GIT_ENV = releaseState.SAFE_GIT_ENV;
const RUNTIME_MANIFEST_PATH = 'plugins/prompt-master/runtime-manifest.json';
const EMBEDDED_MANIFEST_PATH = 'references/runtime-manifest.json';
const RELEASE_TAG_RX = /^v\d+\.\d+\.\d+$/;
const OPENAI_PLUGIN_MANIFEST_PATH = 'packaging/openai-plugin/plugin.json';
// claude.ai Upload plugin needs exactly one .claude-plugin/plugin.json in the
// archive (claude.com/docs/plugins/overview, Find and add a plugin). Codex reads
// the root plugin.json first when it declares the Agent Plugins $schema, so the
// Claude manifest does not shadow it (openai/codex, plugin_namespace.rs).
const CLAUDE_PLUGIN_MANIFEST_PATH = 'plugins/prompt-master/.claude-plugin/plugin.json';
const CLAUDE_PLUGIN_MANIFEST_ENTRY = '.claude-plugin/plugin.json';
const AGENT_PLUGINS_SCHEMA = 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json';
// Public-listing limit for displayName and shortDescription
// (developers.openai.com/plugins/deploy/submission, Listing metadata).
const OPENAI_LISTING_TEXT_MAX = 30;
const CANONICAL_REPOSITORY = 'azagreev/prompt-master-za';
const CANONICAL_RELEASE = 'v1.29.0';
const CANONICAL_PUBLISHED_AT = '2026-07-08T22:10:12Z';
const CANONICAL_VERIFIED_AT = '2026-07-12';
const CANONICAL_REF = Object.freeze({
  tag_object_sha: 'eb7ebeeb40b2e1983884d2b23ebacc1e58e9acb0',
  commit_sha: '283268be4097741b00aba7c2a191c0c22b0eb181',
  tree_sha: 'a30efb215215f6cd5039bfaeb4eaedba3cbf5774',
});
const CANONICAL_ASSET = Object.freeze({
  api_asset_id: 470714067,
  size_bytes: 74528,
  sha256: 'f3bcc8a77bda5273dc9ff348eb32939e161df003ed7f6e02ee850b5c0823427f',
});
const CANONICAL_FILES = Object.freeze([
  Object.freeze({
    path: 'SKILL.md',
    tag_path: 'plugins/prompt-master/skills/prompt-master/SKILL.md',
    tag_blob_oid: 'ee968c78c9d6a5cbb010451cf6d136eb33d6d093',
    sha256: 'b2ef95e23553833feb9fbeed2ea17b5433c782fc3f1dfa6874367b0a99f1dfc1',
  }),
  Object.freeze({
    path: 'references/models.md',
    tag_path: 'plugins/prompt-master/skills/prompt-master/references/models.md',
    tag_blob_oid: '24b05f76323532528c74bab18a74e98ac4302aaa',
    sha256: 'a0bd108dfb5b495a904debcca5063798c26e01026c3b3e2fa76f8a2464f8821a',
  }),
  Object.freeze({
    path: 'references/patterns.md',
    tag_path: 'plugins/prompt-master/skills/prompt-master/references/patterns.md',
    tag_blob_oid: '110f5a60ff263e5050eaf1bb9ddd3c94f89a61cf',
    sha256: 'ba230cec3231663ade7acc9223ae0ba8340549a87fca5a0f7d40b486cf03d4f0',
  }),
  Object.freeze({
    path: 'references/templates.md',
    tag_path: 'plugins/prompt-master/skills/prompt-master/references/templates.md',
    tag_blob_oid: '525e259fae35fb5aa62b628efcf4d22b4986293d',
    sha256: '7285851c5a7687883f547f6b505137780348d663c0b68aab7dad6080ea7f5e4b',
  }),
  Object.freeze({
    path: 'references/tool-profiles.md',
    tag_path: 'plugins/prompt-master/skills/prompt-master/references/tool-profiles.md',
    tag_blob_oid: '20306776f82ae85f58a6eedbcef466a36b2a2540',
    sha256: '7be72bf59731981fe213372a27ff79c6e511f32951569126ba975e75727f14b2',
  }),
]);
const CONTAINER_REASON_CODES = Object.freeze([
  'legacy_wildcard_packaging',
  'checkout_filesystem_timestamps',
  'checksum_sidecar_absent',
  'normalized_container_build_record_absent',
]);

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function exactKeys(value, expected, label) {
  assert(value && typeof value === 'object' && !Array.isArray(value), `${label} must be an object`);
  const actual = Object.keys(value).sort();
  const wanted = [...expected].sort();
  assert(JSON.stringify(actual) === JSON.stringify(wanted), `${label} keys mismatch`);
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function crc32(value) {
  let crc = 0xffffffff;
  for (const byte of value) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function safeRelativePath(value, label) {
  assert(typeof value === 'string' && SAFE_PATH_RX.test(value), `${label} is not a safe relative path`);
  assert(!value.includes('..') && !value.includes('\\'), `${label} contains traversal or backslashes`);
}

function strictIsoDate(value, label) {
  assert(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value), `${label} must be YYYY-MM-DD`);
  const parsed = new Date(`${value}T00:00:00Z`);
  assert(!Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value, `${label} is not a real calendar date`);
  return parsed;
}

function strictIsoTimestamp(value, label) {
  assert(
    typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value),
    `${label} must be an ISO UTC date-time`,
  );
  const parsed = new Date(value);
  const expected = typeof value === 'string' ? value.replace(/Z$/, '.000Z') : '';
  assert(!Number.isNaN(parsed.getTime()) && parsed.toISOString() === expected, `${label} is not a real ISO UTC date-time`);
  return parsed;
}

// One resolution for the whole release toolchain; scripts/lib/release-state.js
// owns it, this is the historical name callers already use.
function resolveGitCommand(env = process.env) {
  return releaseState.gitExecutable(env);
}

function git(args, options = {}) {
  const result = spawnSync(resolveGitCommand(), args, {
    cwd: options.repoRoot || REPO_ROOT,
    encoding: options.buffer ? null : 'utf8',
    stdio: 'pipe',
  });
  assert(!result.error, `git ${args.join(' ')} failed: ${result.error?.message}`);
  assert(result.status === 0, `git ${args.join(' ')} failed: ${(result.stderr || '').toString().trim()}`);
  return options.buffer ? result.stdout : result.stdout.trim();
}

function validateRecord(record, options = {}) {
  exactKeys(record, [
    'schema_version', 'release', 'repository', 'canonical_ref', 'published_asset',
    'content_verification', 'container_reproducibility',
  ], 'record');
  assert(record.schema_version === '1.0.0', 'unsupported provenance schema_version');
  assert(record.release === CANONICAL_RELEASE, `release must be ${CANONICAL_RELEASE}`);
  assert(record.repository === CANONICAL_REPOSITORY, `repository must be ${CANONICAL_REPOSITORY}`);

  const ref = record.canonical_ref;
  exactKeys(ref, [
    'tag_name', 'tag_type', 'tag_signature', 'tag_object_sha', 'commit_sha', 'tree_sha',
  ], 'canonical_ref');
  assert(ref.tag_name === record.release, 'canonical tag_name must equal release');
  assert(ref.tag_type === 'annotated', 'historical record requires an annotated tag');
  assert(ref.tag_signature === 'unsigned', 'v1.29 historical record must state unsigned tag status');
  for (const key of ['tag_object_sha', 'commit_sha', 'tree_sha']) {
    assert(SHA1_RX.test(ref[key]), `${key} must be a lowercase 40-hex Git object ID`);
    assert(ref[key] === CANONICAL_REF[key], `${key} is not canonical for ${CANONICAL_RELEASE}`);
  }

  const asset = record.published_asset;
  exactKeys(asset, [
    'name', 'url', 'api_asset_id', 'published_at', 'size_bytes', 'sha256', 'digest_source',
  ], 'published_asset');
  assert(typeof asset.name === 'string' && asset.name.endsWith('.zip'), 'asset name must end in .zip');
  const expectedAssetName = `prompt-master-${record.release.slice(1)}.zip`;
  assert(asset.name === expectedAssetName, 'asset name must match the release version');
  const expectedAssetUrl = `https://github.com/${record.repository}/releases/download/${record.release}/${asset.name}`;
  assert(asset.url === expectedAssetUrl, 'asset URL must match repository, release, and asset name');
  assert(Number.isInteger(asset.api_asset_id) && asset.api_asset_id > 0, 'api_asset_id must be positive');
  const publishedAt = strictIsoTimestamp(asset.published_at, 'published_at');
  assert(Number.isInteger(asset.size_bytes) && asset.size_bytes > 0, 'size_bytes must be positive');
  assert(SHA256_RX.test(asset.sha256), 'published asset sha256 must be lowercase 64-hex');
  assert(asset.api_asset_id === CANONICAL_ASSET.api_asset_id, 'api_asset_id is not canonical');
  assert(asset.size_bytes === CANONICAL_ASSET.size_bytes, 'published asset size is not canonical');
  assert(asset.sha256 === CANONICAL_ASSET.sha256, 'published asset SHA-256 is not canonical');
  assert(asset.digest_source === 'github_release_api', 'historical digest_source must be github_release_api');

  const content = record.content_verification;
  exactKeys(content, ['verified_at', 'status', 'entry_count', 'files'], 'content_verification');
  const verifiedAt = strictIsoDate(content.verified_at, 'verified_at');
  const endOfVerifiedDay = verifiedAt.getTime() + 24 * 60 * 60 * 1000 - 1;
  assert(publishedAt.getTime() <= endOfVerifiedDay, 'verified_at must not precede published_at');
  assert(asset.published_at === CANONICAL_PUBLISHED_AT, 'published_at is not canonical');
  assert(content.verified_at === CANONICAL_VERIFIED_AT, 'verified_at is not canonical');
  assert(content.status === 'tag_content_match', 'content status must be tag_content_match');
  assert(content.entry_count === CANONICAL_FILES.length, `entry_count must be ${CANONICAL_FILES.length}`);
  assert(Array.isArray(content.files) && content.files.length === content.entry_count, 'file count mismatch');
  const paths = [];
  for (const [index, file] of content.files.entries()) {
    exactKeys(file, ['path', 'tag_path', 'tag_blob_oid', 'sha256'], `content file ${index}`);
    safeRelativePath(file.path, `content file ${index} path`);
    safeRelativePath(file.tag_path, `content file ${index} tag_path`);
    assert(SHA1_RX.test(file.tag_blob_oid), `content file ${index} tag_blob_oid is invalid`);
    assert(SHA256_RX.test(file.sha256), `content file ${index} sha256 is invalid`);
    const canonical = CANONICAL_FILES[index];
    assert(file.path === canonical.path, `content file ${index} path is not canonical`);
    assert(file.tag_path === canonical.tag_path, `content file ${index} tag_path is not canonical`);
    assert(file.tag_blob_oid === canonical.tag_blob_oid, `content file ${index} tag_blob_oid is not canonical`);
    assert(file.sha256 === canonical.sha256, `content file ${index} sha256 is not canonical`);
    paths.push(file.path);
  }
  assert(new Set(paths).size === paths.length, 'content paths must be unique');
  assert(JSON.stringify(paths) === JSON.stringify([...paths].sort()), 'content paths must be sorted');

  const container = record.container_reproducibility;
  exactKeys(container, ['status', 'reason_codes'], 'container_reproducibility');
  assert(container.status === 'not_attested', 'historical container status must be not_attested');
  assert(Array.isArray(container.reason_codes), 'container reason_codes must be an array');
  assert(
    JSON.stringify(container.reason_codes) === JSON.stringify(CONTAINER_REASON_CODES),
    'container reason_codes must match the canonical ordered codes',
  );

  if (options.verifyGit !== false) verifyGit(record, options.repoRoot || REPO_ROOT);
  if (options.assetPath) verifyAsset(record, options.assetPath);
  return true;
}

function verifyGit(record, repoRoot = REPO_ROOT) {
  const ref = record.canonical_ref;
  assert(git(['rev-parse', `refs/tags/${ref.tag_name}`], { repoRoot }) === ref.tag_object_sha, 'tag object SHA mismatch');
  assert(git(['rev-parse', `${ref.tag_name}^{}`], { repoRoot }) === ref.commit_sha, 'tag commit SHA mismatch');
  assert(git(['rev-parse', `${ref.tag_name}^{tree}`], { repoRoot }) === ref.tree_sha, 'tag tree SHA mismatch');
  const objectType = git(['cat-file', '-t', `refs/tags/${ref.tag_name}`], { repoRoot });
  assert(objectType === 'tag', 'tag type mismatch');
  const tagBody = git(['cat-file', '-p', `refs/tags/${ref.tag_name}`], { repoRoot });
  const hasSignature = /-----BEGIN (?:PGP|SSH) SIGNATURE-----/.test(tagBody);
  assert(!hasSignature, 'tag is signed but record says unsigned');
  for (const file of record.content_verification.files) {
    const spec = `${ref.tag_name}:${file.tag_path}`;
    assert(git(['rev-parse', spec], { repoRoot }) === file.tag_blob_oid, `tag blob OID mismatch: ${file.path}`);
    const bytes = git(['show', spec], { repoRoot, buffer: true });
    assert(sha256(bytes) === file.sha256, `tag content SHA-256 mismatch: ${file.path}`);
  }
}

function findEocd(buffer) {
  const minimum = Math.max(0, buffer.length - 65557);
  for (let offset = buffer.length - 22; offset >= minimum; offset--) {
    if (buffer.readUInt32LE(offset) !== 0x06054b50) continue;
    const commentLength = buffer.readUInt16LE(offset + 20);
    if (offset + 22 + commentLength === buffer.length) return offset;
  }
  throw new Error('ZIP end-of-central-directory record not found');
}

function parseZipEntries(buffer) {
  assert(Buffer.isBuffer(buffer), 'ZIP input must be a Buffer');
  assert(buffer.length >= 22 && buffer.length <= MAX_ARCHIVE_BYTES, 'ZIP archive size is outside the allowed bounds');
  const eocd = findEocd(buffer);
  assert(buffer.readUInt16LE(eocd + 4) === 0 && buffer.readUInt16LE(eocd + 6) === 0, 'multi-disk ZIP is unsupported');
  const diskCount = buffer.readUInt16LE(eocd + 8);
  const count = buffer.readUInt16LE(eocd + 10);
  const centralSize = buffer.readUInt32LE(eocd + 12);
  const centralOffset = buffer.readUInt32LE(eocd + 16);
  assert(count > 0 && count <= MAX_ZIP_ENTRIES, 'ZIP entry count is outside the allowed bounds');
  assert(diskCount === count, 'ZIP disk/total entry count mismatch');
  assert(centralOffset + centralSize === eocd, 'ZIP central-directory bounds mismatch');
  const entries = new Map();
  let cursor = centralOffset;
  let totalUncompressed = 0;
  for (let index = 0; index < count; index++) {
    assert(cursor + 46 <= eocd, `truncated ZIP central header ${index}`);
    assert(buffer.readUInt32LE(cursor) === 0x02014b50, `invalid ZIP central header ${index}`);
    const flags = buffer.readUInt16LE(cursor + 8);
    const method = buffer.readUInt16LE(cursor + 10);
    const expectedCrc = buffer.readUInt32LE(cursor + 16);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const localOffset = buffer.readUInt32LE(cursor + 42);
    assert(cursor + 46 + nameLength + extraLength + commentLength <= eocd, `truncated ZIP central entry ${index}`);
    const name = buffer.subarray(cursor + 46, cursor + 46 + nameLength).toString('utf8');
    safeRelativePath(name, `ZIP entry ${index}`);
    assert((flags & 1) === 0, `encrypted ZIP entry is unsupported: ${name}`);
    assert(uncompressedSize <= MAX_ENTRY_BYTES, `ZIP entry exceeds the uncompressed limit: ${name}`);
    totalUncompressed += uncompressedSize;
    assert(totalUncompressed <= MAX_TOTAL_UNCOMPRESSED_BYTES, 'ZIP aggregate uncompressed size exceeds the limit');
    assert(!entries.has(name), `duplicate ZIP entry: ${name}`);
    assert(localOffset + 30 <= centralOffset, `ZIP local header is out of bounds: ${name}`);
    assert(buffer.readUInt32LE(localOffset) === 0x04034b50, `invalid ZIP local header: ${name}`);
    const localFlags = buffer.readUInt16LE(localOffset + 6);
    const localMethod = buffer.readUInt16LE(localOffset + 8);
    const localCrc = buffer.readUInt32LE(localOffset + 14);
    const localCompressedSize = buffer.readUInt32LE(localOffset + 18);
    const localUncompressedSize = buffer.readUInt32LE(localOffset + 22);
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    assert(dataStart + compressedSize <= centralOffset, `ZIP entry data is out of bounds: ${name}`);
    const localName = buffer.subarray(localOffset + 30, localOffset + 30 + localNameLength).toString('utf8');
    assert(localName === name, `ZIP local/central filename mismatch: ${name}`);
    assert(localFlags === flags && localMethod === method, `ZIP local/central flags or method mismatch: ${name}`);
    assert(localCrc === expectedCrc, `ZIP local/central CRC mismatch: ${name}`);
    assert(localCompressedSize === compressedSize, `ZIP local/central compressed size mismatch: ${name}`);
    assert(localUncompressedSize === uncompressedSize, `ZIP local/central uncompressed size mismatch: ${name}`);
    const compressed = buffer.subarray(dataStart, dataStart + compressedSize);
    let bytes;
    if (method === 0) bytes = compressed;
    else if (method === 8) bytes = zlib.inflateRawSync(compressed, { maxOutputLength: uncompressedSize });
    else throw new Error(`unsupported ZIP compression method ${method}: ${name}`);
    assert(bytes.length === uncompressedSize, `ZIP size mismatch: ${name}`);
    assert(crc32(bytes) === expectedCrc, `ZIP CRC mismatch: ${name}`);
    entries.set(name, bytes);
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  assert(entries.size === count, 'ZIP entry count mismatch');
  assert(cursor === eocd, 'ZIP central directory did not end at EOCD');
  return entries;
}

function verifyAsset(record, assetPath) {
  const stat = fs.statSync(assetPath);
  assert(stat.isFile(), 'asset path must point to a file');
  assert(stat.size <= MAX_ARCHIVE_BYTES, 'asset exceeds the archive size limit');
  const bytes = fs.readFileSync(assetPath);
  assert(bytes.length === record.published_asset.size_bytes, 'asset byte size mismatch');
  assert(sha256(bytes) === record.published_asset.sha256, 'asset SHA-256 mismatch');
  const entries = parseZipEntries(bytes);
  const expected = record.content_verification.files.map((file) => file.path);
  const actual = [...entries.keys()].sort();
  assert(JSON.stringify(actual) === JSON.stringify(expected), 'asset ZIP inventory mismatch');
  for (const file of record.content_verification.files) {
    assert(sha256(entries.get(file.path)) === file.sha256, `asset entry SHA-256 mismatch: ${file.path}`);
  }
}

// Git's object name for a blob, so archive entries can be compared with a tree
// listing directly instead of one `git show` per file.
function blobOid(bytes) {
  const header = Buffer.from(`blob ${bytes.length} `, 'utf8');
  return crypto.createHash('sha1').update(Buffer.concat([header, bytes])).digest('hex');
}

/**
 * #149: claude.ai takes a skill ZIP only with "the skill folder as its root
 * (not a subfolder)" and "the folder name matches your skill's name"; files
 * directly in the ZIP root are "Incorrect structure". Every entry must sit
 * under `<folder>/`, `<folder>/SKILL.md` must exist, and its frontmatter
 * `name` must equal the folder.
 */
function assertSkillFolderLayout(entries, folder) {
  assert(typeof folder === 'string' && /^[a-z0-9-]+$/.test(folder), `skill folder name is invalid: ${folder}`);
  const outside = [...entries.keys()].filter((name) => !name.startsWith(`${folder}/`));
  assert(
    outside.length === 0,
    `archive entries not under ${folder}/ (claude.ai needs the skill folder as the ZIP root): ${outside.join(', ')}`,
  );
  const skillMd = entries.get(`${folder}/SKILL.md`);
  assert(skillMd, `archive has no ${folder}/SKILL.md`);
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(skillMd.toString('utf8'));
  const name = frontmatter && /^name:\s*(.+?)\s*$/m.exec(frontmatter[1]);
  assert(name, `${folder}/SKILL.md has no frontmatter name`);
  assert(name[1] === folder, `${folder}/SKILL.md name is ${name[1]}; the ZIP folder must match the skill name`);
}

/**
 * #149 follow-up: the release also carries `<asset name>.skill`, because the
 * owner's claude.ai "Update" form took a .skill and refused the .zip (the help
 * page lists both for a new skill). The twin is not a second build: it must be
 * named `<zip basename>.skill` and hold the ZIP's exact bytes, so the tag check
 * on the ZIP covers it too.
 */
function assertSkillTwin(assetPath, twinPath) {
  const expectedName = path.basename(assetPath).replace(/\.zip$/, '.skill');
  assert(/\.zip$/.test(path.basename(assetPath)), `the .skill twin belongs to a .zip asset, got ${path.basename(assetPath)}`);
  assert(
    path.basename(twinPath) === expectedName,
    `the .skill twin of ${path.basename(assetPath)} must be named ${expectedName}, got ${path.basename(twinPath)}`,
  );
  assert(fs.existsSync(twinPath) && fs.statSync(twinPath).isFile(), `the .skill twin ${expectedName} is missing`);
  const zipBytes = fs.readFileSync(assetPath);
  const twinBytes = fs.readFileSync(twinPath);
  assert(
    zipBytes.equals(twinBytes),
    `${expectedName} differs from ${path.basename(assetPath)} (sha256 ${sha256(twinBytes)} vs ${sha256(zipBytes)}); the .skill must be the ZIP's bytes`,
  );
  return expectedName;
}

/**
 * The plugin ZIP for claude.ai, ChatGPT and Codex: plugin.json at the root
 * (portable Agent Plugins layout, developers.openai.com/plugins/build/plugins,
 * Plugin structure), .claude-plugin/plugin.json for claude.ai, and the skill
 * under skills/<folder>/. It is not a second build of the skill: every skills/
 * entry must be the skill ZIP's entry, byte for byte, and both manifests must
 * be the tag's blobs. Tags before v1.79.3 published the v1.79.2 layout:
 * prompt-master-X.Y.Z-openai-plugin.zip without .claude-plugin/plugin.json, so
 * that published asset still verifies against its own tag.
 */
function assertPluginAsset({ pluginPath, skillEntries, folder, tag, tree }) {
  const [major, minor, patch] = tag.slice(1).split('.').map(Number);
  const carriesClaudeManifest = major > 1 || (major === 1 && (minor > 79 || (minor === 79 && patch >= 3)));
  const expectedName = `prompt-master-${tag.slice(1)}-${carriesClaudeManifest ? '' : 'openai-'}plugin.zip`;
  assert(path.basename(pluginPath) === expectedName, `the plugin ZIP must be named ${expectedName}, got ${path.basename(pluginPath)}`);
  assert(fs.existsSync(pluginPath) && fs.statSync(pluginPath).isFile(), `the plugin ZIP ${expectedName} is missing`);
  const entries = parseZipEntries(fs.readFileSync(pluginPath));

  const manifestEntries = carriesClaudeManifest ? ['plugin.json', CLAUDE_PLUGIN_MANIFEST_ENTRY] : ['plugin.json'];
  const expected = [...manifestEntries, ...[...skillEntries.keys()].map((name) => `skills/${name}`)].sort();
  const actual = [...entries.keys()].sort();
  const extra = actual.filter((name) => !expected.includes(name));
  const missing = expected.filter((name) => !actual.includes(name));
  assert(
    extra.length === 0 && missing.length === 0,
    `plugin ZIP inventory differs from the skill ZIP plus ${manifestEntries.join(' and ')}: ${[
      ...extra.map((name) => `+${name}`), ...missing.map((name) => `-${name}`),
    ].join(', ')}`,
  );
  const differing = [...skillEntries.keys()].filter((name) => !entries.get(`skills/${name}`).equals(skillEntries.get(name)));
  assert(differing.length === 0, `plugin ZIP skill files differ from the skill ZIP: ${differing.join(', ')}`);

  const manifestBytes = entries.get('plugin.json');
  const oid = tree.get(OPENAI_PLUGIN_MANIFEST_PATH);
  assert(oid, `${tag} carries no ${OPENAI_PLUGIN_MANIFEST_PATH}`);
  assert(blobOid(manifestBytes) === oid, `plugin.json differs from ${tag}:${OPENAI_PLUGIN_MANIFEST_PATH}`);
  const manifest = JSON.parse(manifestBytes.toString('utf8').replace(/^\uFEFF/, ''));
  assert(manifest.$schema === AGENT_PLUGINS_SCHEMA, `plugin.json $schema must be ${AGENT_PLUGINS_SCHEMA}`);
  assert(manifest.name === folder, `plugin.json name is ${manifest.name}; it must be ${folder}`);
  assert(manifest.version === tag.slice(1), `plugin.json version is ${manifest.version}; ${tag} needs ${tag.slice(1)}`);
  const ui = manifest.extensions && manifest.extensions['com.openai'] && manifest.extensions['com.openai'].interface;
  assert(ui && typeof ui === 'object', 'plugin.json has no extensions["com.openai"].interface');
  for (const key of ['displayName', 'shortDescription']) {
    assert(
      typeof ui[key] === 'string' && ui[key].length > 0 && [...ui[key]].length <= OPENAI_LISTING_TEXT_MAX,
      `plugin.json interface.${key} must be 1-${OPENAI_LISTING_TEXT_MAX} characters`,
    );
  }

  if (!carriesClaudeManifest) return { name: expectedName, entryCount: expected.length };
  const claudeBytes = entries.get(CLAUDE_PLUGIN_MANIFEST_ENTRY);
  const claudeOid = tree.get(CLAUDE_PLUGIN_MANIFEST_PATH);
  assert(claudeOid, `${tag} carries no ${CLAUDE_PLUGIN_MANIFEST_PATH}`);
  assert(blobOid(claudeBytes) === claudeOid, `${CLAUDE_PLUGIN_MANIFEST_ENTRY} differs from ${tag}:${CLAUDE_PLUGIN_MANIFEST_PATH}`);
  const claude = JSON.parse(claudeBytes.toString('utf8').replace(/^\uFEFF/, ''));
  assert(claude.name === folder, `${CLAUDE_PLUGIN_MANIFEST_ENTRY} name is ${claude.name}; it must be ${folder}`);
  assert(claude.version === tag.slice(1), `${CLAUDE_PLUGIN_MANIFEST_ENTRY} version is ${claude.version}; ${tag} needs ${tag.slice(1)}`);
  return { name: expectedName, entryCount: expected.length };
}

/**
 * The requested tag supplies both the inventory and the expected blob IDs.
 * From v1.77.2 the plugin-level manifest is also shipped under references/.
 */
function verifyAssetAgainstTag(options = {}) {
  const repoRoot = options.repoRoot || REPO_ROOT;
  const tag = options.tag;
  assert(typeof tag === 'string' && RELEASE_TAG_RX.test(tag), 'tag must be named vX.Y.Z');
  assert(options.assetPath, 'an archive path is required');

  const commit = releaseState.resolveTag(repoRoot, tag);
  assert(commit, `${tag} does not exist; there is nothing to compare the archive against`);

  const manifestBytes = git(['cat-file', 'blob', `${commit}:${RUNTIME_MANIFEST_PATH}`], { repoRoot, buffer: true });
  if (options.manifestPath) {
    assert(fs.readFileSync(options.manifestPath).equals(manifestBytes), `supplied manifest differs from ${tag}:${RUNTIME_MANIFEST_PATH}`);
  }
  const manifest = JSON.parse(manifestBytes.toString('utf8'));
  assert(typeof manifest.root === 'string' && manifest.root, 'runtime manifest has no root');
  assert(Array.isArray(manifest.files) && manifest.files.length > 0, 'runtime manifest lists no files');

  const stat = fs.statSync(options.assetPath);
  assert(stat.isFile(), 'asset path must point to a file');
  const entries = parseZipEntries(fs.readFileSync(options.assetPath));

  // Map each archive entry to its own path in the resolved commit.
  const folder = path.posix.basename(manifest.root);
  assertSkillFolderLayout(entries, folder);
  const actual = [...entries.keys()].map((name) => name.slice(folder.length + 1)).sort();
  const sources = new Map(manifest.files.map((name) => [name, `${manifest.root}/${name}`]));
  assert(sources.size === manifest.files.length, 'runtime manifest contains duplicate file paths');
  const [major, minor, patch] = tag.slice(1).split('.').map(Number);
  const includesManifest = major > 1 || (major === 1 && (minor > 77 || (minor === 77 && patch >= 2)));
  if (includesManifest) {
    assert(folder === 'prompt-master', 'runtime manifest must name the prompt-master skill folder');
    assert(!sources.has(EMBEDDED_MANIFEST_PATH), `runtime manifest lists the reserved archive path ${EMBEDDED_MANIFEST_PATH}`);
    sources.set(EMBEDDED_MANIFEST_PATH, RUNTIME_MANIFEST_PATH);
  }
  const expected = [...sources.keys()].sort();
  const extra = actual.filter((name) => !expected.includes(name));
  const missing = expected.filter((name) => !actual.includes(name));
  assert(
    extra.length === 0 && missing.length === 0,
    `archive inventory differs from the runtime manifest: ${[
      ...extra.map((name) => `+${name}`), ...missing.map((name) => `-${name}`),
    ].join(', ')}`,
  );

  const tree = releaseState.tagTree(repoRoot, commit);
  const mismatched = [];
  for (const [name, tagPath] of sources) {
    const oid = tree.get(tagPath);
    if (!oid) { mismatched.push(`${name} (${tag} carries no ${tagPath})`); continue; }
    if (blobOid(entries.get(`${folder}/${name}`)) !== oid) mismatched.push(`${name} (bytes differ from ${tag})`);
  }
  assert(
    mismatched.length === 0,
    `the archive does not carry the bytes of ${tag}: ${mismatched.join(', ')}`,
  );

  const twin = options.twinPath ? assertSkillTwin(options.assetPath, options.twinPath) : null;
  const plugin = options.pluginPath
    ? assertPluginAsset({ pluginPath: options.pluginPath, skillEntries: entries, folder, tag, tree })
    : null;

  return { tag, commit, entryCount: expected.length, twin, plugin };
}

function parseArgs(argv) {
  const options = {
    recordPath: DEFAULT_RECORD, assetPath: null, verifyGit: true,
    tag: null, manifestPath: null, repoRoot: REPO_ROOT, twinPath: null, pluginPath: null,
  };
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === '--record' || arg === '--asset') {
      assert(argv[index + 1], `${arg} requires a path`);
      options[arg === '--record' ? 'recordPath' : 'assetPath'] = path.resolve(argv[++index]);
    } else if (arg === '--twin') {
      assert(argv[index + 1], '--twin requires a path');
      options.twinPath = path.resolve(argv[++index]);
    } else if (arg === '--plugin-asset') {
      assert(argv[index + 1], '--plugin-asset requires a path');
      options.pluginPath = path.resolve(argv[++index]);
    } else if (arg === '--manifest' || arg === '--repo-root') {
      assert(argv[index + 1], `${arg} requires a path`);
      options[arg === '--manifest' ? 'manifestPath' : 'repoRoot'] = path.resolve(argv[++index]);
    } else if (arg === '--tag') {
      assert(argv[index + 1], '--tag requires a tag name');
      options.tag = argv[++index];
    } else if (arg === '--no-git') options.verifyGit = false;
    else throw new Error(`unknown argument: ${arg}`);
  }
  // Without --tag the record mode runs and never reads these: fail closed.
  assert(!(options.pluginPath || options.twinPath) || options.tag, '--plugin-asset and --twin require --tag');
  return options;
}

function main(argv = process.argv.slice(2)) {
  try {
    const options = parseArgs(argv);
    if (options.tag) {
      const result = verifyAssetAgainstTag(options);
      console.log(`OK provenance: ${result.tag} commit=${result.commit} entries=${result.entryCount} asset=matches-tag-tree${result.twin ? ` twin=${result.twin}:same-bytes` : ''}${result.plugin ? ` plugin=${result.plugin.name}:skill-bytes+tag-manifest` : ''}`);
      return 0;
    }
    const record = JSON.parse(fs.readFileSync(options.recordPath, 'utf8'));
    validateRecord(record, options);
    console.log(`OK provenance: ${record.release} entries=${record.content_verification.entry_count} asset=${options.assetPath ? 'verified' : 'not-supplied'}`);
    return 0;
  } catch (error) {
    console.error(`FAIL provenance: ${error.message}`);
    return 1;
  }
}

if (require.main === module) process.exitCode = main();

module.exports = {
  assertPluginAsset,
  assertSkillFolderLayout,
  assertSkillTwin,
  CANONICAL_ASSET,
  CANONICAL_FILES,
  CANONICAL_PUBLISHED_AT,
  CANONICAL_REF,
  CANONICAL_RELEASE,
  CANONICAL_REPOSITORY,
  CANONICAL_VERIFIED_AT,
  CONTAINER_REASON_CODES,
  DEFAULT_RECORD,
  REPO_ROOT,
  SAFE_GIT_ENV,
  crc32,
  parseArgs,
  parseZipEntries,
  resolveGitCommand,
  sha256,
  blobOid,
  validateRecord,
  verifyAsset,
  verifyAssetAgainstTag,
  verifyGit,
};
