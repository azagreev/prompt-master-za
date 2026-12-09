#!/usr/bin/env node
'use strict';

// Prove that the dist-delivery check fires when delivery fails, and stays quiet
// when there is nothing to say.
//
// Written the same day the defect it guards was found: v1.43.0, v1.43.1, v1.44.0
// and v1.45.0 were all published without their artefact ever reaching the owner's
// working copy, and every gate ran green. A guard added in response to that is
// worth nothing unless something demonstrates it would have spoken up — so case
// "tagged, artefact absent" below is the exact historical failure, reproduced.
//
// Runs against throwaway fixture directories rather than the real tree: it costs
// milliseconds, so it can sit in the gate instead of being a manual ritual.
//
//   node scripts/w1-harness/v145-prove-dist-delivery.js

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { checkDistDelivery } = require('../check-dist-delivery');
const { buildZip } = require('../lib/zip-fixture');

const temps = [];
function cleanup() {
  for (const dir of temps.splice(0)) {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* already on the way out */ }
  }
}
process.on('exit', cleanup);
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) {
  process.on(signal, () => { cleanup(); process.exit(1); });
}
process.on('uncaughtException', (error) => { cleanup(); throw error; });

const VERSION = '9.9.9';
const ZIP = `prompt-master-${VERSION}.zip`;
const SKILL = `prompt-master-${VERSION}.skill`;

const SKILL_MD = '---\nname: prompt-master\ndescription: fixture\n---\n\nBody.\n';
// #149: the delivered archive holds the skill folder prompt-master/ as its root.
const LAYOUTS = {
  folder: () => buildZip([['prompt-master/SKILL.md', SKILL_MD, 8], ['prompt-master/references/a.md', 'ref\n', 8]]),
  root: () => buildZip([['SKILL.md', SKILL_MD, 8], ['references/a.md', 'ref\n', 8]]),
  notzip: () => Buffer.from('not really a zip'),
};

// Build a fixture repo root. `zip` writes the archive; `sidecar` is either
// 'correct', 'wrong', 'garbage', or null for absent; `layout` picks the bytes.
// `skill` is the .skill twin (#149 follow-up): 'same' copies the ZIP bytes,
// 'differs' writes other bytes, null leaves it out; `skillSidecar` as `sidecar`.
function writeSidecar(file, bytes, kind) {
  const real = crypto.createHash('sha256').update(bytes).digest('hex');
  const digest = kind === 'correct' ? real
    : kind === 'wrong' ? 'f'.repeat(64)
      : 'this is not a digest';
  fs.writeFileSync(`${file}.sha256`, `${digest}  ${path.basename(file)}\n`);
}

function fixture({ zip = true, sidecar = 'correct', layout = 'folder', skill = 'same', skillSidecar = 'correct' } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-dist-'));
  temps.push(root);
  const dist = path.join(root, 'dist');
  fs.mkdirSync(dist);
  if (zip) {
    const bytes = LAYOUTS[layout]();
    fs.writeFileSync(path.join(dist, ZIP), bytes);
    if (sidecar) writeSidecar(path.join(dist, ZIP), bytes, sidecar);
    if (skill) {
      const skillBytes = skill === 'same' ? bytes : Buffer.concat([bytes, Buffer.from('x')]);
      fs.writeFileSync(path.join(dist, SKILL), skillBytes);
      if (skillSidecar) writeSidecar(path.join(dist, SKILL), skillBytes, skillSidecar);
    }
  }
  return root;
}

const CASES = [
  {
    name: 'CI, nothing built — silent (dist/ is legitimately absent there)',
    opts: () => ({ root: fixture({ zip: false }), version: VERSION, hasReleaseTag: true, inCI: true }),
    expect: { errors: 0, warnings: 0 },
  },
  {
    name: 'untagged version, nothing built — silent (no nagging mid-development)',
    opts: () => ({ root: fixture({ zip: false }), version: VERSION, hasReleaseTag: false, inCI: false }),
    expect: { errors: 0, warnings: 0 },
  },
  {
    name: 'THE HISTORICAL FAILURE: tagged, artefact never delivered here',
    opts: () => ({ root: fixture({ zip: false }), version: VERSION, hasReleaseTag: true, inCI: false }),
    expect: { errors: 0, warnings: 1, warningIncludes: 'never delivered here' },
  },
  {
    name: 'artefact present, sidecar missing — error',
    opts: () => ({ root: fixture({ sidecar: null }), version: VERSION, hasReleaseTag: true, inCI: false }),
    expect: { errors: 1, warnings: 0, errorIncludes: 'no ' + ZIP + '.sha256 sidecar' },
  },
  {
    name: 'artefact present, sidecar records a different build — error',
    opts: () => ({ root: fixture({ sidecar: 'wrong' }), version: VERSION, hasReleaseTag: true, inCI: false }),
    expect: { errors: 1, warnings: 0, errorIncludes: 'does not match its sidecar' },
  },
  {
    name: 'sidecar is not a digest at all — error',
    opts: () => ({ root: fixture({ sidecar: 'garbage' }), version: VERSION, hasReleaseTag: true, inCI: false }),
    expect: { errors: 1, warnings: 0, errorIncludes: 'does not contain a sha256 digest' },
  },
  {
    name: '#149: pair agrees, but SKILL.md sits at the ZIP root — error',
    opts: () => ({ root: fixture({ layout: 'root' }), version: VERSION, hasReleaseTag: true, inCI: false }),
    expect: { errors: 1, warnings: 0, errorIncludes: 'not under prompt-master/' },
  },
  {
    name: 'pair agrees, but the bytes are not a ZIP — error',
    opts: () => ({ root: fixture({ layout: 'notzip' }), version: VERSION, hasReleaseTag: true, inCI: false }),
    expect: { errors: 1, warnings: 0, errorIncludes: 'is not a skill ZIP claude.ai accepts' },
  },
  {
    name: '#149: ZIP pair delivered, but no .skill next to it — error',
    opts: () => ({ root: fixture({ skill: null }), version: VERSION, hasReleaseTag: true, inCI: false }),
    expect: { errors: 1, warnings: 0, errorIncludes: `no ${SKILL}` },
  },
  {
    name: '#149: .skill is not byte for byte the ZIP — error',
    opts: () => ({ root: fixture({ skill: 'differs' }), version: VERSION, hasReleaseTag: true, inCI: false }),
    expect: { errors: 1, warnings: 0, errorIncludes: `${SKILL} differs from ${ZIP}` },
  },
  {
    name: '#149: .skill without its sidecar — error',
    opts: () => ({ root: fixture({ skillSidecar: null }), version: VERSION, hasReleaseTag: true, inCI: false }),
    expect: { errors: 1, warnings: 0, errorIncludes: `no ${SKILL}.sha256 sidecar` },
  },
  {
    name: '#149: .skill sidecar records a different build — error',
    opts: () => ({ root: fixture({ skillSidecar: 'wrong' }), version: VERSION, hasReleaseTag: true, inCI: false }),
    expect: { errors: 1, warnings: 0, errorIncludes: `${SKILL} does not match its sidecar` },
  },
  {
    name: 'delivered and verifiable — silent',
    opts: () => ({ root: fixture(), version: VERSION, hasReleaseTag: true, inCI: false }),
    expect: { errors: 0, warnings: 0 },
  },
  {
    name: 'no version resolved — silent rather than guessing',
    opts: () => ({ root: fixture({ zip: false }), version: '', hasReleaseTag: true, inCI: false }),
    expect: { errors: 0, warnings: 0 },
  },
];

let passed = 0;
let failed = 0;
for (const c of CASES) {
  const { errors, warnings } = checkDistDelivery(c.opts());
  const problems = [];
  if (errors.length !== c.expect.errors) problems.push(`expected ${c.expect.errors} error(s), got ${errors.length}: ${JSON.stringify(errors)}`);
  if (warnings.length !== c.expect.warnings) problems.push(`expected ${c.expect.warnings} warning(s), got ${warnings.length}: ${JSON.stringify(warnings)}`);
  if (c.expect.errorIncludes && !errors.some((e) => e.includes(c.expect.errorIncludes))) {
    problems.push(`no error mentioned ${JSON.stringify(c.expect.errorIncludes)}`);
  }
  if (c.expect.warningIncludes && !warnings.some((w) => w.includes(c.expect.warningIncludes))) {
    problems.push(`no warning mentioned ${JSON.stringify(c.expect.warningIncludes)}`);
  }
  if (problems.length) {
    failed += 1;
    console.error(`FAIL  ${c.name}`);
    for (const problem of problems) console.error(`      ${problem}`);
  } else {
    passed += 1;
    console.log(`ok    ${c.name}`);
  }
}

cleanup();
if (failed) {
  console.error(`\n${failed}/${passed + failed} dist-delivery cases failed`);
  process.exitCode = 1;
} else {
  console.log(`\nOK: ${passed}/${passed} dist-delivery cases passed`);
}
