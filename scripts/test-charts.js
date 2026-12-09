#!/usr/bin/env node
'use strict';

// K8 `charts` (docs/specs/0003, строка K8: «сообщение → график», один график на
// вывод, одно повествование из нескольких источников; указания по вёрстке
// отдельным полем, не в тексте слайдов (B9); AC-5, AC-10; путь CJ-03).
// Contract: tests/contract/charts.json. Mutations that prove each check bites:
// scripts/w1-harness/k8-prove-charts-bites.js. Offline: no network, no model.
//
// Every check is closed on a set (0003 «Проверка закрыта на множестве» п.1–2):
// the set and the fate of an unrecognised element are the trace rows of the
// contract; the meta check K8-00 compares the tags below with them.
//
//   [K8-00] contract shape; TAGS = trace rows; kinds match
//   [K8-01] the lines of presentations.md «## Charts» = charts.lines (pinned copy, order)
//   [K8-02] the Charts row of presentations-sections.json: owner K8, filled
//   [K8-03] the message → chart table: Relation column = table.relations (set), one status
//           per row = table.status; the B3 examples of rubric B hold on the table
//   [K8-04] every rule line of Charts is exactly one contract rule (must fragments) with its
//           status; the B layers of the rules = ownedRubric = items of review-rubric.json
//   [K8-05] the Charts rows of the docs/sources.md method table = sources.rows (set)
//   [K8-06] Template O: the Data and charts line once, between after and before; the Data
//           line; the same lines in the K6 contract block and fieldOrder; noLeak free of K8
//   [K8-07] golden deck-sales-report-sources: requirements = mustMatch (set), new/kept on the
//           base, tier, evidence = evidence: request, meaning has a gate and unrecognized; a list
//           of wordings (wordList) never goes form, even with a live base (docs/PROCESS.md, раздел 7)
//   [K8-08] each requirement is enforced on every minimal sample; a mustFail edit (the element
//           moved out of its field) fails its requirement; passes stay passing
//   [K8-09] forbidden = mustNotMatch (set); every family has a position axis (two Sections
//           items or more); every variant fails its assertion and the scenario on every
//           minimal sample
//   [K8-10] the scenario rubric = its pinned copy (with owner); gates name scenario items or K8 B items
//   [K8-11] degenerate answers never pass
//   [K8-12] the AC-5 condition several_sources = acCondition; detect holds exactly for holdsFor
//   [K8-13] the items owned by K8 in all scenarios = the items of the K8 scenario; each of them
//           is owned by K8; K8 is in the gate registry of the tree (Q1 decision, #107, #115)
//   [K8-14] rule clauses (class B, #110): every clause of every Charts rule line has a record in
//           golden.rule_clauses — a witness that holds on every passing sample and fails on at
//           least one failing sample, or not_in_answer with a named layer
//   [K8-15] bad samples (class D, #108): every expectedPass:false sample of the scenario names
//           the one rubric item that answers «no», or says it holds several defects

const fs = require('fs');
const path = require('path');
const { statusTags, methodRuleRows } = require('./lib/rule-status');
const { evaluateScenario, isWordList } = require('./golden-assertions');

const ROOT = path.resolve(__dirname, '..');
const CONTRACT = 'tests/contract/charts.json';
const SCENARIOS = 'tests/golden/scenarios.json';
const FIXTURES = 'tests/golden/offline-fixtures.json';
const AC = 'tests/golden/ac-conditions.json';
const RUBRIC = 'tests/skill-evals/review-rubric.json';
const MAP = 'tests/contract/presentations-sections.json';

const TAGS = {
  'K8-00': 'meta', 'K8-01': 'list', 'K8-02': 'positive', 'K8-03': 'list', 'K8-04': 'list', 'K8-05': 'list',
  'K8-06': 'list', 'K8-07': 'list', 'K8-08': 'positive', 'K8-09': 'list', 'K8-10': 'list', 'K8-11': 'positive',
  'K8-12': 'positive', 'K8-13': 'list', 'K8-14': 'list', 'K8-15': 'list',
};

const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n?/g, '\n');
const readJson = (p) => JSON.parse(read(p));
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const str = (v) => typeof v === 'string' && v.trim().length > 0;
const strs = (v, min = 1) => Array.isArray(v) && v.length >= min && v.every(str);
const obj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const problems = [];
const fail = (tag, msg) => problems.push(`[${tag}] ${msg}`);
function finish() {
  if (problems.length) {
    for (const p of problems) console.error(`FAIL ${p}`);
    console.error(`\n${problems.length} K8 charts problem(s)`);
    process.exit(1);
  }
  console.log('OK: K8 charts contracts hold (Charts section, Template O lines, sources rows, K8 golden)');
  process.exit(0);
}

function section(text, heading, level = 2) {
  const m = text.match(new RegExp(`^${'#'.repeat(level)} ${esc(heading)}\\s*$`, 'm'));
  if (!m) return null;
  const tail = text.slice(m.index + m[0].length);
  const next = tail.match(new RegExp(`^#{1,${level}}\\s+`, 'm'));
  return tail.slice(0, next ? next.index : tail.length);
}
const FENCE = /^```[^\n]*\n([\s\S]*?)\n```[ \t]*$/m;
const passes = (s, text) => evaluateScenario(s, text).length === 0;

let c;
try { c = readJson(CONTRACT); } catch (e) { fail('K8-00', `${CONTRACT} is not readable JSON: ${e.message}`); finish(); }

// ------------------------------------------------------------------ [K8-00]
{
  const need = (ok, msg) => { if (!ok) fail('K8-00', msg); };
  const ch = c.charts;
  need(obj(ch) && str(ch.reference) && str(ch.heading) && strs(ch.lines, 3), 'charts needs reference, heading and lines (strings)');
  need(obj(ch && ch.table) && str(ch.table.header) && strs(ch.table.relations, 2) && str(ch.table.status), 'charts.table needs header, relations and status');
  need(obj(ch && ch.rubricB3) && ['good', 'bad'].every((k) => obj(ch.rubricB3[k]) && str(ch.rubricB3[k].relation) && str(ch.rubricB3[k].chart) && str(ch.rubricB3[k].rubricFragment)), 'charts.rubricB3 needs good and bad { relation, chart, rubricFragment }');
  need(obj(ch && ch.rules) && Object.keys(ch.rules).length > 0 && Object.values(ch.rules).every((r) => obj(r) && strs(r.must) && str(r.status) && obj(r.layers) && strs(r.layers.B)), 'charts.rules: every rule needs must, status and layers.B (strings)');
  need(strs(ch && ch.ownedRubric), 'charts.ownedRubric must list the rubric B items of K8');
  need(obj(c.sources) && str(c.sources.file) && str(c.sources.section) && strs(c.sources.rows), 'sources needs file, section and rows');
  need(obj(c.sectionsMap) && str(c.sectionsMap.heading) && str(c.sectionsMap.owner) && str(c.sectionsMap.status), 'sectionsMap needs heading, owner and status');
  const t = c.templateO;
  need(obj(t) && str(t.file) && str(t.heading) && str(t.k6Contract) && obj(t.lines) && str(t.lines.dataAndCharts) && str(t.lines.data) && obj(t.after) && str(t.after.dataAndCharts) && obj(t.before) && str(t.before.dataAndCharts) && str(t.field) && str(t.fieldAfter) && strs(t.fragments), 'templateO needs file, heading, k6Contract, lines, after, before, field, fieldAfter and fragments');
  const g = c.golden;
  need(obj(g) && str(g.scenario) && str(g.route) && str(g.base), 'golden needs scenario, route and base');
  need(Array.isArray(g && g.requirements) && g.requirements.length > 0 && g.requirements.every((r) => obj(r) && str(r.id) && Number.isInteger(r.mustMatch) && str(r.mark) && str(r.tier) && str(r.strip) && typeof r.wordList === 'boolean'), 'golden.requirements: every requirement needs id, mustMatch (index), mark, tier, strip and wordList (true/false)');
  need(Array.isArray(g && g.forbidden) && g.forbidden.length > 0 && g.forbidden.every((f) => obj(f) && str(f.id) && Number.isInteger(f.mustNotMatch) && str(f.tier) && obj(f.family) && str(f.family.kind) && obj(f.family.axes)), 'golden.forbidden: every entry needs id, mustNotMatch (index), tier and family { kind, axes }');
  need(Array.isArray(g && g.rubric) && g.rubric.every((x) => obj(x) && str(x.id) && str(x.text) && typeof x.data === 'boolean' && str(x.owner)), 'golden.rubric must be the pinned items { id, text, data, owner }');
  need(Array.isArray(g && g.passes) && g.passes.length > 0 && g.passes.every((p) => obj(p) && str(p.name)), 'golden.passes must list control edits (non-empty)');
  need(Array.isArray(g && g.mustFail) && g.mustFail.length > 0 && g.mustFail.every((m) => obj(m) && str(m.name) && str(m.requirement) && Array.isArray(m.edits) && m.edits.length > 0 && m.edits.every((e) => obj(e) && str(e.find) && typeof e.replace === 'string')), 'golden.mustFail: every entry needs name, requirement and edits [{ find, replace }]');
  const witnessOk = (w) => obj(w) && Object.keys(w).length === 1 && (Number.isInteger(w.mustMatch) || Number.isInteger(w.mustNotMatch) || str(w.match) || str(w.notMatch));
  need(Array.isArray(g && g.rule_clauses) && g.rule_clauses.length > 0 && g.rule_clauses.every((r) => obj(r) && str(r.rule) && str(r.clause) && ((witnessOk(r.witness) && r.not_in_answer === undefined) || (r.witness === undefined && obj(r.not_in_answer) && str(r.not_in_answer.layer) && str(r.not_in_answer.why)))), 'golden.rule_clauses: every record needs rule, clause and either witness { mustMatch | mustNotMatch | match | notMatch } or not_in_answer { layer, why }');
  need(Array.isArray(g && g.badSamples) && g.badSamples.length > 0 && g.badSamples.every((b) => obj(b) && str(b.name) && ((str(b.item) && b.several === undefined) || (b.item === undefined && str(b.several)))), 'golden.badSamples: every record needs name and either item (one rubric item) or several (why)');
  need(strs(c.limits), 'limits must list the open limits of K8 (strings)');
  need(Array.isArray(g && g.degenerate) && g.degenerate.length > 0 && g.degenerate.every((d) => typeof d === 'string'), 'golden.degenerate must list degenerate answers');
  const a = g && g.acCondition;
  need(obj(a) && str(a.clause) && str(a.id) && str(a.detect) && str(a.element) && strs(a.holdsFor) && strs(a.absentFor) && strs(a.optional_samples), 'golden.acCondition needs clause, id, detect, element, holdsFor, absentFor and optional_samples');
  need(obj(c.owner) && str(c.owner.piece) && str(c.owner.scenario) && str(c.owner.registry), 'owner needs piece, scenario and registry');
  need(Array.isArray(c.trace) && c.trace.every((r) => obj(r) && str(r.check) && str(r.kind) && str(r.set) && str(r.unrecognized)), 'trace: every row needs check, kind, set and unrecognized');
  if (Array.isArray(c.trace)) {
    const rows = new Map(c.trace.filter(obj).map((r) => [r.check, r.kind]));
    for (const [tag, kind] of Object.entries(TAGS)) {
      if (!rows.has(tag)) need(false, `trace has no row for ${tag}`);
      else if (rows.get(tag) !== kind) need(false, `trace row ${tag} is kind ${rows.get(tag)}, the check in code is ${kind}`);
    }
    for (const tag of rows.keys()) if (!Object.prototype.hasOwnProperty.call(TAGS, tag)) need(false, `trace row ${tag} names no check of the test`);
  }
  if (problems.length) finish();
}

const ch = c.charts;
const pres = read(ch.reference);
const body = section(pres, ch.heading);
const bodyLines = body ? body.split('\n').map((l) => l.trim()).filter(Boolean) : [];
const isTableLine = (l) => /^\|/.test(l);
const rubricItems = readJson(RUBRIC).rubric_items;
const rubricIds = new Set((Array.isArray(rubricItems) ? rubricItems : []).map((x) => x.item_id));
const statuses = readJson(MAP).statuses;

// ------------------------------------------------------------------ [K8-01]
if (!body) fail('K8-01', `${ch.reference} has no "## ${ch.heading}"`);
else if (!same(bodyLines, ch.lines)) {
  const i = Math.max(bodyLines.length, ch.lines.length);
  let at = 0; while (at < i && bodyLines[at] === ch.lines[at]) at++;
  fail('K8-01', `"## ${ch.heading}" differs from ${CONTRACT} charts.lines at line ${at + 1}: got ${JSON.stringify(bodyLines[at])}, pinned ${JSON.stringify(ch.lines[at])}`);
}

// ------------------------------------------------------------------ [K8-02]
{
  const row = (readJson(MAP).sections || []).find((s) => s.heading === c.sectionsMap.heading);
  if (!row) fail('K8-02', `${MAP} has no row "${c.sectionsMap.heading}"`);
  else {
    if (row.owner !== c.sectionsMap.owner) fail('K8-02', `${MAP}: "${row.heading}" owner is ${row.owner}, the K8 contract says ${c.sectionsMap.owner}`);
    if (row.status !== c.sectionsMap.status) fail('K8-02', `${MAP}: "${row.heading}" is ${row.status}, K8 fills it (${c.sectionsMap.status})`);
  }
}

// ------------------------------------------------------------------ [K8-03]
const tableRows = [];
{
  const at = bodyLines.indexOf(ch.table.header);
  if (at < 0) fail('K8-03', `"## ${ch.heading}" has no table with the header ${ch.table.header}`);
  else {
    const cols = ch.table.header.split('|').slice(1, -1).map((x) => x.trim());
    for (let i = at + 2; i < bodyLines.length && isTableLine(bodyLines[i]); i++) {
      const cells = bodyLines[i].split('|').slice(1, -1).map((x) => x.trim());
      tableRows.push({ line: bodyLines[i], cells, get: (name) => cells[cols.indexOf(name)] || '' });
    }
    const rel = tableRows.map((r) => r.get('Relation'));
    const want = ch.table.relations;
    for (const r of rel) if (!want.includes(r)) fail('K8-03', `the chart table has the relation "${r}", which table.relations does not list`);
    for (const r of want) if (!rel.includes(r)) fail('K8-03', `the chart table has no row for the relation "${r}"`);
    const dup = rel.filter((r, i) => rel.indexOf(r) !== i);
    if (dup.length) fail('K8-03', `the chart table lists the relation ${dup.map((d) => `"${d}"`).join(', ')} twice`);
    for (const r of tableRows) {
      const tags = statusTags(r.line, statuses);
      if (!same(tags, [ch.table.status])) fail('K8-03', `the chart table row "${r.get('Relation')}" carries ${tags.join(' ') || 'no status'}, pinned ${ch.table.status}`);
      if (!r.get('Chart')) fail('K8-03', `the chart table row "${r.get('Relation')}" names no chart`);
    }
    // Positive evidence at the owner (0003 п.5): the B3 examples of rubric B hold on the table.
    const b3 = ((readJson('tests/contract/rubric-b-text.json').items || {}).B3 || {}).check_prompt || '';
    const { good, bad } = ch.rubricB3;
    for (const [k, v] of [['good', good], ['bad', bad]]) if (!b3.includes(v.rubricFragment)) fail('K8-03', `rubricB3.${k}: the B3 check_prompt no longer holds "${v.rubricFragment}" — the table evidence must follow rubric B`);
    const goodRow = tableRows.find((r) => r.get('Relation') === good.relation);
    const badRow = tableRows.find((r) => r.get('Relation') === bad.relation);
    if (!goodRow || !goodRow.get('Chart').toLowerCase().includes(good.chart)) fail('K8-03', `rubric B3 says ${good.chart} is right for "${good.relation}", the table row does not name it`);
    if (!badRow || badRow.get('Chart').toLowerCase().includes(bad.chart)) fail('K8-03', `rubric B3 says ${bad.chart} is wrong for "${bad.relation}", the table row ${badRow ? 'names it' : 'is missing'}`);
  }
}

// ------------------------------------------------------------------ [K8-04]
{
  const ruleLines = bodyLines.filter((l) => !isTableLine(l) && !/:$/.test(l));
  const owner = new Map();
  for (const [key, r] of Object.entries(ch.rules)) {
    const holders = ruleLines.filter((l) => r.must.every((f) => l.includes(f)));
    if (holders.length === 0) { fail('K8-04', `the ${key} rule (${r.must.map((f) => `"${f}"`).join(', ')}) is in no line of "## ${ch.heading}"`); continue; }
    if (holders.length > 1) fail('K8-04', `the ${key} rule is in ${holders.length} lines of "## ${ch.heading}": a rule has one home`);
    for (const h of holders) {
      if (owner.has(h)) fail('K8-04', `the line ${JSON.stringify(h.slice(0, 60))}… holds two rules: ${owner.get(h)} and ${key}`);
      owner.set(h, key);
      const tags = statusTags(h, statuses);
      if (!same(tags, [r.status])) fail('K8-04', `the ${key} rule carries ${tags.join(' ') || 'no status'}, pinned ${r.status} (AC-10: exactly one status)`);
    }
    for (const b of r.layers.B) if (!rubricIds.has(b)) fail('K8-04', `the ${key} rule names the layer ${b}, not an item of ${RUBRIC}`);
  }
  for (const l of ruleLines) if (!owner.has(l)) fail('K8-04', `"## ${ch.heading}" holds a rule line outside charts.rules: ${JSON.stringify(l.slice(0, 90))}`);
  const layers = new Set(Object.values(ch.rules).flatMap((r) => r.layers.B));
  const owned = new Set(ch.ownedRubric);
  for (const b of owned) if (!layers.has(b)) fail('K8-04', `${b} is a rubric item of K8 (ownedRubric), but no Charts rule is checked by it`);
  for (const b of layers) if (!owned.has(b)) fail('K8-04', `a Charts rule names the layer ${b}, which is not a rubric item of K8 (ownedRubric)`);
  for (const b of owned) if (!rubricIds.has(b)) fail('K8-04', `ownedRubric names ${b}, not an item of ${RUBRIC}`);
}

// ------------------------------------------------------------------ [K8-05]
{
  const rows = methodRuleRows(read(c.sources.file));
  if (!rows) fail('K8-05', `${c.sources.file} has no method rules table`);
  else {
    const mine = rows.filter((r) => r.section === c.sources.section).map((r) => r.line.trim());
    for (const l of mine) if (!c.sources.rows.includes(l)) fail('K8-05', `${c.sources.file} has a ${c.sources.section} method row outside sources.rows: ${l.slice(0, 90)}`);
    for (const l of c.sources.rows) if (!mine.includes(l)) fail('K8-05', `${c.sources.file} lacks the ${c.sources.section} method row: ${l.slice(0, 90)}`);
    for (const l of c.sources.rows) {
      const layer = (l.match(/\|\s*B \((B\d+)\)\s*\|/) || [])[1];
      if (!layer || !ch.ownedRubric.includes(layer)) fail('K8-05', `the sources row names the layer ${layer || '(none)'}, not a rubric item of K8: ${l.slice(0, 70)}`);
    }
  }
}

// ------------------------------------------------------------------ [K8-06]
{
  const t = c.templateO;
  const tO = section(read(t.file), t.heading);
  const m = tO && tO.match(FENCE);
  const block = m ? m[1].split('\n') : null;
  const k6 = readJson(t.k6Contract).templateO || {};
  const check = (where, lines) => {
    if (!Array.isArray(lines)) { fail('K8-06', `${where} has no Template O block`); return; }
    const dac = lines.reduce((a, l, i) => (l === t.lines.dataAndCharts ? [...a, i] : a), []);
    const dacAny = lines.filter((l) => l.startsWith(`${t.field}:`));
    if (dacAny.length !== 1) fail('K8-06', `${where}: Template O block has ${dacAny.length} "${t.field}:" lines, exactly one is K8's`);
    if (dac.length !== 1) fail('K8-06', `${where}: Template O block has no line equal to templateO.lines.dataAndCharts`);
    else {
      if (lines[dac[0] - 1] !== t.after.dataAndCharts) fail('K8-06', `${where}: the ${t.field} line must follow ${JSON.stringify(t.after.dataAndCharts)}, it follows ${JSON.stringify(lines[dac[0] - 1])}`);
      if (!String(lines[dac[0] + 1] || '').startsWith(t.before.dataAndCharts)) fail('K8-06', `${where}: the ${t.field} line must come right before ${JSON.stringify(t.before.dataAndCharts)}`);
    }
    const data = lines.filter((l) => l.startsWith('Data:'));
    if (data.length !== 1 || data[0] !== t.lines.data) fail('K8-06', `${where}: the Data line must be templateO.lines.data exactly once, got ${JSON.stringify(data.map((l) => l.slice(0, 60)))}`);
  };
  if (!tO) fail('K8-06', `${t.file} has no "## ${t.heading}"`);
  else check(t.file, block);
  check(`${t.k6Contract} templateO.block`, k6.block);
  const order = Array.isArray(k6.fieldOrder) ? k6.fieldOrder : [];
  const at = order.indexOf(t.field);
  if (at < 0 || order[at - 1] !== t.fieldAfter) fail('K8-06', `${t.k6Contract} fieldOrder must hold "${t.field}" right after "${t.fieldAfter}"`);
  const leak = ((k6.noLeak || {}).fragments || []).filter((f) => t.fragments.includes(f));
  if (leak.length) fail('K8-06', `${t.k6Contract} noLeak still lists the K8 fragments ${leak.map((f) => `"${f}"`).join(', ')}: they are K8's text now`);
}

// ------------------------------------------------------------------ golden
const g = c.golden;
const scenario = (readJson(SCENARIOS).scenarios || []).find((s) => s && s.id === g.scenario);
const fixtures = (readJson(FIXTURES).fixtures || []).filter((f) => f.id === g.scenario);
const minimal = fixtures.filter((f) => f.minimal === true && f.expectedPass === true);
const templateBlock = (() => {
  const tO = section(read(c.templateO.file), c.templateO.heading);
  const m = tO && tO.match(FENCE);
  return m ? `\`\`\`\n${m[1]}\n\`\`\`` : '';
})();

if (!scenario) { fail('K8-07', `scenario ${g.scenario} is missing from ${SCENARIOS}`); finish(); }
const mm = scenario.mustMatch || [];
const mnm = scenario.mustNotMatch || [];
const tierOf = (field, i) => ((scenario.tier || {})[field] || [])[i] || 'form';
const only = (field, i) => ({ id: scenario.id, [field]: [scenario[field][i]] });
if (!minimal.length) fail('K8-08', `${g.scenario} has no minimal-by-AC passing fixture`);

// ------------------------------------------------------------------ [K8-07]
{
  if (scenario.route !== g.route) fail('K8-07', `${g.scenario}: route ${JSON.stringify(scenario.route)}, pinned ${g.route}`);
  if (!Array.isArray(scenario.ac) || !scenario.ac.includes('AC-5')) fail('K8-07', `${g.scenario} must name AC-5 in "ac"`);
  const base = fixtures.find((f) => f.name.startsWith(g.base));
  if (!base) fail('K8-07', `${g.scenario}: base fixture "${g.base}…" not found`);
  else if (base.expectedPass !== false) fail('K8-07', `${g.scenario}: the base fixture must be expectedPass:false`);
  const live = fixtures.some((f) => f.source === 'live' && f.expectedPass === true);
  const liveBase = base && base.source === 'live';
  const claimed = new Map();
  const scenItems = new Set((scenario.rubric || []).map((x) => x.id));
  for (const r of g.requirements) {
    if (r.mustMatch < 0 || r.mustMatch >= mm.length) { fail('K8-07', `${g.scenario}: requirement ${r.id} names mustMatch[${r.mustMatch}], the scenario has ${mm.length}`); continue; }
    if (claimed.has(r.mustMatch)) fail('K8-07', `${g.scenario}: mustMatch[${r.mustMatch}] is claimed by ${claimed.get(r.mustMatch)} and ${r.id}`);
    claimed.set(r.mustMatch, r.id);
    if (!['new', 'kept'].includes(r.mark)) fail('K8-07', `${g.scenario}: requirement ${r.id} must be marked new or kept, got ${JSON.stringify(r.mark)}`);
    if (r.tier !== tierOf('mustMatch', r.mustMatch)) fail('K8-07', `${g.scenario}: requirement ${r.id} is pinned tier ${r.tier}, the scenario gives ${tierOf('mustMatch', r.mustMatch)}`);
    if (base) {
      const onBase = passes(only('mustMatch', r.mustMatch), base.output);
      if (r.mark === 'new' && onBase) fail('K8-07', `${g.scenario}: requirement ${r.id} (new) — mustMatch[${r.mustMatch}] passes on the base answer`);
      if (r.mark === 'kept' && !onBase) fail('K8-07', `${g.scenario}: requirement ${r.id} (kept) — mustMatch[${r.mustMatch}] fails on the base answer`);
    }
    if (r.evidence !== undefined && r.evidence !== 'request') fail('K8-07', `${g.scenario}: requirement ${r.id} names evidence ${JSON.stringify(r.evidence)}; the only exception is request (0003 п.8)`);
    if (!live && r.tier === 'form' && r.evidence !== 'request') fail('K8-07', `${g.scenario}: requirement ${r.id} is tier form without a passing source: live sample or evidence: request (0003 п.8)`);
    // docs/PROCESS.md, раздел 7 (PR 124): список формулировок идёт только meaning, даже с живой базой;
    // исключение — литерал из запроса (evidence: request). wordList в контракте закрепляет вид шаблона.
    if (r.wordList !== isWordList(mm[r.mustMatch])) fail('K8-07', `${g.scenario}: requirement ${r.id} pins wordList ${r.wordList}, the pattern of mustMatch[${r.mustMatch}] is ${isWordList(mm[r.mustMatch]) ? '' : 'not '}a list of wordings`);
    if (r.wordList && r.tier === 'form' && r.evidence !== 'request') fail('K8-07', `${g.scenario}: requirement ${r.id} is tier form, but its pattern is a list of wordings — it goes meaning even with a live base (docs/PROCESS.md, раздел 7)`);
    if (!liveBase && r.mark === 'kept' && r.tier === 'form' && r.evidence !== 'request') fail('K8-07', `${g.scenario}: requirement ${r.id} is kept on a synthetic base and tier form (0003 п.6)`);
    if (r.tier === 'meaning') {
      const gates = Array.isArray(r.rubric) ? r.rubric : [];
      if (!gates.length) fail('K8-07', `${g.scenario}: requirement ${r.id} is tier meaning but names no rubric gate`);
      if (!str(r.unrecognized)) fail('K8-07', `${g.scenario}: requirement ${r.id} is tier meaning but does not say what it leaves unrecognised`);
      for (const x of gates) if (!(scenItems.has(x) || ch.ownedRubric.includes(x))) fail('K8-07', `${g.scenario}: requirement ${r.id} names the gate ${x}, neither an item of the scenario rubric nor a K8 item of rubric B`);
    }
  }
  mm.forEach((p, i) => { if (!claimed.has(i)) fail('K8-07', `${g.scenario}: mustMatch[${i}] has no requirement in ${CONTRACT}: ${p.slice(0, 60)}`); });
  const scenEvidence = new Set((scenario.evidence || []).map((e) => e.mustMatch));
  const pinnedEvidence = new Set(g.requirements.filter((r) => r.evidence === 'request').map((r) => r.mustMatch));
  for (const i of scenEvidence) if (!pinnedEvidence.has(i)) fail('K8-07', `${g.scenario}: the scenario names evidence for mustMatch[${i}], no requirement pins evidence: request for it`);
  for (const i of pinnedEvidence) if (!scenEvidence.has(i)) fail('K8-07', `${g.scenario}: the requirement at mustMatch[${i}] pins evidence: request, the scenario carries no evidence for it`);
}

// ------------------------------------------------------------------ [K8-08]
for (const r of g.requirements) {
  if (r.mustMatch < 0 || r.mustMatch >= mm.length) continue;
  for (const f of minimal) {
    if (!passes(scenario, f.output)) { fail('K8-08', `${g.scenario}: the minimal sample "${f.name.slice(0, 40)}…" does not pass the scenario`); continue; }
    let re;
    try { re = new RegExp(r.strip, 'gi'); } catch (e) { fail('K8-08', `${g.scenario}: requirement ${r.id} strip is not a regex: ${e.message}`); continue; }
    const stripped = f.output.replace(re, '');
    if (stripped === f.output) fail('K8-08', `${g.scenario}: requirement ${r.id}: strip removes nothing from "${f.name.slice(0, 40)}…"`);
    else if (passes(only('mustMatch', r.mustMatch), stripped) || passes(scenario, stripped)) fail('K8-08', `${g.scenario}: requirement ${r.id} is not enforced — the minimal sample "${f.name.slice(0, 40)}…" without it still passes`);
  }
}
for (const m of g.mustFail) {
  const r = g.requirements.find((x) => x.id === m.requirement);
  if (!r || r.mustMatch < 0 || r.mustMatch >= mm.length) { fail('K8-08', `${g.scenario}: the must-fail edit "${m.name}" names ${m.requirement}, not a requirement with a mustMatch`); continue; }
  for (const f of minimal) {
    let text = f.output;
    try { for (const e of m.edits) text = text.replace(new RegExp(e.find, e.flags || ''), e.replace); } catch (e) { fail('K8-08', `${g.scenario}: the must-fail edit "${m.name}": ${e.message}`); break; }
    if (text === f.output) { fail('K8-08', `${g.scenario}: the must-fail edit "${m.name}" changes nothing in "${f.name.slice(0, 40)}…"`); continue; }
    if (passes(only('mustMatch', r.mustMatch), text)) fail('K8-08', `${g.scenario}: the must-fail edit "${m.name}" still passes ${r.id} (mustMatch[${r.mustMatch}]) on "${f.name.slice(0, 40)}…" — the assertion is not bound to its field`);
  }
}
for (const p of g.passes) {
  for (const f of minimal) {
    let text = f.output;
    if (p.prepend) text = p.prepend + text;
    if (p.from) { if (!text.includes(p.from)) continue; text = text.replace(p.from, p.to); }
    if (text === f.output) continue;
    if (!passes(scenario, text)) fail('K8-08', `${g.scenario}: the control "${p.name}" fails the scenario on "${f.name.slice(0, 40)}…": ${evaluateScenario(scenario, text).join('; ').slice(0, 120)}`);
  }
  if (!minimal.some((f) => (p.prepend ? true : f.output.includes(p.from)))) fail('K8-08', `${g.scenario}: the control "${p.name}" applies to no minimal sample`);
}

// ------------------------------------------------------------------ [K8-09]
const STYLES = { plain: (x) => x, bold: (x) => `**${x}**`, heading: (x) => `### ${x}`, underscore: (x) => `_${x}_` };
function variants(family) {
  const ax = family.axes;
  const out = [];
  if (family.kind === 'prefixItem') {
    for (const label of ax.label || []) for (const style of ax.style || []) for (const sep of ax.separator || []) for (const idx of [].concat(family.itemIndex)) {
      if (!STYLES[style]) throw new Error(`unknown style ${style}`);
      out.push({ name: `${style}×${label}×${JSON.stringify(sep)}×item${idx}`, edit: (text) => editItem(text, idx, (rest) => `${STYLES[style](label)}${sep} ${rest}`) });
    }
  } else if (family.kind === 'suffixItem') {
    for (const order of ax.order || []) for (const style of ax.style || []) for (const sep of ax.separator || []) for (const idx of [].concat(family.itemIndex)) {
      if (!STYLES[style]) throw new Error(`unknown style ${style}`);
      out.push({ name: `${style}×${order}×${JSON.stringify(sep)}×item${idx}`, edit: (text) => editItem(text, idx, (rest) => `${rest}${sep}${STYLES[style](order)}${sep === ' (' ? ')' : ''}`) });
    }
  } else throw new Error(`unknown family kind ${family.kind}`);
  return out;
}
function editItem(text, index, fn) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => /^(?:Sections|Разделы|Слайды)\b[^\n]*:\s*$/.test(l));
  if (start < 0) return null;
  const items = [];
  for (let i = start + 1; i < lines.length && /^[ \t]+\S/.test(lines[i]); i++) if (/^[ \t]+\d+[.)][ \t]/.test(lines[i])) items.push(i);
  const at = items[index];
  if (at === undefined) return null;
  const m = lines[at].match(/^([ \t]+\d+[.)][ \t]+)(.*)$/);
  lines[at] = m[1] + fn(m[2]);
  return lines.join('\n');
}
{
  const claimed = new Map();
  for (const f of g.forbidden) {
    if (f.mustNotMatch < 0 || f.mustNotMatch >= mnm.length) { fail('K8-09', `${g.scenario}: forbidden ${f.id} names mustNotMatch[${f.mustNotMatch}], the scenario has ${mnm.length}`); continue; }
    if (claimed.has(f.mustNotMatch)) fail('K8-09', `${g.scenario}: mustNotMatch[${f.mustNotMatch}] is claimed by ${claimed.get(f.mustNotMatch)} and ${f.id}`);
    claimed.set(f.mustNotMatch, f.id);
    if (f.tier !== 'meaning' || tierOf('mustNotMatch', f.mustNotMatch) !== 'meaning') fail('K8-09', `${g.scenario}: forbidden ${f.id} must be tier meaning in the contract and the scenario (a regex of bad forms is no form guard, 0003 п.3)`);
    const gates = Array.isArray(f.rubric) ? f.rubric : [];
    if (!gates.length || !str(f.unrecognized)) fail('K8-09', `${g.scenario}: forbidden ${f.id} needs a rubric gate and unrecognized`);
    const positions = [...new Set([].concat(f.family.itemIndex))];
    if (positions.length < 2 || !positions.every((i) => Number.isInteger(i) && i >= 0)) fail('K8-09', `${g.scenario}: the family ${f.id} has no position axis: itemIndex must name at least two Sections items (0003 п.4)`);
    let vs = [];
    try { vs = variants(f.family); } catch (e) { fail('K8-09', `${g.scenario}: forbidden ${f.id}: ${e.message}`); continue; }
    if (vs.length < 4) fail('K8-09', `${g.scenario}: the family ${f.id} has ${vs.length} variant(s), at least 4 (0003 п.4)`);
    for (const sample of minimal) {
      for (const v of vs) {
        const text = v.edit(sample.output);
        if (text === null) { fail('K8-09', `${g.scenario}: the family ${f.id} [${v.name}] cannot be built on "${sample.name.slice(0, 40)}…" (no Sections item)`); continue; }
        if (passes(only('mustNotMatch', f.mustNotMatch), text) || passes(scenario, text)) fail('K8-09', `${g.scenario}: the family ${f.id} [${v.name}] is not caught on "${sample.name.slice(0, 40)}…"`);
      }
    }
  }
  mnm.forEach((p, i) => { if (!claimed.has(i)) fail('K8-09', `${g.scenario}: mustNotMatch[${i}] has no forbidden entry in ${CONTRACT}: ${p.slice(0, 60)}`); });
}

// ------------------------------------------------------------------ [K8-10]
{
  const items = (scenario.rubric || []).map((x) => ({ id: x.id, text: x.text, data: x.data, owner: x.owner }));
  const pinned = g.rubric.map((x) => ({ id: x.id, text: x.text, data: x.data, owner: x.owner }));
  for (const x of items) if (!pinned.some((p) => same(p, x))) fail('K8-10', `${g.scenario}: rubric item ${x.id} differs from its pinned copy or is not pinned: ${String(x.text).slice(0, 60)}`);
  for (const p of pinned) if (!items.some((x) => same(p, x))) fail('K8-10', `${g.scenario}: the pinned rubric item ${p.id} is not in the scenario`);
  const ids = new Set(items.map((x) => x.id));
  for (const r of [...g.requirements, ...g.forbidden]) for (const x of (Array.isArray(r.rubric) ? r.rubric : [])) {
    if (/^S\d$/.test(x) && !ids.has(x)) fail('K8-10', `${g.scenario}: ${r.id} is gated by ${x}, not an item of the scenario rubric`);
    if (/^B\d+$/.test(x) && !ch.ownedRubric.includes(x)) fail('K8-10', `${g.scenario}: ${r.id} is gated by ${x}, not a rubric B item of K8`);
  }
}

// ------------------------------------------------------------------ [K8-11]
for (const d of g.degenerate) {
  const text = d === 'template:O' ? templateBlock : d;
  if (d === 'template:O' && !text) { fail('K8-11', 'the degenerate answer template:O cannot be built: no Template O block'); continue; }
  if (passes(scenario, text)) fail('K8-11', `${g.scenario}: the degenerate answer ${JSON.stringify(d.slice(0, 30))} passes the scenario`);
}

// ------------------------------------------------------------------ [K8-12]
{
  const a = g.acCondition;
  const clause = ((readJson(AC).clauses || {})[a.clause] || {});
  const cond = (clause.conditions || {})[a.id];
  if (!cond) fail('K8-12', `${AC}: ${a.clause} has no condition ${a.id}`);
  else {
    if (cond.detect !== a.detect) fail('K8-12', `${AC}: ${a.clause}/${a.id} detect differs from the K8 contract`);
    if (!cond.elements || !same(Object.keys(cond.elements), [a.element]) || cond.elements[a.element] !== mm[(g.requirements.find((r) => r.id === 'one-storyline') || {}).mustMatch]) fail('K8-12', `${AC}: ${a.clause}/${a.id} must have one element ${a.element} equal to the one-storyline mustMatch`);
    if (!same(cond.optional_samples, a.optional_samples)) fail('K8-12', `${AC}: ${a.clause}/${a.id} optional_samples differ from the K8 contract`);
    const all = readJson(SCENARIOS).scenarios || [];
    let re = null; try { re = new RegExp(a.detect, 'i'); } catch (e) { fail('K8-12', `detect is not a regex: ${e.message}`); }
    if (re) {
      for (const id of a.holdsFor) { const s = all.find((x) => x.id === id); if (!s || !re.test(s.request || '')) fail('K8-12', `${a.clause}/${a.id} must hold for ${id} (its request names several sources)`); }
      for (const id of a.absentFor) { const s = all.find((x) => x.id === id); if (!s || re.test(s.request || '')) fail('K8-12', `${a.clause}/${a.id} must not hold for ${id} (one source)`); }
    }
  }
}

// ------------------------------------------------------------------ [K8-13]
// Q1 decision (round 2): K8 items live only in the K8 scenario; the K6 scenarios
// are not touched. The registry is read from the tree, never from a copy (#117).
{
  const o = c.owner;
  const all = readJson(SCENARIOS).scenarios || [];
  const mine = [];
  for (const s of all) for (const x of (Array.isArray(s && s.rubric) ? s.rubric : [])) if (x && x.owner === o.piece) mine.push(`${s.id}/${x.id}`);
  const home = all.find((s) => s && s.id === o.scenario);
  const want = home && Array.isArray(home.rubric) ? home.rubric.map((x) => `${home.id}/${x.id}`) : [];
  if (o.scenario !== g.scenario) fail('K8-13', `owner.scenario is ${o.scenario}, the K8 golden scenario is ${g.scenario}`);
  if (!home) fail('K8-13', `owner.scenario ${o.scenario} is not a scenario of ${SCENARIOS}`);
  for (const k of mine) if (!want.includes(k)) fail('K8-13', `${k} is owned by ${o.piece} outside the ${o.piece} scenario ${o.scenario} (Q1: the K6 scenarios are not touched)`);
  for (const x of (home && Array.isArray(home.rubric) ? home.rubric : [])) if (x.owner !== o.piece) fail('K8-13', `${o.scenario}/${x.id} is owned by ${JSON.stringify(x.owner)}, not ${o.piece}`);
  let pieces = null;
  try { pieces = readJson(o.registry).pieces; } catch (e) { fail('K8-13', `${o.registry} is not readable JSON: ${e.message}`); }
  if (pieces !== null && !(Array.isArray(pieces) && pieces.includes(o.piece))) fail('K8-13', `${o.registry} does not list ${o.piece}, yet ${o.piece} owns scenario items (0003 DoD «живой гейт», #115)`);
}

// ------------------------------------------------------------------ [K8-14]
// Class B (#110; strah B1 of the wave-2 class analysis): every clause of the rule the
// scenario's why names is read against the samples. Until the section exists, the owner's
// text is charts.lines (the copy the section is written from).
{
  const good = fixtures.filter((f) => f.expectedPass === true);
  const bad = fixtures.filter((f) => f.expectedPass === false);
  const clauses = [];
  for (const line of ch.lines) {
    if (isTableLine(line) || /:$/.test(line)) continue;
    const key = Object.keys(ch.rules).find((k) => ch.rules[k].must.every((m) => line.includes(m)));
    if (!key) continue; // K8-04 names a line outside charts.rules
    const text = line.replace(/\s*\[(?:research|practice|heuristic|doc|design)\b[^\]]*\]\.?\s*$/, '').replace(/\.$/, '');
    for (const part of text.split(/;\s+|(?<=[.!?])\s+(?=[A-ZА-ЯЁ«"])/)) if (part.trim()) clauses.push({ rule: key, clause: part.trim() });
  }
  const recs = g.rule_clauses;
  const k = (x) => `${x.rule}: ${x.clause}`;
  for (const x of clauses) if (!recs.some((r) => k(r) === k(x))) fail('K8-14', `the clause of ${x.rule} has no rule_clauses record: ${JSON.stringify(x.clause.slice(0, 90))}`);
  for (const r of recs) if (!clauses.some((x) => k(r) === k(x))) fail('K8-14', `rule_clauses holds a clause that no Charts rule line has: ${r.rule}: ${JSON.stringify(r.clause.slice(0, 90))}`);
  const layers = new Set([...ch.ownedRubric, ...(scenario.rubric || []).map((x) => x.id), 'reference', 'limits']);
  for (const r of recs) {
    if (r.not_in_answer) {
      if (!layers.has(r.not_in_answer.layer)) fail('K8-14', `${r.rule}: not_in_answer names the layer ${r.not_in_answer.layer}, not a K8 rubric item, scenario item, reference or limits`);
      continue;
    }
    const w = r.witness;
    const probe = Number.isInteger(w.mustMatch) ? (mm[w.mustMatch] !== undefined ? { mustMatch: [mm[w.mustMatch]] } : null)
      : Number.isInteger(w.mustNotMatch) ? (mnm[w.mustNotMatch] !== undefined ? { mustNotMatch: [mnm[w.mustNotMatch]] } : null)
        : w.match ? { mustMatch: [w.match] } : { mustNotMatch: [w.notMatch] };
    if (!probe) { fail('K8-14', `${r.rule}: the witness names an assertion the scenario does not have`); continue; }
    for (const f of good) if (!passes(probe, f.output)) fail('K8-14', `${r.rule}: the witness does not hold on the passing sample "${f.name.slice(0, 40)}…" — the sample breaks the clause ${JSON.stringify(r.clause.slice(0, 60))}`);
    if (bad.length && bad.every((f) => passes(probe, f.output))) fail('K8-14', `${r.rule}: the witness holds on every failing sample — it is empty for ${JSON.stringify(r.clause.slice(0, 60))}`);
  }
}

// ------------------------------------------------------------------ [K8-15]
// Class D (#108): one defect — one rubric item that answers «no».
{
  const bad = fixtures.filter((f) => f.expectedPass === false);
  const items = new Set([...(scenario.rubric || []).map((x) => x.id), ...rubricIds]);
  for (const f of bad) {
    const hits = g.badSamples.filter((b) => f.name.startsWith(b.name));
    if (hits.length !== 1) fail('K8-15', `the failing sample "${f.name.slice(0, 60)}…" has ${hits.length} badSamples records, exactly one names its rubric item`);
  }
  for (const b of g.badSamples) {
    const n = bad.filter((f) => f.name.startsWith(b.name)).length;
    if (n !== 1) fail('K8-15', `the badSamples record "${b.name}" names ${n} failing samples, exactly one`);
    if (b.item !== undefined && !items.has(b.item)) fail('K8-15', `the badSamples record "${b.name}" names ${b.item}, neither a scenario item nor a rubric B item — one defect needs one item`);
  }
}

finish();
