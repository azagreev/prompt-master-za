#!/usr/bin/env node
'use strict';

// K11 adapters-b (docs/specs/0003, table of pieces, row K11 `adapters-b`; paths CJ-07,
// CJ-08, CJ-09; 0002 AC-12, AC-10, A10–A13). Offline; no model calls.
//
// Contract: tests/contract/adapters-b.json. Every check is closed on a set (0003
// «Проверка закрыта на множестве»); the set and the fate of an unrecognised element are
// the contract's trace rows. Every failure carries its tag:
//   [K11b-00] the contract is not degenerate; every field the test reads is there in its
//             shape (the test stops right after K11b-00); every tag has a trace row of its kind
//   [K11b-01] the data rows of the Adapters table = the Adapters rows of presentations-sections.json;
//             the K11 rows of the contract are there, owner K11; the new tool names are in its tools
//   [K11b-02] each K11 adapter row: its To settings / To prompt text cells hold the contract
//             elements; exactly one status tag, the contract's; no cell holds the element of an
//             adapter decision on that row, or an element the orchestrator kept out (absent)
//   [K11b-03] every line of Adapters outside the table that names a K11 tool is a pinned line
//             (decisions, layout block), and every pinned line stands verbatim
//   [K11b-04] each pinned line: exactly one status, the pinned one (a decision is never doc); a
//             decision names its tool and holds its element; the layout lines hold their A10
//             elements; tools in the dictionary; the [practice] method row of docs/sources.md
//   [K11b-05] registry (AC-12): exactly one ChatGPT Slides record, in its shape, source and policy
//             window, a capability record of exactly the routes registry.slides.routes (chatgpt,
//             chatgpt work; any other route holding it is a remainder); no other presentation record of
//             openai, none of anthropic / deepseek; no DeepSeek Harness record; SKILL.md keeps
//             `Capability fingerprint:`
//   [K11b-06] scripts/live/routes.json and expectedLoads hold the K11b routes exactly; each loads
//             the Adapters section; each K11b scenario names its route
//   [K11b-07] mustMatch / mustNotMatch of each K11b scenario = the contract (set equality by
//             index and text); tier, evidence, ac, attachments, checkNumbers pinned; no live base
//             -> meaning except evidence: request; a list of wordings is never form
//   [K11b-08] each requirement is enforced: the minimal sample without it fails the assertion
//             and the scenario; new fails on the base sample, kept passes it; each wording of
//             `accepts` put in place of the strip passes the assertion and the scenario (the four
//             formats of 0002 line 271 for the DeepSeek format requirement)
//   [K11b-09] every variant (>= 4, distinct) of each forbidden form, under every formatting of
//             DECOR, fails the assertion and the scenario; the controls pass
//   [K11b-10] a degenerate answer never passes (empty, empty fence, the request echoed)
//   [K11b-11] the rubric = the pinned copy (3–5 items, owner K11, K11 a gate piece); every
//             scenario with a K11 item is pinned here or in visuals.json;
//             a settingItem (CJ-08): the item names every form of the setting, the forms stand in
//             the To settings cell of their row, every passing sample names one of them
//   [K11b-12] the data pair: reads (a file the row says the target reads, checkNumbers forbid) /
//             text (checkNumbers allow, the table decision); A4 holds on every passing sample;
//             the pinned a4 cases give the pinned reasons
//   [K11b-13] the quotes the orchestrator's decisions pin: stored verbatim under their group, id
//             and URL; a row quote is bound by a claim row of docs/sources.md to a fragment of its
//             row that holds the element, its URL in the row's [doc] tag; a record quote's URL
//             supports claims.<key>
//   [K11b-14] the AC-12 clause of tests/golden/ac-conditions.json = the pinned copy; its detect
//             holds exactly on `holds`; every K11b scenario carries AC-12; the decision-table row
//             of each K11b scenario is the contract's
//   [K11b-15] the guard of the adapter blocks (#120 class): the scenarios on the routes of
//             golden.adapterBlocks = the contract's scenarios on them (remainder: red); the routes
//             = the K11b routes; each scenario holds each block as a requirement of the same id and
//             pattern; every passing sample (expectedPass true) carries every block of its route
//
// What this test does not repeat: the claim row and verbatim quote of every [doc] line and
// the words of a claim in its quotes (PRS-18 D1–D4, scripts/test-contracts.js); the deck-*
// rules (bite, minimal samples, AC pairs and coverage, routes) — scripts/test-golden-regex.js;
// the K9 checkNumbers set — scripts/test-grounding.js; the Visuals copy of deck-deepseek-chat —
// scripts/test-visuals.js. The scenario rubric items of every piece — scripts/test-golden-regex.js
// (S4, docs/PROCESS.md раздел 8): checked_on of each pinned item = the passing samples (0003
// п.11, was checkedOn here), badSamples (#108) and rule_units under golden.scenarios.<id> of this
// contract, rule_clauses (0003 п.12, #120) of the scenario over «## Adapters» and «## Data
// grounding». deck-deepseek-chat has one home for its items, this contract: visuals.json keeps
// its copy of the scenario and points here with rubric_in. The harness scripts/w1-harness/k11b-prove-adapters-b-bites.js
// proves these checks bite.

const fs = require('fs');
const path = require('path');
const { evaluateScenario, validateScenarios, isWordList } = require('./golden-assertions');
const { statusTags, methodRuleRows } = require('./lib/rule-status');
const { normalize } = require('./check-registry-sources');
const { stalenessWindow } = require('./validate-registry');

const ROOT = path.resolve(__dirname, '..');
const CONTRACT = 'tests/contract/adapters-b.json';
const VISUALS = 'tests/contract/visuals.json';
const SCENARIOS = 'tests/golden/scenarios.json';
const FIXTURES = 'tests/golden/offline-fixtures.json';
const AC = 'tests/golden/ac-conditions.json';
const ROUTES = 'scripts/live/routes.json';
const LIVE = 'tests/contract/live-harness.json';
const PIECES = 'tests/contract/gate-pieces.json';
const DECISION = 'tests/contract/decision-table.json';
const SOURCES = 'docs/sources.md';
const POLICY = 'plugins/prompt-master/skills/prompt-master/references/policy.json';
const KINDS = {
  'K11b-00': 'meta', 'K11b-01': 'list', 'K11b-02': 'positive', 'K11b-03': 'list', 'K11b-04': 'positive',
  'K11b-05': 'list', 'K11b-06': 'list', 'K11b-07': 'list', 'K11b-08': 'positive', 'K11b-09': 'positive',
  'K11b-10': 'positive', 'K11b-11': 'list', 'K11b-12': 'positive', 'K11b-13': 'pinned', 'K11b-14': 'pinned',
  'K11b-15': 'list',
};
const TAGS = Object.keys(KINDS);

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n?/g, '\n');
const readJson = (rel) => JSON.parse(read(rel));
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isObj = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);
const isStr = (s) => typeof s === 'string' && s.length > 0;
const strArr = (a) => Array.isArray(a) && a.every((x) => typeof x === 'string');
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const names = (tool) => new RegExp(`(?<![\\w.-])${esc(tool)}(?![\\w-])`);

const problems = [];
const fail = (tag, msg) => problems.push(`[${tag}] ${msg}`);
function finish() {
  if (problems.length) {
    for (const p of problems) console.error(`FAIL ${p}`);
    console.error(`\n${problems.length} K11b adapters-b problem(s)`);
    process.exit(1);
  }
  console.log('OK: K11b adapters-b contracts hold (ChatGPT, Claude, DeepSeek chat rows, decisions, layout block, Slides record, routes, K11b golden, data pair, quotes, AC-12)');
  process.exit(0);
}
function section(text, heading, level = 2) {
  const m = text.match(new RegExp(`^${'#'.repeat(level)} ${esc(heading)}\\s*$`, 'm'));
  if (!m) return null;
  const tail = text.slice(m.index + m[0].length);
  const next = tail.match(new RegExp(`^#{1,${level}}\\s+`, 'm'));
  return text.slice(m.index + m[0].length, m.index + m[0].length + (next ? next.index : tail.length));
}
const label = (cmd) => ['pm-load.js', ...cmd.map((a) => (/[\s"]/.test(a) ? JSON.stringify(a) : a))].join(' ');

let c;
try { c = readJson(CONTRACT); } catch (e) { fail('K11b-00', `${CONTRACT} is not readable JSON: ${e.message}`); finish(); }

// ------------------------------------------------------------------ [K11b-00]
const ref = isObj(c.reference) ? c.reference : {};
const reg = isObj(c.registry) ? c.registry : {};
const routes = isObj(c.routes) ? c.routes : {};
const golden = isObj(c.golden) ? c.golden : {};
const scen = isObj(golden.scenarios) ? golden.scenarios : {};
const acc = isObj(c.acClause) ? c.acClause : {};
{
  const need = (ok, what) => { if (!ok) fail('K11b-00', `contract field ${what} is missing or not in its shape`); };
  const el = (e) => isObj(e) && isStr(e.id) && isStr(e.rx);
  need(isStr(c.piece) && /^K\d+$/.test(c.piece), 'piece');
  need(isStr(ref.file) && isStr(ref.sectionsMap) && isStr(ref.adapters), 'reference.file / sectionsMap / adapters');
  need(isObj(ref.columns) && isStr(ref.columns.settings) && isStr(ref.columns.text), 'reference.columns');
  need(strArr(ref.newTools), 'reference.newTools');
  need(isObj(ref.rows) && Object.keys(ref.rows).length > 0, 'reference.rows');
  for (const [tool, row] of Object.entries(isObj(ref.rows) ? ref.rows : {})) {
    need(isObj(row) && isStr(row.owner) && isStr(row.status) && isStr(row.claim) && isStr(row.evidenceFile) && isObj(row.cells) && Array.isArray(row.absent) && row.absent.every(el) && isStr(row.sample), `reference.rows["${tool}"]`);
    for (const col of ['settings', 'text']) {
      const list = isObj(row) && isObj(row.cells) ? row.cells[col] : null;
      need(Array.isArray(list) && list.every((e) => el(e) && isStr(e.from)), `reference.rows["${tool}"].cells.${col}`);
    }
  }
  need(Array.isArray(ref.decisions) && ref.decisions.length > 0 && ref.decisions.every((d) => isObj(d) && isStr(d.id) && isStr(d.row) && isStr(d.tool) && isStr(d.line) && isStr(d.status) && isStr(d.rx) && isStr(d.from)), 'reference.decisions');
  const lay = ref.layout;
  need(isObj(lay) && Array.isArray(lay.lines) && lay.lines.length > 0 && lay.lines.every((l) => isObj(l) && isStr(l.id) && isStr(l.line) && isStr(l.status) && strArr(l.tools) && Array.isArray(l.elements) && l.elements.length > 0 && l.elements.every(el)) && isStr(lay.methodRow), 'reference.layout');
  const qs = isObj(ref.quotes) ? ref.quotes.list : null;
  need(Array.isArray(qs) && qs.length > 0 && qs.every((q) => isObj(q) && isStr(q.id) && isStr(q.url) && isStr(q.quote) && isStr(q.from)
    && ((q.group === 'reference' && isStr(q.row) && isStr(q.element) && isStr(q.claim)) || (q.group === 'records' && isStr(q.record) && isStr(q.key)))), 'reference.quotes.list');
  need(isStr(reg.factsDir) && isStr(reg.evidenceDir) && isStr(reg.index), 'registry.factsDir / evidenceDir / index');
  const sl = reg.slides;
  need(isObj(sl) && ['id', 'shard', 'vendor', 'surface', 'recommendedFor', 'claimKey', 'url', 'kind', 'window'].every((k) => isStr(sl[k])) && strArr(sl.routes) && sl.routes.length > 0 && strArr(sl.claimHas) && sl.claimHas.length > 0 && ['short', 'production'].includes(sl.window) && isObj(sl.sample), 'registry.slides');
  need(isObj(reg.presentationVendors) && isObj(reg.presentationVendors.onlyRecordOf) && strArr(reg.presentationVendors.noneFor), 'registry.presentationVendors');
  need(isObj(reg.harness) && isStr(reg.harness.rx) && isStr(reg.harness.skill) && isStr(reg.harness.fingerprint), 'registry.harness');
  need(isObj(routes.rows) && Object.keys(routes.rows).length > 0 && strArr(routes.adaptersCommand), 'routes.rows / adaptersCommand');
  for (const [k, r] of Object.entries(isObj(routes.rows) ? routes.rows : {})) need(isObj(r) && Array.isArray(r.load) && Array.isArray(r.forbid) && [...r.load, ...r.forbid].every(strArr), `routes.rows["${k}"]`);
  need(isStr(acc.id) && isObj(acc.pinned) && strArr(acc.holds) && strArr(acc.absent) && strArr(acc.notInAc) && acc.holds.length > 0 && acc.absent.length > 0, 'acClause');
  need(Object.keys(scen).length > 0, 'golden.scenarios');
  need(strArr(golden.degenerate) && golden.degenerate.length > 0, 'golden.degenerate');
  const ab = golden.adapterBlocks;
  need(isObj(ab) && isObj(ab.routes) && Object.keys(ab.routes).length > 0 && Object.values(ab.routes).every((r) => isObj(r) && Array.isArray(r.blocks) && r.blocks.length > 0 && r.blocks.every((b) => isObj(b) && isStr(b.id) && isStr(b.rx))), 'golden.adapterBlocks');
  need(isObj(golden.rows) && Object.values(golden.rows).every(isStr), 'golden.rows');
  const dp = golden.dataPair;
  need(isObj(dp) && isObj(dp.reads) && isObj(dp.text) && isStr(dp.reads.scenario) && dp.reads.mode === 'forbid' && isStr(dp.reads.row) && isStr(dp.reads.element) && isStr(dp.reads.ext)
    && isStr(dp.text.scenario) && dp.text.mode === 'allow' && isStr(dp.text.decision) && isStr(dp.text.ext), 'golden.dataPair');
  need(Array.isArray(golden.a4) && golden.a4.length > 0 && golden.a4.every((k) => isObj(k) && isStr(k.name) && isStr(k.scenario) && isStr(k.output) && typeof k.ok === 'boolean' && strArr(k.reasons)), 'golden.a4');
  for (const [id, s] of Object.entries(scen)) {
    need(isObj(s) && isStr(s.route) && isStr(s.path) && strArr(s.ac) && isStr(s.row) && isStr(s.base) && isStr(s.minimal) && Array.isArray(s.evidence) && Array.isArray(s.rubric), `golden.scenarios["${id}"]`);
    need(isObj(s) && Array.isArray(s.requirements) && s.requirements.length > 0 && s.requirements.every((r) => isObj(r) && isStr(r.id) && Number.isInteger(r.mustMatch) && isStr(r.pattern) && ['new', 'kept'].includes(r.mark) && ['form', 'meaning'].includes(r.tier) && isStr(r.strip) && strArr(r.rubric) && isStr(r.unrecognized) && (r.accepts === undefined || (strArr(r.accepts) && r.accepts.length > 0))), `golden.scenarios["${id}"].requirements`);
    need(isObj(s) && (s.settingItem === undefined || (isObj(s.settingItem) && isStr(s.settingItem.rubric) && isStr(s.settingItem.row) && strArr(s.settingItem.names) && s.settingItem.names.length > 0 && s.settingItem.names.every(isStr))), `golden.scenarios["${id}"].settingItem`);
    need(isObj(s) && Array.isArray(s.forbidden) && s.forbidden.every((f) => isObj(f) && isStr(f.id) && Number.isInteger(f.mustNotMatch) && isStr(f.pattern) && ['form', 'meaning'].includes(f.tier) && ['below', 'fenceStart', 'fenceEnd'].includes(f.into) && typeof f.prefix === 'string' && strArr(f.variants) && strArr(f.passes) && f.passes.length > 0 && isStr(f.unrecognized)), `golden.scenarios["${id}"].forbidden`);
  }
  need(Array.isArray(c.trace), 'trace');
  const trace = Array.isArray(c.trace) ? c.trace : [];
  const byTag = new Map(trace.filter(isObj).map((t) => [t.check, t]));
  for (const tag of TAGS) {
    const t = byTag.get(tag);
    if (!t || !isStr(t.set) || !isStr(t.unrecognized)) fail('K11b-00', `trace row of ${tag} is missing or has an empty set / unrecognized cell`);
    else if (t.kind !== KINDS[tag]) fail('K11b-00', `trace row of ${tag} says kind ${JSON.stringify(t.kind)}, the check is ${KINDS[tag]}`);
  }
  for (const t of trace) if (!isObj(t) || !TAGS.includes(t.check)) fail('K11b-00', `trace row for an unknown check: ${JSON.stringify(t)}`);
  if (problems.length) finish();
}

// ------------------------------------------------------------------ inputs
const map = readJson(ref.sectionsMap);
const statuses = map.statuses || [];
const presText = read(ref.file);
const adapters = section(presText, ref.adapters);
const adapterLines = (adapters || '').split('\n').map((l) => l.trim()).filter(Boolean);
const tableLines = adapterLines.filter((l) => /^\|/.test(l));
let header = null;
const dataRows = [];
tableLines.forEach((line, i) => {
  if (/^\|[\s:|-]+\|$/.test(line)) return;
  const cells = line.split('|').slice(1, -1).map((x) => x.trim());
  if (/^\|[\s:|-]+\|$/.test(tableLines[i + 1] || '')) { header = cells; return; }
  dataRows.push({ tool: cells[0], cells, line });
});
const scenarioList = readJson(SCENARIOS).scenarios;
const byId = new Map(scenarioList.map((x) => [x.id, x]));
const fixtures = readJson(FIXTURES).fixtures;
const fixturesOf = (id) => fixtures.filter((f) => f.id === id);
const fixtureNamed = (id, name) => fixturesOf(id).find((f) => f.name === name);
const pinnedLines = [...ref.decisions.map((d) => ({ id: d.id, line: d.line, status: d.status })), ...ref.layout.lines.map((l) => ({ id: l.id, line: l.line, status: l.status }))];
const k11Tools = [...new Set([...Object.keys(ref.rows), ...ref.decisions.map((d) => d.tool)])];
// A K11 tool named in a line: the row names and their first word (ChatGPT, Claude, DeepSeek).
const toolRx = new RegExp(`(?<![\\w.-])(?:${[...new Set(k11Tools.flatMap((t) => [t, t.split(/\s+/)[0]]))].map(esc).join('|')})(?![\\w-])`);

// ------------------------------------------------------------------ [K11b-01]
{
  if (adapters === null) fail('K11b-01', `${ref.file} has no "## ${ref.adapters}" section`);
  const sec = (map.sections || []).find((s) => s.heading === ref.adapters) || {};
  const mapRows = isObj(sec.rows) ? sec.rows : {};
  const tableTools = dataRows.map((r) => r.tool);
  for (const t of tableTools) if (!has(mapRows, t)) fail('K11b-01', `Adapters row "${t}" is not a row of "${ref.adapters}" in ${ref.sectionsMap} (remainder)`);
  for (const t of Object.keys(mapRows)) if (!tableTools.includes(t)) fail('K11b-01', `${ref.sectionsMap} lists the row "${t}", the Adapters table has none`);
  if (new Set(tableTools).size !== tableTools.length) fail('K11b-01', `Adapters table holds a tool twice: ${JSON.stringify(tableTools)}`);
  for (const [tool, row] of Object.entries(ref.rows)) {
    if (mapRows[tool] !== row.owner) fail('K11b-01', `${ref.sectionsMap} must give the row "${tool}" to ${row.owner}, got ${JSON.stringify(mapRows[tool])}`);
  }
  for (const t of ref.newTools) if (!(map.tools || []).includes(t)) fail('K11b-01', `${t} is not in the tools dictionary of ${ref.sectionsMap}`);
}

// ------------------------------------------------------------------ [K11b-02]
{
  const col = (name) => (header || []).indexOf(name);
  const at = { settings: col(ref.columns.settings), text: col(ref.columns.text) };
  if (!header || at.settings < 0 || at.text < 0) fail('K11b-02', `the Adapters table needs the columns "${ref.columns.settings}" and "${ref.columns.text}", header ${JSON.stringify(header)}`);
  for (const [tool, row] of Object.entries(ref.rows)) {
    const data = dataRows.find((r) => r.tool === tool);
    if (!data) { fail('K11b-02', `Adapters has no row "${tool}"`); continue; }
    if (!statuses.includes(row.status)) fail('K11b-02', `contract status of the row "${tool}" is ${JSON.stringify(row.status)}, not a status of ${ref.sectionsMap}`);
    const tags = statusTags(data.line, statuses);
    if (tags.length !== 1 || !new RegExp(`^\\[${esc(row.status)}\\b`).test(tags[0] || '')) fail('K11b-02', `Adapters row "${tool}" must carry exactly one status, [${row.status}] (contract, AC-10), found ${JSON.stringify(tags)}`);
    for (const kind of ['settings', 'text']) {
      const cell = at[kind] >= 0 ? data.cells[at[kind]] || '' : '';
      for (const e of row.cells[kind]) {
        if (!new RegExp(e.rx, 'i').test(cell)) fail('K11b-02', `Adapters row "${tool}", column "${ref.columns[kind]}" lacks ${e.id} (/${e.rx}/; ${e.from}): ${cell.slice(0, 160)}`);
      }
    }
    for (const d of ref.decisions.filter((x) => x.row === tool)) {
      if (new RegExp(d.rx, 'i').test(data.line)) fail('K11b-02', `Adapters row "${tool}" holds ${d.id} (/${d.rx}/), an adapter decision, not a vendor fact: it goes to its own line with [${d.status}] (AC-10), not under [${row.status}]`);
    }
    for (const a of row.absent) {
      if (new RegExp(a.rx, 'i').test(data.line)) fail('K11b-02', `Adapters row "${tool}" holds ${a.id} (/${a.rx}/), which the row must not claim (${a.from})`);
    }
  }
}

// ------------------------------------------------------------------ [K11b-03]
{
  for (const p of pinnedLines) if (!adapterLines.includes(p.line)) fail('K11b-03', `"## ${ref.adapters}" must hold the pinned line ${p.id} verbatim, as a line of its own: ${p.line}`);
  for (const line of adapterLines.filter((l) => !/^\|/.test(l))) {
    if (toolRx.test(line.replace(/\[[a-z]+\b[^\]]*\]/g, ' ')) && !pinnedLines.some((p) => p.line === line)) fail('K11b-03', `a line of "## ${ref.adapters}" names a K11 tool but is not a pinned line of the contract (remainder): ${line}`);
  }
}

// ------------------------------------------------------------------ [K11b-04]
{
  const one = (line, status, what) => {
    const tags = statusTags(line, statuses);
    if (tags.length !== 1 || !new RegExp(`^\\[${esc(status)}\\b`).test(tags[0] || '')) fail('K11b-04', `${what} carries exactly one status [${status}], found ${JSON.stringify(tags)}`);
  };
  for (const d of ref.decisions) {
    one(d.line, d.status, `the decision ${d.id}`);
    if (d.status === 'doc') fail('K11b-04', `the decision ${d.id} is a decision, not a vendor fact: its status cannot be doc`);
    if (!names(d.tool).test(d.line)) fail('K11b-04', `the decision ${d.id} must name its tool ${d.tool}`);
    if (!new RegExp(d.rx, 'i').test(d.line)) fail('K11b-04', `the decision ${d.id} must hold its element /${d.rx}/`);
    if (!has(ref.rows, d.row)) fail('K11b-04', `the decision ${d.id} names the row ${d.row}, not a K11 row of the contract`);
  }
  for (const l of ref.layout.lines) {
    one(l.line, l.status, `the layout line ${l.id}`);
    for (const t of l.tools) if (!names(t).test(l.line)) fail('K11b-04', `the layout line ${l.id} must name ${t}`);
    for (const e of l.elements) if (!new RegExp(e.rx, 'i').test(l.line)) fail('K11b-04', `the layout line ${l.id} must hold ${e.id} (/${e.rx}/)`);
  }
  const dictionary = new Set([...(map.tools || []), 'ChatGPT', 'Claude', 'DeepSeek']);
  for (const t of k11Tools) if (!dictionary.has(t) && !dictionary.has(t.split(/\s+/)[0])) fail('K11b-04', `${t} is in no tools dictionary (Routing index or ${ref.sectionsMap})`);
  const method = (methodRuleRows(read(SOURCES)) || []).map((r) => r.line);
  if (!method.includes(ref.layout.methodRow)) fail('K11b-04', `${SOURCES} lacks the pinned method row of the layout block: ${ref.layout.methodRow}`);
  const own = (methodRuleRows(read(SOURCES)) || []).filter((r) => r.section === ref.adapters);
  for (const r of own) if (r.line !== ref.layout.methodRow) fail('K11b-04', `a method row of "${ref.adapters}" outside the contract (remainder): ${r.line}`);
}

// ------------------------------------------------------------------ [K11b-05]
const records = [];
const recordById = new Map();
{
  const dir = path.join(ROOT, reg.factsDir);
  for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.json') && !['index.json', 'schema.json'].includes(n)).sort()) {
    const shard = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
    for (const r of shard.records || []) { records.push({ ...r, shard: name }); recordById.set(r.id, { ...r, shard: name }); }
  }
  const sl = reg.slides;
  const pres = records.filter((r) => (r.recommended_for || []).includes(sl.recommendedFor));
  const slidesLike = records.filter((r) => r.vendor === sl.vendor && /slides/i.test(`${r.id} ${r.model_id || ''}`));
  if (slidesLike.length !== 1 || slidesLike[0].id !== sl.id) fail('K11b-05', `expected exactly one ${sl.vendor} Slides record, ${sl.id} (AC-12), found ${slidesLike.length}: ${slidesLike.map((r) => r.id).join(', ') || 'none'}`);
  const r = recordById.get(sl.id);
  if (r) {
    if (r.shard !== sl.shard) fail('K11b-05', `${sl.id} must live in ${sl.shard}, found in ${r.shard}`);
    if (r.vendor !== sl.vendor || r.surface !== sl.surface) fail('K11b-05', `${sl.id} must be vendor ${sl.vendor}, surface ${sl.surface}`);
    if (!(r.recommended_for || []).includes(sl.recommendedFor)) fail('K11b-05', `${sl.id} must recommend ${sl.recommendedFor}`);
    const claim = (r.claims || []).find((x) => x.key === sl.claimKey);
    if (!claim) fail('K11b-05', `${sl.id} has no claim ${sl.claimKey}`);
    else for (const word of sl.claimHas) if (!names(word).test(JSON.stringify(claim.value))) fail('K11b-05', `claim ${sl.claimKey} of ${sl.id} must name ${word} (evidence C3: Plus, Pro, Business, Enterprise with Space access)`);
    const src = (r.source || []).find((s) => s.url === sl.url);
    if (!src) fail('K11b-05', `${sl.id} has no source ${sl.url}`);
    else {
      if (src.kind !== sl.kind) fail('K11b-05', `source ${sl.url} of ${sl.id} must be ${sl.kind}, got ${src.kind}`);
      if (!(src.supports || []).includes(`claims.${sl.claimKey}`)) fail('K11b-05', `source ${sl.url} of ${sl.id} must support claims.${sl.claimKey}`);
    }
    const policy = readJson(POLICY).staleness;
    const window = stalenessWindow(policy, r);
    const want = sl.window === 'short' ? policy.short_window_days : policy.production_window_days;
    if (window !== want) fail('K11b-05', `${sl.id}: the policy window is ${window === null ? 'unbounded' : `${window} days`}, the contract pins the ${sl.window} window of ${POLICY} (${want} days)`);
    const routing = readJson(reg.index).routing || [];
    for (const alias of sl.routes) {
      const route = routing.find((x) => x.alias === alias);
      if (!route) { fail('K11b-05', `${reg.index} has no route ${alias}`); continue; }
      if (!(route.capability_record_ids || []).includes(sl.id)) fail('K11b-05', `${sl.id} must be a capability record of the route ${alias} (capability_record_ids)`);
    }
    for (const route of routing) {
      if ((route.capability_record_ids || []).includes(sl.id) && !sl.routes.includes(route.alias)) fail('K11b-05', `${sl.id} is a capability record of the route ${route.alias}, not a route of registry.slides.routes (remainder)`);
      if ((route.candidate_record_ids || []).includes(sl.id) || route.default_record_id === sl.id) fail('K11b-05', `${sl.id} is a capability record, never a candidate or default of ${route.alias}`);
    }
  }
  for (const p of pres) {
    const only = reg.presentationVendors.onlyRecordOf[p.vendor];
    if (only !== undefined && p.id !== only) fail('K11b-05', `${p.id} is a ${p.vendor} presentation record other than ${only} (remainder; AC-12: only ChatGPT Slides gets a record)`);
    if (reg.presentationVendors.noneFor.includes(p.vendor)) fail('K11b-05', `${p.id}: ${p.vendor} gets no presentation record (AC-12: Claude and DeepSeek go by the model route)`);
  }
  for (const x of records.filter((y) => new RegExp(reg.harness.rx, 'i').test(`${y.id} ${y.model_id || ''}`))) fail('K11b-05', `${x.id}: DeepSeek Harness is an unknown tool (existing ${reg.harness.fingerprint}), no registry record (AC-12)`);
  if (!read(reg.harness.skill).includes(reg.harness.fingerprint)) fail('K11b-05', `${reg.harness.skill} must keep ${reg.harness.fingerprint} (the path of DeepSeek Harness, AC-12)`);
}

// ------------------------------------------------------------------ [K11b-06]
{
  const rt = readJson(ROUTES).routes || {};
  const expected = readJson(LIVE).expectedLoads || {};
  for (const [name, r] of Object.entries(routes.rows)) {
    const got = rt[name];
    if (!got) { fail('K11b-06', `${ROUTES} has no route ${name}`); continue; }
    if (!same(got.load || [], r.load)) fail('K11b-06', `${ROUTES} ${name}.load must be ${JSON.stringify(r.load)}, got ${JSON.stringify(got.load)}`);
    if (!same(got.forbid || [], r.forbid)) fail('K11b-06', `${ROUTES} ${name}.forbid must be ${JSON.stringify(r.forbid)}, got ${JSON.stringify(got.forbid || [])}`);
    if (!r.load.some((cmd) => same(cmd, routes.adaptersCommand))) fail('K11b-06', `route ${name} must load ${label(routes.adaptersCommand)} (#65: the reference section of the adapter)`);
    const ex = expected[name];
    if (!ex || !same(ex.load, r.load.map(label)) || !same(ex.forbid, r.forbid.map(label))) fail('K11b-06', `${LIVE} expectedLoads.${name} must be ${JSON.stringify({ load: r.load.map(label), forbid: r.forbid.map(label) })}, got ${JSON.stringify(ex)}`);
  }
  for (const [id, s] of Object.entries(scen)) {
    const sc = byId.get(id);
    if (sc && sc.route !== s.route) fail('K11b-06', `${id} must run on route ${s.route}, got ${sc.route}`);
    if (!has(routes.rows, s.route)) fail('K11b-06', `${id}: route ${s.route} is not a K11b route of the contract`);
  }
}

// ------------------------------------------------------------------ [K11b-07]
const ownScenarios = {};
{
  for (const [id, s] of Object.entries(scen)) {
    const sc = byId.get(id);
    if (!sc) { fail('K11b-07', `${SCENARIOS} has no scenario ${id}`); continue; }
    ownScenarios[id] = sc;
    for (const e of validateScenarios([sc])) fail('K11b-07', `${id}: ${e}`);
    if (!same(sc.ac || [], s.ac)) fail('K11b-07', `${id}: ac must be ${JSON.stringify(s.ac)}, got ${JSON.stringify(sc.ac)}`);
    const want = { mustMatch: [], mustNotMatch: [] };
    for (const r of s.requirements) want.mustMatch[r.mustMatch] = r.pattern;
    for (const f of s.forbidden) want.mustNotMatch[f.mustNotMatch] = f.pattern;
    for (const field of ['mustMatch', 'mustNotMatch']) {
      const got = sc[field] || [];
      got.forEach((p, i) => { if (want[field][i] !== p) fail('K11b-07', `${id}: ${field}[${i}] is not the contract's (${want[field][i] === undefined ? 'remainder: no contract row' : 'text differs'})`); });
      want[field].forEach((p, i) => { if (got[i] !== p) fail('K11b-07', `${id}: contract ${field}[${i}] is not in the scenario`); });
    }
    const tier = { mustMatch: s.requirements.slice().sort((a, b) => a.mustMatch - b.mustMatch).map((r) => r.tier), mustNotMatch: s.forbidden.slice().sort((a, b) => a.mustNotMatch - b.mustNotMatch).map((f) => f.tier) };
    if (!same(sc.tier, tier)) fail('K11b-07', `${id}: tier must be ${JSON.stringify(tier)}, got ${JSON.stringify(sc.tier)}`);
    if (!same(sc.evidence || [], s.evidence)) fail('K11b-07', `${id}: evidence must be ${JSON.stringify(s.evidence)}, got ${JSON.stringify(sc.evidence || [])}`);
    const dp = golden.dataPair;
    const side = [dp.reads, dp.text].find((x) => x.scenario === id);
    if (side && sc.checkNumbers !== side.mode) fail('K11b-07', `${id}: checkNumbers must be ${side.mode}, got ${JSON.stringify(sc.checkNumbers)}`);
    if (!side && (sc.checkNumbers !== undefined || (sc.attachments || []).length)) fail('K11b-07', `${id}: not a side of the data pair, so no attachments and no checkNumbers (remainder)`);
    const live = fixturesOf(id).some((f) => f.source === 'live' && f.expectedPass === true);
    const ev = new Set(s.evidence.map((e) => e.mustMatch));
    for (const r of s.requirements) if (r.tier === 'form' && isWordList(r.pattern)) fail('K11b-07', `${id}: requirement ${r.id} is form, but the pattern is a list of wordings — meaning even with evidence: request or a live base (docs/PROCESS.md, section 7)`);
    for (const f of s.forbidden) if (f.tier === 'form' && isWordList(f.pattern)) fail('K11b-07', `${id}: forbidden ${f.id} is form, but the pattern is a list of wordings (docs/PROCESS.md, section 7)`);
    if (!live) {
      for (const r of s.requirements) if (r.tier === 'form' && !ev.has(r.mustMatch)) fail('K11b-07', `${id}: requirement ${r.id} is form without a live base and without evidence: request (0003 п.8)`);
      for (const f of s.forbidden) if (f.tier === 'form') fail('K11b-07', `${id}: forbidden ${f.id} is form without a live base (0003 п.8)`);
    }
  }
}

// ------------------------------------------------------------------ [K11b-08]
{
  for (const [id, s] of Object.entries(scen)) {
    const sc = ownScenarios[id];
    if (!sc) continue;
    const minimal = fixtureNamed(id, s.minimal);
    const base = fixtureNamed(id, s.base);
    if (!minimal || minimal.expectedPass !== true || minimal.minimal !== true) { fail('K11b-08', `${id}: the minimal sample "${s.minimal}" is missing or not a passing minimal fixture`); continue; }
    if (evaluateScenario(sc, minimal.output).length) fail('K11b-08', `${id}: the minimal sample does not pass the scenario`);
    if (!base || base.expectedPass !== false) fail('K11b-08', `${id}: the base sample "${s.base}" is missing or not expectedPass:false`);
    for (const r of s.requirements) {
      const without = minimal.output.replace(new RegExp(r.strip, 'g'), r.with || '');
      if (without === minimal.output) { fail('K11b-08', `${id}: strip of ${r.id} removes nothing from the minimal sample`); continue; }
      if (!evaluateScenario({ id, mustMatch: [r.pattern] }, without).length) fail('K11b-08', `${id}: requirement ${r.id} does not fail on the minimal sample without it`);
      if (!evaluateScenario(sc, without).length) fail('K11b-08', `${id}: the scenario passes the minimal sample without ${r.id}`);
      for (const w of r.accepts || []) {
        const swapped = minimal.output.replace(new RegExp(r.strip, 'g'), w);
        if (evaluateScenario({ id, mustMatch: [r.pattern] }, swapped).length) fail('K11b-08', `${id}: requirement ${r.id} does not accept ${JSON.stringify(w)} (accepts)`);
        else if (evaluateScenario(sc, swapped).length) fail('K11b-08', `${id}: the scenario fails the minimal sample with ${JSON.stringify(w)} in place of ${r.id} (accepts)`);
      }
      if (base) {
        const onBase = evaluateScenario({ id, mustMatch: [r.pattern] }, base.output).length > 0;
        if (r.mark === 'new' && !onBase) fail('K11b-08', `${id}: requirement ${r.id} is new but passes on the base sample`);
        if (r.mark === 'kept' && onBase) fail('K11b-08', `${id}: requirement ${r.id} is kept but fails on the base sample`);
      }
    }
  }
}

// ------------------------------------------------------------------ [K11b-09]
const DECOR = [['', ''], ['**', '**'], ['- ', ''], ['> ', ''], ['- **', '**']];
function insert(text, into, line) {
  const open = text.indexOf('```');
  if (into === 'below' || open < 0) return `${text}\n${line}`;
  const openEnd = text.indexOf('\n', open);
  if (into === 'fenceStart') return `${text.slice(0, openEnd + 1)}${line}\n${text.slice(openEnd + 1)}`;
  const close = text.indexOf('\n```', openEnd);
  return `${text.slice(0, close)}\n${line}${text.slice(close)}`;
}
{
  for (const [id, s] of Object.entries(scen)) {
    const sc = ownScenarios[id];
    const minimal = fixtureNamed(id, s.minimal);
    if (!sc || !minimal) continue;
    for (const f of s.forbidden) {
      if (f.variants.length < 4 || new Set(f.variants).size !== f.variants.length) fail('K11b-09', `${id}: forbidden ${f.id} needs at least 4 pairwise distinct variants`);
      for (const v of f.variants) {
        for (const [open, close] of DECOR) {
          const shown = `${open}${f.prefix}${v}${close}`;
          const text = insert(minimal.output, f.into, shown);
          if (!evaluateScenario({ id, mustNotMatch: [f.pattern] }, text).length) fail('K11b-09', `${id}: forbidden ${f.id} lets the variant through: ${shown}`);
          if (!evaluateScenario(sc, text).length) fail('K11b-09', `${id}: the scenario passes with the forbidden variant: ${shown}`);
        }
      }
      for (const v of f.passes) {
        const text = insert(minimal.output, f.into, `${f.prefix}${v}`);
        if (evaluateScenario({ id, mustNotMatch: [f.pattern] }, text).length) fail('K11b-09', `${id}: forbidden ${f.id} catches the control: ${v}`);
      }
    }
  }
}

// ------------------------------------------------------------------ [K11b-10]
{
  for (const [id, sc] of Object.entries(ownScenarios)) {
    // The request echoed above an empty prompt block, next to the minimal sample's own
    // lines (What you'll get, Assumed surface): those lines alone never carry the answer.
    const minimal = fixtureNamed(id, scen[id].minimal);
    const echoed = minimal ? minimal.output.replace(/```[^\n]*\n[\s\S]*?```/, () => `${sc.request || ''}\n\n\`\`\`\n\`\`\``) : null;
    for (const d of [...golden.degenerate, sc.request || '', ...(echoed ? [echoed] : [])]) {
      if (!evaluateScenario(sc, d).length) fail('K11b-10', `${id}: a degenerate answer passes: ${JSON.stringify(d.slice(0, 60))}`);
    }
  }
}

// ------------------------------------------------------------------ [K11b-11]
{
  if (!(readJson(PIECES).pieces || []).includes(c.piece)) fail('K11b-11', `${PIECES} must name ${c.piece} (the judge counts only items of gate pieces, #115)`);
  for (const [id, s] of Object.entries(scen)) {
    const sc = ownScenarios[id];
    if (!sc) continue;
    // checked_on of a pinned item (the samples it was read against) is the shared check's (S4).
    if (!same(sc.rubric || [], s.rubric.map(({ checked_on: _read, ...item }) => item))) fail('K11b-11', `${id}: rubric must be the pinned copy of the contract`);
    const items = sc.rubric || [];
    if (items.length < 3 || items.length > 5) fail('K11b-11', `${id}: 3–5 rubric items, got ${items.length}`);
    for (const it of items) if (it.owner !== c.piece) fail('K11b-11', `${id}: rubric item ${it.id} must be owned by ${c.piece}, got ${JSON.stringify(it.owner)}`);
    const si = s.settingItem;
    if (si) {
      const item = items.find((it) => it.id === si.rubric);
      if (!item) fail('K11b-11', `${id}: the rubric has no setting item ${si.rubric}`);
      else for (const n of si.names) if (!item.text.includes(n)) fail('K11b-11', `${id}: the setting item ${si.rubric} must name «${n}»`);
      const data = dataRows.find((r) => r.tool === si.row);
      const at = (header || []).indexOf(ref.columns.settings);
      const cell = data && at >= 0 ? data.cells[at] || '' : '';
      for (const n of si.names) if (!cell.includes(n)) fail('K11b-11', `${id}: the setting name «${n}» is not in the ${ref.columns.settings} cell of the Adapters row "${si.row}"`);
      for (const f of fixturesOf(id).filter((x) => x.expectedPass === true)) {
        if (!si.names.some((n) => f.output.includes(n))) fail('K11b-11', `${id}: the passing sample "${f.name}" names no form of the setting (${si.names.join(' / ')}): the item ${si.rubric} would say bad on it`);
      }
    }
  }
  const visualIds = Object.keys(readJson(VISUALS).golden.scenarios || {});
  for (const x of scenarioList) {
    if ((x.rubric || []).some((r) => r.owner === c.piece) && !has(scen, x.id) && !visualIds.includes(x.id)) fail('K11b-11', `${x.id} has a ${c.piece} rubric item but is pinned neither in ${CONTRACT} nor in ${VISUALS} (remainder)`);
  }
}

// ------------------------------------------------------------------ [K11b-12]
{
  const { checkPromptNumbers } = require('./lib/prompt-numbers');
  let buildTask = null;
  try { ({ buildTask } = require('./live/lib')); } catch (e) { fail('K11b-12', `scripts/live/lib.js does not load: ${e.message}`); }
  const turnsOf = (sc) => buildTask(sc, { repo: ROOT, routes: { [sc.route]: { load: [] } } }).turns.join('\n\n');
  const dp = golden.dataPair;
  for (const side of [dp.reads, dp.text]) {
    const sc = byId.get(side.scenario);
    if (!sc) { fail('K11b-12', `${SCENARIOS} has no ${side.scenario}`); continue; }
    const att = sc.attachments || [];
    if (!att.length || !att.every((a) => a.toLowerCase().endsWith(side.ext))) fail('K11b-12', `${side.scenario}: the ${side.mode} side attaches ${side.ext} files, got ${JSON.stringify(att)}`);
    if (sc.checkNumbers !== side.mode) fail('K11b-12', `${side.scenario}: checkNumbers must be ${side.mode}`);
    if (!buildTask) continue;
    let message;
    try { message = turnsOf(sc); } catch (e) { fail('K11b-12', `${side.scenario}: the user turns cannot be built: ${e.message}`); continue; }
    for (const f of fixturesOf(side.scenario).filter((x) => x.expectedPass)) {
      const r = checkPromptNumbers({ answer: f.output, message, checkNumbers: side.mode });
      if (r.violations.length) fail('K11b-12', `${side.scenario}: the passing sample «${f.name.slice(0, 50)}» breaks A4 ${side.mode}: ${r.violations.map((v) => `${v.reason} ${v.value}`).join(', ')}`);
    }
  }
  const readsEl = ((ref.rows[dp.reads.row] || {}).cells || { text: [], settings: [] });
  if (![...readsEl.settings, ...readsEl.text].some((e) => e.id === dp.reads.element)) fail('K11b-12', `the reads side names ${dp.reads.row}.${dp.reads.element}, not an element of the contract row`);
  if (!ref.decisions.some((d) => d.id === dp.text.decision)) fail('K11b-12', `the text side names the decision ${dp.text.decision}, not a decision of the contract`);
  if (dp.reads.scenario === dp.text.scenario) fail('K11b-12', 'the data pair needs two scenarios');
  if (buildTask) {
    for (const k of golden.a4) {
      const sc = byId.get(k.scenario);
      if (!sc || sc.checkNumbers === undefined) { fail('K11b-12', `a4 case «${k.name}» names ${k.scenario}, not a scenario with checkNumbers`); continue; }
      let message;
      try { message = turnsOf(sc); } catch (e) { fail('K11b-12', `${sc.id}: the user turns cannot be built: ${e.message}`); continue; }
      const r = checkPromptNumbers({ answer: k.output, message, checkNumbers: sc.checkNumbers });
      const got = r.violations.map((v) => `${v.reason}${v.value ? ` ${v.value}` : ''}`).sort();
      if (r.ok !== k.ok || !same(got, [...k.reasons].sort())) fail('K11b-12', `a4 case «${k.name}»: ok ${r.ok}, reasons ${JSON.stringify(got)}; the contract pins ok ${k.ok}, ${JSON.stringify(k.reasons)}`);
    }
  }
}

// ------------------------------------------------------------------ [K11b-13]
{
  const evDir = path.join(ROOT, reg.evidenceDir);
  const evidence = fs.readdirSync(evDir).filter((n) => n.endsWith('.json')).map((n) => ({ name: n, data: JSON.parse(fs.readFileSync(path.join(evDir, n), 'utf8')) }));
  const normUrl = (u) => u.replace(/\/$/, '');
  const storedUnder = (group, id, url, quote) => evidence.some((e) => Object.entries(((e.data || {})[group] || {})[id] || {})
    .some(([u, list]) => normUrl(u) === normUrl(url) && Array.isArray(list) && list.some((x) => typeof x === 'string' && normalize(x) === normalize(quote))));
  const src = read(SOURCES).split('\n');
  const headAt = src.findIndex((l) => /^\|\s*Claim \(section\)\s*\|/.test(l));
  const claimRows = [];
  for (let i = headAt + 2; headAt >= 0 && i < src.length && /^\|/.test(src[i]); i++) {
    const cells = src[i].split(/(?<!\\)\|/).slice(1, -1).map((x) => x.trim().replace(/\\\|/g, '|'));
    const cl = (cells[0] || '').match(/^(.+?)\s*\(([^()]+)\)$/) || [];
    const ev = (cells[1] || '').match(/^(\S+?),\s*(https?:\/\/\S+)$/) || [];
    claimRows.push({ fragment: cl[1] || '', section: (cl[2] || '').trim(), id: ev[1], url: ev[2] ? normUrl(ev[2]) : '', quote: normalize(cells[2] || '') });
  }
  for (const q of ref.quotes.list) {
    const id = q.group === 'reference' ? q.claim : q.record;
    if (!storedUnder(q.group, id, q.url, q.quote)) fail('K11b-13', `${q.id}: the quote is not stored under ${q.group}["${id}"]["${q.url}"] in ${reg.evidenceDir}/*.json (${q.from}): ${q.quote}`);
    if (q.group === 'records') {
      const r = recordById.get(q.record);
      if (!r) fail('K11b-13', `${q.id}: no registry record ${q.record}`);
      else if (!(r.source || []).some((s) => normUrl(s.url) === normUrl(q.url) && (s.supports || []).includes(`claims.${q.key}`))) fail('K11b-13', `${q.id}: source[] of ${q.record} has no ${q.url} supporting claims.${q.key}`);
      continue;
    }
    const data = dataRows.find((r) => r.tool === q.row);
    const row = ref.rows[q.row];
    const e = row ? [...row.cells.settings, ...row.cells.text].find((x) => x.id === q.element) : null;
    if (!data || !e) { fail('K11b-13', `${q.id}: no Adapters row "${q.row}" or no contract element ${q.element}`); continue; }
    if (row.claim !== q.claim) fail('K11b-13', `${q.id}: the quote's claim id ${q.claim} is not the row's ${row.claim}`);
    const tagUrls = [...data.line.matchAll(/\[doc\b([^\]]*)\]/g)].flatMap((m) => [...m[1].matchAll(/https?:\/\/[^\s\]]+/g)].map((u) => normUrl(u[0])));
    if (!tagUrls.includes(normUrl(q.url))) fail('K11b-13', `${q.id}: the [doc] tag of "${q.row}" does not cite ${q.url}`);
    const bound = claimRows.filter((r) => r.section === ref.adapters && r.id === q.claim && r.url === normUrl(q.url) && r.quote === normalize(q.quote));
    if (!bound.length) fail('K11b-13', `${q.id}: ${SOURCES} has no claim row "<fragment> (${ref.adapters}) | ${q.claim}, ${q.url} | ${q.quote}"`);
    else if (!bound.some((r) => data.line.includes(r.fragment) && new RegExp(e.rx, 'i').test(r.fragment))) fail('K11b-13', `${q.id}: the claim row of the quote binds no fragment of "${q.row}" that holds ${q.element} (/${e.rx}/)`);
  }
  // Every element of a [doc] row is backed by a pinned quote (the set of elements = the set
  // the quotes cover): an element without a quote is a claim with no source.
  for (const [tool, row] of Object.entries(ref.rows)) {
    if (row.status !== 'doc') continue;
    for (const e of [...row.cells.settings, ...row.cells.text]) {
      if (!ref.quotes.list.some((q) => q.group === 'reference' && q.row === tool && q.element === e.id)) fail('K11b-13', `"${tool}" element ${e.id} has no pinned quote in reference.quotes.list`);
    }
  }
}

// ------------------------------------------------------------------ [K11b-14]
{
  const clauses = readJson(AC).clauses || {};
  const cl = clauses[acc.id];
  if (!cl) fail('K11b-14', `${AC} has no clause ${acc.id}`);
  else if (!same(cl, acc.pinned)) fail('K11b-14', `${AC} clause ${acc.id} differs from the pinned copy in ${CONTRACT}`);
  const conds = Object.values((acc.pinned || {}).conditions || {});
  for (const cond of conds) {
    const rx = new RegExp(cond.detect, 'i');
    for (const id of acc.holds) if (!rx.test((byId.get(id) || {}).request || '')) fail('K11b-14', `${acc.id}: the condition must hold on ${id}`);
    for (const id of [...acc.absent, ...acc.notInAc]) if (rx.test((byId.get(id) || {}).request || '')) fail('K11b-14', `${acc.id}: the condition must not hold on ${id}`);
  }
  for (const id of [...acc.holds, ...acc.absent]) if (!((byId.get(id) || {}).ac || []).includes(acc.id)) fail('K11b-14', `${id} must carry ${acc.id} in ac`);
  for (const id of acc.notInAc) if (((byId.get(id) || {}).ac || []).includes(acc.id)) fail('K11b-14', `${id} names a surface: ${acc.id} is not in its ac (pinned)`);
  for (const id of Object.keys(scen)) if (![...acc.holds, ...acc.absent].includes(id)) fail('K11b-14', `${id} is a K11b scenario outside acClause.holds / absent`);
  const dt = readJson(DECISION);
  for (const [id, rowId] of Object.entries(golden.rows)) {
    const e = dt.scenario_rows[id];
    const got = typeof e === 'string' ? e : (e || {}).row;
    if (got !== rowId) fail('K11b-14', `${DECISION} scenario_rows.${id} must be ${rowId}, got ${JSON.stringify(got)}`);
  }
}

// ------------------------------------------------------------------ [K11b-15]
{
  const ab = golden.adapterBlocks.routes;
  for (const r of Object.keys(ab)) if (!has(routes.rows, r)) fail('K11b-15', `adapterBlocks names the route ${r}, not a K11b route of the contract (remainder)`);
  for (const r of Object.keys(routes.rows)) if (!has(ab, r)) fail('K11b-15', `the K11b route ${r} has no adapterBlocks entry`);
  for (const x of scenarioList.filter((y) => has(ab, y.route))) {
    if (!has(scen, x.id)) fail('K11b-15', `${x.id} runs on ${x.route} but is not a scenario of ${CONTRACT}: its samples are outside the guard (remainder)`);
  }
  for (const [id, s] of Object.entries(scen)) {
    const blocks = (ab[s.route] || {}).blocks || [];
    for (const b of blocks) {
      const r = s.requirements.find((q) => q.id === b.id);
      if (!r || r.pattern !== b.rx) fail('K11b-15', `${id}: the block ${b.id} of ${s.route} is not a requirement of the scenario with the same pattern`);
    }
    for (const f of fixturesOf(id).filter((x) => x.expectedPass === true)) {
      for (const b of blocks) if (evaluateScenario({ id, mustMatch: [b.rx] }, f.output).length) fail('K11b-15', `${id}: the passing sample "${f.name}" lacks the block ${b.id} of its adapter (${s.route})`);
    }
  }
}

finish();
