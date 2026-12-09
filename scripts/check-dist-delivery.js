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
// The check that was missing is delivery, not correctness. It is scoped so it
// can only speak when it has something to say, and the two halves are scoped
// differently on purpose (plan §6, Q4):
//
//   - CORRECTNESS runs whenever a ZIP and its sidecar are both present — in CI,
//     in a linked worktree, tagged or not. A pair that disagrees with itself is
//     wrong wherever it is found, and skipping the comparison under
//     GITHUB_ACTIONS left that whole code path unexercised by CI.
//   - DELIVERY (is the artefact here at all?) stays silent in CI, where dist/ is
//     legitimately absent, and until the version is tagged, so it never nags
//     mid-development. It is a WARNING: the release happened, the copy did not,
//     and that is a chore rather than a broken tree.
//
// An ERROR is reserved for an artefact that is present but disagrees with its
// own sidecar, or whose entries are not under prompt-master/ (#149), or whose
// .skill twin is missing or is not the ZIP's bytes, because a wrong artefact is
// worse than an absent one.
//
// Kept out of lint.js proper so it can be exercised directly against fixture
// directories in milliseconds. A guard that is expensive to test is a guard
// that stops being tested.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { resolveTag } = require('./lib/release-state');
const { assertSkillFolderLayout, parseZipEntries } = require('./validate-provenance');

// #149: claude.ai takes the skill folder as the ZIP root, named as the skill.
const SKILL_FOLDER = 'prompt-master';

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

/**
 * @param {{root: string, version: string, hasReleaseTag?: boolean, inCI?: boolean}} opts
 *   `hasReleaseTag` is answered by git when the caller does not supply it; the
 *   answer never comes from files under the repository's internal directory.
 * @returns {{errors: string[], warnings: string[]}}
 */
function checkDistDelivery({ root, version, hasReleaseTag, inCI }) {
  const errors = [];
  const warnings = [];
  if (!version) return { errors, warnings };
  const tagged = hasReleaseTag === undefined
    ? Boolean(resolveTag(root, `v${version}`))
    : Boolean(hasReleaseTag);

  const distDir = path.join(root, 'dist');
  const zipName = `prompt-master-${version}.zip`;
  const shaName = `${zipName}.sha256`;
  const zipPath = path.join(distDir, zipName);
  const shaPath = path.join(distDir, shaName);
  const zipHere = fs.existsSync(zipPath);
  const shaHere = fs.existsSync(shaPath);

  // 1. Correctness — unconditional whenever there is something to compare.
  if (zipHere && shaHere) {
    const actual = sha256(zipPath);
    const recorded = (fs.readFileSync(shaPath, 'utf8').trim().split(/\s+/)[0] || '').toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(recorded)) {
      errors.push(`dist/${shaName} does not contain a sha256 digest`);
    } else if (actual !== recorded) {
      errors.push(
        `dist/${zipName} does not match its sidecar: file is ${actual}, ${shaName} records ${recorded}. ` +
        'One of them is from a different build',
      );
    } else {
      // A self-consistent pair can still be an archive claude.ai refuses: a
      // build from before #149 kept SKILL.md at the ZIP root.
      try {
        assertSkillFolderLayout(parseZipEntries(fs.readFileSync(zipPath)), SKILL_FOLDER);
      } catch (error) {
        errors.push(`dist/${zipName} is not a skill ZIP claude.ai accepts: ${error.message}. Rebuild it with pwsh scripts/package-skill.ps1`);
      }
    }
  } else if (zipHere) {
    errors.push(`dist/${zipName} has no ${shaName} sidecar; an artefact nobody can verify is not a delivered artefact`);
  }

  // 1b. The .skill twin (#149 follow-up): claude.ai's "Update" form took a
  // .skill where it refused the .zip, so the release carries both. The twin is
  // the ZIP's bytes under another name, with its own sidecar; a ZIP without
  // it, or a twin from another build, is not the released pair.
  const skillName = `prompt-master-${version}.skill`;
  const skillShaName = `${skillName}.sha256`;
  const skillPath = path.join(distDir, skillName);
  const skillShaPath = path.join(distDir, skillShaName);
  const skillHere = fs.existsSync(skillPath);
  if (zipHere && !skillHere) {
    errors.push(`dist/${zipName} has no ${skillName} next to it; the release carries both (pwsh scripts/package-skill.ps1 writes them together)`);
  } else if (skillHere && !zipHere) {
    errors.push(`dist/${skillName} has no dist/${zipName}; the .skill is the ZIP's bytes and never travels alone`);
  } else if (skillHere) {
    if (!fs.existsSync(skillShaPath)) {
      errors.push(`dist/${skillName} has no ${skillShaName} sidecar; an artefact nobody can verify is not a delivered artefact`);
    } else {
      const recorded = (fs.readFileSync(skillShaPath, 'utf8').trim().split(/\s+/)[0] || '').toLowerCase();
      const actual = sha256(skillPath);
      if (!/^[0-9a-f]{64}$/.test(recorded)) errors.push(`dist/${skillShaName} does not contain a sha256 digest`);
      else if (actual !== recorded) errors.push(`dist/${skillName} does not match its sidecar: file is ${actual}, ${skillShaName} records ${recorded}`);
    }
    if (!fs.readFileSync(skillPath).equals(fs.readFileSync(zipPath))) {
      errors.push(`dist/${skillName} differs from ${zipName}; the .skill must be the ZIP's bytes. Rebuild both with pwsh scripts/package-skill.ps1`);
    }
  }

  // 2. Delivery — only once the release exists, and never in CI.
  if (!zipHere && tagged && !inCI) {
    warnings.push(
      `v${version} is tagged but dist/${zipName} is missing from this working copy; ` +
      'the release artefact was built elsewhere and never delivered here ' +
      '(pwsh scripts/package-skill.ps1, or copy the published asset into dist/)',
    );
  }

  return { errors, warnings };
}

module.exports = { checkDistDelivery, sha256 };
