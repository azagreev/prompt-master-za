#!/usr/bin/env node
'use strict';

// K10 `adapters-a` (docs/specs/0003, строка K10; пути CJ-05, CJ-06, CJ-10; 0002 AC-7,
// AC-10; #65) — prove that the K10 tests bite.
//
// It never writes inside the repository: it copies the tree into an OS temp
// directory and runs the checks there (the scripts resolve their repo root from
// __dirname).
//
//   1. BEFORE  — on the tree as it is, scripts/test-adapters-a.js is either red on
//                exactly MAIN_RED (no K10 text in the skill: no adapter rows, the K3
//                stub, no registry record) or green (K10 done). Anything else fails.
//   2. SAMPLE  — the copy gets a sample implementation built from the contract
//                (tests/contract/adapters-a.json): the three K10 rows of the Adapters
//                table with [doc: URL], the pinned no-adapter rule in place of the stub,
//                a registry record for the Gemini-in-Slides language fact, and the
//                claim rows of docs/sources.md with their quotes in docs/registry-evidence.
//                THE SAMPLE IS NOT A FACT: its URLs and quotes are placeholders under
//                https://example.invalid/, written only into the temp copy, so that the
//                AC-10 checks (PRS-18 / PRS-19) can be shown to bite on K10 rows. Then
//                test-adapters-a.js is green and test-contracts.js holds no PRS-18/19 line
//                about a K10 row.
//   3. MUTATE  — each "must fail" case damages one thing; the named check must fail with
//                its own tag. A mutation that cannot be applied is a FAILURE, never a skip.
//                probe: 'remainder' marks a mutation that adds an element the contract
//                list does not hold (0003 п.2).
//   4. META    — every check the contract's trace marks as a list check has at least one
//                remainder probe here; the meta check is proven on a copy of the list
//                without the probes.
//
// Offline: no network, no model calls, no Claude CLI.
//   node scripts/w1-harness/k10-prove-adapters-a-bites.js

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const SKILL = 'plugins/prompt-master/skills/prompt-master';
const PRES = `${SKILL}/references/presentations.md`;
const GOOGLE = `${SKILL}/references/facts/google.json`;
const EVIDENCE = 'docs/registry-evidence/google.json';
const SOURCES = 'docs/sources.md';
const ROUTES = 'scripts/live/routes.json';
const LIVE = 'tests/contract/live-harness.json';
const MAP = 'tests/contract/presentations-sections.json';
const SCENARIOS = 'tests/golden/scenarios.json';
const FIXTURES = 'tests/golden/offline-fixtures.json';
const CONTRACT = 'tests/contract/adapters-a.json';
const TEST = 'scripts/test-adapters-a.js';
const CONTRACTS = 'scripts/test-contracts.js';
const GOLDEN = 'scripts/test-golden-regex.js';
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', '.idea', '.vs']);
const MAIN_RED = ['K10-01', 'K10-02', 'K10-03', 'K10-05'];
const ALWAYS = '[\\s\\S]';
const NEVER = '(?!)';
const SAMPLE_URL = 'https://example.invalid/k10-sample';
const KW = 'deck-gamma-keep-wording';
const RS = 'deck-gamma-restyle';
const CP = 'deck-copilot-powerpoint';
const GM = 'deck-gemini-onboarding';

const rd = (dir, rel) => fs.readFileSync(path.join(dir, rel), 'utf8');
const wr = (dir, rel, text) => fs.writeFileSync(path.join(dir, rel), text);
const rdJson = (dir, rel) => JSON.parse(rd(dir, rel));
const wrJson = (dir, rel, obj) => wr(dir, rel, `${JSON.stringify(obj, null, 2)}\n`);
function edit(dir, rel, fn) {
  const before = rd(dir, rel);
  const after = fn(before);
  if (typeof after !== 'string' || after === before) throw new Error(`${rel}: mutation changed nothing`);
  wr(dir, rel, after);
}
function editJson(dir, rel, fn) {
  const before = rd(dir, rel);
  const o = JSON.parse(before);
  fn(o);
  const after = `${JSON.stringify(o, null, 2)}\n`;
  if (JSON.stringify(JSON.parse(before)) === JSON.stringify(o)) throw new Error(`${rel}: mutation changed nothing`);
  wr(dir, rel, after);
}
function replaceOnce(text, from, to) {
  if (!text.includes(from)) throw new Error(`anchor not found: ${String(from).slice(0, 70)}`);
  return text.replace(from, to);
}
const scenarioOf = (o, id) => { const s = o.scenarios.find((x) => x.id === id); if (!s) throw new Error(`no scenario ${id}`); return s; };
const req = (c, id, rid) => { const r = c.golden.scenarios[id].requirements.find((x) => x.id === rid); if (!r) throw new Error(`no requirement ${rid}`); return r; };
const forb = (c, id, fid) => { const f = c.golden.scenarios[id].forbidden.find((x) => x.id === fid); if (!f) throw new Error(`no forbidden ${fid}`); return f; };

function copyTree(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name)) continue;
    const s = path.join(src, e.name);
    const d = path.join(dst, e.name);
    if (e.isDirectory()) copyTree(s, d);
    else if (e.isFile()) fs.copyFileSync(s, d);
  }
}
function run(dir, script) {
  const r = spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8', env: { ...process.env, NO_LIVE_MODEL_CALLS: '1' }, timeout: 120000 });
  return { code: r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
}
const tagsOf = (out) => [...new Set([...out.matchAll(/FAIL \[(K10-\d\d)\]/g)].map((m) => m[1]))].sort();

// ------------------------------------------------------------------ sample implementation
const ROW_TEXT = {
  'Gamma app': (url) => `| Gamma app | the card count as a target | the whole brief; for ready text, "keep my wording, one slide per section" and \`---\` between sections; in the check note, targeted edits, and "the text is right, the look is not: restyle, not a new generation" | ${url} |`,
  'Copilot in PowerPoint': (url) => `| Copilot in PowerPoint | the organization template, Brand Kit | the brief; answers to Copilot's clarifying questions; for Word, the outline marked with heading styles | ${url} |`,
  'Gemini in Slides': (url) => `| Gemini in Slides | Drive files as sources, a style sample | the brief in English, asking to keep the Russian names; slide numbers for edits | ${url} |`,
};
const ROW_ID = { 'Gamma app': 'sample.k10.gamma-app', 'Copilot in PowerPoint': 'sample.k10.copilot', 'Gemini in Slides': 'google.sample-gemini-in-slides.slides' };
const urlOf = (tool) => `${SAMPLE_URL}/${ROW_ID[tool]}`;
// The status cell of a sample row follows the contract (reference.rows.*.status, set per row by the
// orchestrator): [doc: URL] for doc, the bare tag otherwise (then the row has no claim row and no quote).
const statusOf = (c, tool) => c.reference.rows[tool].status;
const tagOf = (c, tool) => (statusOf(c, tool) === 'doc' ? `[doc: ${urlOf(tool)}]` : `[${statusOf(c, tool)}]`);
const docTools = (c) => Object.keys(c.reference.rows).filter((tool) => statusOf(c, tool) === 'doc');
const quoteOf = (tool) => `SAMPLE ${tool}: ${ROW_TEXT[tool]('').replace(/\|/g, ' ')}`.replace(/\s+/g, ' ').trim();

function applySample(dir) {
  const c = rdJson(dir, CONTRACT);
  // Adapters rows and the no-adapter rule
  edit(dir, PRES, (t) => {
    const gammaRow = t.split('\n').find((l) => /^\| Gamma 5 API \|/.test(l));
    if (!gammaRow) throw new Error('no Gamma 5 API row');
    t = replaceOnce(t, gammaRow, [gammaRow, ...Object.keys(c.reference.rows).map((tool) => ROW_TEXT[tool](tagOf(c, tool)))].join('\n'));
    return replaceOnce(t, c.reference.noAdapter.stub, c.reference.noAdapter.line);
  });
  // registry record for the language fact (only when the contract expects one: count 1)
  if (c.registry.language.count > 0) editJson(dir, GOOGLE, (o) => {
    o.records.push({
      id: ROW_ID['Gemini in Slides'], vendor: 'google', model_id: 'sample-gemini-in-slides', surface: 'slides', channel: 'production',
      availability: { status: 'public', scope: ['slides'], regions: ['global'], sunset_on: null },
      recommended_for: ['presentation_generation'], prompting_constraints: ['surface_specific'],
      claims: [{ key: 'prompt_language', value: ['English'] }],
      last_verified: '2026-12-08',
      source: [{ url: urlOf('Gemini in Slides'), kind: 'official_support', supports: ['claims.prompt_language'] }],
    });
  });
  editJson(dir, EVIDENCE, (o) => {
    o.records = o.records || {};
    if (c.registry.language.count > 0) o.records[ROW_ID['Gemini in Slides']] = { [urlOf('Gemini in Slides')]: [quoteOf('Gemini in Slides'), 'SAMPLE: prompts in English only'] };
    o.reference = o.reference || {};
    for (const tool of docTools(c).filter((t) => t !== 'Gemini in Slides' || c.registry.language.count === 0)) o.reference[ROW_ID[tool]] = { [urlOf(tool)]: [quoteOf(tool)] };
  });
  // claim rows (PRS-18 D1/D2/D4): one per K10 row, one decision row for the no-adapter rule
  edit(dir, SOURCES, (t) => {
    const lines = t.split('\n');
    const at = lines.findIndex((l) => /^\| Claim \(section\) \|/.test(l));
    if (at < 0) throw new Error('no claim table');
    const rows = docTools(c).map((tool) => `| ${tool} \\| ${ROW_TEXT[tool]('').split('|')[2].trim().slice(0, 30)} (Adapters) | ${ROW_ID[tool]}, ${urlOf(tool)} | ${quoteOf(tool).replace(/\|/g, '\\|')} | 2026-12-08, SAMPLE |`);
    rows.push(`| Tools without their own adapter (Canva, Beautiful.ai, Pitch and others) (Adapters) | skill decision, claims nothing about tool behaviour | — | — |`);
    lines.splice(at + 2, 0, ...rows);
    return lines.join('\n');
  });
}

// ------------------------------------------------------------------ mutations
const rowEdit = (tool, from, to) => (dir) => edit(dir, PRES, (t) => {
  const line = t.split('\n').find((l) => l.startsWith(`| ${tool} |`));
  if (!line) throw new Error(`no row ${tool}`);
  return replaceOnce(t, line, replaceOnce(line, from, to));
});
const contractEdit = (fn) => (dir) => editJson(dir, CONTRACT, fn);
const scenarioEdit = (id, fn) => (dir) => editJson(dir, SCENARIOS, (o) => fn(scenarioOf(o, id)));
// Edit a requirement in the scenario and in the contract together (the value invariant bites on its own).
function bothRequirement(id, rid, fn) {
  return (dir) => {
    let index;
    editJson(dir, CONTRACT, (c) => { const r = req(c, id, rid); index = r.mustMatch; fn(r, c); });
    const r = req(rdJson(dir, CONTRACT), id, rid);
    editJson(dir, SCENARIOS, (o) => { const s = scenarioOf(o, id); s.mustMatch[index] = r.pattern; s.tier.mustMatch[index] = r.tier; });
  };
}
function bothForbidden(id, fid, fn) {
  return (dir) => {
    let index;
    editJson(dir, CONTRACT, (c) => { const f = forb(c, id, fid); index = f.mustNotMatch; fn(f); });
    const f = forb(rdJson(dir, CONTRACT), id, fid);
    editJson(dir, SCENARIOS, (o) => { const s = scenarioOf(o, id); s.mustNotMatch[index] = f.pattern; });
  };
}
const outHas = (rx) => (out) => rx.test(out);

const MUTATIONS = [
  // K10-01
  { name: 'Adapters: a table row the map does not hold', expect: 'K10-01', probe: 'remainder', apply: (d) => edit(d, PRES, (t) => replaceOnce(t, '| Gemini in Slides |', `| Pitch | theme | the brief | [doc: ${urlOf('Gamma app')}] |\n| Gemini in Slides |`)) },
  { name: 'map: the K10 row is given to another piece', expect: 'K10-01', apply: (d) => edit(d, MAP, (t) => replaceOnce(t, '"Copilot in PowerPoint": "K10"', '"Copilot in PowerPoint": "K11"')) },
  // K10-02
  { name: 'Copilot row: Brand Kit dropped', expect: 'K10-02', apply: rowEdit('Copilot in PowerPoint', ', Brand Kit', '') },
  { name: 'Copilot row: Copilot questions dropped', expect: 'K10-02', apply: rowEdit('Copilot in PowerPoint', "answers to Copilot's clarifying questions; ", '') },
  { name: 'Gamma app row: `---` dropped', expect: 'K10-02', apply: rowEdit('Gamma app', ' and `---` between sections', '') },
  { name: 'Gamma app row: restyle without «not a new generation»', expect: 'K10-02', apply: rowEdit('Gamma app', ', not a new generation', '') },
  { name: 'Gemini row: slide numbers dropped', expect: 'K10-02', apply: rowEdit('Gemini in Slides', '; slide numbers for edits', '') },
  { name: 'Gemini row: Drive moved to the text column', expect: 'K10-02', apply: rowEdit('Gemini in Slides', '| Drive files as sources, a style sample | the brief in English', '| a style sample | Drive files as sources; the brief in English') },
  { name: 'Copilot row: a second status tag', expect: 'K10-02', apply: rowEdit('Copilot in PowerPoint', `[doc: ${urlOf('Copilot in PowerPoint')}]`, `[doc: ${urlOf('Copilot in PowerPoint')}] [heuristic]`) },
  { name: 'contract: the Gamma app row is design, the row keeps [doc]', expect: 'K10-02', apply: contractEdit((o) => { o.reference.rows['Gamma app'].status = 'design'; }) },
  { name: 'contract: a row status outside the statuses of the map', expect: 'K10-02', apply: contractEdit((o) => { o.reference.rows['Gemini in Slides'].status = 'unverified'; }) },
  // K10-03
  { name: 'the K3 stub is back', expect: 'K10-03', apply: (d) => { const c = rdJson(d, CONTRACT); edit(d, PRES, (t) => replaceOnce(t, c.reference.noAdapter.line, `${c.reference.noAdapter.line}\n\n${c.reference.noAdapter.stub}`)); } },
  { name: 'no-adapter rule loses «brand and theme go to settings»', expect: 'K10-03', apply: (d) => edit(d, PRES, (t) => replaceOnce(t, "; their brand and theme go to the tool's settings, not to the prompt text", '')) },
  { name: 'the kept line «A field or value of one surface never moves to another» dropped', expect: 'K10-03', apply: (d) => edit(d, PRES, (t) => replaceOnce(t, ' A field or value of one surface never moves to another;', '')) },
  // K10-04 (text and contract together: the invariant, not the copy, catches it)
  { name: 'no-adapter rule with a second status (text and contract)', expect: 'K10-04', apply: (d) => { const c = rdJson(d, CONTRACT); const next = c.reference.noAdapter.line.replace(' [design].', ' [design] [heuristic].'); edit(d, PRES, (t) => replaceOnce(t, c.reference.noAdapter.line, next)); contractEdit((o) => { o.reference.noAdapter.line = next; })(d); } },
  { name: 'no-adapter rule without Canva (text and contract line)', expect: 'K10-04', apply: (d) => { const c = rdJson(d, CONTRACT); const next = c.reference.noAdapter.line.replace('Canva, ', ''); edit(d, PRES, (t) => replaceOnce(t, c.reference.noAdapter.line, next)); contractEdit((o) => { o.reference.noAdapter.line = next; })(d); } },
  // K10-05
  { name: 'registry: the Gemini language record removed', expect: 'K10-05', apply: (d) => editJson(d, GOOGLE, (o) => { o.records = o.records.filter((r) => r.id !== ROW_ID['Gemini in Slides']); }) },
  { name: 'registry: a record for Copilot in PowerPoint', expect: 'K10-05', probe: 'remainder', apply: (d) => editJson(d, GOOGLE, (o) => { o.records.push({ ...o.records[0], id: 'microsoft.copilot-powerpoint.app', surface: 'powerpoint' }); }) },
  { name: 'registry: a second language record', expect: 'K10-05', probe: 'remainder', apply: (d) => editJson(d, GOOGLE, (o) => { const r = o.records.find((x) => x.id === ROW_ID['Gemini in Slides']); o.records.push({ ...r, id: `${r.id}-2` }); }) },
  { name: 'Gemini row cites a URL that is not a source of the record', expect: 'K10-05', apply: rowEdit('Gemini in Slides', urlOf('Gemini in Slides'), urlOf('Copilot in PowerPoint')) },
  { name: 'evidence: no quote holds English', expect: 'K10-05', apply: (d) => editJson(d, EVIDENCE, (o) => { o.records[ROW_ID['Gemini in Slides']] = { [urlOf('Gemini in Slides')]: ['SAMPLE: prompts in one language only'] }; }) },
  // K10-06
  { name: 'routes.json: an extra command on a K10 route', expect: 'K10-06', probe: 'remainder', apply: (d) => editJson(d, ROUTES, (o) => { o.routes['presentation-copilot'].load.push(['template', 'O']); }) },
  { name: 'route without the Adapters section (routes, contract, expectedLoads together)', expect: 'K10-06', apply: (d) => {
    const drop = (l) => l.filter((x) => !(Array.isArray(x) ? x[2] === 'Adapters' : / Adapters$/.test(x)));
    editJson(d, ROUTES, (o) => { o.routes['presentation-gemini'].load = drop(o.routes['presentation-gemini'].load); });
    contractEdit((o) => { o.routes.rows['presentation-gemini'].load = drop(o.routes.rows['presentation-gemini'].load); })(d);
    editJson(d, LIVE, (o) => { o.expectedLoads['presentation-gemini'].load = drop(o.expectedLoads['presentation-gemini'].load); });
  } },
  { name: 'expectedLoads lost the forbid of a K10 route', expect: 'K10-06', apply: (d) => editJson(d, LIVE, (o) => { o.expectedLoads['presentation-copilot'].forbid = []; }) },
  { name: 'a K10 scenario on another route', expect: 'K10-06', apply: scenarioEdit(GM, (s) => { s.route = 'presentation'; }) },
  // K10-07
  { name: 'scenario: a mustNotMatch the contract does not hold', expect: 'K10-07', probe: 'remainder', apply: scenarioEdit(CP, (s) => { s.mustNotMatch.push('exactly'); s.tier.mustNotMatch.push('meaning'); }) },
  { name: 'scenario: a mustMatch text differs from the contract', expect: 'K10-07', apply: scenarioEdit(KW, (s) => { s.mustMatch[2] = s.mustMatch[2].replace('---', '-{3,}'); }) },
  { name: 'requirement form without live base and evidence (scenario and contract)', expect: 'K10-07', apply: bothRequirement(GM, 'keep-russian-names', (r) => { r.tier = 'form'; }) },
  { name: 'scenario without AC-7', expect: 'K10-07', apply: scenarioEdit(RS, (s) => { s.ac = ['AC-5']; }) },
  { name: 'evidence dropped from a scenario', expect: 'K10-07', apply: scenarioEdit(CP, (s) => { delete s.evidence; s.tier.mustMatch[1] = 'meaning'; }) },
  // K10-08
  { name: 'requirement weakened to always match (scenario and contract)', expect: 'K10-08', apply: bothRequirement(KW, 'card-breaks', (r) => { r.pattern = ALWAYS; }) },
  { name: 'requirement marked kept but fails on the base', expect: 'K10-08', apply: contractEdit((o) => { req(o, CP, 'corporate-template').mark = 'kept'; }) },
  { name: 'strip that removes nothing', expect: 'K10-08', apply: contractEdit((o) => { req(o, RS, 'restyle').strip = 'zzz-never'; }) },
  // K10-09
  { name: 'forbidden weakened to never match (scenario and contract)', expect: 'K10-09', apply: bothForbidden(GM, 'other-surface', (f) => { f.pattern = NEVER; }) },
  { name: 'forbidden: fewer than 4 variants', expect: 'K10-09', apply: contractEdit((o) => { forb(o, KW, 'api-fields').variants.splice(0, 1); }) },
  { name: 'forbidden: line-start form without the list prefix (scenario and contract)', expect: 'K10-09', apply: bothForbidden(RS, 'new-generation', (f) => { f.pattern = f.pattern.replace('(?:[*_#>-]+[ \\t]*)*', ''); }) },
  { name: 'forbidden: the control is caught (pattern catches bare «preserve»)', expect: 'K10-09', apply: bothForbidden(KW, 'api-fields', (f) => { f.pattern = `${f.pattern}|\\bpreserve\\b`; }) },
  // K10-10
  { name: 'the slide cap no longer bound to the fence (the echoed request passes)', expect: 'K10-10', apply: bothRequirement(CP, 'slide-cap', (r) => { r.pattern = r.pattern.replace(/^\^\(\?:\(\?!```\)\[\\s\\S\]\)\*```\[\^\\n\]\*\\n\(\?:\(\?!```\)\[\\s\\S\]\)\*\?/, ''); }) },
  // K10-11
  { name: 'rubric item edited in the scenario only', expect: 'K10-11', apply: scenarioEdit(GM, (s) => { s.rubric[0].text += ' И заголовки слайдов тоже.'; }) },
  { name: 'rubric item owner changed in the scenario only', expect: 'K10-11', apply: scenarioEdit(CP, (s) => { s.rubric[1].owner = 'K6'; }) },
  { name: 'checkedOn names a sample that is not a passing sample', expect: 'K10-11', probe: 'remainder', apply: contractEdit((o) => { o.golden.scenarios[CP].checkedOn.push('K10 good (synthetic): a sample nobody wrote'); }) },
  { name: 'checkedOn misses a passing sample', expect: 'K10-11', apply: contractEdit((o) => { o.golden.scenarios[RS].checkedOn.pop(); }) },
  // K10-12
  { name: 'keep-wording request names the API', expect: 'K10-12', apply: scenarioEdit(KW, (s) => { s.request = s.request.replace('в гамме', 'через Gamma API'); }) },
  { name: 'pair: the present scenario names no API', expect: 'K10-12', apply: contractEdit((o) => { o.golden.apiPair.present = 'deck-sales-report-read'; }) },
  { name: 'pair: the forbid of absent matches no sample of present', expect: 'K10-12', apply: bothForbidden(KW, 'api-fields', (f) => { f.pattern = '\\bexportAs\\b'; f.variants = ['exportAs: pdf', '"exportAs": "pptx"', '`exportAs`', 'exportAs=pdf']; }) },
  // reuse of the AC-10 guard (PRS-18 / PRS-19 of scripts/test-contracts.js) on K10 rows
  { name: 'PRS-18 D4: Copilot row without [doc]', script: CONTRACTS, expect: 'PRS-18 D4', check: outHas(/\[PRS-18 D4\][^\n]*Copilot in PowerPoint/), apply: rowEdit('Copilot in PowerPoint', `[doc: ${urlOf('Copilot in PowerPoint')}]`, '[design]') },
  { name: 'PRS-19: Gemini row with two statuses', script: CONTRACTS, expect: 'PRS-19', check: outHas(/\[PRS-19\][^\n]*Gemini in Slides/), apply: rowEdit('Gemini in Slides', `[doc: ${urlOf('Gemini in Slides')}]`, `[doc: ${urlOf('Gemini in Slides')}] [design]`) },
  { name: 'PRS-18 D2: Gamma app quote not stored', script: CONTRACTS, expect: 'PRS-18 D2', check: outHas(/\[PRS-18 D2\][^\n]*sample\.k10\.gamma-app/), apply: (d) => editJson(d, EVIDENCE, (o) => { o.reference[ROW_ID['Gamma app']] = { [urlOf('Gamma app')]: ['SAMPLE other text'] }; }) },
  { name: 'PRS-18 D4: no decision row for the no-adapter rule', script: CONTRACTS, expect: 'PRS-18 D4', check: outHas(/\[PRS-18 D4\][^\n]*Canva/), apply: (d) => edit(d, SOURCES, (t) => replaceOnce(t, '| Tools without their own adapter (Canva, Beautiful.ai, Pitch and others) (Adapters) | skill decision, claims nothing about tool behaviour | — | — |\n', '')) },
  // reuse of the deck-* rule of scripts/test-golden-regex.js on a K10 scenario
  { name: 'golden: the bad sample of the Gemini forbid removed', script: GOLDEN, expect: 'deck bite', check: outHas(/deck-gemini-onboarding: mustNotMatch\[0\] is caught by no expectedPass:false fixture/), apply: (d) => editJson(d, FIXTURES, (o) => { o.fixtures = o.fixtures.filter((f) => !(f.id === GM && /поле Gamma в промпте/.test(f.name))); }) },
];

// ------------------------------------------------------------------ main
const failures = [];
const ok = (msg) => console.log(`PASS ${msg}`);
const bad = (msg) => { failures.push(msg); console.error(`FAIL ${msg}`); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'k10-prove-'));
try {
  // 1. BEFORE
  {
    const r = run(ROOT, TEST);
    const tags = tagsOf(r.out);
    if (r.code === 0) ok('BEFORE: test-adapters-a.js is green (K10 done)');
    else if (JSON.stringify(tags) === JSON.stringify(MAIN_RED)) ok(`BEFORE: red on exactly ${MAIN_RED.join(', ')} (no K10 text yet)`);
    else bad(`BEFORE: unexpected state, red on ${tags.join(', ') || '(no tag)'}:\n${r.out.slice(0, 1500)}`);
  }
  // 2. SAMPLE
  const base = path.join(tmp, 'sample');
  copyTree(ROOT, base);
  const done = run(base, TEST).code === 0;
  if (!done) applySample(base);
  {
    const r = run(base, TEST);
    if (r.code === 0) ok(`SAMPLE: test-adapters-a.js green on the ${done ? 'tree' : 'sample implementation'}`);
    else bad(`SAMPLE: test-adapters-a.js is red on the sample:\n${r.out.slice(0, 2000)}`);
    const k = run(base, CONTRACTS);
    const k10Lines = k.out.split('\n').filter((l) => /PRS-1[789]/.test(l) && /Gamma app|Copilot in PowerPoint|Gemini in Slides|Canva|Tools without their own adapter/.test(l));
    if (k10Lines.length) bad(`SAMPLE: test-contracts.js reports PRS-17/18/19 on K10 rows:\n${k10Lines.join('\n').slice(0, 2000)}`);
    else ok('SAMPLE: no PRS-17/18/19 line about a K10 row');
    const g = run(base, GOLDEN);
    if (g.code === 0) ok('SAMPLE: test-golden-regex.js green'); else bad(`SAMPLE: test-golden-regex.js red:\n${g.out.slice(0, 1500)}`);
  }
  // 3. MUTATE
  let n = 0;
  for (const m of MUTATIONS) {
    const dir = path.join(tmp, `m${++n}`);
    copyTree(base, dir);
    try { m.apply(dir); } catch (e) { bad(`${m.expect} «${m.name}»: mutation not applied (${e.message})`); continue; }
    const r = run(dir, m.script || TEST);
    const caught = m.check ? m.check(r.out) : tagsOf(r.out).includes(m.expect);
    if (r.code !== 0 && caught) ok(`${m.expect} «${m.name}» caught`);
    else bad(`${m.expect} «${m.name}» NOT caught (exit ${r.code}):\n${r.out.slice(0, 800)}`);
  }
  // 4. META
  const listChecks = (mutations) => {
    const trace = rdJson(ROOT, CONTRACT).trace;
    const lists = trace.filter((t) => t.kind === 'list').map((t) => t.check);
    return lists.filter((tag) => !mutations.some((m) => m.expect === tag && m.probe === 'remainder'));
  };
  const missing = listChecks(MUTATIONS);
  if (missing.length) bad(`META: list checks without a remainder probe: ${missing.join(', ')}`);
  else ok('META: every list check has a remainder probe');
  const control = listChecks(MUTATIONS.filter((m) => m.probe !== 'remainder'));
  if (control.length) ok(`META: the meta check bites (without the probes it names ${control.join(', ')})`);
  else bad('META: the meta check does not bite on a list without remainder probes');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
if (failures.length) { console.error(`\n${failures.length} K10 prove failure(s)`); process.exit(1); }
console.log(`OK: K10 adapters-a tests bite (${MUTATIONS.length} mutations)`);
