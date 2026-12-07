#!/usr/bin/env node
'use strict';

// K3 `presentations-ref` (docs/specs/0003) — prove that the K3 tests bite.
//
// Written by the test author before the implementation exists. It never writes
// inside the repository: it copies the tree into an OS temp directory and runs
// the checks there (the scripts resolve their repo root from __dirname).
//
//   1. BEFORE   — on the tree as it is, the K3 contracts must be red when
//                 references/presentations.md does not exist yet (main), and
//                 green once the executor has implemented K3.
//   2. SAMPLE   — when presentations.md is absent, the copy gets a sample
//                 implementation (the minimal shape the contracts ask for);
//                 every check below must then be green. After K3 lands, the
//                 real implementation is used instead and no sample is applied.
//   3. MUTATE   — each mutation damages one rule; the named check must turn red.
//                 A mutation whose anchor is not found is a FAILURE, never a skip.
//
// Offline: no network, no model calls, no Claude CLI.
//
//   node scripts/w1-harness/k3-prove-presentations-bite.js

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const SKILL = 'plugins/prompt-master/skills/prompt-master';
const SKILL_MD = `${SKILL}/SKILL.md`;
const PRES = `${SKILL}/references/presentations.md`;
const PROFILES = `${SKILL}/references/tool-profiles.md`;
const MANIFEST = 'plugins/prompt-master/runtime-manifest.json';
const SCENARIOS = 'tests/golden/scenarios.json';
const FIXTURES = 'tests/golden/offline-fixtures.json';
const TABLE = 'tests/contract/decision-table.json';
const SOURCES = 'docs/sources.md';

const CONTRACTS = 'scripts/test-contracts.js';
const REACH = 'scripts/test-reachability.js';
const GOLDEN = 'scripts/test-golden-regex.js';
const DECISION = 'scripts/test-decision-table.js';
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', '.idea', '.vs']);

// ---------------------------------------------------------------------------
// Sample implementation: used only when the tree has no presentations.md yet.
// It is a test fixture, not the executor's text.
// ---------------------------------------------------------------------------
const SAMPLE_PRESENTATIONS = `# Presentations

Loaded when the requested artifact is a presentation (SKILL.md, Reference Files), whatever the route. SKILL.md keeps the order of slots and the question budget, and wins on any conflict. Load one section at a time.

## Questions

Ask a meaning fork only when its answer changes the brief and cannot be inferred from the request; deck count, density, theme, and images stay knobs.

## Narratives

Pick the narrative structure from the presentation type.

## Charts

One chart per conclusion; each chart states its message.

## Density

Density follows how the deck is shown: live, read, or hybrid.

## Data grounding

Numbers come only from the user's materials or stay \`[placeholder]\`.

## Layout defaults

Hard rules: no overflow, overlap, or content outside the slide; text contrast at least 4.5:1 (3:1 for large text); bar and column axes start at zero; no 3D pie and no dual Y axes; at least 0.5 in from the slide edge.

## Adapters

A tool without its own adapter gets the general brief; brand and theme go to the tool's settings.
`;

const SAMPLE_TIE_BREAK = `### Presentation tie-break

Generic deck words mark the artifact type, not a route: presentation, deck, slides, pitch deck, .pptx, «презентация», «преза», «слайды», «питч-дек», «колода», «доклад со слайдами». They load the presentation reference (SKILL.md, Reference Files). Select the Gamma row only when Gamma is named. With no named tool, ask the ordinary target question; a deck for a named tool such as Claude uses that tool's row. "Copilot" alone stays GitHub Copilot; only Copilot in PowerPoint or PowerPoint Copilot is a deck tool. A pitch without "deck" and a keynote in the sense of a talk are not triggers.

`;

function applySample(dir) {
  const skillFile = path.join(dir, SKILL_MD);
  let skill = fs.readFileSync(skillFile, 'utf8');
  const before = skill;
  skill = skill.replace('Three files are conditional and named nowhere else:', 'Four files are conditional and named nowhere else:');
  skill = skill.replace(
    '; and [intent.md](references/intent.md) before an `Assumed goal:` line, or when the request names a method or step with no stated purpose, result, or recipient.',
    '; [intent.md](references/intent.md) before an `Assumed goal:` line, or when the request names a method or step with no stated purpose, result, or recipient; and [presentations.md](references/presentations.md) when the requested artifact is a presentation (slides, deck, pitch deck, .pptx), whatever the route.'
  );
  if (skill === before || !skill.includes('Four files') || !skill.includes('[presentations.md]')) throw new Error('sample: SKILL.md anchors not found');
  fs.writeFileSync(skillFile, skill);

  const manifestFile = path.join(dir, MANIFEST);
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  manifest.files.push('references/presentations.md');
  manifest.files.sort();
  fs.writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);

  fs.writeFileSync(path.join(dir, PRES), SAMPLE_PRESENTATIONS);

  const profilesFile = path.join(dir, PROFILES);
  let profiles = fs.readFileSync(profilesFile, 'utf8');
  const rowBefore = '| **Gamma / AI presentations** | Gamma, slides, deck, presentation |';
  if (!profiles.includes(rowBefore) || !profiles.includes('## Routing index')) throw new Error('sample: tool-profiles.md anchors not found');
  profiles = profiles.replace(rowBefore, '| **Gamma / AI presentations** | Gamma, Gamma app, Gamma API |');
  profiles = profiles.replace('## Routing index', `${SAMPLE_TIE_BREAK}## Routing index`);
  fs.writeFileSync(profilesFile, profiles);
}

// ---------------------------------------------------------------------------
// Mutations: `find` is a RegExp (first match replaced) or `editJson` edits a
// parsed JSON file and throws when its target is gone. `expect` is a fragment
// the failing check must print.
// ---------------------------------------------------------------------------
const MUTATIONS = [
  { name: 'SKILL.md drops the presentations.md load condition', file: SKILL_MD, run: CONTRACTS, expect: 'PRS-0',
    find: /;?\s*(?:and )?\[presentations\.md\]\(references\/presentations\.md\)[^\n;]*?(?=;|\.(?:\s|$))/, replace: '' },
  { name: 'SKILL.md conditional count word disagrees with the list', file: SKILL_MD, run: CONTRACTS, expect: 'PRS-02',
    find: /\b(\w+)(?= files are conditional and named nowhere else:)/, replace: 'Three' , onlyIf: (t) => !/Three files are conditional/.test(t) },
  { name: 'load condition no longer independent of the route', file: SKILL_MD, run: CONTRACTS, expect: 'PRS-01',
    find: /(\[presentations\.md\]\(references\/presentations\.md\)[^\n;]*?)\b(?:whatever|regardless of|any|every)\b[^;\n]{0,40}\broute\b/, replace: '$1on the Gamma route' },
  { name: 'load condition loses .pptx', file: SKILL_MD, run: CONTRACTS, expect: 'PRS-01',
    find: /(\[presentations\.md\]\(references\/presentations\.md\)[^\n;]*?),?\s*\.pptx/, replace: '$1' },
  { name: 'runtime manifest stops shipping presentations.md', file: MANIFEST, run: CONTRACTS, expect: 'PRS-03',
    editJson(m) { const i = m.files.indexOf('references/presentations.md'); if (i < 0) throw new Error('not listed'); m.files.splice(i, 1); } },
  { name: 'runtime manifest stops shipping presentations.md (reachability)', file: MANIFEST, run: REACH, expect: 'conditional files missing from the runtime manifest',
    editJson(m) { const i = m.files.indexOf('references/presentations.md'); if (i < 0) throw new Error('not listed'); m.files.splice(i, 1); } },
  { name: 'section heading renamed (Charts -> Chart types)', file: PRES, run: CONTRACTS, expect: 'PRS-04',
    find: /^## Charts\s*$/m, replace: '## Chart types' },
  { name: 'section demoted to level 3', file: PRES, run: CONTRACTS, expect: 'PRS-04',
    find: /^## Data grounding\s*$/m, replace: '### Data grounding' },
  { name: 'SKILL.md-wins sentence removed', file: PRES, run: CONTRACTS, expect: 'PRS-05',
    find: /wins on any conflict/, replace: 'usually agrees' },
  { name: 'layer A table leaks into the runtime reference', file: PRES, run: CONTRACTS, expect: 'PRS-06',
    find: /^## Layout defaults\s*$/m, replace: '## Layout defaults\n\n| A8 | target count |' },
  { name: 'Layout defaults loses the 4.5:1 contrast rule', file: PRES, run: CONTRACTS, expect: 'PRS-08',
    find: /4[.,]5\s*:\s*1/, replace: 'good' },
  { name: 'Layout defaults loses the zero-baseline rule', file: PRES, run: CONTRACTS, expect: 'PRS-08',
    find: /\bzero\b/, replace: 'a sensible value', all: true },
  { name: 'Gamma row matches "slides" again', file: PROFILES, run: CONTRACTS, expect: 'PRS-09',
    find: /(\[route: `gamma`\])/, replace: '$1', pre: (t) => t.replace(/^(\|[^|\n]*\|)([^|\n]*Gamma[^|\n]*)(\|[^\n]*\[route: `gamma`\])/m, '$1$2, slides $3') },
  { name: 'tie-break forgets the Russian trigger «преза»', file: PROFILES, run: CONTRACTS, expect: 'PRS-11',
    find: /«?преза»?,?\s*/, replace: '' },
  { name: 'tie-break no longer asks the target for a toolless deck', file: PROFILES, run: CONTRACTS, expect: 'PRS-13',
    find: /[^.\n]*\b(?:no|without|unnamed)\b[^.\n]{0,80}\b(?:tool|target)\b[^.\n]{0,200}\b(?:ask|asks|question)\b[^.\n]{0,80}\btarget\b[^.\n]*\./i, replace: '' },
  { name: 'tie-break drops the Copilot = GitHub Copilot rule', file: PROFILES, run: CONTRACTS, expect: 'PRS-15',
    find: /GitHub Copilot(?=[^\n]*PowerPoint)/, replace: 'Microsoft Copilot' },
  { name: 'tie-break drops the pitch-without-deck rule', file: PROFILES, run: CONTRACTS, expect: 'PRS-16',
    find: /\b(?:pitch|питч)\b[^.\n]{0,120}\b(?:without|no|без)\b[^.\n]{0,40}(?:deck|дек)/i, replace: 'A pitch' },
  { name: 'deck-no-target: the Gamma-route sample is marked as passing', file: FIXTURES, run: GOLDEN, expect: 'expected pass=true',
    editJson(f) { const x = f.fixtures.find((e) => e.id === 'deck-no-target' && e.expectedPass === false && /Target: Gamma/.test(e.output)); if (!x) throw new Error('gone'); x.expectedPass = true; } },
  { name: 'deck-no-target: question-on-a-knob sample is marked as passing', file: FIXTURES, run: GOLDEN, expect: 'expected pass=true',
    editJson(f) { const x = f.fixtures.find((e) => e.id === 'deck-no-target' && e.expectedPass === false && !/```/.test(e.output)); if (!x) throw new Error('gone'); x.expectedPass = true; } },
  { name: 'deck-neg-speech: slide-by-slide sample is marked as passing', file: FIXTURES, run: GOLDEN, expect: 'expected pass=true',
    editJson(f) { const x = f.fixtures.find((e) => e.id === 'deck-neg-speech' && e.expectedPass === false && /Slide 1/.test(e.output)); if (!x) throw new Error('gone'); x.expectedPass = true; } },
  { name: 'deck-neg-copilot-code: Copilot-in-PowerPoint sample is marked as passing', file: FIXTURES, run: GOLDEN, expect: 'one passing and one failing',
    editJson(f) { const x = f.fixtures.find((e) => e.id === 'deck-neg-copilot-code' && e.expectedPass === false); if (!x) throw new Error('gone'); x.expectedPass = true; } },
  { name: 'deck-neg-podcast-pitch: pitch-deck sample is marked as passing', file: FIXTURES, run: GOLDEN, expect: 'one passing and one failing',
    editJson(f) { const x = f.fixtures.find((e) => e.id === 'deck-neg-podcast-pitch' && e.expectedPass === false); if (!x) throw new Error('gone'); x.expectedPass = true; } },
  { name: 'deck-no-target: the Gamma target-line guard is deleted', file: SCENARIOS, run: GOLDEN, expect: 'expected pass=false',
    editJson(s) {
      // With mustMatch and the other guards gone too, only the deleted guard
      // could reject the Gamma-route sample — so its loss must show.
      const x = s.scenarios.find((e) => e.id === 'deck-no-target'); if (!x) throw new Error('gone');
      x.mustMatch = ['.']; x.mustNotMatch = ['Assumed target tool']; x.tier = { mustMatch: ['form'], mustNotMatch: ['meaning'] };
    } },
  { name: 'deck-neg-speech: a scenario without a tier', file: SCENARIOS, run: GOLDEN, expect: 'carry a tier',
    editJson(s) { const x = s.scenarios.find((e) => e.id === 'deck-neg-speech'); if (!x) throw new Error('gone'); delete x.tier; } },
  { name: 'deck-neg-podcast-pitch: no failing sample left', file: FIXTURES, run: GOLDEN, expect: 'one passing and one failing',
    editJson(f) { const n = f.fixtures.length; f.fixtures = f.fixtures.filter((e) => !(e.id === 'deck-neg-podcast-pitch' && e.expectedPass === false)); if (f.fixtures.length === n) throw new Error('gone'); } },
  { name: 'deck fixture without a source', file: FIXTURES, run: GOLDEN, expect: 'carry source',
    editJson(f) { const x = f.fixtures.find((e) => e.id === 'deck-no-target'); if (!x) throw new Error('gone'); delete x.source; } },
  { name: 'deck-no-target has no scenario_rows entry', file: TABLE, run: DECISION, expect: 'deck-no-target',
    editJson(t) { if (!t.scenario_rows['deck-no-target']) throw new Error('gone'); delete t.scenario_rows['deck-no-target']; } },
  // Review round 1 guards (issues #53, #54, #55): PRS-17 stubs, PRS-18 [doc]
  // hosts, PRS-19 status and check layer of every method rule.
  { name: '#53 Charts stub grows a rule list', file: PRES, run: CONTRACTS, expect: 'PRS-17',
    find: /^(## Charts\n\n[^\n]+\n)/m, replace: '$1\n- One chart per conclusion; each chart states its message.\n' },
  { name: '#53 Questions stub grows to three lines', file: PRES, run: CONTRACTS, expect: 'PRS-17',
    find: /^(## Questions\n\n)[^\n]+\n/m, replace: '$1Ask a meaning fork only when its answer changes the brief.\nDeck count stays a knob.\nDensity stays a knob.\n' },
  { name: '#53 Data grounding stub gets a table row', file: PRES, run: CONTRACTS, expect: 'PRS-17',
    find: /^(## Data grounding\n\n[^\n]+\n)/m, replace: '$1| Number | Source |\n' },
  { name: '#53 Adapters gets a second tool row', file: PRES, run: CONTRACTS, expect: 'PRS-17',
    find: /^(\| Gamma 5 API \|[^\n]*\n)/m, replace: '$1| Beautiful.ai | theme | the brief | [practice] |\n' },
  { name: '#53 Adapters loses the other-tools line', file: PRES, run: CONTRACTS, expect: 'PRS-17',
    find: /^Other tools:[^\n]*\n?/m, replace: '' },
  { name: '#54 Gamma [doc] claim cites help.gamma.app without evidence', file: PRES, run: CONTRACTS, expect: 'PRS-18',
    find: /\[doc\] developers\.gamma\.app/, replace: '[doc] help.gamma.app' },
  { name: '#54 Gamma [doc] claim cites an unsourced host', file: PRES, run: CONTRACTS, expect: 'PRS-18',
    find: /\[doc\] developers\.gamma\.app/, replace: '[doc] docs.slidesbot.com' },
  { name: '#54 [doc] claim with no host and no tool', file: PRES, run: CONTRACTS, expect: 'PRS-18',
    find: /Numeric limits are \[heuristic\]/, replace: 'Numeric limits are [doc]' },
  { name: '#55 method rule loses its check layer', file: SOURCES, run: CONTRACTS, expect: 'PRS-19',
    find: /(\(Density\) \| practice \| )A \(A5\), B \(B5\)/, replace: '$1' },
  { name: '#55 method rule gets an unknown layer', file: SOURCES, run: CONTRACTS, expect: 'PRS-19',
    find: /(\(Density\) \| heuristic \| )A \(A5\)/, replace: '$1C' },
  { name: '#55 method rule loses its status', file: SOURCES, run: CONTRACTS, expect: 'PRS-19',
    find: /\| practice (\| B \(B2\) \| Kawasaki)/, replace: '| $1' },
  { name: '#55 tagged rule has no row in docs/sources.md', file: SOURCES, run: CONTRACTS, expect: 'PRS-19',
    find: /^\| Read-without-presenter deck[^\n]*\n/m, replace: '' },
  { name: '#55 new tag in the reference without a sources row', file: PRES, run: CONTRACTS, expect: 'PRS-19',
    find: /(Numeric limits are \[heuristic\]\.)/, replace: '$1 Six bullets is the hard limit [research: Tufte].' },
];

function copyTree(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const a = path.join(from, entry.name);
    const b = path.join(to, entry.name);
    if (entry.isDirectory()) copyTree(a, b);
    else if (entry.isFile()) fs.copyFileSync(a, b);
  }
}

function runCheck(dir, script) {
  const r = spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8', env: { ...process.env, NO_LIVE_MODEL_CALLS: '1' }, timeout: 180000 });
  return { status: r.status, output: `${r.stdout || ''}${r.stderr || ''}` };
}

const failLines = (output) => output.split('\n').filter((l) => /^(FAIL|ERROR)/.test(l));

const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-k3-bite-'));
process.on('exit', () => { try { fs.rmSync(sandbox, { recursive: true, force: true }); } catch { /* not a failure */ } });
copyTree(ROOT, sandbox);

let problems = 0;
const implemented = fs.existsSync(path.join(sandbox, PRES));

// 1. BEFORE
const before = runCheck(sandbox, CONTRACTS);
if (implemented) {
  console.log(`BEFORE  K3 implemented in the tree: ${CONTRACTS} ${before.status === 0 ? 'green' : 'RED'}`);
  if (before.status !== 0) { problems++; failLines(before.output).forEach((l) => console.log(`    ${l}`)); }
} else {
  const lines = failLines(before.output);
  const red = ['PRS-01', 'PRS-03', 'PRS-04', 'PRS-09'].filter((tag) => lines.some((l) => l.includes(`[${tag}]`)));
  const others = lines.filter((l) => !/\[PRS-\d\d\]/.test(l));
  console.log(`BEFORE  main without K3: ${CONTRACTS} red on ${red.join(', ') || 'nothing'}`);
  lines.forEach((l) => console.log(`    ${l}`));
  if (red.length !== 4 || others.length) { problems++; console.log('    expected exactly PRS-01, PRS-03, PRS-04, PRS-09 red and nothing else'); }
  applySample(sandbox);
  console.log('SAMPLE  applied the sample implementation to the copy');
}

// 2. BASELINE: everything green on the (sample or real) implementation.
for (const script of [CONTRACTS, REACH, GOLDEN, DECISION]) {
  const r = runCheck(sandbox, script);
  console.log(`${r.status === 0 ? 'GREEN ' : 'RED   '}  ${script}`);
  if (r.status !== 0) { problems++; r.output.split('\n').filter((l) => /^(FAIL|ERROR)|ERR/.test(l)).slice(0, 8).forEach((l) => console.log(`    ${l}`)); }
}
// The SKILL.md body budget (24 000 bytes) is a lint rule; lint needs git, so
// the copy is measured directly with the same library.
{
  const { validateSkillBodyBudget } = require(path.join(ROOT, 'scripts/lib/skill-body-budget.js'));
  const budget = validateSkillBodyBudget(path.join(sandbox, SKILL_MD));
  console.log(`${budget.ok ? 'GREEN ' : 'RED   '}  SKILL.md body ${budget.bodyBytes}/${budget.budgetBytes} bytes`);
  if (!budget.ok) problems++;
}
console.log('');

// 3. MUTATE
let bit = 0;
for (const m of MUTATIONS) {
  const target = path.join(sandbox, m.file);
  const original = fs.readFileSync(target, 'utf8');
  let applied = false;
  let why = '';
  try {
    if (m.editJson) {
      const parsed = JSON.parse(original);
      m.editJson(parsed);
      fs.writeFileSync(target, `${JSON.stringify(parsed, null, 2)}\n`);
      applied = true;
    } else {
      let text = m.pre ? m.pre(original) : original;
      if (m.onlyIf && !m.onlyIf(text)) throw new Error('precondition not met');
      if (!m.find.test(text)) throw new Error('anchor not found');
      const flags = m.all ? `${m.find.flags.replace('g', '')}g` : m.find.flags;
      const next = text.replace(new RegExp(m.find.source, flags), m.replace);
      if (next === original) throw new Error('mutation changed nothing');
      fs.writeFileSync(target, next);
      applied = true;
    }
  } catch (error) { why = error.message; }
  if (!applied) {
    problems++;
    console.log(`NOT APPLIED ${m.name}: ${why}`);
    continue;
  }
  const r = runCheck(sandbox, m.run);
  fs.writeFileSync(target, original);
  const caught = r.status !== 0 && r.output.includes(m.expect);
  if (caught) bit++;
  else problems++;
  console.log(`${caught ? 'BIT       ' : 'SURVIVED  '} ${m.name} -> ${m.run}${caught ? '' : ` (exit ${r.status}, expected "${m.expect}")`}`);
}

console.log(`\n${bit}/${MUTATIONS.length} mutations caught; ${problems} problem(s)`);
process.exitCode = problems ? 1 : 0;
