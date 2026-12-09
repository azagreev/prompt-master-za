#!/usr/bin/env node
'use strict';

// K10 adapters-a (docs/specs/0003, таблица кусков, строка K10; пути CJ-05, CJ-06,
// CJ-10; 0002 AC-7, AC-10; #65). Offline; no model calls.
//
// Contract: tests/contract/adapters-a.json. Every check is closed on a set (0003
// «Проверка закрыта на множестве»); the set and the fate of an unrecognised
// element are the contract's trace rows. Every failure carries its tag:
//   [K10-00] the contract is not degenerate; every field the test reads is there in its
//            shape (the test stops right after K10-00); every tag has a trace row of its kind
//   [K10-01] the data rows of the Adapters table = the Adapters rows of presentations-sections.json;
//            the K10 rows of the contract are there, owner K10
//   [K10-02] each K10 adapter row: its To settings / To prompt text cells hold the contract elements;
//            the row carries exactly one status tag and it is the row's status in the contract
//            (`reference.rows.*.status`, set per row by the orchestrator after the vendor-doc check);
//            no cell of a row holds the element of an adapter decision on it (`reference.decisions`:
//            a decision is not a vendor fact, so it never sits under [doc])
//   [K10-03] the pinned lines (keep, the no-adapter rule, the decision lines) stand as lines of Adapters;
//            the K3 stub is gone
//   [K10-04] the no-adapter rule and each decision line: exactly one status, the contract's (design;
//            shared parser scripts/lib/rule-status.js); the no-adapter rule names the AC-7 tools, a
//            decision line names its row's tool and holds its element; each tool in the dictionary of
//            presentations-sections.json
//   [K10-05] registry: exactly `count` records state the Gemini-in-Slides language fact (count may be 0:
//            no verbatim quote, no record); a Gemini row with status doc cites one of their sources,
//            a quote under that record holds the claim; no record for
//            Copilot in PowerPoint (`none (evergreen-only)`)
//   [K10-06] scripts/live/routes.json and expectedLoads of tests/contract/live-harness.json hold the
//            K10 routes exactly; each loads the Adapters section; each K10 scenario names its route
//   [K10-07] mustMatch / mustNotMatch of each K10 scenario = the contract (set equality by index and
//            text); tier and evidence pinned; ac holds AC-7; no live base -> meaning except evidence: request;
//            a list of wordings is never form, live base or evidence: request (docs/PROCESS.md, section 7)
//   [K10-08] each requirement is enforced: the minimal sample without it fails the assertion and the
//            scenario; new fails on the base sample, kept passes it
//   [K10-09] every variant (>= 4, distinct) of each forbidden form, under every formatting of DECOR
//            (emphasis × list or quote prefix), fails the assertion and the scenario; the passes controls pass
//   [K10-10] a degenerate answer never passes (empty, empty fence, the request echoed)
//   [K10-11] the rubric items = the pinned copy; checkedOn = the passing samples of the scenario
//   [K10-12] the API pair of CJ-05: the API is named in `present`, not in `absent`; the forbid of
//            `absent` matches a passing sample of `present`, which still passes its own scenario
//   [K10-13] the quotes the orchestrator's decisions pin (`reference.quotes.list`; decisions-r2 K10 п.1–3):
//            stored verbatim in docs/registry-evidence under their group, id and URL; a row quote is bound
//            by a claim row of docs/sources.md to a fragment of its Adapters row that holds the element,
//            and its URL is in the row's [doc] tag; a record quote's URL supports claims.<key>
//
// What this test does not repeat: claim row and verbatim quote of every [doc] adapter row,
// the decision row of a tool named without [doc], are PRS-18 / PRS-19 of
// scripts/test-contracts.js (AC-10); the deck-*
// rules (fixtures, minimal samples, tier by live base, routes) are scripts/test-golden-regex.js;
// the scenario schema is scripts/golden-assertions.js. The harness
// scripts/w1-harness/k10-prove-adapters-a-bites.js proves those checks catch the K10 rows.

const fs = require('fs');
const path = require('path');
const { evaluateScenario, validateScenarios, isWordList } = require('./golden-assertions');
const { statusTags } = require('./lib/rule-status');
const { normalize } = require('./check-registry-sources');

const ROOT = path.resolve(__dirname, '..');
const CONTRACT = 'tests/contract/adapters-a.json';
const SCENARIOS = 'tests/golden/scenarios.json';
const FIXTURES = 'tests/golden/offline-fixtures.json';
const ROUTES = 'scripts/live/routes.json';
const LIVE = 'tests/contract/live-harness.json';
const KINDS = {
  'K10-00': 'meta', 'K10-01': 'list', 'K10-02': 'positive', 'K10-03': 'pinned', 'K10-04': 'positive',
  'K10-05': 'list', 'K10-06': 'list', 'K10-07': 'list', 'K10-08': 'positive', 'K10-09': 'positive',
  'K10-10': 'positive', 'K10-11': 'list', 'K10-12': 'positive', 'K10-13': 'pinned',
};
const TAGS = Object.keys(KINDS);

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n?/g, '\n');
const readJson = (rel) => JSON.parse(read(rel));
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isObj = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);
const isStr = (s) => typeof s === 'string' && s.length > 0;
const strArr = (a) => Array.isArray(a) && a.every((x) => typeof x === 'string');

const problems = [];
const fail = (tag, msg) => problems.push(`[${tag}] ${msg}`);
function finish() {
  if (problems.length) {
    for (const p of problems) console.error(`FAIL ${p}`);
    console.error(`\n${problems.length} K10 adapters-a problem(s)`);
    process.exit(1);
  }
  console.log('OK: K10 adapters-a contracts hold (Adapters rows, no-adapter rule, registry, routes, K10 golden)');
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
try { c = readJson(CONTRACT); } catch (e) { fail('K10-00', `${CONTRACT} is not readable JSON: ${e.message}`); finish(); }

// ------------------------------------------------------------------ [K10-00]
const ref = isObj(c.reference) ? c.reference : {};
const reg = isObj(c.registry) ? c.registry : {};
const routes = isObj(c.routes) ? c.routes : {};
const golden = isObj(c.golden) ? c.golden : {};
const scen = isObj(golden.scenarios) ? golden.scenarios : {};
{
  const need = (ok, what) => { if (!ok) fail('K10-00', `contract field ${what} is missing or not in its shape`); };
  need(isStr(ref.file) && isStr(ref.sectionsMap) && isStr(ref.adapters), 'reference.file / sectionsMap / adapters');
  need(isObj(ref.columns) && isStr(ref.columns.settings) && isStr(ref.columns.text), 'reference.columns');
  need(strArr(ref.keep) && ref.keep.length > 0, 'reference.keep');
  const na = ref.noAdapter;
  need(isObj(na) && isStr(na.line) && isStr(na.status) && strArr(na.tools) && na.tools.length > 0 && isStr(na.stub), 'reference.noAdapter');
  need(Array.isArray(ref.decisions) && ref.decisions.every((d) => isObj(d) && isStr(d.id) && isStr(d.row) && isStr(d.line) && isStr(d.status) && isStr(d.rx) && isStr(d.from)), 'reference.decisions');
  need(isObj(ref.rows) && Object.keys(ref.rows).length > 0, 'reference.rows');
  for (const [tool, row] of Object.entries(isObj(ref.rows) ? ref.rows : {})) {
    need(isObj(row) && isStr(row.owner) && isStr(row.status) && isObj(row.cells), `reference.rows["${tool}"]`);
    for (const col of ['settings', 'text']) {
      const list = isObj(row) && isObj(row.cells) ? row.cells[col] : null;
      need(Array.isArray(list) && list.every((e) => isObj(e) && isStr(e.id) && isStr(e.rx) && isStr(e.from)), `reference.rows["${tool}"].cells.${col}`);
    }
  }
  need(isStr(reg.factsDir) && isStr(reg.evidenceDir), 'registry.factsDir / evidenceDir');
  need(isObj(reg.language) && isStr(reg.language.row) && isStr(reg.language.record) && isStr(reg.language.claim) && Number.isInteger(reg.language.count) && reg.language.count >= 0, 'registry.language');
  need(isObj(reg.none) && isStr(reg.none.row) && isStr(reg.none.record), 'registry.none');
  const qs = isObj(ref.quotes) ? ref.quotes.list : null;
  need(Array.isArray(qs) && qs.length > 0 && qs.every((q) => isObj(q) && isStr(q.id) && isStr(q.url) && isStr(q.quote) && isStr(q.from)
    && ((q.group === 'reference' && isStr(q.row) && isStr(q.element) && isStr(q.claim)) || (q.group === 'records' && isStr(q.record) && isStr(q.key)))), 'reference.quotes.list');
  need(isObj(routes.rows) && Object.keys(routes.rows).length > 0 && Array.isArray(routes.adaptersCommand), 'routes.rows / adaptersCommand');
  for (const [k, r] of Object.entries(isObj(routes.rows) ? routes.rows : {})) need(isObj(r) && Array.isArray(r.load) && Array.isArray(r.forbid) && [...r.load, ...r.forbid].every(strArr), `routes.rows["${k}"]`);
  need(Object.keys(scen).length > 0, 'golden.scenarios');
  need(strArr(golden.degenerate) && golden.degenerate.length > 0, 'golden.degenerate');
  const ap = golden.apiPair;
  need(isObj(ap) && isStr(ap.apiNamed) && isStr(ap.absent) && isStr(ap.forbidden) && isStr(ap.present), 'golden.apiPair');
  for (const [id, s] of Object.entries(scen)) {
    need(isObj(s) && isStr(s.route) && isStr(s.base) && isStr(s.minimal) && Array.isArray(s.evidence) && Array.isArray(s.rubric) && strArr(s.checkedOn), `golden.scenarios["${id}"]`);
    need(isObj(s) && Array.isArray(s.requirements) && s.requirements.length > 0 && s.requirements.every((r) => isObj(r) && isStr(r.id) && Number.isInteger(r.mustMatch) && isStr(r.pattern) && ['new', 'kept'].includes(r.mark) && ['form', 'meaning'].includes(r.tier) && isStr(r.strip) && strArr(r.rubric) && isStr(r.unrecognized)), `golden.scenarios["${id}"].requirements`);
    need(isObj(s) && Array.isArray(s.forbidden) && s.forbidden.every((f) => isObj(f) && isStr(f.id) && Number.isInteger(f.mustNotMatch) && isStr(f.pattern) && ['form', 'meaning'].includes(f.tier) && ['below', 'fenceStart', 'fenceEnd'].includes(f.into) && typeof f.prefix === 'string' && strArr(f.variants) && strArr(f.passes) && f.passes.length > 0 && isStr(f.unrecognized)), `golden.scenarios["${id}"].forbidden`);
  }
  need(Array.isArray(c.trace), 'trace');
  const trace = Array.isArray(c.trace) ? c.trace : [];
  const byTag = new Map(trace.filter(isObj).map((t) => [t.check, t]));
  for (const tag of TAGS) {
    const t = byTag.get(tag);
    if (!t || !isStr(t.set) || !isStr(t.unrecognized)) fail('K10-00', `trace row of ${tag} is missing or has an empty set / unrecognized cell`);
    else if (t.kind !== KINDS[tag]) fail('K10-00', `trace row of ${tag} says kind ${JSON.stringify(t.kind)}, the check is ${KINDS[tag]}`);
  }
  for (const t of trace) if (!isObj(t) || !TAGS.includes(t.check)) fail('K10-00', `trace row for an unknown check: ${JSON.stringify(t)}`);
  if (problems.length) finish();
}

// ------------------------------------------------------------------ inputs
const map = readJson(ref.sectionsMap);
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
const fixtures = readJson(FIXTURES).fixtures;
const fixturesOf = (id) => fixtures.filter((f) => f.id === id);
const fixtureNamed = (id, name) => fixturesOf(id).find((f) => f.name === name);

// ------------------------------------------------------------------ [K10-01]
{
  if (adapters === null) fail('K10-01', `${ref.file} has no "## ${ref.adapters}" section`);
  const sec = (map.sections || []).find((s) => s.heading === ref.adapters) || {};
  const mapRows = isObj(sec.rows) ? sec.rows : {};
  const tableTools = dataRows.map((r) => r.tool);
  for (const t of tableTools) if (!Object.prototype.hasOwnProperty.call(mapRows, t)) fail('K10-01', `Adapters row "${t}" is not a row of "${ref.adapters}" in ${ref.sectionsMap} (remainder)`);
  for (const t of Object.keys(mapRows)) if (!tableTools.includes(t)) fail('K10-01', `${ref.sectionsMap} lists the row "${t}", the Adapters table has none`);
  if (new Set(tableTools).size !== tableTools.length) fail('K10-01', `Adapters table holds a tool twice: ${JSON.stringify(tableTools)}`);
  for (const [tool, row] of Object.entries(ref.rows)) {
    if (mapRows[tool] !== row.owner) fail('K10-01', `${ref.sectionsMap} must give the row "${tool}" to ${row.owner}, got ${JSON.stringify(mapRows[tool])}`);
  }
}

// ------------------------------------------------------------------ [K10-02]
{
  const col = (name) => (header || []).indexOf(name);
  const at = { settings: col(ref.columns.settings), text: col(ref.columns.text) };
  if (!header || at.settings < 0 || at.text < 0) fail('K10-02', `the Adapters table needs the columns "${ref.columns.settings}" and "${ref.columns.text}", header ${JSON.stringify(header)}`);
  for (const [tool, row] of Object.entries(ref.rows)) {
    const data = dataRows.find((r) => r.tool === tool);
    if (!data) { fail('K10-02', `Adapters has no row "${tool}"`); continue; }
    if (!(map.statuses || []).includes(row.status)) fail('K10-02', `contract status of the row "${tool}" is ${JSON.stringify(row.status)}, not a status of ${ref.sectionsMap}`);
    const tags = statusTags(data.line, map.statuses || []);
    if (tags.length !== 1 || !new RegExp(`^\\[${esc(row.status)}\\b`).test(tags[0] || '')) fail('K10-02', `Adapters row "${tool}" must carry exactly one status, [${row.status}] (contract, AC-10), found ${JSON.stringify(tags)}`);
    for (const kind of ['settings', 'text']) {
      const cell = at[kind] >= 0 ? data.cells[at[kind]] || '' : '';
      for (const el of row.cells[kind]) {
        if (!new RegExp(el.rx, 'i').test(cell)) fail('K10-02', `Adapters row "${tool}", column "${ref.columns[kind]}" lacks ${el.id} (/${el.rx}/; ${el.from}): ${cell.slice(0, 160)}`);
      }
    }
    for (const d of ref.decisions.filter((x) => x.row === tool)) {
      if (new RegExp(d.rx, 'i').test(data.line)) fail('K10-02', `Adapters row "${tool}" holds ${d.id} (/${d.rx}/), an adapter decision, not a vendor fact: it goes to its own line with [${d.status}] and a decision row in docs/sources.md (AC-10), not under [${row.status}]`);
    }
  }
}

// ------------------------------------------------------------------ [K10-03]
{
  for (const line of ref.keep) if (!adapterLines.includes(line)) fail('K10-03', `"## ${ref.adapters}" must keep the line: ${line}`);
  if (!adapterLines.includes(ref.noAdapter.line)) fail('K10-03', `"## ${ref.adapters}" must hold the no-adapter rule as a line of its own: ${ref.noAdapter.line}`);
  for (const d of ref.decisions) if (!adapterLines.includes(d.line)) fail('K10-03', `"## ${ref.adapters}" must hold the decision ${d.id} as a line of its own: ${d.line}`);
  if (adapterLines.some((l) => l.includes(ref.noAdapter.stub))) fail('K10-03', `"## ${ref.adapters}" still holds the K3 stub: ${ref.noAdapter.stub}`);
}

// ------------------------------------------------------------------ [K10-04]
{
  const na = ref.noAdapter;
  const tags = statusTags(na.line, map.statuses || []);
  if (tags.length !== 1 || !new RegExp(`^\\[${esc(na.status)}\\b`).test(tags[0] || '')) fail('K10-04', `the no-adapter rule carries exactly one status [${na.status}], found ${JSON.stringify(tags)}`);
  for (const tool of na.tools) {
    if (!new RegExp(`(?<![\\w.-])${esc(tool)}(?![\\w-])`).test(na.line)) fail('K10-04', `the no-adapter rule must name ${tool} (AC-7)`);
    if (!(map.tools || []).includes(tool)) fail('K10-04', `${tool} is not in the tools dictionary of ${ref.sectionsMap}`);
  }
  for (const d of ref.decisions) {
    const dt = statusTags(d.line, map.statuses || []);
    if (dt.length !== 1 || !new RegExp(`^\\[${esc(d.status)}\\b`).test(dt[0] || '')) fail('K10-04', `the decision ${d.id} carries exactly one status [${d.status}], found ${JSON.stringify(dt)}`);
    if (d.status === 'doc') fail('K10-04', `the decision ${d.id} is a decision, not a vendor fact: its status cannot be doc`);
    if (!new RegExp(`(?<![\\w.-])${esc(d.row)}(?![\\w-])`).test(d.line)) fail('K10-04', `the decision ${d.id} must name its tool ${d.row}`);
    if (!new RegExp(d.rx, 'i').test(d.line)) fail('K10-04', `the decision ${d.id} must hold its element /${d.rx}/`);
    if (!(map.tools || []).includes(d.row)) fail('K10-04', `${d.row} is not in the tools dictionary of ${ref.sectionsMap}`);
    if (!Object.prototype.hasOwnProperty.call(ref.rows, d.row)) fail('K10-04', `the decision ${d.id} names ${d.row}, not a K10 row of the contract`);
  }
}

// ------------------------------------------------------------------ [K10-05]
{
  const dir = path.join(ROOT, reg.factsDir);
  const records = [];
  for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.json') && !['index.json', 'schema.json'].includes(n)).sort()) {
    const shard = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
    for (const r of shard.records || []) records.push({ ...r, shard: name });
  }
  const keyOf = (r) => `${r.id || ''} ${r.surface || ''}`;
  const langRx = new RegExp(reg.language.record, 'i');
  const claimRx = new RegExp(reg.language.claim, 'i');
  const lang = records.filter((r) => langRx.test(keyOf(r)) && (r.claims || []).some((cl) => claimRx.test(JSON.stringify(cl))));
  if (lang.length !== reg.language.count) fail('K10-05', `expected ${reg.language.count} registry record(s) with /${reg.language.record}/ in id or surface and a claim with /${reg.language.claim}/ (AC-7: Gemini in Slides, the language fact), found ${lang.length}: ${lang.map((r) => r.id).join(', ')}`);
  const noneRx = new RegExp(reg.none.record, 'i');
  for (const r of records.filter((x) => noneRx.test(keyOf(x)))) fail('K10-05', `${reg.none.row} is \`none (evergreen-only)\` (AC-7), but ${r.shard} holds the record ${r.id} (remainder)`);
  const row = dataRows.find((d) => d.tool === reg.language.row);
  const urls = row ? [...row.line.matchAll(/\[doc\b[^\]]*?(https?:\/\/[^\s\]]+)/g)].map((m) => m[1].replace(/[.,;)]+$/, '')) : [];
  if (!row) fail('K10-05', `Adapters has no row "${reg.language.row}" to bind the language fact to`);
  else if (ref.rows[reg.language.row] && ref.rows[reg.language.row].status === 'doc' && lang.length && !lang.some((r) => (r.source || []).some((s) => urls.includes(s.url)))) fail('K10-05', `the [doc] URL of "${reg.language.row}" (${urls.join(', ') || 'none'}) is a source of no language record`);
  const evDir = path.join(ROOT, reg.evidenceDir);
  for (const r of lang) {
    let quoted = false;
    for (const name of fs.readdirSync(evDir).filter((n) => n.endsWith('.json'))) {
      const ev = JSON.parse(fs.readFileSync(path.join(evDir, name), 'utf8'));
      for (const quotes of Object.values((ev.records || {})[r.id] || {})) if ((quotes || []).some((q) => claimRx.test(q))) quoted = true;
    }
    if (!quoted) fail('K10-05', `no quote with /${reg.language.claim}/ is stored under ${r.id} in ${reg.evidenceDir}/*.json`);
  }
}

// ------------------------------------------------------------------ [K10-06]
{
  const rt = readJson(ROUTES).routes || {};
  const expected = (readJson(LIVE).expectedLoads) || {};
  for (const [name, r] of Object.entries(routes.rows)) {
    const have = rt[name];
    if (!have) { fail('K10-06', `${ROUTES} has no route ${name}`); continue; }
    if (!same(have.load || [], r.load)) fail('K10-06', `${ROUTES} ${name}.load must be ${JSON.stringify(r.load)}, got ${JSON.stringify(have.load)}`);
    if (!same(have.forbid || [], r.forbid)) fail('K10-06', `${ROUTES} ${name}.forbid must be ${JSON.stringify(r.forbid)}, got ${JSON.stringify(have.forbid || [])}`);
    if (!r.load.some((cmd) => same(cmd, routes.adaptersCommand))) fail('K10-06', `route ${name} must load ${label(routes.adaptersCommand)} (#65: the reference section of the adapter)`);
    const ex = expected[name];
    if (!ex || !same(ex.load, r.load.map(label)) || !same(ex.forbid, r.forbid.map(label))) fail('K10-06', `${LIVE} expectedLoads.${name} must be ${JSON.stringify({ load: r.load.map(label), forbid: r.forbid.map(label) })}, got ${JSON.stringify(ex)}`);
  }
  for (const [id, s] of Object.entries(scen)) {
    const sc = scenarioList.find((x) => x.id === id);
    if (sc && sc.route !== s.route) fail('K10-06', `${id} must run on route ${s.route}, got ${sc.route}`);
    if (!Object.prototype.hasOwnProperty.call(routes.rows, s.route)) fail('K10-06', `${id}: route ${s.route} is not a K10 route of the contract`);
  }
}

// ------------------------------------------------------------------ [K10-07]
const ownScenarios = {};
{
  for (const [id, s] of Object.entries(scen)) {
    const sc = scenarioList.find((x) => x.id === id);
    if (!sc) { fail('K10-07', `${SCENARIOS} has no scenario ${id}`); continue; }
    ownScenarios[id] = sc;
    for (const e of validateScenarios([sc])) fail('K10-07', `${id}: ${e}`);
    if (!(sc.ac || []).includes('AC-7')) fail('K10-07', `${id}: ac must hold AC-7`);
    const want = { mustMatch: [], mustNotMatch: [] };
    for (const r of s.requirements) want.mustMatch[r.mustMatch] = r.pattern;
    for (const f of s.forbidden) want.mustNotMatch[f.mustNotMatch] = f.pattern;
    for (const field of ['mustMatch', 'mustNotMatch']) {
      const have = sc[field] || [];
      have.forEach((p, i) => { if (want[field][i] !== p) fail('K10-07', `${id}: ${field}[${i}] is not the contract's (${want[field][i] === undefined ? 'remainder: no contract row' : 'text differs'})`); });
      want[field].forEach((p, i) => { if (have[i] !== p) fail('K10-07', `${id}: contract ${field}[${i}] is not in the scenario`); });
    }
    const tier = { mustMatch: s.requirements.slice().sort((a, b) => a.mustMatch - b.mustMatch).map((r) => r.tier), mustNotMatch: s.forbidden.slice().sort((a, b) => a.mustNotMatch - b.mustNotMatch).map((f) => f.tier) };
    if (!same(sc.tier, tier)) fail('K10-07', `${id}: tier must be ${JSON.stringify(tier)}, got ${JSON.stringify(sc.tier)}`);
    if (!same(sc.evidence || [], s.evidence)) fail('K10-07', `${id}: evidence must be ${JSON.stringify(s.evidence)}, got ${JSON.stringify(sc.evidence || [])}`);
    const live = fixturesOf(id).some((f) => f.source === 'live' && f.expectedPass === true);
    const ev = new Set(s.evidence.map((e) => e.mustMatch));
    for (const r of s.requirements) if (r.tier === 'form' && isWordList(r.pattern)) fail('K10-07', `${id}: requirement ${r.id} is form, but the pattern is a list of wordings — meaning even with evidence: request or a live base (docs/PROCESS.md, section 7)`);
    for (const f of s.forbidden) if (f.tier === 'form' && isWordList(f.pattern)) fail('K10-07', `${id}: forbidden ${f.id} is form, but the pattern is a list of wordings — meaning even with a live base (docs/PROCESS.md, section 7)`);
    if (!live) {
      for (const r of s.requirements) if (r.tier === 'form' && !ev.has(r.mustMatch)) fail('K10-07', `${id}: requirement ${r.id} is form without a live base and without evidence: request (0003 п.8)`);
      for (const f of s.forbidden) if (f.tier === 'form') fail('K10-07', `${id}: forbidden ${f.id} is form without a live base (0003 п.8)`);
    }
  }
}

// ------------------------------------------------------------------ [K10-08]
{
  for (const [id, s] of Object.entries(scen)) {
    const sc = ownScenarios[id];
    if (!sc) continue;
    const minimal = fixtureNamed(id, s.minimal);
    const base = fixtureNamed(id, s.base);
    if (!minimal || minimal.expectedPass !== true || minimal.minimal !== true) { fail('K10-08', `${id}: the minimal sample "${s.minimal}" is missing or not a passing minimal fixture`); continue; }
    if (evaluateScenario(sc, minimal.output).length) fail('K10-08', `${id}: the minimal sample does not pass the scenario`);
    if (!base || base.expectedPass !== false) fail('K10-08', `${id}: the base sample "${s.base}" is missing or not expectedPass:false`);
    for (const r of s.requirements) {
      const without = minimal.output.replace(new RegExp(r.strip, 'g'), r.with || '');
      if (without === minimal.output) { fail('K10-08', `${id}: strip of ${r.id} removes nothing from the minimal sample`); continue; }
      if (!evaluateScenario({ id, mustMatch: [r.pattern] }, without).length) fail('K10-08', `${id}: requirement ${r.id} does not fail on the minimal sample without it`);
      if (!evaluateScenario(sc, without).length) fail('K10-08', `${id}: the scenario passes the minimal sample without ${r.id}`);
      if (base) {
        const onBase = evaluateScenario({ id, mustMatch: [r.pattern] }, base.output).length > 0;
        if (r.mark === 'new' && !onBase) fail('K10-08', `${id}: requirement ${r.id} is new but passes on the base sample`);
        if (r.mark === 'kept' && onBase) fail('K10-08', `${id}: requirement ${r.id} is kept but fails on the base sample`);
      }
    }
  }
}

// ------------------------------------------------------------------ [K10-09]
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
      if (f.variants.length < 4 || new Set(f.variants).size !== f.variants.length) fail('K10-09', `${id}: forbidden ${f.id} needs at least 4 pairwise distinct variants`);
      // Formatting axes (0003 п.4): emphasis × list or quote prefix; the position is the
      // contract's `into` (a pattern bound to the fence is checked where it applies).
      for (const v of f.variants) {
        for (const [open, close] of DECOR) {
          const shown = `${open}${f.prefix}${v}${close}`;
          const text = insert(minimal.output, f.into, shown);
          if (!evaluateScenario({ id, mustNotMatch: [f.pattern] }, text).length) fail('K10-09', `${id}: forbidden ${f.id} lets the variant through: ${shown}`);
          if (!evaluateScenario(sc, text).length) fail('K10-09', `${id}: the scenario passes with the forbidden variant: ${shown}`);
        }
      }
      for (const v of f.passes) {
        const text = insert(minimal.output, f.into, `${f.prefix}${v}`);
        if (evaluateScenario({ id, mustNotMatch: [f.pattern] }, text).length) fail('K10-09', `${id}: forbidden ${f.id} catches the control: ${v}`);
      }
    }
  }
}

// ------------------------------------------------------------------ [K10-10]
{
  for (const [id, sc] of Object.entries(ownScenarios)) {
    // The request echoed above an empty prompt block, next to the minimal sample's own
    // lines (What you'll get, the two-step fork after the K7 merge): those lines
    // alone must not carry the answer. Only for decks that carry AC-5 (the lines
    // around the block); deck-gamma-restyle answers in the note by design.
    const minimal = (sc.ac || []).includes('AC-5') ? fixtureNamed(id, scen[id].minimal) : null;
    const echoed = minimal ? minimal.output.replace(/```[^\n]*\n[\s\S]*?```/, () => `${sc.request || ''}\n\n\`\`\`\n\`\`\``) : null;
    for (const d of [...golden.degenerate, sc.request || '', ...(echoed ? [echoed] : [])]) {
      if (!evaluateScenario(sc, d).length) fail('K10-10', `${id}: a degenerate answer passes: ${JSON.stringify(d.slice(0, 60))}`);
    }
  }
}

// ------------------------------------------------------------------ [K10-11]
{
  for (const [id, s] of Object.entries(scen)) {
    const sc = ownScenarios[id];
    if (!sc) continue;
    if (!same(sc.rubric || [], s.rubric)) fail('K10-11', `${id}: rubric must be the pinned copy of the contract`);
    const passing = fixturesOf(id).filter((f) => f.expectedPass === true).map((f) => f.name).sort();
    const read = s.checkedOn.slice().sort();
    for (const n of passing) if (!read.includes(n)) fail('K10-11', `${id}: the rubric items were not read against the passing sample "${n}" (checkedOn, 0003 п.11)`);
    for (const n of read) if (!passing.includes(n)) fail('K10-11', `${id}: checkedOn names "${n}", which is not a passing sample of the scenario`);
  }
}

// ------------------------------------------------------------------ [K10-12]
{
  const ap = golden.apiPair;
  const absent = scenarioList.find((x) => x.id === ap.absent);
  const present = scenarioList.find((x) => x.id === ap.present);
  const named = new RegExp(ap.apiNamed, 'i');
  const forbid = ((scen[ap.absent] || {}).forbidden || []).find((f) => f.id === ap.forbidden);
  if (!absent || !present || !forbid) fail('K10-12', `apiPair: scenario ${ap.absent}, ${ap.present} or forbidden ${ap.forbidden} is missing`);
  else {
    if (named.test(absent.request || '')) fail('K10-12', `${ap.absent} must not name the API (its request matches /${ap.apiNamed}/)`);
    if (!named.test(present.request || '')) fail('K10-12', `${ap.present} must name the API (its request does not match /${ap.apiNamed}/)`);
    const ok = fixturesOf(ap.present).filter((f) => f.expectedPass === true)
      .filter((f) => evaluateScenario({ id: ap.present, mustNotMatch: [forbid.pattern] }, f.output).length > 0)
      .filter((f) => !evaluateScenario(present, f.output).length);
    if (!ok.length) fail('K10-12', `no passing sample of ${ap.present} carries an API field that ${ap.absent} forbids: the forbid is not shown to be conditional on the named API`);
  }
}

// ------------------------------------------------------------------ [K10-13]
{
  const evDir = path.join(ROOT, reg.evidenceDir);
  const evidence = fs.readdirSync(evDir).filter((n) => n.endsWith('.json')).map((n) => ({ name: n, data: JSON.parse(fs.readFileSync(path.join(evDir, n), 'utf8')) }));
  const normUrl = (u) => u.replace(/\/$/, '');
  const storedUnder = (group, id, url, quote) => evidence.some((e) => Object.entries(((e.data || {})[group] || {})[id] || {})
    .some(([u, list]) => normUrl(u) === normUrl(url) && Array.isArray(list) && list.some((x) => typeof x === 'string' && normalize(x) === normalize(quote))));
  const src = read('docs/sources.md').split('\n');
  const head = src.findIndex((l) => /^\|\s*Claim \(section\)\s*\|/.test(l));
  const claimRows = [];
  for (let i = head + 2; head >= 0 && i < src.length && /^\|/.test(src[i]); i++) {
    const cells = src[i].split(/(?<!\\)\|/).slice(1, -1).map((x) => x.trim().replace(/\\\|/g, '|'));
    const cl = (cells[0] || '').match(/^(.+?)\s*\(([^()]+)\)$/) || [];
    const ev = (cells[1] || '').match(/^(\S+?),\s*(https?:\/\/\S+)$/) || [];
    claimRows.push({ fragment: cl[1] || '', section: (cl[2] || '').trim(), id: ev[1], url: ev[2] ? normUrl(ev[2]) : '', quote: normalize(cells[2] || '') });
  }
  const factsDir = path.join(ROOT, reg.factsDir);
  const recordById = new Map();
  for (const name of fs.readdirSync(factsDir).filter((n) => n.endsWith('.json') && !['index.json', 'schema.json'].includes(n))) {
    for (const r of JSON.parse(fs.readFileSync(path.join(factsDir, name), 'utf8')).records || []) recordById.set(r.id, r);
  }
  for (const q of ref.quotes.list) {
    const id = q.group === 'reference' ? q.claim : q.record;
    if (!storedUnder(q.group, id, q.url, q.quote)) fail('K10-13', `${q.id}: the quote is not stored under ${q.group}["${id}"]["${q.url}"] in ${reg.evidenceDir}/*.json (${q.from}): ${q.quote}`);
    if (q.group === 'records') {
      const r = recordById.get(q.record);
      if (!r) fail('K10-13', `${q.id}: no registry record ${q.record}`);
      else if (!(r.source || []).some((s) => normUrl(s.url) === normUrl(q.url) && (s.supports || []).includes(`claims.${q.key}`))) fail('K10-13', `${q.id}: source[] of ${q.record} has no ${q.url} supporting claims.${q.key}`);
      continue;
    }
    const data = dataRows.find((r) => r.tool === q.row);
    const el = ((ref.rows[q.row] || {}).cells ? [...ref.rows[q.row].cells.settings, ...ref.rows[q.row].cells.text] : []).find((e) => e.id === q.element);
    if (!data || !el) { fail('K10-13', `${q.id}: no Adapters row "${q.row}" or no contract element ${q.element}`); continue; }
    const tagUrls = [...data.line.matchAll(/\[doc\b([^\]]*)\]/g)].flatMap((m) => [...m[1].matchAll(/https?:\/\/[^\s\]]+/g)].map((u) => normUrl(u[0])));
    if (!tagUrls.includes(normUrl(q.url))) fail('K10-13', `${q.id}: the [doc] tag of "${q.row}" does not cite ${q.url}`);
    const bound = claimRows.filter((r) => r.section === ref.adapters && r.id === q.claim && r.url === normUrl(q.url) && r.quote === normalize(q.quote));
    if (!bound.length) fail('K10-13', `${q.id}: docs/sources.md has no claim row "<fragment> (${ref.adapters}) | ${q.claim}, ${q.url} | ${q.quote}"`);
    else if (!bound.some((r) => data.line.includes(r.fragment) && new RegExp(el.rx, 'i').test(r.fragment))) fail('K10-13', `${q.id}: the claim row of the quote binds no fragment of "${q.row}" that holds ${q.element} (/${el.rx}/)`);
  }
}

finish();
