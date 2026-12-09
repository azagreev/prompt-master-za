#!/usr/bin/env node
'use strict';

// Proves that scripts/test-grounding.js (K9 grounding) bites. The harness copies
// the tree, builds the implementation from tests/contract/grounding.json when it
// is not there yet (the «## Data grounding» lines in place of the stub, the method
// rows and the decision rows of docs/sources.md), requires test-grounding.js,
// test-contracts.js and test-golden-regex.js green on it, then damages one
// requirement at a time (at most 3 per check, PROCESS.md 3) and requires the named
// check to fail. A mutation that cannot be applied is a FAILURE, never a skip.

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const PRES = 'plugins/prompt-master/skills/prompt-master/references/presentations.md';
const MAP = 'tests/contract/presentations-sections.json';
const SOURCES = 'docs/sources.md';
const SCENARIOS = 'tests/golden/scenarios.json';
const FIXTURES = 'tests/golden/offline-fixtures.json';
const PIECES = 'tests/contract/gate-pieces.json';
const TEMPLATE_O = 'tests/contract/template-o.json';
const RUBRIC = 'tests/skill-evals/review-rubric.json';
const LIVE_LIB = 'scripts/live/lib.js';
const LIVE_CONTRACT = 'tests/contract/live-harness.json';
const ASSERT = 'scripts/golden-assertions.js';
const CONTRACT = 'tests/contract/grounding.json';
const TEST = 'scripts/test-grounding.js';
const BASE_TESTS = [TEST, 'scripts/test-contracts.js', 'scripts/test-golden-regex.js'];
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', '.idea', '.vs']);
const SCRIPT = 'deck-attachment-script';
const CONFLICT = 'deck-attachment-conflict';
const API = 'deck-gamma-api-attachment';
const READ = 'deck-sales-report-read';
const CHECKS = ['K9-00', 'K9-01', 'K9-02', 'K9-03', 'K9-04', 'K9-05', 'K9-06', 'K9-07', 'K9-08', 'K9-09', 'K9-10', 'K9-11', 'K9-12'];

const rd = (dir, rel) => fs.readFileSync(path.join(dir, rel), 'utf8');
const wr = (dir, rel, text) => fs.writeFileSync(path.join(dir, rel), text);
const rdJson = (dir, rel) => JSON.parse(rd(dir, rel));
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
  if (JSON.stringify(JSON.parse(before)) === JSON.stringify(o)) throw new Error(`${rel}: mutation changed nothing`);
  wr(dir, rel, `${JSON.stringify(o, null, 2)}\n`);
}
function replaceOnce(text, from, to) {
  if (!text.includes(from)) throw new Error(`anchor not found: ${String(from).slice(0, 70)}`);
  return text.replace(from, to);
}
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
  const r = spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8', env: { ...process.env, NO_LIVE_MODEL_CALLS: '1' }, timeout: 300000 });
  return { code: r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
}
const tagsOf = (out) => [...new Set([...out.matchAll(/FAIL \[(K9-\d\d)\]/g)].map((m) => m[1]))].sort();
const contract = (dir) => rdJson(dir, CONTRACT);
const scenarioOf = (o, id) => { const s = o.scenarios.find((x) => x.id === id); if (!s) throw new Error(`no scenario ${id}`); return s; };

// The implementation, read from the contract (idempotent).
function implement(dir) {
  const c = contract(dir);
  const s = c.section;
  let pres = rd(dir, PRES);
  const at = pres.indexOf(`\n## ${s.heading}\n`);
  if (at < 0) throw new Error(`${PRES} has no ## ${s.heading}`);
  if (!pres.includes(s.lines[0])) {
    const start = at + `\n## ${s.heading}\n`.length;
    const end = pres.indexOf('\n## ', start);
    pres = `${pres.slice(0, start)}\n${s.lines.join('\n\n')}\n${pres.slice(end)}`;
    wr(dir, PRES, pres);
  }
  let src = rd(dir, SOURCES);
  const lines = src.split('\n');
  const addAfterTable = (header, rows) => {
    const missing = rows.filter((r) => !lines.includes(r));
    if (!missing.length) return;
    const h = lines.findIndex((l) => header.test(l));
    if (h < 0) throw new Error(`${SOURCES}: no table ${header}`);
    let end = h + 2;
    while (end < lines.length && /^\|/.test(lines[end])) end++;
    lines.splice(end, 0, ...missing);
  };
  addAfterTable(/^\|\s*Rule \(section\)\s*\|/, c.sources.methodRows);
  addAfterTable(/^\| Claim \(section\) \|/, c.sources.decisionRows);
  if (lines.join('\n') !== src) wr(dir, SOURCES, lines.join('\n'));
}
const line = (dir, i) => contract(dir).section.lines[i];
// Text and pinned copy edited together, so only the targeted check can fail.
function editLine(dir, i, from, to) {
  const old = line(dir, i);
  const next = replaceOnce(old, from, to);
  edit(dir, PRES, (t) => replaceOnce(t, old, next));
  editJson(dir, CONTRACT, (c) => { c.section.lines[i] = next; });
}
function editScenario(dir, id, fn) {
  editJson(dir, SCENARIOS, (o) => fn(scenarioOf(o, id)));
  editJson(dir, CONTRACT, (c) => fn(c.golden.scenarios.find((x) => x.id === id)));
}
function editFixture(dir, pick, fn) {
  editJson(dir, FIXTURES, (o) => { const f = o.fixtures.find(pick); if (!f) throw new Error('no fixture'); fn(f); });
  editJson(dir, CONTRACT, (c) => { const f = c.golden.fixtures.find(pick); if (!f) throw new Error('no pinned fixture'); fn(f); });
}
const goodOf = (id) => (x) => x.id === id && x.expectedPass === true && x.minimal === true;

const MUTATIONS = [
  // K9-00
  { name: 'trace: the row of K9-08 dropped', tag: 'K9-00', fn: (d) => editJson(d, CONTRACT, (c) => { c.trace = c.trace.filter((t) => t.check !== 'K9-08'); }) },
  { name: 'trace: a row of no check (remainder)', tag: 'K9-00', fn: (d) => editJson(d, CONTRACT, (c) => { c.trace.push({ check: 'K9-13', set: 'x', unrecognized: 'x' }); }) },
  { name: 'trace: a row without what it leaves unrecognised', tag: 'K9-00', fn: (d) => editJson(d, CONTRACT, (c) => { delete c.trace[3].unrecognized; }) },
  // K9-01
  { name: 'section: a line outside the pinned list (remainder)', tag: 'K9-01', fn: (d) => edit(d, PRES, (t) => replaceOnce(t, `${line(d, 13)}\n`, `${line(d, 13)}\n\nRound every number to whole millions [design].\n`)) },
  { name: 'section: the pinned line of textMode dropped', tag: 'K9-01', fn: (d) => edit(d, PRES, (t) => replaceOnce(t, `${line(d, 12)}\n\n`, '')) },
  { name: 'section: block lines 1 and 2 swapped', tag: 'K9-01', fn: (d) => edit(d, PRES, (t) => replaceOnce(t, `${line(d, 4)}\n\n${line(d, 5)}`, `${line(d, 5)}\n\n${line(d, 4)}`)) },
  // K9-02
  { name: 'AC-10: the textMode rule with two statuses (text and copy)', tag: 'K9-02', fn: (d) => editLine(d, 12, '[design].', '[heuristic] [design].') },
  { name: 'AC-10: the computed-numbers rule loses its practice status (text and copy)', tag: 'K9-02', fn: (d) => editLine(d, 5, ' [practice: company-onepage-ma data contract].', '.') },
  { name: 'AC-10: the block lead-in gets a status (text and copy)', tag: 'K9-02', fn: (d) => editLine(d, 3, 'of the prompt:', 'of the prompt [design]:') },
  // K9-03
  { name: 'anchors: the section copies a run of Grounding anchors (text and copy)', tag: 'K9-03', fn: (d) => editLine(d, 10, ' [design].', '; do not fabricate citations or statistics [design].') },
  { name: 'anchors: the reference no longer names quality-gate.md (text and copy)', tag: 'K9-03', fn: (d) => editLine(d, 0, ' in `references/quality-gate.md`', '') },
  // K9-04
  { name: 'sources: the self-check method row dropped', tag: 'K9-04', fn: (d) => edit(d, SOURCES, (t) => replaceOnce(t, `${contract(d).sources.methodRows[1]}\n`, '')) },
  { name: 'sources: an extra Data grounding method row (remainder)', tag: 'K9-04', fn: (d) => edit(d, SOURCES, (t) => replaceOnce(t, `${contract(d).sources.methodRows[2]}\n`, `${contract(d).sources.methodRows[2]}\n| Round to whole millions (Data grounding) | practice | B (B10) | blog |\n`)) },
  { name: 'sources: a [doc] claim row of Data grounding outside the contract (remainder)', tag: 'K9-04', fn: (d) => edit(d, SOURCES, (t) => replaceOnce(t, `${contract(d).sources.decisionRows[0]}\n`, `${contract(d).sources.decisionRows[0]}\n| Gamma reads xlsx attachments (Data grounding) | gamma.x, https://developers.gamma.app/x | reads files | 2026-12-09, guess |\n`)) },
  // K9-05
  { name: 'schema: checkNumbers dropped from SCENARIO_SCHEMA', tag: 'K9-05', fn: (d) => edit(d, ASSERT, (t) => t.replace(/\n\s*checkNumbers: \{ required: false,[^\n]*\n/, '\n')) },
  { name: 'schema: a third mode none', tag: 'K9-05', fn: (d) => edit(d, ASSERT, (t) => replaceOnce(t, "const CHECK_NUMBERS_MODES = ['forbid', 'allow'];", "const CHECK_NUMBERS_MODES = ['forbid', 'allow', 'none'];")) },
  { name: 'schema: validateScenarios takes any checkNumbers', tag: 'K9-05', fn: (d) => edit(d, ASSERT, (t) => replaceOnce(t, "if ('checkNumbers' in scenario && !CHECK_NUMBERS_MODES.includes(scenario.checkNumbers))", "if (false && 'checkNumbers' in scenario)")) },
  // K9-06
  { name: 'golden: the read scenario judged in allow', tag: 'K9-06', fn: (d) => editJson(d, SCENARIOS, (o) => { scenarioOf(o, READ).checkNumbers = 'allow'; }) },
  { name: 'golden: an attachment without checkNumbers (scenario and copy)', tag: 'K9-06', fn: (d) => editScenario(d, CONFLICT, (s) => { delete s.checkNumbers; }) },
  { name: 'golden: the synthetic attachment changed after pinning', tag: 'K9-06', fn: (d) => { const rel = `tests/fixtures/attachments/${scenarioOf(rdJson(d, SCENARIOS), SCRIPT).attachments[0]}`; edit(d, rel, (t) => `${t}x\n`); } },
  // K9-07
  { name: 'fixtures: the bad «numbers copied» sample passes (fixture and copy)', tag: 'K9-07', fn: (d) => { const pick = (x) => x.id === SCRIPT && !x.expectedPass && /numbers copied/.test(x.name); editFixture(d, pick, (f) => { f.output = contract(d).golden.fixtures.find(goodOf(SCRIPT)).output; }); } },
  { name: 'fixtures: an extra K9 fixture outside the copy (remainder)', tag: 'K9-07', fn: (d) => editJson(d, FIXTURES, (o) => { o.fixtures.push({ id: API, name: 'stray', source: 'synthetic', expectedPass: false, output: 'x' }); }) },
  { name: 'fixtures: A15a held by a pattern any prompt passes (scenario and copy)', tag: 'K9-07', fn: (d) => editScenario(d, SCRIPT, (s) => { s.mustMatch[1] = '```'; }) },
  // K9-08
  { name: 'A4: the passing API sample carries 1.45 in the table (fixture and copy)', tag: 'K9-08', fn: (d) => editFixture(d, goodOf(API), (f) => { f.output = replaceOnce(f.output, '| Feb | 1.4 |', '| Feb | 1.45 |'); }) },
  { name: 'A4: a pinned bad case loses a reason', tag: 'K9-08', fn: (d) => editJson(d, CONTRACT, (c) => { c.a4.cases[0].reasons.pop(); }) },
  { name: 'A4: a pinned bad case marked ok', tag: 'K9-08', fn: (d) => editJson(d, CONTRACT, (c) => { c.a4.cases[1].ok = true; }) },
  // K9-09
  { name: 'read: A15e as tier form', tag: 'K9-09', fn: (d) => editJson(d, SCENARIOS, (o) => { scenarioOf(o, READ).tier.mustMatch[contract(d).golden.read.index] = 'form'; }) },
  { name: 'read: the template-o requirement without the gate B10', tag: 'K9-09', fn: (d) => editJson(d, TEMPLATE_O, (o) => { const r = o.golden.scenarios[READ].requirements.find((x) => x.id === contract(d).golden.read.requirement); r.rubric = []; }) },
  { name: 'read: B10 owned by another piece', tag: 'K9-09', fn: (d) => editJson(d, RUBRIC, (o) => { o.rubric_items.find((x) => x.item_id === 'B10').owner = 'K5'; }) },
  // K9-10
  { name: 'live: verdictSet holds its own checkPromptNumbers', tag: 'K9-10', fn: (d) => edit(d, LIVE_LIB, (t) => replaceOnce(t, "const { checkPromptNumbers } = require('../lib/prompt-numbers');", 'function checkPromptNumbers() { return { ok: true, violations: [], unverified: [] }; }')) },
  { name: 'live: verdictSet no longer calls A4', tag: 'K9-10', fn: (d) => edit(d, LIVE_LIB, (t) => { const n = t.replace(/checkPromptNumbers\(\{/g, 'Object.assign({ ok: true, violations: [], unverified: [] }, {'); if (n === t) throw new Error('no call'); return n; }) },
  { name: 'live: the K4 contract drops scenarioFields.checkNumbers', tag: 'K9-10', fn: (d) => edit(d, LIVE_CONTRACT, (t) => { const o = JSON.parse(t); delete o.api.scenarioFields.checkNumbers; return `${JSON.stringify(o, null, 2)}\n`; }) },
  // K9-11
  { name: 'gate pieces: K9 dropped', tag: 'K9-11', fn: (d) => editJson(d, PIECES, (o) => { o.pieces = o.pieces.filter((p) => p !== 'K9'); }) },
  // K9-12
  { name: '0002: a quote not verbatim', tag: 'K9-12', fn: (d) => editJson(d, CONTRACT, (c) => { c.spec0002.quotes[1].quote = `${c.spec0002.quotes[1].quote} и только оно`; }) },
  { name: '0002: a line of the section without a quote (remainder)', tag: 'K9-12', fn: (d) => editJson(d, CONTRACT, (c) => { c.spec0002.quotes.shift(); }) },
  { name: '0002: a pinned line without a 0002 statement (#119)', tag: 'K9-12', fn: (d) => editJson(d, CONTRACT, (c) => { c.spec0002.quotes.filter((q) => q.where === 'line:12').forEach((q) => { q.where = 'test:K9-06'; }); }) },
];

let failed = 0;
const ok = (m) => console.log(`PASS ${m}`);
const bad = (m) => { failed++; console.log(`FAIL ${m}`); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'k9-prove-'));
function fresh() {
  const d = path.join(tmp, `t${crypto.randomBytes(4).toString('hex')}`);
  copyTree(ROOT, d);
  implement(d);
  return d;
}
try {
  const base = fresh();
  for (const t of BASE_TESTS) {
    const r = run(base, t);
    if (r.code === 0) ok(`BASE: ${t} green on the implementation`);
    else bad(`BASE: ${t} red on the implementation:\n${r.out.split('\n').filter((l) => /FAIL/.test(l)).slice(0, 8).join('\n') || r.out.slice(-800)}`);
  }
  for (const m of MUTATIONS) {
    const d = fresh();
    try { m.fn(d); } catch (e) { bad(`MUTATE [${m.tag}] ${m.name}: not applied: ${e.message}`); fs.rmSync(d, { recursive: true, force: true }); continue; }
    const r = run(d, TEST);
    const tags = tagsOf(r.out);
    if (r.code !== 0 && tags.includes(m.tag)) ok(`MUTATE [${m.tag}] ${m.name}`);
    else bad(`MUTATE [${m.tag}] ${m.name}: ${r.code === 0 ? 'stayed green' : `failed otherwise: ${tags.join(', ')}`}`);
    fs.rmSync(d, { recursive: true, force: true });
  }
  const count = {};
  for (const m of MUTATIONS) count[m.tag] = (count[m.tag] || 0) + 1;
  for (const tag of CHECKS) {
    if (!count[tag]) bad(`META: ${tag} has no mutation`);
    else if (count[tag] > 3) bad(`META: ${tag} has ${count[tag]} mutations, at most 3 (PROCESS.md 3)`);
    else ok(`META: ${tag} has ${count[tag]} mutation(s)`);
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`\n${BASE_TESTS.length + MUTATIONS.length + CHECKS.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
