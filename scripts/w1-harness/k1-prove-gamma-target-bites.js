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
const SOURCE_DEBT = 'tests/registry/source-kind-debt.json';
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
  // Issue #52 (class B, after root cause): AC-6 asks for a template and a result
  // check only "при требовании точной структуры". The rule in
  // test-golden-regex.js (tests/golden/ac-conditions.json) reads the condition
  // from the request and checks a minimal-by-AC sample; G4/G5 put back the two
  // halves of the 772fb6f state; G6 puts back its template-only mustMatch[2].
  {
    id: 'K1-G4',
    name: 'the no-exact-structure pitch requires a template unconditionally (772fb6f mustMatch[2])',
    file: SCENARIOS,
    editJson: (data) => {
      const s = data.scenarios.find((x) => x.id === 'deck-gamma-api-pitch-soft');
      if (!s) throw new Error('deck-gamma-api-pitch-soft is gone');
      s.mustMatch.push('Recommended setup:[\\s\\S]{0,1500}?(?:templateId|template|шаблон)');
      s.tier.mustMatch.push('form');
    },
    run: GOLDEN,
    // mustMatch[2] is the AC-5 «What you'll get» line since K7 round 4 (orchestrator decision 2026-12-09:
    // AC-5 on every deck), so the pushed template assertion is mustMatch[3].
    expect: ['deck-gamma-api-pitch-soft: mustMatch[3] fails on the minimal-by-AC sample'],
  },
  {
    id: 'K1-G5',
    name: 'the exact-structure pitch gets the 0002 request back (no exact structure), template still required',
    file: SCENARIOS,
    editJson: (data) => {
      const s = data.scenarios.find((x) => x.id === 'deck-gamma-api-pitch-target');
      if (!s) throw new Error('deck-gamma-api-pitch-target is gone');
      s.request = 'Питч-дек для инвесторов, 8 слайдов, через Gamma API. Раунд seed, B2B SaaS для клиник, MRR 1,2 млн руб.';
    },
    run: GOLDEN,
    expect: ['deck-gamma-api-pitch-target: AC-6/exact_structure does not hold (request), so the minimal-by-AC sample', 'must not carry the conditional template', 'must not carry the conditional explicit_boundaries', 'AC-6/exact_structure: deck-* scenarios cover only the case where the condition does not hold'],
  },
  {
    id: 'K1-G6',
    name: 'the exact-structure pitch accepts only the template path again (772fb6f mustMatch[2]; AC-6 also allows explicit card boundaries)',
    file: SCENARIOS,
    editJson: (data) => {
      const s = data.scenarios.find((x) => x.id === 'deck-gamma-api-pitch-target');
      if (!s || !/inputTextBreaks/.test(s.mustMatch[2] || '')) throw new Error('deck-gamma-api-pitch-target mustMatch[2] does not accept explicit card boundaries');
      s.mustMatch[2] = 'Recommended setup:[\\s\\S]{0,1500}?(?:templateId|template|шаблон)';
    },
    run: GOLDEN,
    expect: ['deck-gamma-api-pitch-target: mustMatch[2] fails on the minimal-by-AC sample [K1 good (synthetic, минимальный по AC, путь «явные границы»)'],
  },
  // Issue #51 (after root cause): source kind by surface is a rule in
  // validate-registry.js (tests/registry/source-kind-rules.json); pre-existing
  // violations are data (source-kind-debt.json). S5/S6 restore the two halves
  // of the 772fb6f state: app_modes absent, quality_values backed only by the
  // API reference.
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
    expect: ['claim app_modes has no supporting source', '[SOURCE-KIND] gamma.gamma-app.app app_modes: no source of kind official_support'],
  },
  {
    id: 'K1-S2',
    name: 'app_modes source downgraded from official_support to official_docs (an API-reference kind)',
    file: GAMMA_FACTS,
    editJson: (data) => {
      const source = gammaApp(data).source.find((s) => s.url === AGENT_HELP && s.kind === 'official_support');
      if (!source) throw new Error(`no official_support source ${AGENT_HELP}`);
      source.kind = 'official_docs';
    },
    run: VALIDATE_REGISTRY,
    expect: ['[SOURCE-KIND] gamma.gamma-app.app app_modes: no source of kind official_support'],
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
    run: VALIDATE_REGISTRY,
    expect: ['[SOURCE-KIND] gamma.gamma-app.app app_modes: no stored verbatim quote'],
  },
  {
    id: 'K1-S4',
    name: 'the retrieval method (Firecrawl) of the app_modes help article is dropped',
    file: GAMMA_EVIDENCE,
    editJson: (data) => {
      if (!data.retrieved_via || !data.retrieved_via[AGENT_HELP]) throw new Error(`no retrieved_via for ${AGENT_HELP}`);
      delete data.retrieved_via[AGENT_HELP];
    },
    run: VALIDATE_REGISTRY,
    expect: ['[SOURCE-KIND] gamma.gamma-app.app app_modes: docs/registry-evidence/gamma.json has no retrieved_via'],
  },
  {
    id: 'K1-S5',
    name: 'the app_modes claim the K1 line requires is removed together with its source',
    file: GAMMA_FACTS,
    editJson: (data) => {
      const record = gammaApp(data);
      const before = record.claims.length;
      record.claims = record.claims.filter((c) => c.key !== 'app_modes');
      if (record.claims.length === before) throw new Error('no app_modes claim');
      record.source = record.source.filter((s) => !s.supports.includes('claims.app_modes'));
    },
    run: VALIDATE_REGISTRY,
    expect: ['[SOURCE-KIND] gamma.gamma-app.app: required claim app_modes is missing'],
  },
  {
    id: 'K1-S6',
    name: 'quality_values backed only by the API reference again (official_support source removed)',
    file: GAMMA_FACTS,
    editJson: (data) => {
      const record = gammaApp(data);
      const before = record.source.length;
      record.source = record.source.filter((s) => !(s.kind === 'official_support' && s.supports.includes('claims.quality_values')));
      if (record.source.length === before) throw new Error('no official_support source for claims.quality_values');
    },
    run: VALIDATE_REGISTRY,
    expect: ['[SOURCE-KIND] gamma.gamma-app.app quality_values: no source of kind official_support'],
  },
  {
    id: 'K1-S7',
    name: 'a Gamma app violation is parked on the debt list instead of fixed',
    file: SOURCE_DEBT,
    editJson: (data) => {
      data.debt.push({ id: GAMMA_APP, claim: 'app_modes', problem: 'retrieval' });
    },
    run: VALIDATE_REGISTRY,
    expect: ['[SOURCE-KIND] gamma.gamma-app.app app_modes: now backed; remove it', 'a required claim cannot be on the debt list'],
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
