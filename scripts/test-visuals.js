#!/usr/bin/env node
'use strict';

// K11 visuals (spec 0003, row K11 — the Visuals slice, owner decision 2026-12-09;
// brief research/nano-banana-parallax/proposals-brief-v3.md, option B).
// Reads tests/contract/visuals.json; bites: scripts/w1-harness/k11-prove-visuals-bites.js.
//   [K11-00] the trace rows = the checks of this test, each with set and unrecognized; the
//            kind of each row is the kind of the check in this code (KINDS), so the trace
//            cannot turn a list check into another kind and off the remainder META (#139)
//   [K11-01] «## Visuals» of presentations.md = the pinned lines, in order, nothing else;
//            the section stands right before «## Adapters»; the map row is K11, filled
//   [K11-02] AC-10: each line carries exactly one status, the pinned one
//   [K11-03] the Visuals method rows of docs/sources.md = the pinned rows; the layer
//            S (<scenario>:<item>) of each names a K11 rubric item read from scenarios.json
//   [K11-04] the K11 scenarios = pinned copies (without rubric and rule_clauses), tiers
//            meaning; fixtures = pinned copies; every good sample passes, every bad one
//            fails, each scenario has a minimal one
//   [K11-05] tests/contract/gate-pieces.json names K11
// Every rubric item owned by K11 must belong to a pinned scenario (remainder of K11-04):
// of this contract or of tests/contract/adapters-b.json (K11 adapters-b, same piece).
//
// The scenario rubric items are checked for every piece by scripts/test-golden-regex.js
// (S4, docs/PROCESS.md раздел 8): the pinned copy with checked_on (0003 п.11) and badSamples
// (#108) under golden.scenarios.<id> of this contract, rule_clauses (0003 п.12, #120) of the
// scenario in tests/golden/scenarios.json over the paragraphs of «## Visuals» and «## Adapters».
// deck-deepseek-chat keeps its items in tests/contract/adapters-b.json (rubric_in here).

const fs = require('fs');
const path = require('path');
const { evaluateScenario } = require('./golden-assertions');
const { statusTags, methodRuleRows } = require('./lib/rule-status');

const ROOT = path.resolve(__dirname, '..');
const CONTRACT = 'tests/contract/visuals.json';
const MAP = 'tests/contract/presentations-sections.json';
const SOURCES = 'docs/sources.md';
const SCENARIOS = 'tests/golden/scenarios.json';
const FIXTURES = 'tests/golden/offline-fixtures.json';
const PIECES = 'tests/contract/gate-pieces.json';
const ADAPTERS_B = 'tests/contract/adapters-b.json';

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n?/g, '\n');
const readJson = (rel) => JSON.parse(read(rel));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const problems = [];
// The kind of each check, in the code (as in test-template-o.js, test-questions.js, test-charts.js,
// test-adapters-a.js, test-adapters-b.js): the trace says it again and must agree.
const KINDS = { 'K11-00': 'meta', 'K11-01': 'list', 'K11-02': 'list', 'K11-03': 'list', 'K11-04': 'list', 'K11-05': 'positive' };
const TAGS = Object.keys(KINDS);
const fail = (tag, msg) => problems.push(`[${tag}] ${msg}`);

function section(text, heading) {
  const lines = text.split('\n');
  const at = lines.findIndex((l) => l.trim() === `## ${heading}`);
  if (at < 0) return null;
  const end = lines.findIndex((l, i) => i > at && /^## /.test(l));
  return lines.slice(at + 1, end < 0 ? lines.length : end).map((l) => l.trim()).filter(Boolean);
}

const c = readJson(CONTRACT);
const s = c.section;
const map = readJson(MAP);
const pres = read(s.reference);

// [K11-00]
if (!Array.isArray(c.trace)) fail('K11-00', 'trace must be an array');
else {
  const rows = new Map();
  for (const t of c.trace) {
    if (!t || typeof t !== 'object' || typeof t.check !== 'string' || !t.set || !t.unrecognized) { fail('K11-00', `trace row ${JSON.stringify(t).slice(0, 60)} needs check, kind, set and unrecognized (0003 п.1)`); continue; }
    if (rows.has(t.check)) fail('K11-00', `trace names ${t.check} twice`);
    rows.set(t.check, t);
  }
  for (const tag of TAGS) {
    if (!rows.has(tag)) fail('K11-00', `trace has no row for ${tag}`);
    else if (rows.get(tag).kind !== KINDS[tag]) fail('K11-00', `trace row ${tag} says kind ${JSON.stringify(rows.get(tag).kind)}, the check in the code is ${KINDS[tag]} (KINDS)`);
  }
  for (const k of rows.keys()) if (!TAGS.includes(k)) fail('K11-00', `trace row ${k} is not a check of this test (remainder)`);
}

// [K11-01]
const body = section(pres, s.heading);
if (!body) fail('K11-01', `${s.reference} has no «## ${s.heading}»`);
else {
  for (const line of body) if (!s.lines.includes(line)) fail('K11-01', `a line outside the pinned list (remainder): ${line}`);
  for (const line of s.lines) if (!body.includes(line)) fail('K11-01', `the pinned line is missing: ${line}`);
  if (same([...body].sort(), [...s.lines].sort()) && !same(body, s.lines)) fail('K11-01', 'the pinned lines are out of order');
  if (body.length !== new Set(body).size) fail('K11-01', 'a line is repeated');
}
const headings = pres.split('\n').filter((l) => /^## /.test(l)).map((l) => l.slice(3).trim());
const at = headings.indexOf(s.heading);
if (at < 0 || headings[at + 1] !== s.before) fail('K11-01', `«## ${s.heading}» must stand right before «## ${s.before}»: ${headings.join(', ')}`);
const row = (map.sections || []).find((r) => r.heading === s.heading);
if (!row || row.owner !== s.mapRow.owner || row.status !== s.mapRow.status) fail('K11-01', `${MAP} must have { heading: ${s.heading}, owner: ${s.mapRow.owner}, status: ${s.mapRow.status} }`);

// [K11-02]
s.lines.forEach((line, i) => {
  const tags = statusTags(line, map.statuses);
  if (tags.length !== 1) fail('K11-02', `line ${i + 1} carries ${tags.length} status tags, exactly one is required (AC-10)`);
  else if (!new RegExp(`^\\[${s.statuses[i]}\\b`).test(tags[0])) fail('K11-02', `line ${i + 1} carries ${tags[0]}, the contract pins [${s.statuses[i]}]`);
});
if (body) for (const line of body) if (statusTags(line, map.statuses).length !== 1) fail('K11-02', `a line of the section without exactly one status: ${line}`);

// [K11-03]
const scenarios = readJson(SCENARIOS).scenarios;
const byId = new Map(scenarios.map((x) => [x.id, x]));
const rows = (methodRuleRows(read(SOURCES)) || []).filter((r) => r.section === s.heading);
for (const r of rows) if (!c.methodRows.includes(r.line)) fail('K11-03', `a ${s.heading} method row outside the pinned list (remainder): ${r.line}`);
for (const want of c.methodRows) {
  if (!rows.some((r) => r.line === want)) fail('K11-03', `${SOURCES} lacks the method row: ${want}`);
  const m = want.match(/\|\s*S \(([^:()]+):(S\d+)\)\s*\|/);
  if (!m) { fail('K11-03', `the pinned row has no S (<scenario>:<item>) layer: ${want}`); continue; }
  const item = ((byId.get(m[1]) || {}).rubric || []).find((x) => x.id === m[2]);
  if (!item || item.owner !== c.piece) fail('K11-03', `layer S (${m[1]}:${m[2]}) names no ${c.piece} rubric item in ${SCENARIOS}`);
}

// [K11-04]
// golden.scenarios.<id>: the copy of the scenario; its rubric, badSamples and rule_units are the
// data of the shared check (test-golden-regex.js), rule_clauses live in the scenario only. A
// scenario shared with adapters-b (deck-deepseek-chat) has its items at home there: here the copy
// carries rubric_in, which the shared check reads.
const SHARED = ['rubric', 'badSamples', 'rule_clauses', 'rule_units', 'rubric_in'];
const strip = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => !SHARED.includes(k)));
const pinned = Object.entries(c.golden.scenarios).map(([id, p]) => ({ id, ...p }));
for (const p of pinned) {
  const got = byId.get(p.id);
  if (!got) { fail('K11-04', `${SCENARIOS} lacks ${p.id}`); continue; }
  if (!same(strip(got), strip(p))) fail('K11-04', `${p.id} differs from the pinned copy in ${CONTRACT}`);
  for (const f of ['mustMatch', 'mustNotMatch']) if ((p.tier[f] || []).some((t) => t !== 'meaning')) fail('K11-04', `${p.id}: no live base, every ${f} assertion is tier meaning`);
}
// The K11 adapters-b slice pins its own scenarios in tests/contract/adapters-b.json
// (owner K11 as well, gate piece K11): a K11 item belongs to one of the two contracts.
const adaptersB = readJson(ADAPTERS_B).golden.scenarios;
for (const x of scenarios) {
  if ((x.rubric || []).some((r) => r.owner === c.piece) && !pinned.some((p) => p.id === x.id) && !Object.prototype.hasOwnProperty.call(adaptersB, x.id)) fail('K11-04', `${x.id} has a ${c.piece} rubric item but is not a pinned K11 scenario of ${CONTRACT} or ${ADAPTERS_B} (remainder)`);
}
const fixtures = readJson(FIXTURES).fixtures;
const ids = new Set(pinned.map((p) => p.id));
const mine = fixtures.filter((f) => ids.has(f.id));
for (const f of mine) if (!c.golden.fixtures.some((g) => same(g, f))) fail('K11-04', `fixture outside the pinned copy (remainder): ${f.id} / ${f.name}`);
for (const g of c.golden.fixtures) {
  if (!mine.some((f) => same(f, g))) fail('K11-04', `${FIXTURES} lacks the pinned fixture ${g.id} / ${g.name}`);
  const sc = byId.get(g.id);
  if (!sc) continue;
  const errs = evaluateScenario(sc, g.output);
  if (g.expectedPass && errs.length) fail('K11-04', `good sample fails: ${g.id} / ${g.name}: ${errs[0]}`);
  if (!g.expectedPass && !errs.length) fail('K11-04', `bad sample passes: ${g.id} / ${g.name}`);
}
for (const p of pinned) if (!c.golden.fixtures.some((g) => g.id === p.id && g.minimal && g.expectedPass)) fail('K11-04', `${p.id} has no minimal passing sample`);

// [K11-05]
if (!(readJson(PIECES).pieces || []).includes(c.piece)) fail('K11-05', `${PIECES} must name ${c.piece}`);

if (problems.length) { for (const p of problems) console.log(`FAIL ${p}`); console.log(`\n${problems.length} K11 visuals problem(s)`); process.exit(1); }
console.log('OK: K11 visuals contracts hold (Visuals section, statuses, method rows with S layers, K11 golden, gate piece)');
