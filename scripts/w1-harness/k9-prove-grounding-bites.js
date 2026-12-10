#!/usr/bin/env node
'use strict';

// Proves that scripts/test-grounding.js (K9 grounding) bites. The harness copies
// the tree, builds the implementation from tests/contract/grounding.json when it
// is not there yet (the «## Data grounding» lines in place of the stub, the method
// rows and the decision rows of docs/sources.md), requires test-grounding.js,
// test-contracts.js and test-golden-regex.js green on it, then damages one
// requirement at a time (at most 3 per check, PROCESS.md 3) and requires the named
// check to fail. A mutation that cannot be applied is a FAILURE, never a skip.
// Every check of kind «list» (trace of the contract) has a remainder probe: a
// mutation marked probe: 'remainder' that adds an element outside the pinned
// set (0003 п.2); the shared META (scripts/w1-harness/lib/remainder-meta.js) requires
// it and is itself proven on the list without probes.

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const { remainderMeta } = require('./lib/remainder-meta');
const { createSandbox } = require('./lib/sandbox');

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
const CHECKS = ['K9-00', 'K9-01', 'K9-02', 'K9-03', 'K9-04', 'K9-05', 'K9-06', 'K9-07', 'K9-08', 'K9-09', 'K9-10', 'K9-11', 'K9-12', 'K9-13', 'K9-14', 'K9-15', 'K9-16', 'K9-17'];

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
  // The section body is rebuilt from the contract whenever it differs (the stub, or an
  // earlier text of the executor while the contract has moved on).
  const start = at + `\n## ${s.heading}\n`.length;
  const end = pres.indexOf('\n## ', start);
  const next = `${pres.slice(0, start)}\n${s.lines.join('\n\n')}\n${pres.slice(end < 0 ? pres.length : end)}`;
  if (next !== pres) wr(dir, PRES, next);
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
  addAfterTable(/^\| Claim \(section\) \|/, [...c.sources.decisionRows, ...c.sources.claimRows]);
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
  editJson(dir, CONTRACT, (c) => fn(c.golden.scenarios[id]));
}
function editFixture(dir, pick, fn) {
  editJson(dir, FIXTURES, (o) => { const f = o.fixtures.find(pick); if (!f) throw new Error('no fixture'); fn(f); });
  editJson(dir, CONTRACT, (c) => { const f = c.golden.fixtures.find(pick); if (!f) throw new Error('no pinned fixture'); fn(f); });
}
const goodOf = (id) => (x) => x.id === id && x.expectedPass === true && x.minimal === true;

const MUTATIONS = [
  // K9-00
  { name: 'trace: the row of K9-08 dropped', tag: 'K9-00', fn: (d) => editJson(d, CONTRACT, (c) => { c.trace = c.trace.filter((t) => t.check !== 'K9-08'); }) },
  { name: 'trace: a row of no check (remainder)', tag: 'K9-00', fn: (d) => editJson(d, CONTRACT, (c) => { c.trace.push({ check: 'K9-99', set: 'x', unrecognized: 'x' }); }) },
  { name: 'trace: a row without what it leaves unrecognised', tag: 'K9-00', fn: (d) => editJson(d, CONTRACT, (c) => { delete c.trace[3].unrecognized; }) },
  // K9-17
  { name: 'trace calls the list check K9-06 positive (META would stop asking for probes)', tag: 'K9-17', fn: (d) => editJson(d, CONTRACT, (c) => { c.trace.find((t) => t.check === 'K9-06').kind = 'positive'; }) },
  { name: 'trace: the row of K9-12 loses its kind', tag: 'K9-17', fn: (d) => editJson(d, CONTRACT, (c) => { delete c.trace.find((t) => t.check === 'K9-12').kind; }) },
  // K9-01
  { name: 'section: a line outside the pinned list (remainder)', tag: 'K9-01', probe: 'remainder', fn: (d) => edit(d, PRES, (t) => replaceOnce(t, `${line(d, 14)}\n`, `${line(d, 14)}\n\nRound every number to whole millions [design].\n`)) },
  { name: 'section: the pinned line on gaps in the data dropped (#148)', tag: 'K9-01', fn: (d) => edit(d, PRES, (t) => replaceOnce(t, `\n\n${line(d, 15)}\n`, '\n')) },
  { name: 'section: block lines 1 and 2 swapped', tag: 'K9-01', fn: (d) => edit(d, PRES, (t) => replaceOnce(t, `${line(d, 5)}\n\n${line(d, 6)}`, `${line(d, 6)}\n\n${line(d, 5)}`)) },
  // K9-02
  { name: 'AC-10: the textMode rule with two statuses (text and copy)', tag: 'K9-02', fn: (d) => editLine(d, 13, '[design].', '[heuristic] [design].') },
  { name: 'AC-10: a section line outside the pinned list without a status (remainder)', tag: 'K9-02', probe: 'remainder', fn: (d) => edit(d, PRES, (t) => replaceOnce(t, `${line(d, 14)}\n`, `${line(d, 14)}\n\nRound every number to whole millions.\n`)) },
  { name: 'AC-10: the block lead-in gets a status (text and copy)', tag: 'K9-02', fn: (d) => editLine(d, 4, 'of the prompt:', 'of the prompt [design]:') },
  // K9-03
  { name: 'anchors: the section copies a run of Grounding anchors (text and copy)', tag: 'K9-03', fn: (d) => editLine(d, 11, ' [design].', '; do not fabricate citations or statistics [design].') },
  { name: 'anchors: the reference no longer names quality-gate.md (text and copy)', tag: 'K9-03', fn: (d) => editLine(d, 0, ' in `references/quality-gate.md`', '') },
  // K9-04
  { name: 'sources: the self-check method row dropped', tag: 'K9-04', fn: (d) => edit(d, SOURCES, (t) => replaceOnce(t, `${contract(d).sources.methodRows[0]}\n`, '')) },
  { name: 'sources: an extra Data grounding method row (remainder)', tag: 'K9-04', probe: 'remainder', fn: (d) => edit(d, SOURCES, (t) => replaceOnce(t, `${contract(d).sources.methodRows[1]}\n`, `${contract(d).sources.methodRows[1]}\n| Round to whole millions (Data grounding) | practice | B (B10) | blog |\n`)) },
  { name: 'sources: a [doc] claim row of Data grounding outside the contract (remainder)', tag: 'K9-04', probe: 'remainder', fn: (d) => edit(d, SOURCES, (t) => replaceOnce(t, `${contract(d).sources.decisionRows[0]}\n`, `${contract(d).sources.decisionRows[0]}\n| Gamma reads xlsx attachments (Data grounding) | gamma.x, https://developers.gamma.app/x | reads files | 2026-12-09, guess |\n`)) },
  // K9-05
  { name: 'schema: checkNumbers dropped from SCENARIO_SCHEMA', tag: 'K9-05', fn: (d) => edit(d, ASSERT, (t) => t.replace(/\n\s*checkNumbers: \{ required: false,[^\n]*\n/, '\n')) },
  { name: 'schema: a third mode none (remainder)', tag: 'K9-05', probe: 'remainder', fn: (d) => edit(d, ASSERT, (t) => replaceOnce(t, "const CHECK_NUMBERS_MODES = ['forbid', 'allow'];", "const CHECK_NUMBERS_MODES = ['forbid', 'allow', 'none'];")) },
  { name: 'schema: validateScenarios takes any checkNumbers', tag: 'K9-05', fn: (d) => edit(d, ASSERT, (t) => replaceOnce(t, "if ('checkNumbers' in scenario && !CHECK_NUMBERS_MODES.includes(scenario.checkNumbers))", "if (false && 'checkNumbers' in scenario)")) },
  // K9-06
  { name: 'golden: the read scenario (no attachment) gains checkNumbers forbid (remainder)', tag: 'K9-06', probe: 'remainder', fn: (d) => editJson(d, SCENARIOS, (o) => { scenarioOf(o, READ).checkNumbers = 'forbid'; }) },
  { name: 'golden: an attachment without checkNumbers and without an exemption', tag: 'K9-06', fn: (d) => editJson(d, CONTRACT, (c) => { delete c.golden.pairs.checkNumbers.exempt[CONFLICT]; }) },
  { name: 'golden: the allow scenario judged in forbid (scenario and copy)', tag: 'K9-06', fn: (d) => editScenario(d, API, (s) => { s.checkNumbers = 'forbid'; }) },
  // K9-07
  { name: 'fixtures: the bad «numbers copied» sample passes (fixture and copy)', tag: 'K9-07', fn: (d) => { const pick = (x) => x.id === SCRIPT && !x.expectedPass && /numbers copied/.test(x.name); editFixture(d, pick, (f) => { f.output = contract(d).golden.fixtures.find(goodOf(SCRIPT)).output; }); } },
  { name: 'fixtures: an extra K9 fixture outside the copy (remainder)', tag: 'K9-07', probe: 'remainder', fn: (d) => editJson(d, FIXTURES, (o) => { o.fixtures.push({ id: API, name: 'stray', source: 'synthetic', expectedPass: false, output: 'x' }); }) },
  { name: 'fixtures: A15a held by a pattern any prompt passes (scenario and copy)', tag: 'K9-07', fn: (d) => editScenario(d, SCRIPT, (s) => { s.mustMatch[1] = '```'; }) },
  // K9-08
  { name: 'A4: a new passing API sample with a March row of no source (fixture and copy, remainder)', tag: 'K9-08', probe: 'remainder', fn: (d) => { const good = contract(d).golden.fixtures.find(goodOf(API)); const extra = { id: API, name: 'K9 good (probe): a March row', source: 'synthetic', expectedPass: true, output: replaceOnce(good.output, '| Feb | 1.4 | 121 | 15 |', '| Feb | 1.4 | 121 | 15 |\\n| Mar | 1.6 | 125 | 17 |') }; editJson(d, FIXTURES, (o) => { o.fixtures.push(extra); }); editJson(d, CONTRACT, (c) => { c.golden.fixtures.push(extra); }); } },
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
  { name: '0002: a new line in the 0002 section, no quote (remainder)', tag: 'K9-12', probe: 'remainder', fn: (d) => { const sp = contract(d).spec0002; edit(d, sp.file, (t) => replaceOnce(t, sp.from, `${sp.from}\n\nКаждое число колоды округляется до целых миллионов.\n`)); } },
  { name: '0002: a pinned line without a 0002 statement (#119)', tag: 'K9-12', fn: (d) => editJson(d, CONTRACT, (c) => { c.spec0002.quotes.filter((q) => q.where === 'line:13').forEach((q) => { q.where = 'test:K9-06'; }); }) },
  // K9-13
  { name: 'copies: a K9 rubric item in a foreign scenario (remainder)', tag: 'K9-13', probe: 'remainder', fn: (d) => editJson(d, SCENARIOS, (o) => { const s = scenarioOf(o, READ); s.rubric = [...(s.rubric || []), { id: 'S9', text: 'Бриф называет файл источником.', data: true, owner: 'K9' }]; }) },
  { name: 'copies: the script scenario edited without its pinned copy', tag: 'K9-13', fn: (d) => editJson(d, SCENARIOS, (o) => { scenarioOf(o, SCRIPT).why += ' x'; }) },
  { name: 'copies: an assertion of form without evidence (scenario and copy)', tag: 'K9-13', fn: (d) => editScenario(d, SCRIPT, (s) => { s.tier.mustMatch[1] = 'form'; }) },
  // K9-14
  { name: 'pairs: the attached side attaches nothing (scenario and copy)', tag: 'K9-14', fn: (d) => editScenario(d, CONFLICT, (s) => { delete s.attachments; }) },
  { name: 'pairs: the textMode present side no longer requires textMode (scenario and copy)', tag: 'K9-14', fn: (d) => editScenario(d, API, (s) => { const i = s.mustMatch.findIndex((p) => /textMode/.test(p)); if (i < 0) throw new Error('no textMode assertion'); s.mustMatch[i] = s.mustMatch[i].replace(/textMode/g, 'text_mode'); }) },
  { name: 'pairs: the textMode absent side no longer bans it (scenario and copy)', tag: 'K9-14', fn: (d) => editScenario(d, SCRIPT, (s) => { s.mustNotMatch = ['\\bnumCards\\b']; }) },
  // K9-15
  { name: 'attachments: the synthetic attachment changed after pinning', tag: 'K9-15', fn: (d) => { const rel = `tests/fixtures/attachments/${scenarioOf(rdJson(d, SCENARIOS), SCRIPT).attachments[0]}`; edit(d, rel, (t) => `${t}x\n`); } },
  { name: 'attachments: the map pins a file no K9 scenario attaches (remainder)', tag: 'K9-15', probe: 'remainder', fn: (d) => { const rel = 'tests/fixtures/attachments/sales-ru.csv'; const sha = crypto.createHash('sha256').update(fs.readFileSync(path.join(d, rel))).digest('hex'); editJson(d, CONTRACT, (c) => { c.golden.attachments['sales-ru.csv'] = sha; }); } },
  { name: 'attachments: a K9 scenario attaches a file outside the map (scenario and copy)', tag: 'K9-15', fn: (d) => editScenario(d, API, (s) => { s.attachments.push('empty.csv'); }) },
  // K9-16
  { name: '[doc]: the Gamma app rule dropped from the section', tag: 'K9-16', fn: (d) => edit(d, PRES, (t) => replaceOnce(t, `${line(d, contract(d).sources.doc[0].line)}\n\n`, '')) },
  { name: '[doc]: the Gamma app rule carries [design] instead of [doc] (text and copy)', tag: 'K9-16', fn: (d) => { const old = line(d, contract(d).sources.doc[0].line); const m = old.match(/ \[doc: [^\]]+\]/); if (!m) throw new Error('no [doc] tag'); editLine(d, contract(d).sources.doc[0].line, m[0], ' [design]'); } },
  { name: '[doc]: a quote of the claim rows not stored in docs/registry-evidence', tag: 'K9-16', fn: (d) => { const x = contract(d).sources.doc[0]; editJson(d, x.evidence, (o) => { const list = o.records[x.record][x.url]; const q = list.findIndex((s) => /\.xlsx/.test(s)); if (q < 0) throw new Error('no xlsx quote'); list.splice(q, 1); }); } },
];

// META: at most 3 mutations per check, at least one. The remainder probe of every
// check of kind list is the shared META (scripts/w1-harness/lib/remainder-meta.js, #139).
function countProblems(mutations) {
  const out = [];
  const count = {};
  for (const m of mutations) count[m.tag] = (count[m.tag] || 0) + 1;
  for (const tag of CHECKS) {
    if (!count[tag]) out.push(`${tag} has no mutation`);
    else if (count[tag] > 3) out.push(`${tag} has ${count[tag]} mutations, at most 3 (PROCESS.md 3)`);
  }
  return out;
}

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
  // One copy of the implemented tree for every mutation, restored after each
  // (lib/sandbox.js) instead of a fresh copy per mutation.
  const sb = createSandbox(base, { prefix: 'k9-prove-sb-' });
  try {
    for (const m of MUTATIONS) {
      const d = sb.dir;
      let applied = true;
      try { m.fn(d); } catch (e) { bad(`MUTATE [${m.tag}] ${m.name}: not applied: ${e.message}`); applied = false; }
      if (applied) {
        const r = run(d, TEST);
        const tags = tagsOf(r.out);
        if (r.code !== 0 && tags.includes(m.tag)) ok(`MUTATE [${m.tag}] ${m.name}`);
        else bad(`MUTATE [${m.tag}] ${m.name}: ${r.code === 0 ? 'stayed green' : `failed otherwise: ${tags.join(', ')}`}`);
      }
      sb.restore();
    }
  } finally { sb.dispose(); }
  const trace = rdJson(ROOT, CONTRACT).trace;
  const counts = countProblems(MUTATIONS);
  for (const p of counts) bad(`META: ${p}`);
  if (!counts.length) ok(`META: ${CHECKS.length} checks with 1–3 mutations each`);
  const meta = remainderMeta(trace, MUTATIONS);
  for (const p of meta.missing) bad(`META: ${p.check} is kind list but has no remainder probe (a mutation that adds an element outside the set)`);
  if (!meta.missing.length) ok(`META: every list check has a remainder probe (${meta.lists.join(', ')})`);
  for (const p of meta.bites) bad(`META self-check: ${p}`);
  if (!meta.bites.length) ok(`META self-check: the remainder META bites (a list row without a probe and the ${meta.lists.length} list checks without probes are reported)`);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`\n${failed ? `${failed} failed` : 'all passed'} (${BASE_TESTS.length} base, ${MUTATIONS.length} mutations, meta)`);
process.exit(failed ? 1 : 0);
