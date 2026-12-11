#!/usr/bin/env node
'use strict';

// Version in the feature PR (owner decision 2026-12-08, dev-process report, step 1).
//
// A pull request that changes what the skill ships must carry the new version
// itself: all carriers bumped and a CHANGELOG section (lint.js and
// test-release-workflow.js already hold those two). release.yml then publishes
// automatically once CI on main is green. Before this, the bump went in a
// separate "version PR", one more full CI on the same content and 11-57 minutes
// between the feature merge and the release.
//
// The question answered here: did the payload change since the latest release
// tag, and if so, is the committed version a new one?
//   - payload = RUNTIME_PATHSPECS from scripts/lib/release-state.js, minus the
//     fact registry (references/facts/): the scheduled registry bot refreshes
//     dates there and cannot bump a version, so registry data ships with the
//     next release, as it did before;
//   - "new" = strictly greater than the latest vX.Y.Z tag and not tagged yet;
//   - on a pull request (GITHUB_BASE_REF, or --base <ref>), a PR that changes
//     the payload against its base must also carry a version greater than the
//     base's. Otherwise two PRs merged before the first one is tagged both pass
//     the tag comparison with the same number, and release.yml publishes only
//     the first (Codex review on PR 104).
//
// Offline; git only. Without any release tag (a shallow clone) the check cannot
// answer: it skips with a note locally and fails under GITHUB_ACTIONS, where
// ci.yml checks out full history with tags.

const path = require('path');
const { spawnSync } = require('child_process');
const {
  CANONICAL_VERSION_FILE,
  REPO_ROOT,
  RUNTIME_PATHSPECS,
  assertVersionsAgree,
  gitExecutable,
  readVersionsAt,
} = require('./lib/release-state');

const FACTS_PATHSPEC = 'plugins/prompt-master/skills/prompt-master/references/facts';
const TAG_RX = /^v(\d+)\.(\d+)\.(\d+)$/;

function parse(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(version));
  return match ? match.slice(1).map(Number) : null;
}

function compare(a, b) {
  const x = parse(a);
  const y = parse(b);
  if (!x || !y) throw new Error(`not X.Y.Z: ${!x ? a : b}`);
  for (let i = 0; i < 3; i += 1) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

/**
 * Pure decision, tested directly.
 * @param {{latestTag: string|null, payloadChanged: boolean, version: string, versionTagged: boolean}} state
 * @returns {{ok: boolean, skip?: boolean, message: string}}
 */
function decide({ latestTag, payloadChanged, version, versionTagged, base = null }) {
  if (base && base.payloadChanged && compare(version, base.version) <= 0) {
    return { ok: false, message: `this PR changes the payload against ${base.ref}, but its version ${version} is not greater than the base's ${base.version} (merged, maybe not released yet): take the next free number` };
  }
  if (!latestTag) return { ok: true, skip: true, message: 'no vX.Y.Z tag visible; cannot compare (shallow clone?)' };
  const latest = latestTag.slice(1);
  if (!payloadChanged) return { ok: true, message: `payload unchanged since ${latestTag}; no bump needed` };
  if (versionTagged) {
    return { ok: false, message: `payload changed since ${latestTag}, but v${version} is already tagged: bump the version in every carrier and add a CHANGELOG section (version in the feature PR)` };
  }
  if (compare(version, latest) <= 0) {
    return { ok: false, message: `payload changed since ${latestTag}, but version ${version} is not greater than ${latest}: take the next free number` };
  }
  return { ok: true, message: `payload changed since ${latestTag}; ${version} is new and will be released after merge` };
}

function git(root, args) {
  const result = spawnSync(gitExecutable(), ['-C', root, ...args], { encoding: 'utf8', windowsHide: true });
  if (result.error) throw new Error(`git ${args[0]} failed: ${result.error.message}`);
  return result;
}

function latestReleaseTag(root) {
  const result = git(root, ['tag', '--list', 'v*']);
  if (result.status !== 0) throw new Error(`git tag failed: ${(result.stderr || '').trim()}`);
  const tags = result.stdout.split(/\r?\n/).filter((tag) => TAG_RX.test(tag));
  tags.sort((a, b) => compare(b.slice(1), a.slice(1)));
  return tags[0] || null;
}

function payloadChangedSince(root, rev) {
  const pathspecs = [...RUNTIME_PATHSPECS, `:(exclude)${FACTS_PATHSPEC}`];
  const result = git(root, ['diff', '--quiet', rev, 'HEAD', '--', ...pathspecs]);
  if (result.status === 0) return false;
  if (result.status === 1) return true;
  throw new Error(`git diff ${rev} HEAD failed: ${(result.stderr || '').trim()}`);
}

function baseState(root, ref) {
  if (!ref) return null;
  const mergeBase = git(root, ['merge-base', ref, 'HEAD']);
  if (mergeBase.status !== 0) throw new Error(`no merge base with ${ref}: ${(mergeBase.stderr || '').trim()}`);
  const sha = mergeBase.stdout.trim();
  return { ref, version: readVersionsAt(root, sha, [CANONICAL_VERSION_FILE])[CANONICAL_VERSION_FILE], payloadChanged: payloadChangedSince(root, sha) };
}

function isTagged(root, version) {
  return git(root, ['rev-parse', '--verify', '--quiet', `refs/tags/v${version}^{commit}`]).status === 0;
}

function inspect(root = REPO_ROOT, baseRef = null) {
  const { version } = assertVersionsAgree(root);
  const base = baseState(root, baseRef);
  const latestTag = latestReleaseTag(root);
  if (!latestTag) return { version, ...decide({ latestTag, payloadChanged: false, version, versionTagged: false, base }) };
  return {
    version,
    ...decide({ latestTag, payloadChanged: payloadChangedSince(root, latestTag), version, versionTagged: isTagged(root, version), base }),
  };
}

function main(argv) {
  const rootFlag = argv.indexOf('--root');
  const root = rootFlag >= 0 ? path.resolve(argv[rootFlag + 1] || '') : REPO_ROOT;
  const baseFlag = argv.indexOf('--base');
  const baseRef = baseFlag >= 0 ? argv[baseFlag + 1] : (process.env.GITHUB_BASE_REF ? `origin/${process.env.GITHUB_BASE_REF}` : null);
  let report;
  try {
    report = inspect(root, baseRef);
  } catch (error) {
    console.log(`FAIL version-bump: ${error.message}`);
    return 1;
  }
  if (report.skip && process.env.GITHUB_ACTIONS) {
    console.log(`FAIL version-bump: ${report.message} (CI must check out tags)`);
    return 1;
  }
  console.log(`${report.ok ? (report.skip ? 'SKIP' : 'ok') : 'FAIL'} version-bump (${CANONICAL_VERSION_FILE} = ${report.version}): ${report.message}`);
  return report.ok ? 0 : 1;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { FACTS_PATHSPEC, compare, decide, inspect, latestReleaseTag };
