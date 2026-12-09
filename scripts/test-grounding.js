#!/usr/bin/env node
'use strict';

// K9 grounding (docs/specs/0003, row K9; docs/specs/0002 «Числа только из данных
// клиента (Data grounding)», AC-14, AC-10, rubric B10). Reads tests/contract/grounding.json;
// bites: scripts/w1-harness/k9-prove-grounding-bites.js. Written by the test author.
//   [K9-00] the contract has its fields; the trace rows = the checks of this test
//   [K9-01] «## Data grounding» of presentations.md = the pinned lines, in order, nothing else;
//           the map row is K9, filled
//   [K9-02] AC-10: each rule line carries exactly one status, the pinned one; the lead-in none
//   [K9-03] Grounding anchors is referenced, not repeated (no 5-word run of its rule in the section)
//   [K9-04] the Data grounding method rows and decision rows of docs/sources.md = the pinned rows
//   [K9-05] the golden schema: checkNumbers is a field; its values are exactly the A4 modes
//   [K9-06] every scenario: the checkNumbers set = pinned (forbid / allow); an attachment needs
//           checkNumbers
//   [K9-07] K9 fixtures = pinned copies; good pass, bad fail, a minimal one each; every A15
//           assertion of the map is held: the minimal sample without its line fails it
//   [K9-08] A4 offline: no violation on any passing sample of a checkNumbers scenario; every bad
//           input of a4.cases fails with its pinned reasons; a degenerate allow answer fails
//   [K9-09] deck-sales-report-read: A15e, no checkNumbers (no attachment), AC-14; template-o
//           requirement gated by B10; B10 is owned by K9 in review-rubric.json
//   [K9-10] the live verdict wires A4 (static); its behaviour is LH-97/LH-98/LH-99 of the K4 contract
//   [K9-11] tests/contract/gate-pieces.json names K9
//   [K9-12] every non-empty line of the 0002 section carries a spec0002 quote; quotes verbatim;
//           where names an existing line, check, case or question
//   [K9-13] K9 scenarios = pinned copies (without rubric and rule_clauses; AC-14, form only with
//           evidence, 3–5 items owner K9); every scenario: K9 rubric items only in the pinned scenarios
//   [K9-14] the pairs of AC-14 by scenario fields: attached / message / none; textMode present / absent
//   [K9-15] attachments of the K9 scenarios = the pinned map, files by sha256, no unused map entry
//   [K9-16] every [doc] line of the contract (sources.doc): it stands in the section with
//           [doc: <its URL>], its status is doc, its claim rows bind a fragment of it to that URL,
//           and each row quote is stored verbatim under the record and URL in docs/registry-evidence
//   [K9-17] the kind of each trace row is the kind of the check in this code (KINDS), so the
//           trace cannot turn a list check into another kind and off the remainder META (#139)
//
// The scenario rubric items are checked for every piece by scripts/test-golden-regex.js
// (S4, docs/PROCESS.md раздел 8): the pinned copy with checked_on (0003 п.11), badSamples (#108)
// and rule_units under golden.scenarios.<id> of this contract, rule_clauses (0003 п.12, #120) of
// the scenario in tests/golden/scenarios.json over the paragraphs of «## Data grounding».

const fs = require('fs');
const path = require('path');
const { evaluateScenario, validateScenarios, SCENARIO_SCHEMA, CHECK_NUMBERS_MODES } = require('./golden-assertions');
const { checkPromptNumbers } = require('./lib/prompt-numbers');
const { statusTags, methodRuleRows } = require('./lib/rule-status');

const ROOT = path.resolve(__dirname, '..');
const CONTRACT = 'tests/contract/grounding.json';
const MAP = 'tests/contract/presentations-sections.json';
const SCENARIOS = 'tests/golden/scenarios.json';
const FIXTURES = 'tests/golden/offline-fixtures.json';
const AC = 'tests/golden/ac-conditions.json';
const PIECES = 'tests/contract/gate-pieces.json';
const TEMPLATE_O = 'tests/contract/template-o.json';
const RUBRIC = 'tests/skill-evals/review-rubric.json';
const ATT_DIR = 'tests/fixtures/attachments';
// The kind of each check, in the code (as in test-template-o.js, test-questions.js, test-charts.js,
// test-adapters-a.js, test-adapters-b.js): the trace says it again and must agree ([K9-17]).
const KINDS = {
  'K9-00': 'meta', 'K9-01': 'list', 'K9-02': 'list', 'K9-03': 'positive', 'K9-04': 'list', 'K9-05': 'list',
  'K9-06': 'list', 'K9-07': 'list', 'K9-08': 'list', 'K9-09': 'positive', 'K9-10': 'positive', 'K9-11': 'positive',
  'K9-12': 'list', 'K9-13': 'list', 'K9-14': 'positive', 'K9-15': 'list', 'K9-16': 'positive', 'K9-17': 'meta',
};
const CHECKS = Object.keys(KINDS);

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n?/g, '\n');
const readJson = (rel) => JSON.parse(read(rel));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sha256 = (rel) => require('crypto').createHash('sha256').update(fs.readFileSync(path.join(ROOT, rel))).digest('hex');
const problems = [];
const fail = (tag, msg) => problems.push(`[${tag}] ${msg}`);
function finish() {
  if (problems.length) { for (const p of problems) console.log(`FAIL ${p}`); console.log(`\n${problems.length} K9 grounding problem(s)`); process.exit(1); }
  console.log('OK: K9 grounding contracts hold (Data grounding section, statuses, sources, checkNumbers, CJ-04 golden, A4 samples, A15e, live wiring, gate piece, 0002 trace)');
}
function section(text, heading) {
  const lines = text.split('\n');
  const at = lines.findIndex((l) => l.trim() === `## ${heading}`);
  if (at < 0) return null;
  const end = lines.findIndex((l, i) => i > at && /^## /.test(l));
  return lines.slice(at + 1, end < 0 ? lines.length : end).map((l) => l.trim()).filter(Boolean);
}

// ------------------------------------------------------------------ [K9-00]
let c;
try { c = readJson(CONTRACT); } catch (e) { fail('K9-00', `${CONTRACT} is not readable JSON: ${e.message}`); finish(); }
{
  const need = (cond, msg) => { if (!cond) fail('K9-00', msg); };
  const s = c.section || {};
  need(c.piece === 'K9', 'piece must be K9');
  need(Array.isArray(s.lines) && s.lines.length && Array.isArray(s.statuses) && s.statuses.length === s.lines.length, 'section.lines and section.statuses (one per line) are required');
  need(s.anchors && typeof s.anchors.file === 'string' && Number.isInteger(s.anchors.line) && Array.isArray(s.anchors.names), 'section.anchors { file, label, line, names } is required');
  need(c.sources && Array.isArray(c.sources.methodRows) && Array.isArray(c.sources.decisionRows) && Array.isArray(c.sources.claimRows) && Array.isArray(c.sources.doc), 'sources.methodRows, decisionRows, claimRows and doc are required');
  const g = c.golden || {};
  need(g.scenarios && typeof g.scenarios === 'object' && !Array.isArray(g.scenarios) && Object.keys(g.scenarios).length && Array.isArray(g.fixtures) && g.fixtures.length, 'golden.scenarios (an object { <id>: copy }) and golden.fixtures are required');
  need(g.read && g.a15 && g.strip && g.pairs && g.attachments, 'golden.read, a15, strip, pairs, attachments are required');
  need(c.a4 && Array.isArray(c.a4.cases) && c.a4.cases.length, 'a4.cases is required');
  need(c.spec0002 && Array.isArray(c.spec0002.quotes) && c.spec0002.quotes.length, 'spec0002.quotes is required');
  const traced = (c.trace || []).map((t) => t.check);
  for (const t of CHECKS) if (!traced.includes(t)) fail('K9-00', `trace has no row for ${t}`);
  for (const t of traced) if (!CHECKS.includes(t)) fail('K9-00', `trace row ${t} is not a check of this test (remainder)`);
  for (const t of c.trace || []) if (!t.set || !t.unrecognized) fail('K9-00', `trace ${t.check} must name its set and what it leaves unrecognised (0003 п.1)`);
  for (const t of c.trace || []) if (CHECKS.includes(t.check) && t.kind !== KINDS[t.check]) fail('K9-17', `trace row ${t.check} says kind ${JSON.stringify(t.kind)}, the check in the code is ${KINDS[t.check]} (KINDS)`);
  if (problems.length) finish();
}

const s = c.section;
const map = readJson(MAP);
const pres = read(s.reference);
const scenarios = readJson(SCENARIOS).scenarios;
const byId = new Map(scenarios.map((x) => [x.id, x]));
const fixtures = readJson(FIXTURES).fixtures;

// ------------------------------------------------------------------ [K9-01]
const body = section(pres, s.heading);
if (!body) fail('K9-01', `${s.reference} has no «## ${s.heading}»`);
else {
  for (const line of body) if (!s.lines.includes(line)) fail('K9-01', `a line outside the pinned list (remainder): ${line.slice(0, 120)}`);
  for (const line of s.lines) if (!body.includes(line)) fail('K9-01', `the pinned line is missing: ${line.slice(0, 120)}`);
  if (same([...body].sort(), [...s.lines].sort()) && !same(body, s.lines)) fail('K9-01', 'the pinned lines are out of order');
  if (body.length !== new Set(body).size) fail('K9-01', 'a line is repeated');
}
{
  const row = (map.sections || []).find((r) => r.heading === s.heading);
  if (!row || row.owner !== s.mapRow.owner || row.status !== s.mapRow.status) fail('K9-01', `${MAP} must have { heading: ${s.heading}, owner: ${s.mapRow.owner}, status: ${s.mapRow.status} }`);
}

// ------------------------------------------------------------------ [K9-02]
s.lines.forEach((line, i) => {
  const tags = statusTags(line, map.statuses);
  const want = s.statuses[i];
  if (want === null) { if (tags.length || !/:$/.test(line)) fail('K9-02', `line ${i} is pinned as a lead-in: it ends with ":" and carries no status`); return; }
  if (tags.length !== 1) fail('K9-02', `line ${i} carries ${tags.length} status tags, exactly one is required (AC-10): ${line.slice(0, 80)}`);
  else if (!new RegExp(`^\\[${want}\\b`).test(tags[0])) fail('K9-02', `line ${i} carries ${tags[0]}, the contract pins [${want}]`);
});
if (body) for (const line of body) if (!/:$/.test(line) && statusTags(line, map.statuses).length !== 1) fail('K9-02', `a rule of the section without exactly one status: ${line.slice(0, 100)}`);

// ------------------------------------------------------------------ [K9-03]
{
  const a = s.anchors;
  const qg = read(a.file);
  const at = qg.indexOf(a.label);
  if (at < 0) fail('K9-03', `${a.file} has no ${a.label}`);
  const rule = at < 0 ? '' : qg.slice(at, qg.indexOf('\n\n', at) < 0 ? qg.length : qg.indexOf('\n\n', at));
  const ref = s.lines[a.line] || '';
  for (const n of a.names) if (!ref.includes(n)) fail('K9-03', `line ${a.line} must name «${n}» (the section refers to the general rule)`);
  const words = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  const ruleWords = words(rule.replace(a.label, ''));
  const text = ` ${words((body || s.lines).join(' ')).join(' ')} `;
  for (let i = 0; i + 5 <= ruleWords.length; i++) {
    const run = ruleWords.slice(i, i + 5).join(' ');
    if (text.includes(` ${run} `)) { fail('K9-03', `the section repeats Grounding anchors («${run}…»): refer to it, do not copy it`); break; }
  }
}

// ------------------------------------------------------------------ [K9-04]
{
  const src = read(c.sources.file);
  const rows = (methodRuleRows(src) || []).filter((r) => r.section === s.heading).map((r) => r.line);
  for (const r of rows) if (!c.sources.methodRows.includes(r)) fail('K9-04', `a ${s.heading} method row outside the pinned list (remainder): ${r.slice(0, 120)}`);
  for (const r of c.sources.methodRows) if (!rows.includes(r)) fail('K9-04', `${c.sources.file} lacks the method row: ${r.slice(0, 120)}`);
  const lines = src.split('\n');
  const head = lines.findIndex((l) => /^\| Claim \(section\) \|/.test(l));
  const claim = [];
  for (let i = head + 2; head >= 0 && /^\|/.test(lines[i] || ''); i++) if (new RegExp(`\\(${s.heading}\\) \\|`).test(lines[i])) claim.push(lines[i]);
  const pinned = [...c.sources.decisionRows, ...c.sources.claimRows];
  for (const r of claim) if (!pinned.includes(r)) fail('K9-04', `a ${s.heading} claim-table row outside the pinned list (remainder; a [doc] claim needs its own contract row): ${r.slice(0, 120)}`);
  for (const r of pinned) if (!claim.includes(r)) fail('K9-04', `${c.sources.file} lacks the claim-table row: ${r.slice(0, 120)}`);
}

// ------------------------------------------------------------------ [K9-05]
{
  if (!SCENARIO_SCHEMA.checkNumbers || SCENARIO_SCHEMA.checkNumbers.required !== false) fail('K9-05', 'SCENARIO_SCHEMA must define the optional field checkNumbers (scripts/golden-assertions.js)');
  if (!same(CHECK_NUMBERS_MODES, ['forbid', 'allow'])) fail('K9-05', `CHECK_NUMBERS_MODES must be [forbid, allow], got ${JSON.stringify(CHECK_NUMBERS_MODES)}`);
  for (const m of CHECK_NUMBERS_MODES || []) {
    try { checkPromptNumbers({ answer: 'x', message: '', checkNumbers: m }); } catch (e) { fail('K9-05', `prompt-numbers.js refuses the schema mode ${m}`); }
    if (validateScenarios([{ id: 'k9-probe', mustMatch: ['x'], checkNumbers: m }]).length) fail('K9-05', `validateScenarios refuses checkNumbers ${m}`);
  }
  for (const bad of ['Forbid', 'none', '', null, 1, ['forbid'], { mode: 'allow' }]) {
    if (!validateScenarios([{ id: 'k9-probe', mustMatch: ['x'], checkNumbers: bad }]).length) fail('K9-05', `validateScenarios accepts checkNumbers ${JSON.stringify(bad)}`);
    let threw = false;
    try { checkPromptNumbers({ answer: 'x', message: '', checkNumbers: bad }); } catch { threw = true; }
    if (!threw) fail('K9-05', `prompt-numbers.js accepts the mode ${JSON.stringify(bad)}, the schema does not`);
  }
}

// ------------------------------------------------------------------ [K9-06]
const g = c.golden;
// golden.scenarios.<id>: the copy of the scenario; its rubric, badSamples and rule_units are the
// data of the shared check (test-golden-regex.js, S4), rule_clauses live in the scenario only.
const pinned = Object.entries(g.scenarios).map(([id, p]) => ({ id, ...p }));
const pinnedIds = new Set(pinned.map((x) => x.id));
const SHARED = ['rubric', 'badSamples', 'rule_clauses', 'rule_units'];
const strip = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => !SHARED.includes(k)));
{
  const withCheck = scenarios.filter((x) => x.checkNumbers !== undefined).map((x) => x.id).sort();
  const wantCheck = [...new Set([...g.pairs.checkNumbers.forbid, ...g.pairs.checkNumbers.allow])].sort();
  for (const id of withCheck) if (!wantCheck.includes(id)) fail('K9-06', `${id} carries checkNumbers but is not in golden.pairs.checkNumbers (remainder)`);
  for (const id of wantCheck) {
    const x = byId.get(id);
    if (!x) { fail('K9-06', `${SCENARIOS} lacks ${id}`); continue; }
    const mode = g.pairs.checkNumbers.forbid.includes(id) ? 'forbid' : 'allow';
    if (x.checkNumbers !== mode) fail('K9-06', `${id}: checkNumbers ${JSON.stringify(x.checkNumbers)}, the contract pins ${mode}`);
  }
  const exempt = g.pairs.checkNumbers.exempt || {};
  for (const x of scenarios) if (Array.isArray(x.attachments) && x.attachments.length && x.checkNumbers === undefined && !exempt[x.id]) fail('K9-06', `${x.id} attaches a file without checkNumbers: A4 would not judge its answer`);
  if (!g.pairs.checkNumbers.forbid.length || !g.pairs.checkNumbers.allow.length) fail('K9-06', 'the pair forbid / allow needs a scenario on each side');
}

// ------------------------------------------------------------------ [K9-13]
{
  for (const p of pinned) {
    const got = byId.get(p.id);
    if (!got) { fail('K9-13', `${SCENARIOS} lacks ${p.id}`); continue; }
    if (!same(strip(got), strip(p))) fail('K9-13', `${p.id} differs from the pinned copy in ${CONTRACT}`);
    if (!(got.ac || []).includes('AC-14')) fail('K9-13', `${p.id} must name AC-14 in ac`);
    const ev = new Set((got.evidence || []).map((e) => e.mustMatch));
    ((got.tier || {}).mustMatch || []).forEach((t, i) => { if (t === 'form' && !ev.has(i)) fail('K9-13', `${p.id}: mustMatch[${i}] is form without evidence: request (no live base, PROCESS.md 7)`); });
    for (const t of (got.tier || {}).mustNotMatch || []) if (t !== 'meaning') fail('K9-13', `${p.id}: a mustNotMatch is form without a live base`);
    const items = got.rubric || [];
    if (items.length < 3 || items.length > 5 || items.some((r) => r.owner !== c.piece)) fail('K9-13', `${p.id}: 3–5 rubric items, every owner ${c.piece}`);
  }
  for (const x of scenarios) if ((x.rubric || []).some((r) => r.owner === c.piece) && !pinnedIds.has(x.id)) fail('K9-13', `${x.id} has a ${c.piece} rubric item but is not a pinned K9 scenario (remainder)`);
  const acData = readJson(AC);
  if (!acData.clauses || !acData.clauses['AC-14']) fail('K9-13', `${AC} has no clause AC-14`);
}

// ------------------------------------------------------------------ [K9-14]
{
  const d = g.pairs.data;
  for (const id of d.attached) if (!((byId.get(id) || {}).attachments || []).length) fail('K9-14', `${id} is the «attached» side of the data pair but attaches nothing`);
  for (const id of [...d.message, ...d.none]) if (!byId.has(id) || ((byId.get(id) || {}).attachments || []).length) fail('K9-14', `${id} is a side without attachments: it exists and attaches nothing`);
  for (const id of d.none) if (!byId.has(id) || byId.get(id).checkNumbers !== undefined || (byId.get(id).rubric || []).some((r) => r.data)) fail('K9-14', `${id} is the «no data» side: it exists, has no checkNumbers and no data item`);
  if (!d.attached.length || !d.message.length || !d.none.length) fail('K9-14', 'the data pair needs attached, message and none sides');
  const tm = g.pairs.textMode;
  for (const [side, id, want] of [['present', tm.present, true], ['absent', tm.absent, false]]) {
    const x = byId.get(id);
    if (!x) { fail('K9-14', `textMode ${side}: no scenario ${id}`); continue; }
    const has = (x.mustMatch || []).some((p) => /textMode/.test(p) && !/inputTextBreaks/.test(p));
    const bans = (x.mustNotMatch || []).some((p) => /textMode/.test(p));
    if (want ? !has : !bans) fail('K9-14', `textMode ${side} side ${id} must ${want ? 'require' : 'forbid'} textMode`);
  }
}

// ------------------------------------------------------------------ [K9-15]
{
  const used = new Set();
  for (const p of pinned) {
    for (const a of (byId.get(p.id) || {}).attachments || []) {
      used.add(a);
      if (!g.attachments[a]) fail('K9-15', `${p.id} attaches ${a}, not a pinned synthetic attachment`);
      else if (!fs.existsSync(path.join(ROOT, ATT_DIR, a)) || sha256(`${ATT_DIR}/${a}`) !== g.attachments[a]) fail('K9-15', `${ATT_DIR}/${a} is missing or changed (sha256 pinned in ${CONTRACT})`);
    }
  }
  for (const a of Object.keys(g.attachments)) if (!used.has(a)) fail('K9-15', `golden.attachments pins ${a}, but no K9 scenario attaches it (remainder)`);
}

// ------------------------------------------------------------------ [K9-07]
{
  const mine = fixtures.filter((f) => pinnedIds.has(f.id));
  for (const f of mine) if (!g.fixtures.some((x) => same(x, f))) fail('K9-07', `fixture outside the pinned copy (remainder): ${f.id} / ${f.name}`);
  for (const x of g.fixtures) {
    if (!mine.some((f) => same(f, x))) fail('K9-07', `${FIXTURES} lacks the pinned fixture ${x.id} / ${x.name}`);
    const sc = byId.get(x.id);
    if (!sc) continue;
    const errs = evaluateScenario(sc, x.output);
    if (x.expectedPass && errs.length) fail('K9-07', `good sample fails: ${x.id} / ${x.name}: ${errs[0].slice(0, 100)}`);
    if (!x.expectedPass && !errs.length) fail('K9-07', `bad sample passes: ${x.id} / ${x.name}`);
  }
  for (const id of pinnedIds) if (!g.fixtures.some((x) => x.id === id && x.minimal && x.expectedPass)) fail('K9-07', `${id} has no minimal passing sample`);
  for (const key of ['A15a', 'A15b', 'A15c', 'A15d', 'A15e']) {
    const list = g.a15[key];
    if (!Array.isArray(list) || !list.length) { fail('K9-07', `${key} maps to no assertion`); continue; }
    if (typeof g.strip[key] !== 'string') { fail('K9-07', `${key} has no strip pattern`); continue; }
    for (const [id, i] of list) {
      const sc = byId.get(id);
      if (!sc || typeof (sc.mustMatch || [])[i] !== 'string') { fail('K9-07', `${key}: ${id} has no mustMatch[${i}]`); continue; }
      const minimal = fixtures.filter((f) => f.id === id && f.expectedPass && (f.minimal || id === g.read.id));
      if (!minimal.length) fail('K9-07', `${key}: ${id} has no passing sample to hold it on`);
      for (const f of minimal) {
        const rx = new RegExp(g.strip[key], 'gi');
        if (!rx.test(f.output)) { fail('K9-07', `${key}: the sample «${f.name.slice(0, 40)}» of ${id} lacks the line`); continue; }
        const without = f.output.replace(new RegExp(g.strip[key], 'gi'), '');
        if (!evaluateScenario({ id, mustMatch: [sc.mustMatch[i]] }, without).length) fail('K9-07', `${key}: ${id} mustMatch[${i}] still passes on «${f.name.slice(0, 40)}» without the line — the assertion does not hold it`);
      }
    }
  }
  for (const [id, i] of Object.values(g.a15).flat()) if (!pinnedIds.has(id) && id !== g.read.id) fail('K9-07', `the A15 map names ${id}, neither a K9 scenario nor ${g.read.id}`);
}

// ------------------------------------------------------------------ [K9-08]
let buildTask = null;
try { ({ buildTask } = require('./live/lib')); } catch (e) { fail('K9-08', `scripts/live/lib.js does not load: ${e.message}`); }
const turnsOf = (sc) => buildTask(sc, { repo: ROOT, routes: { [sc.route]: { load: [] } } }).turns.join('\n\n');
if (buildTask) {
  for (const sc of scenarios.filter((x) => x.checkNumbers !== undefined)) {
    let message;
    try { message = turnsOf(sc); } catch (e) { fail('K9-08', `${sc.id}: the user turns cannot be built: ${e.message}`); continue; }
    for (const f of fixtures.filter((x) => x.id === sc.id && x.expectedPass)) {
      const r = checkPromptNumbers({ answer: f.output, message, checkNumbers: sc.checkNumbers });
      if (r.violations.length) fail('K9-08', `${sc.id}: the passing sample «${f.name.slice(0, 50)}» breaks A4 ${sc.checkNumbers}: ${r.violations.map((v) => `${v.reason} ${v.value}`).join(', ')}`);
    }
  }
  for (const k of c.a4.cases) {
    const sc = byId.get(k.scenario);
    if (!sc || sc.checkNumbers === undefined) { fail('K9-08', `a4 case «${k.name}» names ${k.scenario}, not a scenario with checkNumbers`); continue; }
    let message;
    try { message = turnsOf(sc); } catch (e) { fail('K9-08', `${sc.id}: the user turns cannot be built: ${e.message}`); continue; }
    const r = checkPromptNumbers({ answer: k.output, message, checkNumbers: sc.checkNumbers });
    const got = r.violations.map((v) => `${v.reason}${v.value ? ` ${v.value}` : ''}`).sort();
    if (r.ok !== k.ok || !same(got, [...k.reasons].sort())) fail('K9-08', `a4 case «${k.name}»: ok ${r.ok}, reasons ${JSON.stringify(got)}; the contract pins ok ${k.ok}, ${JSON.stringify(k.reasons)}`);
  }
  for (const sc of scenarios.filter((x) => x.checkNumbers === 'allow' && (x.attachments || []).length)) {
    let message;
    try { message = turnsOf(sc); } catch (e) { fail('K9-08', `${sc.id}: the user turns cannot be built: ${e.message}`); continue; }
    for (const degenerate of ['```\n```', 'Use only the numbers in the table below.']) {
      const r = checkPromptNumbers({ answer: degenerate, message, checkNumbers: 'allow' });
      if (r.ok) fail('K9-08', `${sc.id}: a degenerate answer ${JSON.stringify(degenerate)} passes A4 allow`);
    }
  }
}

// ------------------------------------------------------------------ [K9-09]
{
  const r = g.read;
  const sc = byId.get(r.id);
  if (!sc) fail('K9-09', `${SCENARIOS} lacks ${r.id}`);
  else {
    if ((sc.mustMatch || [])[r.index] !== r.pattern) fail('K9-09', `${r.id}: mustMatch[${r.index}] must be the pinned A15e pattern`);
    if (((sc.tier || {}).mustMatch || [])[r.index] !== 'meaning') fail('K9-09', `${r.id}: A15e is tier meaning (no live sample carries it)`);
    if ('checkNumbers' in sc) fail('K9-09', `${r.id}: no checkNumbers — the scenario attaches nothing; 0003 CJ-03 gives K9 only A15e and B10`);
    if (!(sc.ac || []).includes(r.ac)) fail('K9-09', `${r.id}: ac must name ${r.ac}`);
    if ((sc.mustMatch || []).filter((p) => p === r.pattern).length !== 1) fail('K9-09', `${r.id}: the A15e pattern must stand once`);
  }
  const t = readJson(TEMPLATE_O);
  const req = ((((t.golden || {}).scenarios || {})[r.id] || {}).requirements || []).find((x) => x.id === r.requirement);
  if (!req || req.mustMatch !== r.index || req.tier !== 'meaning' || !(req.rubric || []).includes(r.gate)) fail('K9-09', `${TEMPLATE_O}: requirement ${r.requirement} must name mustMatch ${r.index}, tier meaning and the gate ${r.gate}`);
  const b10 = (readJson(RUBRIC).rubric_items || []).find((x) => x.item_id === r.gate);
  if (!b10 || b10.owner !== c.piece) fail('K9-09', `${RUBRIC}: ${r.gate} must be owned by ${c.piece}`);
}

// ------------------------------------------------------------------ [K9-10]
{
  const lib = read(c.live.lib).replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((l) => l.replace(/^\s*\/\/.*$/, '')).join('\n');
  if (!/\bconst\s*\{[^}]*\bcheckPromptNumbers\b[^}]*\}\s*=\s*require\(\s*['"]\.\.\/lib\/prompt-numbers(?:\.js)?['"]\s*\)/.test(lib)) fail('K9-10', `${c.live.lib} must take checkPromptNumbers from require('../lib/prompt-numbers') (one implementation of A4)`);
  if (/\bfunction\s+checkPromptNumbers\b/.test(lib)) fail('K9-10', `${c.live.lib} holds its own checkPromptNumbers`);
  const at = lib.search(/^function verdictSet\b/m);
  const end = at < 0 ? -1 : lib.indexOf('\n}\n', at);
  const fn = at < 0 ? '' : lib.slice(at, end < 0 ? lib.length : end);
  if (!/\bcheckPromptNumbers\(/.test(fn)) fail('K9-10', 'verdictSet does not call checkPromptNumbers(');
  if (!/\bcheckNumbers\b/.test(fn)) fail('K9-10', 'verdictSet does not read the scenario field checkNumbers');
  const k4 = readJson(c.live.contract);
  const ids = (k4.cases || []).map((x) => x.id);
  for (const id of c.live.cases) if (!ids.includes(id)) fail('K9-10', `${c.live.contract} has no case ${id}`);
  const field = ((k4.api || {}).scenarioFields || {}).checkNumbers;
  if (!field || !same([...field.cases].sort(), [...c.live.cases].sort())) fail('K9-10', `${c.live.contract}: api.scenarioFields.checkNumbers must list the cases ${c.live.cases.join(', ')}`);
}

// ------------------------------------------------------------------ [K9-11]
if (!(readJson(PIECES).pieces || []).includes(c.piece)) fail('K9-11', `${PIECES} must name ${c.piece}`);

// ------------------------------------------------------------------ [K9-12]
{
  const sp = c.spec0002;
  const text = read(sp.file);
  const from = text.indexOf(sp.from);
  const to = text.indexOf(sp.to, from + 1);
  if (from < 0 || to < 0) fail('K9-12', `${sp.file}: the section «${sp.from}» … «${sp.to}» is not found`);
  else {
    const part = text.slice(from + sp.from.length, to);
    const lines = part.split('\n').map((l) => l.trim()).filter(Boolean);
    const quotes = sp.quotes.map((q) => q.quote);
    for (const q of sp.quotes) {
      if (!part.includes(q.quote)) fail('K9-12', `the quote is not verbatim in the 0002 section: ${q.quote.slice(0, 80)}`);
      const m = /^(line|test|layer|limit|open):(.+)$/.exec(q.where || '');
      if (!m) { fail('K9-12', `where of «${q.quote.slice(0, 40)}» must be line: | test: | layer: | limit: | open:`); continue; }
      if (m[1] === 'line' && !(Number.isInteger(+m[2]) && s.lines[+m[2]] !== undefined)) fail('K9-12', `«${q.quote.slice(0, 40)}» names line ${m[2]}, not a pinned line`);
      if (m[1] === 'test' && !CHECKS.includes(m[2]) && !c.live.cases.includes(m[2])) fail('K9-12', `«${q.quote.slice(0, 40)}» names ${m[2]}, not a K9 check or live case`);
      if (m[1] === 'limit' && !(/^\d+$/.test(m[2]) && (c.limits || [])[+m[2]])) fail('K9-12', `«${q.quote.slice(0, 40)}» names limit ${m[2]}, not a limit of the contract`);
      if (m[1] === 'open' && !(c.questions || []).some((x) => x.id === m[2])) fail('K9-12', `«${q.quote.slice(0, 40)}» names ${m[2]}, not a question of the contract`);
    }
    for (const l of lines) if (!quotes.some((q) => l.includes(q))) fail('K9-12', `a line of the 0002 section has no spec0002 quote (remainder, 0003 п.10): ${l.slice(0, 100)}`);
    const used = new Set(sp.quotes.filter((q) => /^line:/.test(q.where)).map((q) => +q.where.slice(5)));
    s.lines.forEach((l, i) => { if (!used.has(i)) fail('K9-12', `pinned line ${i} has no 0002 statement (a rule wider than its source, #119): ${l.slice(0, 80)}`); });
  }
}

// ------------------------------------------------------------------ [K9-16]
{
  const { normalize } = require('./check-registry-sources');
  const docLines = s.statuses.map((st, i) => (st === 'doc' ? i : -1)).filter((i) => i >= 0);
  const pinnedDoc = c.sources.doc.map((x) => x.line);
  if (!same(docLines, [...pinnedDoc].sort((a, b) => a - b))) fail('K9-16', `section.statuses pins doc on lines ${JSON.stringify(docLines)}, sources.doc names ${JSON.stringify(pinnedDoc)}`);
  for (const d of c.sources.doc) {
    const ln = s.lines[d.line] || '';
    if (!body || !body.includes(ln)) fail('K9-16', `the [doc] rule (line ${d.line}) is not in «## ${s.heading}»: ${ln.slice(0, 80)}`);
    if (s.statuses[d.line] !== 'doc') fail('K9-16', `line ${d.line} is pinned as [doc] in sources.doc, its status is ${s.statuses[d.line]}`);
    const tags = statusTags(ln, map.statuses);
    if (tags.length !== 1 || !tags[0].startsWith('[doc') || !tags[0].includes(d.url)) fail('K9-16', `line ${d.line} must carry [doc: ${d.url}], got ${JSON.stringify(tags)}`);
    const rows = c.sources.claimRows.map((r) => r.split(/(?<!\\)\|/).slice(1, -1).map((x) => x.trim()))
      .filter((cells) => cells[1] === `${d.record}, ${d.url}`);
    if (!rows.length) { fail('K9-16', `line ${d.line}: no claim row with Evidence «${d.record}, ${d.url}»`); continue; }
    let stored = [];
    try { stored = ((((readJson(d.evidence).records || {})[d.record]) || {})[d.url] || []).map(normalize); } catch (e) { fail('K9-16', `${d.evidence} is not readable: ${e.message}`); }
    for (const cells of rows) {
      const frag = ((cells[0] || '').match(/^(.+?)\s*\(([^()]+)\)$/) || [])[1] || '';
      if (frag.length < 12 || !ln.includes(frag)) fail('K9-16', `line ${d.line}: the claim «${frag.slice(0, 60)}» is not a fragment of the rule`);
      if (!stored.includes(normalize(cells[2] || ''))) fail('K9-16', `line ${d.line}: the quote is not stored under ${d.record} ${d.url} in ${d.evidence}: ${(cells[2] || '').slice(0, 80)}`);
    }
  }
}

finish();
