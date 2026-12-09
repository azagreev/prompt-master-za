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
//   4. META    — every check the contract's trace marks as list has a remainder probe here.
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
function editJson(dir, rel, fn) { const o = rdJson(dir, rel); fn(o); wrJson(dir, rel, o); }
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
// #137: cut the n-th (0-based) negative lookahead «(?![\s\S]*(?:…))» out of the AC-5-split detect
// (0 — the own-plan exception, 1 — the status-update exception), by its balanced parentheses.
function dropLookahead(detect, nth) {
  const open = '(?![\\s\\S]*(?:';
  let at = -1;
  for (let i = 0; i <= nth; i++) { at = detect.indexOf(open, at + 1); if (at < 0) throw new Error(`no lookahead #${nth} in the detect`); }
  let depth = 0;
  for (let i = at; i < detect.length; i++) {
    if (detect[i] === '\\') { i++; continue; }
    if (detect[i] === '[') { while (detect[i] !== ']') { if (detect[i] === '\\') i++; i++; } continue; }
    if (detect[i] === '(') depth++;
    else if (detect[i] === ')' && --depth === 0) return detect.slice(0, at) + detect.slice(i + 1);
  }
  throw new Error('unbalanced lookahead');
}
const splitCond = (o) => o.clauses['AC-5-split'].conditions.large_or_decision_deck;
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
  { name: 'AC-5-split detect takes 12 slides', tag: 'K7-06', fn: (d) => editJson(d, AC, (o) => { const c = o.clauses['AC-5-split'].conditions.large_or_decision_deck; c.detect = c.detect.replace(/1\[3-9\]/g, '1[2-9]'); }) },
  { name: 'AC-5-split detect misses 20 slides', tag: 'K7-06', fn: (d) => editJson(d, AC, (o) => { const c = o.clauses['AC-5-split'].conditions.large_or_decision_deck; c.detect = c.detect.replace(/\[2-9\]\\d/g, '[3-9]\\d'); }) },
  { name: 'two-step paragraph with another threshold (text and copy)', tag: 'K7-06', fn: (d) => editParagraph(d, 'twoStep', 'about 12 slides', 'about 20 slides') },
  { name: 'two-step paragraph without Prompt 1 (text and copy)', tag: 'K7-06', fn: (d) => editParagraph(d, 'twoStep', 'Prompt 1 drafts', 'The first prompt drafts') },
  { name: 'SKILL.md loses `Prompt 1` of the split mode', tag: 'K7-06', fn: (d) => edit(d, SKILL_MD, (t) => replaceAll(t, '`Prompt 1`', '`First prompt`')) },
  { name: 'AC-5-split detect takes the bare word «решение» again (a slide title)', tag: 'K7-06', fn: (d) => editJson(d, AC, (o) => { const c = o.clauses['AC-5-split'].conditions.large_or_decision_deck; c.detect = `решени|${c.detect}`; }) },
  { name: 'AC-5-split detect misses the board of directors', tag: 'K7-06', fn: (d) => editJson(d, AC, (o) => { const c = o.clauses['AC-5-split'].conditions.large_or_decision_deck; c.detect = replaceOnce(replaceOnce(c.detect, 'совет[а-яё]*\\s+директоров|', ''), '\\bboard\\b|', ''); }) },
  { name: 'contract: the not-decision list emptied below 3', tag: 'K7-00', fn: (d) => editJson(d, CONTRACT, (c) => { c.questions.twoStep.notDecisionRequests = []; }) },
  // #137 (owner decision 2026-12-09 «Сузить детектор и правило»)
  { name: '#137 detect: the status-update exception removed (a decision item of a weekly status counts again)', tag: 'K7-06', fn: (d) => editJson(d, AC, (o) => { const c = splitCond(o); c.detect = dropLookahead(c.detect, 1); }) },
  { name: '#137 detect: the bare «согласовать» counts again (a side part of the request)', tag: 'K7-06', fn: (d) => editJson(d, AC, (o) => { const c = splitCond(o); c.detect = replaceOnce(c.detect, 'рекоменду(?:ю|ем)', 'согласова(?:ть|ния|ние)(?![а-яё])|рекоменду(?:ю|ем)'); }) },
  { name: '#137 detect: the own-plan exception removed', tag: 'K7-06', fn: (d) => editJson(d, AC, (o) => { const c = splitCond(o); c.detect = dropLookahead(c.detect, 0); }) },
  { name: '#137 detect: the form «слайдов N» lost (the owner request, 20 slides)', tag: 'K7-06', fn: (d) => editJson(d, AC, (o) => { const c = splitCond(o); c.detect = replaceOnce(c.detect, '|(?:слайдов|карточек)\\s+', '|(?:слайдов|карточек)\\s+ZZ'); }) },
  { name: '#137 contract: an own-plan form the detect does not know', tag: 'K7-06', probe: 'remainder', fn: (d) => editJson(d, CONTRACT, (c) => { c.questions.twoStep.ownPlanRequests.push({ request: 'deck for the board, here is the outline I wrote, follow it', ownPlan: 'here is the outline I wrote, follow it' }); }) },
  { name: '#137 contract: a side decision item the detect takes', tag: 'K7-06', probe: 'remainder', fn: (d) => editJson(d, CONTRACT, (c) => { c.questions.twoStep.notDecisionRequests.push('онбординг для новичков, в конце пункт: нужно решение по бюджету на обучение'); }) },
  { name: '#137 two-step paragraph loses the own-plan exception (text and copy)', tag: 'K7-06', fn: (d) => editParagraph(d, 'twoStep', ' When the user gave their own slide plan or text (keep my wording, their own sections), the plan step is done: do not offer the line.', '') },
  { name: '#137 two-step paragraph loses the decision-deck definition (text and copy)', tag: 'K7-06', fn: (d) => editParagraph(d, 'twoStep', 'a deck whose whole purpose is a decision of the audience', 'a deck that mentions a decision') },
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
  // K7-12
  { name: 'rubric: an item not in the pinned copy', tag: 'K7-12', probe: 'remainder', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, S).rubric.push({ id: 'S4', text: 'Колода красивая.', data: false, owner: 'K7' }); }) },
  { name: 'rubric: an item owned by another piece', tag: 'K7-12', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, N).rubric[2].owner = 'K6'; }) },
  { name: 'rubric: an item reworded', tag: 'K7-12', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, Q).rubric[0].text += ' И ещё о картинках.'; }) },
  { name: 'rubric: a passing sample the items were not read against', tag: 'K7-12', probe: 'remainder', fn: (d) => editJson(d, FIXTURES, (o) => { const f = o.fixtures.find((x) => x.id === Q && x.minimal); o.fixtures.push({ id: Q, name: 'K7 extra good sample', expectedPass: true, source: 'synthetic', output: `${f.output}\n` }); }) },
  { name: 'rubric: a requirement gate that is not an item', tag: 'K7-12', fn: (d) => editJson(d, CONTRACT, (c) => { c.golden.scenarios[S].requirements[0].rubric = ['S9']; }) },
  // Round 4, minor 4: which item answers «no» without the two-step line (absentNo).
  { name: 'absentNo: large-split two-step-fork drops it (S1 and S2 both gate)', tag: 'K7-12', fn: (d) => editJson(d, CONTRACT, (c) => { const r = c.golden.scenarios[S].requirements.find((x) => x.id === 'two-step-fork'); if (!r.absentNo) throw new Error('no absentNo'); delete r.absentNo; }) },
  { name: 'absentNo: names an item outside the gates of the requirement (S3)', tag: 'K7-12', fn: (d) => editJson(d, CONTRACT, (c) => { c.golden.scenarios[S].requirements.find((x) => x.id === 'two-step-fork').absentNo = 'S3'; }) },
  { name: 'absentNo: several with one item and no why', tag: 'K7-12', fn: (d) => editJson(d, CONTRACT, (c) => { c.golden.scenarios[S].requirements.find((x) => x.id === 'two-step-fork').absentNo = { several: ['S1'] }; }) },
  { name: 'absentNo: delivery-from-request gains a second scenario gate without absentNo', tag: 'K7-12', probe: 'remainder', fn: (d) => editJson(d, CONTRACT, (c) => { const r = c.golden.scenarios[S].requirements.find((x) => x.id === 'delivery-from-request'); r.rubric = ['S3', 'S1', 'B5']; }) },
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
  // Class C guard (#121) and class B guard (#120): scripts/test-golden-regex.js, by its message.
  { name: 'AC coverage: read loses AC-5-split (owner decision 2026-12-09)', run: GOLDEN, expect: 'FAIL deck AC coverage: deck-sales-report-read: AC-5-split/large_or_decision_deck holds', probe: 'remainder', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, 'deck-sales-report-read').ac = ['AC-5']; }) },
  { name: 'AC coverage: the AC-5-split detect takes «решение» in a slide title again', run: GOLDEN, expect: 'FAIL deck AC coverage: deck-gamma-api-pitch-target: AC-5-split/large_or_decision_deck holds', fn: (d) => editJson(d, AC, (o) => { const c = o.clauses['AC-5-split'].conditions.large_or_decision_deck; c.detect = `решени|${c.detect}`; }) },
  // Round 4 (orchestrator decision 2026-12-09): AC-5 holds on every deck, the K1 exceptions are gone.
  { name: 'AC coverage: a K1 deck (pitch-soft) loses AC-5', run: GOLDEN, expect: 'FAIL deck AC coverage: deck-gamma-api-pitch-soft: AC-5/decision_or_large_deck holds', probe: 'remainder', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, 'deck-gamma-api-pitch-soft').ac = ['AC-6']; }) },
  { name: 'AC coverage: the K1 exception of AC-5 comes back next to AC-5 in ac (redundant)', run: GOLDEN, expect: 'the exception for deck-gamma-classic-breaks is redundant', fn: (d) => editJson(d, AC, (o) => { const c = o.clauses['AC-5'].conditions.decision_or_large_deck; (c.exceptions = c.exceptions || []).push({ scenario: 'deck-gamma-classic-breaks', reason: 'r', decided_by: 'o' }); }) },
  { name: 'AC-5 on K1: the minimal pitch-target sample loses the What you\'ll get line', run: GOLDEN, expect: 'deck-gamma-api-pitch-target', fn: (d) => editJson(d, FIXTURES, (o) => { const f = o.fixtures.find((x) => x.id === 'deck-gamma-api-pitch-target' && x.minimal === true && /nothing else/.test(x.name)); if (!f) throw new Error('no minimal pitch-target sample'); const before = f.output; f.output = f.output.replace(/^What you'll get:[^\n]*\n/m, ''); if (f.output === before) throw new Error('no line'); }) },
  { name: 'AC coverage: a stale exception (the detect does not hold)', run: GOLDEN, expect: 'the exception for deck-sales-report-no-data is stale', fn: (d) => editJson(d, AC, (o) => { const c = o.clauses['AC-5'].conditions.decision_or_large_deck; (c.exceptions = c.exceptions || []).push({ scenario: 'deck-sales-report-no-data', reason: 'r', decided_by: 'o' }); }) },
  { name: '#137 AC coverage: the status-update exception removed — copilot is a decision deck again', run: GOLDEN, expect: 'FAIL deck AC coverage: deck-copilot-powerpoint: AC-5-split/large_or_decision_deck holds', fn: (d) => editJson(d, AC, (o) => { const c = splitCond(o); c.detect = dropLookahead(c.detect, 1); }) },
  { name: '#137 AC coverage: the own-plan exception removed — keep-wording needs the two-step line again', run: GOLDEN, expect: 'FAIL deck AC coverage: deck-gamma-keep-wording: AC-5-split/large_or_decision_deck holds', fn: (d) => editJson(d, AC, (o) => { const c = splitCond(o); c.detect = dropLookahead(c.detect, 0); }) },
  { name: '#137 keep-wording: the two-step line in a passing sample (own plan)', run: GOLDEN, expect: 'deck-gamma-keep-wording', fn: (d) => editJson(d, FIXTURES, (o) => { const f = o.fixtures.find((x) => x.id === 'deck-gamma-keep-wording' && x.minimal === true); if (!f) throw new Error('no minimal keep-wording sample'); f.output += '\n- Two-step mode, if you want it: first agree the plan, then build the deck from it.'; }) },
  { name: 'AC coverage: board-no-questions loses AC-5', run: GOLDEN, expect: 'FAIL deck AC coverage: deck-gamma-board-no-questions: AC-5/decision_or_large_deck holds', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, N).ac = ['AC-2', 'AC-4', 'AC-5-split']; }) },
  { name: 'rule clauses: the delivery paragraph gains a sentence (remainder)', run: GOLDEN, expect: 'has no clause (remainder)', probe: 'remainder', fn: (d) => edit(d, PRES, (t) => replaceOnce(t, 'and picks the density profile [design].', 'and picks the density profile [design]. Ask it in the first turn.')) },
  { name: 'rule clauses: the review sample (English, no escapes) is passing again', run: GOLDEN, expect: 'fails on the passing sample', fn: (d) => editJson(d, FIXTURES, (o) => { const f = o.fixtures.find((x) => x.id === Q && x.expectedPass && /in English/.test(x.name)); if (!f) throw new Error('no English sample'); f.output = 'How will the board see the deck — will you present it live at the meeting, or send it to read beforehand?\nA) Live talk  B) Read without a presenter  C) Both — or tell me in your own words.'; editJson(d, SCENARIOS, (s) => { const sc = scenario(s, Q); sc.mustMatch.pop(); sc.tier.mustMatch.pop(); }); }) },
  { name: 'rule clauses: a K7 scenario drops rule_clauses', run: GOLDEN, expect: 'names the rule it checks in rule_clauses', fn: (d) => editJson(d, SCENARIOS, (o) => { delete scenario(o, S).rule_clauses; }) },
  { name: 'rule clauses: an empty witness', run: GOLDEN, expect: 'an empty witness', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, S).rule_clauses[0].clauses[0].witness = '[\\s\\S]'; }) },
  { name: 'rule clauses: a clause that is not a sentence of the paragraph', run: GOLDEN, expect: 'is not a sentence of the paragraph', fn: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, S).rule_clauses[0].clauses.push({ text: 'Always split decks.', not_in_answer: 'K7-01' }); }) },
  // K7-00
  { name: 'contract: a trace row missing', tag: 'K7-00', fn: (d) => editJson(d, CONTRACT, (c) => { c.trace = c.trace.filter((t) => t.check !== 'K7-10'); }) },
  { name: 'contract: a trace row of the wrong kind', tag: 'K7-00', fn: (d) => editJson(d, CONTRACT, (c) => { c.trace.find((t) => t.check === 'K7-04').kind = 'positive'; }) },
  { name: 'contract: a pinned rubric item without owner', tag: 'K7-00', fn: (d) => editJson(d, CONTRACT, (c) => { delete c.golden.scenarios[S].rubric[0].owner; }) },
  { name: 'contract: paragraphs not an object', tag: 'K7-00', fn: (d) => editJson(d, CONTRACT, (c) => { c.questions.paragraphs = null; }) },
];

for (const m of M) {
  const dir = path.join(work, `m${results.length}`);
  copyTree(base, dir);
  try { m.fn(dir); } catch (e) { bad(`MUTATE [${m.tag}] ${m.name}`, `not applied: ${e.message}`); continue; }
  if (m.run) {
    const r = run(dir, m.run);
    if (r.code !== 0 && r.out.includes(m.expect)) ok(`MUTATE [${path.basename(m.run)}] ${m.name}`);
    else bad(`MUTATE [${path.basename(m.run)}] ${m.name}`, r.code === 0 ? 'the test stayed green' : `failed otherwise: ${r.out.split('\n').filter((l) => /FAIL/.test(l)).slice(0, 2).join(' | ')}`);
    continue;
  }
  const r = run(dir, TEST);
  const tags = tagsOf(r.out);
  if (r.code !== 0 && tags.includes(m.tag)) ok(`MUTATE [${m.tag}] ${m.name}`);
  else bad(`MUTATE [${m.tag}] ${m.name}`, r.code === 0 ? 'the test stayed green' : `failed on ${tags.join(', ')} instead`);
}

// 4. META: every list check has a remainder probe; the meta check bites on a list without them.
function meta(list) {
  const trace = contract(base).trace;
  return trace.filter((t) => t.kind === 'list' && !list.some((m) => m.tag === t.check && m.probe === 'remainder')).map((t) => t.check);
}
{
  const missing = meta(M);
  if (missing.length) bad('META: every list check has a remainder probe', `no probe for ${missing.join(', ')}`);
  else ok('META: every list check has a remainder probe');
  if (meta(M.filter((m) => m.probe !== 'remainder')).length) ok('META: the meta check bites on a mutation list without probes');
  else bad('META: the meta check bites on a mutation list without probes', 'it stayed green');
}

fs.rmSync(work, { recursive: true, force: true });
let failed = 0;
for (const r of results) {
  if (r.pass) console.log(`PASS ${r.name}`);
  else { failed++; console.error(`FAIL ${r.name}: ${r.why}`); }
}
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
