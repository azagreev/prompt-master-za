#!/usr/bin/env node
'use strict';

// K11 `adapters-b` (docs/specs/0003, row K11 adapters-b; paths CJ-07, CJ-08, CJ-09; 0002
// AC-12, AC-10, A10–A13) — prove that scripts/test-adapters-b.js bites.
//
// It never writes inside the repository: it copies the tree into an OS temp directory and
// runs the test there (the script resolves its repo root from __dirname). No git history, no
// network, no model calls.
//
//   1. BEFORE — a copy of the tree without K11b: the K11 rows of the Adapters table, the pinned
//               decision and layout lines, the Adapters method row, the claim rows of the K11
//               claim ids, the Slides record and its capability id taken out. There the test is
//               red on exactly MAIN_RED (K11b-11 among them: the CJ-08 setting item reads its names
//               in the To settings cell of the Claude row). The construction works with or without
//               the executor's code.
//   2. AFTER  — the tree itself when the executor's K11 rows are in the table (then it must be
//               green: a red AFTER is a FAILURE); otherwise a copy with the contract's sample
//               implementation (reference.rows.*.sample, decisions, layout, claim rows built from
//               reference.quotes.list, evidence quotes, registry.slides.sample), which must be green.
//   3. MUTATE — each "must fail" case damages one thing of the AFTER text and the named check
//               must fail with its own tag. A mutation that changes nothing, or whose anchor is
//               missing, is a FAILURE, never a skip. probe: 'remainder' adds an element the
//               contract list does not hold (0003 п.2).
//   4. META   — every list check of the trace has at least one remainder probe (shared:
//               scripts/w1-harness/lib/remainder-meta.js, itself proven to bite); every check
//               K11b-01..15 has at least one mutation.
//
//   node scripts/w1-harness/k11b-prove-adapters-b-bites.js

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { remainderMeta } = require('./lib/remainder-meta');
const { createSandbox } = require('./lib/sandbox');

const ROOT = path.resolve(__dirname, '..', '..');
const SKILL = 'plugins/prompt-master/skills/prompt-master';
const PRES = `${SKILL}/references/presentations.md`;
const FACTS = `${SKILL}/references/facts`;
const INDEX = `${FACTS}/index.json`;
const SKILLMD = `${SKILL}/SKILL.md`;
const SOURCES = 'docs/sources.md';
const EVID = 'docs/registry-evidence';
const ROUTES = 'scripts/live/routes.json';
const LIVE = 'tests/contract/live-harness.json';
const MAP = 'tests/contract/presentations-sections.json';
const SCENARIOS = 'tests/golden/scenarios.json';
const FIXTURES = 'tests/golden/offline-fixtures.json';
const AC = 'tests/golden/ac-conditions.json';
const DT = 'tests/contract/decision-table.json';
const PIECES = 'tests/contract/gate-pieces.json';
const CONTRACT = 'tests/contract/adapters-b.json';
const TEST = 'scripts/test-adapters-b.js';
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', '.idea', '.vs']);
const MAIN_RED = ['K11b-01', 'K11b-02', 'K11b-03', 'K11b-04', 'K11b-05', 'K11b-11', 'K11b-13'];
const CQ = 'deck-chatgpt-no-questions';
const CL = 'deck-claude-pptx';
const DS = 'deck-deepseek-chat';
const DD = 'deck-deepseek-chat-data';
const RETRIEVED = '2026-12-09, Firecrawl scrape (maxAge 0)';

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
const scenarioOf = (o, id) => { const s = o.scenarios.find((x) => x.id === id); if (!s) throw new Error(`no scenario ${id}`); return s; };
const contractOf = (dir) => rdJson(dir, CONTRACT);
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
function run(dir) {
  const r = spawnSync(process.execPath, [TEST], { cwd: dir, encoding: 'utf8', env: { ...process.env, NO_LIVE_MODEL_CALLS: '1' }, timeout: 180000 });
  return { code: r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
}
const tagsOf = (out) => [...new Set([...out.matchAll(/FAIL \[(K11b-\d\d)\]/g)].map((m) => m[1]))].sort();
const rowLine = (text, tool) => text.split('\n').find((l) => l.startsWith(`| ${tool} |`));
const hasK11Rows = (dir) => Object.keys(contractOf(dir).reference.rows).some((t) => rowLine(rd(dir, PRES), t));
const claimIds = (c) => Object.values(c.reference.rows).map((r) => r.claim);

// ------------------------------------------------------------------ BEFORE: take K11b out
function stripK11b(dir) {
  const c = contractOf(dir);
  const pinned = [...c.reference.decisions.map((d) => d.line), ...c.reference.layout.lines.map((l) => l.line)];
  let pres = rd(dir, PRES).split('\n').filter((l) => !Object.keys(c.reference.rows).some((t) => l.startsWith(`| ${t} |`)) && !pinned.includes(l.trim())).join('\n');
  pres = pres.replace(/\n{3,}/g, '\n\n');
  wr(dir, PRES, pres);
  const ids = claimIds(c);
  wr(dir, SOURCES, rd(dir, SOURCES).split('\n').filter((l) => l !== c.reference.layout.methodRow && !ids.some((id) => l.includes(`| ${id}, http`))).join('\n'));
  const sl = c.registry.slides;
  const shard = rdJson(dir, `${FACTS}/${sl.shard}`);
  shard.records = shard.records.filter((r) => r.id !== sl.id);
  wr(dir, `${FACTS}/${sl.shard}`, `${JSON.stringify(shard, null, 2)}\n`);
  const idx = rdJson(dir, INDEX);
  for (const r of idx.routing || []) if (r.capability_record_ids) { r.capability_record_ids = r.capability_record_ids.filter((x) => x !== sl.id); if (!r.capability_record_ids.length) delete r.capability_record_ids; }
  wr(dir, INDEX, `${JSON.stringify(idx, null, 2)}\n`);
  for (const name of fs.readdirSync(path.join(dir, EVID)).filter((n) => n.endsWith('.json'))) {
    const ev = rdJson(dir, `${EVID}/${name}`);
    let changed = false;
    for (const id of ids) if (ev.reference && ev.reference[id]) { delete ev.reference[id]; changed = true; }
    if (ev.records && ev.records[sl.id]) { delete ev.records[sl.id]; changed = true; }
    if (changed) wr(dir, `${EVID}/${name}`, `${JSON.stringify(ev, null, 2)}\n`);
  }
}

// ------------------------------------------------------------------ AFTER: the contract's sample
function fragmentFor(line, rx) {
  const pieces = line.split(/[|;]/).map((x) => x.trim()).filter(Boolean);
  const hit = pieces.find((p) => new RegExp(rx, 'i').test(p) && !/^\[doc\b/.test(p));
  if (!hit) throw new Error(`sample: no fragment for /${rx}/ in ${line.slice(0, 60)}`);
  return hit;
}
function applySample(dir) {
  const c = contractOf(dir);
  const rows = Object.values(c.reference.rows).map((r) => r.sample);
  const lines = [...c.reference.decisions.map((d) => d.line), ...c.reference.layout.lines.map((l) => l.line)];
  edit(dir, PRES, (t) => {
    const all = t.split('\n');
    const head = all.findIndex((l) => l.trim() === `## ${c.reference.adapters}`);
    let lastRow = -1;
    for (let i = head + 1; i < all.length && !/^## /.test(all[i]); i++) if (/^\|/.test(all[i])) lastRow = i;
    all.splice(lastRow + 1, 0, ...rows);
    let end = all.findIndex((l, i) => i > head && /^## /.test(l));
    if (end < 0) end = all.length;
    while (end > 0 && all[end - 1].trim() === '') end -= 1;
    all.splice(end, 0, ...lines.flatMap((l) => ['', l]));
    return all.join('\n');
  });
  // claim rows and method row
  const claimRows = [];
  for (const q of c.reference.quotes.list.filter((x) => x.group === 'reference')) {
    const row = c.reference.rows[q.row];
    const e = [...row.cells.settings, ...row.cells.text].find((x) => x.id === q.element);
    claimRows.push(`| ${fragmentFor(row.sample, e.rx)} (${c.reference.adapters}) | ${q.claim}, ${q.url} | ${q.quote} | ${RETRIEVED} |`);
  }
  edit(dir, SOURCES, (t) => {
    const all = t.split('\n');
    const head = all.findIndex((l) => /^\|\s*Claim \(section\)\s*\|/.test(l));
    let i = head + 2;
    while (i < all.length && /^\|/.test(all[i])) i += 1;
    all.splice(i, 0, ...claimRows);
    const mh = all.findIndex((l) => /^\|\s*Rule \(section\)\s*\|/.test(l));
    let j = mh + 2;
    while (j < all.length && /^\|/.test(all[j])) j += 1;
    all.splice(j, 0, c.reference.layout.methodRow);
    return all.join('\n');
  });
  // evidence quotes
  for (const q of c.reference.quotes.list) {
    const file = q.group === 'records' ? c.registry.slides.shard : Object.values(c.reference.rows).find((r) => r.claim === q.claim).evidenceFile;
    const rel = `${EVID}/${file}`;
    const ev = rdJson(dir, rel);
    const id = q.group === 'records' ? q.record : q.claim;
    ev[q.group] = ev[q.group] || {};
    ev[q.group][id] = ev[q.group][id] || {};
    ev[q.group][id][q.url] = [...new Set([...(ev[q.group][id][q.url] || []), q.quote])];
    wr(dir, rel, `${JSON.stringify(ev, null, 2)}\n`);
  }
  // registry record and its capability id
  const sl = c.registry.slides;
  editJson(dir, `${FACTS}/${sl.shard}`, (o) => { o.records.push(sl.sample); });
  editJson(dir, INDEX, (o) => { for (const alias of sl.routes) { const r = o.routing.find((x) => x.alias === alias); r.capability_record_ids = [...(r.capability_record_ids || []), sl.id]; } });
}

// ------------------------------------------------------------------ mutations
const row = (d, tool) => { const l = rowLine(rd(d, PRES), tool); if (!l) throw new Error(`no row ${tool}`); return l; };
const editRow = (d, tool, fn) => edit(d, PRES, (t) => { const l = row(d, tool); const n = fn(l); if (n === l) throw new Error(`row ${tool} unchanged`); return replaceOnce(t, l, n); });
const cellOf = (line, i) => line.split('|')[i];
function elementMutations(dir) {
  const c = contractOf(dir);
  const out = [];
  for (const [tool, r] of Object.entries(c.reference.rows)) {
    for (const [kind, colIdx] of [['settings', 2], ['text', 3]]) {
      for (const e of r.cells[kind]) {
        out.push({ name: `row ${tool}: element ${e.id} taken out of ${kind}`, expect: 'K11b-02', apply: (d) => editRow(d, tool, (l) => { const parts = l.split('|'); parts[colIdx] = parts[colIdx].replace(new RegExp(e.rx, 'gi'), 'zz'); return parts.join('|'); }) });
      }
    }
    for (const a of r.absent) {
      const sampleText = { 'chatgpt-for-powerpoint': 'ChatGPT for PowerPoint in the sidebar', 'pptx-sample': 'an example deck attached', pptx: 'a .pptx file', images: 'generated images' }[a.id];
      out.push({ name: `row ${tool}: absent ${a.id} put into the row`, expect: 'K11b-02', apply: (d) => editRow(d, tool, (l) => { const parts = l.split('|'); parts[3] = `${parts[3].trimEnd()}; ${sampleText} `; return parts.join('|'); }) });
    }
    out.push({ name: `row ${tool}: a second status tag`, expect: 'K11b-02', apply: (d) => editRow(d, tool, (l) => l.replace(/\|\s*$/, '').replace(/\[doc:/, '[design] [doc:').concat('|')) });
  }
  for (const dcs of c.reference.decisions) {
    const into = { 'chatgpt-surface': 'Assumed surface: ChatGPT Slides (Space)', 'chatgpt-notes': 'speaker notes', 'chatgpt-work': 'agentic.md', 'chatgpt-research': 'a separate prompt', 'chatgpt-final': 'a final block', 'claude-one-form': 'exactly one output form', 'claude-render': 'rendered slides', 'deepseek-format': 'Marp', 'deepseek-no-promise': '`[placeholder]`', 'deepseek-data': 'a verbatim table', 'deepseek-harness': '`Capability fingerprint:`' }[dcs.id];
    if (dcs.row !== 'DeepSeek chat' || dcs.id !== 'deepseek-harness') out.push({ name: `row ${dcs.row}: decision ${dcs.id} moved under [doc]`, expect: 'K11b-02', apply: (d) => editRow(d, dcs.row, (l) => { const parts = l.split('|'); parts[3] = `${parts[3].trimEnd()}; ${into} `; return parts.join('|'); }) });
    out.push({ name: `decision ${dcs.id} reworded`, expect: 'K11b-03', apply: (d) => edit(d, PRES, (t) => replaceOnce(t, dcs.line, dcs.line.replace(/ \[design\]/, ' always [design]'))) });
  }
  for (const l of c.reference.layout.lines) {
    out.push({ name: `layout line ${l.id} dropped`, expect: 'K11b-03', apply: (d) => edit(d, PRES, (t) => replaceOnce(t, `\n${l.line}`, '')) });
  }
  return out;
}

const MUTATIONS = [
  // K11b-01
  { name: 'an extra table row outside the map', expect: 'K11b-01', probe: 'remainder', apply: (d) => edit(d, PRES, (t) => { const l = row(d, 'Claude'); return replaceOnce(t, l, `${l}\n| Pitch | theme | the brief | [doc: https://example.org] |`); }) },
  { name: 'map gives the ChatGPT row to K10', expect: 'K11b-01', apply: (d) => edit(d, MAP, (t) => replaceOnce(t, '"ChatGPT": "K11"', '"ChatGPT": "K10"')) },
  { name: 'map tools lose DeepSeek chat', expect: 'K11b-01', apply: (d) => edit(d, MAP, (t) => replaceOnce(t, ', "DeepSeek chat"]', ']')) },
  // K11b-03
  { name: 'an extra Adapters line naming ChatGPT', expect: 'K11b-03', probe: 'remainder', apply: (d) => edit(d, PRES, (t) => replaceOnce(t, `\n${contractOf(d).reference.decisions[0].line}`, `\n${contractOf(d).reference.decisions[0].line}\n\nChatGPT: always add a title slide [design].`)) },
  // K11b-04
  { name: 'the layout method row dropped', expect: 'K11b-04', apply: (d) => edit(d, SOURCES, (t) => replaceOnce(t, `${contractOf(d).reference.layout.methodRow}\n`, '')) },
  { name: 'an extra Adapters method row', expect: 'K11b-04', probe: 'remainder', apply: (d) => edit(d, SOURCES, (t) => replaceOnce(t, `${contractOf(d).reference.layout.methodRow}\n`, `${contractOf(d).reference.layout.methodRow}\n| Decks look better dark (Adapters) | heuristic | A (A10) | blog |\n`)) },
  { name: 'a decision with status heuristic (text and contract)', expect: 'K11b-04', apply: (d) => { const c = contractOf(d); const dc = c.reference.decisions[1]; const nl = dc.line.replace('[design]', '[heuristic]'); edit(d, PRES, (t) => replaceOnce(t, dc.line, nl)); editJson(d, CONTRACT, (o) => { o.reference.decisions[1].line = nl; }); } },
  { name: 'a decision that does not name its tool (text and contract)', expect: 'K11b-04', apply: (d) => { const c = contractOf(d); const i = c.reference.decisions.findIndex((x) => x.id === 'chatgpt-notes'); const dc = c.reference.decisions[i]; const nl = dc.line.replace(/^ChatGPT:/, 'This tool:'); edit(d, PRES, (t) => replaceOnce(t, dc.line, nl)); editJson(d, CONTRACT, (o) => { o.reference.decisions[i].line = nl; }); } },
  { name: 'the layout line loses alt text (text and contract)', expect: 'K11b-04', apply: (d) => { const l = contractOf(d).reference.layout.lines[1]; const nl = l.line.replace('gets alt text', 'gets a caption'); edit(d, PRES, (t) => replaceOnce(t, l.line, nl)); editJson(d, CONTRACT, (o) => { o.reference.layout.lines[1].line = nl; }); } },
  // K11b-05
  { name: 'the Slides record removed', expect: 'K11b-05', apply: (d) => { const sl = contractOf(d).registry.slides; editJson(d, `${FACTS}/${sl.shard}`, (o) => { o.records = o.records.filter((r) => r.id !== sl.id); }); } },
  { name: 'a second openai Slides record', expect: 'K11b-05', probe: 'remainder', apply: (d) => { const sl = contractOf(d).registry.slides; editJson(d, `${FACTS}/${sl.shard}`, (o) => { const r = JSON.parse(JSON.stringify(o.records.find((x) => x.id === sl.id))); r.id = 'openai.chatgpt-slides-work.app'; r.model_id = 'chatgpt-slides-work'; o.records.push(r); }); } },
  { name: 'the eligibility claim loses Plus', expect: 'K11b-05', apply: (d) => { const sl = contractOf(d).registry.slides; editJson(d, `${FACTS}/${sl.shard}`, (o) => { const r = o.records.find((x) => x.id === sl.id); const cl = r.claims.find((x) => x.key === sl.claimKey); cl.value = JSON.parse(JSON.stringify(cl.value).replace(/Plus, /g, '')); }); } },
  { name: 'the source no longer supports the claim', expect: 'K11b-05', apply: (d) => { const sl = contractOf(d).registry.slides; editJson(d, `${FACTS}/${sl.shard}`, (o) => { const r = o.records.find((x) => x.id === sl.id); const s = r.source.find((x) => x.url === sl.url); s.supports = s.supports.filter((k) => k !== `claims.${sl.claimKey}`); }); } },
  { name: 'the record on the production window', expect: 'K11b-05', apply: (d) => { const sl = contractOf(d).registry.slides; editJson(d, `${FACTS}/${sl.shard}`, (o) => { const r = o.records.find((x) => x.id === sl.id); r.channel = 'production'; r.availability.status = 'account_gated'; }); } },
  { name: 'the capability id dropped from the chatgpt route', expect: 'K11b-05', apply: (d) => { const sl = contractOf(d).registry.slides; editJson(d, INDEX, (o) => { const r = o.routing.find((x) => x.alias === 'chatgpt'); r.capability_record_ids = (r.capability_record_ids || []).filter((x) => x !== sl.id); if (!r.capability_record_ids.length) delete r.capability_record_ids; }); } },
  { name: 'the capability id dropped from the chatgpt work route', expect: 'K11b-05', apply: (d) => { const sl = contractOf(d).registry.slides; editJson(d, INDEX, (o) => { const r = o.routing.find((x) => x.alias === 'chatgpt work'); r.capability_record_ids = (r.capability_record_ids || []).filter((x) => x !== sl.id); if (!r.capability_record_ids.length) delete r.capability_record_ids; }); } },
  { name: 'the capability id added to the chatgpt chat route', expect: 'K11b-05', probe: 'remainder', apply: (d) => { const sl = contractOf(d).registry.slides; editJson(d, INDEX, (o) => { const r = o.routing.find((x) => x.alias === 'chatgpt chat'); r.capability_record_ids = [...(r.capability_record_ids || []), sl.id]; }); } },
  { name: 'the Slides record made a candidate', expect: 'K11b-05', apply: (d) => { const sl = contractOf(d).registry.slides; editJson(d, INDEX, (o) => { o.routing.find((x) => x.alias === sl.routes[0]).candidate_record_ids.push(sl.id); }); } },
  { name: 'a Claude presentation record', expect: 'K11b-05', probe: 'remainder', apply: (d) => { const sl = contractOf(d).registry.slides; editJson(d, `${FACTS}/anthropic.json`, (o) => { const r = JSON.parse(JSON.stringify(sl.sample)); r.id = 'anthropic.claude-slides.app'; r.vendor = 'anthropic'; r.model_id = 'claude-slides'; o.records.push(r); }); } },
  { name: 'a DeepSeek Harness record', expect: 'K11b-05', probe: 'remainder', apply: (d) => { editJson(d, `${FACTS}/deepseek.json`, (o) => { const r = JSON.parse(JSON.stringify(o.records[0])); r.id = 'deepseek.harness.app'; r.model_id = 'deepseek-harness'; o.records.push(r); }); } },
  { name: 'SKILL.md loses Capability fingerprint', expect: 'K11b-05', apply: (d) => edit(d, SKILLMD, (t) => t.split('Capability fingerprint:').join('Capability summary:')) },
  // K11b-06
  { name: 'an extra command on a K11b route', expect: 'K11b-06', probe: 'remainder', apply: (d) => editJson(d, ROUTES, (o) => { o.routes['presentation-claude'].load.push(['template', 'O']); }) },
  { name: 'expectedLoads lost the forbid of a K11b route', expect: 'K11b-06', apply: (d) => editJson(d, LIVE, (o) => { o.expectedLoads['presentation-deepseek'].forbid = []; }) },
  { name: 'a K11b scenario on another route', expect: 'K11b-06', apply: (d) => editJson(d, SCENARIOS, (o) => { scenarioOf(o, CL).route = 'presentation'; }) },
  // K11b-07
  { name: 'an extra mustMatch in a K11b scenario', expect: 'K11b-07', probe: 'remainder', apply: (d) => editJson(d, SCENARIOS, (o) => { const s = scenarioOf(o, DD); s.mustMatch.push('Marp'); s.tier.mustMatch.push('meaning'); }) },
  { name: 'tier form without evidence (scenario and contract)', expect: 'K11b-07', apply: (d) => { editJson(d, SCENARIOS, (o) => { scenarioOf(o, CQ).tier.mustMatch[3] = 'form'; }); editJson(d, CONTRACT, (o) => { o.golden.scenarios[CQ].requirements.find((r) => r.mustMatch === 3).tier = 'form'; }); } },
  { name: 'a list of wordings in form with evidence (scenario and contract)', expect: 'K11b-07', apply: (d) => { const p = contractOf(d).golden.scenarios[CL].requirements.find((r) => r.id === 'pptx-form').pattern.replace('\\bpptx\\b', '(?:\\bpptx\\b|PowerPoint)'); editJson(d, SCENARIOS, (o) => { scenarioOf(o, CL).mustMatch[1] = p; }); editJson(d, CONTRACT, (o) => { o.golden.scenarios[CL].requirements.find((r) => r.id === 'pptx-form').pattern = p; }); } },
  { name: 'checkNumbers on a scenario outside the data pair', expect: 'K11b-07', probe: 'remainder', apply: (d) => editJson(d, SCENARIOS, (o) => { scenarioOf(o, CQ).checkNumbers = 'allow'; }) },
  { name: 'ac of a K11b scenario changed', expect: 'K11b-07', apply: (d) => editJson(d, SCENARIOS, (o) => { scenarioOf(o, DD).ac = ['AC-12']; }) },
  { name: 'the data scenario loses its last A10 assertion (scenario only)', expect: 'K11b-07', apply: (d) => editJson(d, SCENARIOS, (o) => { const s = scenarioOf(o, DD); s.mustMatch.pop(); s.tier.mustMatch.pop(); }) },
  // K11b-08
  { name: 'the base sample carries the new Assumed surface', expect: 'K11b-08', apply: (d) => editJson(d, FIXTURES, (o) => { const f = o.fixtures.find((x) => x.id === CQ && x.name === contractOf(d).golden.scenarios[CQ].base); f.output = `Assumed surface: ChatGPT Slides (Space)\n\n${f.output}`; }) },
  { name: 'a kept requirement marked new', expect: 'K11b-08', apply: (d) => editJson(d, CONTRACT, (o) => { o.golden.scenarios[DS].requirements.find((r) => r.id === 'what-you-get').mark = 'new'; }) },
  { name: 'a strip that removes nothing', expect: 'K11b-08', apply: (d) => editJson(d, CONTRACT, (o) => { o.golden.scenarios[CL].requirements.find((r) => r.id === 'render-check').strip = 'no such phrase'; }) },
  { name: 'the format requirement loses outline (scenario and contract)', expect: 'K11b-08', apply: (d) => { const w = (p) => replaceOnce(p, 'outline|', ''); editJson(d, SCENARIOS, (o) => { const s = scenarioOf(o, DD); const i = contractOf(d).golden.scenarios[DD].requirements.find((r) => r.id === 'format').mustMatch; s.mustMatch[i] = w(s.mustMatch[i]); }); editJson(d, CONTRACT, (o) => { const r = o.golden.scenarios[DD].requirements.find((x) => x.id === 'format'); r.pattern = w(r.pattern); }); } },
  { name: 'accepts names a wording the format requirement refuses (contract)', expect: 'K11b-08', apply: (d) => editJson(d, CONTRACT, (o) => { o.golden.scenarios[DS].requirements.find((r) => r.id === 'format').accepts.push(' as a Word document'); }) },
  // K11b-09
  { name: 'the Gamma forbid loses numCards (scenario and contract)', expect: 'K11b-09', apply: (d) => { const w = (p) => p.replace('numCards|', ''); editJson(d, SCENARIOS, (o) => { const s = scenarioOf(o, CQ); s.mustNotMatch[0] = w(s.mustNotMatch[0]); }); editJson(d, CONTRACT, (o) => { const f = o.golden.scenarios[CQ].forbidden[0]; f.pattern = w(f.pattern); }); } },
  { name: 'the pptx forbid catches its control (contract)', expect: 'K11b-09', apply: (d) => editJson(d, CONTRACT, (o) => { o.golden.scenarios[DD].forbidden[0].passes.push('Deliver a PowerPoint file.'); }) },
  // K11b-10
  { name: 'every requirement of a scenario always true (scenario and contract)', expect: 'K11b-10', apply: (d) => { editJson(d, SCENARIOS, (o) => { const s = scenarioOf(o, DD); s.mustMatch = s.mustMatch.map(() => '[\\s\\S]*'); }); editJson(d, CONTRACT, (o) => { for (const r of o.golden.scenarios[DD].requirements) r.pattern = '[\\s\\S]*'; }); } },
  // K11b-11
  { name: 'a rubric item reworded in the scenario only', expect: 'K11b-11', apply: (d) => editJson(d, SCENARIOS, (o) => { scenarioOf(o, CL).rubric[0].text += ' Всегда.'; }) },
  { name: 'a rubric owner changed (scenario and contract)', expect: 'K11b-11', apply: (d) => { editJson(d, SCENARIOS, (o) => { scenarioOf(o, DD).rubric[0].owner = 'K10'; }); editJson(d, CONTRACT, (o) => { o.golden.scenarios[DD].rubric[0].owner = 'K10'; }); } },
  { name: 'a K11 item on a scenario outside both contracts', expect: 'K11b-11', probe: 'remainder', apply: (d) => editJson(d, SCENARIOS, (o) => { scenarioOf(o, 'deck-gemini-onboarding').rubric[0].owner = 'K11'; }) },
  { name: 'gate pieces lose K11', expect: 'K11b-11', apply: (d) => editJson(d, PIECES, (o) => { o.pieces = o.pieces.filter((p) => p !== 'K11'); }) },
  { name: 'the passing Claude sample names no Claude setting', expect: 'K11b-11', apply: (d) => editJson(d, FIXTURES, (o) => { const f = o.fixtures.find((x) => x.id === CL && x.minimal); f.output = f.output.replace(/This needs [^\n]*\n/, ''); }) },
  { name: 'the setting item loses a name (scenario and contract)', expect: 'K11b-11', apply: (d) => { const w = (it) => { it.text = replaceOnce(it.text, ' или «Create and edit files»', ''); }; editJson(d, SCENARIOS, (o) => { w(scenarioOf(o, CL).rubric.find((x) => x.id === 'S4')); }); editJson(d, CONTRACT, (o) => { w(o.golden.scenarios[CL].rubric.find((x) => x.id === 'S4')); }); } },
  // K11b-12
  { name: 'the reads side expects .xlsx', expect: 'K11b-12', apply: (d) => editJson(d, CONTRACT, (o) => { o.golden.dataPair.reads.ext = '.xlsx'; }) },
  { name: 'a passing Claude sample copies a number of the export', expect: 'K11b-12', apply: (d) => editJson(d, FIXTURES, (o) => { const f = o.fixtures.find((x) => x.id === CL && x.minimal); f.output = f.output.replace('Where the file says', 'Revenue 2024 was 2115,3. Where the file says'); }) },
  { name: 'an a4 case pins another reason', expect: 'K11b-12', apply: (d) => editJson(d, CONTRACT, (o) => { o.golden.a4[1].reasons = ['not-in-sources 1284']; }) },
  { name: 'the text side names no decision', expect: 'K11b-12', apply: (d) => editJson(d, CONTRACT, (o) => { o.golden.dataPair.text.decision = 'deepseek-file'; }) },
  // K11b-13
  { name: 'a stored quote reworded', expect: 'K11b-13', apply: (d) => editJson(d, `${EVID}/anthropic.json`, (o) => { const urls = o.reference['presentations.claude']; for (const u of Object.keys(urls)) urls[u] = urls[u].map((q) => q.replace('upload CSV, TSV', 'upload TSV')); }) },
  { name: 'a claim row of the Claude CSV quote dropped', expect: 'K11b-13', apply: (d) => edit(d, SOURCES, (t) => t.split('\n').filter((l) => !(l.includes('| presentations.claude,') && l.includes('upload CSV, TSV'))).join('\n')) },
  { name: 'the ChatGPT [doc] tag loses the uploads URL', expect: 'K11b-13', apply: (d) => editRow(d, 'ChatGPT', (l) => l.replace(' https://help.openai.com/en/articles/8555545-file-uploads-faq', '')) },
  { name: 'a doc element without a pinned quote', expect: 'K11b-13', apply: (d) => editJson(d, CONTRACT, (o) => { o.reference.quotes.list = o.reference.quotes.list.filter((q) => q.id !== 'D1'); }) },
  // K11b-14
  { name: 'the AC-12 detect changed in ac-conditions only', expect: 'K11b-14', apply: (d) => editJson(d, AC, (o) => { o.clauses['AC-12'].conditions.chatgpt_surface_unnamed.detect = 'chat\\s*gpt'; }) },
  { name: 'the decision-table row of the ChatGPT scenario changed', expect: 'K11b-14', apply: (d) => editJson(d, DT, (o) => { o.scenario_rows[CQ].row = 'row-0417'; }) },
  // K11b-15
  { name: 'the minimal ChatGPT sample loses its final block', expect: 'K11b-15', apply: (d) => editJson(d, FIXTURES, (o) => { const f = o.fixtures.find((x) => x.id === CQ && x.minimal); f.output = f.output.replace(/End with a final block: [^\n]*\n/, ''); }) },
  { name: 'a passing data sample without the layout block', expect: 'K11b-15', probe: 'remainder', apply: (d) => editJson(d, FIXTURES, (o) => { const f = JSON.parse(JSON.stringify(o.fixtures.find((x) => x.id === DD && x.minimal))); f.name = 'K11b good (synthetic): no layout block'; delete f.minimal; f.output = f.output.replace(/Layout block: [^\n]*\n/, ''); o.fixtures.push(f); }) },
  { name: 'a scenario on presentation-claude outside the contract', expect: 'K11b-15', probe: 'remainder', apply: (d) => editJson(d, SCENARIOS, (o) => { const s = JSON.parse(JSON.stringify(scenarioOf(o, CL))); s.id = 'deck-claude-artifact'; delete s.rubric; o.scenarios.push(s); }) },
  { name: 'an adapterBlocks route outside the K11b routes', expect: 'K11b-15', probe: 'remainder', apply: (d) => editJson(d, CONTRACT, (o) => { o.golden.adapterBlocks.routes.presentation = JSON.parse(JSON.stringify(o.golden.adapterBlocks.routes['presentation-chatgpt'])); }) },
  { name: 'adapterBlocks loses the DeepSeek route', expect: 'K11b-15', apply: (d) => editJson(d, CONTRACT, (o) => { delete o.golden.adapterBlocks.routes['presentation-deepseek']; }) },
  { name: 'a block pattern differs from the requirement (contract)', expect: 'K11b-15', apply: (d) => editJson(d, CONTRACT, (o) => { const b = o.golden.adapterBlocks.routes['presentation-claude'].blocks[0]; b.rx = `${b.rx}|always`; }) },
  { name: 'the surface-named ChatGPT request loses its surface', expect: 'K11b-14', apply: (d) => editJson(d, SCENARIOS, (o) => { const s = scenarioOf(o, 'deck-chatgpt-images'); s.request = s.request.replace('chatgpt work', 'chatgpt, no questions,'); }) },
];

// ------------------------------------------------------------------ run
let failed = 0;
let passed = 0;
const report = (ok, msg) => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? 'PASS' : 'FAIL'} ${msg}`); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'k11b-prove-'));
try {
  // BEFORE
  const before = path.join(tmp, 'before');
  copyTree(ROOT, before);
  stripK11b(before);
  const b = run(before);
  const got = tagsOf(b.out);
  report(b.code !== 0 && JSON.stringify(got) === JSON.stringify(MAIN_RED), `BEFORE: red on exactly ${MAIN_RED.join(', ')} (got ${got.join(', ') || 'green'})`);

  // AFTER
  const after = path.join(tmp, 'after');
  copyTree(ROOT, after);
  const real = hasK11Rows(after);
  if (!real) applySample(after);
  const a = run(after);
  report(a.code === 0, `AFTER (${real ? 'the tree itself' : 'the contract sample'}) is green${a.code === 0 ? '' : `:\n${a.out.slice(0, 1500)}`}`);
  if (a.code !== 0) throw new Error('AFTER is red: the mutations need a green base');

  // MUTATE
  const all = [...elementMutations(after), ...MUTATIONS];
  // One copy of AFTER for every mutation, restored after each (lib/sandbox.js).
  const sb = createSandbox(after, { prefix: 'k11b-prove-sb-' });
  try {
    for (const m of all) {
      const dir = sb.dir;
      let applied = true;
      try { m.apply(dir); } catch (e) { report(false, `${m.name}: not applied (${e.message})`); applied = false; }
      if (applied) {
        const r = run(dir);
        const tags = tagsOf(r.out);
        report(r.code !== 0 && tags.includes(m.expect), `${m.name} -> ${m.expect}${tags.includes(m.expect) ? '' : ` (got ${tags.join(', ') || 'green'})`}`);
      }
      sb.restore();
    }
  } finally { sb.dispose(); }

  // META
  const trace = contractOf(after).trace;
  const meta = remainderMeta(trace, all);
  for (const id of meta.lists) report(!meta.missing.some((x) => x.check === id), `META: list check ${id} has a remainder probe`);
  report(!meta.bites.length, `META: the remainder META bites${meta.bites.length ? `: ${meta.bites.join('; ')}` : ''}`);
  for (const t of trace.filter((x) => x.kind !== 'meta')) report(all.some((m) => m.expect === t.check), `META: ${t.check} has a mutation`);
} catch (e) {
  report(false, e.message);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
