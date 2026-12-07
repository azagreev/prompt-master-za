#!/usr/bin/env node
'use strict';

// K1 gamma-honesty (docs/specs/0002 AC-6 / A8, path CJ-02) — prove that the
// "card count is a target, not a promise" tests bite.
//
// Same shape as v152-prove-decision-tests-bite.js: the tree is copied once into
// an OS temp directory, each mutation is applied to the copy, the check is run
// from the copy, and the repository is never written to. The checks must pass on
// the unmutated copy (baseline) and fail on every mutation with the expected tag.
//
// The test author does not know the implementer's wording, so the skill-text
// mutations do not use literal anchors inside the new rule. They anchor on the
// two section headings the contract itself reads (Template O, Gamma profile) and
// either put the v1.55.0 promise back or strip one ingredient of the honest rule
// inside those sections only. A mutation that finds nothing to change is a
// FAILURE ("NOT APPLIED"), never a skip.
//
// Before K1 is implemented the baseline of scripts/test-contracts.js is red on
// purpose (the contract finds the v1.55.0 promise), so this harness is red too.
//
//   node scripts/w1-harness/k1-prove-gamma-target-bites.js

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const SKILL = 'plugins/prompt-master/skills/prompt-master';
const TEMPLATES = `${SKILL}/references/templates.md`;
const PROFILE = `${SKILL}/references/profiles/builders-workflows.md`;
const SCENARIOS = 'tests/golden/scenarios.json';
const CONTRACTS = 'scripts/test-contracts.js';
const GOLDEN = 'scripts/test-golden-regex.js';
const GAMMA_FACTS = `${SKILL}/references/facts/gamma.json`;
const GAMMA_EVIDENCE = 'docs/registry-evidence/gamma.json';
const REGISTRY_TEST = 'scripts/test-registry.js';
const VALIDATE_REGISTRY = 'scripts/validate-registry.js';
const GAMMA_APP = 'gamma.gamma-app.app';
const AGENT_HELP = 'https://help.gamma.app/en/articles/15002203-how-do-i-create-with-agent-in-gamma';

function gammaApp(data) {
  const record = data.records.find((r) => r.id === GAMMA_APP);
  if (!record) throw new Error(`${GAMMA_APP} is gone`);
  return record;
}
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', '.idea', '.vs']);

const TEMPLATE_O = '## Template O — Deck / Presentation Brief';
const GAMMA_PROFILE = '## Gamma / AI presentations';

// Applies `edit` to the body of the level-2 section that starts with `heading`.
// Throws when the heading is missing or the edit changes nothing.
function inSection(text, heading, edit) {
  const start = text.indexOf(`${heading}\n`);
  if (start === -1) throw new Error(`heading not found: ${heading}`);
  const bodyStart = start + heading.length + 1;
  const next = text.slice(bodyStart).search(/^#{1,2}\s/m);
  const end = next === -1 ? text.length : bodyStart + next;
  const body = text.slice(bodyStart, end);
  const changed = edit(body);
  if (changed === body) throw new Error(`mutation changed nothing under ${heading}`);
  return text.slice(0, bodyStart) + changed + text.slice(end);
}

function replaceAll(pattern, replacement) {
  return (body) => body.replace(pattern, replacement);
}

const MUTATIONS = [
  {
    id: 'K1-M1',
    name: 'Template O gets the v1.55.0 field back: Card count: [exact N cards — do not leave to default]',
    file: TEMPLATES,
    mutate: (text) => inSection(text, TEMPLATE_O, (body) => body.replace(/```\n/, '```\nCard count: [exact N cards — do not leave to default]\n')),
    run: CONTRACTS,
    expect: ['[K1-CJ02/exact]'],
  },
  {
    id: 'K1-M2',
    name: 'the Gamma profile gets "State an exact requested card count" back',
    file: PROFILE,
    mutate: (text) => inSection(text, GAMMA_PROFILE, (body) => `${body.replace(/\n+$/, '')}\n- State an exact requested card count; never rely on a current default.\n\n`),
    run: CONTRACTS,
    expect: ['[K1-CJ02/exact]'],
  },
  {
    id: 'K1-M3',
    name: 'Template O drops the word "target" from the card count',
    file: TEMPLATES,
    mutate: (text) => inSection(text, TEMPLATE_O, replaceAll(/\btarget(?:ed)?\b/gi, 'requested')),
    run: CONTRACTS,
    expect: ['[K1-CJ02/target]'],
  },
  {
    id: 'K1-M4',
    name: 'the Gamma profile drops the word "target" from the card count',
    file: PROFILE,
    mutate: (text) => inSection(text, GAMMA_PROFILE, replaceAll(/\btarget(?:ed)?\b/gi, 'requested')),
    run: CONTRACTS,
    expect: ['[K1-CJ02/target]'],
  },
  {
    id: 'K1-M5',
    name: 'the exact-structure route loses its check of the generated result',
    files: [TEMPLATES, PROFILE],
    mutate: (text, file) => inSection(text, file === TEMPLATES ? TEMPLATE_O : GAMMA_PROFILE, replaceAll(/\b(?:verif\w*|check\w*|confirm\w*|compare\w*)\b/gi, 'accept')),
    run: CONTRACTS,
    expect: ['[K1-CJ02/verify]'],
  },
  {
    id: 'K1-M6',
    name: 'the inputTextBreaks caveat is dropped',
    files: [TEMPLATES, PROFILE],
    mutate: (text, file) => inSection(text, file === TEMPLATES ? TEMPLATE_O : GAMMA_PROFILE, replaceAll(/inputTextBreaks/g, 'auto')),
    run: CONTRACTS,
    expect: ['[K1-CJ02/breaks]'],
  },
  {
    id: 'K1-G1',
    name: 'deck-gamma-api-pitch-target loses its "exactly / ровно 8" ban',
    file: SCENARIOS,
    editJson: (data) => {
      const s = data.scenarios.find((x) => x.id === 'deck-gamma-api-pitch-target');
      if (!s || s.mustNotMatch.length !== 2) throw new Error('deck-gamma-api-pitch-target mustNotMatch is not the expected pair');
      s.mustNotMatch[0] = 'K1-G1-never-matches';
    },
    run: GOLDEN,
    expect: ['deck-gamma-api-pitch-target: mustNotMatch[0] is caught by no expectedPass:false fixture'],
  },
  {
    id: 'K1-G2',
    name: 'deck-gamma-api-pitch-target no longer requires the count as a target',
    file: SCENARIOS,
    editJson: (data) => {
      const s = data.scenarios.find((x) => x.id === 'deck-gamma-api-pitch-target');
      if (!s) throw new Error('deck-gamma-api-pitch-target is gone');
      s.mustMatch[0] = '[\\s\\S]';
    },
    run: GOLDEN,
    expect: ['deck-gamma-api-pitch-target: mustMatch[0] is caught by no expectedPass:false fixture'],
  },
  {
    id: 'K1-G3',
    name: 'deck-gamma-classic-breaks lets numCards be set next to inputTextBreaks',
    file: SCENARIOS,
    editJson: (data) => {
      const s = data.scenarios.find((x) => x.id === 'deck-gamma-classic-breaks');
      if (!s) throw new Error('deck-gamma-classic-breaks is gone');
      s.mustNotMatch[0] = 'K1-G3-never-matches';
    },
    run: GOLDEN,
    expect: ['deck-gamma-classic-breaks: mustNotMatch[0] is caught by no expectedPass:false fixture'],
  },
  // Issue #51: app claims must be backed by official_support|official_docs
  // with a stored verbatim quote. S1 is caught by the pre-existing
  // validate-registry rule; S2-S4 only by test-registry.js [K1-APP-SRC].
  {
    id: 'K1-S1',
    name: 'Gamma app record loses its official_support source for app_modes',
    file: GAMMA_FACTS,
    editJson: (data) => {
      const record = gammaApp(data);
      const before = record.source.length;
      record.source = record.source.filter((s) => !(s.kind === 'official_support' && s.supports.includes('claims.app_modes')));
      if (record.source.length === before) throw new Error('no official_support source for claims.app_modes');
    },
    run: VALIDATE_REGISTRY,
    expect: ['claim app_modes has no supporting source'],
  },
  {
    id: 'K1-S2',
    name: 'app_modes source downgraded from official_support to official_announcement',
    file: GAMMA_FACTS,
    editJson: (data) => {
      const source = gammaApp(data).source.find((s) => s.url === AGENT_HELP && s.kind === 'official_support');
      if (!source) throw new Error(`no official_support source ${AGENT_HELP}`);
      source.kind = 'official_announcement';
    },
    run: REGISTRY_TEST,
    expect: ['[K1-APP-SRC] gamma.gamma-app.app app_modes: no official_support|official_docs source'],
  },
  {
    id: 'K1-S3',
    name: 'verbatim quotes for the app_modes help article are dropped from registry evidence',
    file: GAMMA_EVIDENCE,
    editJson: (data) => {
      const sources = data.records[GAMMA_APP];
      if (!sources || !sources[AGENT_HELP]) throw new Error(`no stored quotes for ${AGENT_HELP}`);
      delete sources[AGENT_HELP];
    },
    run: REGISTRY_TEST,
    expect: ['[K1-APP-SRC] gamma.gamma-app.app app_modes: no official_support|official_docs source'],
  },
  {
    id: 'K1-S4',
    name: 'a new app claim is added with only an official_announcement source',
    file: GAMMA_FACTS,
    editJson: (data) => {
      const record = gammaApp(data);
      record.claims.push({ key: 'k1_s4_unsourced', value: 'x' });
      record.source.push({ url: 'https://gamma.app/blog/k1-s4', kind: 'official_announcement', supports: ['claims.k1_s4_unsourced'] });
    },
    run: REGISTRY_TEST,
    expect: ['[K1-APP-SRC] gamma.gamma-app.app k1_s4_unsourced: no official_support|official_docs source'],
  },
];

function copyTree(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      copyTree(path.join(from, entry.name), path.join(to, entry.name));
    } else if (entry.isFile()) {
      fs.copyFileSync(path.join(from, entry.name), path.join(to, entry.name));
    }
  }
}

function runCheck(sandbox, script) {
  const result = spawnSync(process.execPath, [path.join(sandbox, script)], {
    cwd: sandbox,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, NO_LIVE_MODEL_CALLS: '1' },
  });
  return { status: result.status, output: `${result.stdout || ''}${result.stderr || ''}` };
}

module.exports = { MUTATIONS };
if (require.main !== module) return;

const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-k1-bite-'));
process.on('exit', () => {
  try { fs.rmSync(sandbox, { recursive: true, force: true }); } catch { /* a leftover temp dir is not a failure */ }
});
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(signal, () => process.exit(130));

copyTree(ROOT, sandbox);

let baselineFailures = 0;
for (const script of [...new Set(MUTATIONS.map((m) => m.run))].sort()) {
  const { status, output } = runCheck(sandbox, script);
  if (status === 0) console.log(`BASELINE OK   ${script}`);
  else {
    baselineFailures += 1;
    console.log(`BASELINE FAIL ${script} — the unmutated copy does not pass, so a failing mutation below proves nothing`);
    console.log(output.split('\n').filter((line) => /^(FAIL|\s+\[K1)/.test(line)).slice(0, 10).map((line) => `    ${line}`).join('\n'));
  }
}
console.log('');

let bit = 0;
let notApplied = 0;
for (const mutation of MUTATIONS) {
  const files = mutation.files || [mutation.file];
  const originals = new Map(files.map((file) => [file, fs.readFileSync(path.join(sandbox, file), 'utf8')]));
  let problem = '';
  let changedAny = false;
  for (const file of files) {
    try {
      const original = originals.get(file);
      let next;
      if (mutation.editJson) {
        const data = JSON.parse(original);
        mutation.editJson(data);
        next = `${JSON.stringify(data, null, 2)}\n`;
      } else {
        next = mutation.mutate(original, file);
      }
      fs.writeFileSync(path.join(sandbox, file), next);
      changedAny = true;
    } catch (error) {
      // A multi-file mutation may find its ingredient in only one of the files.
      if (!mutation.files) problem = error.message;
    }
  }
  if (!changedAny && !problem) problem = 'nothing to mutate in any file';
  if (problem) {
    notApplied += 1;
    console.log(`NOT APPLIED   ${mutation.id.padEnd(6)} ${mutation.name}`);
    console.log(`    ${problem} — this assertion was NOT proven`);
  } else {
    const { status, output } = runCheck(sandbox, mutation.run);
    const missing = mutation.expect.filter((needle) => !output.includes(needle));
    const ok = status !== 0 && missing.length === 0;
    if (ok) bit += 1;
    console.log(`${(ok ? 'BITES' : 'DID NOT BITE').padEnd(13)} ${mutation.id.padEnd(6)} ${mutation.name}`);
    if (!ok) {
      console.log(`    ran ${mutation.run}, exit ${status}`);
      for (const needle of missing) console.log(`    expected in the output: ${needle}`);
    }
  }
  for (const [file, original] of originals) fs.writeFileSync(path.join(sandbox, file), original);
}

console.log(`\n${bit}/${MUTATIONS.length} mutations were caught${notApplied ? ` (${notApplied} never applied)` : ''}`);
if (baselineFailures) console.error(`${baselineFailures} check(s) failed on the unmutated copy`);
if (bit !== MUTATIONS.length || notApplied || baselineFailures) process.exitCode = 1;
