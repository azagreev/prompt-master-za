#!/usr/bin/env node
'use strict';

// Proves that scripts/test-visuals.js (K11 visuals) and the PRS-19 scenario
// layer of scripts/test-contracts.js bite. The harness copies the tree, builds
// the implementation from tests/contract/visuals.json when it is not there yet
// (section, method rows, map row), requires the checks green, then damages one
// requirement at a time and requires the named check to fail. A mutation that
// cannot be applied is a FAILURE, never a skip. Every check of kind «list» (trace
// of the contract) has a remainder probe: a mutation marked probe: 'remainder' that
// adds an element outside the pinned set (0003 п.2); the shared META
// (scripts/w1-harness/lib/remainder-meta.js, #139) requires it and is itself proven.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { remainderMeta } = require('./lib/remainder-meta');

const ROOT = path.resolve(__dirname, '..', '..');
const PRES = 'plugins/prompt-master/skills/prompt-master/references/presentations.md';
const MAP = 'tests/contract/presentations-sections.json';
const SOURCES = 'docs/sources.md';
const SCENARIOS = 'tests/golden/scenarios.json';
const FIXTURES = 'tests/golden/offline-fixtures.json';
const PIECES = 'tests/contract/gate-pieces.json';
const CONTRACT = 'tests/contract/visuals.json';
const TEST = 'scripts/test-visuals.js';
const CONTRACTS = 'scripts/test-contracts.js';
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', '.idea', '.vs']);
const CI = 'deck-chatgpt-images';
const DS = 'deck-deepseek-chat';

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
  const r = spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8', env: { ...process.env, NO_LIVE_MODEL_CALLS: '1' }, timeout: 180000 });
  return { code: r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
}
const tagsOf = (out) => [...new Set([...out.matchAll(/FAIL \[(K11-\d\d)\]/g)].map((m) => m[1]))].sort();
const contract = (dir) => rdJson(dir, CONTRACT);
const scenarioOf = (o, id) => { const s = o.scenarios.find((x) => x.id === id); if (!s) throw new Error(`no scenario ${id}`); return s; };

// The implementation, read from the contract (idempotent).
function implement(dir) {
  const c = contract(dir);
  const s = c.section;
  let pres = rd(dir, PRES);
  if (!pres.includes(`\n## ${s.heading}\n`)) {
    pres = replaceOnce(pres, `\n## ${s.before}\n`, `\n## ${s.heading}\n\n${s.lines.join('\n\n')}\n\n## ${s.before}\n`);
    wr(dir, PRES, pres);
  }
  let src = rd(dir, SOURCES);
  const missing = c.methodRows.filter((r) => !src.includes(r));
  if (missing.length) {
    const lines = src.split('\n');
    const at = lines.findIndex((l) => /^\|\s*Rule \(section\)\s*\|/.test(l));
    let end = at + 2;
    while (end < lines.length && /^\|/.test(lines[end])) end++;
    lines.splice(end, 0, ...missing);
    wr(dir, SOURCES, lines.join('\n'));
  }
  const map = rdJson(dir, MAP);
  if (!map.sections.some((r) => r.heading === s.heading)) {
    const text = rd(dir, MAP);
    wr(dir, MAP, replaceOnce(text, `    { "heading": "${s.before}"`, `    { "heading": "${s.heading}", "owner": "${s.mapRow.owner}", "status": "${s.mapRow.status}" },\n    { "heading": "${s.before}"`));
  }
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

const MUTATIONS = [
  // K11-00
  { name: 'trace: the row of K11-03 dropped', tag: 'K11-00', fn: (d) => editJson(d, CONTRACT, (c) => { c.trace = c.trace.filter((t) => t.check !== 'K11-03'); }) },
  { name: 'trace: a row of no check (remainder)', tag: 'K11-00', fn: (d) => editJson(d, CONTRACT, (c) => { c.trace.push({ check: 'K11-99', kind: 'list', set: 'x', unrecognized: 'x' }); }) },
  { name: 'trace calls the list check K11-02 positive (META would stop asking for probes)', tag: 'K11-00', fn: (d) => editJson(d, CONTRACT, (c) => { c.trace.find((t) => t.check === 'K11-02').kind = 'positive'; }) },
  // K11-01
  { name: 'Visuals: a line outside the pinned list (remainder)', tag: 'K11-01', probe: 'remainder', fn: (d) => edit(d, PRES, (t) => replaceOnce(t, '\n## Adapters\n', '\nAlways add a stock photo to every slide [design].\n\n## Adapters\n')) },
  { name: 'Visuals: a pinned line dropped', tag: 'K11-01', fn: (d) => edit(d, PRES, (t) => replaceOnce(t, `${line(d, 5)}\n\n`, '')) },
  { name: 'Visuals: two lines swapped', tag: 'K11-01', fn: (d) => edit(d, PRES, (t) => replaceOnce(t, `${line(d, 1)}\n\n${line(d, 2)}`, `${line(d, 2)}\n\n${line(d, 1)}`)) },
  { name: 'Visuals: rule 3 reworded (numbers drawn into images)', tag: 'K11-01', fn: (d) => edit(d, PRES, (t) => replaceOnce(t, 'are not drawn into images', 'are drawn into images')) },
  { name: 'Visuals: the section after Adapters', tag: 'K11-01', fn: (d) => edit(d, PRES, (t) => { const c = contract(d).section; const block = `## ${c.heading}\n\n${c.lines.join('\n\n')}\n\n`; return `${replaceOnce(t, block, '').trimEnd()}\n\n${block.trimEnd()}\n`; }) },
  { name: 'map row of Visuals owned by another piece', tag: 'K11-01', fn: (d) => edit(d, MAP, (t) => replaceOnce(t, '"heading": "Visuals", "owner": "K11"', '"heading": "Visuals", "owner": "K3"')) },
  // K11-02
  { name: 'AC-10: rule 5 with two statuses (text and copy)', tag: 'K11-02', fn: (d) => editLine(d, 5, '[design].', '[heuristic] [design].') },
  { name: 'AC-10: rule 3 carries another status (text and copy)', tag: 'K11-02', fn: (d) => editLine(d, 3, '[design].', '[heuristic].') },
  { name: 'AC-10: a section line outside the pinned list without a status (remainder)', tag: 'K11-02', probe: 'remainder', fn: (d) => edit(d, PRES, (t) => replaceOnce(t, '\n## Adapters\n', '\nAlways add a stock photo to every slide.\n\n## Adapters\n')) },
  // K11-03
  { name: 'method rows: a Visuals row dropped', tag: 'K11-03', fn: (d) => edit(d, SOURCES, (t) => replaceOnce(t, `${contract(d).methodRows[0]}\n`, '')) },
  { name: 'method rows: an extra Visuals row (remainder)', tag: 'K11-03', probe: 'remainder', fn: (d) => edit(d, SOURCES, (t) => replaceOnce(t, `${contract(d).methodRows[2]}\n`, `${contract(d).methodRows[2]}\n| Stock photos sell (Visuals) | practice | S (deck-chatgpt-images:S2) | blog |\n`)) },
  { name: 'method rows: the layer names a removed rubric item (scenario and copy)', tag: 'K11-03', fn: (d) => editScenario(d, CI, (s) => { s.rubric = s.rubric.filter((r) => r.id !== 'S4'); }) },
  { name: 'method rows: the layer names an item of another piece (scenario and copy)', tag: 'K11-03', fn: (d) => editScenario(d, CI, (s) => { s.rubric.find((r) => r.id === 'S1').owner = 'K10'; }) },
  // K11-04
  { name: 'golden: the ChatGPT request loses the title background', tag: 'K11-04', fn: (d) => editJson(d, SCENARIOS, (o) => { const s = scenarioOf(o, CI); s.request = replaceOnce(s.request, 'на титул фон — фото уютной кофейни под заголовок, и ещё ', ''); }) },
  { name: 'golden: a tier form without a live base (scenario and copy)', tag: 'K11-04', fn: (d) => editScenario(d, DS, (s) => { s.tier.mustMatch[0] = 'form'; }) },
  { name: 'golden: a K11 item on a scenario outside the copy (remainder)', tag: 'K11-04', probe: 'remainder', fn: (d) => editJson(d, SCENARIOS, (o) => { scenarioOf(o, 'deck-gemini-onboarding').rubric[3].owner = 'K11'; }) },
  { name: 'golden: the bad «model name» sample passes (fixture and copy)', tag: 'K11-04', fn: (d) => { const from = 'Картинки рисуй в Nano Banana'; const to = 'Картинки рисуй сам'; editJson(d, FIXTURES, (o) => { const f = o.fixtures.find((x) => x.id === CI && x.output.includes(from)); f.output = f.output.replace(from, to); }); editJson(d, CONTRACT, (c) => { const f = c.golden.fixtures.find((x) => x.id === CI && x.output.includes(from)); f.output = f.output.replace(from, to); }); } },
  { name: 'golden: an extra fixture outside the copy (remainder)', tag: 'K11-04', probe: 'remainder', fn: (d) => editJson(d, FIXTURES, (o) => { o.fixtures.push({ id: DS, name: 'stray', source: 'synthetic', expectedPass: true, output: '```\nx\n```' }); }) },
  { name: 'golden: no minimal sample for DeepSeek (fixture and copy)', tag: 'K11-04', fn: (d) => { const drop = (arr) => arr.forEach((x) => { if (x.id === DS) delete x.minimal; }); editJson(d, FIXTURES, (o) => drop(o.fixtures)); editJson(d, CONTRACT, (c) => drop(c.golden.fixtures)); } },
  // K11-05
  { name: 'gate pieces: K11 dropped', tag: 'K11-05', fn: (d) => editJson(d, PIECES, (o) => { o.pieces = o.pieces.filter((p) => p !== 'K11'); }) },
];

// PRS-19 (owner K3): the scenario layer must name an existing item.
const PRS = [
  { name: 'PRS-19: a scenario layer that names no rubric item', fn: (d) => edit(d, SOURCES, (t) => replaceOnce(t, 'S (deck-chatgpt-images:S4)', 'S (deck-chatgpt-images:S9)')) },
  { name: 'PRS-19: a scenario layer of an unknown scenario', fn: (d) => edit(d, SOURCES, (t) => replaceOnce(t, 'S (deck-chatgpt-images:S3)', 'S (deck-no-such:S3)')) },
  { name: 'PRS-19: a free-text layer', fn: (d) => edit(d, SOURCES, (t) => replaceOnce(t, 'S (deck-chatgpt-images:S1)', 'scenario item')) },
];

let failed = 0;
let passed = 0;
const ok = (m) => { passed++; console.log(`PASS ${m}`); };
const bad = (m) => { failed++; console.log(`FAIL ${m}`); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'k11-prove-'));
function fresh() {
  const d = path.join(tmp, `t${Math.random().toString(36).slice(2, 8)}`);
  copyTree(ROOT, d);
  implement(d);
  return d;
}
try {
  const base = fresh();
  const t = run(base, TEST);
  if (t.code === 0) ok('BASE: test-visuals.js green on the implementation'); else bad(`BASE: test-visuals.js red on the implementation:\n${t.out.slice(0, 800)}`);
  const pc = run(base, CONTRACTS);
  if (pc.code === 0) ok('BASE: test-contracts.js green on the implementation'); else bad(`BASE: test-contracts.js red:\n${pc.out.split('\n').filter((l) => /FAIL|PRS/.test(l)).slice(0, 6).join('\n')}`);
  for (const m of MUTATIONS) {
    const d = fresh();
    try { m.fn(d); } catch (e) { bad(`MUTATE [${m.tag}] ${m.name}: not applied: ${e.message}`); continue; }
    const r = run(d, TEST);
    const tags = tagsOf(r.out);
    if (r.code !== 0 && tags.includes(m.tag)) ok(`MUTATE [${m.tag}] ${m.name}`);
    else bad(`MUTATE [${m.tag}] ${m.name}: ${r.code === 0 ? 'stayed green' : `failed otherwise: ${tags.join(', ')}`}`);
  }
  for (const m of PRS) {
    const d = fresh();
    try { m.fn(d); } catch (e) { bad(`MUTATE [PRS-19] ${m.name}: not applied: ${e.message}`); continue; }
    const r = run(d, CONTRACTS);
    if (r.code !== 0 && /\[PRS-19\]/.test(r.out)) ok(`MUTATE [PRS-19] ${m.name}`);
    else bad(`MUTATE [PRS-19] ${m.name}: ${r.code === 0 ? 'stayed green' : 'failed otherwise'}`);
  }
  const tags = new Set(MUTATIONS.map((m) => m.tag));
  for (const tag of ['K11-00', 'K11-01', 'K11-02', 'K11-03', 'K11-04', 'K11-05']) if (tags.has(tag)) ok(`META: ${tag} has a mutation`); else bad(`META: ${tag} has no mutation`);
  const meta = remainderMeta(rdJson(ROOT, CONTRACT).trace, MUTATIONS);
  for (const p of meta.missing) bad(`META: ${p.check} is kind list but has no remainder probe (a mutation that adds an element outside the set)`);
  if (!meta.missing.length) ok(`META: every list check has a remainder probe (${meta.lists.join(', ')})`);
  for (const p of meta.bites) bad(`META self-check: ${p}`);
  if (!meta.bites.length) ok('META self-check: the remainder META bites (a list row without a probe and the list checks without probes are reported)');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
