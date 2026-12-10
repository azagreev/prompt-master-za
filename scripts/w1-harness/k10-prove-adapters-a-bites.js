#!/usr/bin/env node
'use strict';

// K10 `adapters-a` (docs/specs/0003, строка K10; пути CJ-05, CJ-06, CJ-10; 0002 AC-7,
// AC-10; #65) — prove that the K10 tests bite.
//
// It never writes inside the repository: it copies the tree into an OS temp
// directory and runs the checks there (the scripts resolve their repo root from
// __dirname). It reads no git history and writes no placeholder text (#117: a probe
// states the state of the tree, not a snapshot of it).
//
//   1. BEFORE  — an explicit copy of the tree without K10: the K10 rows of the Adapters
//                table (reference.rows of tests/contract/adapters-a.json) and the decision
//                lines (reference.decisions) taken out, the no-adapter rule turned back into
//                the K3 stub, the registry records of the language fact taken out. There
//                scripts/test-adapters-a.js is red on exactly MAIN_RED. The construction
//                works the same on a tree with or without the executor's code.
//   2. AFTER   — the tree itself: test-adapters-a.js green, test-contracts.js holds no
//                PRS-17/18/19 line about a K10 line, test-golden-regex.js and
//                test-registry-sources.js green. A red AFTER is a FAILURE and stops the
//                run: the mutations need the real rows.
//   3. MUTATE  — each "must fail" case damages one thing of the REAL text (a row cell found
//                by the contract's element regex, a [doc] tag, a claim row of docs/sources.md,
//                a quote of docs/registry-evidence, a registry record, a line of
//                scripts/check-registry-sources.js); the named check must fail with its own
//                tag. A mutation that cannot be applied (the anchor is not in the tree, or
//                the edit leaves the element in place) is a FAILURE, never a skip.
//                probe: 'remainder' marks a mutation that adds an element the contract
//                list does not hold (0003 п.2).
//                Round 4: K10-13 (the quotes the orchestrator pinned), PRS-18 D3 by words
//                (scripts/test-contracts.js + tests/contract/claim-words.json) and the reference
//                group of check-registry-sources.js: there a code mutation silences every
//                errors.push line that carries a contract message, or drops a call of
//                checkReference( / checkReferenceQuotes( (adapters-a.json, registrySources).
//   4. META    — every check the contract's trace marks as a list check has at least one
//                remainder probe here; the meta check is proven on a copy of the list
//                without the probes (shared: scripts/w1-harness/lib/remainder-meta.js).
//
// Offline: no network, no model calls, no Claude CLI.
//   node scripts/w1-harness/k10-prove-adapters-a-bites.js

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { remainderMeta } = require('./lib/remainder-meta');
const { createSandbox } = require('./lib/sandbox');

const ROOT = path.resolve(__dirname, '..', '..');
const SKILL = 'plugins/prompt-master/skills/prompt-master';
const PRES = `${SKILL}/references/presentations.md`;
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
const RS_CODE = 'scripts/check-registry-sources.js';
const RS_TEST = 'scripts/test-registry-sources.js';
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', '.idea', '.vs']);
const MAIN_RED = ['K10-01', 'K10-02', 'K10-03', 'K10-05', 'K10-13'];
const WORDS = 'tests/contract/claim-words.json';
const ALWAYS = '[\\s\\S]';
const NEVER = '(?!)';
const KW = 'deck-gamma-keep-wording';
const RS = 'deck-gamma-restyle';
const CP = 'deck-copilot-powerpoint';
const GM = 'deck-gemini-onboarding';
const COPILOT = 'Copilot in PowerPoint';
const GEMINI = 'Gemini in Slides';
const GAMMA = 'Gamma app';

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
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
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
function run(dir, script, args = []) {
  const r = spawnSync(process.execPath, [script, ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, NO_LIVE_MODEL_CALLS: '1' }, timeout: 180000 });
  return { code: r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
}
const tagsOf = (out) => [...new Set([...out.matchAll(/FAIL \[(K10-\d\d)\]/g)].map((m) => m[1]))].sort();

// ------------------------------------------------------------------ the real text, read through the contract
const contractOf = (dir) => rdJson(dir, CONTRACT);
const rowLine = (text, tool) => text.split('\n').find((l) => l.startsWith(`| ${tool} |`));
function headerAt(text, column) {
  const header = text.split('\n').find((l) => /^\| Tool \|/.test(l));
  if (!header) throw new Error('no Adapters header');
  const i = header.split('|').slice(1, -1).map((x) => x.trim()).indexOf(column);
  if (i < 0) throw new Error(`no column ${column}`);
  return i + 1; // index in line.split('|')
}
const docTag = (line) => { const m = line.match(/\[doc\b[^\]]*\]/); if (!m) throw new Error(`no [doc] tag in ${line.slice(0, 60)}`); return m[0]; };
// Edit one cell of a real row; the edit must change the cell.
function cellEdit(dir, tool, kind, fn) {
  const c = contractOf(dir);
  edit(dir, PRES, (t) => {
    const line = rowLine(t, tool);
    if (!line) throw new Error(`no row ${tool}`);
    const parts = line.split('|');
    const at = headerAt(t, c.reference.columns[kind]);
    const next = fn(parts[at], c);
    if (next === parts[at]) throw new Error(`${tool} ${kind}: the cell did not change`);
    parts[at] = next;
    return replaceOnce(t, line, parts.join('|'));
  });
}
// Drop every match of a contract element from its cell; the element must be gone afterwards.
const dropElement = (tool, kind, id) => (dir) => cellEdit(dir, tool, kind, (cell, c) => {
  const el = c.reference.rows[tool].cells[kind].find((e) => e.id === id);
  if (!el) throw new Error(`no element ${id}`);
  const rx = new RegExp(el.rx, 'gi');
  if (!rx.test(cell)) throw new Error(`${id} is not in the real cell`);
  const next = cell.replace(new RegExp(el.rx, 'gi'), ' ');
  if (new RegExp(el.rx, 'i').test(next)) throw new Error(`${id} still matches after the drop`);
  return next;
});
// Move the match of an element to the other column of the same row.
const moveElement = (tool, from, to, id) => (dir) => {
  const c = contractOf(dir);
  const el = c.reference.rows[tool].cells[from].find((e) => e.id === id);
  if (!el) throw new Error(`no element ${id}`);
  let moved = '';
  cellEdit(dir, tool, from, (cell) => { const m = cell.match(new RegExp(el.rx, 'i')); if (!m) throw new Error(`${id} is not in the real cell`); moved = m[0]; return cell.replace(new RegExp(el.rx, 'gi'), ' '); });
  cellEdit(dir, tool, to, (cell) => `${cell.trimEnd()}; ${moved} `);
};
const rowTagEdit = (tool, fn) => (dir) => edit(dir, PRES, (t) => {
  const line = rowLine(t, tool);
  if (!line) throw new Error(`no row ${tool}`);
  return replaceOnce(t, line, replaceOnce(line, docTag(line), fn(docTag(line), t)));
});
// Records of the language fact, by the contract's regexes, in every shard.
function languageRecords(dir) {
  const c = contractOf(dir);
  const factsDir = path.join(dir, c.registry.factsDir);
  const recRx = new RegExp(c.registry.language.record, 'i');
  const claimRx = new RegExp(c.registry.language.claim, 'i');
  const out = [];
  for (const name of fs.readdirSync(factsDir).filter((n) => n.endsWith('.json') && !['index.json', 'schema.json'].includes(n))) {
    const shard = JSON.parse(fs.readFileSync(path.join(factsDir, name), 'utf8'));
    for (const r of shard.records || []) if (recRx.test(`${r.id || ''} ${r.surface || ''}`) && (r.claims || []).some((cl) => claimRx.test(JSON.stringify(cl)))) out.push({ rel: `${c.registry.factsDir}/${name}`, id: r.id });
  }
  return out;
}
const evidenceFiles = (dir) => { const c = contractOf(dir); return fs.readdirSync(path.join(dir, c.registry.evidenceDir)).filter((n) => n.endsWith('.json')).map((n) => `${c.registry.evidenceDir}/${n}`); };
// Claim-table rows of docs/sources.md (the parse of PRS-18 D1, kept to what the probes need).
function claimRows(dir) {
  const map = rdJson(dir, MAP);
  const lines = rd(dir, SOURCES).split('\n');
  const at = lines.findIndex((l) => /^\|\s*Claim \(section\)\s*\|/.test(l));
  if (at < 0) throw new Error('no claim table');
  const rows = [];
  for (let i = at + 2; i < lines.length && /^\|/.test(lines[i]); i++) {
    const cells = lines[i].split(/(?<!\\)\|/).slice(1, -1).map((x) => x.trim().replace(/\\\|/g, '|'));
    const claim = (cells[0] || '').match(/^(.+?)\s*\(([^()]+)\)$/) || [];
    const ev = (cells[1] || '').match(/^(\S+?),\s*(https?:\/\/\S+)$/) || [];
    rows.push({ line: lines[i], fragment: claim[1] || '', decision: cells[1] === map.decision, id: ev[1], url: ev[2], quote: cells[2] });
  }
  return rows;
}
const dropClaimRows = (pick, what) => (dir) => {
  const rows = claimRows(dir).filter((r) => pick(r, dir));
  if (!rows.length) throw new Error(`no claim row for ${what}`);
  edit(dir, SOURCES, (t) => rows.reduce((acc, r) => replaceOnce(acc, `${r.line}\n`, ''), t));
};

// ------------------------------------------------------------------ BEFORE: the tree without K10
function stripK10(dir) {
  const c = contractOf(dir);
  const t = rd(dir, PRES);
  const tools = Object.keys(c.reference.rows);
  const decisionLines = c.reference.decisions.map((d) => d.line);
  let next = t.split('\n').filter((l) => !tools.some((tool) => l.startsWith(`| ${tool} |`)) && !decisionLines.includes(l.trim())).join('\n');
  next = next.replace(/\n{3,}/g, '\n\n');
  if (next.includes(c.reference.noAdapter.line)) next = next.replace(c.reference.noAdapter.line, c.reference.noAdapter.stub);
  if (next !== t) wr(dir, PRES, next);
  for (const r of languageRecords(dir)) editJson(dir, r.rel, (o) => { o.records = o.records.filter((x) => x.id !== r.id); });
}

// ------------------------------------------------------------------ mutations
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
// A pinned line edited in the reference and in the contract together.
function bothLine(get, set, fn) {
  return (dir) => {
    const c = contractOf(dir);
    const line = get(c);
    const next = fn(line);
    if (next === line) throw new Error('the line did not change');
    edit(dir, PRES, (t) => replaceOnce(t, line, next));
    editJson(dir, CONTRACT, (o) => set(o, next));
  };
}
const decision = (c, id) => { const d = c.reference.decisions.find((x) => x.id === id); if (!d) throw new Error(`no decision ${id}`); return d; };
// A check on the output of scripts/test-registry-sources.js also names the one case it
// needs (`only`, the FAIL line without its prefix, or given): the mutation runs that
// case alone (--only) instead of all of them.
const outHas = (rx, only = rx.source.replace(/^FAIL /, '^')) => Object.assign((out) => rx.test(out), { only });

// Code mutations that do not depend on how the executor arranged the code (the
// contract of scripts/check-registry-sources.js is its messages and names; see
// tests/contract/adapters-a.json, registrySources): every line that pushes an
// error with the message is silenced; a call of a function is replaced.
const rsSilence = (message) => (dir) => edit(dir, RS_CODE, (t) => {
  let n = 0;
  const next = t.split('\n').map((l) => (l.includes(message) && l.includes('errors.push(') ? (n += 1, l.split('errors.push(').join('void (')) : l)).join('\n');
  if (!n) throw new Error(`no line pushes an error with "${message}"`);
  return next;
});
function rsCallSites(name) {
  const t = rd(ROOT, RS_CODE);
  const rx = new RegExp(`(?<!function )\\b${name}\\(`, 'g');
  return [...t.matchAll(rx)].map((m) => m.index);
}
const rsDropCall = (name, at, to) => (dir) => edit(dir, RS_CODE, (t) => {
  const rx = new RegExp(`(?<!function )\\b${name}\\(`, 'g');
  const sites = [...t.matchAll(rx)].map((m) => m.index);
  if (sites.length <= at) throw new Error(`no call ${at + 1} of ${name}`);
  return t.slice(0, sites[at]) + to + t.slice(sites[at] + name.length + 1);
});
// Replace the one line of checkReferenceOnly that holds `needle` (the line, not its exact text, is the contract).
const rsLine = (needle, to, fn = 'checkReferenceOnly') => (dir) => edit(dir, RS_CODE, (t) => {
  const start = t.indexOf(`function ${fn}(`);
  if (start < 0) throw new Error(`no function ${fn}`);
  const end = t.indexOf('\nfunction ', start + 1);
  const body = t.slice(start, end < 0 ? t.length : end);
  const lines = body.split('\n');
  const hits = lines.filter((l) => l.includes(needle));
  if (hits.length !== 1) throw new Error(`${fn}: ${hits.length} lines hold ${needle}`);
  const next = lines.map((l) => (l.includes(needle) ? to : l)).filter((l, i) => !(to === '' && lines[i].includes(needle))).join('\n');
  return t.slice(0, start) + next + t.slice(start + body.length);
});
const rsHeader = (dir) => edit(dir, RS_CODE, (t) => {
  const end = t.indexOf("'use strict'");
  const head = t.slice(0, end);
  if (!/\breference\b/.test(head)) throw new Error('the header does not mention reference');
  return head.replace(/\breference\b/g, 'r3ference') + t.slice(end);
});
// The pinned quotes (reference.quotes.list) and their claim rows in the real tree.
const pinned = (dir, id) => { const q = contractOf(dir).reference.quotes.list.find((x) => x.id === id); if (!q) throw new Error(`no pinned quote ${id}`); return q; };
const pinnedRows = (dir, q) => { const { normalize } = require(path.join(dir, RS_CODE)); return claimRows(dir).filter((r) => !r.decision && r.id === (q.claim || q.record) && r.quote && normalize(r.quote) === normalize(q.quote)); };
const dropStoredQuote = (id) => (dir) => {
  const q = pinned(dir, id);
  const { normalize } = require(path.join(dir, RS_CODE));
  let hit = false;
  for (const f of evidenceFiles(dir)) {
    const o = rdJson(dir, f);
    const urls = ((o[q.group] || {})[q.claim || q.record]) || {};
    for (const [u, qs] of Object.entries(urls)) if (u === q.url && qs.some((x) => normalize(x) === normalize(q.quote))) hit = f;
  }
  if (!hit) throw new Error(`${id}: the quote is not stored`);
  editJson(dir, hit, (o) => { const g = o[q.group][q.claim || q.record]; g[q.url] = g[q.url].filter((x) => normalize(x) !== normalize(q.quote)); });
};
const dropPinnedRows = (id) => (dir) => { const q = pinned(dir, id); const rows = pinnedRows(dir, q); if (!rows.length) throw new Error(`${id}: no claim row`); edit(dir, SOURCES, (t) => rows.reduce((acc, r) => replaceOnce(acc, `${r.line}\n`, ''), t)); };
// Add a word to a claim: the fragment in the reference line and in every claim row of that claim.
const claimWord = (tool, word) => (dir) => {
  const line = rowLine(rd(dir, PRES), tool);
  const rows = claimRows(dir).filter((r) => !r.decision && r.id && line.includes(r.fragment));
  if (!rows.length) throw new Error(`no claim row of ${tool}`);
  const frag = rows[0].fragment;
  const next = `${frag} ${word}`;
  edit(dir, PRES, (t) => replaceOnce(t, line, line.replace(frag, next)));
  edit(dir, SOURCES, (t) => t.split('\n').map((l) => (claimRows(dir).some((r) => r.line === l && r.fragment === frag) ? l.replace(`| ${frag.replace(/\|/g, '\\|')} (`, `| ${next.replace(/\|/g, '\\|')} (`) : l)).join('\n'));
};
const wordsEdit = (fn) => (dir) => editJson(dir, WORDS, fn);
const paraphrase = (o, word) => { const p = o.paraphrases.find((x) => x.word === word && x.section); if (!p) throw new Error(`no paraphrase of ${word}`); return p; };
const d3 = (rx) => outHas(new RegExp(`\\[PRS-18 D3\\][^\\n]*${rx}`));

// K10-02: one mutation per contract element of each K10 row, generated from the contract (the
// real cell must hold the element; dropping it must make the row red).
function elementMutations() {
  const c = contractOf(ROOT);
  const out = [];
  for (const [tool, row] of Object.entries(c.reference.rows)) {
    for (const kind of ['settings', 'text']) {
      for (const el of row.cells[kind]) out.push({ name: `${tool} row: ${el.id} dropped from "${c.reference.columns[kind]}"`, expect: 'K10-02', apply: dropElement(tool, kind, el.id) });
    }
  }
  return out;
}

const RS_MESSAGES = [
  ['is not a URL', /FAIL reference must fail \((?:shardless|shard) file\): a key that is not a URL/],
  ['needs at least one quote', /FAIL reference must fail \((?:shardless|shard) file\): an empty quote list/],
  ['quotes must be strings', /FAIL reference must fail \((?:shardless|shard) file\): a quote that is not a string/],
  ['must map URL -> [quotes]', /FAIL reference must fail \((?:shardless|shard) file\): a claim that is not URL/],
  ['too short to prove anything', /FAIL reference must fail \((?:shardless|shard) file\): a too-short quote/],
  ['quote longer than', /FAIL reference must fail \((?:shardless|shard) file\): a too-long quote/],
  ['duplicate quote', /FAIL reference must fail \((?:shardless|shard) file\): a duplicate quote/],
  ['invalid JSON', /FAIL (?:reference-only|evidence) must fail: invalid JSON in a (?:shardless|shard) file/],
  ['must be a JSON object', /FAIL evidence must fail: a file that is not a JSON object/],
  ['vendor must be', /FAIL reference-only must fail: vendor differs/],
  ['reference quote missing', /FAIL fetch reference must fail: a reference quote gone/],
];
function rsMutations() {
  const out = RS_MESSAGES.map(([m, rx]) => ({ name: `registry-sources: errors "${m}" silenced`, script: RS_TEST, expect: 'registry-sources', check: outHas(rx), apply: rsSilence(m) }));
  // every call of the structural check of reference (shard file, shardless file): none may go
  const sites = rsCallSites('checkReference');
  if (!sites.length) out.push({ name: 'registry-sources: checkReference( is called nowhere', script: RS_TEST, expect: 'registry-sources', check: () => true, apply: () => { throw new Error('no call of checkReference( in scripts/check-registry-sources.js'); } });
  sites.forEach((_, i) => out.push({ name: `registry-sources: call ${i + 1} of checkReference( dropped`, script: RS_TEST, expect: 'registry-sources', check: outHas(/FAIL reference (?:in a shard file )?must (?:fail|pass)/), apply: rsDropCall('checkReference', i, 'void (') }));
  // --fetch over reference: the traversal gone -> the count guard names the gap
  const fetchSites = rsCallSites('checkReferenceQuotes');
  if (!fetchSites.length) out.push({ name: 'registry-sources: checkReferenceQuotes( is called nowhere', script: RS_TEST, expect: 'registry-sources', check: () => true, apply: () => { throw new Error('no call of checkReferenceQuotes( in scripts/check-registry-sources.js'); } });
  fetchSites.forEach((_, i) => out.push({ name: `registry-sources: call ${i + 1} of checkReferenceQuotes( dropped (the count guard fires)`, script: RS_TEST, expect: 'registry-sources', check: outHas(/FAIL fetch reference must pass[^\n]*quotes in files: 5, checked: 3/, '^fetch reference must pass'), apply: rsDropCall('checkReferenceQuotes', i, '(() => [])(') }));
  return out;
}

const MUTATIONS = [
  // K10-01
  { name: 'Adapters: a table row the map does not hold (Pitch, a copy of the Copilot row)', expect: 'K10-01', probe: 'remainder', apply: (d) => edit(d, PRES, (t) => { const l = rowLine(t, COPILOT); if (!l) throw new Error('no Copilot row'); return replaceOnce(t, l, `${l}\n${l.replace(`| ${COPILOT} |`, '| Pitch |')}`); }) },
  { name: 'map: the K10 row is given to another piece', expect: 'K10-01', apply: (d) => editJson(d, MAP, (o) => { const s = o.sections.find((x) => x.rows && x.rows[COPILOT]); if (!s) throw new Error('no map row'); s.rows[COPILOT] = 'K11'; }) },
  // K10-02
  ...elementMutations(),
  { name: 'Gemini row: the @-files element moved to the settings column', expect: 'K10-02', apply: moveElement(GEMINI, 'text', 'settings', 'at-files') },
  { name: 'Copilot row: the Brand Kit moved to the text column', expect: 'K10-02', apply: moveElement(COPILOT, 'settings', 'text', 'brand-kit') },
  { name: 'Gemini row: the decision «keep Russian names» back under [doc]', expect: 'K10-02', apply: (d) => cellEdit(d, GEMINI, 'text', (cell, c) => { const dc = decision(c, 'russian-names'); const m = dc.line.match(new RegExp(dc.rx, 'i')); if (!m) throw new Error('the decision line lacks its element'); return `${cell.trimEnd()}; keep ${m[0]} as written `; }) },
  { name: 'Copilot row: a second status tag', expect: 'K10-02', apply: rowTagEdit(COPILOT, (tag) => `${tag} [heuristic]`) },
  { name: 'contract: the Gamma app row is design, the row keeps [doc]', expect: 'K10-02', apply: contractEdit((o) => { o.reference.rows[GAMMA].status = 'design'; }) },
  { name: 'contract: a row status outside the statuses of the map', expect: 'K10-02', apply: contractEdit((o) => { o.reference.rows[GEMINI].status = 'unverified'; }) },
  // K10-03
  { name: 'the K3 stub is back', expect: 'K10-03', apply: (d) => { const c = contractOf(d); edit(d, PRES, (t) => replaceOnce(t, c.reference.noAdapter.line, `${c.reference.noAdapter.line}\n\n${c.reference.noAdapter.stub}`)); } },
  { name: 'no-adapter rule cut after the brief (brand and theme to settings lost)', expect: 'K10-03', apply: (d) => { const c = contractOf(d); const l = c.reference.noAdapter.line; const cut = `${l.slice(0, l.indexOf(';'))} [design].`; edit(d, PRES, (t) => replaceOnce(t, l, cut)); } },
  { name: 'a kept line shortened by its second sentence', expect: 'K10-03', apply: (d) => { const k = contractOf(d).reference.keep[0]; const i = k.indexOf('. '); if (i < 0) throw new Error('kept line has one sentence'); edit(d, PRES, (t) => replaceOnce(t, k, `${k.slice(0, i)} [design].`)); } },
  { name: 'the decision line «keep Russian names» removed', expect: 'K10-03', apply: (d) => { const l = decision(contractOf(d), 'russian-names').line; edit(d, PRES, (t) => replaceOnce(t, `${l}\n`, '')); } },
  // K10-04 (text and contract together: the invariant, not the copy, catches it)
  { name: 'no-adapter rule with a second status (text and contract)', expect: 'K10-04', apply: bothLine((c) => c.reference.noAdapter.line, (o, v) => { o.reference.noAdapter.line = v; }, (l) => l.replace(/ \[design\]\.$/, ' [design] [heuristic].')) },
  { name: 'no-adapter rule without Canva (text and contract line)', expect: 'K10-04', apply: bothLine((c) => c.reference.noAdapter.line, (o, v) => { o.reference.noAdapter.line = v; }, (l) => l.replace('Canva, ', '')) },
  { name: 'decision line with a second status (text and contract)', expect: 'K10-04', apply: bothLine((c) => decision(c, 'russian-names').line, (o, v) => { decision(o, 'russian-names').line = v; }, (l) => l.replace(/ \[design\]\.$/, ' [design] [heuristic].')) },
  { name: 'decision line without its tool (text and contract)', expect: 'K10-04', apply: bothLine((c) => decision(c, 'russian-names').line, (o, v) => { decision(o, 'russian-names').line = v; }, (l) => l.replace(new RegExp(esc(GEMINI), 'g'), 'The tool')) },
  { name: 'contract: the decision status is doc (a decision passed off as a vendor fact)', expect: 'K10-04', apply: contractEdit((o) => { decision(o, 'russian-names').status = 'doc'; }) },
  { name: 'contract: the decision status differs from the tag of its line', expect: 'K10-04', apply: contractEdit((o) => { decision(o, 'russian-names').status = 'heuristic'; }) },
  // K10-05
  { name: 'registry: the language record removed', expect: 'K10-05', apply: (d) => { const recs = languageRecords(d); if (!recs.length) throw new Error('no language record in the tree'); for (const r of recs) editJson(d, r.rel, (o) => { o.records = o.records.filter((x) => x.id !== r.id); }); } },
  { name: 'registry: a record for Copilot in PowerPoint', expect: 'K10-05', probe: 'remainder', apply: (d) => { const r = languageRecords(d)[0]; if (!r) throw new Error('no language record in the tree'); editJson(d, r.rel, (o) => { o.records.push({ ...o.records.find((x) => x.id === r.id), id: 'microsoft.copilot-powerpoint.app' }); }); } },
  { name: 'registry: a second language record', expect: 'K10-05', probe: 'remainder', apply: (d) => { const r = languageRecords(d)[0]; if (!r) throw new Error('no language record in the tree'); editJson(d, r.rel, (o) => { o.records.push({ ...o.records.find((x) => x.id === r.id), id: `${r.id}-2` }); }); } },
  { name: 'Gemini row cites the [doc] tag of the Copilot row (not a source of the record)', expect: 'K10-05', apply: rowTagEdit(GEMINI, (tag, t) => docTag(rowLine(t, COPILOT))) },
  { name: 'evidence: no quote of the language record holds English', expect: 'K10-05', apply: (d) => { const recs = languageRecords(d); if (!recs.length) throw new Error('no language record in the tree'); let hit = false; for (const f of evidenceFiles(d)) { const o = rdJson(d, f); let here = false; for (const r of recs) for (const urls of Object.values((o.records || {})[r.id] || {})) if (urls.some((q) => /English/i.test(q))) here = true; hit = hit || here; if (here) editJson(d, f, (x) => { for (const r of recs) for (const [u, qs] of Object.entries((x.records || {})[r.id] || {})) x.records[r.id][u] = qs.map((q) => q.replace(/English/gi, 'one language')); }); } if (!hit) throw new Error('no English quote under the language record'); } },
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
  { name: 'evidence dropped from a scenario', expect: 'K10-07', apply: scenarioEdit(CP, (s) => { delete s.evidence; }) },
  { name: 'word-list requirement with evidence: request back to form (scenario and contract)', expect: 'K10-07', apply: bothRequirement(CP, 'slide-cap', (r) => { r.tier = 'form'; }) },
  { name: 'word-list requirement with evidence: request back to form (restyle, scenario and contract)', expect: 'K10-07', apply: bothRequirement(RS, 'slide-4', (r) => { r.tier = 'form'; }) },
  // K10-08
  { name: 'requirement weakened to always match (scenario and contract)', expect: 'K10-08', apply: bothRequirement(KW, 'card-breaks', (r) => { r.pattern = ALWAYS; }) },
  { name: 'requirement marked kept but fails on the base', expect: 'K10-08', apply: contractEdit((o) => { req(o, CP, 'corporate-template').mark = 'kept'; }) },
  { name: 'strip that removes nothing', expect: 'K10-08', apply: contractEdit((o) => { req(o, RS, 'restyle').strip = 'zzz-never'; }) },
  // K10-09
  { name: 'forbidden weakened to never match (scenario and contract)', expect: 'K10-09', apply: bothForbidden(GM, 'other-surface', (f) => { f.pattern = NEVER; }) },
  { name: 'forbidden: fewer than 4 variants', expect: 'K10-09', apply: contractEdit((o) => { forb(o, KW, 'api-fields').variants.splice(0, 1); }) },
  { name: 'forbidden: line-start form without the list prefix (scenario and contract)', expect: 'K10-09', apply: bothForbidden(RS, 'new-generation', (f) => { const p = f.pattern.replace('(?:[*_#>-]+[ \\t]*)*', ''); if (p === f.pattern) throw new Error('no list prefix in the pattern'); f.pattern = p; }) },
  { name: 'forbidden: the control is caught (pattern catches bare «preserve»)', expect: 'K10-09', apply: bothForbidden(KW, 'api-fields', (f) => { f.pattern = `${f.pattern}|\\bpreserve\\b`; }) },
  // K10-10
  { name: 'the slide cap no longer bound to the fence (the echoed request passes)', expect: 'K10-10', apply: bothRequirement(CP, 'slide-cap', (r) => { const p = r.pattern.replace(/^\^\(\?:\(\?!```\)\[\\s\\S\]\)\*```\[\^\\n\]\*\\n\(\?:\(\?!```\)\[\\s\\S\]\)\*\?/, ''); if (p === r.pattern) throw new Error('slide-cap is not fence-bound'); r.pattern = p; }) },
  // K10-11 moved to the shared check of the scenario rubric items (S4): scripts/test-golden-regex.js, mutations in scripts/w1-harness/k3-prove-presentations-bite.js
  // K10-12
  { name: 'keep-wording request names the API', expect: 'K10-12', apply: scenarioEdit(KW, (s) => { const r = s.request.replace('в гамме', 'через Gamma API'); if (r === s.request) throw new Error('anchor «в гамме» not in the request'); s.request = r; }) },
  { name: 'pair: the present scenario names no API', expect: 'K10-12', apply: contractEdit((o) => { o.golden.apiPair.present = 'deck-sales-report-read'; }) },
  { name: 'pair: the forbid of absent matches no sample of present', expect: 'K10-12', apply: bothForbidden(KW, 'api-fields', (f) => { f.pattern = '\\bexportAs\\b'; f.variants = ['exportAs: pdf', '"exportAs": "pptx"', '`exportAs`', 'exportAs=pdf']; }) },
  // reuse of the AC-10 guard (PRS-18 / PRS-19 of scripts/test-contracts.js) on the real K10 lines
  { name: 'PRS-18 D4: Copilot row without [doc]', script: CONTRACTS, expect: 'PRS-18 D4', check: outHas(/\[PRS-18 D4\][^\n]*Copilot in PowerPoint/), apply: rowTagEdit(COPILOT, () => '[design]') },
  { name: 'PRS-19: Gemini row with two statuses', script: CONTRACTS, expect: 'PRS-19', check: outHas(/\[PRS-19\][^\n]*Gemini in Slides/), apply: rowTagEdit(GEMINI, (tag) => `${tag} [design]`) },
  { name: 'PRS-18 D1: the claim rows of the Copilot row removed', script: CONTRACTS, expect: 'PRS-18 D1', check: outHas(/\[PRS-18 D1\][^\n]*Copilot in PowerPoint/), apply: dropClaimRows((r, d) => !r.decision && rowLine(rd(d, PRES), COPILOT).includes(r.fragment), 'the Copilot row') },
  { name: 'PRS-18 D2: a quote of a Gamma app claim row no longer stored', script: CONTRACTS, expect: 'PRS-18 D2', check: outHas(/\[PRS-18 D2\][^\n]*the quote of a claim row is not stored/), apply: (d) => {
    const line = rowLine(rd(d, PRES), GAMMA);
    const row = claimRows(d).find((r) => !r.decision && r.id && line.includes(r.fragment));
    if (!row) throw new Error('no claim row of the Gamma app row');
    const { normalize } = require(path.join(d, RS_CODE));
    let hit = false;
    for (const f of evidenceFiles(d)) {
      const o = rdJson(d, f);
      for (const g of ['records', 'reference']) for (const [u, qs] of Object.entries((o[g] || {})[row.id] || {})) if (u.replace(/\/$/, '') === row.url.replace(/\/$/, '') && qs.some((q) => normalize(q) === normalize(row.quote))) hit = true;
      if (hit) { editJson(d, f, (x) => { for (const g of ['records', 'reference']) for (const [u, qs] of Object.entries((x[g] || {})[row.id] || {})) x[g][row.id][u] = qs.filter((q) => normalize(q) !== normalize(row.quote)); }); break; }
    }
    if (!hit) throw new Error(`the quote of ${row.id} is not stored`);
  } },
  { name: 'PRS-18 D4: no decision row for the no-adapter rule', script: CONTRACTS, expect: 'PRS-18 D4', check: outHas(/\[PRS-18 D4\][^\n]*Canva/), apply: dropClaimRows((r, d) => r.decision && contractOf(d).reference.noAdapter.line.includes(r.fragment), 'the no-adapter rule') },
  { name: 'PRS-18 D4: no decision row for «keep Russian names»', script: CONTRACTS, expect: 'PRS-18 D4', check: outHas(/\[PRS-18 D4\][^\n]*Gemini in Slides/), apply: dropClaimRows((r, d) => r.decision && decision(contractOf(d), 'russian-names').line.includes(r.fragment), 'the decision line') },
  // reuse of the deck-* rule of scripts/test-golden-regex.js on a K10 scenario
  { name: 'golden: the bad sample of the Gemini forbid removed', script: GOLDEN, expect: 'deck bite', check: outHas(/deck-gemini-onboarding: mustNotMatch\[0\] is caught by no expectedPass:false fixture/), apply: (d) => editJson(d, FIXTURES, (o) => { const n = o.fixtures.length; o.fixtures = o.fixtures.filter((f) => !(f.id === GM && /поле Gamma в промпте/.test(f.name))); if (o.fixtures.length === n) throw new Error('no such fixture'); }) },
  // the shardless evidence branch of scripts/check-registry-sources.js (K10: microsoft.json holds only `reference`)
  { name: 'registry-sources: a shardless file with records accepted', script: RS_TEST, expect: 'registry-sources', check: outHas(/FAIL reference-only must fail: a shardless file with `records`/), apply: rsLine('data.records !== undefined', '') },
  { name: 'registry-sources: a shardless file without reference accepted', script: RS_TEST, expect: 'registry-sources', check: outHas(/FAIL reference-only must fail: a shardless file without `reference`/), apply: rsLine('!Object.keys(data.reference).length', "  if (!data.reference || typeof data.reference !== 'object') data.reference = {};") },
  { name: 'registry-sources: every shardless file refused (checkReferenceOnly answers no)', script: RS_TEST, expect: 'registry-sources', check: outHas(/FAIL reference-only must pass: a file without a facts shard/), apply: (d) => edit(d, RS_CODE, (t) => { const m = t.match(/function checkReferenceOnly\([^)]*\) \{\n/); if (!m) throw new Error('no function checkReferenceOnly'); return t.replace(m[0], `${m[0]}  return false;\n`); }) },
  { name: 'registry-sources: the header no longer mentions reference', script: RS_TEST, expect: 'registry-sources', check: outHas(/FAIL header: the script says/), apply: rsHeader },
  ...rsMutations(),
  // K10-13: the pinned quotes (decisions-r2 K10 п.1–3)
  { name: 'evidence: the «slides 2 and 4» quote not stored', expect: 'K10-13', apply: dropStoredQuote('slide-numbers-example') },
  { name: 'evidence: the Condense quote (A1c) not stored', expect: 'K10-13', apply: dropStoredQuote('gamma-condense') },
  { name: 'sources.md: the claim row of «open it first» (M9f) removed', expect: 'K10-13', apply: dropPinnedRows('template-open-first') },
  { name: 'sources.md: the «slides 2 and 4» row bound to a fragment without slide numbers', expect: 'K10-13', apply: (d) => {
    const q = pinned(d, 'slide-numbers-example');
    const row = pinnedRows(d, q)[0];
    if (!row) throw new Error('no claim row of the pinned quote');
    const other = claimRows(d).find((r) => !r.decision && r.id && rowLine(rd(d, PRES), q.row).includes(r.fragment) && !new RegExp(contractOf(d).reference.rows[q.row].cells.text.find((e) => e.id === q.element).rx, 'i').test(r.fragment));
    if (!other) throw new Error('no other fragment of the row');
    edit(d, SOURCES, (t) => replaceOnce(t, row.line, row.line.replace(`| ${row.fragment} (`, `| ${other.fragment} (`)));
  } },
  { name: 'Copilot row: the on-brand page dropped from the [doc] tag', expect: 'K10-13', apply: rowTagEdit(COPILOT, (tag, t) => { const u = pinned(ROOT, 'template-open-first').url; if (!tag.includes(u)) throw new Error('the tag does not cite the page'); return tag.replace(` ${u}`, '').replace(u, ''); }) },
  { name: 'registry: the import article no longer supports claims.prompt_boundaries', expect: 'K10-13', apply: (d) => { const q = pinned(d, 'gamma-generate'); const rel = `${contractOf(d).registry.factsDir}/gamma.json`; editJson(d, rel, (o) => { const r = o.records.find((x) => x.id === q.record); const s = (r.source || []).find((x) => x.url === q.url); if (!s) throw new Error('no source'); s.supports = s.supports.filter((x) => x !== `claims.${q.key}`); }); } },
  // PRS-18 D3, words (scripts/test-contracts.js; class A of wave 2, #119)
  { name: 'PRS-18 D3: a word no quote states added to a Copilot claim (text and claim row)', script: CONTRACTS, expect: 'PRS-18 D3', check: d3('word "quarterly" is in none of its bound quotes'), apply: claimWord(COPILOT, 'quarterly') },
  { name: 'PRS-18 D3: the M9f quote and its row removed («first» loses its quote)', script: CONTRACTS, expect: 'PRS-18 D3', check: d3('word "first" is in none'), apply: (d) => { dropPinnedRows('template-open-first')(d); dropStoredQuote('template-open-first')(d); } },
  { name: 'PRS-18 D3: the paraphrase of «numbers» removed', script: CONTRACTS, expect: 'PRS-18 D3', check: d3('word "numbers" is in none'), apply: wordsEdit((o) => { o.paraphrases = o.paraphrases.filter((p) => p !== paraphrase(o, 'numbers')); }) },
  { name: 'PRS-18 D3: the substring of a paraphrase is in no bound quote', script: CONTRACTS, expect: 'PRS-18 D3', check: d3('paraphrase "numbers <- across slides 2 and 5" is in none'), apply: wordsEdit((o) => { paraphrase(o, 'numbers').quote = 'across slides 2 and 5'; }) },
  { name: 'PRS-18 D3: a paraphrase no word uses', script: CONTRACTS, expect: 'PRS-18 D3', probe: 'remainder', check: d3('paraphrase "zebra <- across slides 2 and 4"[^\\n]*used by no word'), apply: wordsEdit((o) => { o.paraphrases.push({ ...paraphrase(o, 'numbers'), word: 'zebra' }); }) },
  { name: 'PRS-18 D3: a word added to a registry claim the table cites', script: CONTRACTS, expect: 'PRS-18 D3', check: d3('gamma\\.gamma-app\\.app claim prompt_boundaries: word "quarterly"'), apply: (d) => { const rel = `${contractOf(d).registry.factsDir}/gamma.json`; editJson(d, rel, (o) => { const r = o.records.find((x) => x.id === 'gamma.gamma-app.app'); const c = r.claims.find((x) => x.key === 'prompt_boundaries'); c.value[0] += ' quarterly'; }); } },
  { name: 'PRS-18 D3: the Condense quote (A1c) not stored', script: CONTRACTS, expect: 'PRS-18 D3', check: d3('word "Condense" is in none'), apply: dropStoredQuote('gamma-condense') },
  { name: 'PRS-18 D3: a cited record claim with no bound quote', script: CONTRACTS, expect: 'PRS-18 D3', check: d3('card_modes: a record a claim row cites has no quote'), apply: (d) => { const rel = `${contractOf(d).registry.factsDir}/gamma.json`; editJson(d, rel, (o) => { const r = o.records.find((x) => x.id === 'gamma.gamma-app.app'); for (const s of r.source) s.supports = s.supports.filter((x) => x !== 'claims.card_modes'); }); } },
];

// ------------------------------------------------------------------ main
const failures = [];
const ok = (msg) => console.log(`PASS ${msg}`);
const bad = (msg) => { failures.push(msg); console.error(`FAIL ${msg}`); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'k10-prove-'));
try {
  // 1. BEFORE
  {
    const dir = path.join(tmp, 'before');
    copyTree(ROOT, dir);
    try {
      stripK10(dir);
      const r = run(dir, TEST);
      const tags = tagsOf(r.out);
      if (r.code !== 0 && JSON.stringify(tags) === JSON.stringify(MAIN_RED)) ok(`BEFORE: the tree without K10 is red on exactly ${MAIN_RED.join(', ')}`);
      else bad(`BEFORE: the tree without K10 is ${r.code === 0 ? 'green' : `red on ${tags.join(', ') || '(no tag)'}`}, expected red on exactly ${MAIN_RED.join(', ')}:\n${r.out.slice(0, 1500)}`);
    } catch (e) { bad(`BEFORE: the tree without K10 could not be built (${e.message})`); }
  }
  // 2. AFTER
  {
    const r = run(ROOT, TEST);
    if (r.code === 0) ok('AFTER: test-adapters-a.js green on the tree');
    else bad(`AFTER: test-adapters-a.js is red on the tree; the mutations run on the real K10 rows, so none is run:\n${r.out.slice(0, 2000)}`);
    const k = run(ROOT, CONTRACTS);
    const k10Lines = k.out.split('\n').filter((l) => /PRS-18 D3/.test(l) || /PRS-1[789]/.test(l) && /Gamma app|Copilot in PowerPoint|Gemini in Slides|Canva|Tools without their own adapter/.test(l));
    if (k10Lines.length) bad(`AFTER: test-contracts.js reports PRS-17/18/19 on K10 lines:\n${k10Lines.join('\n').slice(0, 2000)}`);
    else ok('AFTER: no PRS-17/18/19 line about a K10 line');
    for (const script of [GOLDEN, RS_TEST]) {
      const g = run(ROOT, script);
      if (g.code === 0) ok(`AFTER: ${script} green`); else bad(`AFTER: ${script} red:\n${g.out.slice(0, 1500)}`);
    }
  }
  // 3. MUTATE (only on a green tree)
  if (!failures.length) {
    // One copy of the tree for every mutation, restored after each (lib/sandbox.js):
    // a copy per mutation was most of this prover's file work.
    const sb = createSandbox(ROOT, { prefix: 'k10-prove-sb-' });
    try {
      for (const m of MUTATIONS) {
        const dir = sb.dir;
        let applied = true;
        try { m.apply(dir); } catch (e) { bad(`${m.expect} «${m.name}»: mutation not applied (${e.message})`); applied = false; }
        if (applied) {
          const r = run(dir, m.script || TEST, m.script === RS_TEST && m.check && m.check.only ? ['--only', m.check.only] : []);
          const caught = m.check ? m.check(r.out) : tagsOf(r.out).includes(m.expect);
          if (r.code !== 0 && caught) ok(`${m.expect} «${m.name}» caught`);
          else bad(`${m.expect} «${m.name}» NOT caught (exit ${r.code}):\n${r.out.slice(0, 800)}`);
        }
        sb.restore();
      }
    } finally { sb.dispose(); }
  }
  // 4. META (shared: scripts/w1-harness/lib/remainder-meta.js, #139)
  const meta = remainderMeta(rdJson(ROOT, CONTRACT).trace, MUTATIONS);
  if (meta.missing.length) bad(`META: list checks without a remainder probe: ${meta.missing.map((x) => x.check).join(', ')}`);
  else ok(`META: every list check has a remainder probe (${meta.lists.join(', ')})`);
  if (meta.bites.length) bad(`META: the meta check does not bite: ${meta.bites.join('; ')}`);
  else ok('META: the meta check bites (a list row without a probe and the list checks without probes are reported)');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
if (failures.length) { console.error(`\n${failures.length} K10 prove failure(s)`); process.exit(1); }
console.log(`OK: K10 adapters-a tests bite (${MUTATIONS.length} mutations)`);
