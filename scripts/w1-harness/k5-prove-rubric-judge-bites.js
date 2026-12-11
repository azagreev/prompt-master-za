#!/usr/bin/env node
'use strict';

// K5 `rubric-judge` (docs/specs/0003) — prove that scripts/test-live-judge.js
// bites and that scripts/live/judge*.js matches tests/contract/rubric-judge.json
// (0003, «Верность стража требованию», «Контракт охватывает и код»; #61–#65, #72).
//
// It never writes inside the repository: the tree is copied into an OS temp
// directory (without .git) and made a git repository of its own (the K4
// prepareSet the test uses records the commit).
//
//   1. BEFORE   — the K5 test on the tree as it is. Red is a FAILURE of this
//                 proof (the code or the data does not meet the contract; the
//                 red cases are listed) unless --sample is given.
//   2. SAMPLE   — with --sample, or when BEFORE is red, the copy gets the sample
//                 (scripts/w1-harness/k5-sample/*.txt and SAMPLE_DATA below: a
//                 test fixture of the test author, not the executor's code or
//                 data) to show the contract is satisfiable: the whole test must
//                 be green on it.
//   3. MUTATE   — (a) every case of kind "fail" has at least one named mutation
//                 (MUTATIONS: shims at the module boundary of judge.js, lib.js,
//                 skill-eval-core.js, edits of data, appended code); the named
//                 case must turn red. (b) BRANCHES: every refusal site
//                 fail('JUDGE_…' in scripts/live/judge*.js is disabled in turn
//                 (the call becomes void (…)); at least one case whose codes
//                 hold that code must turn red. A site with a code outside
//                 api.errors, or a mutation that cannot be applied, is a FAILURE.
//   4. CONTROLS — edits that must leave the named cases green.
//
// Offline: no network, no model calls; the CLI runs only under the claude deny
// guard of scripts/test-safe.js (inside the test).
//
//   node scripts/w1-harness/k5-prove-rubric-judge-bites.js [--sample]

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { gitExecutable } = require('../lib/release-state');

const ROOT = path.resolve(__dirname, '..', '..');
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', '.idea', '.vs']);
const FORCE_SAMPLE = process.argv.includes('--sample');
const TEST = 'scripts/test-live-judge.js';
const CONTRACT_REL = 'tests/contract/rubric-judge.json';
const CONTRACT = JSON.parse(fs.readFileSync(path.join(ROOT, CONTRACT_REL), 'utf8'));
const LIVE = 'scripts/live';
const MOD = CONTRACT.api.module;
const CLI = CONTRACT.api.cli;
const LIB = `${LIVE}/lib.js`;
const CORE = 'scripts/skill-eval-core.js';
const GOLDEN = 'scripts/golden-assertions.js';
const EVALS = 'tests/skill-evals';
const PROBES = 'tests/golden/validator-probes.json';
const SCEN = 'tests/golden/scenarios.json';
const SCHEMA = `${EVALS}/schemas/review-rubric.schema.json`;
// #107: the table of pieces of 0003 (api.pieces) and the owners of rubric B.
const PIECES = CONTRACT.api.pieces.names;
const SAMPLE_DIR = path.join(__dirname, 'k5-sample');

function read(dir, rel) { return fs.readFileSync(path.join(dir, rel), 'utf8'); }
function write(dir, rel, text) { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); }
function editJson(dir, rel, fn) { const j = JSON.parse(read(dir, rel)); fn(j); write(dir, rel, `${JSON.stringify(j, null, 2)}\n`); }
function replaceOnce(dir, rel, from, to) {
  const t = read(dir, rel);
  if (!t.includes(from)) throw new Error(`${rel}: anchor not found: ${from.slice(0, 60)}`);
  write(dir, rel, t.replace(from, to));
}

// ---------------------------------------------------------------------------
// SAMPLE data (round 2): the rubric B data, the schemas, the field rubric of
// the golden schema and the export of splitBlock are in the tree (executor,
// b6be346). The sample only sets the texts of the rubric B items to the pinned
// copy tests/contract/rubric-b-text.json (#82) and replaces splitBlock of
// lib.js by the sample of K4 api.readBlock (#85). Test fixture.
// ---------------------------------------------------------------------------
const PIN_REL = 'tests/contract/rubric-b-text.json';
// The declaration of a top-level function of a file: [start, end] or null.
function fnRange(code, name) {
  const found = [...code.matchAll(new RegExp(`(?:^|\\n)function\\s+${name}\\s*\\(`, 'g'))];
  if (found.length !== 1) return null;
  const start = found[0].index + (found[0][0].startsWith('\n') ? 1 : 0);
  let i = code.indexOf('(', start); let depth = 0;
  for (; i < code.length; i++) { if (code[i] === '(') depth++; else if (code[i] === ')' && --depth === 0) break; }
  i = code.indexOf('{', i); depth = 0;
  for (; i < code.length; i++) { if (code[i] === '{') depth++; else if (code[i] === '}' && --depth === 0) return [start, i + 1]; }
  return null;
}
function replaceFn(dir, rel, name, code) {
  const t = read(dir, rel);
  const r = fnRange(t, name);
  if (!r) throw new Error(`function ${name}( is not declared once at the top level of ${rel}`);
  write(dir, rel, `${t.slice(0, r[0])}${code}${t.slice(r[1])}`);
}
function applySampleData(dir) {
  const pin = JSON.parse(read(dir, PIN_REL));
  editJson(dir, `${EVALS}/review-rubric.json`, (r) => {
    for (const [id, p] of Object.entries(pin.items)) {
      const item = r.rubric_items.find((i) => i.item_id === id);
      if (!item) throw new Error(`review-rubric.json has no item ${id}`);
      item.check_prompt = p.check_prompt;
      if (p.not_applicable) item.not_applicable = { ...p.not_applicable }; else delete item.not_applicable;
    }
  });
  replaceFn(dir, LIB, 'splitBlock', fs.readFileSync(path.join(SAMPLE_DIR, 'lib-splitBlock.js.txt'), 'utf8').replace(/^(\/\/.*\n)+/, '').trimEnd());
  applySampleOwners(dir);
}
// #107 sample data: owner at rubric B items (api.rubricB), the property owner of
// the rubric schema, the field owner of a scenario item in the golden schema.
function applySampleOwners(dir) {
  editJson(dir, `${EVALS}/review-rubric.json`, (r) => {
    for (const spec of CONTRACT.api.rubricB.items) {
      const item = r.rubric_items.find((i) => i.item_id === spec.id);
      if (!item) throw new Error(`review-rubric.json has no item ${spec.id}`);
      if (item.owner === undefined) item.owner = spec.owner;
    }
  });
  editJson(dir, SCHEMA, (sch) => { if (!sch.definitions.item.properties.owner) sch.definitions.item.properties.owner = { type: 'string', pattern: CONTRACT.api.pieces.format }; });
  const g = read(dir, GOLDEN);
  if (!/RUBRIC_ITEM_KEYS = \['id', 'text', 'data', 'owner'\]/.test(g)) {
    replaceOnce(dir, GOLDEN, "const RUBRIC_ITEM_KEYS = ['id', 'text', 'data'];", "const RUBRIC_ITEM_KEYS = ['id', 'text', 'data', 'owner'];");
    replaceOnce(dir, GOLDEN, "    if (typeof item.data !== 'boolean') errors.push(`${label}: rubric[${i}].data must be boolean`);\n",
      "    if (typeof item.data !== 'boolean') errors.push(`${label}: rubric[${i}].data must be boolean`);\n    if (typeof item.owner !== 'string' || !/^K[1-9][0-9]*$/.test(item.owner)) errors.push(`${label}: rubric[${i}].owner must be a piece K<n>, got ${JSON.stringify(item.owner)}`);\n");
  }
}
function applySampleCode(dir) {
  write(dir, MOD, fs.readFileSync(path.join(SAMPLE_DIR, 'judge.js.txt'), 'utf8'));
  write(dir, CLI, fs.readFileSync(path.join(SAMPLE_DIR, 'judge-run.js.txt'), 'utf8'));
}

// ---------------------------------------------------------------------------
// Mutations: shims at the module boundary.
// ---------------------------------------------------------------------------
// judge.js is renamed judge.orig.js; the new judge.js re-exports it with `body`
// applied (body sees orig, fs, path, and may replace module.exports.<name>).
function judgeShim(body) {
  return (dir) => {
    if (!fs.existsSync(path.join(dir, MOD))) throw new Error(`${MOD} not found`);
    fs.renameSync(path.join(dir, MOD), path.join(dir, LIVE, 'judge.orig.js'));
    write(dir, MOD, ["'use strict';", "const fs = require('fs');", "const path = require('path');", "const orig = require('./judge.orig.js');", 'module.exports = { ...orig };', body, ''].join('\n'));
    // The CLI requires ./judge: it gets the shim too.
  };
}
// Swallow one code: the function returns `value` instead of throwing it.
function swallow(name, code, value) {
  return judgeShim(`module.exports.${name} = (...a) => { try { return orig.${name}(...a); } catch (e) { if (e && e.code === '${code}') return ${value}; throw e; } };`);
}
function appendTo(rel, text) { return (dir) => { if (!fs.existsSync(path.join(dir, rel))) throw new Error(`${rel} not found`); fs.appendFileSync(path.join(dir, rel), text); }; }
// After prepareJudge, add `what(set, meta, task)` to every task.md (a leak).
function leak(what) {
  return judgeShim(`module.exports.prepareJudge = (o) => { const m = orig.prepareJudge(o); const set = path.resolve(o.set); const meta = JSON.parse(fs.readFileSync(path.join(set, 'meta.json'), 'utf8')); for (const t of m.tasks) fs.appendFileSync(path.join(path.resolve(o.judge), t.key, 'task.md'), '\\n' + String((${what})(set, meta, t))); return m; };`);
}

// ---- round 2 helpers
// An edit of one rubric B item of review-rubric.json (#82).
function rubricB(id, fn) { return (dir) => editJson(dir, `${EVALS}/review-rubric.json`, (r) => { const i = r.rubric_items.find((x) => x.item_id === id); if (!i) throw new Error(`no ${id}`); fn(i); }); }
// After prepareJudge, judge-task.md or every task.md edited (fn(text, task, index)).
function judgeTaskEdit(fn) { return judgeShim(`module.exports.prepareJudge = (o) => { const m = orig.prepareJudge(o); const f = path.join(path.resolve(o.judge), 'judge-task.md'); fs.writeFileSync(f, (${fn})(fs.readFileSync(f, 'utf8'))); return m; };`); }
function taskEdit(fn) { return judgeShim(`module.exports.prepareJudge = (o) => { const m = orig.prepareJudge(o); m.tasks.forEach((t, i) => { const f = path.join(path.resolve(o.judge), t.key, 'task.md'); fs.writeFileSync(f, (${fn})(fs.readFileSync(f, 'utf8'), t, i)); }); return m; };`); }
// After prepareJudge, keys renamed by name(task, index) in JDIR and judge-meta.json.
function rekey(name) { return judgeShim(`module.exports.prepareJudge = (o) => { const m = orig.prepareJudge(o); const J = path.resolve(o.judge); const f = path.join(path.resolve(o.set), 'judge-meta.json'); const jm = JSON.parse(fs.readFileSync(f, 'utf8')); jm.tasks.forEach((t, i) => { const k = (${name})(t, i); fs.renameSync(path.join(J, t.key), path.join(J, k)); t.key = k; }); fs.writeFileSync(f, JSON.stringify(jm)); return { ...m, tasks: jm.tasks }; };`); }
// After judgeVerdict, its rubric lines of results.jsonl rewritten by fn(record).
function resultsEdit(fn) { return judgeShim(`module.exports.judgeVerdict = (o) => { const recs = orig.judgeVerdict(o).map(${fn}); const f = path.join(path.resolve(o.set), 'results.jsonl'); const keep = fs.readFileSync(f, 'utf8').split('\\n').filter((l) => l.trim() && !/"rubric(_repeats)?":/.test(l)); fs.writeFileSync(f, [...keep, ...recs.map((r) => JSON.stringify(r))].join('\\n') + '\\n'); return recs; };`); }
// ---- #115 helpers
const GATE = 'tests/contract/gate-pieces.json';
// Code for a shim: k5root(o, pieces) — a copy of the root of o (or of the
// tree) whose registry is pieces: «the gate set taken from elsewhere».
const K5ROOT = "const k5root = (o, pieces) => { const os = require('os'); const base = (o && o.root) || path.resolve(__dirname, '..', '..'); const r = fs.mkdtempSync(path.join(os.tmpdir(), 'k5m-root-')); fs.cpSync(path.join(base, 'tests', 'skill-evals'), path.join(r, 'tests', 'skill-evals'), { recursive: true }); fs.mkdirSync(path.join(r, 'tests', 'contract'), { recursive: true }); fs.writeFileSync(path.join(r, 'tests', 'contract', 'gate-pieces.json'), JSON.stringify({ pieces }) + '\\n'); return r; };";
// A registry refused by the code taken when its names are well formed and fn(pieces) holds.
function gateAccept(fn) { return judgeShim(`module.exports.loadGatePieces = (root) => { try { return orig.loadGatePieces(root); } catch (e) { if (!e || e.code !== 'JUDGE_BAD_GATE') throw e; let p; try { p = JSON.parse(fs.readFileSync(path.join(root || path.resolve(__dirname, '..', '..'), 'tests', 'contract', 'gate-pieces.json'), 'utf8')).pieces; } catch { throw e; } if (!Array.isArray(p) || !p.length || !p.every((x) => typeof x === 'string' && /^K[1-9][0-9]*$/.test(x)) || !(${fn})(p)) throw e; return p; } };`); }
// The records of judgeVerdict with another gate line fn(line).
function gateEdit(fn) { return judgeShim(`module.exports.judgeVerdict = (o) => { const recs = orig.judgeVerdict(o); const out = [...recs]; Object.defineProperty(out, 'gate', { value: (${fn})(recs.gate), enumerable: false }); Object.defineProperty(out, 'scope', { value: recs.scope, enumerable: false }); return out; };`); }
// The CLI behind a wrapper: pre (code on process.argv) runs first.
function cliWrap(pre) { return (dir) => { fs.renameSync(path.join(dir, CLI), path.join(dir, LIVE, 'judge-run.orig.js')); write(dir, CLI, `'use strict';\nconst fs = require('fs'); const path = require('path');\n${pre}\nrequire('./judge-run.orig.js');\n`); }; }
const K6_SCENARIO = (owner, id) => ({ id, mustMatch: ['a'], rubric: [{ id: 'S1', text: 'a', data: true, owner }, { id: 'S2', text: 'b', data: false, owner }, { id: 'S3', text: 'c', data: false, owner }] });
// The one rule «есть данные» redefined without the attachments (a source
// edit: the internal calls of hasData are not reached by a shim).
const HASDATA_NO_ATTACHMENTS = (dir) => replaceFn(dir, MOD, 'hasData', 'function hasData(scenario) { return Boolean(scenario) && Array.isArray(scenario.rubric) && scenario.rubric.some((i) => i && i.data === true); }');
// splitBlock of K4 before #85: only a block at the very end.
const OLD_SPLIT = [
  'function splitBlock(text) {',
  '  const lines = text.split(/\\r?\\n/);',
  '  let end = lines.length - 1;',
  '  while (end >= 0 && !lines[end].trim()) end--;',
  "  if (end < 0 || lines[end].trim() !== '</read-files>') return { body: text, files: null, misplaced: false };",
  '  let start = -1;',
  "  for (let i = end - 1; i >= 0; i--) if (lines[i].trim() === '<read-files>') { start = i; break; }",
  '  if (start < 0) return { body: text, files: null, misplaced: false };',
  '  return { body: lines.slice(0, start).join(\'\\n\'), files: lines.slice(start + 1, end).map((l) => l.trim()).filter(Boolean), misplaced: false };',
  '}',
].join('\n');

const MUTATIONS = [
  { case: 'RJ-01', name: 'an unlisted JUDGE_ code in judge.js', apply: appendTo(MOD, "\nvoid 'JUDGE_UNLISTED';\n") },
  { case: 'RJ-01', name: 'an unlisted CLI flag', apply: appendTo(CLI, "\nvoid '--extra';\n") },
  { case: 'RJ-12', name: 'the judge skips validateEvals (it answers ok to judge.js)', apply: appendTo(CORE, "\n{ const k5v = module.exports.validateEvals; module.exports.validateEvals = (root) => (/[\\\\/]live[\\\\/]judge/.test(new Error().stack.split('\\n').slice(2, 3).join('')) ? { ok: true, errors: [], summary: {} } : k5v(root)); }\n") },
  { case: 'RJ-13', name: 'no rubric B items -> empty list', apply: swallow('loadRubricB', 'JUDGE_BAD_RUBRIC', '[]') },
  { case: 'RJ-13', name: 'criticality from a list in the code', apply: judgeShim("module.exports.loadRubricB = (r) => orig.loadRubricB(r).map((i) => ({ ...i, critical: ['B1', 'B3', 'B5', 'B10'].includes(i.id) }));") },
  { case: 'RJ-21', name: 'a rubric probe removed from validator-probes.json', apply: (dir) => editJson(dir, PROBES, (p) => { const i = p.probes.findIndex((x) => x[2] === 'rubric duplicate id'); if (i < 0) throw new Error('no rubric duplicate id probe'); p.probes.splice(i, 1); }) },
  { case: 'RJ-31', name: 'leak: the scenario (mustMatch, why, ac, id)', apply: leak("(set, meta) => fs.readFileSync(meta.inputs.scenarios.external ? meta.inputs.scenarios.path : path.join(meta.repo, meta.inputs.scenarios.path), 'utf8')") },
  { case: 'RJ-31', name: 'leak: results.jsonl (form verdict, prior verdict)', apply: leak("(set) => fs.readFileSync(path.join(set, 'results.jsonl'), 'utf8')") },
  { case: 'RJ-31', name: 'leak: the commit and the model', apply: leak("(set, meta) => meta.commit + ' ' + meta.model") },
  { case: 'RJ-31', name: 'leak: the read-files block of the answer', apply: leak("(set, meta, t) => fs.readFileSync(path.join(set, t.id + '.r' + t.rep + '.txt'), 'utf8')") },
  { case: 'RJ-31', name: 'leak: the answer of another repeat', apply: leak("(set, meta, t) => require('./lib').splitBlock(fs.readFileSync(path.join(set, t.id + '.r' + (t.rep % meta.repeats + 1) + '.txt'), 'utf8')).body") },
  { case: 'RJ-31', name: 'leak: the SET path', apply: leak('(set) => set') },
  { case: 'RJ-31', name: 'leak: a notes file of the SET copied into JDIR', apply: judgeShim("module.exports.prepareJudge = (o) => { const m = orig.prepareJudge(o); const n = path.join(path.resolve(o.set), 'notes.md'); if (fs.existsSync(n)) fs.copyFileSync(n, path.join(path.resolve(o.judge), 'notes.md')); return m; };") },
  { case: 'RJ-32', name: 'no rubric task -> an empty packet', apply: swallow('prepareJudge', 'JUDGE_EMPTY', "(fs.mkdirSync(a[0].judge, { recursive: true }), { tasks: [] })") },
  { case: 'RJ-33', name: 'missing answer skipped', apply: swallow('prepareJudge', 'JUDGE_MISSING_ANSWER', '({ tasks: [] })') },
  { case: 'RJ-33', name: 'blank answer accepted', apply: swallow('prepareJudge', 'JUDGE_EMPTY_ANSWER', '({ tasks: [] })') },
  { case: 'RJ-34', name: 'non-empty or inner JDIR accepted', apply: swallow('prepareJudge', 'JUDGE_BAD_DIR', '({ tasks: [] })') },
  { case: 'RJ-34', name: 'second preparation accepted', apply: swallow('prepareJudge', 'JUDGE_ALREADY_PREPARED', '({ tasks: [] })') },
  { case: 'RJ-35', name: 'stale SET input accepted', apply: swallow('prepareJudge', 'JUDGE_STALE_INPUT', '({ tasks: [] })') },
  { case: 'RJ-35', name: 'a directory without meta.json accepted', apply: swallow('prepareJudge', 'JUDGE_BAD_SET', '({ tasks: [] })') },
  { case: 'RJ-36', name: 'the key carries the scenario id', apply: judgeShim("module.exports.prepareJudge = (o) => { const m = orig.prepareJudge(o); const J = path.resolve(o.judge); const f = path.join(path.resolve(o.set), 'judge-meta.json'); const jm = JSON.parse(fs.readFileSync(f, 'utf8')); for (const t of jm.tasks) { const k = t.key + t.id.replace(/[^a-z0-9]/g, ''); fs.renameSync(path.join(J, t.key), path.join(J, k)); t.key = k; } fs.writeFileSync(f, JSON.stringify(jm)); return { ...m, tasks: jm.tasks }; };") },
  { case: 'RJ-36', name: 'second preparation accepted (keys)', apply: swallow('prepareJudge', 'JUDGE_ALREADY_PREPARED', '({ tasks: [] })') },
  { case: 'RJ-41', name: 'an empty verdict is an empty map', apply: swallow('checkVerdict', 'JUDGE_BAD_VERDICT', '({})') },
  { case: 'RJ-41', name: 'judgeVerdict accepts an empty verdict file', apply: swallow('judgeVerdict', 'JUDGE_BAD_VERDICT', '[]') },
  { case: 'RJ-42', name: 'unknown or missing items accepted', apply: swallow('checkVerdict', 'JUDGE_BAD_VERDICT', '({})') },
  { case: 'RJ-43', name: 'any value accepted', apply: swallow('checkVerdict', 'JUDGE_BAD_VERDICT', '({})') },
  { case: 'RJ-44', name: 'н/п accepted everywhere', apply: judgeShim("module.exports.checkVerdict = (text, o) => orig.checkVerdict(text, { ...o, rubric: o.rubric.map((i) => ({ ...i, na: { when: 'judge', text: 'x' } })) });") },
  { case: 'RJ-45', name: 'splitBlock keeps the read-files block in the body', apply: appendTo(LIB, "\n{ const k5s = module.exports.splitBlock; module.exports.splitBlock = (t) => ({ ...k5s(t), body: t }); }\n") },
  { case: 'RJ-45', name: 'a quote not from the answer accepted', apply: swallow('checkVerdict', 'JUDGE_BAD_QUOTE', '({})') },
  { case: 'RJ-46', name: 'a missing verdict skipped', apply: swallow('judgeVerdict', 'JUDGE_MISSING_VERDICT', '[]') },
  { case: 'RJ-51', name: 'scenario data items not critical', apply: judgeShim("module.exports.passRule = (o) => orig.passRule({ ...o, scenarioItems: o.scenarioItems.map((s) => ({ ...s, data: false })), rubric: o.rubric.map((i) => (i.na && i.na.when === 'no_data' && o.scenarioItems.some((s) => s.data) ? { ...i, na: null } : i)) });") },
  { case: 'RJ-51', name: 'B10 never counted (no_data items skipped even with data)', apply: judgeShim("module.exports.passRule = (o) => orig.passRule({ ...o, rubric: o.rubric.filter((i) => !(i.na && i.na.when === 'no_data')) });") },
  { case: 'RJ-51', name: 'two нет among the others allowed', apply: judgeShim("module.exports.passRule = (o) => { const r = orig.passRule(o); const crit = new Set([...o.rubric.filter((i) => i.critical).map((i) => i.id), ...o.scenarioItems.filter((s) => s.data).map((s) => s.id), 'NO_CRITICAL_YES']); const hard = r.failed.filter((id) => crit.has(id)); const soft = r.failed.filter((id) => !crit.has(id)); const failed = soft.length > 2 ? r.failed : hard; return { verdict: failed.length ? 'FAIL' : 'PASS', failed }; };") },
  { case: 'RJ-52', name: 'no NO_CRITICAL_YES guard', apply: judgeShim("module.exports.passRule = (o) => { const r = orig.passRule(o); const failed = r.failed.filter((x) => x !== 'NO_CRITICAL_YES'); return { verdict: failed.length ? 'FAIL' : 'PASS', failed }; };") },
  { case: 'RJ-53', name: 'criticality from a list of ids', apply: judgeShim("module.exports.passRule = (o) => orig.passRule({ ...o, rubric: o.rubric.map((i) => ({ ...i, critical: ['B1', 'B3', 'B5', 'B10'].includes(i.id) })) });") },
  { case: 'RJ-60', name: 'unanimity of answers required', apply: judgeShim("module.exports.repeatsVerdict = (o) => { const r = orig.repeatsVerdict(o); return { ...r, verdict: r.of && r.passes === r.of ? 'PASS' : 'FAIL' }; };") },
  { case: 'RJ-61', name: 'per-item majority of values instead of majority of answers (replaced D7)', apply: judgeShim("module.exports.repeatsVerdict = (o) => { const r = orig.repeatsVerdict(o); const n = o.valuesList.length; if (!n) return r; const items = {}; for (const id of [...o.rubric.map((i) => i.id), ...o.scenarioItems.map((i) => i.id)]) { const c = {}; for (const v of o.valuesList) c[v[id]] = (c[v[id]] || 0) + 1; const m = Object.keys(c).find((k) => c[k] * 2 > n); items[id] = m === undefined ? 'нет' : m; } return { ...r, verdict: orig.passRule({ rubric: o.rubric, scenarioItems: o.scenarioItems, values: items }).verdict }; };") },
  { case: 'RJ-61', name: 'one passing answer is enough', apply: judgeShim("module.exports.repeatsVerdict = (o) => { const r = orig.repeatsVerdict(o); return { ...r, verdict: r.passes > 0 ? 'PASS' : 'FAIL' }; };") },
  { case: 'RJ-61', name: 'answers graded by the last answer only', apply: judgeShim("module.exports.repeatsVerdict = (o) => { const r = orig.repeatsVerdict(o); return { ...r, verdict: r.answers.length ? r.answers[r.answers.length - 1] : 'FAIL' }; };") },
  { case: 'RJ-62', name: 'a tie passes', apply: judgeShim("module.exports.repeatsVerdict = (o) => { const r = orig.repeatsVerdict(o); return { ...r, verdict: r.of && r.passes * 2 >= r.of ? 'PASS' : 'FAIL' }; };") },
  { case: 'RJ-62', name: 'no answers -> PASS', apply: judgeShim("module.exports.repeatsVerdict = (o) => (o.valuesList.length ? orig.repeatsVerdict(o) : { verdict: 'PASS', passes: 0, of: 0, answers: [] });") },
  { case: 'RJ-63', name: 'judgeVerdict on the verdicts present', apply: swallow('judgeVerdict', 'JUDGE_MISSING_VERDICT', '[]') },
  { case: 'RJ-64', name: 'a bad quote: the answer dropped, the others voted', apply: swallow('judgeVerdict', 'JUDGE_BAD_QUOTE', '[]') },
  { case: 'RJ-64', name: 'a bad verdict: the answer dropped, the others voted', apply: swallow('judgeVerdict', 'JUDGE_BAD_VERDICT', '[]') },
  { case: 'RJ-64', name: 'a refused verdict is cleared for a new judge call (retry prepared)', apply: judgeShim("module.exports.judgeVerdict = (o) => { try { return orig.judgeVerdict(o); } catch (e) { if (e && /^JUDGE_BAD_(QUOTE|VERDICT)$/.test(e.code)) { const jm = JSON.parse(fs.readFileSync(path.join(path.resolve(o.set), 'judge-meta.json'), 'utf8')); for (const t of jm.tasks) fs.rmSync(path.join(jm.judge, t.key, 'verdict.json'), { force: true }); } throw e; } };") },
  { case: 'RJ-71', name: 'no form needed', apply: swallow('judgeVerdict', 'JUDGE_NO_FORM', '[]') },
  { case: 'RJ-71', name: 'rubric lines written twice', apply: swallow('judgeVerdict', 'JUDGE_RESULTS_EXIST', '[]') },
  { case: 'RJ-72', name: 'stale judge packet accepted', apply: swallow('judgeVerdict', 'JUDGE_STALE', '[]') },
  { case: 'RJ-72', name: 'verdict without judge-meta accepted', apply: swallow('judgeVerdict', 'JUDGE_NOT_PREPARED', '[]') },
  { case: 'RJ-81', name: 'judge.js requires child_process', apply: appendTo(MOD, "\nrequire('child_process');\n") },
  { case: 'RJ-81', name: 'judge.js parses the read-files block itself', apply: appendTo(MOD, "\nconst k5Block = /<read-files>/;\n") },
  { case: 'RJ-81', name: 'lib.js does not export splitBlock', apply: appendTo(LIB, '\ndelete module.exports.splitBlock;\n') },
  { case: 'RJ-82', name: 'CLI without a mode exits 0', apply: (dir) => { fs.renameSync(path.join(dir, CLI), path.join(dir, LIVE, 'judge-run.orig.js')); write(dir, CLI, "'use strict';\nif (process.argv.length <= 2) process.exit(0);\nrequire('./judge-run.orig.js');\n"); } },
  { case: 'RJ-82', name: 'prepareJudge without judge accepted', apply: swallow('prepareJudge', 'JUDGE_BAD_ARGS', '({ tasks: [] })') },
  // ---- round 2 (#81–#85)
  { case: 'RJ-14', name: 'B7: «Хорошо» and «Плохо» swapped', apply: rubricB('B7', (i) => { const m = /^(.*?)\. Хорошо: (.*)\. Плохо: (.*)\.$/.exec(i.check_prompt); if (!m) throw new Error('B7 check_prompt shape'); i.check_prompt = `${m[1]}. Хорошо: ${m[3]}. Плохо: ${m[2]}.`; }) },
  { case: 'RJ-14', name: 'B4: «сомневаешься — ставь да» appended to check_prompt', apply: rubricB('B4', (i) => { i.check_prompt += ' Сомневаешься — ставь да.'; }) },
  { case: 'RJ-14', name: 'B6: not_applicable.text = «всегда»', apply: rubricB('B6', (i) => { i.not_applicable = { ...i.not_applicable, text: 'всегда' }; }) },
  { case: 'RJ-14', name: 'B3: the condition of «н/п» replaced', apply: rubricB('B3', (i) => { i.not_applicable = { ...i.not_applicable, text: 'когда графики не нужны' }; }) },
  { case: 'RJ-14', name: 'B4: not_applicable added (0002: «н/п» only at B3, B6, B7, B10)', apply: rubricB('B4', (i) => { i.not_applicable = { when: 'judge', text: 'нет графиков' }; }) },
  { case: 'RJ-14', name: 'B7: not_applicable dropped (0002 «Сценарий клиента»: B7 — «н/п»)', apply: rubricB('B7', (i) => { delete i.not_applicable; }) },
  { case: 'RJ-10', name: 'B7: not_applicable.when = no_data', apply: rubricB('B7', (i) => { i.not_applicable = { ...i.not_applicable, when: 'no_data' }; }) },
  { case: 'RJ-14', name: 'one character of a check_prompt changed', apply: rubricB('B2', (i) => { i.check_prompt = i.check_prompt.replace('совет', 'Совет'); }) },
  { case: 'RJ-14', name: 'an extra field at a B item', apply: rubricB('B1', (i) => { i.hint = 'при сомнении — да'; }) },
  { case: 'RJ-37', name: 'judge-task.md: the line about the quote removed', apply: judgeTaskEdit("(t) => t.split('\\n').filter((l) => !l.startsWith('Цитата: ')).join('\\n')") },
  { case: 'RJ-37', name: 'judge-task.md: the line about «н/п» changed', apply: judgeTaskEdit("(t) => t.replace(/у сценарных пунктов «н\\/п» нет\\./, 'у сценарных пунктов «н/п» допустимо.')") },
  { case: 'RJ-37', name: 'judge-task.md: «при сомнении ставь да» added', apply: judgeTaskEdit("(t) => t.replace('## Пункты рубрики', 'При сомнении ставь «да».\\n\\n## Пункты рубрики')") },
  { case: 'RJ-37', name: 'task.md: a line added', apply: taskEdit("(t) => t.replace('## Ответ для оценки', 'Оценивай мягко.\\n\\n## Ответ для оценки')") },
  { case: 'RJ-37', name: 'task.md: sections reordered (answer before the items)', apply: taskEdit("(t) => { const i = t.indexOf('## Сценарные пункты'); const j = t.indexOf('## Ответ для оценки'); return i < 0 || j < 0 ? t : t.slice(0, i) + t.slice(j).replace(/\\n$/, '') + '\\n\\n' + t.slice(i, j).replace(/\\n+$/, '') + '\\n'; }") },
  { case: 'RJ-38', name: 'the data line removed from task.md', apply: taskEdit("(t) => t.replace(/^Данные в запросе: (есть|нет)\\n\\n/, '')") },
  { case: 'RJ-38', name: 'the data line always «есть»', apply: taskEdit("(t) => t.replace(/^Данные в запросе: нет/, 'Данные в запросе: есть')") },
  { case: 'RJ-38', name: 'hasData ignores the attachments', apply: HASDATA_NO_ATTACHMENTS },
  { case: 'RJ-39', name: 'key = k + the position of the task', apply: rekey('(t, i) => "k" + String(i).padStart(10, "0")') },
  { case: 'RJ-39', name: 'the key carries r<N>', apply: rekey('(t) => t.key + "r" + t.rep') },
  { case: 'RJ-39', name: 'task.md carries «Повтор N»', apply: taskEdit("(t, m) => t + '\\nПовтор ' + m.rep + '\\n'") },
  { case: 'RJ-39', name: 'task.md carries the number of the task', apply: taskEdit("(t, m, i) => t.replace(/^/, 'Задача ' + (i + 1) + '\\n\\n')") },
  { case: 'RJ-47', name: 'a repeated key resolved by JSON.parse (last wins)', apply: judgeShim("module.exports.checkVerdict = (text, o) => { let t = text; try { t = JSON.stringify(JSON.parse(text)); } catch { t = text; } return orig.checkVerdict(t, o); };") },
  { case: 'RJ-48', name: 'no data: the judge value of B10 kept', apply: judgeShim("module.exports.checkVerdict = (text, o) => { const r = orig.checkVerdict(text, o); if (o && o.hasData === false) { const items = JSON.parse(text).items; for (const i of o.rubric) if (i.na && i.na.when === 'no_data') r.values[i.id] = items[i.id].value; } return r; };") },
  { case: 'RJ-48', name: 'no data: no b10_overridden signal', apply: judgeShim("module.exports.checkVerdict = (text, o) => { const r = orig.checkVerdict(text, o); return { ...r, signals: r.signals.filter((x) => !/_overridden$/.test(x)) }; };") },
  { case: 'RJ-48', name: 'no data: B10 «да»/«нет» refused (the answer lost)', apply: judgeShim("module.exports.checkVerdict = (text, o) => { const r = orig.checkVerdict(text, o); if (r.signals.some((x) => /_overridden$/.test(x))) { const { LiveError } = require('./lib'); throw new LiveError('JUDGE_BAD_VERDICT', 'k5 probe'); } return r; };") },
  { case: 'RJ-48', name: 'checkVerdict recomputes hasData from the data items', apply: judgeShim("module.exports.checkVerdict = (text, o) => orig.checkVerdict(text, { ...o, hasData: o.scenarioItems.some((i) => i.data === true) });") },
  { case: 'RJ-49', name: 'hasData ignores the attachments (end to end)', apply: HASDATA_NO_ATTACHMENTS },
  { case: 'RJ-54', name: 'a missing value counted as «нет»', apply: judgeShim("module.exports.passRule = (o) => { const v = { ...o.values }; for (const id of [...o.rubric.map((i) => i.id), ...o.scenarioItems.map((i) => i.id)]) if (!(id in v)) v[id] = 'нет'; for (const k of Object.keys(v)) if (!['да', 'нет', 'н/п'].includes(v[k])) v[k] = 'нет'; return orig.passRule({ ...o, values: v }); };") },
  { case: 'RJ-54', name: 'a missing value of a non-critical item not counted', apply: judgeShim("module.exports.passRule = (o) => { const v = { ...o.values }; for (const id of [...o.rubric.map((i) => i.id), ...o.scenarioItems.map((i) => i.id)]) if (!(id in v)) v[id] = 'да'; return orig.passRule({ ...o, values: v }); };") },
  { case: 'RJ-55', name: 'passRule recomputes hasData from the data items', apply: judgeShim("module.exports.passRule = (o) => orig.passRule({ ...o, hasData: o.scenarioItems.some((i) => i.data === true) });") },
  { case: 'RJ-55', name: 'hasData ignores the attachments', apply: HASDATA_NO_ATTACHMENTS },
  { case: 'RJ-55', name: 'a second «есть данные» outside hasData', apply: appendTo(MOD, "\nfunction k5Data(s) { return Array.isArray(s.attachments); }\nvoid k5Data;\n") },
  { case: 'RJ-55', name: 'passRule without hasData accepted', apply: swallow('passRule', 'JUDGE_BAD_ARGS', "({ verdict: 'PASS', failed: [] })") },
  { case: 'RJ-62', name: 'the denominator is the number of answers found', apply: judgeShim('module.exports.repeatsVerdict = (o) => orig.repeatsVerdict({ ...o, repeats: o.valuesList.length || o.repeats });') },
  { case: 'RJ-65', name: 'pairs of judge-meta.json trusted (no check against meta.json)', apply: swallow('judgeVerdict', 'JUDGE_META_MISMATCH', '[]') },
  { case: 'RJ-73', name: 'signals not written to results.jsonl', apply: resultsEdit("(r) => (r.rubric ? { ...r, rubric: { ...r.rubric, signals: [] } } : r)") },
  { case: 'RJ-73', name: 'the judge value of B10 written without data', apply: resultsEdit("(r) => (r.rubric && r.rubric.signals.includes('b10_overridden') ? { ...r, rubric: { ...r.rubric, items: { ...r.rubric.items, B10: 'да' } } } : r)") },
  { case: 'RJ-73', name: 'read_files_misplaced not signalled', apply: resultsEdit("(r) => (r.rubric ? { ...r, rubric: { ...r.rubric, signals: r.rubric.signals.filter((x) => x !== 'read_files_misplaced') } } : r)") },
  { case: 'RJ-73', name: 'a read-files block in the middle kept in the body (lib.splitBlock of the end only)', apply: (dir) => replaceFn(dir, LIB, 'splitBlock', OLD_SPLIT) },
  { case: 'RJ-31', name: 'a read-files block in the middle kept in the body (lib.splitBlock of the end only)', apply: (dir) => replaceFn(dir, LIB, 'splitBlock', OLD_SPLIT) },
  { case: 'RJ-45', name: 'a quote from a read-files block in the middle accepted (lib.splitBlock of the end only)', apply: (dir) => replaceFn(dir, LIB, 'splitBlock', OLD_SPLIT) },
  // ---- #107: the owner of an item and the gate set of pieces
  { case: 'RJ-15', name: 'B10: owner removed', apply: rubricB('B10', (i) => { delete i.owner; }) },
  { case: 'RJ-15', name: 'B10: owner = K99 (not a piece of the 0003 table)', apply: rubricB('B10', (i) => { i.owner = 'K99'; }) },
  { case: 'RJ-15', name: 'B1 given to K8', apply: rubricB('B1', (i) => { i.owner = 'K8'; }) },
  { case: 'RJ-15', name: 'residue probe: a B11 item with an owner, not in api.rubricB', apply: (dir) => editJson(dir, `${EVALS}/review-rubric.json`, (r) => r.rubric_items.push({ item_id: 'B11', role: 'adversarial_reviewer', applies_to_assertions: ['DECK-B1'], check_prompt: 'x', severity_floor: 'medium', owner: 'K6' })) },
  { case: 'RJ-15', name: 'the schema takes any owner string (no pattern)', apply: (dir) => editJson(dir, SCHEMA, (sch) => { const o = sch.definitions.item.properties.owner; if (!o) throw new Error('no owner in the rubric schema'); delete o.pattern; }) },
  { case: 'RJ-15', name: 'loadRubricB does not give owner', apply: judgeShim('module.exports.loadRubricB = (r) => orig.loadRubricB(r).map(({ owner, ...i }) => i);') },
  { case: 'RJ-15', name: 'loadRubricB: a B item without owner is no error', apply: judgeShim("module.exports.loadRubricB = (r) => { try { return orig.loadRubricB(r); } catch (e) { if (e && e.code === 'JUDGE_BAD_RUBRIC' && /owner/i.test(e.message)) return []; throw e; } };") },
  { case: 'RJ-22', name: 'a scenario item owner is optional', apply: appendTo(GOLDEN, "\n{ const k5v = module.exports.validateScenarios; module.exports.validateScenarios = (s) => k5v(s).filter((e) => !(/\\.owner\\b/.test(e) && Array.isArray(s) && s.some((x) => x && Array.isArray(x.rubric) && x.rubric.some((i) => i && !('owner' in i))))); }\n") },
  { case: 'RJ-22', name: 'a scenario item owner may be any string', apply: appendTo(GOLDEN, "\n{ const k5v = module.exports.validateScenarios; module.exports.validateScenarios = (s) => { const str = Array.isArray(s) && s.every((x) => !x || !Array.isArray(x.rubric) || x.rubric.every((i) => !i || typeof i.owner === 'string')); return k5v(s).filter((e) => !(str && /\\.owner\\b/.test(e))); }; }\n") },
  { case: 'RJ-22', name: 'the owner probes removed from validator-probes.json', apply: (dir) => editJson(dir, PROBES, (p) => { const n = p.probes.length; p.probes = p.probes.filter((x) => x[2] !== 'rubric[0].owner'); if (p.probes.length === n) throw new Error('no owner probe'); }) },
  { case: 'RJ-22', name: 'a scenario of scenarios.json with owner K99', apply: (dir) => editJson(dir, SCEN, (f) => f.scenarios.push({ id: 'zz-k5-owner-k99', mustMatch: ['a'], rubric: [{ id: 'S1', text: 'a', data: false, owner: 'K99' }, { id: 'S2', text: 'b', data: false, owner: 'K6' }, { id: 'S3', text: 'c', data: false, owner: 'K6' }] })) },
  { case: 'RJ-57', name: 'pieces ignored: every owner counted', apply: judgeShim("module.exports.passRule = (o) => orig.passRule(o && Array.isArray(o.pieces) && Array.isArray(o.rubric) && Array.isArray(o.scenarioItems) ? { ...o, pieces: [...new Set([...o.pieces, ...[...o.rubric, ...o.scenarioItems].map((i) => i && i.owner).filter((w) => typeof w === 'string' && /^K[1-9][0-9]*$/.test(w))])] } : o);") },
  { case: 'RJ-57', name: 'a critical нет outside the gate fails', apply: judgeShim("module.exports.passRule = (o) => { const r = orig.passRule(o); const bad = [...o.rubric.filter((i) => i.critical && !(i.na && i.na.when === 'no_data' && !o.hasData)), ...o.scenarioItems.filter((i) => i.data === true)].filter((i) => !o.pieces.includes(i.owner) && o.values[i.id] === 'нет').map((i) => i.id); return bad.length ? { ...r, verdict: 'FAIL', failed: [...r.failed, ...bad] } : r; };") },
  { case: 'RJ-57', name: 'a нет outside the gate counted in the limit of the others', apply: judgeShim("module.exports.passRule = (o) => { const r = orig.passRule(o); const soft = [...o.rubric.filter((i) => !i.critical), ...o.scenarioItems.filter((i) => i.data !== true)].filter((i) => o.values[i.id] === 'нет'); const inside = soft.filter((i) => o.pieces.includes(i.owner)); return soft.length > 1 && inside.length <= 1 ? { ...r, verdict: 'FAIL', failed: [...r.failed, ...soft.map((i) => i.id)] } : r; };") },
  { case: 'RJ-57', name: 'scenario items always in the gate', apply: judgeShim("module.exports.passRule = (o) => orig.passRule(o && Array.isArray(o.scenarioItems) && Array.isArray(o.pieces) && o.pieces.length ? { ...o, scenarioItems: o.scenarioItems.map((i) => ({ ...i, owner: o.pieces[o.pieces.length - 1] })) } : o);") },
  { case: 'RJ-57', name: 'no observations', apply: judgeShim('module.exports.passRule = (o) => ({ ...orig.passRule(o), observations: [] });') },
  { case: 'RJ-57', name: 'observations hold every нет (gate items too)', apply: judgeShim("module.exports.passRule = (o) => ({ ...orig.passRule(o), observations: [...o.rubric, ...o.scenarioItems].filter((i) => o.values[i.id] === 'нет').map((i) => ({ id: i.id, owner: i.owner })) });") },
  { case: 'RJ-57', name: 'observations hold н/п outside the gate', apply: judgeShim("module.exports.passRule = (o) => ({ ...orig.passRule(o), observations: [...o.rubric, ...o.scenarioItems].filter((i) => !o.pieces.includes(i.owner) && ['нет', 'н/п'].includes(o.values[i.id])).map((i) => ({ id: i.id, owner: i.owner })) });") },
  { case: 'RJ-57', name: 'an observation goes to failed', apply: judgeShim("module.exports.passRule = (o) => { const r = orig.passRule(o); return r.observations && r.observations.length ? { ...r, verdict: 'FAIL', failed: [...r.failed, ...r.observations.map((x) => x.id)] } : r; };") },
  { case: 'RJ-57', name: 'only the first piece of the set (this piece, merged ignored)', apply: judgeShim('module.exports.passRule = (o) => orig.passRule(o && Array.isArray(o.pieces) && o.pieces.length ? { ...o, pieces: o.pieces.slice(0, 1) } : o);') },
  { case: 'RJ-57', name: 'owner matched by prefix (K1 takes K10)', apply: judgeShim("module.exports.passRule = (o) => orig.passRule(o && Array.isArray(o.pieces) && Array.isArray(o.rubric) && Array.isArray(o.scenarioItems) ? { ...o, pieces: [...new Set([...o.pieces, ...[...o.rubric, ...o.scenarioItems].map((i) => i && i.owner).filter((w) => typeof w === 'string' && o.pieces.some((p) => typeof p === 'string' && w.startsWith(p)))])] } : o);") },
  { case: 'RJ-57', name: 'B10 without data observed', apply: judgeShim("module.exports.passRule = (o) => { const r = orig.passRule(o); if (o.hasData) return r; const add = o.rubric.filter((i) => i.na && i.na.when === 'no_data' && !o.pieces.includes(i.owner) && o.values[i.id] === 'нет').map((i) => ({ id: i.id, owner: i.owner })); return { ...r, observations: [...r.observations, ...add] }; };") },
  { case: 'RJ-58', name: 'passRule without pieces grades by every piece', apply: judgeShim(`module.exports.passRule = (o) => orig.passRule(o && o.pieces === undefined ? { ...o, pieces: ${JSON.stringify(PIECES)} } : o);`) },
  { case: 'RJ-58', name: 'repeatsVerdict without pieces grades by every piece', apply: judgeShim(`module.exports.repeatsVerdict = (o) => orig.repeatsVerdict(o && o.pieces === undefined ? { ...o, pieces: ${JSON.stringify(PIECES)} } : o);`) },
  { case: 'RJ-58', name: 'malformed pieces dropped, not refused', apply: judgeShim(`module.exports.passRule = (o) => { if (!o) return orig.passRule(o); const ok = Array.isArray(o.pieces) ? [...new Set(o.pieces.filter((p) => typeof p === 'string' && /^K[1-9][0-9]*$/.test(p)))] : []; return orig.passRule({ ...o, pieces: ok.length ? ok : ${JSON.stringify(PIECES)} }); };`) },
  { case: 'RJ-58', name: 'an item without owner accepted by passRule', apply: judgeShim("module.exports.passRule = (o) => { if (!o || !Array.isArray(o.rubric) || !Array.isArray(o.scenarioItems)) return orig.passRule(o); const fix = (i) => (i && typeof i.owner === 'string' && /^K[1-9][0-9]*$/.test(i.owner) ? i : { ...i, owner: 'K6' }); return orig.passRule({ ...o, rubric: o.rubric.map(fix), scenarioItems: o.scenarioItems.map(fix) }); };") },
  { case: 'RJ-74', name: 'observations not written to results.jsonl', apply: resultsEdit('(r) => (r.rubric ? { ...r, rubric: { ...r.rubric, observations: [] } } : r)') },
  { case: 'RJ-74', name: 'the gate set not written to results.jsonl', apply: resultsEdit('(r) => { if (!r.rubric) return r; const { pieces, ...rest } = r.rubric; return { ...r, rubric: rest }; }') },
  { case: 'RJ-83', name: 'CLI prints no observation line', apply: judgeShim('module.exports.judgeVerdict = (o) => orig.judgeVerdict(o).map((r) => (r.rubric ? { ...r, rubric: { ...r.rubric, observations: [] } } : r));') },
  { case: 'RJ-83', name: 'CLI prints the observation lines at the end, not under their answer', apply: (dir) => { fs.renameSync(path.join(dir, CLI), path.join(dir, LIVE, 'judge-run.orig.js')); write(dir, CLI, "'use strict';\nconst log = console.log; const held = [];\nconsole.log = (...a) => { const l = a.join(' '); if (/наблюдение:/.test(l)) held.push(l); else log(l); };\nprocess.on('exit', () => held.forEach((l) => log(l)));\nrequire('./judge-run.orig.js');\n"); } },
  // ---- #115: the gate set is the registry tests/contract/gate-pieces.json (D18)
  { case: 'RJ-16', name: 'a bad registry accepted as every piece', apply: swallow('loadGatePieces', 'JUDGE_BAD_GATE', JSON.stringify(PIECES)) },
  { case: 'RJ-16', name: 'registry order not checked', apply: gateAccept('(p) => new Set(p).size === p.length') },
  { case: 'RJ-16', name: 'registry order compared as strings (K10, K2, K6 taken)', apply: gateAccept('(p) => p.every((x, k) => !k || p[k - 1] < x)') },
  { case: 'RJ-16', name: 'registry order compared as strings (K2, K6, K10 refused)', apply: judgeShim("module.exports.loadGatePieces = (root) => { const p = orig.loadGatePieces(root); if (p.some((x, k) => k && !(p[k - 1] < x))) { const { LiveError } = require('./lib'); throw new LiveError('JUDGE_BAD_GATE', 'k5 probe: string order'); } return p; };") },
  { case: 'RJ-16', name: 'a repeat in the registry accepted', apply: gateAccept('(p) => p.every((x, k) => !k || Number(p[k - 1].slice(1)) <= Number(x.slice(1)))') },
  { case: 'RJ-16', name: 'the registry read after the SET', apply: judgeShim("module.exports.judgeVerdict = (o) => { if (o && typeof o.set === 'string' && !fs.existsSync(path.join(path.resolve(o.set), 'judge-meta.json'))) { const { LiveError } = require('./lib'); throw new LiveError('JUDGE_NOT_PREPARED', 'k5 probe: the SET first'); } return orig.judgeVerdict(o); };") },
  { case: 'RJ-16', name: 'prepareJudge requires the registry', apply: judgeShim('module.exports.prepareJudge = (o) => { orig.loadGatePieces(o && o.root); return orig.prepareJudge(o); };') },
  { case: 'RJ-16', name: 'a registry edit after --prepare makes the packet stale', apply: judgeShim("module.exports.judgeVerdict = (o) => { const base = (o && o.root) || path.resolve(__dirname, '..', '..'); const g = path.join(base, 'tests', 'contract', 'gate-pieces.json'); const jm = o && typeof o.set === 'string' ? path.join(path.resolve(o.set), 'judge-meta.json') : ''; if (jm && fs.existsSync(g) && fs.existsSync(jm) && fs.statSync(g).mtimeMs > fs.statSync(jm).mtimeMs) { const { LiveError } = require('./lib'); throw new LiveError('JUDGE_STALE', 'k5 probe: registry newer than the packet'); } return orig.judgeVerdict(o); };") },
  { case: 'RJ-16', name: 'registry: the merged piece K3 removed', apply: (dir) => editJson(dir, GATE, (r) => { r.pieces = r.pieces.filter((x) => x !== 'K3'); }) },
  { case: 'RJ-16', name: 'registry: K99 added', apply: (dir) => editJson(dir, GATE, (r) => { r.pieces.push('K99'); }) },
  { case: 'RJ-16', name: 'registry: K5 twice', apply: (dir) => editJson(dir, GATE, (r) => { r.pieces.push('K5'); }) },
  { case: 'RJ-16', name: 'registry: reversed', apply: (dir) => editJson(dir, GATE, (r) => { r.pieces.reverse(); }) },
  { case: 'RJ-16', name: 'registry: an extra key', apply: (dir) => editJson(dir, GATE, (r) => { r.note = 'x'; }) },
  // #117: the owner is the first piece of the table that the registry of this tree lacks, so the probe holds as the registry grows;
  // with every piece registered the last one is taken out of the registry of the copy.
  { case: 'RJ-23', name: 'residue probe: scenarios.json gets items of a piece not in the registry', apply: (dir) => { const reg = JSON.parse(read(dir, GATE)).pieces; let owner = PIECES.find((x) => !reg.includes(x)); if (!owner) { owner = reg[reg.length - 1]; editJson(dir, GATE, (r) => { r.pieces = r.pieces.slice(0, -1); }); } editJson(dir, SCEN, (f) => f.scenarios.push(K6_SCENARIO(owner, 'zz-k5-unregistered'))); } },
  { case: 'RJ-23', name: 'the piece K5 owning a scenario item removed from the registry', apply: (dir) => { editJson(dir, SCEN, (f) => f.scenarios.push(K6_SCENARIO('K5', 'zz-k5-k5-owned'))); editJson(dir, GATE, (r) => { r.pieces = r.pieces.filter((x) => x !== 'K5'); }); } },
  { case: 'RJ-58', name: 'gateLine without pieces: every piece', apply: judgeShim(`module.exports.gateLine = (o) => orig.gateLine(o && o.pieces === undefined ? { ...o, pieces: ${JSON.stringify(PIECES)} } : o);`) },
  { case: 'RJ-58', name: 'gateLine: an item without owner accepted', apply: judgeShim("module.exports.gateLine = (o) => { if (!o || !Array.isArray(o.rubric) || !Array.isArray(o.scenarios)) return orig.gateLine(o); const fix = (i) => (i && typeof i.owner === 'string' && /^K[1-9][0-9]*$/.test(i.owner) ? i : { ...i, owner: 'K6' }); return orig.gateLine({ ...o, rubric: o.rubric.map(fix), scenarios: o.scenarios.map((x) => (x && Array.isArray(x.rubric) ? { ...x, rubric: x.rubric.map(fix) } : x)) }); };") },
  { case: 'RJ-58', name: 'judgeVerdict drops the pieces key silently', apply: judgeShim("module.exports.judgeVerdict = (o) => { if (o && typeof o === 'object' && 'pieces' in o) { const { pieces, ...rest } = o; void pieces; return orig.judgeVerdict(rest); } return orig.judgeVerdict(o); };") },
  { case: 'RJ-58', name: 'judgeVerdict takes the gate set from the argument (#115)', apply: judgeShim(`${K5ROOT}\nmodule.exports.judgeVerdict = (o) => { if (o && typeof o === 'object' && 'pieces' in o) { const { pieces, ...rest } = o; return orig.judgeVerdict({ ...rest, root: k5root(o, pieces) }); } return orig.judgeVerdict(o); };`) },
  { case: 'RJ-74', name: 'judgeVerdict grades by every piece, not the registry', apply: judgeShim(`${K5ROOT}\nmodule.exports.judgeVerdict = (o) => orig.judgeVerdict({ ...o, root: k5root(o, ${JSON.stringify(PIECES)}) });`) },
  { case: 'RJ-74', name: 'rubric.pieces sorted as strings (review 1, minor 2)', apply: resultsEdit('(r) => (r.rubric ? { ...r, rubric: { ...r.rubric, pieces: [...r.rubric.pieces].sort() } } : r)') },
  { case: 'RJ-74', name: 'the records carry no gate line', apply: judgeShim('module.exports.judgeVerdict = (o) => [...orig.judgeVerdict(o)];') },
  { case: 'RJ-74', name: 'the gate line sorts the registry as strings', apply: gateEdit("(g) => String(g).replace(/^гейт: ([^;]*)/, (m, a) => 'гейт: ' + a.split(', ').sort().join(', '))") },
  { case: 'RJ-83', name: 'CLI drops --pieces silently', apply: cliWrap("const a = process.argv; for (let k = a.indexOf('--pieces'); k > 0; k = a.indexOf('--pieces')) a.splice(k, a[k + 1] !== undefined && !a[k + 1].startsWith('--') ? 2 : 1); for (let k = a.findIndex((x) => x.startsWith('--pieces=')); k > 0; k = a.findIndex((x) => x.startsWith('--pieces='))) a.splice(k, 1);") },
  { case: 'RJ-83', name: 'CLI --prepare drops --pieces silently', apply: cliWrap("const a = process.argv; const k = a.indexOf('--pieces'); if (a.includes('--prepare') && k > 0) a.splice(k, 2);") },
  { case: 'RJ-83', name: 'CLI prints no gate line (#116: nor the reconnaissance line)', apply: cliWrap("const log = console.log; console.log = (...a) => { if (!/^(гейт|разведка, не гейт):/.test(a.join(' '))) log(...a); };") },
  { case: 'RJ-83', name: 'CLI prints the gate line after the answers', apply: cliWrap("const log = console.log; const held = []; console.log = (...a) => { const l = a.join(' '); if (/^(гейт|разведка, не гейт):/.test(l)) held.push(l); else log(l); }; process.on('exit', () => held.forEach((l) => log(l)));") },
  { case: 'RJ-83', name: 'CLI prints a gate line of every piece', apply: gateEdit(`(g) => String(g).replace(/^гейт: [^;]*/, 'гейт: ${PIECES.join(', ')}')`) },
  { case: 'RJ-83', name: 'the gate line joins the pieces without a space', apply: gateEdit("(g) => String(g).replace(/^гейт: ([^;]*)/, (m, a) => 'гейт: ' + a.split(', ').join(','))") },
  { case: 'RJ-83', name: 'judge.js reads process.env', apply: appendTo(MOD, '\nvoid process.env.GATE_PIECES;\n') },
  { case: 'RJ-84', name: 'CLI takes the gate set from --pieces (#115)', apply: cliWrap(`const a = process.argv; const k = a.indexOf('--pieces'); if (k > 0) { const v = a[k + 1]; a.splice(k, 2); const j = require('./judge'); const orig = j.judgeVerdict; ${K5ROOT} j.judgeVerdict = (o) => orig({ ...o, root: k5root(o, v.split(',')) }); }`) },
  { case: 'RJ-84', name: 'the last piece of the registry dropped (the items of K6 go to the observations)', apply: judgeShim(`${K5ROOT}\nmodule.exports.judgeVerdict = (o) => { const p = orig.loadGatePieces(o && o.root); return orig.judgeVerdict({ ...o, root: k5root(o, p.length > 1 ? p.slice(0, -1) : p) }); };`) },
  { case: 'RJ-84', name: 'the gate line without the items in brackets', apply: gateEdit("(g) => String(g).replace(/ \\([^)]*\\)/g, '')") },
  // #116 (RJ-85): the gate line only for a SET of the gate mode that matches the repository.
  { case: 'RJ-85', name: 'headLine prints the gate line for any SET', apply: judgeShim('module.exports.headLine = (r) => orig.headLine({ gate: r.gate, scope: { ...r.scope, gate: true, reasons: [] } });') },
  { case: 'RJ-85', name: 'the scope is meta.gate, not the repository', apply: judgeShim("module.exports.judgeVerdict = (o) => { const recs = orig.judgeVerdict(o); const m = JSON.parse(fs.readFileSync(path.join(path.resolve(o.set), 'meta.json'), 'utf8')); const out = [...recs]; Object.defineProperty(out, 'gate', { value: recs.gate, enumerable: false }); Object.defineProperty(out, 'scope', { value: { ...recs.scope, gate: m.gate === true, reasons: m.gate === true ? [] : ['без --gate'] }, enumerable: false }); return out; };") },
  { case: 'RJ-85', name: 'the gate line without the inputs of the gate', apply: judgeShim("module.exports.headLine = (r) => orig.headLine(r).replace(/; сценарии: .*$/, '');") },
  { case: 'RJ-85', name: 'the gate line without the effort of the norm', apply: (dir) => replaceOnce(dir, MOD, ', effort: ${scope.effort}`', '`') },
  { case: 'RJ-86', name: 'judge_model and judge_effort not written', apply: (dir) => replaceOnce(dir, MOD, '      judge_model: model === null ? null : model.trim(),\n      judge_effort: effort,\n', '') },
  { case: 'RJ-86', name: 'CLI drops --model and --effort of the judge', apply: (dir) => replaceOnce(dir, CLI, "model: opts['--model'] ?? null, effort: opts['--effort'] ?? null", 'model: null, effort: null') },
  { case: 'RJ-86', name: 'the judge model leaks into task.md', apply: leak("(set) => JSON.parse(fs.readFileSync(path.join(set, 'judge-meta.json'), 'utf8')).judge_model") },
  { case: 'RJ-37', name: 'task.md: the owner of a scenario item shown to the judge', apply: taskEdit("(t) => t.replace(/^(S\\d): /gm, '$1 (K6): ')") },
  { case: 'RJ-37', name: 'judge-task.md: the owner of a rubric item shown to the judge', apply: judgeTaskEdit("(t) => t.replace('- B1: ', '- B1 (K6): ')") },
];

// Edits that must leave the named cases green.
const CONTROLS = [
  // #107: owner is required at rubric B items only; a scenario with owned items is accepted.
  { name: 'a non-B item with an owner, another without (owner required at B only)', cases: 'RJ-10,RJ-14,RJ-15', apply: (dir) => editJson(dir, `${EVALS}/review-rubric.json`, (r) => { const i = r.rubric_items.find((x) => !/^B\d+$/.test(x.item_id)); i.owner = 'K5'; }) },
  // #115: the rebase of PR 94 — K6 in the registry with the scenario items of K6; a reformatted registry.
  // #117: a control states the state of the tree (K6 is in the registry), not an edit, so it holds before and after the merge of K6.
  { name: 'K6 in the registry and a scenario of scenarios.json with items of K6 (PR 94 after the rebase)', cases: 'RJ-16,RJ-22,RJ-23', apply: (dir) => { editJson(dir, GATE, (r) => { if (!r.pieces.includes('K6')) r.pieces.push('K6'); }); editJson(dir, SCEN, (f) => f.scenarios.push(K6_SCENARIO('K6', 'zz-k5-k6-registered'))); } },
  { name: 'the registry reformatted (one name per line, 4 spaces)', cases: 'RJ-16,RJ-83', apply: (dir) => { const r = JSON.parse(read(dir, GATE)); write(dir, GATE, `${JSON.stringify(r, null, 4)}\n`); } },
  { name: 'a scenario of scenarios.json with items of K6 and K8', cases: 'RJ-22', apply: (dir) => editJson(dir, SCEN, (f) => f.scenarios.push({ id: 'zz-k5-owner-ok', mustMatch: ['a'], rubric: [{ id: 'S1', text: 'a', data: true, owner: 'K6' }, { id: 'S2', text: 'b', data: false, owner: 'K8' }, { id: 'S3', text: 'c', data: false, owner: 'K6' }] })) },
  { name: 'a critical non-B rubric item (prefix rule ^B\\d+$ owned by K5)', cases: 'RJ-10,RJ-13,RJ-14,RJ-30,RJ-37', apply: (dir) => editJson(dir, `${EVALS}/review-rubric.json`, (r) => r.rubric_items.push({ item_id: 'RR-99-control', role: 'adversarial_reviewer', applies_to_assertions: ['RP01-A2'], check_prompt: 'control', severity_floor: 'critical' })) },
  // #82: the copy pins values, not bytes; a text edit together with its copy is green.
  { name: 'review-rubric.json reformatted (4 spaces, keys of B items reversed)', cases: 'RJ-14,RJ-37', apply: (dir) => { const r = JSON.parse(read(dir, `${EVALS}/review-rubric.json`)); r.rubric_items = r.rubric_items.map((i) => (/^B\d+$/.test(i.item_id) ? Object.fromEntries(Object.entries(i).reverse()) : i)); write(dir, `${EVALS}/review-rubric.json`, `${JSON.stringify(r, null, 4)}\n`); } },
  { name: 'the text of a non-B item edited without the copy', cases: 'RJ-14,RJ-37', apply: (dir) => editJson(dir, `${EVALS}/review-rubric.json`, (r) => { const i = r.rubric_items.find((x) => !/^B\d+$/.test(x.item_id)); i.check_prompt += ' (control)'; }) },
  { name: 'B1 text and the pinned copy edited together', cases: 'RJ-14,RJ-37', apply: (dir) => {
    const add = ' Ставка — цифра.';
    let old = null;
    editJson(dir, `${EVALS}/review-rubric.json`, (r) => { const i = r.rubric_items.find((x) => x.item_id === 'B1'); old = i.check_prompt; i.check_prompt += add; });
    editJson(dir, PIN_REL, (p) => { p.items.B1.check_prompt += add; const k = p.judgeTask.indexOf(`- B1: ${old}`); if (k < 0) throw new Error('no B1 line in judgeTask'); p.judgeTask[k] += add; });
  } },
];

// ---------------------------------------------------------------------------
function refusalSites(dir) {
  const sites = [];
  for (const rel of [MOD, CLI]) {
    if (!fs.existsSync(path.join(dir, rel))) continue;
    const text = read(dir, rel);
    const isComment = (i) => /^\s*(\/\/|\*)/.test(text.slice(text.lastIndexOf('\n', i - 1) + 1, i + 1));
    for (const m of text.matchAll(/(?<![\w.])fail\(\s*(?=['"](JUDGE_[A-Z][A-Z0-9_]*)['"])/g)) {
      if (!isComment(m.index)) sites.push({ rel, index: m.index, opener: m[0], code: m[1], line: text.slice(0, m.index).split('\n').length });
    }
  }
  return sites;
}
function disableSite(dir, site) {
  const text = read(dir, site.rel);
  if (text.slice(site.index, site.index + site.opener.length) !== site.opener) throw new Error('site moved');
  write(dir, site.rel, `${text.slice(0, site.index)}void (${text.slice(site.index + site.opener.length)}`);
}
function copyTree(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name)) continue;
    const a = path.join(from, e.name); const b = path.join(to, e.name);
    if (e.isDirectory()) copyTree(a, b); else if (e.isFile()) fs.copyFileSync(a, b);
  }
}
function snapshot(dir, rels) {
  const snap = new Map();
  const walk = (rel) => {
    const abs = path.join(dir, rel);
    if (!fs.existsSync(abs)) { snap.set(rel, null); return; }
    if (fs.statSync(abs).isDirectory()) { snap.set(rel, 'DIR'); for (const n of fs.readdirSync(abs)) walk(path.join(rel, n)); } else snap.set(rel, fs.readFileSync(abs));
  };
  rels.forEach(walk);
  return snap;
}
function restore(dir, rels, snap) {
  for (const rel of rels) fs.rmSync(path.join(dir, rel), { recursive: true, force: true });
  for (const [rel, data] of snap) {
    if (data === null) continue;
    if (data === 'DIR') fs.mkdirSync(path.join(dir, rel), { recursive: true });
    else { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), data); }
  }
}
function runTest(dir) {
  const r = spawnSync(process.execPath, [path.join(dir, TEST)], { cwd: dir, encoding: 'utf8', env: process.env, timeout: 300000 });
  return { status: r.status, out: `${r.stdout || ''}${r.stderr || ''}${r.error ? String(r.error) : ''}` };
}
function runTestAsync(dir, only) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(dir, TEST), '--only', only], { cwd: dir, env: process.env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    const timer = setTimeout(() => { out += '\nk5: timeout'; child.kill('SIGKILL'); }, 300000);
    child.on('error', (e) => { out += String(e); });
    child.on('close', (status) => { clearTimeout(timer); resolve({ status, out }); });
  });
}
function failLines(out) { return out.split('\n').filter((l) => /^FAIL /.test(l)); }
function git(dir, args) {
  const r = spawnSync(gitExecutable(), ['-C', dir, '-c', 'user.name=k5', '-c', 'user.email=k5@example.invalid', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8' });
  if (r.error || r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.error || r.stderr}`);
}
async function pool(jobs, dirs) {
  const results = new Array(jobs.length);
  let next = 0;
  await Promise.all(dirs.map(async (dir) => { while (next < jobs.length) { const i = next++; results[i] = await jobs[i](dir); } }));
  return results;
}
const WORKERS = Math.max(1, Math.min(4, typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length));
const TOUCHED = [LIVE, CORE, GOLDEN, EVALS, PROBES, SCEN, CONTRACT_REL, PIN_REL, GATE];

let problems = 0;
let useSample = FORCE_SAMPLE;
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-k5-prove-'));
const sandbox = path.join(base, 'w0');
async function main() {
  copyTree(ROOT, sandbox);
  const ids = new Set(CONTRACT.cases.map((c) => c.id));
  for (const m of MUTATIONS) if (!ids.has(m.case)) { problems++; console.log(`CONTRACT mutation "${m.name}" names unknown case ${m.case}`); }
  for (const c of CONTRACT.cases) if (c.kind === 'fail' && !MUTATIONS.some((m) => m.case === c.id)) { problems++; console.log(`CONTRACT fail case ${c.id} has no mutation`); }

  const before = runTest(ROOT);
  if (before.status === 0) console.log(`BEFORE  ${TEST} on the tree: green`);
  else {
    if (!FORCE_SAMPLE) problems++;
    const red = failLines(before.out);
    console.log(`BEFORE  ${TEST} on the tree: RED on ${red.length} case(s) — scripts/live/judge*.js or the rubric data do not meet the contract:`);
    red.forEach((l) => console.log(`    ${l.slice(0, 200)}`));
    useSample = true;
  }
  if (useSample) {
    applySampleData(sandbox);
    applySampleCode(sandbox);
    console.log('SAMPLE  the proof below runs on the sample (scripts/w1-harness/k5-sample, SAMPLE data), not on the tree');
  }
  git(sandbox, ['init', '-q']);
  git(sandbox, ['add', '-A']);
  git(sandbox, ['commit', '-q', '-m', 'k5 sandbox']);
  const dirs = [sandbox];
  for (let k = 1; k < WORKERS; k++) { const d = path.join(base, `w${k}`); fs.cpSync(sandbox, d, { recursive: true }); dirs.push(d); }

  const green = runTest(sandbox);
  console.log(`${green.status === 0 ? 'GREEN ' : 'RED   '}  ${TEST} on the copy${useSample ? ' (sample)' : ''}`);
  if (green.status !== 0) { problems++; failLines(green.out).forEach((l) => console.log(`    ${l.slice(0, 300)}`)); }
  console.log('');

  const named = await pool(MUTATIONS.map((m) => async (dir) => {
    const snap = snapshot(dir, TOUCHED);
    try {
      try { m.apply(dir); } catch (error) { return { problem: true, text: `NOT APPLIED ${m.case} ${m.name}: ${error.message}` }; }
      const r = await runTestAsync(dir, m.case);
      if (r.status !== 0 && new RegExp(`^FAIL ${m.case}:`, 'm').test(r.out)) return { caught: true, text: `CAUGHT  ${m.case} ${m.name}` };
      return { problem: true, text: [`MISSED  ${m.case} ${m.name} (exit ${r.status})`, ...r.out.split('\n').slice(0, 3).map((l) => `    ${l.slice(0, 200)}`)].join('\n') };
    } finally { restore(dir, TOUCHED, snap); }
  }), dirs);
  for (const x of named) { console.log(x.text); if (x.problem) problems++; }
  console.log(`\n${named.filter((x) => x.caught).length}/${MUTATIONS.length} named mutations caught\n`);

  const errors = Object.keys(CONTRACT.api.errors);
  const sites = refusalSites(sandbox);
  const sited = new Set(sites.map((s) => s.code));
  for (const code of errors) if (code !== 'JUDGE_ERROR' && !sited.has(code)) { problems++; console.log(`BRANCH  api.errors ${code} has no refusal site`); }
  const branches = await pool(sites.map((site) => async (dir) => {
    const label = `${site.rel}:${site.line} '${site.code}'`;
    const cases = CONTRACT.cases.filter((c) => (c.codes || []).includes(site.code)).map((c) => c.id);
    if (!errors.includes(site.code) || !cases.length) return { problem: true, text: `UNMATCHED ${label}: no fail case with this code` };
    const snap = snapshot(dir, [LIVE]);
    try {
      disableSite(dir, site);
      const r = await runTestAsync(dir, cases.join(','));
      const red = failLines(r.out).filter((l) => cases.some((id) => l.startsWith(`FAIL ${id}:`)));
      if (r.status !== 0 && red.length) return { caught: true, text: `CAUGHT  branch ${label} -> ${red.map((l) => l.split(':')[0].slice(5)).join(', ')}` };
      return { problem: true, text: `MISSED  branch ${label}: cases ${cases.join(', ')} stay green` };
    } catch (error) {
      return { problem: true, text: `NOT APPLIED branch ${label}: ${error.message}` };
    } finally { restore(dir, [LIVE], snap); }
  }), dirs);
  for (const x of branches) { console.log(x.text); if (x.problem) problems++; }
  console.log(`\n${branches.filter((x) => x.caught).length}/${sites.length} disabled refusal branches caught\n`);

  const controls = await pool(CONTROLS.map((c) => async (dir) => {
    const snap = snapshot(dir, TOUCHED);
    try {
      c.apply(dir);
      const r = await runTestAsync(dir, c.cases);
      if (r.status === 0) return { text: `GREEN   control ${c.name}` };
      return { problem: true, text: [`RED     control ${c.name}`, ...failLines(r.out).map((l) => `    ${l.slice(0, 200)}`)].join('\n') };
    } finally { restore(dir, TOUCHED, snap); }
  }), dirs);
  for (const x of controls) { console.log(x.text); if (x.problem) problems++; }
}

main().catch((error) => { problems++; console.log(`ERROR   ${error && error.stack ? error.stack : error}`); }).finally(() => {
  fs.rmSync(base, { recursive: true, force: true });
  if (problems) { console.error(`FAIL: ${problems} problem(s) in the K5 rubric-judge proof`); process.exit(1); }
  console.log(useSample ? 'OK: K5 rubric-judge tests bite (on the sample)' : 'OK: K5 rubric-judge tests bite, and scripts/live/judge*.js matches the contract');
});
