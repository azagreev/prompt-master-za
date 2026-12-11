#!/usr/bin/env node
'use strict';

// The one place that knows what "the release state" is.
//
// Before this module every release script answered three questions its own way:
// which version is this tree at, does a tag for it exist, and what did that tag
// actually carry. bump-version.ps1 knew three of the four files that carry the
// version (marketplace.json drifted for five releases); lint.js decided a tag
// existed by looking for ref files on disk (so a linked worktree reported the
// release as untagged, and an unreadable repository reported it as tagged); and
// package-skill.ps1 -Upload attached whatever the working tree happened to hold.
//
// The rule this module exists to enforce: release state is read from git — one
// VERSION_FILES list, tags through `git rev-parse`, contents through the tag's
// own tree — never by parsing files under the repository's internal directory.
//
// CommonJS, Node builtins only, no network. Everything here is offline.

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const REPO_ROOT = path.join(__dirname, '..', '..');
const SAFE_GIT_ENV = 'PROMPT_MASTER_SAFE_GIT';
const SEMVER_RX = /^\d+\.\d+\.\d+$/;
const VERSION_IN_JSON_RX = /("version"\s*:\s*")(\d+\.\d+\.\d+)(")/;
const CHANGELOG_HEADING_RX = /^##\s*\[(\d+\.\d+\.\d+)\]/m;
const MARKETPLACE_PLUGIN = 'prompt-master';
const SHA1_RX = /^[0-9a-f]{40}$/;

// Release inputs beyond the version carriers: the bytes that get packaged.
const RUNTIME_PATHSPECS = Object.freeze([
  'plugins/prompt-master/skills/prompt-master',
  'plugins/prompt-master/runtime-manifest.json',
]);

// ---------------------------------------------------------------------------
// reading and writing the version carriers
// ---------------------------------------------------------------------------

function readFileText(root, relative) {
  return fs.readFileSync(path.join(root, relative), 'utf8').replace(/^﻿/, '');
}

function parseJsonText(text, label) {
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${label} is not valid JSON: ${error.message}`);
  }
}

function topLevelVersionOf(text, label) {
  return parseJsonText(text, label).version || null;
}

// `plugins[name=prompt-master].version` as a reader: the marketplace manifest
// lists several plugins in principle, and the entry that carries our version is
// the one named after the plugin, not the first one in the array.
function marketplaceVersionOf(text, label) {
  const doc = parseJsonText(text, label);
  const entry = (doc.plugins || []).find((plugin) => plugin && plugin.name === MARKETPLACE_PLUGIN);
  return entry ? entry.version || null : null;
}

function changelogHeadingOf(text) {
  return text.match(CHANGELOG_HEADING_RX)?.[1] || null;
}

function writeTopLevelVersion(text, next) {
  if (!VERSION_IN_JSON_RX.test(text)) throw new Error('no "version" field to rewrite');
  return text.replace(VERSION_IN_JSON_RX, `$1${next}$3`);
}

// Rewrites the version of one named plugin entry, in either key order, leaving
// every other byte of the document alone.
function writeMarketplaceVersion(text, next) {
  const name = MARKETPLACE_PLUGIN.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const afterName = new RegExp(`("name"\\s*:\\s*"${name}"[\\s\\S]*?"version"\\s*:\\s*")(\\d+\\.\\d+\\.\\d+)(")`);
  if (afterName.test(text)) return text.replace(afterName, `$1${next}$3`);
  const beforeName = new RegExp(`("version"\\s*:\\s*")(\\d+\\.\\d+\\.\\d+)("[\\s\\S]*?"name"\\s*:\\s*"${name}")`);
  if (beforeName.test(text)) return text.replace(beforeName, `$1${next}$3`);
  throw new Error(`no "${MARKETPLACE_PLUGIN}" plugin entry with a version to rewrite`);
}

/**
 * Every file that carries the shipped version. A new carrier belongs here and
 * nowhere else: bump-version.ps1 writes this list, lint.js compares this list,
 * and scripts/test-release-tooling.js (G-01) fails when a shipped JSON file
 * carries the version without being listed.
 */
const VERSION_FILES = Object.freeze([
  Object.freeze({
    path: 'plugins/prompt-master/.claude-plugin/plugin.json',
    kind: 'json',
    key: 'version',
    label: 'Claude plugin.json',
    writable: true,
    read: topLevelVersionOf,
    write: writeTopLevelVersion,
  }),
  Object.freeze({
    path: 'plugins/prompt-master/.codex-plugin/plugin.json',
    kind: 'json',
    key: 'version',
    label: 'Codex plugin.json',
    writable: true,
    read: topLevelVersionOf,
    write: writeTopLevelVersion,
  }),
  Object.freeze({
    // The root manifest of the ChatGPT/Codex plugin ZIP (Plugin Creator upload):
    // package-skill.ps1 ships it as plugin.json next to skills/prompt-master/.
    path: 'packaging/openai-plugin/plugin.json',
    kind: 'json',
    key: 'version',
    label: 'OpenAI plugin package plugin.json',
    writable: true,
    read: topLevelVersionOf,
    write: writeTopLevelVersion,
  }),
  Object.freeze({
    path: '.claude-plugin/marketplace.json',
    kind: 'json',
    key: `plugins[name=${MARKETPLACE_PLUGIN}].version`,
    label: 'marketplace.json',
    writable: true,
    read: marketplaceVersionOf,
    write: writeMarketplaceVersion,
  }),
  Object.freeze({
    path: 'CHANGELOG.md',
    kind: 'changelog-heading',
    key: '## [X.Y.Z]',
    label: 'CHANGELOG.md heading',
    // Written by bump-version.ps1: a new heading is a dated section stub plus a
    // footer link, not a substitution.
    writable: false,
    read: changelogHeadingOf,
    write: null,
  }),
]);

/** The canonical carrier: the file every other copy is compared against. */
const CANONICAL_VERSION_FILE = VERSION_FILES[0].path;

/** @returns {Object<string, string|null>} carrier path -> version */
function readVersions(repoRoot = REPO_ROOT) {
  const versions = {};
  for (const entry of VERSION_FILES) {
    let text;
    try {
      text = readFileText(repoRoot, entry.path);
    } catch (error) {
      throw new Error(`cannot read ${entry.path}: ${error.message}`);
    }
    versions[entry.path] = entry.read(text, entry.path);
  }
  return versions;
}

/**
 * Same, but for the tree of a commit or tag rather than the working copy.
 * `paths` limits the read to those carriers: a base commit older than a new
 * carrier (packaging/openai-plugin/plugin.json from v1.79.2) does not have it.
 */
function readVersionsAt(repoRoot, rev, paths = null) {
  const versions = {};
  for (const entry of VERSION_FILES) {
    if (paths && !paths.includes(entry.path)) continue;
    const spec = `${rev}:${entry.path}`;
    const result = runGit(repoRoot, ['show', spec]);
    if (result.error || result.status !== 0) {
      throw new Error(`cannot read ${entry.path} out of ${rev}: ${gitFailure(result)}`);
    }
    versions[entry.path] = entry.read(result.stdout.replace(/^﻿/, ''), entry.path);
  }
  return versions;
}

/**
 * @returns {{version: string, versions: Object<string, string>}}
 * @throws {Error} naming every disagreeing file
 */
function assertVersionsAgree(repoRoot = REPO_ROOT, versions = null) {
  const found = versions || readVersions(repoRoot);
  const entries = Object.entries(found);
  const unreadable = entries.filter(([, value]) => !value).map(([file]) => file);
  if (unreadable.length) {
    throw new Error(`no version could be read from: ${unreadable.join(', ')}`);
  }
  const distinct = [...new Set(entries.map(([, value]) => value))];
  if (distinct.length !== 1) {
    const detail = entries
      .map(([file, value]) => `${path.basename(file)} (${file}) = ${value}`)
      .join(', ');
    throw new Error(`release version files disagree: ${detail}`);
  }
  return { version: distinct[0], versions: found };
}

/** Writes every carrier this module owns. CHANGELOG.md is not one of them. */
function writeVersion(repoRoot, next) {
  if (!SEMVER_RX.test(String(next))) throw new Error(`not a X.Y.Z version: ${next}`);
  const written = [];
  const manual = [];
  for (const entry of VERSION_FILES) {
    if (!entry.writable) {
      manual.push({ path: entry.path, kind: entry.kind, label: entry.label });
      continue;
    }
    const file = path.join(repoRoot, entry.path);
    const before = readFileText(repoRoot, entry.path);
    let after;
    try {
      after = entry.write(before, next);
    } catch (error) {
      throw new Error(`${entry.path}: ${error.message}`);
    }
    // UTF-8 without a byte-order mark: a mark here breaks strict JSON readers.
    fs.writeFileSync(file, after, { encoding: 'utf8' });
    const readBack = entry.read(readFileText(repoRoot, entry.path), entry.path);
    if (readBack !== next) {
      throw new Error(`${entry.path}: rewrite did not take (reads back ${readBack})`);
    }
    written.push({ path: entry.path, label: entry.label });
  }
  return { version: next, written, manual };
}

// ---------------------------------------------------------------------------
// git
// ---------------------------------------------------------------------------

/**
 * The single git resolution used by every release script: `git` from PATH
 * unless PROMPT_MASTER_SAFE_GIT names an absolute existing file.
 */
function gitExecutable(env = process.env) {
  const configured = env[SAFE_GIT_ENV];
  if (configured === undefined) return 'git';
  if (typeof configured !== 'string' || configured.length === 0) {
    throw new Error(`${SAFE_GIT_ENV} must not be empty`);
  }
  if (!path.isAbsolute(configured)) throw new Error(`${SAFE_GIT_ENV} must be an absolute path`);
  let stat;
  try {
    stat = fs.statSync(configured);
  } catch (error) {
    throw new Error(`${SAFE_GIT_ENV} must point to an existing file: ${error.message}`);
  }
  if (!stat.isFile()) throw new Error(`${SAFE_GIT_ENV} must point to a regular file`);
  return configured;
}

function runGit(repoRoot, args, options = {}) {
  return spawnSync(gitExecutable(), ['-C', repoRoot, ...args], {
    encoding: options.buffer ? null : 'utf8',
    windowsHide: true,
    maxBuffer: options.maxBuffer || 128 * 1024 * 1024,
    stdio: 'pipe',
  });
}

function gitFailure(result) {
  if (result.error) return result.error.message;
  const stderr = (result.stderr || '').toString().trim();
  return stderr || `exit ${result.status}`;
}

// Distinguishes "this repository has no such tag" from "git cannot speak about
// this repository at all". The second is never an answer about tags.
function assertGitUsable(repoRoot) {
  const probe = runGit(repoRoot, ['rev-parse', '--git-dir']);
  if (probe.error || probe.status !== 0) {
    throw new Error(`cannot resolve tags in ${repoRoot}: git failed: ${gitFailure(probe)}`);
  }
}

/**
 * @returns {string|null} the commit a tag points at, or null when no such tag
 * exists. Throws when git itself cannot answer — an unreadable repository is
 * an error, never "the release is tagged".
 */
function resolveTag(repoRoot, name) {
  const result = runGit(repoRoot, ['rev-parse', '--verify', '--quiet', `refs/tags/${name}^{commit}`]);
  if (!result.error && result.status === 0) {
    const sha = (result.stdout || '').trim();
    if (SHA1_RX.test(sha)) return sha;
  }
  assertGitUsable(repoRoot);
  return null;
}

/** @returns {Map<string, string>} repository-relative path -> blob object id */
function tagTree(repoRoot, name) {
  const result = runGit(repoRoot, ['ls-tree', '-r', '-z', `${name}^{tree}`]);
  if (result.error || result.status !== 0) {
    throw new Error(`cannot read the tree of ${name}: ${gitFailure(result)}`);
  }
  const tree = new Map();
  for (const record of result.stdout.split('\0')) {
    if (!record) continue;
    const tab = record.indexOf('\t');
    if (tab < 0) continue;
    const [, type, oid] = record.slice(0, tab).split(/\s+/);
    if (type !== 'blob') continue;
    tree.set(record.slice(tab + 1), oid);
  }
  if (tree.size === 0) throw new Error(`the tree of ${name} holds no files`);
  return tree;
}

function headSha(repoRoot) {
  const result = runGit(repoRoot, ['rev-parse', '--verify', 'HEAD^{commit}']);
  if (result.error || result.status !== 0) {
    throw new Error(`cannot resolve HEAD in ${repoRoot}: ${gitFailure(result)}`);
  }
  return result.stdout.trim();
}

/**
 * @param {string[]} pathspecs
 * @returns {{clean: boolean, entries: string[]}} porcelain lines, untracked included
 */
function isClean(repoRoot, pathspecs = releasePathspecs()) {
  const result = runGit(repoRoot, [
    'status', '--porcelain=v1', '--untracked-files=all', '--', ...pathspecs,
  ]);
  if (result.error || result.status !== 0) {
    throw new Error(`cannot read the status of ${repoRoot}: ${gitFailure(result)}`);
  }
  const entries = result.stdout.split(/\r?\n/).filter(Boolean);
  return { clean: entries.length === 0, entries };
}

/** Everything a release commit must have settled: version carriers plus payload. */
function releasePathspecs() {
  return [...VERSION_FILES.map((entry) => entry.path), ...RUNTIME_PATHSPECS];
}

// ---------------------------------------------------------------------------
// release preflight (used by scripts/release-tag.ps1)
// ---------------------------------------------------------------------------

/**
 * Answers one question: may `vX` be created here, right now? Refusals are
 * collected rather than thrown, so the caller reports all of them at once.
 */
function releasePreflight(repoRoot = REPO_ROOT, requested = null) {
  const report = {
    ok: false, version: null, tag: null, head: null, refusals: [], dirty: [], versions: {},
  };
  if (requested !== null && requested !== undefined && requested !== '') {
    if (!SEMVER_RX.test(requested)) {
      report.refusals.push(`-Version must be X.Y.Z, got: ${requested}`);
      return report;
    }
  }

  try {
    const status = isClean(repoRoot);
    report.dirty = status.entries;
    if (!status.clean) {
      report.refusals.push(
        `release inputs are not committed: ${status.entries.join('; ')}. ` +
        'A tag names a commit, so everything it certifies must be in one',
      );
    }
  } catch (error) {
    report.refusals.push(error.message);
    return report;
  }

  let agreed;
  try {
    agreed = assertVersionsAgree(repoRoot);
    report.versions = agreed.versions;
    report.version = agreed.version;
  } catch (error) {
    report.refusals.push(error.message);
    return report;
  }

  if (requested && requested !== agreed.version) {
    report.refusals.push(
      `the tree is committed at ${agreed.version}, not ${requested}; ` +
      'bump the version files first, or drop -Version',
    );
    return report;
  }

  const tag = `v${agreed.version}`;
  report.tag = tag;

  try {
    const existing = resolveTag(repoRoot, tag);
    if (existing) {
      report.refusals.push(`${tag} already exists (${existing}); a released tag is never moved`);
    }
  } catch (error) {
    report.refusals.push(error.message);
    return report;
  }

  try {
    report.head = headSha(repoRoot);
    const committed = readVersionsAt(repoRoot, 'HEAD');
    const disagreeing = Object.entries(committed)
      .filter(([, value]) => value !== agreed.version)
      .map(([file, value]) => `${path.basename(file)} = ${value}`);
    if (disagreeing.length) {
      report.refusals.push(
        `HEAD does not carry ${agreed.version}: ${disagreeing.join(', ')}`,
      );
    }
  } catch (error) {
    report.refusals.push(error.message);
    return report;
  }

  report.ok = report.refusals.length === 0;
  return report;
}

// ---------------------------------------------------------------------------
// command line (so PowerShell reads the list instead of keeping a second copy)
// ---------------------------------------------------------------------------

function describeVersionFiles() {
  return VERSION_FILES.map((entry) => ({
    path: entry.path, kind: entry.kind, key: entry.key, label: entry.label, writable: entry.writable,
  }));
}

function main(argv) {
  const [command, ...rest] = argv;
  let root = REPO_ROOT;
  const args = [];
  for (let index = 0; index < rest.length; index++) {
    if (rest[index] === '--root') root = path.resolve(rest[++index]);
    else args.push(rest[index]);
  }
  switch (command) {
    case '--list':
      console.log(JSON.stringify(describeVersionFiles(), null, 2));
      return 0;
    case '--read':
      console.log(JSON.stringify(readVersions(root), null, 2));
      return 0;
    case '--version': {
      console.log(assertVersionsAgree(root).version);
      return 0;
    }
    case '--write': {
      const result = writeVersion(root, args[0]);
      console.log(JSON.stringify(result, null, 2));
      return 0;
    }
    case '--tag-sha': {
      const sha = resolveTag(root, args[0]);
      if (sha) console.log(sha);
      return sha ? 0 : 3;
    }
    case '--head-sha':
      console.log(headSha(root));
      return 0;
    case '--preflight': {
      const report = releasePreflight(root, args[0] || null);
      console.log(JSON.stringify(report, null, 2));
      return report.ok ? 0 : 1;
    }
    default:
      console.error('usage: release-state.js --list|--read|--version|--write X.Y.Z|--tag-sha vX.Y.Z|--head-sha|--preflight [X.Y.Z] [--root DIR]');
      return 2;
  }
}

if (require.main === module) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(`ERROR: ${error.message}`);
    process.exitCode = 2;
  }
}

// The installed-skill card in claude.ai shows only the description, so the
// release version opens it: "v1.76.0. Generates ...". Returns an error string
// or null.
function descriptionVersionError(description, version) {
  const want = `v${version}. `;
  if (!version) return null;
  if (!String(description || '').startsWith(want)) {
    return `SKILL.md description must start with "${want}" (the version a user sees on the installed skill card); got "${String(description || '').slice(0, 20)}"`;
  }
  return null;
}

module.exports = {
  CANONICAL_VERSION_FILE,
  REPO_ROOT,
  RUNTIME_PATHSPECS,
  SAFE_GIT_ENV,
  VERSION_FILES,
  assertVersionsAgree,
  descriptionVersionError,
  describeVersionFiles,
  gitExecutable,
  headSha,
  isClean,
  readVersions,
  readVersionsAt,
  releasePathspecs,
  releasePreflight,
  resolveTag,
  tagTree,
  writeVersion,
};
