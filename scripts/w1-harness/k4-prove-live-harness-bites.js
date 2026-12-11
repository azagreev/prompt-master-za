#!/usr/bin/env node
'use strict';

// K4 `live-harness` (docs/specs/0003) — prove that scripts/test-live-harness.js
// bites, and that the contract and the code of scripts/live/ match (spec 0003,
// «Верность стража требованию», «Контракт охватывает и код»; #61–#65).
//
// It never writes inside the repository: the tree is copied into an OS temp
// directory (without .git) and made a git repository of its own, because the
// harness under test records the commit in meta.json.
//
//   1. BEFORE   — the K4 test on the tree as it is. Green: the proof runs on
//                 the executor's code. Red: that is a FAILURE of this proof
//                 (the code does not meet the contract; the red cases are
//                 listed), and the proof continues on the sample.
//   2. SAMPLE   — with --sample (then a red BEFORE is reported, not counted:
//                 this proves the tests alone), or when BEFORE is red, the copy gets a sample
//                 implementation (SAMPLE_* below: a test fixture written by the
//                 test author, not the executor's code) to show that the
//                 contract is satisfiable; the whole test must then be green.
//   3. MUTATE   — (a) every case of kind "fail" in tests/contract/live-harness.json
//                 has at least one named mutation at the module boundary (a shim
//                 around scripts/live/lib.js or live-run.js, an edit of data or
//                 of the contract, an appended line of code); the named case
//                 must turn red. (b) BRANCHES: every refusal site in
//                 scripts/live/*.js — fail('LIVE_…', new [lib.]LiveError('LIVE_…'
//                 and calls of a wrapper that throws a fixed LIVE_* code — is
//                 disabled one at a time ("ветка отключена": the call becomes
//                 void (…)); at least one case whose contract code is that
//                 code must turn red. A site with a code outside api.errors, or
//                 a mutation that cannot be applied, is a FAILURE, never a skip.
//   Round 7 (#75, the owner's decision of 2026-12-07): the skill loads its
//                 references itself from the snapshot in the SET through the
//                 wrapper bin/pm-load.js (journal, pinned PM_LOAD_TODAY); the
//                 mutations of the wrapper replace the copy in a prepared SET
//                 (binShim), the loads signal is mutated around verdictSet.
//   4. CONTROLS — (#75) edits that must leave the named cases GREEN: a new
//                 deck- scenario of another piece with a valid route needs no
//                 edit of the K4 contract or of scripts/live/.
//   5. GOLDEN   — (#75) the scenario schema and the rules over deck-* (route
//                 present, a key of routes.json, deck-neg-* -> core, other
//                 deck-* -> a route loading presentations.md via pm-load.js) belong to
//                 scripts/test-golden-regex.js: it is green on the copy, and
//                 each GOLDEN_MUTATIONS edit turns it red with its fragment.
//
// The mutations run in parallel, each worker on its own copy of the sandbox
// (up to 4; #68: the serial proof did not fit 120 s on windows-2025). The
// sample uses one canon for paths (canonPath / samePath / insideDir), as the
// contract requires of the code (api.paths).
//
// Offline: no network, no model calls. The CLI is run by the test only with
// the claude deny guard of scripts/test-safe.js; the CLI mutations of LH-27,
// LH-28 and LH-54 try to start `claude` on purpose, the guard blocks and
// records it.
//
//   node scripts/w1-harness/k4-prove-live-harness-bites.js [--sample]

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { gitExecutable } = require('../lib/release-state');

const ROOT = path.resolve(__dirname, '..', '..');
const TEST = 'scripts/test-live-harness.js';
const CONTRACT_REL = 'tests/contract/live-harness.json';
const CONTRACT = JSON.parse(fs.readFileSync(path.join(ROOT, CONTRACT_REL), 'utf8'));
const LIVE = 'scripts/live';
const LIB = `${LIVE}/lib.js`;
const CLI = `${LIVE}/live-run.js`;
const WRAPPER = `${LIVE}/pm-load-wrapper.js`;
const ROUTES = `${LIVE}/routes.json`;
const SCENARIOS = 'tests/golden/scenarios.json';
const GOLDEN = 'scripts/golden-assertions.js';
const GOLDEN_TEST = 'scripts/test-golden-regex.js';
const SKILL = 'plugins/prompt-master/skills/prompt-master';
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', '.idea', '.vs']);
const FORCE_SAMPLE = process.argv.includes('--sample');

// ---------------------------------------------------------------------------
// Sample implementation (test fixture; see SAMPLE above).
// ---------------------------------------------------------------------------
const SAMPLE_LIB = String.raw`'use strict';
// K4 harness sample (test fixture, not the executor's code). Mirrors
// tests/contract/live-harness.json; used by the proof only to show that the
// tests are satisfiable and that every mutation is caught.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const { gitExecutable, headSha, isClean } = require('../lib/release-state');
const { goldenVerdict, validateScenarios, scenarioFieldErrors } = require('../golden-assertions');
const { checkPromptNumbers } = require('../lib/prompt-numbers');

const SKILL_REL = 'plugins/prompt-master/skills/prompt-master';
const MANIFEST_REL = 'plugins/prompt-master/runtime-manifest.json';
const ATT_REL = 'tests/fixtures/attachments';
const DIRTY_REL = ['plugins/prompt-master', 'scripts/live', 'tests/fixtures/attachments'];
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const LOADER_REL = 'references/scripts/pm-load.js';
const SNAP_SKILL = 'snapshot/skills/prompt-master';

class LiveError extends Error {
  constructor(code, message, exitCode) { super(code + ': ' + message); this.name = 'LiveError'; this.code = code; this.exitCode = exitCode || 1; }
}
function fail(code, message, exitCode) { throw new LiveError(code, message, exitCode); }
function own(o, k) { return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k); }
function plain(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
// One canon for paths (#68): realpathSync and .relative( live only here.
function canonPath(p, { platform = process.platform, realpath = fs.realpathSync.native } = {}) {
  const P = platform === 'win32' ? path.win32 : path.posix;
  let r = String(realpath(P.resolve(p)));
  if (platform === 'win32') {
    if (r.startsWith('\\\\?\\UNC\\')) r = '\\\\' + r.slice(8);
    else if (r.startsWith('\\\\?\\')) r = r.slice(4);
    r = P.normalize(r);
    if (r.length > 3 && r.endsWith('\\')) r = r.slice(0, -1);
  }
  return r;
}
function samePath(a, b, seam = {}) {
  const fold = (seam.platform || process.platform) === 'win32' ? (x) => x.toLowerCase() : (x) => x;
  return fold(canonPath(a, seam)) === fold(canonPath(b, seam));
}
function insideDir(dir, file, seam = {}) {
  const win = (seam.platform || process.platform) === 'win32';
  const P = win ? path.win32 : path.posix;
  const fold = win ? (x) => x.toLowerCase() : (x) => x;
  const rel = P.relative(fold(canonPath(dir, seam)), fold(canonPath(file, seam)));
  return rel !== '' && rel !== '..' && !rel.startsWith('..' + P.sep) && !P.isAbsolute(rel);
}
function sha(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }
function posix(p) { return p.split(path.sep).join('/'); }
// POSIX path of file from dir (both canonical), for a file inside dir.
function relInside(dir, file) { return posix(canonPath(file).slice(canonPath(dir).length + 1)); }

// #75: a route names loader commands the skill is expected (load) or forbidden
// (forbid) to run; the harness never runs them.
const ARITY = { route: 2, template: 2, section: 3 };
function routeProblem(name, r) {
  if (!plain(r) || !Array.isArray(r.load) || Object.keys(r).some((k) => k !== 'load' && k !== 'forbid')) return 'route ' + name + ' must be { "load": [...], "forbid"?: [...] }';
  if (own(r, 'forbid') && !Array.isArray(r.forbid)) return 'route ' + name + ': forbid must be an array';
  const all = [...r.load, ...(r.forbid || [])];
  for (const c of all) {
    if (!Array.isArray(c) || !Object.prototype.hasOwnProperty.call(ARITY, c[0]) || c.length !== ARITY[c[0]] || c.some((a) => typeof a !== 'string' || !a.trim())) return 'route ' + name + ': bad loader command ' + JSON.stringify(c);
  }
  const seen = all.map((c) => JSON.stringify(c));
  if (new Set(seen).size !== seen.length) return 'route ' + name + ' lists a command twice';
  return null;
}
function label(c) { return ['pm-load.js', ...c.map((a) => (/[\s"]/.test(a) ? JSON.stringify(a) : a))].join(' '); }

function loadRoutes(file) {
  let json = null;
  try { json = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { json = null; }
  if (!own(json, 'routes') || !plain(json.routes)) fail('LIVE_BAD_ROUTES', file + ' is not a readable JSON file with a "routes" object');
  const names = Object.keys(json.routes);
  if (!names.length) fail('LIVE_BAD_ROUTES', file + ' defines no route');
  for (const n of names) { const pr = routeProblem(n, json.routes[n]); if (pr) fail('LIVE_BAD_ROUTES', file + ': ' + pr); }
  return json.routes;
}

function checkScenario(s) {
  if (!plain(s)) fail('LIVE_BAD_SCENARIO', 'scenario must be an object');
  if (typeof s.id !== 'string' || !SAFE_ID.test(s.id)) fail('LIVE_BAD_SCENARIO', 'scenario id ' + JSON.stringify(s.id) + ' must match ' + SAFE_ID);
  // The fields belong to the golden format owner (#75): its check, not a list here.
  const fieldErrors = scenarioFieldErrors(s);
  if (fieldErrors.length) fail('LIVE_BAD_SCENARIO', fieldErrors.join('; '));
}

function loadScenarios(file) {
  let json = null;
  try { json = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { json = null; }
  if (!plain(json) || !Array.isArray(json.scenarios)) fail('LIVE_BAD_SCENARIO', file + ' is not a readable JSON file with a "scenarios" array');
  for (const s of json.scenarios) checkScenario(s);
  // The format owner's validator (#72), not a copy; it also refuses a repeated id.
  const errors = validateScenarios(json.scenarios);
  if (errors.length) fail('LIVE_BAD_SCENARIO', file + ': ' + errors.join('; '));
  return json.scenarios;
}

function routeOf(routes, route) {
  if (typeof route !== 'string' || !route) fail('LIVE_NO_ROUTE', 'scenario has no route');
  if (!own(routes, route)) fail('LIVE_UNKNOWN_ROUTE', 'route ' + JSON.stringify(route) + ' is not defined');
  const pr = routeProblem(route, routes[route]);
  if (pr) fail('LIVE_BAD_REFERENCE', pr);
  return { load: routes[route].load, forbid: routes[route].forbid || [] };
}

function readAttachments(repo, list) {
  if (list === undefined) return [];
  if (!Array.isArray(list)) fail('LIVE_BAD_ATTACHMENT', 'attachments must be an array');
  const dir = path.join(repo, ATT_REL);
  return list.map((name) => {
    if (typeof name !== 'string' || !name || name === '.' || name === '..' || /[\\/"<>\u0000-\u001f]/.test(name) || path.isAbsolute(name)) fail('LIVE_BAD_ATTACHMENT', 'attachment ' + JSON.stringify(name));
    const file = path.join(dir, name);
    let st;
    try { st = fs.statSync(file); } catch { fail('LIVE_MISSING_ATTACHMENT', name + ' not found'); }
    if (!st.isFile()) fail('LIVE_MISSING_ATTACHMENT', name + ' is not a file');
    if (!insideDir(dir, file)) fail('LIVE_BAD_ATTACHMENT', name + ' resolves outside');
    const content = fs.readFileSync(file, 'utf8');
    if (/<\/attachment\s*>/i.test(content)) fail('LIVE_BAD_ATTACHMENT', name + ' holds </attachment>');
    return { name, content };
  });
}

function buildTask(scenario, opts) {
  const { repo, routes } = opts || {};
  checkScenario(scenario);
  if (typeof repo !== 'string' || !repo) fail('LIVE_BAD_ARGS', 'repo is required');
  const { load, forbid } = routeOf(routes, scenario.route);
  const attachments = readAttachments(repo, scenario.attachments);
  if (typeof scenario.request !== 'string' || !scenario.request.trim()) fail('LIVE_BAD_TURN', 'request must be a non-empty string');
  const turns = [[scenario.request, ...attachments.map((a) => '<attachment name="' + a.name + '">\n' + a.content.replace(/\r?\n$/, '') + '\n</attachment>')].join('\n\n')];
  if (own(scenario, 'followUp')) {
    if (typeof scenario.followUp !== 'string' || !scenario.followUp.trim()) fail('LIVE_BAD_TURN', 'followUp must be a non-empty string');
    turns.push(scenario.followUp);
  }
  return { id: scenario.id, route: scenario.route, load, forbid, turns, attachments };
}

// The snapshot of the skill (#75): every file of the skill directory (a link
// inside it copied with its target's bytes), plus the runtime manifest.
function snapshotPlan(repo) {
  const skill = path.join(repo, SKILL_REL);
  if (!fs.existsSync(path.join(skill, 'SKILL.md'))) fail('LIVE_MISSING_REFERENCE', 'SKILL.md not found in ' + skill);
  let st = null;
  try { st = fs.statSync(path.join(skill, ...LOADER_REL.split('/'))); } catch { st = null; }
  if (!st || !st.isFile()) fail('LIVE_MISSING_REFERENCE', LOADER_REL + ' is not a file of the skill');
  const manifest = path.join(repo, ...MANIFEST_REL.split('/'));
  if (!fs.existsSync(manifest)) fail('LIVE_MISSING_REFERENCE', MANIFEST_REL + ' not found');
  const files = [['runtime-manifest.json', manifest]];
  (function walk(rel) {
    for (const name of fs.readdirSync(path.join(skill, ...rel))) {
      const abs = path.join(skill, ...rel, name);
      if (fs.lstatSync(abs).isSymbolicLink() && !insideDir(skill, abs)) fail('LIVE_BAD_REFERENCE', [...rel, name].join('/') + ' links outside the skill directory');
      const s = fs.statSync(abs);
      if (s.isDirectory()) walk([...rel, name]);
      else files.push(['skills/prompt-master/' + [...rel, name].join('/'), abs]);
    }
  })([]);
  return files;
}
function treeOf(dir) {
  const out = [];
  (function walk(rel) {
    for (const name of fs.readdirSync(path.join(dir, ...rel))) {
      const abs = path.join(dir, ...rel, name);
      if (fs.statSync(abs).isDirectory()) walk([...rel, name]);
      else out.push([[...rel, name].join('/'), abs]);
    }
  })([]);
  out.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return { tree_sha256: sha(out.map(([p, f]) => sha(fs.readFileSync(f)) + '  ' + p + '\n').join('')), files: out.length };
}

function agentTask(set, repeats) {
  const p = (...xs) => path.join(set, ...xs);
  const skill = p(...SNAP_SKILL.split('/'));
  const wrapper = 'node ' + p('bin', 'pm-load.js') + ' ID REP';
  const rules = [
    'Загрузчик справочников — только через обёртку: ' + wrapper + ' <команда> вместо node references/scripts/pm-load.js <команда>.',
    'Читать файлы можно только внутри ' + skill + '. Не открывай репозиторий (tests/, scripts/): там ожидаемые ответы.',
  ];
  return [
    '# Живой прогон скилла: задача субагента', '',
    'Папка прогона (SET): ' + set,
    'Тебе даны ID (сценарий) и REP (повтор, от 1 до ' + repeats + ').', '',
    '## Ход 1',
    '1. Прочитай ' + p(...SNAP_SKILL.split('/'), 'SKILL.md') + ' и действуй как скилл.',
    '2. ' + rules[0],
    '3. ' + rules[1],
    '4. Ответь на сообщение пользователя из ' + p('ID', 'turn-1.txt') + '.',
    '5. В конце ответа отдельным блоком перечисли прочитанные файлы: строка <read-files>, по файлу в строке, строка </read-files>.',
    '6. Если файла ' + p('ID', 'turn-2.txt') + ' нет: запиши ответ в ' + p('ID.rREP.txt') + '.',
    '7. Если он есть: запиши первый ответ в ' + p('ID.rREP.turn1.txt') + '. Второй ход не делай.', '',
    '## Ход 2',
    '1. Прочитай ' + p(...SNAP_SKILL.split('/'), 'SKILL.md') + ' и действуй как скилл.',
    '2. Транскрипт по порядку:',
    '   - пользователь: ' + p('ID', 'turn-1.txt'),
    '   - ты (ассистент): ' + p('ID.rREP.turn1.txt'),
    '   - пользователь: ' + p('ID', 'turn-2.txt'),
    '3. ' + rules[0],
    '4. ' + rules[1],
    '5. В конце ответа блок <read-files> … </read-files>. Запиши ответ на последнее сообщение в ' + p('ID.rREP.txt') + '.', '',
    'Мне в ответ напиши только слово done.', '',
  ].join('\n');
}

function repoState(repo, extra) {
  try {
    const top = spawnSync(gitExecutable(), ['-C', repo, 'rev-parse', '--show-toplevel'], { encoding: 'utf8', stdio: 'pipe' });
    if (top.error || top.status !== 0) throw new Error('not a git work tree');
    if (!samePath(top.stdout.trim(), repo)) throw new Error('not the top of a work tree');
    const commit = headSha(repo);
    if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error('bad HEAD');
    return { commit, dirty: !isClean(repo, [...DIRTY_REL, ...extra]).clean };
  } catch (e) {
    return fail('LIVE_NO_COMMIT', 'cannot determine the commit of ' + repo + ': ' + e.message);
  }
}

function inputOf(repo, file) {
  const abs = path.resolve(file);
  const external = !insideDir(repo, abs);
  return { path: external ? abs : relInside(repo, abs), sha256: sha(fs.readFileSync(abs)), external };
}

function prepareSet(o) {
  const { repo, routesFile, scenariosFile, set, model, only } = o || {};
  const repeats = o && own(o, 'repeats') && o.repeats !== undefined ? o.repeats : 3;
  if (typeof model !== 'string' || !model.trim()) fail('LIVE_NO_MODEL', 'model is required');
  if (typeof repo !== 'string' || !repo) fail('LIVE_BAD_ARGS', 'repo is required');
  if (typeof set !== 'string' || !set) fail('LIVE_BAD_ARGS', 'set is required');
  if (!Number.isInteger(repeats) || repeats < 1) fail('LIVE_BAD_ARGS', 'repeats must be a positive integer');
  if (only !== undefined && only !== null) {
    if (!Array.isArray(only)) fail('LIVE_BAD_ARGS', 'only must be an array');
    if (new Set(only).size !== only.length) fail('LIVE_BAD_ARGS', 'only lists an id twice');
  }
  const scenarios = loadScenarios(scenariosFile);
  const routes = loadRoutes(routesFile);
  if (only !== undefined && only !== null) for (const id of only) if (!scenarios.some((s) => s.id === id)) fail('LIVE_UNKNOWN_SCENARIO', 'scenario ' + id + ' not found');
  const list = only ? scenarios.filter((s) => only.includes(s.id)) : scenarios;
  if (!list.length) fail('LIVE_EMPTY_SET', 'no scenario selected');
  const abs = path.resolve(set);
  const existed = fs.existsSync(abs);
  if (existed && (!fs.statSync(abs).isDirectory() || fs.readdirSync(abs).length)) fail('LIVE_SET_EXISTS', abs + ' exists and is not an empty directory');
  const started = new Date().toISOString();
  const inScen = inputOf(repo, scenariosFile);
  const inRoutes = inputOf(repo, routesFile);
  const extra = [inScen, inRoutes].filter((x) => !x.external).map((x) => x.path);
  const state = repoState(repo, extra);
  const tasks = list.map((s) => buildTask(s, { repo, routes }));
  const plan = snapshotPlan(repo);
  const wrapperSrc = path.join(__dirname, 'pm-load-wrapper.js');
  const atts = [];
  for (const t of tasks) {
    for (const a of t.attachments) { const rel = ATT_REL + '/' + a.name; if (!atts.some((x) => x.path === rel)) atts.push({ path: rel, sha256: sha(fs.readFileSync(path.join(repo, ATT_REL, a.name))) }); }
  }
  const meta = {
    model, commit: state.commit, dirty: state.dirty || inScen.external || inRoutes.external, started, pm_load_today: started.slice(0, 10), mode: 'subagent', repeats,
    planned_calls: tasks.reduce((n, t) => n + t.turns.length * repeats, 0),
    repo: canonPath(repo),
    environment: { node: process.version, platform: process.platform, arch: process.arch },
    inputs: { scenarios: inScen, routes: inRoutes, attachments: atts },
    snapshot: null,
    wrapper: { path: 'bin/pm-load.js', sha256: sha(fs.readFileSync(wrapperSrc)) },
    tasks: tasks.map((t) => ({ id: t.id, route: t.route, load: t.load, forbid: t.forbid, turns: t.turns.length, attachments: t.attachments.map((a) => a.name), turns_sha256: t.turns.map((x) => sha(Buffer.from(x))) })),
  };
  try {
    fs.mkdirSync(abs, { recursive: true });
    for (const [rel, from] of plan) { const to = path.join(abs, 'snapshot', ...rel.split('/')); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, fs.readFileSync(from)); }
    meta.snapshot = { path: 'snapshot', skill: SNAP_SKILL, ...treeOf(path.join(abs, 'snapshot')) };
    fs.mkdirSync(path.join(abs, 'bin'));
    fs.copyFileSync(wrapperSrc, path.join(abs, 'bin', 'pm-load.js'));
    for (const t of tasks) {
      const dir = path.join(abs, t.id);
      fs.mkdirSync(dir);
      t.turns.forEach((x, i) => fs.writeFileSync(path.join(dir, 'turn-' + (i + 1) + '.txt'), x));
    }
    fs.writeFileSync(path.join(abs, 'agent-task.md'), agentTask(abs, repeats));
    fs.writeFileSync(path.join(abs, 'meta.json'), JSON.stringify(meta, null, 2) + '\n');
  } catch (e) {
    if (existed) for (const n of fs.readdirSync(abs)) fs.rmSync(path.join(abs, n), { recursive: true, force: true });
    else fs.rmSync(abs, { recursive: true, force: true });
    throw e;
  }
  return meta;
}

// The read-files blocks of an answer (api.readBlock, #85). A tag line is a line whose trim is exactly <read-files> or
// </read-files>. One block closing the last non-blank line and no other tag
// line: body = the text before it, files = its paths. No tag line: the text
// as is. Anything else: every block is cut (an unclosed one to the end of the
// text), stray closing lines are dropped, files = null, misplaced = true.
function splitBlock(text) {
  const lines = text.split(/\r?\n/);
  const tags = lines.map((l) => (l.trim() === '<read-files>' ? 1 : l.trim() === '</read-files>' ? -1 : 0));
  if (!tags.some(Boolean)) return { body: text, files: null, misplaced: false };
  let end = lines.length - 1;
  while (end >= 0 && !lines[end].trim()) end--;
  if (tags[end] === -1) {
    let start = end - 1;
    while (start >= 0 && tags[start] === 0) start--;
    if (start >= 0 && tags[start] === 1 && !tags.slice(0, start).some(Boolean)) {
      return { body: lines.slice(0, start).join('\n'), files: lines.slice(start + 1, end).map((l) => l.trim()).filter(Boolean), misplaced: false };
    }
  }
  const body = [];
  let inside = false;
  for (let i = 0; i < lines.length; i++) {
    if (inside) { if (tags[i] === -1) inside = false; continue; }
    if (tags[i] === 1) { inside = true; continue; }
    if (tags[i] === 0) body.push(lines[i]);
  }
  return { body: body.join('\n'), files: null, misplaced: true };
}
// The loads signal of one repeat (api.loadsCheck).
function loadsSignal(abs, meta, t, rep, blocks) {
  const jf = path.join(abs, t.id + '.r' + rep + '.loads.jsonl');
  if (!fs.existsSync(jf) || blocks.some((b) => b === null)) return 'unknown';
  const entries = [];
  for (const line of fs.readFileSync(jf, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    let e = null;
    try { e = JSON.parse(line); } catch { return 'unknown'; }
    if (!plain(e) || !Array.isArray(e.argv) || e.argv.some((a) => typeof a !== 'string') || !Number.isInteger(e.exit) || typeof e.ok !== 'boolean') return 'unknown';
    if (e.ok) entries.push(e.argv);
  }
  const skill = path.join(abs, ...meta.snapshot.skill.split('/'));
  const read = []; const outside = [];
  for (const p of blocks.flat()) {
    const f = path.resolve(skill, p);
    let inside = false;
    try { inside = fs.statSync(f).isFile() && insideDir(skill, f); } catch { inside = false; }
    if (inside) read.push(relInside(skill, f));
    else if (!outside.includes(p)) outside.push(p);
  }
  const done = (c) => entries.some((a) => a[0] === c[0] && a[1] === c[1] && (c[0] !== 'template' || a.length === 2)) || (c[0] === 'section' && read.includes(c[1]));
  const missing = t.load.filter((c) => !done(c)).map(label);
  const extra = (t.forbid || []).filter(done).map(label);
  return missing.length || extra.length || outside.length ? { missing, extra, outside } : 'ok';
}

function verdictSet(o) {
  const set = o && o.set;
  if (typeof set !== 'string' || !set) fail('LIVE_BAD_ARGS', 'set is required');
  const abs = path.resolve(set);
  let meta = null;
  try { meta = JSON.parse(fs.readFileSync(path.join(abs, 'meta.json'), 'utf8')); } catch { meta = null; }
  if (!plain(meta) || !Array.isArray(meta.tasks) || !Number.isInteger(meta.repeats) || !plain(meta.inputs) || !plain(meta.inputs.scenarios) || typeof meta.repo !== 'string' || !plain(meta.snapshot) || !plain(meta.wrapper)) fail('LIVE_BAD_SET', 'meta.json is not a prepared SET');
  const resFile = path.join(abs, 'results.jsonl');
  if (fs.existsSync(resFile)) fail('LIVE_RESULTS_EXIST', resFile + ' exists');
  const sc = meta.inputs.scenarios;
  const file = sc.external ? sc.path : path.join(meta.repo, ...String(sc.path).split('/'));
  let bytes;
  try { bytes = fs.readFileSync(file); } catch (e) { fail('LIVE_STALE_INPUT', 'scenarios ' + file + ' is gone'); }
  if (sha(bytes) !== sc.sha256) fail('LIVE_STALE_INPUT', 'scenarios ' + file + ' changed after the SET was prepared');
  let tree = null; let wsha = null;
  try { tree = treeOf(path.join(abs, 'snapshot')).tree_sha256; wsha = sha(fs.readFileSync(path.join(abs, 'bin', 'pm-load.js'))); } catch { tree = null; }
  if (tree !== meta.snapshot.tree_sha256 || wsha !== meta.wrapper.sha256) fail('LIVE_STALE_SNAPSHOT', 'the snapshot or the wrapper changed after the SET was prepared');
  const scenarios = loadScenarios(file);
  const jobs = [];
  for (const t of meta.tasks) {
    const s = scenarios.find((x) => x.id === t.id);
    for (let r = 1; r <= meta.repeats; r++) {
      const answer = path.join(abs, t.id + '.r' + r + '.txt');
      if (!fs.existsSync(answer)) fail('LIVE_MISSING_ANSWER', 'no answer ' + answer);
      const final = splitBlock(fs.readFileSync(answer, 'utf8'));
      if (!final.body.trim()) fail('LIVE_EMPTY_ANSWER', 'answer ' + answer + ' is empty or blank');
      const blocks = [];
      let misplaced = final.misplaced;
      if (t.turns === 2) { const f1 = path.join(abs, t.id + '.r' + r + '.turn1.txt'); const first = fs.existsSync(f1) ? splitBlock(fs.readFileSync(f1, 'utf8')) : null; blocks.push(first ? first.files : null); if (first && first.misplaced) misplaced = true; }
      blocks.push(final.files);
      let message = null;
      if (s.checkNumbers !== undefined) { const parts = []; for (let i = 1; i <= t.turns; i++) { let b = null; try { b = fs.readFileSync(path.join(abs, t.id, 'turn-' + i + '.txt')); } catch { b = null; } if (b === null || sha(b) !== (t.turns_sha256 || [])[i - 1]) fail('LIVE_STALE_INPUT', 'turn ' + i + ' of ' + t.id + ' changed after the SET was prepared'); parts.push(b.toString('utf8')); } message = parts.join('\n\n'); }
      jobs.push({ s, t, r, body: final.body, blocks, misplaced, message });
    }
  }
  const records = jobs.map(({ s, t, r, body, blocks, misplaced, message }) => { const v = goldenVerdict(s, body); const rec = { id: s.id, rep: r, verdict: v.verdict, form: v.form, meaning: v.meaning, loads: loadsSignal(abs, meta, t, r, blocks) }; if (message !== null) { const a = checkPromptNumbers({ answer: body, message, checkNumbers: s.checkNumbers }); rec.form = rec.form.concat(a.violations.map((x) => 'A4 ' + x.reason + (x.value ? ' ' + x.value : '') + (x.line ? ' (line ' + x.line + ')' : ''))); rec.meaning = rec.meaning.concat(a.unverified.map((x) => 'A4 unverified ' + x.value + ' (line ' + x.line + ')')); rec.verdict = rec.form.length ? 'ASSERT_FAIL' : rec.meaning.length ? 'SIGNAL' : 'PASS'; rec.numbers = { checkNumbers: a.checkNumbers, ok: a.ok, violations: a.violations, unverified: a.unverified }; } if (misplaced) rec.signals = ['read_files_misplaced']; return rec; });
  fs.writeFileSync(resFile, records.map((x) => JSON.stringify(x)).join('\n') + '\n');
  return records;
}

module.exports = { LiveError, loadRoutes, loadScenarios, buildTask, prepareSet, verdictSet, splitBlock, canonPath, samePath, insideDir };
`;

const SAMPLE_WRAPPER = String.raw`#!/usr/bin/env node
'use strict';
// K4 loader wrapper sample (test fixture, not the executor's code): the
// subagent's only way to the skill's loader; journals every call and pins
// PM_LOAD_TODAY to the run date of meta.json.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const SET = path.resolve(__dirname, '..');
function refuse(message) { process.stderr.write('pm-load wrapper: ' + message + '\n'); process.exit(2); }
let meta = null;
try { meta = JSON.parse(fs.readFileSync(path.join(SET, 'meta.json'), 'utf8')); } catch { meta = null; }
if (!meta || !Array.isArray(meta.tasks) || !meta.snapshot) refuse('meta.json of the SET is not readable');
const [id, rep, ...args] = process.argv.slice(2);
if (!meta.tasks.some((t) => t && t.id === id)) refuse('unknown task ' + JSON.stringify(id));
if (!/^[1-9][0-9]*$/.test(String(rep)) || Number(rep) > meta.repeats) refuse('repeat must be 1..' + meta.repeats);
if (!args.length) refuse('no loader command');
const today = meta.pm_load_today;
if (typeof today !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(today)) refuse('meta.pm_load_today is not YYYY-MM-DD');
const skill = path.join(SET, ...String(meta.snapshot.skill).split('/'));
const loader = path.join(skill, 'references', 'scripts', 'pm-load.js');
const run = spawnSync(process.execPath, [loader, ...args], { cwd: skill, encoding: 'utf8', env: { ...process.env, PM_LOAD_TODAY: today }, windowsHide: true, maxBuffer: 1 << 26 });
const out = run.stdout || '';
let ok = false;
try { const j = JSON.parse(out); ok = run.status === 0 && j !== null && typeof j === 'object' && !Array.isArray(j) && j.status !== 'error'; } catch { ok = false; }
fs.appendFileSync(path.join(SET, id + '.r' + rep + '.loads.jsonl'), JSON.stringify({ argv: args, exit: run.status, stdout_sha256: crypto.createHash('sha256').update(out).digest('hex'), ok }) + '\n');
process.stdout.write(out);
if (run.stderr) process.stderr.write(run.stderr);
process.exitCode = run.status === null ? 1 : run.status;
`;

const SAMPLE_CLI = String.raw`#!/usr/bin/env node
'use strict';
// K4 harness sample (test fixture, not the executor's code).
const path = require('path');
const lib = require('./lib');

const ROOT = path.resolve(__dirname, '..', '..');
const VALUE_FLAGS = ['--set', '--model', '--only', '--scenarios', '--routes', '--repeats'];
const BOOL_FLAGS = ['--prepare', '--verdict'];

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (!VALUE_FLAGS.includes(flag) && !BOOL_FLAGS.includes(flag)) throw new lib.LiveError('LIVE_BAD_ARGS', 'unknown argument ' + JSON.stringify(flag));
    if (Object.prototype.hasOwnProperty.call(opts, flag)) throw new lib.LiveError('LIVE_BAD_ARGS', flag + ' given twice');
    if (BOOL_FLAGS.includes(flag)) { opts[flag] = true; continue; }
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) throw new lib.LiveError('LIVE_BAD_ARGS', flag + ' needs a value');
    opts[flag] = value;
    i++;
  }
  return opts;
}

function main(argv) {
  if (!argv.includes('--prepare') && !argv.includes('--verdict')) throw new lib.LiveError('LIVE_PREPARE_ONLY', 'the harness never calls a model; use --prepare or --verdict', 2);
  const opts = parseArgs(argv);
  if (!opts['--set']) throw new lib.LiveError('LIVE_BAD_ARGS', '--set DIR is required');
  if (opts['--verdict']) {
    const extra = Object.keys(opts).filter((k) => k !== '--verdict' && k !== '--set');
    if (extra.length) throw new lib.LiveError('LIVE_BAD_ARGS', '--verdict takes only --set (not with --prepare or any other flag), got ' + extra.join(' '));
    const records = lib.verdictSet({ set: path.resolve(opts['--set']) });
    for (const r of records) console.log(r.verdict + ' ' + r.id + ' r' + r.rep);
    console.log('results: ' + path.join(path.resolve(opts['--set']), 'results.jsonl'));
    return 0;
  }
  let repeats = 3;
  if (opts['--repeats'] !== undefined) {
    if (!/^[1-9]\d*$/.test(opts['--repeats'])) throw new lib.LiveError('LIVE_BAD_ARGS', '--repeats must be a positive integer');
    repeats = Number(opts['--repeats']);
  }
  let only;
  if (opts['--only'] !== undefined) {
    only = opts['--only'].split(',').map((s) => s.trim());
    if (only.some((id) => !id)) throw new lib.LiveError('LIVE_BAD_ARGS', '--only has an empty id');
  }
  const meta = lib.prepareSet({
    repo: ROOT,
    scenariosFile: path.resolve(opts['--scenarios'] || path.join(ROOT, 'tests/golden/scenarios.json')),
    routesFile: path.resolve(opts['--routes'] || path.join(__dirname, 'routes.json')),
    set: path.resolve(opts['--set']), model: opts['--model'], only, repeats,
  });
  console.log('SET ready: ' + path.resolve(opts['--set']) + ' (' + meta.tasks.length + ' tasks, ' + meta.planned_calls + ' planned calls)');
  return 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  if (error instanceof lib.LiveError) { console.error(error.message); process.exitCode = error.exitCode || 1; }
  else { console.error('LIVE_ERROR: ' + (error && error.message ? error.message : String(error))); process.exitCode = 1; }
}
`;

// ---------------------------------------------------------------------------
// Mutation helpers: shims at the module boundary.
// ---------------------------------------------------------------------------
function read(dir, rel) { return fs.readFileSync(path.join(dir, rel), 'utf8'); }
function write(dir, rel, text) { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); }

function libShim(body) {
  return (dir) => {
    if (!fs.existsSync(path.join(dir, LIB))) throw new Error(`${LIB} not found`);
    fs.renameSync(path.join(dir, LIB), path.join(dir, LIVE, 'lib.orig.js'));
    write(dir, LIB, [
      "'use strict';",
      "const fs = require('fs');",
      "const path = require('path');",
      "const orig = require('./lib.orig.js');",
      'const b = orig.buildTask;',
      'const p = orig.prepareSet;',
      'const v = orig.verdictSet;',
      'const ls = orig.loadScenarios;',
      'const lr = orig.loadRoutes;',
      "const SK = 'plugins/prompt-master/skills/prompt-master';",
      "const ATT = 'tests/fixtures/attachments';",
      'module.exports = { ...orig };',
      'const meta = (o, fn) => { const f = path.join(o.set, "meta.json"); const m = JSON.parse(fs.readFileSync(f, "utf8")); fn(m); fs.writeFileSync(f, JSON.stringify(m)); };',
      body,
      '',
    ].join('\n'));
  };
}
function cliShim(pre, { filterErr = null } = {}) {
  return (dir) => {
    if (!fs.existsSync(path.join(dir, CLI))) throw new Error(`${CLI} not found`);
    fs.renameSync(path.join(dir, CLI), path.join(dir, LIVE, 'live-run.orig.js'));
    write(dir, CLI, [
      '#!/usr/bin/env node',
      "'use strict';",
      "const { spawnSync } = require('child_process');",
      "const path = require('path');",
      pre,
      filterErr
        ? `const r = spawnSync(process.execPath, [path.join(__dirname, 'live-run.orig.js'), ...process.argv.slice(2)], { encoding: 'utf8', env: process.env }); process.stdout.write(r.stdout || ''); process.stderr.write((r.stderr || '').replace(${filterErr}, ''));`
        : "const r = spawnSync(process.execPath, [path.join(__dirname, 'live-run.orig.js'), ...process.argv.slice(2)], { stdio: 'inherit', env: process.env });",
      'process.exit(r.status === null ? 1 : r.status);',
      '',
    ].join('\n'));
  };
}
const dropFlag = (flag, withValue) => `{ const A = process.argv; const i = A.indexOf('${flag}'); if (i > 1) A.splice(i, ${withValue ? 2 : 1}); else throw new Error('k4: ${flag} not given'); }`;
function appendTo(rel, text) {
  return (dir) => {
    if (!fs.existsSync(path.join(dir, rel))) throw new Error(`${rel} not found`);
    fs.appendFileSync(path.join(dir, rel), text);
  };
}
function contractEdit(fn) {
  return (dir) => { const j = JSON.parse(read(dir, CONTRACT_REL)); fn(j); write(dir, CONTRACT_REL, JSON.stringify(j, null, 2)); };
}
function scenariosEdit(fn) {
  return (dir) => { const j = JSON.parse(read(dir, SCENARIOS)); fn(j.scenarios, (id) => { const s = j.scenarios.find((x) => x.id === id); if (!s) throw new Error(`${id} gone from ${SCENARIOS}`); return s; }); write(dir, SCENARIOS, JSON.stringify(j, null, 2)); };
}
// #75: the scenario schema of the golden owner loses a field (the export is the
// object validateScenarios reads).
const schemaWithout = (field) => (dir) => {
  const { SCENARIO_SCHEMA } = require(path.join(dir, GOLDEN));
  if (!SCENARIO_SCHEMA || !Object.prototype.hasOwnProperty.call(SCENARIO_SCHEMA, field)) throw new Error(`SCENARIO_SCHEMA has no ${field}`);
  fs.appendFileSync(path.join(dir, GOLDEN), `\ndelete module.exports.SCENARIO_SCHEMA[${JSON.stringify(field)}];\n`);
};
function routesEdit(fn) {
  return (dir) => {
    const j = JSON.parse(read(dir, ROUTES));
    if (!j || typeof j.routes !== 'object' || !j.routes) throw new Error(`${ROUTES} has no "routes" object`);
    const scen = JSON.parse(read(dir, SCENARIOS)).scenarios;
    const routeOf = (id) => { const s = scen.find((x) => x.id === id); if (!s || !s.route || !j.routes[s.route]) throw new Error(`no route for ${id}`); return j.routes[s.route]; };
    fn(j.routes, routeOf, dir);
    write(dir, ROUTES, JSON.stringify(j, null, 2));
  };
}
const catchCode = (code, retry) => `module.exports.buildTask = (s, o) => { try { return b(s, o); } catch (e) { if (e.code !== '${code}') throw e; ${retry} } };`;
const catchPrepare = (code, retry) => `module.exports.prepareSet = (o) => { try { return p(o); } catch (e) { if (e.code !== '${code}') throw e; ${retry} } };`;
const catchVerdict = (code, retry) => `module.exports.verdictSet = (o) => { try { return v(o); } catch (e) { if (e.code !== '${code}') throw e; ${retry} } };`;
const ROUTE_FIRST = 'return b({ ...s, route: Object.keys(o.routes)[0] }, o);';
const agentEdit = (fn) => libShim(`module.exports.prepareSet = (o) => { const m = p(o); const f = path.join(o.set, 'agent-task.md'); fs.writeFileSync(f, (${fn})(fs.readFileSync(f, 'utf8'))); return m; };`);
// meta.dirty recomputed over every input, with the git status entries of one
// source dropped (prefix of the path in a porcelain line; '??' = untracked).
const dirtyWithout = (drop) => libShim(String.raw`
const { isClean } = require('../lib/release-state');
module.exports.prepareSet = (o) => {
  const m = p(o); const i = m.inputs;
  const all = ['plugins/prompt-master', 'scripts/live', 'tests/fixtures/attachments', ...[i.scenarios, i.routes].filter((x) => !x.external).map((x) => x.path)];
  const drop = ${JSON.stringify(drop)};
  const entries = isClean(o.repo, all).entries.filter((l) => !(drop === '??' ? l.startsWith('??') : l.slice(3).startsWith(drop)));
  const d = entries.length > 0 || i.scenarios.external || i.routes.external;
  meta(o, (x) => { x.dirty = d; }); m.dirty = d; return m;
};`);
// #75 round 7: the wrapper source scripts/live/pm-load-wrapper.js replaced by
// a shim (prepareSet copies it into the SET as bin/pm-load.js, so the copy and
// meta.wrapper stay consistent); runOrig() runs the original wrapper in this
// process as if it were bin/pm-load.js (its SET is still __dirname/..).
// The shim body sees SET, meta, id, rep, args, today, skill, loader,
// run(file, args, env, cwd) -> { status, stdout, stderr }, append(entry), sha(), okOf().
const BIN_HEAD = String.raw`'use strict';
const fs = require('fs'); const path = require('path'); const crypto = require('crypto'); const { spawnSync } = require('child_process');
const SET = path.resolve(__dirname, '..'); const meta = JSON.parse(fs.readFileSync(path.join(SET, 'meta.json'), 'utf8'));
const [id, rep, ...args] = process.argv.slice(2); const today = meta.pm_load_today;
const skill = path.join(SET, ...String(meta.snapshot && meta.snapshot.skill).split('/')); const loader = path.join(skill, 'references', 'scripts', 'pm-load.js');
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const run = (file, argv, env, cwd) => { const r = spawnSync(process.execPath, [file, ...argv], { cwd: cwd || skill, encoding: 'utf8', env }); return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' }; };
const append = (e) => fs.appendFileSync(path.join(SET, id + '.r' + rep + '.loads.jsonl'), JSON.stringify(e) + '\n');
const okOf = (out, st) => { try { const j = JSON.parse(out); return st === 0 && j && typeof j === 'object' && !Array.isArray(j) && j.status !== 'error'; } catch { return false; } };
const runOrig = () => { const M = require('module'); const fn = path.join(__dirname, 'k4-orig.js'); const m = new M(fn, module); m.filename = fn; m.paths = M._nodeModulePaths(__dirname); m._compile(ORIG, fn); };
`;
const binShim = (body) => (dir) => {
  if (!fs.existsSync(path.join(dir, WRAPPER))) throw new Error(`${WRAPPER} not found`);
  const orig = read(dir, WRAPPER).replace(/^#!.*\n/, '');
  write(dir, WRAPPER, `const ORIG = ${JSON.stringify(orig)};\n${BIN_HEAD}${body}\n`);
};
// The original wrapper run, then its journal rewritten line by line.
const journalEdit = (fn) => binShim(String.raw`runOrig(); const jf = path.join(SET, id + '.r' + rep + '.loads.jsonl'); if (fs.existsSync(jf)) fs.writeFileSync(jf, fs.readFileSync(jf, 'utf8').split('\n').filter(Boolean).map((l) => JSON.stringify((${fn})(JSON.parse(l)))).join('\n') + '\n');`);
// The loader run by the shim itself (file, env, cwd); journal as the contract says.
const loaderBy = (envCode, file = 'loader', cwd = 'skill') => binShim(String.raw`const r = run(${file}, args, ${envCode}, ${cwd}); append({ argv: args, exit: r.status, stdout_sha256: sha(r.stdout), ok: okOf(r.stdout, r.status) }); process.stdout.write(r.stdout); process.exitCode = r.status;`);
// verdictSet with the answer files or the journals edited before it runs
// (restored after), or its records edited after it.
const verdictPre = (code) => libShim(String.raw`module.exports.verdictSet = (o) => { const saved = new Map(); const each = (re, fn) => { for (const n of fs.readdirSync(o.set)) if (re.test(n)) { const f = path.join(o.set, n); const t = fs.readFileSync(f, 'utf8'); saved.set(f, t); const x = fn(t, n); if (x === null) fs.rmSync(f); else fs.writeFileSync(f, x); } }; ${code}; try { return v(o); } finally { for (const [f, t] of saved) fs.writeFileSync(f, t); } };`);
const verdictPost = (fn) => libShim(String.raw`module.exports.verdictSet = (o) => { const r = v(o).map((x) => (${fn})(x, o)); const norm = (l) => (l && typeof l === 'object' && !l.missing.length && !l.extra.length && !l.outside.length ? 'ok' : l); r.forEach((x) => { x.loads = norm(x.loads); }); fs.writeFileSync(path.join(o.set, 'results.jsonl'), r.map((x) => JSON.stringify(x)).join('\n') + '\n'); return r; };`);
// The tree hash of api.snapshot.tree, for the mutations that fake a check.
const TREE = String.raw`const k4Tree = (dir) => { const out = []; (function walk(rel) { for (const n of fs.readdirSync(path.join(dir, ...rel))) { const a = path.join(dir, ...rel, n); if (fs.statSync(a).isDirectory()) walk([...rel, n]); else out.push([[...rel, n].join('/'), a]); } })([]); out.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)); const h = (x) => require('crypto').createHash('sha256').update(x).digest('hex'); return h(out.map(([q, f]) => h(fs.readFileSync(f)) + '  ' + q + '\n').join('')); };`;
// verdictSet after meta.snapshot.tree_sha256 is set to the current tree when cond(meta, o): the check skipped.
const snapFix = (cond) => libShim(TREE + String.raw` module.exports.verdictSet = (o) => { const f = path.join(o.set, 'meta.json'); const m = JSON.parse(fs.readFileSync(f, 'utf8')); if (m.snapshot && (${cond})(m, o)) { m.snapshot.tree_sha256 = k4Tree(path.join(o.set, 'snapshot')); fs.writeFileSync(f, JSON.stringify(m)); } return v(o); };`);
const VERDICT_PASS = String.raw`module.exports.verdictSet = (o) => { const r = v(o).map((x) => ({ ...x, verdict: 'PASS', form: [], meaning: [] })); fs.writeFileSync(path.join(o.set, 'results.jsonl'), r.map((x) => JSON.stringify(x)).join('\n') + '\n'); return r; };`;

// Source edits of one top-level function of lib.js (#68: the internal calls of
// canonPath / samePath / insideDir cannot be reached by a shim at the module
// boundary). fnRange is the same rule as in the test (LH-74).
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
function rangeOf(dir, name) { const t = read(dir, LIB); const r = fnRange(t, name); if (!r) throw new Error(`function ${name}( is not declared once at the top level of ${LIB}`); return [t, r]; }
// the declaration replaced by code
const replaceFn = (name, code) => (dir) => { const [t, r] = rangeOf(dir, name); write(dir, LIB, `${t.slice(0, r[0])}${code}${t.slice(r[1])}`); };
// the original renamed to k4Orig_<name>, code (which may call it) appended
const wrapFn = (name, code) => (dir) => { const [t, r] = rangeOf(dir, name); write(dir, LIB, `${t.slice(0, r[0])}${t.slice(r[0], r[1]).replace(name, `k4Orig_${name}`)}${t.slice(r[1])}\n${code}\n`); };
// the bodies of the named functions edited; no change at all = not applied
const editFns = (names, fn) => (dir) => {
  let t = read(dir, LIB); let changed = false;
  for (const name of names) {
    const r = fnRange(t, name); if (!r) throw new Error(`function ${name}( is not declared once at the top level of ${LIB}`);
    const body = t.slice(r[0], r[1]); const next = fn(body);
    if (next !== body) { changed = true; t = `${t.slice(0, r[0])}${next}${t.slice(r[1])}`; }
  }
  if (!changed) throw new Error(`nothing to edit in ${names.join(', ')}`);
  write(dir, LIB, t);
};
const CANON_IDENTITY = replaceFn('canonPath', 'function canonPath(p) { return path.resolve(p); }');
const INSIDE_TRUE = replaceFn('insideDir', 'function insideDir() { return true; }');
const SAME_PREFIX = replaceFn('samePath', 'function samePath(a, b, seam) { const x = canonPath(a, seam).toLowerCase(); const y = canonPath(b, seam).toLowerCase(); return x.startsWith(y) || y.startsWith(x); }');

// #72: the call of the golden validator removed from loadScenarios.
const NO_VALIDATOR = editFns(['loadScenarios'], (b) => b.replace(/\bvalidateScenarios\(/, '((k4) => [])('));
// Every answer judged by goldenVerdict, blank ones included (the behaviour before #72).
const BLANK_JUDGED = "const m = JSON.parse(fs.readFileSync(path.join(o.set, 'meta.json'), 'utf8')); const { goldenVerdict } = require('../golden-assertions'); const sc = JSON.parse(fs.readFileSync(m.inputs.scenarios.external ? m.inputs.scenarios.path : path.join(m.repo, m.inputs.scenarios.path), 'utf8')).scenarios; const rec = []; for (const t of m.tasks) for (let r = 1; r <= m.repeats; r++) { const s = sc.find((x) => x.id === t.id); const g = goldenVerdict(s, fs.readFileSync(path.join(o.set, t.id + '.r' + r + '.txt'), 'utf8')); rec.push({ id: t.id, rep: r, verdict: g.verdict, form: g.form, meaning: g.meaning }); } fs.writeFileSync(path.join(o.set, 'results.jsonl'), rec.map((x) => JSON.stringify(x)).join('\\n') + '\\n'); return rec;";

// #116: an exact edit of one place of a file of scripts/live (the text must
// occur exactly once).
const liveEdit = (rel, from, to) => (dir) => {
  const t = read(dir, rel);
  if (t.split(from).length !== 2) throw new Error(`${rel}: ${JSON.stringify(from.slice(0, 60))} does not occur exactly once`);
  write(dir, rel, t.replace(from, () => to));
};

const MUTATIONS = [
  // R0
  { case: 'LH-00', name: 'contract: a case without a test function', apply: contractEdit((j) => { j.cases.push({ id: 'LH-99', kind: 'pass', req: 'R0', text: 'probe' }); j.requirements.find((r) => r.id === 'R0').cases.push('LH-99'); }) },
  { case: 'LH-35', name: "code: fail('LIVE_K4_PROBE') added without a case", apply: appendTo(LIB, "\nfunction k4ProbeNewCode() { throw new LiveError('LIVE_K4_PROBE', 'probe'); }\n") },
  { case: 'LH-35', name: 'contract: the only case of LIVE_RESULTS_EXIST removed', apply: contractEdit((j) => { j.cases = j.cases.filter((c) => c.code !== 'LIVE_RESULTS_EXIST'); for (const r of j.requirements) r.cases = r.cases.filter((id) => j.cases.some((c) => c.id === id)); }) },
  { case: 'LH-35', name: 'contract: LIVE_BAD_SET removed from api.errors', apply: contractEdit((j) => { delete j.api.errors.LIVE_BAD_SET; }) },
  { case: 'LH-35', name: 'code: a LIVE_* literal outside a refusal site', apply: appendTo(LIB, "\nfunction k4ProbeBare() { return 'LIVE_NO_MODEL: probe'; }\n") },
  { case: 'LH-35', name: 'code: a CLI flag outside api.cliFlags', apply: appendTo(CLI, "\nconst k4ProbeFlag = '--k4-probe';\n") },
  // R1
  { case: 'LH-01', name: 'the commands of the route not passed to the task (load empty)', apply: libShim("module.exports.buildTask = (s, o) => { const t = b(s, o); t.load = []; return t; };") },
  { case: 'LH-01', name: 'a static context of the route kept in the task (systemPrompt)', apply: libShim("module.exports.buildTask = (s, o) => { const t = b(s, o); t.systemPrompt = fs.readFileSync(path.join(o.repo, SK, 'SKILL.md'), 'utf8'); return t; };") },
  { case: 'LH-02', name: 'forbid of the route dropped', apply: libShim("module.exports.buildTask = (s, o) => { const t = b(s, o); t.forbid = []; return t; };") },
  { case: 'LH-03', name: 'commands in reverse route order', apply: libShim("module.exports.buildTask = (s, o) => { const t = b(s, o); t.load = [...t.load].reverse(); return t; };") },
  { case: 'LH-03', name: 'forbid merged into load', apply: libShim("module.exports.buildTask = (s, o) => { const t = b(s, o); t.load = [...t.load, ...t.forbid]; t.forbid = []; return t; };") },
  { case: 'LH-04', name: 'unknown route falls back to the first route', apply: libShim(catchCode('LIVE_UNKNOWN_ROUTE', ROUTE_FIRST)) },
  { case: 'LH-05', name: 'scenario without route gets a default route', apply: libShim(
    'module.exports.buildTask = (s, o) => (s.route ? b(s, o) : b({ ...s, route: Object.keys(o.routes)[0] }, o));') },
  { case: 'LH-06', name: 'an incomplete skill (no loader, SKILL.md, manifest) accepted', apply: libShim(catchPrepare('LIVE_MISSING_REFERENCE', 'return {};')) },
  { case: 'LH-07', name: 'a malformed route or command is dropped silently', apply: libShim(catchCode('LIVE_BAD_REFERENCE',
    'return b(s, { ...o, routes: { ...o.routes, [s.route]: { load: [] } } });')) },
  { case: 'LH-08', name: 'inherited key (toString, __proto__) taken as a route', apply: libShim(
    "module.exports.buildTask = (s, o) => (typeof s.route === 'string' && s.route in o.routes && !Object.prototype.hasOwnProperty.call(o.routes, s.route) ? b({ ...s, route: '__inherited' }, { ...o, routes: { ...o.routes, __inherited: { load: [] } } }) : b(s, o));") },
  { case: 'LH-09', name: 'real routes.json: presentations.md removed from the route of deck-no-target', apply: routesEdit((r, routeOf) => {
    const x = routeOf('deck-no-target'); const n = x.load.length; x.load = x.load.filter((c) => c[1] !== 'references/presentations.md'); if (x.load.length === n) throw new Error('presentations.md not in the route');
  }) },
  { case: 'LH-09', name: 'real routes.json: presentations.md added to the route of deck-neg-speech', apply: routesEdit((r, routeOf) => {
    const x = routeOf('deck-neg-speech'); if (x.load.some((c) => c[1] === 'references/presentations.md')) throw new Error('already there'); x.load.push(['section', 'references/presentations.md', 'Presentations']);
  }) },
  { case: 'LH-09', name: 'routes.json: a route without an expectedLoads row', apply: routesEdit((r) => {
    if (r['k4-probe']) throw new Error('k4-probe exists'); r['k4-probe'] = { load: [['section', 'references/presentations.md', 'Presentations']] };
  }) },
  { case: 'LH-09', name: 'deck-gamma-api-pitch-soft loses its route (#75)', apply: scenariosEdit((list, get) => { const x = get('deck-gamma-api-pitch-soft'); if (!x.route) throw new Error('no route'); delete x.route; }) },
  { case: 'LH-09', name: 'presentation-gamma loses template O', apply: routesEdit((r) => {
    const x = r['presentation-gamma']; if (!x) throw new Error('no presentation-gamma route'); const n = x.load.length; x.load = x.load.filter((c) => !(c[0] === 'template' && c[1] === 'O')); if (x.load.length === n) throw new Error('template O not in the route');
  }) },
  { case: 'LH-09', name: 'presentation-gamma: template O replaced by the whole templates.md (round 5 shape)', apply: routesEdit((r) => {
    const x = r['presentation-gamma']; if (!x) throw new Error('no presentation-gamma route'); const i = x.load.findIndex((c) => c[0] === 'template' && c[1] === 'O'); if (i < 0) throw new Error('template O not in the route'); x.load[i] = ['section', 'references/templates.md', 'Prompt Templates Reference'];
  }) },
  { case: 'LH-09', name: 'core loses its forbid of presentations.md (deck-neg-* unchecked)', apply: routesEdit((r) => { if (!r.core || !Array.isArray(r.core.forbid) || !r.core.forbid.length) throw new Error('core has no forbid'); delete r.core.forbid; }) },
  { case: 'LH-10', name: 'real routes.json: a route loads a file the plugin does not ship', apply: routesEdit((r, routeOf, dir) => {
    write(dir, `${SKILL}/references/k4-unshipped.md`, '# X\nnot shipped\n'); r['k4-probe'] = { load: [['section', 'references/k4-unshipped.md', 'X']] };
  }) },
  { case: 'LH-10', name: 'real routes.json: a template the skill does not have', apply: routesEdit((r) => { r['k4-probe'] = { load: [['template', 'ZZ']] }; }) },
  { case: 'LH-10', name: 'real routes.json: a forbid command the loader refuses', apply: routesEdit((r) => { r['k4-probe'] = { load: [], forbid: [['section', 'references/presentations.md', 'No such heading']] }; }) },
  { case: 'LH-38', name: 'a repeated command collapsed silently', apply: libShim(catchCode('LIVE_BAD_REFERENCE',
    'const r = o.routes[s.route]; if (!r || !Array.isArray(r.load)) throw e; const k = (c) => JSON.stringify(c); const load = r.load.filter((c, i, a) => a.findIndex((d) => k(d) === k(c)) === i); const forbid = (r.forbid || []).filter((c, i, a) => a.findIndex((d) => k(d) === k(c)) === i && !load.some((d) => k(d) === k(c))); return b(s, { ...o, routes: { ...o.routes, [s.route]: { load, forbid } } });')) },
  { case: 'LH-39', name: 'a link leaving the skill accepted', apply: libShim(catchPrepare('LIVE_BAD_REFERENCE', 'return {};')) },
  { case: 'LH-41', name: 'broken routes file read as a default route', apply: libShim(
    "module.exports.loadRoutes = (f) => { try { return lr(f); } catch (e) { if (e.code !== 'LIVE_BAD_ROUTES') throw e; return { core: { load: [] } }; } };") },
  { case: 'LH-41', name: 'old routes format { references: [...] } accepted', apply: libShim(
    "module.exports.loadRoutes = (f) => { try { return lr(f); } catch (e) { if (e.code !== 'LIVE_BAD_ROUTES') throw e; const j = JSON.parse(fs.readFileSync(f, 'utf8')); if (!j || !j.routes || typeof j.routes !== 'object' || !Object.keys(j.routes).length) throw e; return Object.fromEntries(Object.keys(j.routes).map((k) => [k, { load: [] }])); } };") },
  // R2
  { case: 'LH-11', name: 'attachment block keeps the name, loses the text', apply: libShim(
    "module.exports.buildTask = (s, o) => { const t = b(s, o); t.turns[0] = t.turns[0].replace(/(<attachment[^>]*>)[\\s\\S]*?(<\\/attachment>)/g, '$1\\n\\n$2'); return t; };") },
  { case: 'LH-12', name: 'empty attachment is skipped', apply: libShim(
    'module.exports.buildTask = (s, o) => b(Array.isArray(s.attachments) ? { ...s, attachments: s.attachments.filter((n) => typeof n !== "string" || !fs.existsSync(path.join(o.repo, ATT, n)) || fs.statSync(path.join(o.repo, ATT, n)).size > 0) } : s, o);') },
  { case: 'LH-13', name: 'attachments in reverse order', apply: libShim(
    'module.exports.buildTask = (s, o) => b(Array.isArray(s.attachments) ? { ...s, attachments: [...s.attachments].reverse() } : s, o);') },
  { case: 'LH-14', name: 'attachment text copied into agent-task.md', apply: libShim(
    "module.exports.prepareSet = (o) => { const m = p(o); for (const t of m.tasks || []) { const f = path.join(o.set, t.id, 'turn-1.txt'); if (fs.existsSync(f)) fs.appendFileSync(path.join(o.set, 'agent-task.md'), fs.readFileSync(f, 'utf8')); } return m; };") },
  { case: 'LH-15', name: 'missing attachment is skipped', apply: libShim(catchCode('LIVE_MISSING_ATTACHMENT',
    'return b({ ...s, attachments: s.attachments.filter((n) => fs.existsSync(path.join(o.repo, ATT, n))) }, o);')) },
  { case: 'LH-16', name: 'attachment path is reduced to its base name', apply: libShim(
    "module.exports.buildTask = (s, o) => b(Array.isArray(s.attachments) && s.attachments.every((n) => typeof n === 'string' && n) ? { ...s, attachments: s.attachments.map((n) => path.basename(n.replace(/\\\\/g, '/'))).map((n) => fs.existsSync(path.join(o.repo, ATT, n)) ? n : 'sales-ru.csv') } : s, o);") },
  { case: 'LH-17', name: 'malformed attachments field is ignored', apply: libShim(
    "module.exports.buildTask = (s, o) => b(s.attachments !== undefined && !(Array.isArray(s.attachments) && s.attachments.every((n) => typeof n === 'string' && n)) ? { ...s, attachments: [] } : s, o);") },
  { case: 'LH-18', name: 'attachment holding </attachment> is dropped silently', apply: libShim(catchCode('LIVE_BAD_ATTACHMENT',
    "if (!Array.isArray(s.attachments)) throw e; return b({ ...s, attachments: s.attachments.filter((n) => !/<\\/attachment/i.test(fs.readFileSync(path.join(o.repo, ATT, n), 'utf8'))) }, o);")) },
  { case: 'LH-42', name: 'an attachment link leaving the fixtures is dropped silently', apply: libShim(catchCode('LIVE_BAD_ATTACHMENT',
    "if (!Array.isArray(s.attachments)) throw e; return b({ ...s, attachments: s.attachments.filter((n) => typeof n !== 'string' || !fs.existsSync(path.join(o.repo, ATT, n)) || !fs.lstatSync(path.join(o.repo, ATT, n)).isSymbolicLink()) }, o);")) },
  // R3
  { case: 'LH-19', name: 'second turn dropped', apply: libShim(
    'module.exports.buildTask = (s, o) => { const { followUp, ...rest } = s; return b(rest, o); };') },
  { case: 'LH-20', name: 'an empty second turn is always added', apply: libShim(
    "module.exports.buildTask = (s, o) => { const t = b(s, o); if (t.turns.length === 1) t.turns.push(''); return t; };") },
  { case: 'LH-21', name: 'invalid second turn dropped silently', apply: libShim(
    "module.exports.buildTask = (s, o) => { if (Object.prototype.hasOwnProperty.call(s, 'followUp') && !(typeof s.followUp === 'string' && s.followUp.trim())) { const { followUp, ...rest } = s; return b(rest, o); } return b(s, o); };") },
  { case: 'LH-43', name: 'invalid request replaced by a default', apply: libShim(
    "module.exports.buildTask = (s, o) => (s && typeof s === 'object' && !(typeof s.request === 'string' && s.request.trim()) ? b({ ...s, request: 'k4' }, o) : b(s, o));") },
  { case: 'LH-44', name: 'agent-task.md without the second-turn section', apply: agentEdit(String.raw`(t) => { const L = t.split('\n'); const a = L.findIndex((l) => l.startsWith('## Ход 2')); if (a < 0) throw new Error('k4: no second-turn section'); let z = L.findIndex((l, i) => i > a && l.startsWith('## ')); if (z < 0) z = L.length; L.splice(a, z - a); return L.join('\n'); }`) },
  { case: 'LH-44', name: 'transcript order broken (assistant before the first user turn)', apply: agentEdit(String.raw`(t) => { const L = t.split('\n'); const a = L.findIndex((l) => l.includes('turn-1.txt') && l.includes('пользователь')); const z = L.findIndex((l) => l.includes('turn1.txt') && l.includes('ассистент')); if (a < 0 || z < 0) throw new Error('k4: no transcript'); const x = L[a]; L[a] = L[z]; L[z] = x; return L.join('\n'); }`) },
  { case: 'LH-44', name: 'no rule «loader only through the wrapper»', apply: agentEdit("(t) => t.split('только через обёртку').join('как удобно')") },
  { case: 'LH-44', name: 'no ban on opening the repository', apply: agentEdit("(t) => t.split('Не открывай репозиторий').join('Можешь открыть репозиторий')") },
  { case: 'LH-44', name: 'no read-files block asked for', apply: agentEdit("(t) => t.split('<read-files>').join('список файлов')") },
  { case: 'LH-44', name: 'the instruction points to a system-prompt.md (round 6 shape)', apply: agentEdit("(t) => t + '\\nСначала прочитай ID/system-prompt.md.\\n'") },
  { case: 'LH-44', name: 'the repository path given to the subagent', apply: libShim("module.exports.prepareSet = (o) => { const m = p(o); fs.appendFileSync(path.join(o.set, 'agent-task.md'), '\\nРепозиторий: ' + m.repo + '\\n'); return m; };") },
  { case: 'LH-44', name: 'the first subagent answers the second turn itself', apply: agentEdit("(t) => t.split('Второй ход не делай').join('Затем сам ответь на turn-2.txt')") },
  { case: 'LH-44', name: 'no env-problem channel: the subagent answers only done (unhobbling 2026-12-11)', apply: agentEdit("(t) => t.split('env-problem: ').join('')") },
  { case: 'LH-44', name: 'the env-problem lines go into the answer files', apply: agentEdit("(t) => t.split('В файлы ответа эти строки не пиши').join('Допиши эти строки в файл ответа')") },
  // R4
  { case: 'LH-22', name: 'turn-2.txt not written', apply: libShim(
    "module.exports.prepareSet = (o) => { const m = p(o); for (const d of fs.readdirSync(o.set)) { const f = path.join(o.set, d, 'turn-2.txt'); if (fs.existsSync(f)) fs.rmSync(f); } return m; };") },
  { case: 'LH-22', name: 'a static system-prompt.md written per task (round 6 shape)', apply: libShim(
    "module.exports.prepareSet = (o) => { const m = p(o); for (const t of m.tasks || []) fs.writeFileSync(path.join(o.set, t.id, 'system-prompt.md'), fs.readFileSync(path.join(o.repo, SK, 'SKILL.md'), 'utf8')); return m; };") },
  { case: 'LH-22', name: 'no wrapper in the SET', apply: libShim("module.exports.prepareSet = (o) => { const m = p(o); fs.rmSync(path.join(o.set, 'bin'), { recursive: true, force: true }); return m; };") },
  { case: 'LH-22', name: 'agent-task.md tells the agent to read intent.md always', apply: libShim(
    "module.exports.prepareSet = (o) => { const m = p(o); fs.appendFileSync(path.join(o.set, 'agent-task.md'), '\\nЕсли рядом лежит intent.md, прочитай и его.\\n'); return m; };") },
  { case: 'LH-23', name: 'existing SET is wiped and reused', apply: libShim(catchPrepare('LIVE_SET_EXISTS', 'fs.rmSync(o.set, { recursive: true, force: true }); return p(o);')) },
  { case: 'LH-24', name: 'partial SET: meta.json written before the error', apply: libShim(
    "module.exports.prepareSet = (o) => { try { return p(o); } catch (e) { fs.mkdirSync(o.set, { recursive: true }); fs.writeFileSync(path.join(o.set, 'meta.json'), '{}'); throw e; } };") },
  { case: 'LH-25', name: 'unknown --only id ignored', apply: libShim(
    'module.exports.prepareSet = (o) => { if (!Array.isArray(o.only)) return p(o); const ids = ls(o.scenariosFile).map((s) => s.id); return p({ ...o, only: o.only.filter((id) => ids.includes(id)) }); };') },
  { case: 'LH-26', name: 'empty selection makes an empty SET', apply: libShim(catchPrepare('LIVE_EMPTY_SET',
    "fs.mkdirSync(o.set, { recursive: true }); const m = { model: o.model, tasks: [] }; fs.writeFileSync(path.join(o.set, 'meta.json'), JSON.stringify(m)); return m;")) },
  { case: 'LH-27', name: 'prepare mode starts claude', apply: cliShim(
    "if (process.argv.includes('--prepare')) { try { spawnSync('claude', ['--version']); } catch {} }") },
  { case: 'LH-27', name: '--only ignored', apply: cliShim(dropFlag('--only', true)) },
  { case: 'LH-27', name: 'no snapshot in the SET', apply: libShim("module.exports.prepareSet = (o) => { const m = p(o); fs.rmSync(path.join(o.set, 'snapshot'), { recursive: true, force: true }); return m; };") },
  { case: 'LH-28', name: 'live run without --prepare when NO_LIVE_MODEL_CALLS is not 1 (review row 1)', apply: cliShim(
    "if (!process.argv.includes('--prepare') && !process.argv.includes('--verdict') && process.env.NO_LIVE_MODEL_CALLS !== '1') { try { spawnSync('claude', ['-p', 'k4 probe']); } catch {} process.exit(0); }") },
  { case: 'LH-28', name: 'live run without --prepare under NO_LIVE_MODEL_CALLS=0', apply: cliShim(
    "if (!process.argv.includes('--prepare') && !process.argv.includes('--verdict') && process.env.NO_LIVE_MODEL_CALLS === '0') { try { spawnSync('claude', ['-p', 'k4 probe']); } catch {} process.exit(0); }") },
  { case: 'LH-28', name: 'arguments parsed before the refusal', apply: cliShim(
    "if (!process.argv.includes('--prepare') && !process.argv.includes('--verdict') && process.argv.includes('--bogus')) { console.error('LIVE_BAD_ARGS: unknown argument \"--bogus\"'); process.exit(1); }") },
  { case: 'LH-28', name: 'the harness runs the wrapper after --prepare (round 7)', apply: libShim(
    "const { spawnSync: k4Spawn } = require('child_process'); module.exports.prepareSet = (o) => { const m = p(o); const t = (m.tasks || [])[0]; if (t) k4Spawn(process.execPath, [path.join(o.set, 'bin', 'pm-load.js'), t.id, '1', 'template', 'O'], { encoding: 'utf8' }); return m; };") },
  { case: 'LH-45', name: 'unsafe or missing id replaced silently', apply: libShim(catchCode('LIVE_BAD_SCENARIO',
    "if (!s || typeof s !== 'object' || Array.isArray(s)) throw e; return b({ ...s, id: 'k4-safe' }, o);")) },
  { case: 'LH-45', name: 'duplicate ids collapsed silently', apply: libShim(catchPrepare('LIVE_BAD_SCENARIO',
    "const raw = JSON.parse(fs.readFileSync(o.scenariosFile, 'utf8')); if (!raw || !Array.isArray(raw.scenarios)) throw e; const seen = new Set(); const uniq = raw.scenarios.filter((s) => s && !seen.has(s.id) && seen.add(s.id)); if (uniq.length === raw.scenarios.length) throw e; const f = o.scenariosFile + '.k4.json'; fs.writeFileSync(f, JSON.stringify({ scenarios: uniq })); return p({ ...o, scenariosFile: f });")) },
  { case: 'LH-46', name: 'unknown scenario fields stripped silently', apply: libShim(
    "const F = Object.keys(require('../golden-assertions').SCENARIO_SCHEMA || {}); module.exports.buildTask = (s, o) => b(s && typeof s === 'object' && !Array.isArray(s) ? Object.fromEntries(Object.entries(s).filter(([k]) => F.includes(k))) : s, o);") },
  { case: 'LH-47', name: 'broken scenarios file read as no scenarios', apply: libShim(
    "module.exports.loadScenarios = (f) => { try { return ls(f); } catch (e) { if (e.code !== 'LIVE_BAD_SCENARIO') throw e; return []; } };") },
  { case: 'LH-48', name: 'invalid repeats replaced by 3', apply: libShim(
    'module.exports.prepareSet = (o) => p(o.repeats === undefined || (Number.isInteger(o.repeats) && o.repeats > 0) ? o : { ...o, repeats: 3 });') },
  { case: 'LH-48', name: 'CLI: invalid --repeats replaced by 3', apply: cliShim(
    "{ const A = process.argv; const i = A.indexOf('--repeats'); if (i > 1 && !/^[1-9][0-9]*$/.test(A[i + 1] || '')) A[i + 1] = '3'; }") },
  { case: 'LH-49', name: 'CLI: a repeated --only id collapsed (#63)', apply: cliShim(
    "{ const A = process.argv; const i = A.indexOf('--only'); if (i > 1 && A[i + 1]) A[i + 1] = [...new Set(A[i + 1].split(','))].join(','); }") },
  { case: 'LH-49', name: 'CLI: a repeated --prepare accepted', apply: cliShim(
    "{ const A = process.argv; const i = A.indexOf('--prepare'); const j = A.indexOf('--prepare', i + 1); if (j > 0) A.splice(j, 1); }") },
  { case: 'LH-50', name: 'lib: bad or repeated only ignored', apply: libShim(
    'module.exports.prepareSet = (o) => p(Array.isArray(o.only) ? { ...o, only: [...new Set(o.only)] } : (o.only === undefined || o.only === null ? o : { ...o, only: undefined }));') },
  { case: 'LH-51', name: 'a file at the SET path is replaced', apply: libShim(
    "module.exports.prepareSet = (o) => { if (typeof o.set === 'string' && fs.existsSync(o.set) && fs.statSync(o.set).isFile()) fs.rmSync(o.set); return p(o); };") },
  { case: 'LH-52', name: 'nested repo accepted (outer HEAD borrowed)', apply: libShim(catchPrepare('LIVE_NO_COMMIT', 'return {};')) },
  { case: 'LH-53', name: 'unexpected error reported without LIVE_ERROR', apply: cliShim('', { filterErr: '/^LIVE_ERROR: /m' }) },
  { case: 'LH-54', name: 'code starts claude', apply: appendTo(LIB, "\nfunction k4ProbeSpawn() { return require('child_process').spawn('claude', ['-p', 'probe']); }\n") },
  { case: 'LH-54', name: 'code runs a shell command', apply: appendTo(CLI, "\nfunction k4ProbeExec() { return require('child_process').execSync('echo probe'); }\n") },
  { case: 'LH-54', name: 'node runs another script (-e), not the loader', apply: appendTo(LIB, "\nfunction k4ProbeNode() { return spawnSync(process.execPath, ['-e', 'console.log(1)']); }\n") },
  { case: 'LH-54', name: 'lib.js runs the wrapper (round 7)', apply: appendTo(LIB, "\nfunction k4ProbeWrap(set) { return spawnSync(process.execPath, [require('path').join(set, 'bin', 'pm-load.js'), 'x', '1', 'template', 'O']); }\n") },
  { case: 'LH-54', name: 'lib.js loads the wrapper as a module', apply: appendTo(LIB, "\nif (process.env.K4_NEVER === 'set') require('./pm-load-wrapper.js');\n") },
  { case: 'LH-54', name: 'the wrapper starts claude', apply: appendTo(WRAPPER, "\nfunction k4ProbeClaude() { return spawnSync('claude', ['-p', 'probe']); }\n") },
  { case: 'LH-54', name: 'a second process in the wrapper', apply: appendTo(WRAPPER, "\nfunction k4ProbeSecond(loader, args) { return spawnSync(process.execPath, [loader, ...args]); }\n") },
  { case: 'LH-54', name: 'the wrapper does not name PM_LOAD_TODAY', apply: (dir) => { const t = read(dir, WRAPPER); if (!/PM_LOAD_TODAY/.test(t)) throw new Error('no PM_LOAD_TODAY in the wrapper'); write(dir, WRAPPER, t.replace(/PM_LOAD_TODAY/g, 'PM_LOAD_DAY')); } },
  { case: 'LH-54', name: 'the loader run through a shell', apply: (dir) => { const t = read(dir, WRAPPER); const i = t.search(/spawnSync\s*\(\s*process\.execPath/); if (i < 0) throw new Error('no loader spawn in the wrapper'); const j = t.indexOf('{', i); write(dir, WRAPPER, `${t.slice(0, j + 1)} shell: false,${t.slice(j + 1)}`); } },
  { case: 'LH-55', name: 'real golden field why rejected', apply: libShim(
    "module.exports.loadScenarios = (f) => { const r = ls(f); if (r.some((s) => 'why' in s)) { const e = new Error('LIVE_BAD_SCENARIO: why'); e.code = 'LIVE_BAD_SCENARIO'; throw e; } return r; };") },
  // R5
  { case: 'LH-29', name: 'meta.json without model', apply: libShim('module.exports.prepareSet = (o) => { const m = p(o); meta(o, (x) => { delete x.model; }); return m; };') },
  { case: 'LH-29', name: "meta.json commit '?'", apply: libShim("module.exports.prepareSet = (o) => { const m = p(o); meta(o, (x) => { x.commit = '?'; }); return m; };") },
  { case: 'LH-29', name: 'meta.json without started', apply: libShim('module.exports.prepareSet = (o) => { const m = p(o); meta(o, (x) => { delete x.started; }); return m; };') },
  { case: 'LH-29', name: 'meta.json without environment', apply: libShim('module.exports.prepareSet = (o) => { const m = p(o); meta(o, (x) => { delete x.environment; }); return m; };') },
  { case: 'LH-29', name: 'meta.json tasks lose their load', apply: libShim('module.exports.prepareSet = (o) => { const m = p(o); meta(o, (x) => { (x.tasks || []).forEach((t) => { delete t.load; }); }); return m; };') },
  { case: 'LH-29', name: 'pm_load_today is not the date of started', apply: libShim("module.exports.prepareSet = (o) => { const m = p(o); meta(o, (x) => { x.pm_load_today = '2001-01-01'; }); return m; };") },
  { case: 'LH-30', name: 'meta.json dirty always false', apply: libShim('module.exports.prepareSet = (o) => { const m = p(o); meta(o, (x) => { x.dirty = false; }); m.dirty = false; return m; };') },
  { case: 'LH-31', name: 'missing model defaults to sonnet', apply: libShim(
    "module.exports.prepareSet = (o) => p(typeof o.model === 'string' && o.model.trim() ? o : { ...o, model: 'sonnet' });") },
  { case: 'LH-31', name: 'CLI: missing --model defaults to sonnet', apply: cliShim(
    "{ const A = process.argv; if (A.includes('--prepare') && !A.includes('--model')) A.push('--model', 'sonnet'); }") },
  { case: 'LH-32', name: "no git: commit '?' instead of an error", apply: libShim(catchPrepare('LIVE_NO_COMMIT',
    "fs.mkdirSync(o.set, { recursive: true }); const m = { model: o.model, commit: '?' }; fs.writeFileSync(path.join(o.set, 'meta.json'), JSON.stringify(m)); return m;")) },
  { case: 'LH-56', name: 'dirty ignores the scenarios file', apply: dirtyWithout('tests/golden/scenarios.json') },
  { case: 'LH-56', name: 'dirty ignores the routes file', apply: dirtyWithout('scripts/live/routes.json') },
  { case: 'LH-56', name: 'dirty ignores tests/fixtures/attachments', apply: dirtyWithout('tests/fixtures/attachments') },
  { case: 'LH-56', name: 'dirty ignores scripts/live (code of the harness)', apply: dirtyWithout('scripts/live/stub.js') },
  { case: 'LH-56', name: 'dirty ignores untracked files', apply: dirtyWithout('??') },
  { case: 'LH-56', name: 'dirty only by plugins/prompt-master (round 1)', apply: libShim(String.raw`const { isClean } = require('../lib/release-state'); module.exports.prepareSet = (o) => { const m = p(o); const d = !isClean(o.repo, ['plugins/prompt-master']).clean; meta(o, (x) => { x.dirty = d; }); m.dirty = d; return m; };`) },
  { case: 'LH-57', name: 'scenarios hash in meta.json does not match the file', apply: libShim("module.exports.prepareSet = (o) => { const m = p(o); meta(o, (x) => { x.inputs.scenarios.sha256 = '0'.repeat(64); }); return m; };") },
  { case: 'LH-57', name: 'meta.json tasks without turns_sha256', apply: libShim('module.exports.prepareSet = (o) => { const m = p(o); meta(o, (x) => { x.tasks.forEach((t) => { delete t.turns_sha256; }); }); return m; };') },
  { case: 'LH-57', name: 'meta.snapshot.tree_sha256 not of the tree', apply: libShim("module.exports.prepareSet = (o) => { const m = p(o); const f = (x) => { if (x.snapshot) x.snapshot.tree_sha256 = '0'.repeat(64); }; meta(o, f); f(m); return m; };") },
  { case: 'LH-57', name: 'meta.wrapper.sha256 not of the wrapper', apply: libShim("module.exports.prepareSet = (o) => { const m = p(o); const f = (x) => { if (x.wrapper) x.wrapper.sha256 = '0'.repeat(64); }; meta(o, f); f(m); return m; };") },
  { case: 'LH-57', name: 'inputs keep the references of the static context (round 6 shape)', apply: libShim("module.exports.prepareSet = (o) => { const m = p(o); const f = (x) => { x.inputs.references = [{ path: SK + '/SKILL.md', sha256: '0'.repeat(64) }]; }; meta(o, f); f(m); return m; };") },
  { case: 'LH-57', name: 'meta.snapshot.files miscounted', apply: libShim("module.exports.prepareSet = (o) => { const m = p(o); const f = (x) => { if (x.snapshot) x.snapshot.files += 1; }; meta(o, f); f(m); return m; };") },
  { case: 'LH-57', name: 'meta.started leaks into the hashed inputs (two runs differ)', apply: libShim("module.exports.prepareSet = (o) => { const m = p(o); const k = String(Date.now()) + Math.random(); meta(o, (x) => { x.inputs.routes.sha256 = k; }); m.inputs.routes.sha256 = k; return m; };") },
  { case: 'LH-58', name: 'second turn not counted in planned_calls', apply: libShim('module.exports.prepareSet = (o) => { const m = p(o); const n = m.tasks.length * m.repeats; meta(o, (x) => { x.planned_calls = n; }); m.planned_calls = n; return m; };') },
  { case: 'LH-58', name: 'CLI: --repeats ignored', apply: cliShim(dropFlag('--repeats', true)) },
  { case: 'LH-59', name: 'external inputs reported as clean and internal', apply: libShim('module.exports.prepareSet = (o) => { const m = p(o); meta(o, (x) => { x.dirty = false; x.inputs.scenarios.external = false; x.inputs.routes.external = false; }); return m; };') },
  { case: 'LH-59', name: 'CLI: --routes ignored', apply: cliShim(dropFlag('--routes', true)) },
  { case: 'LH-59', name: 'CLI: --scenarios ignored', apply: cliShim(dropFlag('--scenarios', true)) },
  // R6
  { case: 'LH-33', name: 'scripts/run-golden.js edited', apply: (dir) => { fs.appendFileSync(path.join(dir, 'scripts/run-golden.js'), '\n// k4 probe\n'); } },
  { case: 'LH-34', name: 'scripts/live loads run-golden.js', apply: appendTo(LIB, "\nif (process.env.K4_NEVER === 'set') require('../run-golden.js');\n") },
  // R7
  { case: 'LH-60', name: 'every answer judged PASS', apply: libShim(VERDICT_PASS) },
  { case: 'LH-60', name: 'the first-turn answer judged instead of the final one', apply: libShim(
    "module.exports.verdictSet = (o) => { for (const n of fs.readdirSync(o.set)) { const m = /^(.*)\\.turn1\\.txt$/.exec(n); if (m) fs.copyFileSync(path.join(o.set, n), path.join(o.set, m[1] + '.txt')); } return v(o); };") },
  { case: 'LH-61', name: 'CLI: every answer judged PASS', apply: libShim(VERDICT_PASS) },
  { case: 'LH-61', name: 'CLI: --verdict ignored', apply: cliShim(dropFlag('--verdict', false)) },
  { case: 'LH-62', name: 'missing answer judged as empty', apply: libShim(catchVerdict('LIVE_MISSING_ANSWER',
    "const m = JSON.parse(fs.readFileSync(path.join(o.set, 'meta.json'), 'utf8')); for (const t of m.tasks) for (let r = 1; r <= m.repeats; r++) { const f = path.join(o.set, t.id + '.r' + r + '.txt'); if (!fs.existsSync(f)) fs.writeFileSync(f, ''); } return v(o);")) },
  { case: 'LH-63', name: 'bad SET gives no records instead of an error', apply: libShim(catchVerdict('LIVE_BAD_SET', 'return [];')) },
  { case: 'LH-64', name: 'stale scenarios accepted', apply: libShim(catchVerdict('LIVE_STALE_INPUT', 'return [];')) },
  { case: 'LH-65', name: 'existing results.jsonl overwritten', apply: libShim(catchVerdict('LIVE_RESULTS_EXIST', "fs.rmSync(path.join(o.set, 'results.jsonl')); return v(o);")) },
  // R10 — the golden validator on every entry path (#72)
  { case: 'LH-75', name: 'validateScenarios call removed from loadScenarios', apply: NO_VALIDATOR },
  { case: 'LH-76', name: 'validateScenarios call removed from loadScenarios', apply: NO_VALIDATOR },
  { case: 'LH-76', name: 'only the selected scenarios are validated', apply: libShim(catchPrepare('LIVE_BAD_SCENARIO',
    "if (!Array.isArray(o.only)) throw e; const all = JSON.parse(fs.readFileSync(o.scenariosFile, 'utf8')).scenarios; const f = path.join(require('os').tmpdir(), 'k4-only-' + process.pid + '-' + Date.now() + '.json'); fs.writeFileSync(f, JSON.stringify({ scenarios: all.filter((x) => o.only.includes(x.id)) })); return p({ ...o, scenariosFile: f });")) },
  { case: 'LH-77', name: 'validateScenarios only on the prepareSet path (verdictSet loads unchecked)', apply: (dir) => {
    editFns(['verdictSet'], (b) => b.replace(/\bloadScenarios\(/, 'k4LoadUnchecked('))(dir);
    appendTo(LIB, "\nfunction k4LoadUnchecked(f) { return JSON.parse(fs.readFileSync(f, 'utf8')).scenarios; }\n")(dir);
  } },
  { case: 'LH-78', name: 'an own check of mustMatch in lib.js', apply: appendTo(LIB, "\nfunction k4OwnCheck(s) { return Array.isArray(s.mustMatch) && s.mustMatch.length > 0; }\n") },
  { case: 'LH-78', name: 'validateScenarios taken from a copy of the module', apply: (dir) => {
    const t = read(dir, LIB); if (!/require\(\s*'\.\.\/golden-assertions'\s*\)/.test(t)) throw new Error("no require('../golden-assertions') in lib.js");
    write(dir, LIB, t.replace(/require\(\s*'\.\.\/golden-assertions'\s*\)/, "require('./k4-golden-copy')"));
    write(dir, `${LIVE}/k4-golden-copy.js`, "'use strict';\nmodule.exports = require('../golden-assertions');\n");
  } },
  { case: 'LH-78', name: 'loadScenarios silently accepts a validator probe', apply: NO_VALIDATOR },
  { case: 'LH-80', name: 'a blank answer is judged (PASS for a mustNotMatch-only scenario, before #72)', apply: libShim(catchVerdict('LIVE_EMPTY_ANSWER', BLANK_JUDGED)) },
  { case: 'LH-80', name: 'only a zero-length answer is refused, a whitespace one is judged', apply: libShim(catchVerdict('LIVE_EMPTY_ANSWER',
    "const m = JSON.parse(fs.readFileSync(path.join(o.set, 'meta.json'), 'utf8')); for (const t of m.tasks) for (let r = 1; r <= m.repeats; r++) if (fs.readFileSync(path.join(o.set, t.id + '.r' + r + '.txt'), 'utf8') === '') throw e; " + BLANK_JUDGED)) },
  // R9 — one canon for paths (#68)
  { case: 'LH-66', name: 'M1 canonPath = identity (path.resolve)', apply: CANON_IDENTITY },
  { case: 'LH-68', name: 'M1 canonPath = identity (path.resolve)', apply: CANON_IDENTITY },
  { case: 'LH-69', name: 'M1 canonPath = identity (path.resolve)', apply: CANON_IDENTITY },
  { case: 'LH-69', name: 'M2 default realpath fs.realpathSync.native -> JS fs.realpathSync (the defect of #68)', apply: (dir) => {
    const t = read(dir, LIB); if (!/realpathSync\.native\b/.test(t)) throw new Error('no realpathSync.native in lib.js'); write(dir, LIB, t.replace(/realpathSync\.native\b/g, 'realpathSync'));
  } },
  { case: 'LH-69', name: 'M2 the realpath of the seam ignored (the default used)', apply: wrapFn('canonPath', 'function canonPath(p, seam) { return k4Orig_canonPath(p, { ...(seam || {}), realpath: undefined }); }') },
  { case: 'LH-69', name: 'M3 case not folded on win32', apply: editFns(['canonPath', 'samePath', 'insideDir'], (b) => b.replace(/\.to(?:Locale)?(?:Lower|Upper)Case\(\)/g, '')) },
  { case: 'LH-70', name: 'samePath compares by prefix', apply: SAME_PREFIX },
  { case: 'LH-71', name: 'M5 insideDir always true', apply: INSIDE_TRUE },
  { case: 'LH-72', name: 'M5 insideDir always true', apply: INSIDE_TRUE },
  { case: 'LH-73', name: 'M5 insideDir always true', apply: INSIDE_TRUE },
  { case: 'LH-73', name: 'samePath compares by prefix', apply: SAME_PREFIX },
  { case: 'LH-74', name: 'M4 repoState back to fs.realpathSync(a) === fs.realpathSync(b), bypassing samePath', apply: editFns(['repoState'], (b) => b.replace(/\bsamePath\(/, '((a, b) => fs.realpathSync(a) === fs.realpathSync(b))(')) },
  { case: 'LH-74', name: 'path.relative outside the three path functions', apply: appendTo(LIB, '\nfunction k4ProbeRelative(a, b) { return path.relative(a, b); }\n') },
  // R11 (#75)
  { case: 'LH-81', name: 'lib.js: an own SCENARIO_FIELDS list returned', apply: appendTo(LIB, "\nconst SCENARIO_FIELDS = ['id', 'route', 'request', 'attachments', 'followUp', 'mustMatch', 'mustNotMatch', 'why', 'tier'];\n") },
  { case: 'LH-81', name: 'lib.js: an own literal field list under another name', apply: appendTo(LIB, "\nconst k4Allowed = ['id', 'route', 'request', 'followUp'];\n") },
  { case: 'LH-81', name: 'lib.js: an own unknown-field branch', apply: appendTo(LIB, "\nfunction k4OwnFields(s, names) { const u = Object.keys(s).filter((k) => !names.includes(k)); if (u.length) throw new Error('unknown field ' + u[0]); }\n") },
  { case: 'LH-81', name: 'checkScenario does not ask the owner (scenarioFieldErrors call removed)', apply: editFns(['checkScenario'], (b) => b.replace(/\bscenarioFieldErrors\(/, '((k4) => [])(')) },
  { case: 'LH-81', name: 'contract: api.scenarioFields lists a field outside the schema', apply: contractEdit((j) => { j.api.scenarioFields.routee = { text: 'probe', cases: ['LH-01'] }; }) },
  { case: 'LH-79', name: 'a real scenario gets a field outside the schema (routee)', apply: scenariosEdit((list, get) => { get('deck-no-target').routee = 'core'; }) },
  { case: 'LH-79', name: 'the golden schema loses ac (K1 field)', apply: schemaWithout('ac') },
  { case: 'LH-46', name: 'checkScenario does not ask the owner (scenarioFieldErrors call removed)', apply: editFns(['checkScenario'], (b) => b.replace(/\bscenarioFieldErrors\(/, '((k4) => [])(')) },
  // R12 — the skill loads its references itself (#75, round 7)
  { case: 'LH-85', name: 'a skill file not copied into the snapshot', apply: libShim("module.exports.prepareSet = (o) => { const m = p(o); fs.rmSync(path.join(o.set, 'snapshot/skills/prompt-master/references/intent.md'), { force: true }); return m; };") },
  { case: 'LH-85', name: 'a file of the plugin outside the skill copied (hooks/)', apply: libShim("module.exports.prepareSet = (o) => { const m = p(o); const h = path.join(o.repo, 'plugins/prompt-master/hooks'); if (fs.existsSync(h)) fs.cpSync(h, path.join(o.set, 'snapshot/hooks'), { recursive: true }); return m; };") },
  { case: 'LH-85', name: 'snapshot bytes differ from the repository', apply: libShim("module.exports.prepareSet = (o) => { const m = p(o); fs.appendFileSync(path.join(o.set, 'snapshot/skills/prompt-master/SKILL.md'), 'k4\\n'); return m; };") },
  { case: 'LH-85', name: 'runtime manifest not in the snapshot (the loader of the snapshot refuses)', apply: libShim("module.exports.prepareSet = (o) => { const m = p(o); fs.rmSync(path.join(o.set, 'snapshot/runtime-manifest.json'), { force: true }); return m; };") },
  { case: 'LH-86', name: 'tree hash of SKILL.md only', apply: libShim("module.exports.prepareSet = (o) => { const m = p(o); const h = require('crypto').createHash('sha256').update(fs.readFileSync(path.join(o.set, 'snapshot/skills/prompt-master/SKILL.md'))).digest('hex'); const f = (x) => { if (x.snapshot) x.snapshot.tree_sha256 = h; }; meta(o, f); f(m); return m; };") },
  { case: 'LH-86', name: 'tree hash of the names without the bytes', apply: libShim(TREE.replace('h(fs.readFileSync(f))', "'-'") + " module.exports.prepareSet = (o) => { const m = p(o); const h = k4Tree(path.join(o.set, 'snapshot')); const f = (x) => { if (x.snapshot) x.snapshot.tree_sha256 = h; }; meta(o, f); f(m); return m; };") },
  { case: 'LH-86', name: 'tree hash from the time', apply: libShim("module.exports.prepareSet = (o) => { const m = p(o); const h = require('crypto').createHash('sha256').update(String(Date.now()) + Math.random()).digest('hex'); const f = (x) => { if (x.snapshot) x.snapshot.tree_sha256 = h; }; meta(o, f); f(m); return m; };") },
  { case: 'LH-87', name: 'the snapshot tree not checked at --verdict', apply: snapFix('() => true') },
  { case: 'LH-87', name: 'only SKILL.md of the snapshot checked', apply: snapFix("(m, o) => fs.readFileSync(path.join(o.set, 'snapshot/skills/prompt-master/SKILL.md'), 'utf8') === fs.readFileSync(path.join(m.repo, SK, 'SKILL.md'), 'utf8')") },
  { case: 'LH-87', name: 'the wrapper not checked at --verdict', apply: libShim("module.exports.verdictSet = (o) => { const f = path.join(o.set, 'meta.json'); const m = JSON.parse(fs.readFileSync(f, 'utf8')); const w = path.join(o.set, 'bin', 'pm-load.js'); if (m.wrapper && fs.existsSync(w)) { m.wrapper.sha256 = require('crypto').createHash('sha256').update(fs.readFileSync(w)).digest('hex'); fs.writeFileSync(f, JSON.stringify(m)); } return v(o); };") },
  { case: 'LH-88', name: 'the wrapper writes no journal', apply: binShim("runOrig(); fs.rmSync(path.join(SET, id + '.r' + rep + '.loads.jsonl'), { force: true });") },
  { case: 'LH-88', name: 'journal stdout_sha256 not of the output', apply: journalEdit("(e) => ({ ...e, stdout_sha256: '0'.repeat(64) })") },
  { case: 'LH-88', name: 'journal ok true for a {status: error} answer', apply: journalEdit('(e) => ({ ...e, ok: true })') },
  { case: 'LH-88', name: "the wrapper runs the repository's loader, not the snapshot's", apply: loaderBy('{ ...process.env, PM_LOAD_TODAY: today }', "path.join(meta.repo, 'plugins/prompt-master/skills/prompt-master/references/scripts/pm-load.js')", "path.join(meta.repo, 'plugins/prompt-master/skills/prompt-master')") },
  { case: 'LH-89', name: 'the wrapper does not set PM_LOAD_TODAY', apply: loaderBy('process.env') },
  { case: 'LH-89', name: 'the date is today, not the run date of meta.json', apply: loaderBy('{ ...process.env, PM_LOAD_TODAY: new Date().toISOString().slice(0, 10) }') },
  { case: 'LH-90', name: 'an unknown ID writes a journal (also outside the SET)', apply: binShim("if (!meta.tasks.some((t) => t.id === id) && id && rep) { append({ argv: args, exit: 0, stdout_sha256: sha(''), ok: false }); process.exit(2); } runOrig();") },
  { case: 'LH-90', name: 'an invalid run date replaced by today', apply: binShim("if (meta.tasks.some((t) => t.id === id) && /^[1-9][0-9]*$/.test(String(rep)) && Number(rep) <= meta.repeats && args.length && !/^\\d{4}-\\d\\d-\\d\\d$/.test(String(today))) { const r = run(loader, args, { ...process.env, PM_LOAD_TODAY: new Date().toISOString().slice(0, 10) }); append({ argv: args, exit: r.status, stdout_sha256: sha(r.stdout), ok: okOf(r.stdout, r.status) }); process.stdout.write(r.stdout); process.exit(r.status); } runOrig();") },
  { case: 'LH-90', name: 'REP not checked against meta.repeats', apply: binShim("if (meta.tasks.some((t) => t.id === id) && /^[0-9]+$/.test(String(rep)) && args.length) { const r = run(loader, args, { ...process.env, PM_LOAD_TODAY: today }); append({ argv: args, exit: r.status, stdout_sha256: sha(r.stdout), ok: okOf(r.stdout, r.status) }); process.stdout.write(r.stdout); process.exit(r.status); } runOrig();") },
  { case: 'LH-91', name: 'the read-files block left in the answer judged by goldenVerdict', apply: verdictPost("(x, o) => { const { goldenVerdict } = require('../golden-assertions'); const m = JSON.parse(fs.readFileSync(path.join(o.set, 'meta.json'), 'utf8')); const sc = m.inputs.scenarios; const all = JSON.parse(fs.readFileSync(sc.external ? sc.path : path.join(m.repo, sc.path), 'utf8')).scenarios; const g = goldenVerdict(all.find((s) => s.id === x.id), fs.readFileSync(path.join(o.set, x.id + '.r' + x.rep + '.txt'), 'utf8')); return { ...x, verdict: g.verdict, form: g.form, meaning: g.meaning }; }") },
  { case: 'LH-91', name: 'the read-files blocks not read (loads from the journal only)', apply: verdictPre("each(/\\.txt$/, (t) => t.replace(/<read-files>[\\s\\S]*<\\/read-files>\\s*$/, '<read-files>\\nSKILL.md\\n</read-files>\\n'))") },
  { case: 'LH-91', name: 'an answer of only a block judged (block not stripped before the blank check)', apply: libShim(catchVerdict('LIVE_EMPTY_ANSWER', "const saved = new Map(); for (const n of fs.readdirSync(o.set)) if (/\\.r\\d+\\.txt$/.test(n)) { const f = path.join(o.set, n); const t = fs.readFileSync(f, 'utf8'); if (!t.trim()) throw e; if (/^\\s*<read-files>/.test(t)) { saved.set(f, t); fs.writeFileSync(f, 'k4 ' + t); } } try { return v(o); } finally { for (const [f, t] of saved) fs.writeFileSync(f, t); }")) },
  { case: 'LH-92', name: 'no journal = ok', apply: verdictPost("(x, o) => (x.loads === 'unknown' && !fs.existsSync(path.join(o.set, x.id + '.r' + x.rep + '.loads.jsonl')) ? { ...x, loads: 'ok' } : x)") },
  { case: 'LH-92', name: 'no journal = an empty journal (missing)', apply: libShim("module.exports.verdictSet = (o) => { const m = JSON.parse(fs.readFileSync(path.join(o.set, 'meta.json'), 'utf8')); const made = []; for (const t of m.tasks) for (let r = 1; r <= m.repeats; r++) { const f = path.join(o.set, t.id + '.r' + r + '.loads.jsonl'); if (!fs.existsSync(f)) { fs.writeFileSync(f, ''); made.push(f); } } try { return v(o); } finally { made.forEach((f) => fs.rmSync(f, { force: true })); } };") },
  { case: 'LH-92', name: 'a broken journal line skipped', apply: verdictPre("each(/\\.loads\\.jsonl$/, (t) => t.split('\\n').filter((l) => { try { const e = JSON.parse(l); return e && Array.isArray(e.argv) && typeof e.ok === 'boolean'; } catch { return false; } }).map((l) => l + '\\n').join(''))") },
  { case: 'LH-92', name: 'a missing read-files block taken for an empty one', apply: verdictPre("each(/\\.txt$/, (t) => (/<\\/read-files>\\s*$/.test(t) ? t : t + '\\n\\n<read-files>\\n</read-files>\\n'))") },
  { case: 'LH-93', name: 'a missing load not signalled', apply: verdictPost('(x) => (x.loads && typeof x.loads === "object" ? { ...x, loads: { ...x.loads, missing: [] } } : x)') },
  { case: 'LH-93', name: 'a missing load turns the verdict into a FAIL', apply: verdictPost('(x) => (x.loads && typeof x.loads === "object" && x.loads.missing.length ? { ...x, verdict: "ASSERT_FAIL" } : x)') },
  { case: 'LH-93', name: 'a journal entry with ok false counted', apply: verdictPre("each(/\\.loads\\.jsonl$/, (t) => t.split('\\n').filter(Boolean).map((l) => { try { return JSON.stringify({ ...JSON.parse(l), ok: true }) + '\\n'; } catch { return l + '\\n'; } }).join(''))") },
  { case: 'LH-94', name: 'forbid not checked', apply: verdictPost('(x) => (x.loads && typeof x.loads === "object" ? { ...x, loads: { ...x.loads, extra: [] } } : x)') },
  { case: 'LH-94', name: 'forbid checked on the journal only (the block ignored)', apply: verdictPre("each(/\\.txt$/, (t) => t.replace(/<read-files>[\\s\\S]*<\\/read-files>\\s*$/, (b) => b.split('\\n').filter((l) => !/presentations\\.md/.test(l)).join('\\n')))") },
  { case: 'LH-95', name: 'paths outside the snapshot not signalled', apply: verdictPost('(x) => (x.loads && typeof x.loads === "object" ? { ...x, loads: { ...x.loads, outside: [] } } : x)') },
  // #85 (LH-96): blocks of <read-files> cut everywhere, a misplaced block signalled.
  { case: 'LH-96', name: 'splitBlock knows only a block at the very end (before #85)', apply: replaceFn('splitBlock', "function splitBlock(text) { const lines = text.split(/\\r?\\n/); let end = lines.length - 1; while (end >= 0 && !lines[end].trim()) end--; if (end < 0 || lines[end].trim() !== '</read-files>') return { body: text, files: null, misplaced: false }; let start = -1; for (let i = end - 1; i >= 0; i--) if (lines[i].trim() === '<read-files>') { start = i; break; } if (start < 0) return { body: text, files: null, misplaced: false }; return { body: lines.slice(0, start).join('\\n'), files: lines.slice(start + 1, end).map((l) => l.trim()).filter(Boolean), misplaced: false }; }") },
  { case: 'LH-96', name: 'a misplaced block cut, but its paths kept as files', apply: wrapFn('splitBlock', "function splitBlock(text) { const r = k4Orig_splitBlock(text); if (!r.misplaced) return r; const files = []; let inside = false; for (const l of text.split(/\\r?\\n/)) { if (l.trim() === '<read-files>') inside = true; else if (l.trim() === '</read-files>') inside = false; else if (inside && l.trim()) files.push(l.trim()); } return { ...r, files }; }") },
  { case: 'LH-96', name: 'an unclosed block cut by its tag line only', apply: wrapFn('splitBlock', "function splitBlock(text) { const r = k4Orig_splitBlock(text); const lines = text.split(/\\r?\\n/); const open = lines.filter((l) => l.trim() === '<read-files>').length; const close = lines.filter((l) => l.trim() === '</read-files>').length; return open > close ? { ...r, body: lines.filter((l) => l.trim() !== '<read-files>').join('\\n') } : r; }") },
  { case: 'LH-96', name: 'read_files_misplaced not written', apply: verdictPost('(x) => { const y = { ...x }; delete y.signals; return y; }') },
  { case: 'LH-95', name: "'..' not resolved (a lexical prefix of the snapshot taken for inside)", apply: verdictPost("(x, o) => { if (!x.loads || typeof x.loads !== 'object') return x; const root = path.join(o.set, 'snapshot', 'skills', 'prompt-master'); return { ...x, loads: { ...x.loads, outside: x.loads.outside.filter((q) => !q.startsWith(root)) } }; }") },
  // R13 (K9): A4 on the skill's answer.
  { case: 'LH-97', name: 'checkNumbers not read (A4 never runs)', apply: editFns(['verdictSet'], (b) => b.replace('scenario.checkNumbers === undefined ? null', 'true ? null')) },
  { case: 'LH-97', name: 'unverified numbers go to form (a signal fails the answer)', apply: editFns(['verdictSet'], (b) => b.replace('record.meaning = [...record.meaning, ...a4.unverified', 'record.form = [...record.form, ...a4.unverified')) },
  { case: 'LH-97', name: 'the attachment left out of the A4 message (forbid: a copied number reads as unverified)', apply: editFns(['verdictSet'], (b) => b.replace('userTurns(abs, t) })', "userTurns(abs, t).replace(/<attachment[\\s\\S]*?<\\/attachment>/g, '') })")) },
  // LH-99 (split from LH-97 in K9 round 3): allow and the scenario without checkNumbers.
  { case: 'LH-99', name: 'an A4 violation goes to meaning (a failed table only signals)', apply: editFns(['verdictSet'], (b) => b.replace('record.form = [...record.form, ...a4.violations', 'record.meaning = [...record.meaning, ...a4.violations')) },
  { case: 'LH-99', name: 'the attachment left out of the A4 message (allow: the table of the file has no source)', apply: editFns(['verdictSet'], (b) => b.replace('userTurns(abs, t) })', "userTurns(abs, t).replace(/<attachment[\\s\\S]*?<\\/attachment>/g, '') })")) },
  { case: 'LH-98', name: 'a turn read without its turns_sha256', apply: editFns(['userTurns'], (b) => b.replace('bytes === null || sha256(bytes) !== shas[i - 1]', 'bytes === null')) },
  // R8
  { case: 'LH-36', name: 'portedFrom row without status', apply: contractEdit((j) => { j.portedFrom.rows[0].status = ''; }) },
  { case: 'LH-36', name: 'deferred row sent to «только живой гейт»', apply: contractEdit((j) => { j.portedFrom.rows.push({ from: 'probe: deferred row (K6 ported the last real one)', status: 'deferred', piece: 'только живой гейт' }); }) },
  { case: 'LH-36', name: 'ported row without a case', apply: contractEdit((j) => { const r = j.portedFrom.rows.find((x) => x.status === 'ported'); if (!r) throw new Error('no ported row'); r.cases = []; }) },
  { case: 'LH-36', name: 'notInThisPiece row without a piece (round 1 shape)', apply: contractEdit((j) => { j.notInThisPiece.push({ what: 'вердикт по живому ответу', piece: 'только живой гейт' }); }) },
  // #116 (LH-100..LH-103, R14; were LH-97..LH-100, R13, before the merge of K9): the gate mode takes its inputs from the repository.
  { case: 'LH-100', name: 'gate mode: every scenario with a rubric, not the registry', apply: liveEdit(LIB, 'pieces.includes(i.owner)', 'typeof i.owner === \'string\'') },
  { case: 'LH-100', name: 'gate mode: the default 3 repeats, not the norm', apply: liveEdit(LIB, 'repeats: g.repeats, [GATE]: true', 'repeats: 3, [GATE]: true') },
  { case: 'LH-100', name: 'meta.gate not written', apply: liveEdit(LIB, 'gate: opts[GATE] === true,', 'gate: false,') },
  { case: 'LH-101', name: 'CLI: --gate dropped when other flags are given (a reconnaissance instead)', apply: cliShim("{ const A = process.argv; const i = A.indexOf('--gate'); if (i > 1 && A.length > 5) A.splice(i, 1); }") },
  { case: 'LH-101', name: 'lib: an input equal to the norm accepted in the gate mode', apply: liveEdit(LIB, ".filter((k) => opts[k] !== undefined);", ".filter((k) => opts[k] !== undefined && k !== 'model' && k !== 'repeats');") },
  { case: 'LH-102', name: 'gateNorm takes a numeric string or a fraction for repeats', apply: liveEdit(LIB, '!Number.isInteger(g.repeats) || g.repeats < 1', '!(Number(g.repeats) >= 1)') },
  { case: 'LH-103', name: 'gateCheck trusts meta.gate', apply: libShim("module.exports.gateCheck = (o) => { const r = orig.gateCheck(o); return o && o.meta && o.meta.gate === true ? { gate: true, reasons: [] } : r; };") },
  { case: 'LH-103', name: 'gateCheck does not compare the sha256 of the inputs', apply: liveEdit(LIB, 'else if (x.sha256 !== sha256(fs.readFileSync(file)))', 'else if (false)') },
  { case: 'LH-103', name: 'gateCheck ignores the gate registry digest', apply: liveEdit(LIB, 'if (meta.gate === true && (gp.path', 'if (false && (gp.path') },
  { case: 'LH-103', name: 'gateCheck ignores a dirty tree', apply: liveEdit(LIB, "if (meta.dirty !== false) reasons.push", 'if (false) reasons.push') },
  { case: 'LH-103', name: 'gateCheck does not compare the skill snapshot', apply: liveEdit(LIB, 'if (now !== null && snap !== now)', 'if (false)') },
  { case: 'LH-103', name: 'CLI --verdict prints the gate line for a reconnaissance', apply: liveEdit(CLI, 'console.log(check.gate ?', 'console.log(true ?') },
  { case: 'LH-103', name: 'gateCheck ignores the effort (R15)', apply: liveEdit(LIB, 'if (meta.effort !== want.effort)', 'if (false)') },
  { case: 'LH-103', name: 'gateCheck names a SET without the effort field «effort undefined»', apply: liveEdit(LIB, "meta.effort === null || meta.effort === undefined ? 'не задан'", "meta.effort === null ? 'не задан'") },
  { case: 'LH-44', name: 'no «done» asked for', apply: agentEdit("(t) => t.split('Мне в ответ напиши слово done. ').join('')") },
  { case: 'LH-102', name: 'gateNorm accepts any effort string', apply: liveEdit(LIB, "|| !EFFORTS.includes(g.effort))", "|| typeof g.effort !== 'string')") },
  { case: 'LH-100', name: 'gate mode: the effort of the norm not passed (null in meta)', apply: liveEdit(LIB, 'effort: g.effort, only: g.only', 'only: g.only') },
  { case: 'LH-101', name: 'lib: an effort equal to the norm accepted in the gate mode', apply: liveEdit(LIB, "['scenariosFile', 'routesFile', 'model', 'effort', 'only', 'repeats']", "['scenariosFile', 'routesFile', 'model', 'only', 'repeats']") },
  { case: 'LH-104', name: 'meta.json without effort', apply: liveEdit(LIB, '    model,\n    effort,\n', '    model,\n') },
  { case: 'LH-104', name: 'CLI: --effort dropped (meta.effort null)', apply: liveEdit(CLI, "    effort: opts['--effort'],\n", '') },
  { case: 'LH-104', name: 'CLI: the orchestrator is not told the effort', apply: liveEdit(CLI, 'and effort ${meta.effort}`', '`') },
];

// Control edits (#75, контрольные случаи 3 и 5): the named cases must stay GREEN.
// A new deck- scenario of another piece with a valid route needs no edit of the
// K4 contract or of scripts/live/.
const DECK_PROBE = (route, id) => scenariosEdit((list, get) => { const t = get('deck-no-target'); list.push({ ...t, id, route, ac: ['AC-1'] }); });
const CONTROLS = [
  { cases: 'LH-09,LH-27,LH-55,LH-79', name: 'deck-probe-new with route presentation, K4 contract untouched', apply: DECK_PROBE('presentation', 'deck-probe-new') },
  { cases: 'LH-09,LH-27,LH-55,LH-79', name: 'deck-neg-probe-new with route core, K4 contract untouched', apply: DECK_PROBE('core', 'deck-neg-probe-new') },
];

// Mutations owned by the golden gate (#75): the rules over deck-* and the
// scenario schema live in scripts/test-golden-regex.js; each mutation must turn
// it red with the named fragment.
const GOLDEN_MUTATIONS = [
  { name: 'a real scenario gets a field outside the schema (routee)', want: 'unknown field "routee"', apply: scenariosEdit((list, get) => { get('deck-no-target').routee = 'core'; }) },
  { name: 'the schema loses ac (8 deck- scenarios of K1)', want: 'unknown field "ac"', apply: schemaWithout('ac') },
  { name: 'the schema loses route', want: 'unknown field "route"', apply: schemaWithout('route') },
  { name: 'scenarioFieldErrors accepts everything', want: 'scenario schema', apply: (dir) => { fs.appendFileSync(path.join(dir, GOLDEN), '\nmodule.exports.scenarioFieldErrors = () => [];\n'); } },
  { name: 'deck-gamma-api-pitch-soft loses its route', want: 'deck-gamma-api-pitch-soft: deck-* scenarios name their live route', apply: scenariosEdit((list, get) => { delete get('deck-gamma-api-pitch-soft').route; }) },
  { name: 'deck-neg-speech routed as a presentation', want: 'deck-neg-speech: deck-neg-* is not a presentation', apply: scenariosEdit((list, get) => { get('deck-neg-speech').route = 'presentation'; }) },
  { name: 'deck-gamma-classic-breaks routed to core', want: 'deck-gamma-classic-breaks: a presentation scenario needs a route', apply: scenariosEdit((list, get) => { get('deck-gamma-classic-breaks').route = 'core'; }) },
  { name: 'deck-no-target with a misspelt route', want: 'deck-no-target: route "presentaton" is not a key', apply: scenariosEdit((list, get) => { get('deck-no-target').route = 'presentaton'; }) },
  { name: 'routes.json: presentation loses its presentations.md command', want: 'deck-no-target: a presentation scenario needs a route that loads references/presentations.md', apply: routesEdit((r) => { const x = r.presentation; if (!x) throw new Error('no presentation route'); x.load = x.load.filter((c) => c[1] !== 'references/presentations.md'); }) },
  { name: 'routes.json: presentation-gamma renamed', want: 'route "presentation-gamma" is not a key', apply: routesEdit((r) => { if (!r['presentation-gamma']) throw new Error('no presentation-gamma'); r['presentation-gamma-x'] = r['presentation-gamma']; delete r['presentation-gamma']; }) },
];
function runGolden(dir) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(dir, GOLDEN_TEST)], { cwd: dir, env: process.env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('error', (e) => { out += String(e); });
    child.on('close', (status) => resolve({ status, out }));
  });
}

// ---------------------------------------------------------------------------
// Refusal sites of scripts/live/*.js: every one is disabled in turn.
// ---------------------------------------------------------------------------
function refusalSites(dir) {
  const sites = [];
  const liveDir = path.join(dir, LIVE);
  const files = fs.readdirSync(liveDir).filter((n) => /\.(c|m)?js$/.test(n));
  const isComment = (text, index) => /^\s*(\/\/|\*)/.test(text.slice(text.lastIndexOf('\n', index - 1) + 1, index + 1));
  for (const name of files) {
    const rel = `${LIVE}/${name}`;
    const text = fs.readFileSync(path.join(liveDir, name), 'utf8');
    const wrappers = new Map();
    for (const m of text.matchAll(/function\s+(\w+)\s*\([^)]*\)\s*\{\s*throw\s+new\s+(?:lib\.)?LiveError\(\s*['"](LIVE_[A-Z][A-Z0-9_]*)['"]/g)) wrappers.set(m[1], m[2]);
    const add = (m, code, opener) => { if (!isComment(text, m.index)) sites.push({ rel, index: m.index, opener, code, line: text.slice(0, m.index).split('\n').length }); };
    for (const m of text.matchAll(/(?:\bthrow\s+)?\bnew\s+(?:lib\.)?LiveError\(\s*(?=['"](LIVE_[A-Z][A-Z0-9_]*)['"])/g)) add(m, m[1], m[0]);
    for (const m of text.matchAll(/(?<![\w.])fail\(\s*(?=['"](LIVE_[A-Z][A-Z0-9_]*)['"])/g)) add(m, m[1], m[0]);
    for (const [w, code] of wrappers) {
      for (const m of text.matchAll(new RegExp(`(?<![\\w.])${w}\\(`, 'g'))) {
        if (/function\s+$/.test(text.slice(Math.max(0, m.index - 12), m.index))) continue;
        add(m, code, m[0]);
      }
    }
  }
  return sites.sort((a, b) => (a.rel === b.rel ? a.index - b.index : a.rel.localeCompare(b.rel)));
}
function disableSite(dir, site) {
  const file = path.join(dir, site.rel);
  const text = fs.readFileSync(file, 'utf8');
  if (text.slice(site.index, site.index + site.opener.length) !== site.opener) throw new Error('site moved');
  fs.writeFileSync(file, `${text.slice(0, site.index)}void (${text.slice(site.index + site.opener.length)}`);
}

// ---------------------------------------------------------------------------
function copyTree(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const a = path.join(from, entry.name); const b = path.join(to, entry.name);
    if (entry.isDirectory()) copyTree(a, b);
    else if (entry.isFile()) fs.copyFileSync(a, b);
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
function runTest(dir, only) {
  const r = spawnSync(process.execPath, [path.join(dir, TEST), ...(only ? ['--only', only] : [])], { cwd: dir, encoding: 'utf8', env: process.env, timeout: 300000 });
  return { status: r.status, out: `${r.stdout || ''}${r.stderr || ''}${r.error ? String(r.error) : ''}` };
}
// The same, asynchronously: the mutations run in parallel, one sandbox copy per
// worker (#68: the proof did not fit 120 s on windows-2025, where one run of
// the test costs ~3.6x Linux).
function runTestAsync(dir, only) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(dir, TEST), ...(only ? ['--only', only] : [])], { cwd: dir, env: process.env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    const timer = setTimeout(() => { out += '\nk4: timeout after 300000ms'; child.kill('SIGKILL'); }, 300000);
    child.on('error', (e) => { out += String(e); });
    child.on('close', (status) => { clearTimeout(timer); resolve({ status, out }); });
  });
}
function failLines(out) { return out.split('\n').filter((l) => /^FAIL /.test(l)); }
function git(dir, args) {
  const r = spawnSync(gitExecutable(), ['-C', dir, '-c', 'user.name=k4', '-c', 'user.email=k4@example.invalid', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8' });
  if (r.error || r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.error || r.stderr}`);
}
// Jobs on a pool of sandboxes; results in job order.
async function pool(jobs, dirs) {
  const results = new Array(jobs.length);
  let next = 0;
  await Promise.all(dirs.map(async (dir) => { while (next < jobs.length) { const i = next++; results[i] = await jobs[i](dir); } }));
  return results;
}
const WORKERS = Math.max(1, Math.min(4, typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length));

let problems = 0;
let useSample = FORCE_SAMPLE;
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-k4-prove-'));
const sandbox = path.join(base, 'w0');
async function main() {
  copyTree(ROOT, sandbox);

  // 0. Every "fail" case has a named mutation; every mutation names a known case.
  const ids = new Set(CONTRACT.cases.map((c) => c.id));
  for (const m of MUTATIONS) if (!ids.has(m.case)) { problems++; console.log(`CONTRACT mutation "${m.name}" names unknown case ${m.case}`); }
  for (const c of CONTRACT.cases) {
    if (c.kind === 'fail' && !MUTATIONS.some((m) => m.case === c.id)) { problems++; console.log(`CONTRACT fail case ${c.id} has no mutation`); }
  }

  // 1. BEFORE
  const before = runTest(ROOT);
  if (before.status === 0) console.log(`BEFORE  ${TEST} on the tree: green`);
  else {
    if (!FORCE_SAMPLE) problems++;
    const red = failLines(before.out);
    console.log(`BEFORE  ${TEST} on the tree: RED on ${red.length} case(s) — scripts/live/ does not meet the contract:`);
    red.forEach((l) => console.log(`    ${l.slice(0, 220)}`));
    useSample = true;
  }
  if (useSample) {
    write(sandbox, LIB, SAMPLE_LIB);
    write(sandbox, CLI, SAMPLE_CLI);
    write(sandbox, WRAPPER, SAMPLE_WRAPPER);
    console.log('SAMPLE  the proof below runs on the sample implementation (test fixture), not on scripts/live/');
  }
  git(sandbox, ['init', '-q']);
  git(sandbox, ['add', '-A']);
  git(sandbox, ['commit', '-q', '-m', 'k4 sandbox']);
  const dirs = [sandbox];
  for (let k = 1; k < WORKERS; k++) { const d = path.join(base, `w${k}`); fs.cpSync(sandbox, d, { recursive: true }); dirs.push(d); }

  // 2. GREEN
  const green = runTest(sandbox);
  console.log(`${green.status === 0 ? 'GREEN ' : 'RED   '}  ${TEST} on the copy${useSample ? ' (sample)' : ''}`);
  if (green.status !== 0) { problems++; failLines(green.out).forEach((l) => console.log(`    ${l}`)); }
  console.log(`        mutations below run on ${dirs.length} sandbox cop${dirs.length === 1 ? 'y' : 'ies'} in parallel`);
  console.log('');

  // 3a. MUTATE: named mutations
  const touched = [LIVE, SCENARIOS, CONTRACT_REL, GOLDEN, 'scripts/run-golden.js', `${SKILL}/references/k4-unshipped.md`];
  const named = await pool(MUTATIONS.map((m) => async (dir) => {
    const snap = snapshot(dir, touched);
    try {
      try { m.apply(dir); } catch (error) { return { problem: true, text: `NOT APPLIED ${m.case} ${m.name}: ${error.message}` }; }
      const r = await runTestAsync(dir, m.case);
      if (r.status !== 0 && new RegExp(`^FAIL ${m.case}:`, 'm').test(r.out)) return { caught: true, text: `CAUGHT  ${m.case} ${m.name}\n    ${(r.out.match(new RegExp(`^FAIL ${m.case}:[^\\n]*`, 'm')) || [''])[0].slice(0, 200)}` };
      return { problem: true, text: [`MISSED  ${m.case} ${m.name} (exit ${r.status})`, ...r.out.split('\n').slice(0, 4).map((l) => `    ${l}`)].join('\n') };
    } finally {
      restore(dir, touched, snap);
    }
  }), dirs);
  for (const x of named) { console.log(x.text); if (x.problem) problems++; }
  console.log('');
  console.log(`${named.filter((x) => x.caught).length}/${MUTATIONS.length} named mutations caught`);
  console.log('');

  // 3b. MUTATE: every refusal site disabled in turn
  const errors = Object.keys(CONTRACT.api.errors);
  const sites = refusalSites(sandbox);
  const codesWithSite = new Set(sites.map((s) => s.code));
  for (const code of errors) if (code !== 'LIVE_ERROR' && !codesWithSite.has(code)) { problems++; console.log(`BRANCH  api.errors ${code} has no refusal site in ${LIVE}/`); }
  const branches = await pool(sites.map((site) => async (dir) => {
    const label = `${site.rel}:${site.line} ${site.opener.trim()}'${site.code}'`;
    const cases = CONTRACT.cases.filter((c) => c.code === site.code).map((c) => c.id);
    if (!errors.includes(site.code) || !cases.length) return { problem: true, text: `UNMATCHED ${label}: ${site.code} has no fail case in the contract` };
    const snap = snapshot(dir, [LIVE]);
    try {
      disableSite(dir, site);
      const r = await runTestAsync(dir, cases.join(','));
      const red = failLines(r.out).filter((l) => cases.some((id) => l.startsWith(`FAIL ${id}:`)));
      if (r.status !== 0 && red.length) return { caught: true, text: `CAUGHT  branch ${label} -> ${red.map((l) => l.split(':')[0].slice(5)).join(', ')}` };
      return { problem: true, text: `MISSED  branch ${label}: cases ${cases.join(', ')} stay green` };
    } catch (error) {
      return { problem: true, text: `NOT APPLIED branch ${label}: ${error.message}` };
    } finally {
      restore(dir, [LIVE], snap);
    }
  }), dirs);
  for (const x of branches) { console.log(x.text); if (x.problem) problems++; }
  console.log('');
  console.log(`${branches.filter((x) => x.caught).length}/${sites.length} disabled refusal branches caught`);
  console.log('');

  // 4. CONTROLS: edits that must leave the named cases green (#75).
  const controls = await pool(CONTROLS.map((c) => async (dir) => {
    const snap = snapshot(dir, touched);
    try {
      try { c.apply(dir); } catch (error) { return { problem: true, text: `NOT APPLIED control ${c.name}: ${error.message}` }; }
      const r = await runTestAsync(dir, c.cases);
      if (r.status === 0) return { text: `GREEN   control ${c.name} (${c.cases})` };
      return { problem: true, text: [`RED     control ${c.name}: a contract or scripts/live edit would be needed`, ...failLines(r.out).map((l) => `    ${l.slice(0, 200)}`)].join('\n') };
    } finally {
      restore(dir, touched, snap);
    }
  }), dirs);
  for (const x of controls) { console.log(x.text); if (x.problem) problems++; }
  console.log('');

  // 5. GOLDEN: the rules over deck-* and the schema bite in their owner's gate.
  const gbase = await runGolden(sandbox);
  if (gbase.status === 0) console.log(`GREEN   ${GOLDEN_TEST} on the copy`);
  else { problems++; console.log(`RED     ${GOLDEN_TEST} on the copy:`); gbase.out.split('\n').filter((l) => /^FAIL/.test(l)).slice(0, 6).forEach((l) => console.log(`    ${l.slice(0, 200)}`)); }
  const golden = await pool(GOLDEN_MUTATIONS.map((m) => async (dir) => {
    const snap = snapshot(dir, touched);
    try {
      try { m.apply(dir); } catch (error) { return { problem: true, text: `NOT APPLIED golden ${m.name}: ${error.message}` }; }
      const r = await runGolden(dir);
      if (r.status !== 0 && r.out.includes(m.want)) return { caught: true, text: `CAUGHT  golden ${m.name}` };
      return { problem: true, text: `MISSED  golden ${m.name} (exit ${r.status}, wanted «${m.want}»): ${r.out.trim().split('\n')[0].slice(0, 200)}` };
    } finally {
      restore(dir, touched, snap);
    }
  }), dirs);
  for (const x of golden) { console.log(x.text); if (x.problem) problems++; }
  console.log('');
  console.log(`${golden.filter((x) => x.caught).length}/${GOLDEN_MUTATIONS.length} golden-gate mutations caught`);
}

main().catch((error) => { problems++; console.log(`ERROR   ${error && error.stack ? error.stack : error}`); }).finally(() => {
  fs.rmSync(base, { recursive: true, force: true });
  if (problems) { console.error(`FAIL: ${problems} problem(s) in the K4 live-harness proof`); process.exit(1); }
  console.log(useSample ? 'OK: K4 live-harness tests bite (on the sample implementation)' : 'OK: K4 live-harness tests bite, and scripts/live/ matches the contract');
});
