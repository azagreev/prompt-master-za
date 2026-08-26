#!/usr/bin/env node
'use strict';

// Does the released artefact actually exist in THIS working copy?
//
// `dist/` is gitignored, so a build never travels with a branch. Releases
// v1.43.0, v1.43.1, v1.44.0 and v1.45.0 were each packaged inside a scratch
// clone and published straight from there, leaving the owner's working copy
// with nothing newer than v1.42.0. Three releases in a row, and the gate stayed
// green the whole time: the only dist check ran solely when `dist/` already
// existed, and asked whether the zip and its sidecar came in pairs — never
// whether the current version was among them.
//
// The check that was missing is delivery, not correctness. It is deliberately
// scoped so it can only speak when it has something to say:
//
//   - silent in CI, where dist/ is legitimately absent;
//   - silent until the version is tagged, so it never nags mid-development;
//   - a WARNING when the artefact is missing — the release happened, the copy
//     did not, and that is a chore rather than a broken tree;
//   - an ERROR when the artefact is present but its bytes disagree with its
//     own sidecar, because a wrong artefact is worse than an absent one.
//
// Kept out of lint.js proper so it can be exercised directly against fixture
// directories in milliseconds. A guard that is expensive to test is a guard
// that stops being tested.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

/**
 * @param {{root: string, version: string, hasReleaseTag: boolean, inCI: boolean}} opts
 * @returns {{errors: string[], warnings: string[]}}
 */
function checkDistDelivery({ root, version, hasReleaseTag, inCI }) {
  const errors = [];
  const warnings = [];
  if (!version) return { errors, warnings };
  if (inCI) return { errors, warnings };

  const distDir = path.join(root, 'dist');
  const zipName = `prompt-master-${version}.zip`;
  const shaName = `${zipName}.sha256`;
  const zipPath = path.join(distDir, zipName);
  const shaPath = path.join(distDir, shaName);
  const zipHere = fs.existsSync(zipPath);
  const shaHere = fs.existsSync(shaPath);

  if (!hasReleaseTag) {
    // Before the tag there is nothing to have delivered. Say nothing.
    return { errors, warnings };
  }

  if (!zipHere) {
    warnings.push(
      `v${version} is tagged but dist/${zipName} is missing from this working copy; ` +
      'the release artefact was built elsewhere and never delivered here ' +
      '(pwsh scripts/package-skill.ps1, or copy the published asset into dist/)',
    );
    return { errors, warnings };
  }

  if (!shaHere) {
    errors.push(`dist/${zipName} has no ${shaName} sidecar; an artefact nobody can verify is not a delivered artefact`);
    return { errors, warnings };
  }

  const actual = sha256(zipPath);
  const recorded = (fs.readFileSync(shaPath, 'utf8').trim().split(/\s+/)[0] || '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(recorded)) {
    errors.push(`dist/${shaName} does not contain a sha256 digest`);
  } else if (actual !== recorded) {
    errors.push(
      `dist/${zipName} does not match its sidecar: file is ${actual}, ${shaName} records ${recorded}. ` +
      'One of them is from a different build',
    );
  }

  return { errors, warnings };
}

module.exports = { checkDistDelivery, sha256 };
