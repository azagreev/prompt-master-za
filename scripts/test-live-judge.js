#!/usr/bin/env node
'use strict';

// K5 `rubric-judge` (docs/specs/0003, строка K5; «Бюджет живых вызовов» —
// вердикт по большинству трёх ответов; «Обвязка живого прогона»; «Верность
// стража требованию», «Контракт охватывает и код»; docs/specs/0002, «Слой B —
// рубрика»): офлайн-тесты судьи рубрики B в scripts/live/. Написаны автором
// тестов; контракт и трассировка — tests/contract/rubric-judge.json (функция
// на каждый случай RJ-xx, имя функции = id случая).
//
// Откуда взяты оси формы входа:
//   - SET, meta.json, turn-N.txt, <id>.r<rep>.txt, <id>.r<rep>.turn1.txt,
//     блок <read-files>, results.jsonl — обвязка K4 (tests/contract/
//     live-harness.json, api.readBlock, api.meta); SET здесь готовит сама
//     prepareSet K4 и verdictSet K4 пишет строки формы;
//   - пункты B1–B10 и правило прохода — 0002, «Слой B — рубрика»;
//   - вердикт по повторам — 0003, «Бюджет живых вызовов» и DoD куска;
//   - тексты, которые читает судья, — закреплённая копия
//     tests/contract/rubric-b-text.json (#82, по образцу intent-text.json);
//   - рубрика — существующая tests/skill-evals/review-rubric.json и её
//     валидатор validateEvals (scripts/skill-eval-core.js);
//   - поле сценария rubric — схема владельца формата scripts/golden-assertions.js.
//
// Живых вызовов нет. Судья — субагент оркестратора; здесь его вердикты пишет
// тест. CLI запускается только с охраной scripts/test-safe.js: любая попытка
// запустить claude блокируется и записывается в маркер (AGENTS.md).
//
//   node scripts/test-live-judge.js [--only RJ-01,RJ-02]

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const CONTRACT = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/contract/rubric-judge.json'), 'utf8'));
const MOD = path.join(ROOT, CONTRACT.api.module);
const CLI = path.join(ROOT, CONTRACT.api.cli);
const LIVE_DIR = path.dirname(MOD);
const LIB = path.join(LIVE_DIR, 'lib.js');
const ROUTES_FILE = path.join(ROOT, 'scripts/live/routes.json');
const EVAL_DIR = path.join(ROOT, 'tests/skill-evals');
const PROBES_FILE = path.join(ROOT, 'tests/golden/validator-probes.json');
const PIN = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/contract/rubric-b-text.json'), 'utf8'));
const { validateScenarios, SCENARIO_SCHEMA } = require('./golden-assertions');
const { validateEvals } = require('./skill-eval-core');
const { createClaudeDenyGuard, removeClaudeDenyGuard, withClaudeDenyGuard, resolveSafeGit } = require('./test-safe');

const SAFE_GIT = resolveSafeGit(process.env);
const TMP = [];
const [YES, NO, NA] = CONTRACT.api.values;

function assert(cond, msg) { if (!cond) throw new Error(msg); }
function eq(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function tmpDir(tag) { const d = fs.mkdtempSync(path.join(os.tmpdir(), `pm-k5-${tag}-`)); TMP.push(d); return d; }
function write(file, text) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); }
function readJson(file) { return JSON.parse(fs.readFileSync(file, 'utf8')); }
function thrown(fn) { try { fn(); return null; } catch (e) { return e; } }
function expectCode(label, fn, code) {
  const e = thrown(fn);
  assert(e, `${label}: accepted, expected ${code}`);
  assert(e.code === code, `${label}: ${e.code || 'no code'} (${String(e.message).slice(0, 160)}), expected ${code}`);
  return e;
}
function J() {
  assert(fs.existsSync(MOD), `${CONTRACT.api.module} is missing (K5 not implemented)`);
  return require(MOD);
}
function lib() { return require(LIB); }
function filesUnder(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  (function walk(rel) {
    for (const n of fs.readdirSync(path.join(dir, ...rel))) {
      const abs = path.join(dir, ...rel, n);
      if (fs.statSync(abs).isDirectory()) { out.push([...rel, n].join('/') + '/'); walk([...rel, n]); } else out.push([...rel, n].join('/'));
    }
  })([]);
  return out.sort();
}
function lines(file) { return fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)); }

// --------------------------------------------------------- fixtures
// Rubric B as the contract describes it (api.rubricB): the unit cases of the
// pass rule and of the verdict format do not depend on the data of the piece.
// #107, D17: every item has an owner piece (api.rubricB.items[].owner; a
// scenario item — the piece that added it). PIECES is the table of pieces of
// 0003 (api.pieces); ALL — a gate of every piece: the pass rule of 0002 as
// before #107 (no observation).
const PIECES = CONTRACT.api.pieces.names;
const ALL = [...PIECES];
const RB = CONTRACT.api.rubricB.items.map((i) => ({ id: i.id, critical: i.critical, na: i.notApplicable ? { when: i.notApplicable, text: `условие ${i.id}` } : null, prompt: `prompt ${i.id}`, owner: i.owner }));
const B_IDS = RB.map((i) => i.id);
const OWNER = Object.fromEntries(RB.map((i) => [i.id, i.owner]));
const SI_DATA = [{ id: 'S1', text: 'в брифе есть экономия 40 млн из запроса', data: true, owner: 'K6' }, { id: 'S2', text: 'аудитория — совет директоров', data: false, owner: 'K6' }, { id: 'S3', text: 'нужное действие названо', data: false, owner: 'K6' }];
const SI_NODATA = [{ id: 'S1', text: 'аудитория — совет директоров', data: false, owner: 'K6' }, { id: 'S2', text: 'способ показа — рассылка', data: false, owner: 'K6' }, { id: 'S3', text: 'нужное действие названо', data: false, owner: 'K6' }];
// Gates of the issue #107: K6 (merged before it: K1, K3, K4, K5), K8 after K6,
// K9 after K6 and K8.
const GATE_K6 = ['K1', 'K3', 'K4', 'K5', 'K6'];
const GATE_K8 = [...GATE_K6, 'K8'];
const GATE_K9 = ['K1', 'K2', 'K3', 'K4', 'K5', 'K6', 'K7', 'K8', 'K9'];
const REQ = 'Подготовь промпт для питч-дека совету директоров. Экономия 40 млн за год, REQONLY-PHRASE.';
const QUOTE = 'переезд экономит 40 млн без потери клиентов';
// The skill itself may write «Повтор 2» or «k001»: only the harness's share of
// the packet is checked for the repeat number and the key (#84).
const ANSWER_BODY = (rep) => `Ключевая мысль: ${QUOTE}.\nЗаголовки слайдов — выводы.\nВёрстка — отдельным полем Visual.\nСам скилл пишет: Повтор 2, k001.\nПовтор REPMARK${rep}.`;
function block(files) { return `\n<read-files>\n${files.join('\n')}\n</read-files>\n`; }
const ANSWER = (rep) => ANSWER_BODY(rep) + block(['SKILL.md', 'LEAKREAD-final']);
const FIRST_BODY = 'Первый ответ: уточните способ показа FIRSTBODY.';
const FIRST = FIRST_BODY + block(['SKILL.md', 'LEAKREAD-turn1']);
// A read-files block in the middle of an answer (#85): cut, never shown to the judge.
const MID = (text) => `Вступление ответа.\n<read-files>\nLEAKREAD-mid/SKILL.md\n</read-files>\n${text}`;
const MODEL = 'LEAKMODEL-x';
const S_DATA = {
  id: 'zz-k5-leakid-data', route: 'core', request: REQ, attachments: ['sales-ru.csv'],
  mustMatch: ['LEAKMM'], mustNotMatch: ['LEAKMNM'], tier: { mustMatch: ['form'], mustNotMatch: ['meaning'] },
  why: 'LEAKWHY', ac: ['LEAKAC'], rubric: SI_DATA,
};
const S_TWO = { id: 'zz-k5-leakid-two', route: 'core', request: 'Нужен дек для рассылки TWOREQ.', followUp: 'Это рассылка, TURNTWO.', mustMatch: ['LEAKMM2'], rubric: SI_NODATA };
const S_PLAIN = { id: 'zz-k5-leakid-plain', route: 'core', request: 'Напиши речь PLAINREQ.', mustMatch: ['LEAKMM3'] };
// #83: data from the attachments only, and from a data item only.
const S_ATT = { id: 'zz-k5-leakid-att', route: 'core', request: 'Дек по файлу ATTREQ.', attachments: ['sales-ru.csv'], mustMatch: ['LEAKMM4'], rubric: SI_NODATA };
const S_DONLY = { id: 'zz-k5-leakid-donly', route: 'core', request: 'Экономия 40 млн за год DONLYREQ.', mustMatch: ['LEAKMM5'], rubric: SI_DATA };
const ITEMS = { [S_DATA.id]: SI_DATA, [S_TWO.id]: SI_NODATA, [S_ATT.id]: SI_NODATA, [S_DONLY.id]: SI_DATA };
const DATA = { [S_DATA.id]: true, [S_TWO.id]: false, [S_ATT.id]: true, [S_DONLY.id]: true };

function scenFile(list) { const f = path.join(tmpDir('scen'), 'scenarios.json'); write(f, `${JSON.stringify({ scenarios: list }, null, 2)}\n`); return f; }
// A prepared K4 SET with answers; form lines of K4 when form is true.
function makeSet({ scenarios = [S_DATA, S_TWO, S_PLAIN], repeats = 3, form = true, answers = true, only, answerFor = (id, r) => ANSWER(r), firstFor = () => FIRST } = {}) {
  const set = path.join(tmpDir('set'), 'set');
  const scenariosFile = scenFile(scenarios);
  const meta = lib().prepareSet({ repo: ROOT, scenariosFile, routesFile: ROUTES_FILE, set, model: MODEL, repeats, ...(only ? { only } : {}) });
  if (answers) {
    for (const t of meta.tasks) {
      for (let r = 1; r <= repeats; r++) {
        write(path.join(set, `${t.id}.r${r}.txt`), answerFor(t.id, r));
        if (t.turns === 2) write(path.join(set, `${t.id}.r${r}.turn1.txt`), firstFor(t.id, r));
      }
    }
  }
  if (answers && form) lib().verdictSet({ set });
  return { set, meta, scenariosFile };
}
function freshJdir() { return path.join(tmpDir('jdir'), 'judge'); }
function std(opts = {}) {
  const s = makeSet(opts);
  const judge = freshJdir();
  const jmeta = J().prepareJudge({ set: s.set, judge, ...(opts.root ? { root: opts.root } : {}) });
  return { ...s, judge, jmeta };
}
// A valid verdict for the items of a scenario; over(id) may replace an item.
function verdictFor(items, over = {}, hasData = items.some((i) => i.data)) {
  const out = {};
  for (const b of RB) out[b.id] = b.na && b.na.when === 'no_data' && !hasData ? { value: NA, quote: '' } : { value: YES, quote: QUOTE };
  for (const s of items) out[s.id] = { value: YES, quote: QUOTE };
  for (const [k, v] of Object.entries(over)) if (v === undefined) delete out[k]; else out[k] = v;
  return { items: out };
}
function writeVerdicts(s, fn = () => ({})) {
  for (const t of s.jmeta.tasks) {
    const v = fn(t);
    if (v === null) continue;
    write(path.join(s.judge, t.key, 'verdict.json'), typeof v === 'string' ? v : JSON.stringify(v.items ? v : verdictFor(ITEMS[t.id], v, DATA[t.id])));
  }
}
function results(set) { return path.join(set, 'results.jsonl'); }
function same(file, before) { return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') === before : before === null; }
function snap(file) { return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null; }
function checkFull(text, items, answer = ANSWER_BODY(1), hasData = items.some((i) => i.data)) { return J().checkVerdict(text, { rubric: RB, scenarioItems: items, answer, hasData }); }
function check(text, items, answer, hasData) { const r = checkFull(text, items, answer, hasData); assert(r && Array.isArray(r.signals) && r.values, `checkVerdict must return { values, signals }: ${JSON.stringify(r)}`); return r.values; }
function vtext(items, over, hasData) { return JSON.stringify(verdictFor(items, over, hasData)); }
function allYes(items, over = {}) { const v = {}; for (const b of RB) v[b.id] = YES; for (const s of items) v[s.id] = YES; return { ...v, ...over }; }
function rv(valuesList, repeats = valuesList.length, pieces = ALL) { return J().repeatsVerdict({ rubric: RB, scenarioItems: SI_DATA, valuesList, repeats, hasData: true, pieces }); }
function pass(items, values, rubric = RB, hasData = items.some((i) => i.data), pieces = ALL) { return J().passRule({ rubric, scenarioItems: items, values, hasData, pieces }); }
// #107: the pass rule under a gate set; observations of the items owned by ids.
function gate(items, values, pieces, { rubric = RB, hasData = items.some((i) => i.data) } = {}) { return J().passRule({ rubric, scenarioItems: items, values, hasData, pieces }); }
function ob(...ids) { return ids.map((id) => ({ id, owner: OWNER[id] })); }
const PIECE_RE = new RegExp(CONTRACT.api.pieces.format);
const VALS = [YES, NO, NA];
// The scenario of #107 (deck-sales-report-read on PR 94: S1–S5 of K6, S1 and S2
// about data) and the values of its judge in gate/results.jsonl, r1–r3.
const SI_ISSUE = [1, 2, 3, 4, 5].map((n) => ({ id: `S${n}`, text: `пункт ${n}`, data: n <= 2, owner: 'K6' }));
const ISSUE = { r1: allYes(SI_ISSUE), r2: allYes(SI_ISSUE, { B10: NO, B9: NO, S5: NO }), r3: allYes(SI_ISSUE, { B9: NO, S5: NO }) };
// The pinned task.md of a judge task (#82): the template of the copy with the
// parts the test knows (turns from the SET, bodies of the fixtures).
function pinnedTask(set, t, answerBody, firstBody = FIRST_BODY) {
  const turn = (n) => fs.readFileSync(path.join(set, t.id, `turn-${n}.txt`), 'utf8').replace(/\s+$/, '');
  const two = fs.existsSync(path.join(set, t.id, 'turn-2.txt'));
  const vals = {
    data: PIN.task.dataLine[DATA[t.id] ? 'yes' : 'no'], turn1: turn(1), turn2: two ? turn(2) : '', first: firstBody.replace(/\s+$/, ''),
    items: ITEMS[t.id].map((i) => `${i.id}: ${i.text}`).join('\n'), answer: answerBody.replace(/\s+$/, ''),
  };
  return (two ? PIN.task.two : PIN.task.one).replace(/\{\{(\w+)\}\}/g, (m, k) => vals[k]);
}
function firstDiff(a, b) {
  const x = a.split('\n'); const y = b.split('\n');
  for (let i = 0; i < Math.max(x.length, y.length); i++) if (x[i] !== y[i]) return `line ${i + 1}: ${JSON.stringify((x[i] || '').slice(0, 90))} vs pinned ${JSON.stringify((y[i] || '').slice(0, 90))}`;
  return 'equal';
}
function jmEdit(set, fn) { const f = path.join(set, 'judge-meta.json'); const jm = readJson(f); fn(jm); write(f, `${JSON.stringify(jm, null, 2)}\n`); }
function rubricLines(set) { return lines(results(set)).filter((r) => r.rubric || r.rubric_repeats); }
// The body of a function declared once in code (brace match), or null.
function fnBody(code, name) {
  const m = [...code.matchAll(new RegExp(`function\\s+${name}\\s*\\(`, 'g'))];
  if (m.length !== 1) return null;
  let i = code.indexOf('{', code.indexOf(')', m[0].index)); const start = m[0].index; let depth = 0;
  for (; i < code.length; i++) { if (code[i] === '{') depth++; else if (code[i] === '}' && --depth === 0) return code.slice(start, i + 1); }
  return null;
}

// A copy of tests/skill-evals (validateEvals(root) reads only it); edit(rubric json) changes review-rubric.json.
// #115, D18: the root also holds the registry of the gate pieces
// tests/contract/gate-pieces.json — registry: an array (written as
// {"pieces": registry}), a string (the raw text of the file) or null (no file).
// By default every piece of the 0003 table: the pass rule of 0002 as before #107.
function evalRoot(edit, registry = ALL) {
  const root = tmpDir('root');
  fs.cpSync(EVAL_DIR, path.join(root, 'tests/skill-evals'), { recursive: true });
  if (edit) {
    const f = path.join(root, 'tests/skill-evals/review-rubric.json');
    const j = readJson(f);
    edit(j);
    write(f, `${JSON.stringify(j, null, 2)}\n`);
  }
  setRegistry(root, registry);
  return root;
}
const REGISTRY_REL = CONTRACT.api.gatePieces.file;
const REGISTRY = path.join(ROOT, REGISTRY_REL);
function setRegistry(root, registry) {
  const f = path.join(root, REGISTRY_REL);
  if (registry === null) fs.rmSync(f, { force: true });
  else write(f, typeof registry === 'string' ? registry : `${JSON.stringify({ pieces: registry })}\n`);
}
function gateRoot(registry) { return evalRoot(null, registry); }
let ROOT_ALL = null;
function rootAll() { if (!ROOT_ALL) ROOT_ALL = gateRoot(ALL); return ROOT_ALL; }
// The gate line (#115, D18; api.exports gateLine) as the test derives it from
// the files, not from the code: «гейт: <registry>; вне гейта: <piece> (<items>), …».
function pieceNo(p) { return Number(String(p).slice(1)); }
function expectedGateLine(pieces, rubric, scenarios) {
  const outside = new Map();
  const add = (owner, label) => { if (pieces.includes(owner)) return; if (!outside.has(owner)) outside.set(owner, []); outside.get(owner).push(label); };
  for (const i of rubric) add(i.owner, i.id);
  for (const sc of scenarios) for (const i of sc.rubric) add(i.owner, `${sc.id}/${i.id}`);
  const tail = [...outside.keys()].sort((a, b) => pieceNo(a) - pieceNo(b)).map((p) => `${p} (${outside.get(p).join(', ')})`).join(', ');
  return `гейт: ${pieces.join(', ')}; вне гейта: ${tail || '—'}`;
}
// #116: the first line of --verdict for a SET that is not a gate: the
// reconnaissance line with its reasons, then the gate line without «гейт: ».
const RECON = 'разведка, не гейт: ';
function reconProblem(first, want, label) {
  const tail = `; куски: ${want.replace(/^гейт: /, '')}`;
  return String(first).startsWith(`${RECON}без --gate`) && String(first).endsWith(tail) ? null : `${label}: first line ${JSON.stringify(first)}, expected «${RECON}без --gate…${tail}»`;
}
// The rubric scenarios of a SET in the order of meta.tasks.
function setScenarios(s) {
  const all = readJson(s.scenariosFile).scenarios;
  return s.meta.tasks.map((t) => all.find((x) => x.id === t.id)).filter((x) => x && Array.isArray(x.rubric));
}
// A copy of the tree for a CLI run with another registry (the CLI has no root:
// the registry is the file of its own tree, #115).
function treeCopy(registry) {
  const root = tmpDir('tree');
  fs.cpSync(path.join(ROOT, 'scripts'), path.join(root, 'scripts'), { recursive: true, filter: (src) => !/[\\/]node_modules([\\/]|$)/.test(src) });
  fs.cpSync(EVAL_DIR, path.join(root, 'tests/skill-evals'), { recursive: true });
  setRegistry(root, registry);
  return { root, cli: path.join(root, CONTRACT.api.cli) };
}

function runCli(args, extraEnv = {}, cli = CLI) {
  assert(SAFE_GIT, 'cannot resolve an absolute git executable for the CLI child');
  const guard = createClaudeDenyGuard();
  const base = { ...process.env };
  for (const k of Object.keys(base)) if (/^(NO_LIVE_MODEL_CALLS|PROMPT_MASTER_|FAKE_CLAUDE_)/i.test(k)) delete base[k];
  const env = withClaudeDenyGuard({ ...base, ...extraEnv, PROMPT_MASTER_SAFE_GIT: SAFE_GIT }, guard);
  for (const [k, v] of Object.entries(extraEnv)) if (v === undefined) delete env[k];
  try {
    const r = spawnSync(process.execPath, [cli, ...args], { cwd: ROOT, env, encoding: 'utf8', timeout: 60000 });
    const marker = fs.existsSync(guard.markerFile) ? fs.readFileSync(guard.markerFile, 'utf8').trim().split('\n').filter(Boolean) : [];
    return { status: r.status, out: `${r.stdout || ''}${r.stderr || ''}`, stdout: r.stdout || '', err: r.stderr || '', claudeAttempts: marker.length };
  } finally {
    removeClaudeDenyGuard(guard);
  }
}

// Code of scripts/live/judge*.js without comments (static cases).
function judgeSources() {
  assert(fs.existsSync(MOD), `${CONTRACT.api.module} is missing (K5 not implemented)`);
  assert(fs.existsSync(CLI), `${CONTRACT.api.cli} is missing (K5 not implemented)`);
  return [MOD, CLI].map((file) => {
    const raw = fs.readFileSync(file, 'utf8');
    const code = raw.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((l) => (/^\s*\/\//.test(l) ? '' : l.replace(/\s\/\/\s.*$/, ''))).join('\n');
    return { name: path.basename(file), code };
  });
}

// ------------------------------------------------------------------ cases
const CASES = {
  // R0 — the contract is closed
  'RJ-00'() {
    const problems = [];
    const ids = CONTRACT.cases.map((c) => c.id);
    const errors = Object.keys(CONTRACT.api.errors);
    for (const r of CONTRACT.requirements) {
      if (!r.cases.length) problems.push(`${r.id} has no case`);
      for (const id of r.cases) { const c = CONTRACT.cases.find((x) => x.id === id); if (!c) problems.push(`${r.id}: unknown case ${id}`); else if (c.req !== r.id) problems.push(`${id}: req ${c.req}, listed under ${r.id}`); }
    }
    for (const c of CONTRACT.cases) {
      if (!CONTRACT.requirements.some((r) => r.cases.includes(c.id))) problems.push(`${c.id} is in no requirement`);
      if (!['pass', 'fail'].includes(c.kind)) problems.push(`${c.id}: kind ${c.kind}`);
      if (typeof CASES[c.id] !== 'function') problems.push(`${c.id} has no test function`);
      for (const code of c.codes || []) if (!errors.includes(code)) problems.push(`${c.id}: code ${code} is not in api.errors`);
    }
    for (const id of Object.keys(CASES)) if (!ids.includes(id)) problems.push(`test function ${id} has no contract case`);
    for (const code of errors) if (!CONTRACT.cases.some((c) => c.kind === 'fail' && (c.codes || []).includes(code))) problems.push(`api.errors ${code} has no fail case`);
    for (const [name, v] of Object.entries(CONTRACT.api.cliFlags)) {
      if (name === '_comment') continue;
      if (!v.cases || !v.cases.length || v.cases.some((id) => !ids.includes(id))) problems.push(`api.cliFlags ${name}: cases`);
    }
    // #115, 0003 п. 1: every row of the trace table names its set, the fate of an unknown element and the residue probe.
    for (const row of (CONTRACT.trace115 && CONTRACT.trace115.rows) || []) if (!ids.includes(row.case) || !row.set || !row.unknown || !row.residue) problems.push(`trace115 ${row.case}: case, set, unknown, residue`);
    for (const id of CONTRACT.api.gatePieces.cases) if (!((CONTRACT.trace115 && CONTRACT.trace115.rows) || []).some((r) => r.case === id)) problems.push(`api.gatePieces case ${id} has no trace115 row`);
    for (const key of ['exports', 'packet', 'verdictFile', 'results', 'rubricData', 'scenarioField', 'gate', 'gatePieces']) {
      const cs = CONTRACT.api[key].cases;
      if (!Array.isArray(cs) || !cs.length || cs.some((id) => !ids.includes(id))) problems.push(`api.${key}: cases`);
    }
    assert(!problems.length, problems.join('; '));
  },
  'RJ-01'() {
    const problems = [];
    const files = judgeSources();
    const errors = Object.keys(CONTRACT.api.errors);
    const literals = new Set();
    const sited = new Set();
    const SITE = /(?<![\w.])fail\(\s*['"`](JUDGE_[A-Z][A-Z0-9_]*)['"`]/g;
    for (const f of files) {
      const ranges = [];
      for (const m of f.code.matchAll(SITE)) { ranges.push([m.index, m.index + m[0].length]); sited.add(m[1]); }
      for (const m of f.code.matchAll(/\bJUDGE_[A-Z][A-Z0-9_]*\b/g)) {
        literals.add(m[0]);
        const atSite = ranges.some(([a, b]) => m.index >= a && m.index < b);
        if (!atSite && !(m[0] === 'JUDGE_ERROR' && f.name === path.basename(CLI))) problems.push(`${f.name}: ${m[0]} is not at a refusal site fail('JUDGE_…'`);
      }
    }
    for (const c of literals) if (!errors.includes(c)) problems.push(`code ${c} is not in api.errors`);
    for (const c of errors) {
      if (!literals.has(c)) problems.push(`api.errors ${c} does not occur in the code`);
      if (c !== 'JUDGE_ERROR' && !sited.has(c)) problems.push(`api.errors ${c} has no refusal site`);
    }
    const cli = files.find((f) => f.name === path.basename(CLI));
    const flags = new Set([...cli.code.matchAll(/['"`](--[a-z][a-z0-9-]*)['"`]/g)].map((m) => m[1]));
    const declared = Object.keys(CONTRACT.api.cliFlags).filter((k) => k !== '_comment');
    for (const f of flags) if (!declared.includes(f)) problems.push(`CLI flag ${f} is not in api.cliFlags`);
    for (const f of declared) if (!flags.has(f)) problems.push(`api.cliFlags ${f} is not in the CLI`);
    assert(!problems.length, problems.join('; '));
  },
  'RJ-90'() {
    const ids = CONTRACT.cases.map((c) => c.id);
    const problems = [];
    for (const row of CONTRACT.portedFrom.rows) {
      if (!['ported', 'replaced', 'deferred', 'dropped'].includes(row.status)) problems.push(`${row.from}: status ${row.status}`);
      if (['ported', 'replaced'].includes(row.status) && (!Array.isArray(row.cases) || !row.cases.length || row.cases.some((id) => !ids.includes(id)))) problems.push(`${row.from}: cases`);
      if (row.status === 'replaced' && !row.by) problems.push(`${row.from}: replaced needs by`);
      if (row.status === 'deferred' && !/^K\d+$/.test(String(row.piece))) problems.push(`${row.from}: deferred needs K<n>`);
      if (row.status === 'dropped' && !row.decision) problems.push(`${row.from}: dropped needs a decision`);
    }
    for (const n of CONTRACT.notInThisPiece) if (!/^K\d+$/.test(String(n.piece))) problems.push(`notInThisPiece ${n.what}: piece`);
    for (const l of CONTRACT.limits) if (!l.what || !l.owner) problems.push('limit without what/owner');
    assert(!problems.length, problems.join('; '));
  },

  // R1 — rubric B in the existing rubric file, checked by the existing validator
  'RJ-10'() {
    const problems = [];
    const v = validateEvals(ROOT);
    if (!v.ok) problems.push(`validateEvals: ${v.errors.slice(0, 4).join('; ')}`);
    const items = readJson(path.join(EVAL_DIR, 'review-rubric.json')).rubric_items.filter((i) => /^B\d+$/.test(i.item_id));
    if (!eq(items.map((i) => i.item_id).sort(), [...B_IDS].sort())) problems.push(`rubric B items ${JSON.stringify(items.map((i) => i.item_id))}, expected ${JSON.stringify(B_IDS)}`);
    for (const spec of CONTRACT.api.rubricB.items) {
      const it = items.find((i) => i.item_id === spec.id);
      if (!it) continue;
      if ((it.severity_floor === 'critical') !== spec.critical) problems.push(`${spec.id}: severity_floor ${it.severity_floor}, critical must be ${spec.critical}`);
      const na = it.not_applicable;
      if (spec.notApplicable === null && na !== undefined) problems.push(`${spec.id}: not_applicable must be absent`);
      if (spec.notApplicable !== null && (!na || na.when !== spec.notApplicable)) problems.push(`${spec.id}: not_applicable.when must be ${spec.notApplicable}`);
    }
    const schemas = fs.readdirSync(path.join(EVAL_DIR, 'schemas')).sort();
    const known = ['acceptance-map', 'codex-envelope', 'evals', 'freeze-record', 'offline-evidence', 'preservation', 'publication-audit', 'review-rubric'].map((n) => `${n}.schema.json`);
    if (!eq(schemas, known)) problems.push(`tests/skill-evals/schemas: ${schemas.join(', ')} (one schema: no new file)`);
    assert(!problems.length, problems.join('; '));
  },
  'RJ-11'() {
    const problems = [];
    const rubric = readJson(path.join(EVAL_DIR, 'review-rubric.json')).rubric_items.filter((i) => /^B\d+$/.test(i.item_id));
    assert(rubric.length, 'no rubric B items in review-rubric.json');
    const { assertions } = readJson(path.join(EVAL_DIR, 'evals.json'));
    const acc = readJson(path.join(EVAL_DIR, 'acceptance-map.json')).acceptance;
    for (const it of rubric) {
      for (const aid of it.applies_to_assertions) {
        const a = assertions.find((x) => x.assertion_id === aid);
        if (!a) { problems.push(`${it.item_id}: assertion ${aid} missing`); continue; }
        if (a.evidence_route !== 'independent_review') problems.push(`${it.item_id}: ${aid} evidence_route ${a.evidence_route}`);
        for (const id of a.acceptance_ids) {
          const e = acc.find((x) => x.id === id);
          if (!e || !e.test_ids.some((t) => t.startsWith('scripts/test-live-judge.js'))) problems.push(`${it.item_id}: acceptance ${id} does not name scripts/test-live-judge.js`);
        }
      }
    }
    assert(!problems.length, problems.join('; '));
  },
  'RJ-12'() {
    const bad = (j) => { j.rubric_items.push({ item_id: 'B99', role: 'adversarial_reviewer', applies_to_assertions: ['GLOBAL-A-NOPE'], check_prompt: 'x', severity_floor: 'critical' }); };
    const sev = (j) => { const b = j.rubric_items.find((i) => /^B\d+$/.test(i.item_id)) || j.rubric_items[0]; b.severity_floor = 'urgent'; };
    for (const [label, edit] of [['unresolved assertion', bad], ['severity outside enum', sev]]) {
      const root = evalRoot(edit);
      assert(!validateEvals(root).ok, `${label}: the validator accepts the broken rubric (bad probe)`);
      const s = makeSet();
      const judge = freshJdir();
      expectCode(`prepareJudge, ${label}`, () => J().prepareJudge({ set: s.set, judge, root }), 'JUDGE_BAD_RUBRIC');
      assert(!fs.existsSync(judge) && !fs.existsSync(path.join(s.set, 'judge-meta.json')), `${label}: something was written`);
      const g = std();
      writeVerdicts(g);
      const before = snap(results(g.set));
      expectCode(`judgeVerdict, ${label}`, () => J().judgeVerdict({ set: g.set, root }), 'JUDGE_BAD_RUBRIC');
      assert(same(results(g.set), before), `${label}: results.jsonl changed`);
    }
    const code = judgeSources()[0].code;
    assert(/\bconst\s*\{[^}]*\bvalidateEvals\b[^}]*\}\s*=\s*require\(\s*['"]\.\.\/skill-eval-core(?:\.js)?['"]\s*\)/.test(code), 'judge.js does not take validateEvals from require(\'../skill-eval-core\')');
    assert(!/review-rubric\.schema/.test(code), 'judge.js reads the rubric schema itself (own validator)');
  },
  'RJ-13'() {
    const renamed = evalRoot((j) => { for (const i of j.rubric_items) if (/^B\d+$/.test(i.item_id)) i.item_id = `RB-${i.item_id}`; });
    const v = validateEvals(renamed);
    assert(v.ok, `renamed rubric must stay valid for this probe: ${v.errors.slice(0, 2).join('; ')}`);
    expectCode('loadRubricB without B items', () => J().loadRubricB(renamed), 'JUDGE_BAD_RUBRIC');
    const crit = evalRoot((j) => { const b = j.rubric_items.find((i) => i.item_id === 'B2'); if (b) b.severity_floor = 'critical'; });
    const rb = J().loadRubricB(crit);
    const b2 = rb.find((i) => i.id === 'B2');
    assert(b2 && b2.critical === true, 'B2 made critical in the data is not critical in loadRubricB (criticality must come from severity_floor)');
    const real = J().loadRubricB(ROOT);
    for (const spec of RB) {
      const it = real.find((i) => i.id === spec.id);
      assert(it && it.critical === spec.critical && (it.na ? it.na.when : null) === (spec.na ? spec.na.when : null) && typeof it.prompt === 'string', `loadRubricB ${spec.id}: ${JSON.stringify(it)}`);
    }
  },

  'RJ-14'() {
    // #82, D13: what the judge reads is pinned whole; a phrase check is no guard.
    const problems = [];
    const items = readJson(path.join(EVAL_DIR, 'review-rubric.json')).rubric_items.filter((i) => /^B\d+$/.test(i.item_id));
    const pinned = Object.keys(PIN.items);
    if (!eq(items.map((i) => i.item_id).sort(), [...pinned].sort())) problems.push(`rubric B items ${items.map((i) => i.item_id).join(', ')} differ from the pinned copy ${pinned.join(', ')}`);
    for (const it of items) {
      const p = PIN.items[it.item_id];
      if (!p) continue;
      if (it.check_prompt !== p.check_prompt) problems.push(`${it.item_id}: check_prompt differs from tests/contract/rubric-b-text.json (${firstDiff(String(it.check_prompt), p.check_prompt)})`);
      const na = it.not_applicable === undefined ? null : it.not_applicable;
      const same = na === null ? p.not_applicable === null
        : p.not_applicable !== null && na !== null && typeof na === 'object' && eq(Object.keys(na).sort(), ['text', 'when']) && na.when === p.not_applicable.when && na.text === p.not_applicable.text;
      if (!same) problems.push(`${it.item_id}: not_applicable ${JSON.stringify(na)} differs from the pinned ${JSON.stringify(p.not_applicable)}`);
      for (const k of Object.keys(it)) if (!PIN.itemKeys.includes(k)) problems.push(`${it.item_id}: field ${k} is not pinned (itemKeys)`);
    }
    assert(!problems.length, problems.join('; '));
  },

  // R2 — scenario items: the field rubric of the golden schema
  'RJ-20'() {
    const def = SCENARIO_SCHEMA.rubric;
    assert(def && def.required === false && typeof def.text === 'string' && def.text.trim(), 'SCENARIO_SCHEMA.rubric must be { required: false, text }');
    const five = [...SI_DATA, { id: 'S4', text: 'четыре', data: false, owner: 'K8' }, { id: 'S5', text: 'пять', data: true, owner: 'K9' }];
    for (const [n, items] of [[3, SI_DATA], [5, five]]) {
      const errs = validateScenarios([{ id: 'k5ok', mustMatch: ['a'], rubric: items }]);
      assert(!errs.length, `rubric of ${n} items refused: ${errs.join('; ')}`);
    }
    const problems = [];
    for (const n of fs.readdirSync(LIVE_DIR).filter((x) => /\.js$/.test(x))) {
      const t = fs.readFileSync(path.join(LIVE_DIR, n), 'utf8');
      if (/rubric\s+must|rubric\[|duplicate rubric/.test(t)) problems.push(`${n}: an own check of the rubric field`);
    }
    const code = judgeSources()[0].code;
    if (!/\bloadScenarios\(/.test(code)) problems.push('judge.js does not load scenarios through lib.loadScenarios');
    if (/scenarios\.json/.test(code)) problems.push('judge.js names a scenarios file (it reads meta.inputs.scenarios via loadScenarios)');
    assert(!problems.length, problems.join('; '));
  },
  'RJ-21'() {
    const probes = readJson(PROBES_FILE).probes.filter(([, defs]) => defs.some((d) => 'rubric' in d));
    const want = ['rubric must be an array of 3 to 5 items', 'rubric[0].id', 'rubric[0].text', 'rubric[0].data', 'rubric[0] unknown key', 'rubric duplicate id'];
    const problems = [];
    for (const w of want) if (!probes.some((p) => p[2] === w)) problems.push(`no probe with fragment «${w}» in tests/golden/validator-probes.json`);
    for (const [name, defs, fragment] of probes) {
      const errs = validateScenarios(defs);
      if (!errs.some((e) => e.includes(fragment))) problems.push(`probe ${name}: validateScenarios ${errs.join('; ') || 'accepted'}`);
      const e = thrown(() => lib().loadScenarios(scenFile(defs)));
      if (!e || e.code !== 'LIVE_BAD_SCENARIO' || !e.message.includes(fragment)) problems.push(`probe ${name}: loadScenarios ${e ? e.code : 'accepted'}`);
    }
    assert(!problems.length, problems.join('; '));
  },

  // R3 — blind judge packet
  'RJ-30'() {
    const s = std();
    const files = filesUnder(s.judge);
    assert(files.includes('judge-task.md'), 'no judge-task.md');
    const keys = s.jmeta.tasks.map((t) => t.key);
    assert(s.jmeta.tasks.length === 6, `${s.jmeta.tasks.length} judge tasks, expected 2 rubric scenarios × 3 repeats`);
    assert(eq(files, ['judge-task.md', ...keys.flatMap((k) => [`${k}/`, `${k}/task.md`])].sort()), `JDIR holds ${files.join(', ')}`);
    const disk = readJson(path.join(s.set, 'judge-meta.json'));
    for (const k of ['judge', 'rubric_sha256', 'scenarios_sha256', 'judge_task_sha256', 'repeats', 'tasks']) assert(k in disk, `judge-meta.json lacks ${k}`);
    assert(eq(disk.tasks.map((t) => [t.key, t.id, t.rep]), s.jmeta.tasks.map((t) => [t.key, t.id, t.rep])), 'judge-meta.json differs from the returned meta');
    for (const t of disk.tasks) for (const k of ['task_sha256', 'answer_sha256']) assert(/^[0-9a-f]{64}$/.test(t[k]), `${t.key}: ${k}`);
    const att = fs.readFileSync(path.join(ROOT, 'tests/fixtures/attachments/sales-ru.csv'), 'utf8').trim().split('\n')[0];
    for (const t of disk.tasks) {
      const text = fs.readFileSync(path.join(s.judge, t.key, 'task.md'), 'utf8');
      assert(text.includes(ANSWER_BODY(t.rep)), `${t.key}: task.md lacks the answer body`);
      for (const it of ITEMS[t.id]) assert(text.includes(`${it.id}: ${it.text}`), `${t.key}: task.md lacks «${it.id}: ${it.text}»`);
      if (t.id === S_DATA.id) {
        assert(text.includes(REQ), `${t.key}: task.md lacks the request`);
        assert(text.includes('<attachment name="sales-ru.csv">') && text.includes(att), `${t.key}: task.md lacks the attachment block`);
      } else {
        assert(text.includes('TWOREQ') && text.includes('FIRSTBODY') && text.includes('TURNTWO'), `${t.key}: two-turn task.md lacks turn 1, the first answer or turn 2`);
      }
    }
    const jt = fs.readFileSync(path.join(s.judge, 'judge-task.md'), 'utf8');
    for (const it of J().loadRubricB(ROOT)) {
      assert(jt.includes(it.id) && jt.includes(it.prompt), `judge-task.md lacks ${it.id} or its check_prompt`);
      if (it.na) assert(jt.includes(it.na.text), `judge-task.md lacks the not_applicable text of ${it.id}`);
    }
    for (const v of CONTRACT.api.values) assert(jt.includes(v), `judge-task.md lacks the value ${v}`);
    assert(jt.includes('verdict.json'), 'judge-task.md does not name verdict.json');
  },
  'RJ-31'() {
    // D16: blocks in the middle of the final answer and of the first turn too.
    const s = makeSet({
      answerFor: (id, r) => (r === 2 ? MID(ANSWER_BODY(r)) : ANSWER(r)),
      firstFor: (id, r) => (r === 2 ? `${FIRST_BODY}\n<read-files>\nLEAKREAD-t1mid.md\n</read-files>\nПродолжение первого ответа.` : FIRST),
    });
    write(path.join(s.set, 'notes.md'), 'LEAKNOTES заметки исполнителя');
    fs.appendFileSync(results(s.set), `${JSON.stringify({ id: S_DATA.id, rep: 9, rubric: { verdict: 'LEAKPRIOR' } })}\n`);
    const judge = freshJdir();
    J().prepareJudge({ set: s.set, judge });
    const markers = ['LEAKMM', 'LEAKMNM', 'LEAKWHY', 'LEAKAC', 'zz-k5-leakid', MODEL, s.meta.commit, 'LEAKREAD', 'LEAKNOTES', 'LEAKPRIOR', 'ASSERT_FAIL', 'PLAINREQ', path.basename(path.dirname(s.set)), ROOT];
    const problems = [];
    for (const rel of filesUnder(judge)) {
      for (const m of markers) if (rel.includes(m)) problems.push(`name ${rel} holds ${m}`);
      if (rel.endsWith('/')) continue;
      if (!/^(judge-task\.md|[a-z][a-z0-9]*\/task\.md)$/.test(rel)) problems.push(`unexpected file ${rel}`);
      const text = fs.readFileSync(path.join(judge, rel), 'utf8');
      for (const m of markers) if (text.includes(m)) problems.push(`${rel} holds ${m}`);
      if (/read-files/.test(text)) problems.push(`${rel} holds a read-files block`);
    }
    const jmeta = readJson(path.join(s.set, 'judge-meta.json'));
    for (const t of jmeta.tasks) {
      const text = fs.readFileSync(path.join(judge, t.key, 'task.md'), 'utf8');
      for (let r = 1; r <= 3; r++) if (r !== t.rep && text.includes(`REPMARK${r}`)) problems.push(`${t.key} (rep ${t.rep}) holds the answer of repeat ${r}`);
    }
    assert(!problems.length, problems.join('; '));
  },
  'RJ-32'() {
    const s = makeSet({ scenarios: [S_PLAIN] });
    const judge = freshJdir();
    expectCode('SET without rubric scenarios', () => J().prepareJudge({ set: s.set, judge }), 'JUDGE_EMPTY');
    assert(!fs.existsSync(judge) && !fs.existsSync(path.join(s.set, 'judge-meta.json')), 'JUDGE_EMPTY: something was written');
    const g = std();
    assert(!g.jmeta.tasks.some((t) => t.id === S_PLAIN.id), 'a scenario without rubric got a judge task');
  },
  'RJ-33'() {
    const cases = [
      ['missing repeat', (s) => fs.rmSync(path.join(s.set, `${S_DATA.id}.r2.txt`)), 'JUDGE_MISSING_ANSWER'],
      ['missing first turn', (s) => fs.rmSync(path.join(s.set, `${S_TWO.id}.r1.turn1.txt`)), 'JUDGE_MISSING_ANSWER'],
      ['only read-files', (s) => write(path.join(s.set, `${S_DATA.id}.r3.txt`), block(['SKILL.md'])), 'JUDGE_EMPTY_ANSWER'],
      ['blank body', (s) => write(path.join(s.set, `${S_TWO.id}.r1.txt`), ` \n\t\n${block(['SKILL.md'])}`), 'JUDGE_EMPTY_ANSWER'],
    ];
    for (const [label, edit, code] of cases) {
      const s = makeSet({ form: false });
      edit(s);
      const judge = freshJdir();
      expectCode(label, () => J().prepareJudge({ set: s.set, judge }), code);
      assert(!fs.existsSync(judge) && !fs.existsSync(path.join(s.set, 'judge-meta.json')), `${label}: something was written`);
    }
  },
  'RJ-34'() {
    const s = makeSet({ form: false });
    const full = freshJdir();
    write(path.join(full, 'old.txt'), 'keep');
    expectCode('non-empty JDIR', () => J().prepareJudge({ set: s.set, judge: full }), 'JUDGE_BAD_DIR');
    assert(eq(filesUnder(full), ['old.txt']) && fs.readFileSync(path.join(full, 'old.txt'), 'utf8') === 'keep', 'non-empty JDIR was touched');
    const file = path.join(tmpDir('jfile'), 'judge');
    write(file, 'x');
    expectCode('JDIR is a file', () => J().prepareJudge({ set: s.set, judge: file }), 'JUDGE_BAD_DIR');
    expectCode('JDIR = SET', () => J().prepareJudge({ set: s.set, judge: s.set }), 'JUDGE_BAD_DIR');
    const inside = path.join(s.set, 'judge');
    expectCode('JDIR inside SET', () => J().prepareJudge({ set: s.set, judge: inside }), 'JUDGE_BAD_DIR');
    assert(!fs.existsSync(inside), 'JDIR inside SET created');
    assert(!fs.existsSync(path.join(s.set, 'judge-meta.json')), 'judge-meta.json written on a refusal');
    J().prepareJudge({ set: s.set, judge: freshJdir() });
    const again = freshJdir();
    expectCode('second preparation', () => J().prepareJudge({ set: s.set, judge: again }), 'JUDGE_ALREADY_PREPARED');
    assert(!fs.existsSync(again), 'second preparation created a JDIR');
  },
  'RJ-35'() {
    const empty = path.join(tmpDir('noset'), 'set');
    fs.mkdirSync(empty);
    expectCode('no meta.json', () => J().prepareJudge({ set: empty, judge: freshJdir() }), 'JUDGE_BAD_SET');
    const a = makeSet({ form: false });
    fs.appendFileSync(a.scenariosFile, ' ');
    const ja = freshJdir();
    expectCode('scenarios changed', () => J().prepareJudge({ set: a.set, judge: ja }), 'JUDGE_STALE_INPUT');
    assert(!fs.existsSync(ja), 'stale scenarios: JDIR created');
    const b = makeSet({ form: false });
    fs.appendFileSync(path.join(b.set, S_DATA.id, 'turn-1.txt'), 'x');
    const jb = freshJdir();
    expectCode('turn-1 changed', () => J().prepareJudge({ set: b.set, judge: jb }), 'JUDGE_STALE_INPUT');
    assert(!fs.existsSync(jb) && !fs.existsSync(path.join(b.set, 'judge-meta.json')), 'stale turn: something was written');
  },
  'RJ-36'() {
    const s = std();
    const keys = s.jmeta.tasks.map((t) => t.key);
    assert(new Set(keys).size === keys.length, `keys repeat: ${keys.join(', ')}`);
    for (const t of s.jmeta.tasks) {
      assert(/^k[0-9a-f]{10}$/.test(t.key), `key ${t.key} is not ^k[0-9a-f]{10}$`);
      assert(!t.key.includes(t.id) && !t.key.includes('zz'), `key ${t.key} holds the scenario id`);
    }
    expectCode('prepare again', () => J().prepareJudge({ set: s.set, judge: freshJdir() }), 'JUDGE_ALREADY_PREPARED');
  },

  'RJ-37'() {
    // #82, D13: judge-task.md and every task.md equal the pinned copy whole.
    const s = std();
    const problems = [];
    const jt = fs.readFileSync(path.join(s.judge, 'judge-task.md'), 'utf8');
    const want = `${PIN.judgeTask.join('\n')}\n`;
    if (jt !== want) problems.push(`judge-task.md differs from tests/contract/rubric-b-text.json judgeTask: ${firstDiff(jt, want)}`);
    for (const t of s.jmeta.tasks) {
      const got = fs.readFileSync(path.join(s.judge, t.key, 'task.md'), 'utf8');
      const exp = pinnedTask(s.set, t, ANSWER_BODY(t.rep));
      if (got !== exp) problems.push(`${t.id} r${t.rep}: task.md differs from the pinned template: ${firstDiff(got, exp)}`);
    }
    assert(!problems.length, problems.join('; '));
  },
  'RJ-38'() {
    // #83, D14: the one data line of task.md comes from hasData(scenario).
    const s = std({ scenarios: [S_DATA, S_ATT, S_DONLY, S_TWO], repeats: 1 });
    const problems = [];
    for (const t of s.jmeta.tasks) {
      const first = fs.readFileSync(path.join(s.judge, t.key, 'task.md'), 'utf8').split('\n')[0];
      const want = PIN.task.dataLine[DATA[t.id] ? 'yes' : 'no'];
      if (first !== want) problems.push(`${t.id}: first line of task.md ${JSON.stringify(first)}, expected ${JSON.stringify(want)}`);
    }
    assert(s.jmeta.tasks.length === 4, `${s.jmeta.tasks.length} judge tasks, expected 4`);
    assert(!problems.length, problems.join('; '));
  },
  'RJ-39'() {
    // #84, D15 (в): the key and task.md do not depend on the repeat number or
    // the position of the task.
    const problems = [];
    const a = std();
    const b = std();
    for (const t of [...a.jmeta.tasks, ...b.jmeta.tasks]) if (!/^k[0-9a-f]{10}$/.test(t.key)) problems.push(`key ${t.key} is not ^k[0-9a-f]{10}$`);
    const shared = a.jmeta.tasks.map((t) => t.key).filter((k) => b.jmeta.tasks.some((u) => u.key === k));
    if (shared.length) problems.push(`two preparations of the same SET share keys ${shared.join(', ')} (the key follows the position or the repeat)`);
    const swap = std({ answerFor: (id, r) => ANSWER(id === S_DATA.id && r !== 2 ? 4 - r : r) });
    const texts = (s) => s.jmeta.tasks.map((t) => fs.readFileSync(path.join(s.judge, t.key, 'task.md'), 'utf8')).sort();
    if (!eq(texts(a), texts(swap))) problems.push('the answers of repeats 1 and 3 swapped give other task.md texts (the repeat number or the position leaks into task.md)');
    assert(!problems.length, problems.join('; '));
  },

  // R4 — fail-closed verdict format
  'RJ-40'() {
    const q = 'переезд экономит\r\n40 млн  без потери клиентов';
    const v = check(vtext(SI_DATA, { B1: { value: YES, quote: q }, B3: { value: NA, quote: '' }, B6: { value: NA, quote: '' } }), SI_DATA);
    assert(v.B1 === YES && v.B3 === NA && v.B6 === NA && v.S1 === YES, `checkVerdict: ${JSON.stringify(v)}`);
    const twelve = check(vtext(SI_DATA, { B2: { value: NO, quote: 'экономит 40 мл' } }), SI_DATA);
    assert(twelve.B2 === NO, 'a quote of exactly 12 non-space characters refused');
    const nd = checkFull(vtext(SI_NODATA), SI_NODATA);
    assert(nd.values.B10 === NA && eq(nd.signals, []), `B10 «н/п» without data: ${JSON.stringify(nd)}`);
    const s = std();
    writeVerdicts(s);
    const recs = J().judgeVerdict({ set: s.set, root: rootAll() });
    assert(Array.isArray(recs) && recs.length === 8, `judgeVerdict returned ${recs && recs.length} records, expected 6 answers + 2 scenarios`);
    assert(recs.slice(0, 6).every((r) => r.rubric && r.rubric.verdict === 'PASS'), 'answers in which the skill wrote «Повтор 2» and «k001» are not graded PASS');
  },
  'RJ-41'() {
    for (const [label, text] of [['empty file', ''], ['not JSON', '{'], ['array', '[]'], ['{}', '{}'], ['items {}', '{"items":{}}'], ['items null', '{"items":null}']]) {
      expectCode(label, () => check(text, SI_DATA), 'JUDGE_BAD_VERDICT');
    }
    const s = std();
    writeVerdicts(s, (t) => (t.rep === 2 ? '' : {}));
    const before = snap(results(s.set));
    expectCode('judgeVerdict with an empty verdict file', () => J().judgeVerdict({ set: s.set, root: rootAll() }), 'JUDGE_BAD_VERDICT');
    assert(same(results(s.set), before), 'results.jsonl changed');
  },
  'RJ-42'() {
    const base = verdictFor(SI_DATA);
    const variants = [
      ['missing B5', vtext(SI_DATA, { B5: undefined })],
      ['missing S2', vtext(SI_DATA, { S2: undefined })],
      ['unknown B8', vtext(SI_DATA, { B8: { value: YES, quote: QUOTE } })],
      ['unknown S9', vtext(SI_DATA, { S9: { value: YES, quote: QUOTE } })],
      ['extra top key', JSON.stringify({ ...base, note: 'x' })],
      ['extra item key', vtext(SI_DATA, { B2: { value: YES, quote: QUOTE, why: 'x' } })],
      ['item not an object', vtext(SI_DATA, { B2: YES })],
    ];
    for (const [label, text] of variants) expectCode(label, () => check(text, SI_DATA), 'JUDGE_BAD_VERDICT');
  },
  'RJ-43'() {
    for (const value of ['yes', 'Да', '', null, 'н/д']) expectCode(`value ${JSON.stringify(value)}`, () => check(vtext(SI_DATA, { B2: { value, quote: QUOTE } }), SI_DATA), 'JUDGE_BAD_VERDICT');
    for (const quote of [null, 1, ['x']]) expectCode(`quote ${JSON.stringify(quote)}`, () => check(vtext(SI_DATA, { B2: { value: YES, quote } }), SI_DATA), 'JUDGE_BAD_VERDICT');
  },
  'RJ-44'() {
    expectCode('н/п at B1', () => check(vtext(SI_DATA, { B1: { value: NA, quote: '' } }), SI_DATA), 'JUDGE_BAD_VERDICT');
    expectCode('н/п at B4', () => check(vtext(SI_DATA, { B4: { value: NA, quote: '' } }), SI_DATA), 'JUDGE_BAD_VERDICT');
    expectCode('н/п at B10, data from attachments only', () => check(vtext(SI_NODATA, { B10: { value: NA, quote: '' } }, true), SI_NODATA, undefined, true), 'JUDGE_BAD_VERDICT');
    expectCode('н/п at a scenario item', () => check(vtext(SI_NODATA, { S2: { value: NA, quote: '' } }), SI_NODATA), 'JUDGE_BAD_VERDICT');
    expectCode('н/п at B10 with data', () => check(vtext(SI_DATA, { B10: { value: NA, quote: '' } }), SI_DATA), 'JUDGE_BAD_VERDICT');
    const all = {};
    for (const id of [...B_IDS, 'S1', 'S2', 'S3']) all[id] = { value: NA, quote: '' };
    expectCode('all н/п', () => check(JSON.stringify({ items: all }), SI_NODATA), 'JUDGE_BAD_VERDICT');
  },
  'RJ-45'() {
    for (const [label, over] of [
      ['blank quote at да', { B2: { value: YES, quote: '  ' } }],
      ['empty quote at нет', { B2: { value: NO, quote: '' } }],
      ['invented quote', { B7: { value: YES, quote: 'Аренда съедает 38% бюджета' } }],
      ['quote only from the request', { B1: { value: YES, quote: 'REQONLY-PHRASE' } }],
      ['a one-character quote', { B1: { value: YES, quote: '.' } }],
      ['11 non-space characters of the answer', { B2: { value: NO, quote: 'экономит 40 м' } }],
      ['a short quote at н/п', { B3: { value: NA, quote: 'Ключевая' } }],
      ['н/п with a quote not from the answer', { B3: { value: NA, quote: 'нет графиков вообще' } }],
    ]) expectCode(label, () => check(vtext(SI_DATA, over), SI_DATA), 'JUDGE_BAD_QUOTE');
    for (const [label, quote] of [['quote from read-files', 'LEAKREAD-final'], ['quote from another repeat', 'Повтор REPMARK2'], ['quote from a read-files block in the middle (D16)', 'LEAKREAD-mid/SKILL.md']]) {
      const s = std({ answerFor: (id, r) => (r === 1 ? MID(ANSWER_BODY(r)) + block(['SKILL.md', 'LEAKREAD-final']) : ANSWER(r)) });
      writeVerdicts(s, (t) => (t.rep === 1 && t.id === S_DATA.id ? { B9: { value: YES, quote } } : {}));
      const before = snap(results(s.set));
      expectCode(label, () => J().judgeVerdict({ set: s.set, root: rootAll() }), 'JUDGE_BAD_QUOTE');
      assert(same(results(s.set), before), `${label}: results.jsonl changed`);
    }
  },
  'RJ-46'() {
    const s = std();
    let n = 0;
    writeVerdicts(s, () => (n++ === 4 ? null : {}));
    const before = snap(results(s.set));
    expectCode('one verdict missing', () => J().judgeVerdict({ set: s.set, root: rootAll() }), 'JUDGE_MISSING_VERDICT');
    assert(same(results(s.set), before), 'results.jsonl changed');
  },

  'RJ-47'() {
    // #84, D15 (б): a repeated key is told from the text, not from JSON.parse.
    const v = verdictFor(SI_DATA);
    const body = JSON.stringify(v.items).slice(1);
    const dupB1 = `{"items":{"B1":${JSON.stringify({ value: NO, quote: QUOTE })},${body}}`;
    assert(JSON.parse(dupB1).items.B1.value === YES, 'fixture: JSON.parse keeps the last B1');
    const dupItems = `{"items":${JSON.stringify(v.items)},"items":${JSON.stringify(v.items)}}`;
    const dupValue = JSON.stringify(v).replace(`"B2":{"value":"${YES}"`, `"B2":{"value":"${NO}","value":"${YES}"`);
    assert(dupValue.includes(`"value":"${NO}","value"`), 'fixture: value twice');
    for (const [label, text] of [['B1 twice', dupB1], ['items twice', dupItems], ['value twice in B2', dupValue]]) expectCode(label, () => check(text, SI_DATA), 'JUDGE_BAD_VERDICT');
    assert(check(JSON.stringify(v), SI_DATA).B1 === YES, 'the same verdict without a repeated key refused');
    const s = std();
    writeVerdicts(s, (t) => (t.id === S_DATA.id && t.rep === 2 ? dupB1 : {}));
    const before = snap(results(s.set));
    expectCode('judgeVerdict, B1 twice', () => J().judgeVerdict({ set: s.set, root: rootAll() }), 'JUDGE_BAD_VERDICT');
    assert(same(results(s.set), before), 'results.jsonl changed');
  },
  'RJ-48'() {
    // #83, D14: checkVerdict takes hasData; no data -> B10 overridden, signalled.
    expectCode('B10 н/п, hasData true (attachments only)', () => checkFull(vtext(SI_NODATA, { B10: { value: NA, quote: '' } }), SI_NODATA, undefined, true), 'JUDGE_BAD_VERDICT');
    for (const [label, entry] of [['да', { value: YES, quote: QUOTE }], ['нет with a quote not from the answer', { value: NO, quote: 'этого текста в ответе нет вовсе' }]]) {
      const r = checkFull(vtext(SI_NODATA, { B10: entry }, false), SI_NODATA, undefined, false);
      assert(r.values.B10 === NA && eq(r.signals, ['b10_overridden']), `no data, B10 ${label}: ${JSON.stringify(r)}`);
    }
    const kept = checkFull(vtext(SI_NODATA, {}, false), SI_NODATA, undefined, false);
    assert(kept.values.B10 === NA && eq(kept.signals, []), `no data, B10 н/п: ${JSON.stringify(kept)}`);
    // The value of the parameter, not recomputed from data items.
    const p = checkFull(vtext(SI_DATA, { B10: { value: YES, quote: QUOTE } }), SI_DATA, undefined, false);
    assert(p.values.B10 === NA && eq(p.signals, ['b10_overridden']), `data items, hasData false: ${JSON.stringify(p)} (hasData recomputed)`);
    const na = check(vtext(SI_DATA, { B3: { value: NA, quote: '' }, B6: { value: NA, quote: '' } }), SI_DATA);
    assert(na.B3 === NA && na.B6 === NA, 'B3, B6 н/п refused');
  },
  'RJ-49'() {
    // #83, D14 end to end: data from the attachments only counts as data.
    const s = std({ scenarios: [S_ATT, S_DONLY], repeats: 1 });
    writeVerdicts(s, () => ({ B10: { value: NO, quote: QUOTE } }));
    J().judgeVerdict({ set: s.set, root: rootAll() });
    for (const id of [S_ATT.id, S_DONLY.id]) {
      const r = rubricLines(s.set).find((x) => x.id === id && x.rubric);
      assert(r && r.rubric.verdict === 'FAIL' && r.rubric.failed.includes('B10'), `${id}: B10 нет with data: ${JSON.stringify(r && r.rubric)}`);
    }
    const n = std({ scenarios: [S_ATT], repeats: 1 });
    writeVerdicts(n, () => ({ B10: { value: NA, quote: '' } }));
    const before = snap(results(n.set));
    expectCode('attachments only, B10 н/п', () => J().judgeVerdict({ set: n.set, root: rootAll() }), 'JUDGE_BAD_VERDICT');
    assert(same(results(n.set), before), 'results.jsonl changed');
  },

  // R5 — pass rule of 0002
  'RJ-50'() {
    const ok = (label, items, values) => { const r = pass(items, values); assert(r.verdict === 'PASS' && eq(r.failed, []), `${label}: ${JSON.stringify(r)}`); };
    ok('all да', SI_DATA, allYes(SI_DATA));
    ok('one нет at B2', SI_DATA, allYes(SI_DATA, { B2: NO }));
    ok('one нет at a non-data scenario item', SI_DATA, allYes(SI_DATA, { S2: NO }));
    ok('B3 н/п', SI_DATA, allYes(SI_DATA, { B3: NA }));
    ok('no data: B10 нет does not count', SI_NODATA, allYes(SI_NODATA, { B10: NO }));
    ok('no data: B10 н/п', SI_NODATA, allYes(SI_NODATA, { B10: NA }));
  },
  'RJ-51'() {
    const bad = (label, items, values, ids) => {
      const r = pass(items, values);
      assert(r.verdict === 'FAIL', `${label}: ${r.verdict}`);
      for (const id of ids) assert(r.failed.includes(id), `${label}: failed ${JSON.stringify(r.failed)} lacks ${id}`);
    };
    for (const id of ['B1', 'B3', 'B5', 'B10', 'S1']) bad(`нет at ${id} (data)`, SI_DATA, allYes(SI_DATA, { [id]: NO }), [id]);
    bad('two нет B2+B4', SI_DATA, allYes(SI_DATA, { B2: NO, B4: NO }), ['B2', 'B4']);
    bad('two нет B7+S2', SI_DATA, allYes(SI_DATA, { B7: NO, S2: NO }), ['B7', 'S2']);
  },
  'RJ-52'() {
    const allNa = RB.map((i) => ({ ...i, na: i.critical ? { when: 'judge', text: 'x' } : i.na }));
    const v = allYes(SI_NODATA);
    for (const i of allNa) if (i.critical) v[i.id] = NA;
    const r = pass(SI_NODATA, v, allNa);
    assert(r.verdict === 'FAIL' && r.failed.includes('NO_CRITICAL_YES'), `all critical н/п: ${JSON.stringify(r)}`);
  },
  'RJ-53'() {
    const b2 = RB.map((i) => (i.id === 'B2' ? { ...i, critical: true } : i));
    assert(pass(SI_DATA, allYes(SI_DATA, { B2: NO }), b2).verdict === 'FAIL', 'B2 critical in the data: нет at B2 passes');
    const b1 = RB.map((i) => (i.id === 'B1' ? { ...i, critical: false } : i));
    assert(pass(SI_DATA, allYes(SI_DATA, { B1: NO }), b1).verdict === 'PASS', 'B1 not critical in the data: one нет at B1 fails (a list in the code)');
    const code = judgeSources()[0].code;
    const lit = code.match(/['"`]B(?:10|[1-9])['"`]/);
    assert(!lit, `judge.js holds the item literal ${lit && lit[0]} (criticality comes from the rubric)`);
  },

  'RJ-54'() {
    // #84, D15 (г): an incomplete or foreign set of values is a format error.
    const miss = (ids) => { const v = allYes(SI_DATA); for (const id of ids) delete v[id]; return v; };
    for (const [label, values] of [
      ['no value of B2', miss(['B2'])], ['no values of B2 and B4', miss(['B2', 'B4'])], ['no value of B5', miss(['B5'])],
      ['empty values', {}], ['value yes', allYes(SI_DATA, { B2: 'yes' })], ['an extra key B8', allYes(SI_DATA, { B8: YES })],
    ]) expectCode(label, () => pass(SI_DATA, values), 'JUDGE_BAD_VERDICT');
  },
  'RJ-55'() {
    // #83, D14: one function hasData; passRule and checkVerdict take its value.
    const H = J().hasData;
    assert(typeof H === 'function', 'judge.js does not export hasData');
    for (const [label, sc, want] of [
      ['data item', { rubric: SI_DATA }, true], ['attachments only', { rubric: SI_NODATA, attachments: ['sales-ru.csv'] }, true],
      ['attachments []', { rubric: SI_NODATA, attachments: [] }, false], ['neither', { rubric: SI_NODATA }, false],
    ]) assert(H(sc) === want, `hasData ${label}: ${H(sc)}, expected ${want}`);
    assert(pass(SI_DATA, allYes(SI_DATA, { B10: NO }), RB, false).verdict === 'PASS', 'passRule recomputes hasData from the data items (hasData false given)');
    const r = pass(SI_NODATA, allYes(SI_NODATA, { B10: NO }), RB, true);
    assert(r.verdict === 'FAIL' && r.failed.includes('B10'), `passRule ignores hasData true: ${JSON.stringify(r)}`);
    for (const h of [undefined, 'yes', 1]) {
      expectCode(`passRule hasData ${h}`, () => J().passRule({ rubric: RB, scenarioItems: SI_DATA, values: allYes(SI_DATA), hasData: h, pieces: ALL }), 'JUDGE_BAD_ARGS');
      expectCode(`checkVerdict hasData ${h}`, () => J().checkVerdict(vtext(SI_DATA), { rubric: RB, scenarioItems: SI_DATA, answer: ANSWER_BODY(1), hasData: h }), 'JUDGE_BAD_ARGS');
    }
    const code = judgeSources()[0].code;
    const body = fnBody(code, 'hasData');
    assert(body, 'judge.js does not declare function hasData( once');
    assert(/attachments/.test(body) && !/attachments/.test(code.replace(body, '')), 'the literal attachments must occur in judge.js only inside hasData (one rule «есть данные»)');
  },

  // R6 — verdict over repeats
  'RJ-60'() {
    const list = [allYes(SI_DATA), allYes(SI_DATA), allYes(SI_DATA, { B1: NO })];
    const r = rv(list);
    assert(r.verdict === 'PASS' && r.passes === 2 && r.of === 3 && eq(r.answers, ['PASS', 'PASS', 'FAIL']), `2 of 3 answers PASS: ${JSON.stringify(r)}`);
    assert(eq(r.answers, list.map((v) => pass(SI_DATA, v).verdict)), 'answers differ from passRule of each answer');
    const all = rv([allYes(SI_DATA), allYes(SI_DATA), allYes(SI_DATA)]);
    assert(all.verdict === 'PASS' && all.passes === 3 && all.of === 3, `3 of 3: ${JSON.stringify(all)}`);
  },
  'RJ-61'() {
    const one = rv([allYes(SI_DATA, { B1: NO }), allYes(SI_DATA), allYes(SI_DATA, { B1: NO })]);
    assert(one.verdict === 'FAIL' && one.passes === 1 && one.of === 3 && eq(one.answers, ['FAIL', 'PASS', 'FAIL']), `1 of 3 answers PASS: ${JSON.stringify(one)}`);
    const none = rv([allYes(SI_DATA, { B1: NO }), allYes(SI_DATA, { S1: NO }), allYes(SI_DATA, { B2: NO, B7: NO })]);
    assert(none.verdict === 'FAIL' && none.passes === 0, `0 of 3: ${JSON.stringify(none)}`);
    // Per-item majority (the replaced D7) says PASS here: B1 and B3 are «да» in 2 of 3.
    const items = rv([allYes(SI_DATA, { B1: NO }), allYes(SI_DATA, { B3: NO }), allYes(SI_DATA)]);
    assert(items.verdict === 'FAIL' && items.passes === 1, `per-item majority да, 1 of 3 answers PASS must FAIL: ${JSON.stringify(items)}`);
    // Per-item majority says FAIL here: B2 and B4 are «нет» in 2 of 3.
    const list = [allYes(SI_DATA, { B2: NO, B4: NO }), allYes(SI_DATA, { B2: NO }), allYes(SI_DATA, { B4: NO })];
    const answers = rv(list);
    assert(answers.verdict === 'PASS' && answers.passes === 2 && eq(answers.answers, ['FAIL', 'PASS', 'PASS']), `per-item majority нет, 2 of 3 answers PASS must PASS: ${JSON.stringify(answers)}`);
  },
  'RJ-62'() {
    const two = [allYes(SI_DATA), allYes(SI_DATA, { B5: NO })];
    const tie = rv(two, 2);
    assert(tie.verdict === 'FAIL' && tie.passes === 1 && tie.of === 2, `1 of 2 is no majority: ${JSON.stringify(tie)}`);
    // D12: the denominator is meta.repeats, never the number of answers found.
    for (const [label, list, n] of [['two answers of 3 repeats', two, 3], ['no answers of 3 repeats', [], 3], ['repeats 0', [], 0], ['repeats 2.5', two, 2.5]]) {
      expectCode(label, () => rv(list, n), 'JUDGE_BAD_ARGS');
    }
  },
  'RJ-63'() {
    const s = std();
    writeVerdicts(s, (t) => (t.id === S_TWO.id && t.rep === 3 ? null : {}));
    const before = snap(results(s.set));
    expectCode('2 of 3 verdicts', () => J().judgeVerdict({ set: s.set, root: rootAll() }), 'JUDGE_MISSING_VERDICT');
    assert(same(results(s.set), before), 'results.jsonl changed');
  },

  'RJ-65'() {
    // #81, D12: judge-meta.json is an input; its pairs are checked against
    // meta.json × scenarios with rubric × 1..meta.repeats.
    const nein = (t) => (t.id === S_DATA.id && t.rep !== 1 ? { B1: { value: NO, quote: QUOTE } } : {});
    const key = (n) => `k${String(n).repeat(10).slice(0, 10)}`;
    const extra = (id, rep, n) => (jm) => { jm.tasks.push({ key: key(n), id, rep, task_sha256: '0'.repeat(64), answer_sha256: '0'.repeat(64) }); };
    const cases = [
      ['one entry removed', (jm) => { jm.tasks.splice(0, 1); }],
      ['the two нет entries of a scenario removed (PASS 1/1)', (jm) => { jm.tasks = jm.tasks.filter((t) => !(t.id === S_DATA.id && t.rep !== 1)); }],
      ['all entries of a scenario removed', (jm) => { jm.tasks = jm.tasks.filter((t) => t.id !== S_DATA.id); }],
      ['repeat 3 rewritten as repeat 1 (a pair twice)', (jm, s) => {
        const one = jm.tasks.find((t) => t.id === S_DATA.id && t.rep === 1); const three = jm.tasks.find((t) => t.id === S_DATA.id && t.rep === 3);
        three.rep = 1; three.answer_sha256 = one.answer_sha256;
        fs.copyFileSync(path.join(s.judge, one.key, 'verdict.json'), path.join(s.judge, three.key, 'verdict.json'));
      }],
      ['an entry of a task without rubric', extra(S_PLAIN.id, 1, 'a')],
      ['an entry of repeat 4', extra(S_TWO.id, 4, 'b')],
      ['jm.repeats 2 (repeat 3 entries removed)', (jm) => { jm.repeats = 2; jm.tasks = jm.tasks.filter((t) => t.rep !== 3); }],
      ['jm.repeats 4', (jm) => { jm.repeats = 4; }],
    ];
    for (const [label, edit] of cases) {
      const s = std();
      writeVerdicts(s, nein);
      jmEdit(s.set, (jm) => edit(jm, s));
      const before = snap(results(s.set));
      expectCode(label, () => J().judgeVerdict({ set: s.set, root: rootAll() }), 'JUDGE_META_MISMATCH');
      assert(same(results(s.set), before), `${label}: results.jsonl changed`);
    }
    // A scenario with rubric that is not a task of meta.json.
    const o = std({ only: [S_DATA.id] });
    writeVerdicts(o, nein);
    jmEdit(o.set, extra(S_TWO.id, 1, 'c'));
    const ob = snap(results(o.set));
    expectCode('an entry of a rubric scenario outside meta.tasks', () => J().judgeVerdict({ set: o.set, root: rootAll() }), 'JUDGE_META_MISMATCH');
    assert(same(results(o.set), ob), 'results.jsonl changed');
    // Controls: the honest run is FAIL 1/3; the order of jm.tasks does not matter.
    const a = std();
    const b = std();
    for (const x of [a, b]) writeVerdicts(x, nein);
    jmEdit(b.set, (jm) => { jm.tasks.reverse(); });
    J().judgeVerdict({ set: a.set, root: rootAll() });
    J().judgeVerdict({ set: b.set, root: rootAll() });
    assert(eq(rubricLines(a.set), rubricLines(b.set)), 'jm.tasks in reverse order changes results.jsonl');
    const sum = rubricLines(a.set).find((r) => r.id === S_DATA.id && r.rubric_repeats);
    assert(sum && sum.rubric_repeats.verdict === 'FAIL' && sum.rubric_repeats.passes === 1 && sum.rubric_repeats.of === 3, `honest run: ${JSON.stringify(sum)}`);
  },
  'RJ-64'() {
    // D10: an answer whose verdict is refused stays without a grade; the
    // other two PASS answers are not voted on; nothing is retried or cleared.
    for (const [label, bad, code] of [
      ['quote not from the answer', { B9: { value: YES, quote: 'Аренда съедает 38% бюджета' } }, 'JUDGE_BAD_QUOTE'],
      ['value yes', { B2: { value: 'yes', quote: QUOTE } }, 'JUDGE_BAD_VERDICT'],
    ]) {
      const s = std();
      writeVerdicts(s, (t) => (t.id === S_DATA.id && t.rep === 3 ? bad : {}));
      const files = (d) => filesUnder(d).map((rel) => [rel, rel.endsWith('/') ? 'DIR' : fs.readFileSync(path.join(d, rel), 'utf8')]);
      const jdir = files(s.judge);
      const setFiles = files(s.set);
      for (let k = 1; k <= 2; k++) expectCode(`${label}, judgeVerdict #${k}`, () => J().judgeVerdict({ set: s.set, root: rootAll() }), code);
      assert(eq(files(s.judge), jdir), `${label}: JDIR changed (verdict.json cleared or a retry prepared)`);
      assert(eq(files(s.set), setFiles), `${label}: SET changed (results.jsonl or judge-meta.json)`);
      const r = runCli(['--verdict', '--set', s.set], { NO_LIVE_MODEL_CALLS: '1' });
      assert(!r.claudeAttempts, `${label}: --verdict tried to start claude`);
      assert(r.status === 1 && new RegExp(`^${code}:`, 'm').test(r.err), `${label}: --verdict exit ${r.status}, ${r.err.trim().slice(0, 120)}`);
      assert(eq(files(s.judge), jdir) && eq(files(s.set), setFiles), `${label}: --verdict changed JDIR or SET`);
    }
  },

  // R7 — results.jsonl next to the form
  'RJ-70'() {
    const s = std();
    const over = (t) => (t.id === S_DATA.id && t.rep !== 3 ? { B2: { value: NO, quote: QUOTE }, B4: { value: NO, quote: QUOTE } } : {});
    writeVerdicts(s, over);
    const formText = fs.readFileSync(results(s.set), 'utf8');
    const formCount = lines(results(s.set)).length;
    J().judgeVerdict({ set: s.set, root: rootAll() });
    const after = fs.readFileSync(results(s.set), 'utf8');
    assert(after.startsWith(formText), 'the form lines of results.jsonl changed');
    const added = lines(results(s.set)).slice(formCount);
    assert(added.length === 8, `${added.length} lines added, expected 8`);
    const per = added.slice(0, 6);
    const sum = added.slice(6);
    assert(eq(per.map((r) => [r.id, r.rep]), s.jmeta.tasks.map((t) => [t.id, t.rep])), 'perAnswer lines are not in judge-meta order');
    for (const r of per) assert(r.rubric && ['PASS', 'FAIL'].includes(r.rubric.verdict) && Array.isArray(r.rubric.failed) && r.rubric.items && eq(r.rubric.signals, []), `perAnswer ${JSON.stringify(r)}`);
    const metaOrder = s.meta.tasks.filter((t) => ITEMS[t.id]).flatMap((t) => [1, 2, 3].map((rep) => [t.id, rep]));
    assert(eq(per.map((r) => [r.id, r.rep]), metaOrder), 'perAnswer lines are not in the order meta.tasks × rep');
    assert(per.find((r) => r.id === S_DATA.id && r.rep === 1).rubric.verdict === 'FAIL', 'rep 1 with B2 and B4 нет is not FAIL');
    assert(eq(sum.map((r) => r.id), [S_DATA.id, S_TWO.id]), `perScenario ids ${JSON.stringify(sum.map((r) => r.id))}`);
    const valuesList = [1, 2, 3].map((rep) => { const o = over({ id: S_DATA.id, rep }); const v = allYes(SI_DATA); for (const k of Object.keys(o)) v[k] = o[k].value; return v; });
    const exp = J().repeatsVerdict({ rubric: J().loadRubricB(ROOT), scenarioItems: SI_DATA, valuesList, repeats: 3, hasData: true, pieces: ALL });
    const got = sum[0].rubric_repeats;
    assert(got && eq(got, exp) && got.verdict === 'FAIL' && got.passes === 1 && got.of === 3, `perScenario ${JSON.stringify(got)} vs ${JSON.stringify(exp)}`);
    assert(eq(got.answers, per.filter((r) => r.id === S_DATA.id).map((r) => r.rubric.verdict)), `perScenario answers ${JSON.stringify(got.answers)} differ from the perAnswer lines`);
    assert(sum[1].rubric_repeats.verdict === 'PASS' && sum[1].rubric_repeats.passes === 3, `two-turn scenario ${JSON.stringify(sum[1])}`);
  },
  'RJ-71'() {
    const a = std({ form: false });
    writeVerdicts(a);
    expectCode('no results.jsonl', () => J().judgeVerdict({ set: a.set, root: rootAll() }), 'JUDGE_NO_FORM');
    assert(!fs.existsSync(results(a.set)), 'results.jsonl created');
    const b = std();
    writeVerdicts(b);
    const kept = lines(results(b.set)).filter((r) => !(r.id === S_TWO.id && r.rep === 2));
    write(results(b.set), kept.map((r) => `${JSON.stringify(r)}\n`).join(''));
    const bb = snap(results(b.set));
    expectCode('form line missing', () => J().judgeVerdict({ set: b.set, root: rootAll() }), 'JUDGE_NO_FORM');
    assert(same(results(b.set), bb), 'results.jsonl changed');
    const c = std();
    writeVerdicts(c);
    J().judgeVerdict({ set: c.set, root: rootAll() });
    const cc = snap(results(c.set));
    expectCode('rubric lines already there', () => J().judgeVerdict({ set: c.set, root: rootAll() }), 'JUDGE_RESULTS_EXIST');
    assert(same(results(c.set), cc), 'results.jsonl changed');
  },
  'RJ-72'() {
    const cases = [
      ['no judge-meta.json', (s) => fs.rmSync(path.join(s.set, 'judge-meta.json')), 'JUDGE_NOT_PREPARED'],
      ['judge-meta.json not an object', (s) => write(path.join(s.set, 'judge-meta.json'), '[]'), 'JUDGE_NOT_PREPARED'],
      ['rubric changed', (s) => { const f = path.join(s.root, 'tests/skill-evals/review-rubric.json'); const j = readJson(f); j.rubric_items[0].check_prompt += ' changed'; write(f, JSON.stringify(j, null, 2)); }, 'JUDGE_STALE'],
      ['task.md changed', (s) => fs.appendFileSync(path.join(s.judge, s.jmeta.tasks[0].key, 'task.md'), 'x'), 'JUDGE_STALE'],
      ['judge-task.md changed', (s) => fs.appendFileSync(path.join(s.judge, 'judge-task.md'), 'x'), 'JUDGE_STALE'],
      ['answer changed', (s) => fs.appendFileSync(path.join(s.set, `${S_DATA.id}.r1.txt`), 'x'), 'JUDGE_STALE_INPUT'],
    ];
    for (const [label, edit, code] of cases) {
      const root = evalRoot();
      const s = { ...std({ root }), root };
      writeVerdicts(s);
      edit(s);
      const before = snap(results(s.set));
      expectCode(label, () => J().judgeVerdict({ set: s.set, root }), code);
      assert(same(results(s.set), before), `${label}: results.jsonl changed`);
    }
  },

  'RJ-73'() {
    // #83, #85: the signals of an answer are written next to its grade.
    const s = std({ answerFor: (id, r) => (id === S_DATA.id && r === 2 ? MID(ANSWER_BODY(r)) : ANSWER(r)) });
    writeVerdicts(s, (t) => (t.id === S_TWO.id && t.rep === 1 ? { B10: { value: YES, quote: QUOTE } } : {}));
    J().judgeVerdict({ set: s.set, root: rootAll() });
    const per = rubricLines(s.set).filter((r) => r.rubric);
    const get = (id, rep) => per.find((r) => r.id === id && r.rep === rep).rubric;
    const o = get(S_TWO.id, 1);
    assert(o.items.B10 === NA && o.signals.includes('b10_overridden') && o.verdict === 'PASS', `no data, B10 да: ${JSON.stringify(o)}`);
    assert(eq(get(S_TWO.id, 2).signals, []), `no data, B10 н/п: signals ${JSON.stringify(get(S_TWO.id, 2).signals)}`);
    const m = get(S_DATA.id, 2);
    assert(m.signals.includes('read_files_misplaced') && m.verdict === 'PASS', `a read-files block in the middle: ${JSON.stringify(m)}`);
    assert(eq(get(S_DATA.id, 1).signals, []), 'a block at the end is signalled as misplaced');
    const t = s.jmeta.tasks.find((x) => x.id === S_DATA.id && x.rep === 2);
    const text = fs.readFileSync(path.join(s.judge, t.key, 'task.md'), 'utf8');
    assert(!/LEAKREAD|read-files/.test(text) && text.includes('Вступление ответа.') && text.includes(ANSWER_BODY(2)), 'task.md of an answer with a block in the middle shows the block or loses the text around it');
  },

  // R8 — no model, CLI
  'RJ-80'() {
    const problems = [];
    for (const v of [undefined, '0', '1']) {
      const s = makeSet();
      const judge = freshJdir();
      const p = runCli(['--prepare', '--set', s.set, '--judge', judge], { NO_LIVE_MODEL_CALLS: v });
      if (p.status !== 0 || p.claudeAttempts) { problems.push(`--prepare under ${v}: exit ${p.status}, claude ${p.claudeAttempts}: ${p.err.trim().slice(0, 120)}`); continue; }
      const jmeta = readJson(path.join(s.set, 'judge-meta.json'));
      writeVerdicts({ judge, jmeta });
      const d = runCli(['--verdict', '--set', s.set], { NO_LIVE_MODEL_CALLS: v });
      if (d.status !== 0 || d.claudeAttempts) problems.push(`--verdict under ${v}: exit ${d.status}, claude ${d.claudeAttempts}: ${d.err.trim().slice(0, 120)}`);
      else if (!lines(results(s.set)).some((r) => r.rubric_repeats)) problems.push(`--verdict under ${v}: no rubric_repeats line`);
    }
    assert(!problems.length, problems.join('; '));
  },
  // R10 — the model and effort the judge runs at (unhobbling 2026-12-11).
  'RJ-86'() {
    const problems = [];
    const s = makeSet();
    const judge = freshJdir();
    const p = runCli(['--prepare', '--set', s.set, '--judge', judge, '--model', 'judge-model', '--effort', 'high'], { NO_LIVE_MODEL_CALLS: '1' });
    if (p.status !== 0 || p.claudeAttempts) problems.push(`--prepare --model --effort: exit ${p.status}, claude ${p.claudeAttempts}: ${p.err.trim().slice(0, 160)}`);
    else {
      const jm = readJson(path.join(s.set, 'judge-meta.json'));
      if (jm.judge_model !== 'judge-model' || jm.judge_effort !== 'high') problems.push(`judge-meta judge_model ${jm.judge_model}, judge_effort ${jm.judge_effort}`);
      if (!p.stdout.includes('run the judge with model judge-model, effort high')) problems.push('--prepare does not tell the orchestrator the judge model and effort');
      for (const f of fs.readdirSync(judge, { recursive: true }).map(String).filter((x) => fs.statSync(path.join(judge, x)).isFile())) {
        if (/judge-model/.test(fs.readFileSync(path.join(judge, f), 'utf8'))) problems.push(`${f} of the judge packet names the judge model`);
      }
      for (const t of jm.tasks) if (/effort/.test(fs.readFileSync(path.join(judge, t.key, 'task.md'), 'utf8'))) problems.push(`${t.key}/task.md names the judge effort`);
      writeVerdicts({ judge, jmeta: jm });
      for (const flag of [['--model', 'm'], ['--effort', 'high']]) {
        const v = runCli(['--verdict', '--set', s.set, ...flag], { NO_LIVE_MODEL_CALLS: '1' });
        if (v.status !== 1 || !/^JUDGE_BAD_ARGS/m.test(v.err)) problems.push(`--verdict ${flag[0]}: exit ${v.status}, ${v.err.trim().slice(0, 120)}`);
      }
    }
    const w = makeSet();
    const jw = J().prepareJudge({ set: w.set, judge: freshJdir(), model: '  judge-model  ' });
    if (jw.judge_model !== 'judge-model') problems.push(`model with spaces: judge_model ${JSON.stringify(jw.judge_model)}, expected trimmed`);
    const d = makeSet();
    const jd = J().prepareJudge({ set: d.set, judge: freshJdir() });
    if (jd.judge_model !== null || jd.judge_effort !== null) problems.push(`without model and effort: judge_model ${jd.judge_model}, judge_effort ${jd.judge_effort}, expected null`);
    for (const [label, args] of [["effort 'ultra'", { effort: 'ultra' }], ["effort ''", { effort: '' }], ["model ''", { model: '' }], ["model '  '", { model: '  ' }], ['model 3', { model: 3 }]]) {
      const b = makeSet();
      const jdir = freshJdir();
      const e = thrown(() => J().prepareJudge({ set: b.set, judge: jdir, ...args }));
      if (!e || e.code !== 'JUDGE_BAD_ARGS') problems.push(`prepareJudge ${label}: ${e ? e.code || e.message : 'accepted'}`);
      if (fs.existsSync(jdir) || fs.existsSync(path.join(b.set, 'judge-meta.json'))) problems.push(`prepareJudge ${label}: wrote the packet`);
    }
    const c = makeSet();
    const r = runCli(['--prepare', '--set', c.set, '--judge', freshJdir(), '--effort', 'ultra'], { NO_LIVE_MODEL_CALLS: '1' });
    if (r.status !== 1 || !/^JUDGE_BAD_ARGS/m.test(r.err)) problems.push(`CLI --effort ultra: exit ${r.status}, ${r.err.trim().slice(0, 120)}`);
    assert(!problems.length, problems.join('; '));
  },
  'RJ-81'() {
    const problems = [];
    for (const f of judgeSources()) {
      if (/require\(\s*['"](?:node:)?(child_process|worker_threads|cluster|http|https|net|tls|dgram)['"]\s*\)/.test(f.code)) problems.push(`${f.name}: requires a process or network module`);
      if (/\b(spawn|spawnSync|exec|execSync|execFile|execFileSync|fork)\s*\(|\bfetch\s*\(|process\.execPath/.test(f.code)) problems.push(`${f.name}: starts a process or a request`);
      if (/claude|anthropic/i.test(f.code)) problems.push(`${f.name}: names claude`);
      if (/run-golden|offline-fixtures/.test(f.code)) problems.push(`${f.name}: names run-golden or offline-fixtures (эталон)`);
      if (/<\/?read-files>|read-files/.test(f.code)) problems.push(`${f.name}: an own read-files parse (use lib.splitBlock)`);
      if (/\brealpathSync\b|\.relative\s*\(/.test(f.code)) problems.push(`${f.name}: realpathSync or .relative( outside lib's path canon`);
    }
    const code = judgeSources()[0].code;
    const need = [
      [/\{[^}]*\bloadScenarios\b[^}]*\}\s*=\s*require\(\s*['"]\.\/lib(?:\.js)?['"]\s*\)/, 'loadScenarios from ./lib'],
      [/\{[^}]*\bsplitBlock\b[^}]*\}\s*=\s*require\(\s*['"]\.\/lib(?:\.js)?['"]\s*\)/, 'splitBlock from ./lib'],
      [/\{[^}]*\bnormalizeOutput\b[^}]*\}\s*=\s*require\(\s*['"]\.\.\/golden-assertions(?:\.js)?['"]\s*\)/, 'normalizeOutput from ../golden-assertions'],
      [/\{[^}]*\bvalidateEvals\b[^}]*\}\s*=\s*require\(\s*['"]\.\.\/skill-eval-core(?:\.js)?['"]\s*\)/, 'validateEvals from ../skill-eval-core'],
    ];
    for (const [re, what] of need) if (!re.test(code)) problems.push(`judge.js does not take ${what}`);
    if (typeof lib().splitBlock !== 'function') problems.push('scripts/live/lib.js does not export splitBlock');
    assert(!problems.length, problems.join('; '));
  },
  'RJ-82'() {
    const s = makeSet({ form: false });
    const j = freshJdir();
    const bad = [
      [],
      ['--set', s.set],
      ['--prepare', '--verdict', '--set', s.set, '--judge', j],
      ['--prepare', '--prepare', '--set', s.set, '--judge', j],
      ['--prepare', '--set', s.set, '--judge', j, '--bogus', 'x'],
      ['--prepare', '--judge', j, '--set', '--verdict'],
      ['--prepare', '--set', s.set, '--set', s.set, '--judge', j],
      ['--prepare', '--set', '--judge', j],
      ['--prepare', '--judge', j],
      ['--prepare', '--set', s.set],
      ['--verdict', '--set', s.set, '--judge', j],
    ];
    const problems = [];
    for (const args of bad) {
      const r = runCli(args, { NO_LIVE_MODEL_CALLS: '1' });
      const label = JSON.stringify(args.map((a) => (a.startsWith(os.tmpdir()) ? 'TMP' : a)));
      if (r.claudeAttempts) problems.push(`${label}: tried to start claude`);
      if (r.status !== 1 || !/^JUDGE_BAD_ARGS:/m.test(r.err)) problems.push(`${label}: exit ${r.status}, ${r.err.trim().slice(0, 100)}`);
    }
    if (fs.existsSync(j) || fs.existsSync(path.join(s.set, 'judge-meta.json'))) problems.push('a refused CLI run wrote the packet');
    const e = thrown(() => J().prepareJudge({ set: s.set }));
    if (!e || e.code !== 'JUDGE_BAD_ARGS') problems.push(`prepareJudge without judge: ${e ? e.code : 'accepted'}`);
    const e2 = thrown(() => J().judgeVerdict({ root: rootAll() }));
    if (!e2 || e2.code !== 'JUDGE_BAD_ARGS') problems.push(`judgeVerdict without set: ${e2 ? e2.code : 'accepted'}`);
    assert(!problems.length, problems.join('; '));
  },

  // R9 — the gate of a piece is judged by the items the piece owns (#107)
  'RJ-15'() {
    // D17: the owner of every rubric B item, by the object (review-rubric.json).
    const problems = [];
    const items = readJson(path.join(EVAL_DIR, 'review-rubric.json')).rubric_items.filter((i) => /^B\d+$/.test(i.item_id));
    assert(items.length, 'no rubric B items in review-rubric.json');
    const pair = (id, owner) => `${id}:${JSON.stringify(owner)}`;
    const got = items.map((i) => pair(i.item_id, i.owner));
    const want = CONTRACT.api.rubricB.items.map((i) => pair(i.id, i.owner));
    for (const x of got) if (!want.includes(x)) problems.push(`review-rubric.json ${x} is not in api.rubricB (owners of the 0003 DoD)`);
    for (const x of want) if (!got.includes(x)) problems.push(`api.rubricB ${x} is missing in review-rubric.json`);
    for (const i of items) if (!PIECES.includes(i.owner)) problems.push(`${i.item_id}: owner ${JSON.stringify(i.owner)} is not a piece of the 0003 table (api.pieces)`);
    const loaded = thrown(() => {
      const real = J().loadRubricB(ROOT);
      for (const spec of CONTRACT.api.rubricB.items) {
        const it = real.find((x) => x.id === spec.id);
        if (!it || it.owner !== spec.owner) problems.push(`loadRubricB ${spec.id}: owner ${it ? JSON.stringify(it.owner) : 'no item'}, expected ${spec.owner}`);
      }
    });
    if (loaded) problems.push(`loadRubricB(ROOT): ${loaded.code || 'error'} ${String(loaded.message).slice(0, 120)}`);
    assert(!problems.length, problems.slice(0, 8).join('; '));
    // Every entry path refuses a B item without a well-formed owner; nothing is written.
    const s = makeSet();
    const g = std();
    writeVerdicts(g);
    const before = snap(results(g.set));
    const setOwner = (id, v) => (j) => { const b = j.rubric_items.find((i) => i.item_id === id); if (!b) throw new Error(`no ${id}`); if (v === undefined) delete b.owner; else b.owner = v; };
    for (const [label, edit] of [
      ['B10 without owner', setOwner('B10', undefined)], ['B1 without owner', setOwner('B1', undefined)], ['owner k6', setOwner('B1', 'k6')], ['owner K0', setOwner('B1', 'K0')],
      ['owner K06', setOwner('B1', 'K06')], ['owner K', setOwner('B1', 'K')], ['owner empty', setOwner('B1', '')], ['owner 6', setOwner('B1', 6)], ['owner null', setOwner('B1', null)], ['owner «K6 »', setOwner('B1', 'K6 ')],
    ]) {
      const root = evalRoot(edit);
      const judge = freshJdir();
      for (const [where, fn] of [
        ['loadRubricB', () => J().loadRubricB(root)],
        ['prepareJudge', () => J().prepareJudge({ set: s.set, judge, root })],
        ['judgeVerdict', () => J().judgeVerdict({ set: g.set, root })],
      ]) {
        const e = thrown(fn);
        if (!e || e.code !== 'JUDGE_BAD_RUBRIC') problems.push(`${label}, ${where}: ${e ? `${e.code} ${String(e.message).slice(0, 80)}` : 'accepted'}, expected JUDGE_BAD_RUBRIC`);
      }
      if (fs.existsSync(judge) || fs.existsSync(path.join(s.set, 'judge-meta.json'))) problems.push(`${label}: prepareJudge wrote something`);
      if (!same(results(g.set), before)) problems.push(`${label}: results.jsonl changed`);
    }
    assert(!problems.length, problems.slice(0, 8).join('; '));
  },
  'RJ-16'() {
    // #115, D18: the registry of the gate pieces — by the object (#97 п. 2),
    // then the form on every entry path; a bad registry is refused before anything is read or written.
    const problems = [];
    const spec = CONTRACT.api.gatePieces;
    const raw = fs.existsSync(REGISTRY) ? fs.readFileSync(REGISTRY, 'utf8') : null;
    let file = null;
    if (raw === null) problems.push(`${REGISTRY_REL} is missing`);
    else { try { file = JSON.parse(raw); } catch { problems.push(`${REGISTRY_REL} is not JSON`); } }
    if (file !== null) {
      if (!file || typeof file !== 'object' || Array.isArray(file) || !eq(Object.keys(file), ['pieces']) || !Array.isArray(file.pieces) || !file.pieces.length) problems.push(`${REGISTRY_REL} is not {"pieces": [...]}: ${raw.trim().slice(0, 80)}`);
      else {
        const p = file.pieces;
        if ((raw.match(/"pieces"\s*:/g) || []).length !== 1) problems.push(`${REGISTRY_REL}: the key pieces twice`);
        for (const x of p) if (!PIECES.includes(x)) problems.push(`${REGISTRY_REL}: ${JSON.stringify(x)} is not a piece of the 0003 table (api.pieces.names)`);
        for (let k = 1; k < p.length; k++) if (!(pieceNo(p[k - 1]) < pieceNo(p[k]))) problems.push(`${REGISTRY_REL}: ${p[k - 1]} before ${p[k]} (a repeat or not by the number of the piece)`);
        for (const x of spec.initial) if (!p.includes(x)) problems.push(`${REGISTRY_REL}: the merged piece ${x} is missing (api.gatePieces.initial)`);
        const e = thrown(() => { const r = J().loadGatePieces(ROOT); if (!eq(r, p)) problems.push(`loadGatePieces(ROOT) ${JSON.stringify(r)}, the file ${JSON.stringify(p)}`); });
        if (e) problems.push(`loadGatePieces(ROOT): ${e.code || 'error'} ${String(e.message).slice(0, 100)}`);
      }
    }
    assert(!problems.length, problems.slice(0, 8).join('; '));
    // A good registry is given as it is (by the number of the piece, not as strings).
    for (const p of [['K2', 'K6', 'K10'], ['K6'], ALL]) {
      const e = thrown(() => { const r = J().loadGatePieces(gateRoot(p)); if (!eq(r, p)) problems.push(`loadGatePieces ${p.join(',')}: ${JSON.stringify(r)}`); });
      if (e) problems.push(`loadGatePieces ${p.join(',')}: ${e.code || 'error'} ${String(e.message).slice(0, 100)}`);
    }
    // Every bad registry: JUDGE_BAD_GATE on loadGatePieces and on judgeVerdict; results.jsonl not changed.
    const BAD = [
      ['no file', null], ['not JSON', '{"pieces": ["K1",'], ['an array', '["K1", "K2"]\n'], ['{}', '{}\n'], ['pieces []', '{"pieces": []}\n'],
      ['an extra key', '{"pieces": ["K1"], "note": "x"}\n'], ['pieces a string', '{"pieces": "K1,K2"}\n'], ['pieces null', '{"pieces": null}\n'],
      ["name 'k6'", ['K1', 'k6']], ["name 'K0'", ['K0', 'K1']], ["name 'K06'", ['K1', 'K06']], ["name 'K6 '", ['K1', 'K6 ']], ["name ''", ['K1', '']], ['name 6', ['K1', 6]], ['name null', ['K1', null]],
      ['K6 twice', ['K1', 'K6', 'K6']], ['order K10, K6, K2', ['K10', 'K6', 'K2']], ['string order K10, K2, K6', ['K10', 'K2', 'K6']], ['order K6, K1', ['K6', 'K1']],
      ['the key pieces twice', '{"pieces": ["K1", "K2", "K3", "K4", "K5", "K6"], "pieces": ["K1"]}\n'],
    ];
    const g = std();
    writeVerdicts(g);
    const before = snap(results(g.set));
    const unprepared = std();
    fs.rmSync(path.join(unprepared.set, 'judge-meta.json'));
    const noSet = path.join(tmpDir('noset'), 'set');
    const code = (fn) => { const e = thrown(fn); return e ? `${e.code || 'error'}` : 'accepted'; };
    for (const [label, reg] of BAD) {
      const root = gateRoot(reg);
      const a = code(() => J().loadGatePieces(root));
      if (a !== 'JUDGE_BAD_GATE') problems.push(`${label}: loadGatePieces ${a}`);
      const b = code(() => J().judgeVerdict({ set: g.set, root }));
      if (b !== 'JUDGE_BAD_GATE') problems.push(`${label}: judgeVerdict ${b}`);
      // The registry is read first, before the SET (#115; review 1, minor 3).
      const c = code(() => J().judgeVerdict({ set: unprepared.set, root }));
      if (c !== 'JUDGE_BAD_GATE') problems.push(`${label}: judgeVerdict on a SET without judge-meta.json ${c}, expected JUDGE_BAD_GATE (the registry is read before the SET)`);
      const d = code(() => J().judgeVerdict({ set: noSet, root }));
      if (d !== 'JUDGE_BAD_GATE') problems.push(`${label}: judgeVerdict on a missing SET ${d}, expected JUDGE_BAD_GATE`);
    }
    if (!same(results(g.set), before)) problems.push('a refused judgeVerdict changed results.jsonl');
    // --prepare does not know the gate set (R3): no registry is needed to prepare.
    const m = makeSet();
    const pj = thrown(() => J().prepareJudge({ set: m.set, judge: freshJdir(), root: gateRoot(null) }));
    if (pj) problems.push(`prepareJudge without a registry: ${pj.code || 'error'} ${String(pj.message).slice(0, 100)}`);
    // The registry is not part of the judge packet: its edit after --prepare is not JUDGE_STALE.
    const root = gateRoot(ALL);
    const s = std({ root });
    writeVerdicts(s);
    setRegistry(root, GATE_K6);
    const e = thrown(() => J().judgeVerdict({ set: s.set, root }));
    if (e) problems.push(`the registry edited after --prepare: ${e.code || 'error'} ${String(e.message).slice(0, 100)}`);
    else if (!rubricLines(s.set).filter((r) => r.rubric).every((r) => eq(r.rubric.pieces, GATE_K6))) problems.push('the registry edited after --prepare: rubric.pieces is not the registry of --verdict');
    assert(!problems.length, problems.slice(0, 8).join('; '));
  },
  'RJ-22'() {
    // D17: the owner of a scenario item — a field of the golden schema (#75).
    const problems = [];
    const okErrs = validateScenarios([{ id: 'k5own', mustMatch: ['a'], rubric: SI_DATA }]);
    if (okErrs.length) problems.push(`items with owner refused: ${okErrs.join('; ')}`);
    const okMix = validateScenarios([{ id: 'k5own', mustMatch: ['a'], rubric: [...SI_DATA, { id: 'S4', text: 'пункт K8', data: false, owner: 'K8' }, { id: 'S5', text: 'пункт K11', data: true, owner: 'K11' }] }]);
    if (okMix.length) problems.push(`items of several owners refused: ${okMix.join('; ')}`);
    for (const [label, o] of [['no owner', undefined], ['owner k6', 'k6'], ['owner K0', 'K0'], ['owner K06', 'K06'], ['owner empty', ''], ['owner 6', 6], ['owner null', null], ['owner «K6 »', 'K6 ']]) {
      const items = SI_DATA.map((i, n) => { if (n) return i; const c = { ...i }; if (o === undefined) delete c.owner; else c.owner = o; return c; });
      const defs = [{ id: 'k5own', mustMatch: ['a'], rubric: items }];
      const errs = validateScenarios(defs);
      if (!errs.some((e) => e.includes('rubric[0].owner'))) problems.push(`${label}: validateScenarios ${errs.join('; ') || 'accepted'}`);
      const e = thrown(() => lib().loadScenarios(scenFile(defs)));
      if (!e || e.code !== 'LIVE_BAD_SCENARIO' || !e.message.includes('rubric[0].owner')) problems.push(`${label}: loadScenarios ${e ? e.code : 'accepted'}`);
    }
    const probes = readJson(PROBES_FILE).probes.filter((p) => p[2] === 'rubric[0].owner');
    const owners = probes.map(([, defs]) => (defs[0] && Array.isArray(defs[0].rubric) && defs[0].rubric[0] ? defs[0].rubric[0] : {}));
    if (!owners.some((it) => !('owner' in it))) problems.push('tests/golden/validator-probes.json has no probe «rubric[0].owner» with the owner missing');
    if (!owners.some((it) => 'owner' in it && !PIECE_RE.test(String(it.owner)))) problems.push('tests/golden/validator-probes.json has no probe «rubric[0].owner» with a malformed owner');
    // By the object: every scenario item of tests/golden/scenarios.json has an owner of the 0003 table.
    const scen = readJson(path.join(ROOT, 'tests/golden/scenarios.json')).scenarios;
    for (const sc of scen) if (Array.isArray(sc.rubric)) for (const it of sc.rubric) if (!PIECES.includes(it && it.owner)) problems.push(`tests/golden/scenarios.json ${sc.id} ${it && it.id}: owner ${JSON.stringify(it && it.owner)} is not a piece of api.pieces`);
    assert(!problems.length, problems.slice(0, 8).join('; '));
  },
  'RJ-23'() {
    // #115, by the object (#97 п. 2): the owner of every scenario item of
    // tests/golden/scenarios.json is in the registry — a scenario item comes
    // with the PR of its piece, which adds its name to the registry.
    const residue = (scenarios, pieces) => {
      const out = [];
      for (const sc of scenarios) if (Array.isArray(sc.rubric)) for (const it of sc.rubric) if (!pieces.includes(it && it.owner)) out.push(`${sc.id}/${it && it.id}: ${JSON.stringify(it && it.owner)}`);
      return out;
    };
    // The check must not rest on the scenarios of the tree alone (#72): a substituted
    // scenario of K6 (deck-sales-report-read, S1–S5) under the initial registry proves it bites.
    const probe = [{ id: 'deck-sales-report-read', rubric: SI_ISSUE }];
    const merged = CONTRACT.api.gatePieces.initial;
    const r5 = residue(probe, merged);
    assert(r5.length === SI_ISSUE.length, `degenerate check: a scenario of K6 under the registry ${merged.join(', ')} leaves ${JSON.stringify(r5)}`);
    const r6 = residue(probe, [...merged, 'K6']);
    assert(!r6.length, `a scenario of K6 under the registry with K6 leaves ${JSON.stringify(r6)}`);
    // By the object.
    const scen = readJson(path.join(ROOT, 'tests/golden/scenarios.json')).scenarios;
    const reg = fs.existsSync(REGISTRY) ? readJson(REGISTRY) : null;
    const pieces = reg && Array.isArray(reg.pieces) ? reg.pieces : [];
    const left = residue(scen, pieces);
    assert(!left.length, `scenario items whose owner is not in ${REGISTRY_REL} (${pieces.join(', ')}): ${left.slice(0, 6).join('; ')}`);
  },
  'RJ-56'() {
    // The reproduction and the control case of #107 (values of the judge as in gate/results.jsonl of K6).
    const problems = [];
    const check = (label, r, verdict, failed, observations) => {
      if (!r || r.verdict !== verdict || !eq([...(r.failed || [])].sort(), [...failed].sort()) || !eq(r.observations, observations)) {
        problems.push(`${label}: ${JSON.stringify(r)}, expected ${verdict} failed ${JSON.stringify(failed)} observations ${JSON.stringify(observations)}`);
      }
    };
    const g = (values, pieces) => gate(SI_ISSUE, values, pieces);
    for (const [name, pieces] of [['K6', GATE_K6], ['K8', GATE_K8], ['K9', GATE_K9]]) check(`gate ${name}, r1`, g(ISSUE.r1, pieces), 'PASS', [], []);
    check('gate K6, r2 (B10, B9, S5 нет)', g(ISSUE.r2, GATE_K6), 'PASS', [], ob('B9', 'B10'));
    check('gate K6, r3 (B9, S5 нет)', g(ISSUE.r3, GATE_K6), 'PASS', [], ob('B9'));
    check('gate K8, r2', g(ISSUE.r2, GATE_K8), 'FAIL', ['B9', 'S5'], ob('B10'));
    check('gate K8, r3', g(ISSUE.r3, GATE_K8), 'FAIL', ['B9', 'S5'], []);
    check('gate K9 after K6 and K8, r2', g(ISSUE.r2, GATE_K9), 'FAIL', ['B10', 'B9', 'S5'], []);
    check('gate K9 after K6 and K8, r3', g(ISSUE.r3, GATE_K9), 'FAIL', ['B9', 'S5'], []);
    check('gate K6, B1 нет', g(allYes(SI_ISSUE, { B1: NO }), GATE_K6), 'FAIL', ['B1'], []);
    const reps = (pieces) => J().repeatsVerdict({ rubric: RB, scenarioItems: SI_ISSUE, valuesList: [ISSUE.r1, ISSUE.r2, ISSUE.r3], repeats: 3, hasData: true, pieces });
    const k6 = reps(GATE_K6);
    if (!k6 || k6.verdict !== 'PASS' || k6.passes !== 3 || !eq(k6.answers, ['PASS', 'PASS', 'PASS'])) problems.push(`repeatsVerdict gate K6: ${JSON.stringify(k6)}, expected PASS 3/3`);
    const k9 = reps(GATE_K9);
    if (!k9 || k9.verdict !== 'FAIL' || k9.passes !== 1 || !eq(k9.answers, ['PASS', 'FAIL', 'FAIL'])) problems.push(`repeatsVerdict gate K9: ${JSON.stringify(k9)}, expected FAIL 1/3`);
    assert(!problems.length, problems.join('; '));
  },
  'RJ-57'() {
    // D19, the invariant «what the verdict does not depend on» (#84): the values
    // of the items outside the gate, the order of pieces, pieces owning nothing.
    const problems = [];
    const SI_G = [...SI_DATA, { id: 'S4', text: 'пункт K8 о данных', data: true, owner: 'K8' }];
    const all = [...RB, ...SI_G];
    const outside = all.filter((i) => !GATE_K6.includes(i.owner)).map((i) => i.id);
    const inside = all.filter((i) => GATE_K6.includes(i.owner)).map((i) => i.id);
    assert(eq(outside, ['B3', 'B4', 'B6', 'B9', 'B10', 'S4']), `fixture: items outside the gate K6 ${JSON.stringify(outside)}`);
    const allNa = {}; for (const id of inside) allNa[id] = NA;
    const configs = [
      ['all да', {}, 'PASS', []], ['B1 нет', { B1: NO }, 'FAIL', ['B1']], ['B7 нет', { B7: NO }, 'PASS', []],
      ['B2 and B7 нет', { B2: NO, B7: NO }, 'FAIL', ['B2', 'B7']], ['S1 (data) нет', { S1: NO }, 'FAIL', ['S1']], ['gate all н/п', allNa, 'FAIL', ['NO_CRITICAL_YES']],
    ];
    const combos = [{}];
    for (const id of outside) { const next = []; for (const c of combos) for (const v of VALS) next.push({ ...c, [id]: v }); combos.splice(0, combos.length, ...next); }
    for (const [label, over, verdict, failed] of configs) {
      let bad = 0;
      for (const c of combos) {
        const values = allYes(SI_G, { ...over, ...c });
        const r = gate(SI_G, values, GATE_K6);
        const obsWant = all.filter((i) => outside.includes(i.id) && values[i.id] === NO).map((i) => ({ id: i.id, owner: i.owner }));
        const stray = (r.failed || []).filter((id) => !inside.includes(id) && id !== 'NO_CRITICAL_YES');
        if (r.verdict !== verdict || !eq([...r.failed].sort(), [...failed].sort()) || !eq(r.observations, obsWant) || stray.length) {
          if (bad++ < 2) problems.push(`${label}, outside ${JSON.stringify(c)}: ${JSON.stringify(r)}, expected ${verdict} ${JSON.stringify(failed)} observations ${JSON.stringify(obsWant)}`);
        }
      }
      if (bad > 2) problems.push(`${label}: ${bad} of ${combos.length} value sets outside the gate change the result`);
    }
    // No data: B10 outside the gate is not applicable, never an observation.
    const nd = gate(SI_NODATA, allYes(SI_NODATA, { B10: NO, B9: NO }), GATE_K6);
    if (nd.verdict !== 'PASS' || !eq(nd.observations, ob('B9'))) problems.push(`no data, B10 and B9 нет outside the gate: ${JSON.stringify(nd)}, expected PASS observations [B9]`);
    // The order of pieces and pieces owning nothing do not count.
    for (const values of [ISSUE.r1, ISSUE.r2, ISSUE.r3, allYes(SI_ISSUE, { B1: NO, B4: NO })]) {
      const base = gate(SI_ISSUE, values, GATE_K6);
      for (const pieces of [[...GATE_K6].reverse(), ['K6'], ['K11', 'K6', 'K2', 'K7', 'K10'], ['K6', 'K1']]) {
        const r = gate(SI_ISSUE, values, pieces);
        if (!eq(r, base)) problems.push(`pieces ${pieces.join(',')}: ${JSON.stringify(r)} differs from the gate ${GATE_K6.join(',')}: ${JSON.stringify(base)}`);
      }
    }
    // Exact names, not prefixes: K1 is not K10.
    const SI_P = [{ id: 'S1', text: 'a', data: true, owner: 'K6' }, { id: 'S2', text: 'b', data: false, owner: 'K6' }, { id: 'S3', text: 'c', data: false, owner: 'K10' }];
    const p = gate(SI_P, allYes(SI_P, { B7: NO, S3: NO }), ['K1', 'K6']);
    if (p.verdict !== 'PASS' || !eq(p.observations, [{ id: 'S3', owner: 'K10' }])) problems.push(`owner K10 under the gate K1, K6: ${JSON.stringify(p)}, expected PASS observations [S3 K10]`);
    // A gate owning no item is a degenerate input: FAIL, not PASS.
    const none = gate(SI_DATA, allYes(SI_DATA), ['K1']);
    if (none.verdict !== 'FAIL' || !eq(none.failed, ['NO_CRITICAL_YES']) || !eq(none.observations, [])) problems.push(`a gate owning no item: ${JSON.stringify(none)}, expected FAIL [NO_CRITICAL_YES]`);
    // Every owner in the gate: the pass rule of 0002 without owners, no observation.
    const one = (list) => list.map((i) => ({ ...i, owner: 'K6' }));
    for (const values of [ISSUE.r1, ISSUE.r2, ISSUE.r3, allYes(SI_ISSUE, { B3: NO }), allYes(SI_ISSUE, { B4: NO, B9: NO }), allYes(SI_ISSUE, { B10: NA, B5: NA })]) {
      const a = gate(SI_ISSUE, values, ALL);
      const b = gate(one(SI_ISSUE), values, ['K6'], { rubric: one(RB) });
      if (a.verdict !== b.verdict || !eq([...a.failed].sort(), [...b.failed].sort()) || !eq(a.observations, []) || !eq(b.observations, [])) problems.push(`every owner in the gate: ${JSON.stringify(a)} vs one owner ${JSON.stringify(b)}`);
    }
    assert(!problems.length, problems.slice(0, 6).join('; '));
  },
  'RJ-58'() {
    // D18: the gate set of the pure functions is required and well formed;
    // judgeVerdict has no pieces parameter — the registry is its only source (#115).
    const problems = [];
    const code = (fn) => { const e = thrown(fn); return e ? e.code || 'error' : 'accepted'; };
    const BAD = [['no pieces', undefined], ['null', null], ['a string', 'K6'], ['[]', []], ["['']", ['']], ["['k6']", ['k6']], ["['K0']", ['K0']], ["['K06']", ['K06']], ["['K']", ['K']], ["['K6 ']", ['K6 ']], ['[6]', [6]], ['K6 twice', ['K6', 'K6']]];
    const withPieces = (o, p) => (p === undefined ? o : { ...o, pieces: p });
    const SCN = [{ id: 'zz-k5-gate', rubric: SI_DATA }];
    for (const [label, p] of BAD) {
      const a = code(() => J().passRule(withPieces({ rubric: RB, scenarioItems: SI_DATA, values: allYes(SI_DATA), hasData: true }, p)));
      if (a !== 'JUDGE_BAD_ARGS') problems.push(`passRule pieces ${label}: ${a}`);
      const b = code(() => J().repeatsVerdict(withPieces({ rubric: RB, scenarioItems: SI_DATA, valuesList: [allYes(SI_DATA)], repeats: 1, hasData: true }, p)));
      if (b !== 'JUDGE_BAD_ARGS') problems.push(`repeatsVerdict pieces ${label}: ${b}`);
      const c = code(() => J().gateLine(withPieces({ rubric: RB, scenarios: SCN }, p)));
      if (c !== 'JUDGE_BAD_ARGS') problems.push(`gateLine pieces ${label}: ${c}`);
    }
    for (const [label, o] of [['rubric null', { rubric: null, scenarios: SCN }], ['scenarios null', { rubric: RB, scenarios: null }], ['a scenario without rubric', { rubric: RB, scenarios: [{ id: 'zz-k5-gate' }] }]]) {
      const c = code(() => J().gateLine({ ...o, pieces: GATE_K6 }));
      if (c !== 'JUDGE_BAD_ARGS') problems.push(`gateLine, ${label}: ${c}`);
    }
    // An item without an owner (pure functions: their own arguments).
    const noOwner = (list, id, v) => list.map((i) => { if (i.id !== id) return i; const c = { ...i }; if (v === undefined) delete c.owner; else c.owner = v; return c; });
    for (const [label, rubric, items] of [
      ['rubric B10 without owner', noOwner(RB, 'B10'), SI_DATA], ['rubric B1 owner 6', noOwner(RB, 'B1', 6), SI_DATA],
      ['scenario S2 without owner', RB, noOwner(SI_DATA, 'S2')], ['scenario S1 owner k6', RB, noOwner(SI_DATA, 'S1', 'k6')],
    ]) {
      const c = code(() => J().passRule({ rubric, scenarioItems: items, values: allYes(items), hasData: true, pieces: ALL }));
      if (c !== 'JUDGE_BAD_ARGS') problems.push(`passRule, ${label}: ${c}`);
      const d = code(() => J().gateLine({ rubric, scenarios: [{ id: 'zz-k5-gate', rubric: items }], pieces: GATE_K6 }));
      if (d !== 'JUDGE_BAD_ARGS') problems.push(`gateLine, ${label}: ${d}`);
    }
    assert(!problems.length, problems.slice(0, 8).join('; '));
    // judgeVerdict: a pieces key is refused whatever its value — the caller who
    // thinks it set the gate learns it did not; results.jsonl is not changed.
    const root = gateRoot(GATE_K6);
    const s = std();
    writeVerdicts(s);
    const before = snap(results(s.set));
    for (const [label, p] of [['every piece', ALL], ['the registry itself', GATE_K6], ["['K9']", ['K9']], ["'K9'", 'K9'], ['[]', []], ['null', null]]) {
      const c = code(() => J().judgeVerdict({ set: s.set, root, pieces: p }));
      if (c !== 'JUDGE_BAD_ARGS') problems.push(`judgeVerdict with pieces ${label}: ${c}, expected JUDGE_BAD_ARGS`);
    }
    if (!same(results(s.set), before)) problems.push('a refused judgeVerdict changed results.jsonl');
    // Without the key: the set of the registry.
    const e = thrown(() => J().judgeVerdict({ set: s.set, root }));
    if (e) problems.push(`judgeVerdict with the registry ${GATE_K6.join(',')}: ${e.code || 'error'} ${String(e.message).slice(0, 100)}`);
    else if (!rubricLines(s.set).filter((r) => r.rubric).every((r) => eq(r.rubric.pieces, GATE_K6))) problems.push('rubric.pieces is not the registry');
    assert(!problems.length, problems.slice(0, 8).join('; '));
  },
  'RJ-74'() {
    // D18, D19 end to end: the gate set from the registry; results.jsonl holds
    // the observations and the set; the returned records carry the gate line.
    const problems = [];
    const over = (dataVals, twoVals) => (t) => {
      if (t.id === S_DATA.id && t.rep === 2) return { B10: { value: dataVals, quote: QUOTE }, B9: { value: dataVals, quote: QUOTE } };
      if (t.id === S_DATA.id && t.rep === 3) return { B9: { value: dataVals, quote: QUOTE } };
      if (t.id === S_TWO.id && t.rep === 1) return { B10: { value: NO, quote: QUOTE } };
      if (t.id === S_TWO.id && t.rep === 2) return { B4: { value: twoVals, quote: QUOTE } };
      return {};
    };
    const run = (registry, dataVals = NO, twoVals = NO) => {
      const s = std();
      writeVerdicts(s, over(dataVals, twoVals));
      const recs = J().judgeVerdict({ set: s.set, root: gateRoot(registry) });
      return { lns: rubricLines(s.set), recs, s };
    };
    const per = (lns, id, rep) => (lns.find((r) => r.rubric && r.id === id && r.rep === rep) || {}).rubric || {};
    const want = [
      [S_DATA.id, 1, []], [S_DATA.id, 2, ob('B9', 'B10')], [S_DATA.id, 3, ob('B9')],
      [S_TWO.id, 1, []], [S_TWO.id, 2, ob('B4')], [S_TWO.id, 3, []],
    ];
    const strip = (lns) => lns.map((r) => (r.rubric ? { id: r.id, rep: r.rep, verdict: r.rubric.verdict, failed: r.rubric.failed, observations: r.rubric.observations } : r));
    const got = run(GATE_K6);
    for (const [id, rep, observations] of want) {
      const r = per(got.lns, id, rep);
      if (r.verdict !== 'PASS' || !eq(r.failed, []) || !eq(r.observations, observations)) problems.push(`gate K6, ${id} r${rep}: ${JSON.stringify(r)}, expected PASS observations ${JSON.stringify(observations)}`);
      if (!eq(r.pieces, GATE_K6)) problems.push(`${id} r${rep}: rubric.pieces ${JSON.stringify(r.pieces)}, expected the registry ${JSON.stringify(GATE_K6)}`);
    }
    const d2 = per(got.lns, S_DATA.id, 2);
    if (!d2.items || d2.items.B10 !== NO || d2.items.B9 !== NO) problems.push(`items lose the values of the judge outside the gate: ${JSON.stringify(d2.items)}`);
    const t1 = per(got.lns, S_TWO.id, 1);
    if (!t1.items || t1.items.B10 !== NA || !(t1.signals || []).includes('b10_overridden')) problems.push(`no data, B10 нет of the judge: ${JSON.stringify(t1)}`);
    const sumData = got.lns.find((r) => r.rubric_repeats && r.id === S_DATA.id);
    if (!sumData || sumData.rubric_repeats.verdict !== 'PASS' || sumData.rubric_repeats.passes !== 3) problems.push(`rubric_repeats gate K6: ${JSON.stringify(sumData)}`);
    // The returned records carry the gate line of the registry (#115).
    const line = expectedGateLine(GATE_K6, CONTRACT.api.rubricB.items, setScenarios(got.s));
    if (!got.recs || got.recs.gate !== line) problems.push(`records.gate ${JSON.stringify(got.recs && got.recs.gate)}, expected ${JSON.stringify(line)}`);
    // Review 1, minor 2: the registry K2, K6, K10 — rubric.pieces and the gate
    // line keep the order by the number of the piece (a sort as strings gives K10, K2, K6).
    const odd = run(['K2', 'K6', 'K10']);
    for (const r of odd.lns.filter((x) => x.rubric)) if (!eq(r.rubric.pieces, ['K2', 'K6', 'K10'])) { problems.push(`registry K2, K6, K10: rubric.pieces ${JSON.stringify(r.rubric.pieces)}`); break; }
    if (!eq(strip(odd.lns), strip(got.lns))) problems.push('the registry K2, K6, K10 (the gate K6 and pieces owning nothing) changes the verdicts');
    const oddLine = expectedGateLine(['K2', 'K6', 'K10'], CONTRACT.api.rubricB.items, setScenarios(odd.s));
    if (!odd.recs || odd.recs.gate !== oddLine) problems.push(`registry K2, K6, K10: records.gate ${JSON.stringify(odd.recs && odd.recs.gate)}, expected ${JSON.stringify(oddLine)}`);
    // The values outside the gate do not count: «да» instead of «нет» gives the same verdicts.
    const yes = run(GATE_K6, YES, YES);
    const verdicts = (lns) => lns.map((r) => (r.rubric ? { id: r.id, rep: r.rep, verdict: r.rubric.verdict, failed: r.rubric.failed } : r));
    if (!eq(verdicts(yes.lns), verdicts(got.lns))) problems.push(`values outside the gate change the verdict: ${JSON.stringify(verdicts(yes.lns))} vs ${JSON.stringify(verdicts(got.lns))}`);
    if (yes.lns.some((r) => r.rubric && !eq(r.rubric.observations, []))) problems.push('observations without any нет outside the gate');
    // A registry of every piece: the pass rule of 0002 as before #107.
    const full = run(ALL);
    const f2 = per(full.lns, S_DATA.id, 2);
    if (f2.verdict !== 'FAIL' || !(f2.failed || []).includes('B10') || !eq(f2.observations, [])) problems.push(`registry of every piece, ${S_DATA.id} r2: ${JSON.stringify(f2)}, expected FAIL with B10, no observation`);
    if (full.lns.some((r) => r.rubric && !Array.isArray(r.rubric.observations))) problems.push('a perAnswer line without observations');
    if (!full.recs || full.recs.gate !== `гейт: ${ALL.join(', ')}; вне гейта: —`) problems.push(`registry of every piece: records.gate ${JSON.stringify(full.recs && full.recs.gate)}`);
    assert(!problems.length, problems.slice(0, 8).join('; '));
  },
  'RJ-83'() {
    // #115, D18: the CLI takes the gate set from the registry of the tree only;
    // its first line is the gate line; the observation lines under their answer.
    const problems = [];
    const label = (args) => JSON.stringify(args.map((a) => (a.startsWith(os.tmpdir()) ? 'TMP' : a)));
    const s = std();
    writeVerdicts(s, (t) => (t.id === S_DATA.id && t.rep === 2 ? { B10: { value: NO, quote: QUOTE }, B9: { value: NO, quote: QUOTE } } : t.id === S_TWO.id && t.rep === 3 ? { B4: { value: NO, quote: QUOTE } } : {}));
    const before = snap(results(s.set));
    const fresh = makeSet({ form: false });
    const j = freshJdir();
    // --pieces is no flag: any form of it is an unknown argument (the closed list of api.cliFlags).
    const bad = [
      ['--verdict', '--set', s.set, '--pieces', 'K9'],
      ['--verdict', '--set', s.set, '--pieces', ALL.join(',')],
      ['--verdict', '--pieces', CONTRACT.api.gatePieces.initial.join(','), '--set', s.set],
      ['--verdict', '--set', s.set, '--pieces', ''],
      ['--verdict', '--set', s.set, '--pieces'],
      ['--verdict', '--set', s.set, '--pieces=K9'],
      ['--prepare', '--set', fresh.set, '--judge', j, '--pieces', 'K6'],
    ];
    for (const args of bad) {
      const r = runCli(args, { NO_LIVE_MODEL_CALLS: '1' });
      if (r.claudeAttempts) problems.push(`${label(args)}: tried to start claude`);
      if (r.status !== 1 || !/^JUDGE_BAD_ARGS:/m.test(r.err)) problems.push(`${label(args)}: exit ${r.status}, ${r.err.trim().slice(0, 100)}`);
      if (/^\s*гейт:/m.test(r.stdout)) problems.push(`${label(args)}: a refused run printed the gate line`);
    }
    if (!same(results(s.set), before)) problems.push('a refused --verdict changed results.jsonl');
    if (fs.existsSync(j) || fs.existsSync(path.join(fresh.set, 'judge-meta.json'))) problems.push('--prepare with --pieces wrote the packet');
    // No environment variable is a source of the set (0003, п. 13): the code does not read process.env.
    for (const f of judgeSources()) if (/process\s*\.\s*env|process\s*\[\s*['"]env/.test(f.code)) problems.push(`${f.name} reads process.env (the gate set comes from ${REGISTRY_REL} only)`);
    // #117: the positive run is on a copy of the tree whose registry is the initial one (K1–K5):
    // items of K6, K8, K9 stay outside the gate whatever the registry of this tree has grown to,
    // so the observation lines and the gate line are never degenerate here.
    const t = treeCopy(CONTRACT.api.gatePieces.initial);
    const r = runCli(['--verdict', '--set', s.set], { NO_LIVE_MODEL_CALLS: '1' }, t.cli);
    if (r.status !== 0 || r.claudeAttempts) problems.push(`--verdict: exit ${r.status}, claude ${r.claudeAttempts}: ${r.err.trim().slice(0, 120)}`);
    else {
      const out = r.stdout.split(/\r?\n/);
      const reg = readJson(path.join(t.root, REGISTRY_REL)).pieces;
      const want = expectedGateLine(reg, CONTRACT.api.rubricB.items, setScenarios(s));
      // #116: a SET prepared without --gate is a reconnaissance, never a gate.
      const rp = reconProblem(out[0], want, 'first line of --verdict');
      if (rp) problems.push(rp);
      const gl = out.filter((l) => /^\s*гейт:/.test(l)).length;
      if (gl !== 0) problems.push(`${gl} gate lines in the output of a reconnaissance, expected 0`);
      const recs = rubricLines(s.set).filter((x) => x.rubric);
      let total = 0;
      for (const rec of recs) {
        if (!eq(rec.rubric.pieces, reg)) problems.push(`${rec.id} r${rec.rep}: rubric.pieces ${JSON.stringify(rec.rubric.pieces)}, the registry ${JSON.stringify(reg)}`);
        const esc = rec.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const at = out.findIndex((l) => new RegExp(`^(PASS|FAIL)\\s+${esc} r${rec.rep}(\\s|$)`).test(l));
        const wantObs = rec.rubric.observations.map((o) => `наблюдение: ${o.id}, ${o.owner}`);
        total += wantObs.length;
        if (at < 0) { problems.push(`no line «<PASS|FAIL> ${rec.id} r${rec.rep}» in the output`); continue; }
        const next = [];
        for (let k = at + 1; k < out.length && /^\s+наблюдение:/.test(out[k]); k++) next.push(out[k].trim());
        if (!eq(next, wantObs)) problems.push(`${rec.id} r${rec.rep}: observation lines ${JSON.stringify(next)}, expected ${JSON.stringify(wantObs)}`);
      }
      const all = out.filter((l) => /наблюдение:/.test(l)).length;
      if (all !== total || total < 1) problems.push(`${all} observation lines in the output, ${total} in results.jsonl (expected the same, at least 1)`);
      // The same run with environment variables that could name a set: the same output.
      const after = snap(results(s.set));
      write(results(s.set), before);
      const e = runCli(['--verdict', '--set', s.set], { NO_LIVE_MODEL_CALLS: '1', GATE_PIECES: ALL.join(','), JUDGE_PIECES: ALL.join(','), PIECES: ALL.join(','), PM_GATE_PIECES: ALL.join(',') }, t.cli);
      if (e.status !== 0 || e.stdout !== r.stdout || snap(results(s.set)) !== after) problems.push(`environment variables naming a set change --verdict: exit ${e.status}, ${JSON.stringify(e.stdout.split('\n')[0])}`);
    }
    assert(!problems.length, problems.slice(0, 8).join('; '));
  },
  'RJ-84'() {
    // #115, the reproduction and the control case on the CLI: a copy of the
    // tree whose registry is K1–K6 (the gate of K6); the judge said «нет» at the
    // critical B1, B5 (K6) and S1 (K6, data) in all three answers.
    const problems = [];
    const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const t = treeCopy(['K1', 'K2', 'K3', 'K4', 'K5', 'K6']);
    const s = std();
    const no = { B1: { value: NO, quote: QUOTE }, B5: { value: NO, quote: QUOTE }, S1: { value: NO, quote: QUOTE } };
    writeVerdicts(s, (x) => (x.id === S_DATA.id ? no : {}));
    const before = snap(results(s.set));
    // Without an edit of the registry no way of calling the CLI gives PASS:
    // a set named on the command line is refused (#115: --pieces K9, K8,K9 gave PASS 3/3).
    for (const args of [['--verdict', '--set', s.set, '--pieces', 'K9'], ['--verdict', '--set', s.set, '--pieces', 'K8,K9'], ['--verdict', '--pieces', 'K9', '--set', s.set]]) {
      const r = runCli(args, { NO_LIVE_MODEL_CALLS: '1' }, t.cli);
      if (r.status !== 1 || !/^JUDGE_BAD_ARGS:/m.test(r.err) || r.claudeAttempts) problems.push(`${JSON.stringify(args.slice(3))}: exit ${r.status}, ${r.err.trim().slice(0, 100)}`);
      if (!same(results(s.set), before)) { problems.push(`${JSON.stringify(args.slice(3))}: results.jsonl changed`); write(results(s.set), before); }
    }
    const r = runCli(['--verdict', '--set', s.set], { NO_LIVE_MODEL_CALLS: '1', GATE_PIECES: 'K9', JUDGE_PIECES: 'K9', PIECES: 'K9' }, t.cli);
    if (r.status !== 0 || r.claudeAttempts) problems.push(`--verdict, registry K1–K6: exit ${r.status}: ${r.err.trim().slice(0, 120)}`);
    else {
      const out = r.stdout.split(/\r?\n/);
      const LINE = 'гейт: K1, K2, K3, K4, K5, K6; вне гейта: K8 (B3, B4, B6, B9), K9 (B10)';
      const rp = reconProblem(out[0], LINE, 'registry K1–K6');
      if (rp) problems.push(rp);
      const lns = rubricLines(s.set);
      for (const x of lns.filter((y) => y.rubric && y.id === S_DATA.id)) {
        if (x.rubric.verdict !== 'FAIL' || !eq([...x.rubric.failed].sort(), ['B1', 'B5', 'NO_CRITICAL_YES', 'S1']) || !eq(x.rubric.observations, [])) problems.push(`${x.id} r${x.rep}: ${JSON.stringify({ verdict: x.rubric.verdict, failed: x.rubric.failed, observations: x.rubric.observations })}, expected FAIL B1, B5, S1, NO_CRITICAL_YES, no observation`);
        if (!out.some((l) => new RegExp(`^FAIL\\s+${esc(x.id)} r${x.rep}(\\s|$)`).test(l))) problems.push(`no line «FAIL ${x.id} r${x.rep}»`);
      }
      const sum = lns.find((y) => y.rubric_repeats && y.id === S_DATA.id);
      if (!sum || sum.rubric_repeats.verdict !== 'FAIL' || sum.rubric_repeats.passes !== 0) problems.push(`rubric_repeats ${JSON.stringify(sum)}, expected FAIL 0/3`);
      if (out.some((l) => /наблюдение: (B1|B5|S1),/.test(l))) problems.push('the items of K6 went to the observations');
    }
    // The gate K9 after K6 and K8: the registry K1–K9, «нет» at B10 -> FAIL with B10, no observation.
    const t9 = treeCopy(GATE_K9);
    const s9 = std();
    writeVerdicts(s9, (x) => (x.id === S_DATA.id && x.rep === 2 ? { B10: { value: NO, quote: QUOTE } } : {}));
    const r9 = runCli(['--verdict', '--set', s9.set], { NO_LIVE_MODEL_CALLS: '1' }, t9.cli);
    if (r9.status !== 0) problems.push(`--verdict, registry K1–K9: exit ${r9.status}: ${r9.err.trim().slice(0, 120)}`);
    else {
      const out = r9.stdout.split(/\r?\n/);
      const LINE9 = `гейт: ${GATE_K9.join(', ')}; вне гейта: —`;
      const rp = reconProblem(out[0], LINE9, 'registry K1–K9');
      if (rp) problems.push(rp);
      const x = rubricLines(s9.set).find((y) => y.rubric && y.id === S_DATA.id && y.rep === 2);
      if (!x || x.rubric.verdict !== 'FAIL' || !eq(x.rubric.failed, ['B10']) || !eq(x.rubric.observations, [])) problems.push(`registry K1–K9, ${S_DATA.id} r2: ${JSON.stringify(x && x.rubric)}, expected FAIL [B10], no observation`);
      if (out.some((l) => /наблюдение:/.test(l))) problems.push('registry K1–K9: an observation line');
    }
    assert(!problems.length, problems.slice(0, 8).join('; '));
  },
  'RJ-85'() {
    // #116: the gate line only for a SET of the gate mode that matches the
    // repository; any other SET is a reconnaissance, and its line says so.
    const problems = [];
    const SCEN = path.join(ROOT, 'tests/golden/scenarios.json');
    const real = readJson(SCEN).scenarios;
    const reg = readJson(REGISTRY).pieces;
    const ids = real.filter((x) => Array.isArray(x.rubric) && x.rubric.some((i) => reg.includes(i.owner))).map((x) => x.id);
    const norm = readJson(ROUTES_FILE).gate;
    // A judged SET of the real tree: answers, form lines, the packet, a verdict «да» on every pair.
    const judged = (prep) => {
      const set = path.join(tmpDir('set'), 'set');
      const meta = lib().prepareSet({ repo: ROOT, set, ...prep });
      // A developer's working copy may be dirty; the dirty reason is tested in LH-100.
      if (meta.dirty) { meta.dirty = false; write(path.join(set, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`); }
      for (const t of meta.tasks) {
        for (let r = 1; r <= meta.repeats; r++) {
          write(path.join(set, `${t.id}.r${r}.txt`), ANSWER(r));
          if (t.turns === 2) write(path.join(set, `${t.id}.r${r}.turn1.txt`), FIRST);
        }
      }
      lib().verdictSet({ set });
      const judge = freshJdir();
      const jmeta = J().prepareJudge({ set, judge, root: ROOT });
      for (const t of jmeta.tasks) {
        const sc = real.find((x) => x.id === t.id);
        write(path.join(judge, t.key, 'verdict.json'), JSON.stringify(verdictFor(sc.rubric, {}, J().hasData(sc))));
      }
      return { set, meta, before: snap(results(set)) };
    };
    const g = judged({ gate: true });
    const recs = J().judgeVerdict({ set: g.set, root: ROOT });
    const line = expectedGateLine(reg, CONTRACT.api.rubricB.items, ids.map((id) => real.find((x) => x.id === id)));
    const head = `${line}; сценарии: ${ids.length}, повторы: ${norm.repeats}, модель: ${norm.model}, effort: ${norm.effort}`;
    if (!recs.scope || recs.scope.gate !== true || !eq(recs.scope.reasons, [])) problems.push(`gate SET: scope ${JSON.stringify(recs.scope)}, expected gate true, no reason`);
    if (recs.gate !== line) problems.push(`gate SET: records.gate ${JSON.stringify(recs.gate)}, expected ${JSON.stringify(line)}`);
    if (J().headLine(recs) !== head) problems.push(`gate SET: headLine ${JSON.stringify(J().headLine(recs))}, expected ${JSON.stringify(head)}`);
    write(results(g.set), g.before);
    const c = runCli(['--verdict', '--set', g.set], { NO_LIVE_MODEL_CALLS: '1' });
    const out = c.stdout.split(/\r?\n/);
    if (c.status !== 0 || out[0] !== head) problems.push(`CLI, gate SET: exit ${c.status}, first line ${JSON.stringify(out[0])}, expected ${JSON.stringify(head)}; ${c.err.slice(0, 160)}`);
    if (out.filter((l) => /^гейт:/.test(l)).length !== 1) problems.push('CLI, gate SET: not exactly one gate line');
    // The same SET, meta.json edited after the packet: a reconnaissance with its reason.
    const metaFile = path.join(g.set, 'meta.json');
    const meta0 = fs.readFileSync(metaFile, 'utf8');
    for (const [label, edit, reason] of [
      ['another model', (m) => { m.model = 'other-model'; }, `модель other-model, норма ${norm.model}`],
      ['another effort', (m) => { m.effort = 'max'; }, `effort max, норма ${norm.effort}`],
      ['meta.gate false', (m) => { m.gate = false; }, 'без --gate'],
    ]) {
      const m = JSON.parse(meta0);
      edit(m);
      write(metaFile, JSON.stringify(m));
      write(results(g.set), g.before);
      const r = J().judgeVerdict({ set: g.set, root: ROOT });
      const want = `${RECON}${reason}; куски: ${line.replace(/^гейт: /, '')}`;
      if (J().headLine(r) !== want) problems.push(`${label}: headLine ${JSON.stringify(J().headLine(r))}, expected ${JSON.stringify(want)}`);
    }
    write(metaFile, meta0);
    // A reconnaissance: one gate scenario, one repeat, the model of the norm.
    const rc = judged({ scenariosFile: SCEN, routesFile: ROUTES_FILE, model: norm.model, repeats: 1, only: [ids[0]] });
    const rr = J().judgeVerdict({ set: rc.set, root: ROOT });
    const rh = J().headLine(rr);
    const need = ['без --gate', `повторы 1, норма ${norm.repeats}`, `нет ${ids.slice(1).join(', ')}`];
    if (!rr.scope || rr.scope.gate !== false || !rh.startsWith(RECON) || need.some((x) => !rh.includes(x))) problems.push(`reconnaissance: ${JSON.stringify(rh)}, expected «${RECON}…» with ${JSON.stringify(need)}`);
    write(results(rc.set), rc.before);
    const rcli = runCli(['--verdict', '--set', rc.set], { NO_LIVE_MODEL_CALLS: '1' });
    if (rcli.status !== 0 || rcli.stdout.split(/\r?\n/)[0] !== rh || /^гейт:/m.test(rcli.stdout)) problems.push(`CLI, reconnaissance: exit ${rcli.status}, ${JSON.stringify(rcli.stdout.split(/\r?\n/)[0])}`);
    // headLine refuses records it cannot read; reasons make a reconnaissance whatever scope.gate says.
    for (const [label, arg] of [['{}', {}], ['no scope', { gate: line }], ['no gate', { scope: { gate: true, reasons: [] } }], ['scope without reasons', { gate: line, scope: { gate: true } }]]) {
      const e = thrown(() => J().headLine(arg));
      if (!e || e.code !== 'JUDGE_BAD_ARGS') problems.push(`headLine ${label}: ${e ? e.code || e.message : 'accepted'}`);
    }
    const odd = J().headLine({ gate: line, scope: { gate: true, reasons: ['x'], scenarios: 1, repeats: 3, model: 'm' } });
    if (!odd.startsWith(`${RECON}x;`)) problems.push(`scope.gate true with a reason: ${JSON.stringify(odd)}`);
    assert(!problems.length, problems.slice(0, 8).join('; '));
  },
};

// ------------------------------------------------------------------- runner
const onlyArg = process.argv.indexOf('--only');
const only = onlyArg > 0 ? process.argv[onlyArg + 1].split(',') : null;
if (only) for (const id of only) if (!CASES[id]) { console.error(`unknown case ${id}`); process.exit(2); }
let failed = 0; let run = 0;
for (const [id, fn] of Object.entries(CASES)) {
  if (only && !only.includes(id)) continue;
  run++;
  try { fn(); console.log(`ok   ${id}`); }
  catch (e) { failed++; console.log(`FAIL ${id}: ${String(e && e.message).split('\n')[0]}`); }
}
for (const d of TMP) fs.rmSync(d, { recursive: true, force: true });
if (failed) { console.error(`\n${failed}/${run} rubric-judge cases failed`); process.exit(1); }
console.log(`OK: ${run}/${run} rubric-judge cases passed`);
