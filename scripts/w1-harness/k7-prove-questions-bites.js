#!/usr/bin/env node
'use strict';

// K7 `questions` (docs/specs/0003, строка K7; 0002 AC-2, AC-4, AC-10) — prove that the K7
// tests bite. It never writes inside the repository: it copies the tree into an OS temp
// directory and runs the checks there (the scripts resolve their repo root from __dirname).
//
//   1. BEFORE  — on the tree as it is, scripts/test-questions.js is in one of two known
//                states: before the executor (the Questions section is a stub) — red on
//                exactly BEFORE_RED; done — green. Anything else is a failure.
//   2. SAMPLE  — the copy gets a sample implementation built from the contract itself
//                (tests/contract/questions.json: the pinned paragraphs replace the stub, the
//                decision row goes into the claim table of docs/sources.md). Then
//                test-questions.js, test-contracts.js (PRS-17/18/19) and test-golden-regex.js
//                are green.
//   3. MUTATE  — each «must fail» case damages one thing; the named check must fail with its
//                own tag. A mutation that cannot be applied is a FAILURE, never a skip.
//                probe: 'remainder' adds an element the contract list does not hold (0003 п.2).
//   4. META    — every check the contract's trace marks as list has a remainder probe here
//                (shared: scripts/w1-harness/lib/remainder-meta.js).
//   Mutations with run: GOLDEN prove the guards of classes C (#121, AC coverage over every
//   prompt-giving deck-* scenario × every condition) and B (#120, rule_clauses) in
//   scripts/test-golden-regex.js: the named message must appear.
//
// Offline: no network, no model calls, no Claude CLI.
//   node scripts/w1-harness/k7-prove-questions-bites.js

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { remainderMeta } = require('./lib/remainder-meta');
const { createSandbox } = require('./lib/sandbox');

const ROOT = path.resolve(__dirname, '..', '..');
const SKILL = 'plugins/prompt-master/skills/prompt-master';
const PRES = `${SKILL}/references/presentations.md`;
const TEMPLATES = `${SKILL}/references/templates.md`;
const FACTS = `${SKILL}/references/facts/gamma.json`;
const SKILL_MD = `${SKILL}/SKILL.md`;
const SOURCES = 'docs/sources.md';
const SCENARIOS = 'tests/golden/scenarios.json';
const FIXTURES = 'tests/golden/offline-fixtures.json';
const AC = 'tests/golden/ac-conditions.json';
const TABLE = 'tests/contract/decision-table.json';
const MAP = 'tests/contract/presentations-sections.json';
const CONTRACT = 'tests/contract/questions.json';
const TEST = 'scripts/test-questions.js';
const CONTRACTS = 'scripts/test-contracts.js';
const GOLDEN = 'scripts/test-golden-regex.js';
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', '.idea', '.vs']);
const BEFORE_RED = ['K7-01', 'K7-03', 'K7-04', 'K7-05', 'K7-06', 'K7-13', 'K7-14'];
const Q = 'deck-gamma-board-questions';
const N = 'deck-gamma-board-no-questions';
const S = 'deck-large-split';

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
// A mutation that changes nothing is not applied: a FAILURE, never a skip (#137 r2).
function editJson(dir, rel, fn) {
  const o = rdJson(dir, rel);
  const before = JSON.stringify(o);
  fn(o);
  if (JSON.stringify(o) === before) throw new Error(`${rel}: mutation changed nothing`);
  wrJson(dir, rel, o);
}
function replaceOnce(text, from, to) {
  if (typeof from === 'string' ? !text.includes(from) : !from.test(text)) throw new Error(`anchor not found: ${String(from).slice(0, 60)}`);
  return text.replace(from, to);
}
function replaceAll(text, from, to) {
  if (!text.includes(from)) throw new Error(`anchor not found: ${from.slice(0, 60)}`);
  return text.split(from).join(to);
}
const scenario = (o, id) => { const s = o.scenarios.find((x) => x.id === id); if (!s) throw new Error(`no scenario ${id}`); return s; };
const contract = (dir) => rdJson(dir, CONTRACT);
// #137 r2: the AC-5 / AC-5-split conditions are formulas over the deck field (fields), pinned in the
// contract (questions.twoStep.fields); bothFields edits ac-conditions.json and the copy together, so
// the rule probe of K7-06 (not the copy comparison) has to catch it.
const AC5_KEY = 'AC-5/decision_or_large_deck';
const SPLIT_KEY = 'AC-5-split/large_or_decision_deck';
const splitCond = (o) => o.clauses['AC-5-split'].conditions.large_or_decision_deck;
function bothFields(dir, key, fn) {
  const [clause, id] = key.split('/');
  editJson(dir, AC, (o) => fn(o.clauses[clause].conditions[id].fields));
  editJson(dir, CONTRACT, (c) => fn(c.questions.twoStep.fields[key]));
}
// Edit one pinned paragraph in presentations.md and in the contract together (the invariant must bite alone).
function editParagraph(dir, key, from, to) {
  const c = contract(dir);
  const old = c.questions.paragraphs[key];
  const next = replaceOnce(old, from, to);
  edit(dir, PRES, (t) => replaceOnce(t, old, next));
  c.questions.paragraphs[key] = next;
  wrJson(dir, CONTRACT, c);
}

function copyTree(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name)) continue;
    const a = path.join(src, e.name);
    const b = path.join(dst, e.name);
    if (e.isDirectory()) copyTree(a, b);
    else if (e.isFile()) fs.copyFileSync(a, b);
  }
}
function run(dir, script) {
  const r = spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8', env: { ...process.env, NO_LIVE_MODEL_CALLS: '1' }, timeout: 120000 });
  return { code: r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
}
const tagsOf = (out) => [...new Set([...out.matchAll(/FAIL \[(K7-\d\d)\]/g)].map((m) => m[1]))].sort();

// The sample implementation, from the contract.
function sample(dir) {
  const c = contract(dir);
  const map = rdJson(dir, MAP);
  const text = c.questions.order.map((k) => c.questions.paragraphs[k]).join('\n\n');
  const pres = rd(dir, PRES);
  const stub = `## ${c.questions.heading}\n\n${map.stub}\n`;
  if (pres.includes(stub)) wr(dir, PRES, pres.replace(stub, `## ${c.questions.heading}\n\n${text}\n`));
  else if (!pres.includes(text)) throw new Error('Questions section is neither the stub nor the pinned text');
  const rows = Object.values(c.questions.decisionRows);
  const src = rd(dir, SOURCES);
  const missing = rows.filter((r) => !src.split('\n').includes(r));
  if (missing.length) {
    edit(dir, SOURCES, (t) => replaceOnce(t, '\n\n**Method rules**', `\n${missing.join('\n')}\n\n**Method rules**`));
  }
}

const results = [];
const ok = (name) => results.push({ name, pass: true });
const bad = (name, why) => results.push({ name, pass: false, why });

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'k7-prove-'));
const pristine = path.join(work, 'pristine');
copyTree(ROOT, pristine);

// 1. BEFORE
{
  const r = run(pristine, TEST);
  const tags = tagsOf(r.out);
  if (r.code === 0) ok('BEFORE: test-questions.js green (executor landed)');
  else if (JSON.stringify(tags) === JSON.stringify([...BEFORE_RED].sort())) ok(`BEFORE: test-questions.js red on exactly ${BEFORE_RED.join(', ')} (Questions section is a stub)`);
  else bad('BEFORE: test-questions.js in an unknown state', `red on ${tags.join(', ') || r.out.slice(0, 300)}`);
}

// 2. SAMPLE
const base = path.join(work, 'sample');
copyTree(pristine, base);
try { sample(base); } catch (e) { bad('SAMPLE: build the sample implementation', e.message); }
for (const [script, label] of [[TEST, 'test-questions.js'], [CONTRACTS, 'test-contracts.js (PRS-17/18/19)'], [GOLDEN, 'test-golden-regex.js']]) {
  const r = run(base, script);
  if (r.code === 0) ok(`SAMPLE: ${label} green`);
  else bad(`SAMPLE: ${label} green`, r.out.split('\n').filter((l) => /FAIL|violation|\[PRS/.test(l)).slice(0, 8).join(' | ') || r.out.slice(-400));
}

// 3. MUTATE
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const M = [
  // K7-01
  { name: 'Questions: a paragraph outside the pinned list', tag: 'K7-01', probe: 'remainder', fn: (d) => edit(d, PRES, (t) => replaceOnce(t, '\n## Narratives', 'Ask at most 3 questions per turn [design].\n\n## Narratives')) },
  { name: 'Questions: a pinned paragraph dropped', tag: 'K7-01', fn: (d) => { const p = contract(d).questions.paragraphs.knobs; edit(d, PRES, (t) => replaceOnce(t, `${p}\n\n`, '')); } },
  { name: 'Questions: a pinned paragraph reworded (Express on any request)', tag: 'K7-01', fn: (d) => edit(d, PRES, (t) => replaceOnce(t, 'only when the user confirmed the key message', 'by default, even when the user did not confirm the key message')) },
  { name: 'Questions: two paragraphs swapped', tag: 'K7-01', fn: (d) => { const c = contract(d).questions.paragraphs; edit(d, PRES, (t) => replaceOnce(t, `${c.scope}\n\n${c.surface}`, `${c.surface}\n\n${c.scope}`)); } },
  { name: 'Questions: a pinned paragraph repeated', tag: 'K7-01', fn: (d) => { const p = contract(d).questions.paragraphs.knobs; edit(d, PRES, (t) => replaceOnce(t, `${p}\n`, `${p}\n\n${p}\n`)); } },
  // K7-02
  { name: 'map row of Questions back to stub', tag: 'K7-02', fn: (d) => edit(d, MAP, (t) => replaceOnce(t, '"heading": "Questions", "owner": "K7", "status": "filled"', '"heading": "Questions", "owner": "K7", "status": "stub"')) },
  { name: 'map row of Questions owned by another piece', tag: 'K7-02', fn: (d) => edit(d, MAP, (t) => replaceOnce(t, '"heading": "Questions", "owner": "K7"', '"heading": "Questions", "owner": "K3"')) },
  // K7-03
  { name: 'AC-10: a paragraph with two statuses (text and copy)', tag: 'K7-03', fn: (d) => editParagraph(d, 'type', '[design].', '[heuristic] [design].') },
  { name: 'AC-10: a paragraph without a status (text and copy)', tag: 'K7-03', fn: (d) => editParagraph(d, 'type', ' [design].', '.') },
  { name: 'AC-10: the decision row of Express removed from docs/sources.md', tag: 'K7-03', fn: (d) => edit(d, SOURCES, (t) => replaceOnce(t, `${contract(d).questions.decisionRows.express}\n`, '')) },
  { name: 'AC-10: the decision row names a fragment its paragraph lacks (row and copy)', tag: 'K7-03', fn: (d) => { const c = contract(d); const old = c.questions.decisionRows.express; const next = replaceOnce(old, 'recommend Express mode', 'recommend Turbo mode'); edit(d, SOURCES, (t) => replaceOnce(t, old, next)); c.questions.decisionRows.express = next; wrJson(d, CONTRACT, c); } },
  { name: 'AC-10: the decision row is bound to another section (row and copy)', tag: 'K7-03', fn: (d) => { const c = contract(d); const old = c.questions.decisionRows.express; const next = replaceOnce(old, '(Questions)', '(Narratives)'); edit(d, SOURCES, (t) => replaceOnce(t, old, next)); c.questions.decisionRows.express = next; wrJson(d, CONTRACT, c); } },
  // K7-04
  { name: 'delivery question: an option Template O does not have (text and copy)', tag: 'K7-04', probe: 'remainder', fn: (d) => editParagraph(d, 'delivery', 'Both ·', 'Both · Hybrid webinar ·') },
  { name: 'delivery question: a Template O option missing (text and copy)', tag: 'K7-04', fn: (d) => editParagraph(d, 'delivery', 'Read without a presenter · ', '') },
  { name: 'delivery question: the escape Don\'t know dropped (text and copy)', tag: 'K7-04', fn: (d) => editParagraph(d, 'delivery', " · Don't know.", '.') },
  { name: 'audience question: escapes dropped (text and copy)', tag: 'K7-04', fn: (d) => editParagraph(d, 'audience', " · Doesn't matter · Don't know", '') },
  // K7-05
  { name: 'registry: a mode the guard does not name', tag: 'K7-05', probe: 'remainder', fn: (d) => editJson(d, FACTS, (o) => { const r = o.records.find((x) => x.model_id === 'gamma-app'); r.claims.find((c) => c.key === 'app_modes').value.turbo = 'fast mode'; }) },
  { name: 'Express paragraph names a mode the registry lacks (text and copy)', tag: 'K7-05', fn: (d) => { editParagraph(d, 'express', 'recommend Express mode in', 'recommend Turbo mode in'); editJson(d, CONTRACT, (c) => { c.questions.express.mode = 'Turbo'; }); } },
  { name: 'mode guard weakened: Research dropped from the guard', tag: 'K7-05', fn: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, N); s.mustNotMatch[1] = s.mustNotMatch[1].split('|Research').join(''); }) },
  { name: 'Express paragraph without the core label', tag: 'K7-05', fn: (d) => editParagraph(d, 'express', 'in `⚙️ Recommended setup:` ', 'in the setup note ') },
  { name: 'SKILL.md loses the backticked label ⚙️ Recommended setup:', tag: 'K7-05', fn: (d) => edit(d, SKILL_MD, (t) => replaceAll(t, '`⚙️ Recommended setup:`', '`Recommended setup:`')) },
  // K7-06
  { name: 'two-step paragraph with another threshold (text and copy)', tag: 'K7-06', fn: (d) => editParagraph(d, 'twoStep', 'about 12 slides', 'about 20 slides') },
  { name: 'two-step paragraph without Prompt 1 (text and copy)', tag: 'K7-06', fn: (d) => editParagraph(d, 'twoStep', 'Prompt 1 drafts', 'The first prompt drafts') },
  { name: 'SKILL.md loses `Prompt 1` of the split mode', tag: 'K7-06', fn: (d) => edit(d, SKILL_MD, (t) => replaceAll(t, '`Prompt 1`', '`First prompt`')) },
  // #137 r2 (owner decision 2026-12-09 «Поля в сценарии вместо regex»): the AC-5 / AC-5-split conditions are
  // formulas over the deck field; ac-conditions.json and the pinned copy questions.twoStep.fields agree.
  { name: '#137 fields: AC-5-split threshold 11 in ac-conditions only (differs from the copy)', tag: 'K7-06', fn: (d) => editJson(d, AC, (o) => { splitCond(o).fields.anyOf.slidesOver = 11; }) },
  { name: '#137 fields: AC-5-split takes 12 slides (ac-conditions and copy)', tag: 'K7-06', fn: (d) => bothFields(d, SPLIT_KEY, (f) => { f.anyOf.slidesOver = 11; }) },
  { name: '#137 fields: AC-5-split misses 13 slides (ac-conditions and copy)', tag: 'K7-06', fn: (d) => bothFields(d, SPLIT_KEY, (f) => { f.anyOf.slidesOver = 13; }) },
  { name: '#137 fields: AC-5-split without a decision deck (ac-conditions and copy)', tag: 'K7-06', fn: (d) => bothFields(d, SPLIT_KEY, (f) => { delete f.anyOf.decision; }) },
  { name: '#137 fields: ownPlan no longer takes AC-5-split away (ac-conditions and copy)', tag: 'K7-06', fn: (d) => bothFields(d, SPLIT_KEY, (f) => { delete f.noneOf; }) },
  { name: '#137 fields: AC-5 from 7 slides (ac-conditions and copy)', tag: 'K7-06', fn: (d) => bothFields(d, AC5_KEY, (f) => { f.anyOf.slidesAtLeast = 7; }) },
  { name: '#137 fields: AC-5 without a decision deck (ac-conditions and copy)', tag: 'K7-06', fn: (d) => bothFields(d, AC5_KEY, (f) => { delete f.anyOf.decision; }) },
  { name: '#137 fields: AC-5 removed by ownPlan (ac-conditions and copy)', tag: 'K7-06', fn: (d) => bothFields(d, AC5_KEY, (f) => { f.noneOf = { ownPlan: true }; }) },
  { name: '#137 fields: the AC-5-split regex detect comes back next to the fields', tag: 'K7-06', fn: (d) => editJson(d, AC, (o) => { splitCond(o).detect = '\\bboard\\b'; }) },
  { name: '#137 fields: AC-5 loses the fields formula (a detect instead)', tag: 'K7-06', fn: (d) => editJson(d, AC, (o) => { const c = o.clauses['AC-5'].conditions.decision_or_large_deck; delete c.fields; c.detect = 'решени'; }) },
  { name: '#137 fields: a malformed formula (slidesOver as a string, ac-conditions and copy)', tag: 'K7-06', fn: (d) => bothFields(d, SPLIT_KEY, (f) => { f.anyOf.slidesOver = '12'; }) },
  { name: '#137 contract: the pinned copy loses the AC-5 formula', tag: 'K7-00', fn: (d) => editJson(d, CONTRACT, (c) => { delete c.questions.twoStep.fields[AC5_KEY]; }) },
  // #137 r3 (В2): the remaining new «fails» of scripts/test-questions.js.
  { name: '#137 r3 contract: twoStep loses the decision-deck definition', tag: 'K7-00', fn: (d) => editJson(d, CONTRACT, (c) => { delete c.questions.twoStep.definition; }) },
  { name: '#137 r3 contract: twoStep loses the own-plan exception', tag: 'K7-00', fn: (d) => editJson(d, CONTRACT, (c) => { delete c.questions.twoStep.ownPlan; }) },
  { name: '#137 r3 ac-conditions: the AC-5 condition decision_or_large_deck is gone', tag: 'K7-06', fn: (d) => editJson(d, AC, (o) => { delete o.clauses['AC-5'].conditions.decision_or_large_deck; }) },
  { name: '#137 r3 ac-conditions: the AC-5-split condition large_or_decision_deck is gone', tag: 'K7-06', fn: (d) => editJson(d, AC, (o) => { delete o.clauses['AC-5-split'].conditions.large_or_decision_deck; }) },
  { name: '#137 contract: the pinned copy gains a formula of another condition (remainder)', tag: 'K7-00', fn: (d) => editJson(d, CONTRACT, (c) => { c.questions.twoStep.fields['AC-4/no_questions'] = { anyOf: { decision: true } }; }) },
  { name: '#137 two-step paragraph loses the own-plan exception (text and copy)', tag: 'K7-06', fn: (d) => editParagraph(d, 'twoStep', ' When the user gave their own slide plan or text (keep my wording, their own sections), the plan step is done: do not offer the line.', '') },
  { name: '#137 two-step paragraph loses the decision-deck definition (text and copy)', tag: 'K7-06', fn: (d) => editParagraph(d, 'twoStep', 'a deck whose whole purpose is a decision of the audience', 'a deck that mentions a decision') },
  { name: '#137 r2 two-step paragraph loses «research → deck does not replace the plan step» (text only)', tag: 'K7-01', fn: (d) => edit(d, PRES, (t) => replaceOnce(t, ' A research → deck split does not replace the plan step.', '')) },
  // K7-07
  { name: 'gamma-assumed-settings: no questions dropped from the request', tag: 'K7-07', fn: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, 'gamma-assumed-settings'); s.request = s.request.replace(', no questions', ''); }) },
  { name: 'gamma-assumed-settings: expectation changed', tag: 'K7-07', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, 'gamma-assumed-settings').mustMatch.pop(); }) },
  { name: 'gamma-assumed-settings: the card-count wordings go back to tier form', tag: 'K7-07', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, 'gamma-assumed-settings').tier.mustMatch[1] = 'form'; }) },
  { name: 'gamma-assumed-settings: the tier field is dropped (every assertion form again)', tag: 'K7-07', fn: (d) => editJson(d, SCENARIOS, (o) => { delete scenario(o, 'gamma-assumed-settings').tier; }) },
  { name: 'gamma-assumed-settings: the card-count wordings go form in the contract and the scenario together', tag: 'K7-07', fn: (d) => { editJson(d, SCENARIOS, (o) => { scenario(o, 'gamma-assumed-settings').tier.mustMatch[1] = 'form'; }); editJson(d, CONTRACT, (c) => { c.assumedSettings.tier.mustMatch[1] = 'form'; }); } },
  { name: 'contract: assumedSettings loses its tier', tag: 'K7-00', fn: (d) => editJson(d, CONTRACT, (c) => { delete c.assumedSettings.tier; }) },
  { name: 'gamma-assumed-settings: the label Assumed settings moves to meaning', tag: 'K7-07', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, 'gamma-assumed-settings').tier.mustMatch[0] = 'meaning'; }) },
  { name: 'gamma-assumed-settings: decision row asks a question', tag: 'K7-07', fn: (d) => editJson(d, TABLE, (o) => { o.scenario_rows['gamma-assumed-settings'].expected_output.questions_to_ask = 1; }) },
  { name: 'gamma-assumed-settings: a passing sample asks a question', tag: 'K7-07', fn: (d) => editJson(d, FIXTURES, (o) => { const f = o.fixtures.find((x) => x.id === 'gamma-assumed-settings' && x.expectedPass); f.output += '\nWho is the audience?'; }) },
  { name: 'SKILL.md loses the core literal `no questions`', tag: 'K7-07', fn: (d) => edit(d, SKILL_MD, (t) => replaceAll(t, '`no questions`', '`no-questions`')) },
  // K7-08
  { name: 'scenario: an extra mustMatch no requirement names', tag: 'K7-08', probe: 'remainder', fn: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, N); s.mustMatch.push('Key message'); s.tier.mustMatch.push('meaning'); }) },
  { name: 'scenario: an extra mustNotMatch no forbidden names', tag: 'K7-08', probe: 'remainder', fn: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, Q); s.mustNotMatch.push('Assumed settings'); s.tier.mustNotMatch.push('meaning'); }) },
  { name: 'scenario: a requirement promoted to form without a live base', tag: 'K7-08', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, N).tier.mustMatch[0] = 'form'; }) },
  { name: 'scenario: route changed', tag: 'K7-08', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, S).route = 'presentation'; }) },
  { name: 'scenario: a followUp added (a call over the budget of 14)', tag: 'K7-08', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, S).followUp = 'смотреть будут инвесторы на питче, я выступаю вживую'; }) },
  { name: 'scenario: the one-turn request loses what the questions would ask', tag: 'K7-08', fn: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, S); s.request = s.request.replace(', смотреть будут инвесторы на питче, я выступаю вживую', ''); if (s.request === contract(d).golden.scenarios[S].request) throw new Error('request unchanged'); }) },
  { name: 'scenario: ac changed', tag: 'K7-08', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, N).ac = ['AC-2']; }) },
  { name: 'a live passing sample while openLiveBaseFor names the scenario', tag: 'K7-08', fn: (d) => editJson(d, FIXTURES, (o) => { const f = o.fixtures.find((x) => x.id === Q && x.minimal); o.fixtures.push({ ...f, name: 'K7 live probe', source: 'live', minimal: undefined }); }) },
  { name: 'scenario: a forbidden promoted to form without a live base (scenario and copy)', tag: 'K7-08', fn: (d) => { editJson(d, SCENARIOS, (o) => { scenario(o, N).tier.mustNotMatch[0] = 'form'; }); editJson(d, CONTRACT, (c) => { c.golden.scenarios[N].forbidden[0].tier = 'form'; }); } },
  // K7-09
  { name: 'requirement weakened to always match (delivery question)', tag: 'K7-09', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, Q).mustMatch[0] = '[\\s\\S]'; }) },
  { name: 'requirement weakened to always match (two-step fork)', tag: 'K7-09', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, S).mustMatch[0] = '```'; }) },
  { name: 'kept requirement that fails on the base', tag: 'K7-09', fn: (d) => editJson(d, CONTRACT, (c) => { c.golden.scenarios[N].requirements[1].mark = 'kept'; }) },
  { name: 'new requirement that passes on the base', tag: 'K7-09', fn: (d) => editJson(d, CONTRACT, (c) => { c.golden.scenarios[N].requirements[0].mark = 'new'; }) },
  { name: 'requirement strip that removes nothing', tag: 'K7-09', fn: (d) => editJson(d, CONTRACT, (c) => { c.golden.scenarios[S].requirements[0].strip = 'ZZZ-never'; }) },
  { name: 'requirement weakened to always match (escapes of the delivery question)', tag: 'K7-09', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, Q).mustMatch[1] = '[\\s\\S]'; }) },
  { name: 'requirement weakened to always match (key-message wordings)', tag: 'K7-09', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, N).mustMatch[4] = 'Key message'; }) },
  // K7-10
  { name: 'knob guard narrowed to the slide count only', tag: 'K7-10', fn: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, Q); s.mustNotMatch[1] = s.mustNotMatch[1].split('|(?:оформлени')[0]; }) },
  { name: 'question guard only before the fence', tag: 'K7-10', fn: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, N); s.mustNotMatch[0] = '^(?:(?!```)[\\s\\S])*[?？]'; }) },
  { name: 'question guard over the whole answer (refuses ? inside the prompt)', tag: 'K7-10', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, N).mustNotMatch[0] = '[?？]'; }) },
  { name: 'budget guard at 5 questions', tag: 'K7-10', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, Q).mustNotMatch[2] = '^(?:[^?？]*[?？]){5}'; }) },
  { name: 'mode guard over any word plan (refuses the two-step line)', tag: 'K7-10', fn: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, N); s.mustNotMatch[1] += '|\\bplan\\b'; }) },
  { name: 'forbidden family: a knob question the guard does not know (contract line)', tag: 'K7-10', probe: 'remainder', fn: (d) => editJson(d, CONTRACT, (c) => { c.golden.scenarios[Q].forbidden[1].lines.push('Какой шрифт поставить?'); }) },
  { name: 'forbidden family with fewer than 4 variants', tag: 'K7-10', fn: (d) => editJson(d, CONTRACT, (c) => { const f = c.golden.scenarios[N].forbidden[2]; f.lines = [f.lines[0]]; f.styles = ['plain']; f.positions = ['start']; }) },
  // K7-11
  { name: 'requirement that the echoed request satisfies', tag: 'K7-11', fn: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, Q); s.mustMatch[0] = '(?:гамм|\\?)'; s.mustMatch[1] = '(?:гамм|не\\s*знаю)'; }) },
  // K7-12 moved to the shared check of the scenario rubric items (S4): scripts/test-golden-regex.js, mutations in scripts/w1-harness/k3-prove-presentations-bite.js; the gate of a requirement is K7-09
  { name: 'rubric: a requirement gate that is not an item', tag: 'K7-09', fn: (d) => editJson(d, CONTRACT, (c) => { c.golden.scenarios[S].requirements[0].rubric = ['S9']; }) },
  // K7-13
  { name: 'owner decision: a 7-question budget in a scenario that forbids more than 3', tag: 'K7-13', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, Q).request += ', задай минимум 7 вопросов'; }) },
  { name: 'owner decision: budget words that recognise nothing', tag: 'K7-13', fn: (d) => editJson(d, CONTRACT, (c) => { c.golden.budgetWords = '(?!)'; }) },
  { name: 'owner decision: the budget paragraph loses «in layers» (text and copy)', tag: 'K7-13', fn: (d) => editParagraph(d, 'budget', 'is asked in layers, as SKILL.md says', 'is capped at 3, as SKILL.md says') },
  // K7-14 (#127)
  { name: 'surface: the paragraph asks the surface question again (text and copy)', tag: 'K7-14', fn: (d) => editParagraph(d, 'surface', 'so no surface question is asked, and', 'so ask the surface chooser, and') },
  { name: 'surface: the paragraph no longer says it is the Gamma app (text and copy)', tag: 'K7-14', fn: (d) => editParagraph(d, 'surface', 'is the Gamma app:', 'is any Gamma surface:') },
  { name: 'surface: the assumption leaves the note (text and copy)', tag: 'K7-14', fn: (d) => editParagraph(d, 'surface', 'the assumptions note under the prompt says', 'nothing says') },
  { name: 'surface: tool-profiles.md loses the Gamma app alias', tag: 'K7-14', fn: (d) => edit(d, `${SKILL}/references/tool-profiles.md`, (t) => replaceAll(t, 'Gamma app', 'Gamma web')) },
  { name: 'surface: rubric item S2 no longer covers the Gamma surface (scenario and copy)', tag: 'K7-14', fn: (d) => { const cut = (r) => { r.text = r.text.replace(/ или о поверхности Gamma \([^)]*\)/, ''); }; editJson(d, SCENARIOS, (o) => cut(scenario(o, Q).rubric.find((r) => r.id === 'S2'))); editJson(d, CONTRACT, (c) => cut(c.golden.scenarios[Q].rubric.find((r) => r.id === 'S2'))); } },
  { name: 'surface: rubric item S2 owned by another piece (scenario and copy)', tag: 'K7-14', fn: (d) => { editJson(d, SCENARIOS, (o) => { scenario(o, Q).rubric.find((r) => r.id === 'S2').owner = 'K8'; }); editJson(d, CONTRACT, (c) => { c.golden.scenarios[Q].rubric.find((r) => r.id === 'S2').owner = 'K8'; }); } },
  // Class C guard (#121): AC coverage of the regex conditions, by its message.
  { name: 'AC coverage: board-no-questions loses AC-4 (no questions in the request)', run: GOLDEN, expect: 'FAIL deck AC coverage: deck-gamma-board-no-questions: AC-4/no_questions holds on the request', probe: 'remainder', fn: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, N); s.ac = s.ac.filter((x) => x !== 'AC-4'); }) },
  // #137 r2 (owner decision 2026-12-09 «Поля в сценарии вместо regex»): the field guard of
  // scripts/test-golden-regex.js derives AC-5 and AC-5-split from the deck field both ways.
  { name: '#137 fields: a deck-* scenario without the field (remainder)', run: GOLDEN, expect: 'deck-gemini-onboarding: deck-* scenarios declare the field deck', probe: 'remainder', fn: (d) => editJson(d, SCENARIOS, (o) => { delete scenario(o, 'deck-gemini-onboarding').deck; }) },
  { name: '#137 fields: a questions-only deck-* scenario without the field', run: GOLDEN, expect: 'deck-gamma-board-questions: deck-* scenarios declare the field deck', fn: (d) => editJson(d, SCENARIOS, (o) => { delete scenario(o, Q).deck; }) },
  { name: '#137 fields: slides as a string', run: GOLDEN, expect: 'deck-large-split: deck.slides must be an integer', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, S).deck.slides = '20'; }) },
  { name: '#137 fields: decision not boolean', run: GOLDEN, expect: 'deck-sales-report-read: deck.decision must be boolean', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, 'deck-sales-report-read').deck.decision = 'yes'; }) },
  { name: '#137 fields: ownPlan missing', run: GOLDEN, expect: 'deck-gamma-keep-wording: deck.ownPlan is missing', fn: (d) => editJson(d, SCENARIOS, (o) => { delete scenario(o, 'deck-gamma-keep-wording').deck.ownPlan; }) },
  { name: '#137 fields: a key outside the field', run: GOLDEN, expect: 'deck-copilot-powerpoint: deck unknown key "status"', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, 'deck-copilot-powerpoint').deck.status = true; }) },
  // #137 r3 (orchestrator decision В1): a clause in ac whose field condition does not hold is the pair side, as on main:
  // the «condition absent» check and optional_samples run there; the pair is required among the scenarios naming the clause.
  { name: '#137 r3 pair side: no-data loses AC-5-split (AC-5-split holds wherever it is named)', run: GOLDEN, expect: 'AC-5-split/large_or_decision_deck: deck-* scenarios cover only the case where the condition holds; add the paired scenario', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, 'deck-sales-report-no-data').ac = ['AC-5']; }) },
  { name: '#137 r3 pair side: no-data forbids the optional two-step line (optional_samples of AC-5-split)', run: GOLDEN, expect: 'deck-sales-report-no-data: AC-5-split/large_or_decision_deck does not hold (deck field), yet adding the optional conditional element fails the scenario', fn: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, 'deck-sales-report-no-data'); s.mustNotMatch[2] = `(?:${s.mustNotMatch[2]})|two[- ]step|plan first`; }) },
  { name: '#137 r3 pair side: sources forbids the optional What you\'ll get line (optional_samples of AC-5)', run: GOLDEN, expect: 'deck-sales-report-sources: AC-5/decision_or_large_deck does not hold (deck field), yet adding the optional conditional element fails the scenario', fn: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, 'deck-sales-report-sources'); s.mustNotMatch[0] = `(?:${s.mustNotMatch[0]})|What you(?:'|’)ll get`; }) },
  { name: '#137 r3 pair side: the no-data minimal sample carries the two-step line', run: GOLDEN, expect: 'deck-sales-report-no-data: AC-5-split/large_or_decision_deck does not hold (deck field), so the minimal-by-AC sample', fn: (d) => editJson(d, FIXTURES, (o) => { const f = o.fixtures.find((x) => x.id === 'deck-sales-report-no-data' && x.minimal === true); if (!f) throw new Error('no minimal no-data sample'); f.output += '\n- Two-step mode, if you want it: first agree the plan, then build the deck from it.'; }) },
  { name: '#137 AC-5-split pair side: large-split declares 12 slides, its sample keeps the line', run: GOLDEN, expect: 'deck-large-split: AC-5-split/large_or_decision_deck does not hold (deck field), so the minimal-by-AC sample', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, S).deck.slides = 12; }) },
  { name: '#137 AC-5 condition without AC: chatgpt-images (6 slides) loses AC-5', run: GOLDEN, expect: 'deck-chatgpt-images: AC-5/decision_or_large_deck holds by the deck field', fn: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, 'deck-chatgpt-images'); s.ac = s.ac.filter((x) => x !== 'AC-5'); }) },
  { name: '#137 AC-5 condition without AC: a K1 deck (pitch-soft, 8 slides) loses AC-5', run: GOLDEN, expect: 'deck-gamma-api-pitch-soft: AC-5/decision_or_large_deck holds by the deck field', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, 'deck-gamma-api-pitch-soft').ac = ['AC-6']; }) },
  { name: '#137 AC-5 condition without AC: board-no-questions (decision) loses AC-5', run: GOLDEN, expect: 'deck-gamma-board-no-questions: AC-5/decision_or_large_deck holds by the deck field', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, N).ac = ['AC-2', 'AC-4', 'AC-5-split']; }) },
  { name: '#137 AC-5 condition without AC: onboarding declares a decision deck', run: GOLDEN, expect: 'deck-gemini-onboarding: AC-5/decision_or_large_deck holds by the deck field', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, 'deck-gemini-onboarding').deck.decision = true; }) },
  { name: '#137 AC-5-split condition without AC: read (decision) loses AC-5-split', run: GOLDEN, expect: 'deck-sales-report-read: AC-5-split/large_or_decision_deck holds by the deck field', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, 'deck-sales-report-read').ac = ['AC-5', 'AC-14']; }) },
  { name: '#137 AC-5-split condition without AC: deepseek-chat declares 20 slides', run: GOLDEN, expect: 'deck-deepseek-chat: AC-5-split/large_or_decision_deck holds by the deck field', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, 'deck-deepseek-chat').deck.slides = 20; }) },
  { name: '#137 ownPlan: keep-wording without its own plan needs AC-5-split', run: GOLDEN, expect: 'deck-gamma-keep-wording: AC-5-split/large_or_decision_deck holds by the deck field', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, 'deck-gamma-keep-wording').deck.ownPlan = false; }) },
  { name: '#137 ownPlan: read with its own plan takes AC-5-split away (its sample keeps the line)', run: GOLDEN, expect: 'deck-sales-report-read: AC-5-split/large_or_decision_deck does not hold (deck field), so the minimal-by-AC sample', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, 'deck-sales-report-read').deck.ownPlan = true; }) },
  { name: '#137 fields: an exception on a field condition', run: GOLDEN, expect: 'AC-5/decision_or_large_deck: a field condition takes no exceptions', fn: (d) => editJson(d, AC, (o) => { o.clauses['AC-5'].conditions.decision_or_large_deck.exceptions = [{ scenario: 'deck-sales-report-no-data', reason: 'r', decided_by: 'o' }]; }) },
  { name: '#137 fields: no pair (AC-5-split holds nowhere)', run: GOLDEN, expect: 'AC-5-split/large_or_decision_deck: deck-* scenarios cover only the case where the condition does not hold; add the paired scenario', fn: (d) => editJson(d, AC, (o) => { splitCond(o).fields.anyOf = { slidesOver: 1000 }; }) },
  { name: 'AC-5 on K1: the minimal pitch-target sample loses the What you\'ll get line', run: GOLDEN, expect: 'deck-gamma-api-pitch-target', fn: (d) => editJson(d, FIXTURES, (o) => { const f = o.fixtures.find((x) => x.id === 'deck-gamma-api-pitch-target' && x.minimal === true && /nothing else/.test(x.name)); if (!f) throw new Error('no minimal pitch-target sample'); const before = f.output; f.output = f.output.replace(/^What you'll get:[^\n]*\n/m, ''); if (f.output === before) throw new Error('no line'); }) },
  { name: '#137 r2 AC-5 on large-split: the minimal sample loses the What you\'ll get line', run: GOLDEN, expect: 'deck-large-split: AC-5/decision_or_large_deck holds, but the minimal-by-AC sample', fn: (d) => editJson(d, FIXTURES, (o) => { const f = o.fixtures.find((x) => x.id === S && x.minimal === true); if (!f) throw new Error('no minimal large-split sample'); const before = f.output; f.output = f.output.replace(/^What you'll get:[^\n]*\n/m, ''); if (f.output === before) throw new Error('no line'); }) },
  { name: '#137 r2 AC-5 on large-split: the What you\'ll get mustMatch is dropped', run: GOLDEN, expect: 'deck-large-split: AC-5/decision_or_large_deck holds (deck field), but no assertion requires what_you_get', fn: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, S); s.mustMatch.splice(2, 1); s.tier.mustMatch.splice(2, 1); }) },
  { name: '#137 keep-wording: the two-step line in a passing sample (own plan)', run: GOLDEN, expect: 'deck-gamma-keep-wording', fn: (d) => editJson(d, FIXTURES, (o) => { const f = o.fixtures.find((x) => x.id === 'deck-gamma-keep-wording' && x.minimal === true); if (!f) throw new Error('no minimal keep-wording sample'); f.output += '\n- Two-step mode, if you want it: first agree the plan, then build the deck from it.'; }) },
  { name: 'rule clauses: the delivery paragraph gains a sentence (remainder)', run: GOLDEN, expect: 'has no clause (remainder)', probe: 'remainder', fn: (d) => edit(d, PRES, (t) => replaceOnce(t, 'and picks the density profile [design].', 'and picks the density profile [design]. Ask it in the first turn.')) },
  { name: 'rule clauses: the review sample (English, no escapes) is passing again', run: GOLDEN, expect: 'fails on the passing sample', fn: (d) => editJson(d, FIXTURES, (o) => { const f = o.fixtures.find((x) => x.id === Q && x.expectedPass && /in English/.test(x.name)); if (!f) throw new Error('no English sample'); f.output = 'How will the board see the deck — will you present it live at the meeting, or send it to read beforehand?\nA) Live talk  B) Read without a presenter  C) Both — or tell me in your own words.'; editJson(d, SCENARIOS, (s) => { const sc = scenario(s, Q); sc.mustMatch.pop(); sc.tier.mustMatch.pop(); }); }) },
  { name: 'rule clauses: a K7 scenario drops rule_clauses', run: GOLDEN, expect: 'names the rule it checks in rule_clauses', fn: (d) => editJson(d, SCENARIOS, (o) => { delete scenario(o, S).rule_clauses; }) },
  { name: 'rule clauses: an empty witness', run: GOLDEN, expect: 'an empty witness', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, S).rule_clauses[0].clauses[0].witness = '[\\s\\S]'; }) },
  { name: 'rule clauses: a clause that is not a sentence of the paragraph', run: GOLDEN, expect: 'is not a sentence of the paragraph', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, S).rule_clauses[0].clauses.push({ text: 'Always split decks.', not_in_answer: 'K7-01: x' }); }) },
  // K7-00
  { name: 'contract: a trace row missing', tag: 'K7-00', fn: (d) => editJson(d, CONTRACT, (c) => { c.trace = c.trace.filter((t) => t.check !== 'K7-10'); }) },
  { name: 'contract: a trace row of the wrong kind', tag: 'K7-00', fn: (d) => editJson(d, CONTRACT, (c) => { c.trace.find((t) => t.check === 'K7-04').kind = 'positive'; }) },
  { name: 'contract: a pinned rubric item without owner (shared check, S4)', run: GOLDEN, expect: 'deck-large-split (tests/contract/questions.json): rubric[0] must be {', fn: (d) => editJson(d, CONTRACT, (c) => { delete c.golden.scenarios[S].rubric[0].owner; }) },
  { name: 'contract: paragraphs not an object', tag: 'K7-00', fn: (d) => editJson(d, CONTRACT, (c) => { c.questions.paragraphs = null; }) },
];

// One copy of the sample tree for every mutation, restored after each (lib/sandbox.js).
const sb = createSandbox(base, { prefix: 'k7-prove-sb-' });
function mutate(m) {
  const dir = sb.dir;
  try { m.fn(dir); } catch (e) { bad(`MUTATE [${m.tag}] ${m.name}`, `not applied: ${e.message}`); return; }
  if (m.run) {
    const r = run(dir, m.run);
    if (r.code !== 0 && r.out.includes(m.expect)) ok(`MUTATE [${path.basename(m.run)}] ${m.name}`);
    else bad(`MUTATE [${path.basename(m.run)}] ${m.name}`, r.code === 0 ? 'the test stayed green' : `failed otherwise: ${r.out.split('\n').filter((l) => /FAIL/.test(l)).slice(0, 2).join(' | ')}`);
    return;
  }
  const r = run(dir, TEST);
  const tags = tagsOf(r.out);
  if (r.code !== 0 && tags.includes(m.tag)) ok(`MUTATE [${m.tag}] ${m.name}`);
  else bad(`MUTATE [${m.tag}] ${m.name}`, r.code === 0 ? 'the test stayed green' : `failed on ${tags.join(', ')} instead`);
}
// A mutation run or a restore that throws is reported like any FAIL, so the results so far still print
// and the work directory is removed below.
try {
  for (const m of M) { mutate(m); sb.restore(); }
} catch (e) {
  bad('MUTATE loop: every mutation runs and the tree is restored after it', e.message);
} finally { sb.dispose(); }

// 4. META (shared: scripts/w1-harness/lib/remainder-meta.js, #139): every list check has a
// remainder probe; the meta check bites on a list without them.
try {
  const meta = remainderMeta(contract(base).trace, M);
  if (meta.missing.length) bad('META: every list check has a remainder probe', `no probe for ${meta.missing.map((x) => x.check).join(', ')}`);
  else ok('META: every list check has a remainder probe');
  if (!meta.bites.length) ok('META: the meta check bites on a mutation list without probes');
  else bad('META: the meta check bites on a mutation list without probes', meta.bites.join('; '));
} catch (e) {
  // The mutation counter (docs/PROCESS.md §3) throws: report it and still clean up below.
  bad('META: the mutation list is in budget and the META runs', e.message);
}

fs.rmSync(work, { recursive: true, force: true });
let failed = 0;
for (const r of results) {
  if (r.pass) console.log(`PASS ${r.name}`);
  else { failed++; console.error(`FAIL ${r.name}: ${r.why}`); }
}
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
