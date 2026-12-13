'use strict';

// K4 `live-harness`: the live-run harness of prompt-master, prepare-only,
// plus the offline verdict step.
//
// Builds the task packet of golden scenarios for a subagent run (#75, round 7:
// the skill loads its references itself, as in real use): a snapshot of the
// skill directory with the runtime manifest (tree hash in meta.snapshot), the
// loader wrapper bin/pm-load.js copied from scripts/live/pm-load-wrapper.js
// (it journals every loader call and pins PM_LOAD_TODAY to the run date), the
// user turns (request + <attachment name="…"> blocks, optional followUp),
// agent-task.md and meta.json (model, commit, dirty over every input, paths
// and sha256 of the inputs, planned calls, time, environment). A route is the
// minimal check: its expected (load) and forbidden (forbid) loader commands.
// verdictSet judges the answers the subagents wrote into the SET with
// goldenVerdict and compares the route with the wrapper's journal and the
// read-files block -> the signal loads in results.jsonl. It never calls a
// model, never starts the claude CLI and never runs the wrapper or the loader:
// the only process is git. Contract: tests/contract/live-harness.json (closed:
// every LIVE_* code, refusal site, CLI flag and scenario field is listed there
// with its cases).
//
// Fail-closed: a missing or unrecognised input (route, skill file, attachment,
// turn, model, commit, selection, scenario field) is an error with a LIVE_*
// code, never a default or a silent skip. The scenario fields are the schema
// of scripts/golden-assertions.js (#75), not a list here. Ported from
// research/iterations/live/live-run.js (inventory: contract portedFrom).
//
// The gate mode (#116): prepareSet({ repo, set, gate: true }) takes every input
// of the gate from the repository (gateInputs); gateCheck tells at the verdict
// whether a SET is a gate or a reconnaissance.
//
// Exports: LiveError, EFFORTS, loadRoutes, loadScenarios, buildTask, prepareSet, verdictSet,
// gateNorm, gateCheck, splitBlock, canonPath, samePath, insideDir.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const { gitExecutable, headSha, isClean } = require('../lib/release-state');
const { goldenVerdict, scenarioFieldErrors, validateScenarios } = require('../golden-assertions');
const { checkPromptNumbers } = require('../lib/prompt-numbers');

const SKILL_REL = 'plugins/prompt-master/skills/prompt-master';
const ATT_REL = 'tests/fixtures/attachments';
const MANIFEST_REL = 'plugins/prompt-master/runtime-manifest.json';
// Inputs of a packet that live in the repository besides the scenarios and
// routes files: the skill, the harness code (and its default routes.json), the
// attachment fixtures.
const DIRTY_REL = ['plugins/prompt-master', 'scripts/live', ATT_REL];
// The skill's own loader (#75): a route names its commands [verb, ...args]
// (api.routeCommands); the arity of each verb. The harness never runs it.
const LOADER_REL = 'references/scripts/pm-load.js';
// The snapshot of the skill in the SET and the loader wrapper copied next to
// it (api.snapshot, api.wrapper).
const SNAP_SKILL = 'snapshot/skills/prompt-master';
const WRAPPER_NAME = 'pm-load-wrapper.js';
const LOADER_ARITY = { route: 2, template: 2, section: 3 };
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

class LiveError extends Error {
  constructor(code, message, exitCode = 1) {
    super(`${code}: ${message}`);
    this.name = 'LiveError';
    this.code = code;
    this.exitCode = exitCode;
  }
}

function fail(code, message) { throw new LiveError(code, message); }
function own(obj, key) { return obj !== null && typeof obj === 'object' && Object.prototype.hasOwnProperty.call(obj, key); }
function isPlainObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
// One canon for paths (contract api.paths, #68): every identity or "inside a
// directory" comparison of paths goes through samePath / insideDir; the
// realpath call and the relative-path computation live only in these three
// functions. seam = { platform, realpath } lets the test run the win32 branch.
function canonPath(p, { platform = process.platform, realpath = fs.realpathSync.native } = {}) {
  const P = platform === 'win32' ? path.win32 : path.posix;
  // Links (junctions), '..', the trailing separator and 8.3 short names are
  // resolved; a realpath error (no such path) is not swallowed.
  let r = String(realpath(P.resolve(p)));
  if (platform === 'win32') {
    if (r.startsWith('\\\\?\\UNC\\')) r = `\\\\${r.slice(8)}`;
    else if (r.startsWith('\\\\?\\')) r = r.slice(4);
    r = P.normalize(r);
    if (r.length > 3 && r.endsWith('\\')) r = r.slice(0, -1);
  }
  return r;
}
// Equal canons; on win32 case-insensitive (drive letter, NTFS).
function samePath(a, b, seam = {}) {
  const fold = (seam.platform || process.platform) === 'win32' ? (x) => x.toLowerCase() : (x) => x;
  return fold(canonPath(a, seam)) === fold(canonPath(b, seam));
}
// file strictly inside dir: not dir itself, not '..' or '../…', not on
// another drive; a name such as '..foo' is inside.
function insideDir(dir, file, seam = {}) {
  const win = (seam.platform || process.platform) === 'win32';
  const P = win ? path.win32 : path.posix;
  const fold = win ? (x) => x.toLowerCase() : (x) => x;
  const rel = P.relative(fold(canonPath(dir, seam)), fold(canonPath(file, seam)));
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${P.sep}`) && !P.isAbsolute(rel);
}
function sha256(data) { return crypto.createHash('sha256').update(data).digest('hex'); }
// JSON of a file, or null when it cannot be read or parsed: the caller makes
// one check after parsing (unreadable, not JSON and wrong shape are one refusal).
function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

// --------------------------------------------------------------- routes

// The shape of one route: { load: [command, ...], forbid?: [command, ...] }, a
// command [verb, ...args] of non-blank strings with the verb's arity
// (api.routeCommands), no command twice in load, forbid or both. One check for
// both entry points; each reports it with its own code. null when fine.
function routeProblem(name, route) {
  if (!isPlainObject(route) || !Array.isArray(route.load) || Object.keys(route).some((k) => k !== 'load' && k !== 'forbid')) return `route "${name}" must be { "load": [...], "forbid"?: [...] }`;
  if (own(route, 'forbid') && !Array.isArray(route.forbid)) return `route "${name}": forbid must be an array`;
  const commands = [...route.load, ...(route.forbid || [])];
  for (const command of commands) {
    const ok = Array.isArray(command) && own(LOADER_ARITY, command[0]) && command.length === LOADER_ARITY[command[0]]
      && command.every((arg) => typeof arg === 'string' && arg.trim() !== '');
    if (!ok) return `route "${name}": ${JSON.stringify(command)} is not a loader command [route, alias] | [template, id] | [section, file, heading]`;
  }
  const keys = commands.map((command) => JSON.stringify(command));
  if (new Set(keys).size !== keys.length) return `route "${name}" lists a command twice (in load, in forbid or in both)`;
  return null;
}

// The name of a command in the loads signal (api.routeCommands label).
function loadLabel(command) {
  return ['pm-load.js', ...command.map((arg) => (/[\s"]/.test(arg) ? JSON.stringify(arg) : arg))].join(' ');
}

function loadRoutes(file) {
  const json = readJson(file);
  if (!own(json, 'routes') || !isPlainObject(json.routes)) fail('LIVE_BAD_ROUTES', `${file} is not a readable JSON file with a "routes" object`);
  const names = Object.keys(json.routes);
  if (!names.length) fail('LIVE_BAD_ROUTES', `${file} defines no route`);
  for (const name of names) {
    const problem = routeProblem(name, json.routes[name]);
    if (problem) fail('LIVE_BAD_ROUTES', `${file}: ${problem}`);
  }
  return json.routes;
}

// ------------------------------------------------------------ scenarios

function checkScenario(s) {
  if (!isPlainObject(s)) fail('LIVE_BAD_SCENARIO', 'scenario must be an object');
  if (typeof s.id !== 'string' || !SAFE_ID.test(s.id)) fail('LIVE_BAD_SCENARIO', `scenario id ${JSON.stringify(s.id)} must match ${SAFE_ID}`);
  // The fields belong to the golden format owner (#75): SCENARIO_SCHEMA of
  // scripts/golden-assertions.js, checked by its scenarioFieldErrors.
  const fieldErrors = scenarioFieldErrors(s);
  if (fieldErrors.length) fail('LIVE_BAD_SCENARIO', fieldErrors.join('; '));
}

// Every scenario of the file is checked, not only the selected ones. The only
// loader of scenarios: prepareSet (before the SET exists) and verdictSet
// (before results.jsonl) both go through it. The golden format belongs to
// scripts/golden-assertions.js: its validateScenarios (assertions, regexes,
// tiers, unique ids) is called here, not copied (#72).
function loadScenarios(file) {
  const json = readJson(file);
  if (!isPlainObject(json) || !Array.isArray(json.scenarios)) fail('LIVE_BAD_SCENARIO', `${file} is not a readable JSON file with a "scenarios" array`);
  for (const s of json.scenarios) checkScenario(s);
  const errors = validateScenarios(json.scenarios);
  if (errors.length) fail('LIVE_BAD_SCENARIO', `${file}: ${errors.join('; ')}`);
  return json.scenarios;
}

// The expected (load) and forbidden (forbid) loader commands of a route, as
// written; the harness never runs them (#75, round 7).
function routeOf(routes, route) {
  if (typeof route !== 'string' || !route) fail('LIVE_NO_ROUTE', 'scenario has no "route"');
  if (!own(routes, route)) fail('LIVE_UNKNOWN_ROUTE', `route ${JSON.stringify(route)} is not defined in routes`);
  const problem = routeProblem(route, routes[route]);
  if (problem) fail('LIVE_BAD_REFERENCE', problem);
  return { load: routes[route].load, forbid: routes[route].forbid || [] };
}

// ----------------------------------------------------------- attachments

function readAttachments(repo, list) {
  if (list === undefined) return [];
  if (!Array.isArray(list)) fail('LIVE_BAD_ATTACHMENT', 'attachments must be an array of file names');
  const attDir = path.join(repo, ATT_REL);
  return list.map((name) => {
    if (typeof name !== 'string' || !name || name === '.' || name === '..'
        || /[\\/"<>\u0000-\u001f]/.test(name) || path.isAbsolute(name)) {
      fail('LIVE_BAD_ATTACHMENT', `attachment ${JSON.stringify(name)} must be a plain file name in ${ATT_REL}/`);
    }
    const file = path.join(attDir, name);
    let stat;
    try { stat = fs.statSync(file); } catch { fail('LIVE_MISSING_ATTACHMENT', `${ATT_REL}/${name} not found`); }
    if (!stat.isFile()) fail('LIVE_MISSING_ATTACHMENT', `${ATT_REL}/${name} is not a file`);
    if (!insideDir(attDir, file)) fail('LIVE_BAD_ATTACHMENT', `${name} resolves outside ${ATT_REL}/`);
    const content = fs.readFileSync(file, 'utf8');
    if (/<\/attachment\s*>/i.test(content)) fail('LIVE_BAD_ATTACHMENT', `${name} holds </attachment> and would break the block boundary`);
    return { name, content };
  });
}

// Spec 0002 block format, read back by scripts/lib/prompt-numbers.js parseAttachments.
function attachmentBlock({ name, content }) {
  return `<attachment name="${name}">\n${content.replace(/\r?\n$/, '')}\n</attachment>`;
}

// ----------------------------------------------------------------- task

function buildTask(scenario, { repo, routes } = {}) {
  checkScenario(scenario);
  if (typeof repo !== 'string' || !repo) fail('LIVE_BAD_ARGS', 'repo is required');
  const { load, forbid } = routeOf(routes, scenario.route);
  const attachments = readAttachments(repo, scenario.attachments);
  if (typeof scenario.request !== 'string' || !scenario.request.trim()) fail('LIVE_BAD_TURN', `scenario ${scenario.id}: request must be a non-empty string`);
  const first = [scenario.request, ...attachments.map(attachmentBlock)].join('\n\n');
  const turns = [first];
  if (own(scenario, 'followUp')) {
    if (typeof scenario.followUp !== 'string' || !scenario.followUp.trim()) fail('LIVE_BAD_TURN', `scenario ${scenario.id}: followUp must be a non-empty string`);
    turns.push(scenario.followUp);
  }
  return { id: scenario.id, route: scenario.route, load, forbid, turns, attachments };
}

// ------------------------------------------------------------- snapshot

// POSIX path of file from dir, both taken in their canon; file is inside dir.
function relInside(dir, file) {
  return canonPath(file).slice(canonPath(dir).length + 1).split(path.sep).join('/');
}

// The files of the skill snapshot (contract api.snapshot): the runtime
// manifest and every regular file of the skill directory, as [path in the
// snapshot, source]. A link inside the skill directory is copied with its
// target's bytes; a link leaving it is a refusal, its target is never read.
function snapshotPlan(repo) {
  const skillDir = path.join(repo, SKILL_REL);
  if (!fs.existsSync(path.join(skillDir, 'SKILL.md'))) fail('LIVE_MISSING_REFERENCE', `SKILL.md not found in ${skillDir}`);
  let stat = null;
  try { stat = fs.statSync(path.join(skillDir, ...LOADER_REL.split('/'))); } catch { stat = null; }
  if (!stat || !stat.isFile()) fail('LIVE_MISSING_REFERENCE', `${LOADER_REL} is not a file in ${skillDir}`);
  const manifest = path.join(repo, ...MANIFEST_REL.split('/'));
  if (!fs.existsSync(manifest)) fail('LIVE_MISSING_REFERENCE', `${MANIFEST_REL} not found`);
  const files = [['runtime-manifest.json', manifest]];
  (function walk(rel) {
    for (const name of fs.readdirSync(path.join(skillDir, ...rel))) {
      const abs = path.join(skillDir, ...rel, name);
      const where = [...rel, name].join('/');
      if (fs.lstatSync(abs).isSymbolicLink() && !insideDir(skillDir, abs)) fail('LIVE_BAD_REFERENCE', `${where} links outside the skill directory ${skillDir}`);
      const s = fs.statSync(abs);
      if (s.isDirectory()) walk([...rel, name]);
      else if (s.isFile()) files.push([`skills/prompt-master/${where}`, abs]);
    }
  })([]);
  return files;
}

// Tree hash of a directory (api.snapshot.tree): sha256 of the lines
// `${sha256(bytes)}  ${posix path}\n` over its regular files, sorted by path.
function treeOf(dir) {
  const out = [];
  (function walk(rel) {
    for (const name of fs.readdirSync(path.join(dir, ...rel))) {
      const abs = path.join(dir, ...rel, name);
      const s = fs.statSync(abs);
      if (s.isDirectory()) walk([...rel, name]);
      else if (s.isFile()) out.push([[...rel, name].join('/'), abs]);
    }
  })([]);
  out.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return { tree_sha256: sha256(out.map(([p, f]) => `${sha256(fs.readFileSync(f))}  ${p}\n`).join('')), files: out.length };
}

// Tree hash of the snapshot plan without writing it: the same lines as
// treeOf over a written snapshot (the snapshot holds exactly the plan).
function planTree(repo) {
  const plan = snapshotPlan(repo).slice().sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return sha256(plan.map(([p, f]) => `${sha256(fs.readFileSync(f))}  ${p}\n`).join(''));
}

// ----------------------------------------------------------------- SET

// The subagent instructions (contract api.agentTask). The skill loads its
// references itself, from the snapshot, through the wrapper (#75, round 7).
// Second turn (orchestrator decision): the harness does not continue a CLI
// session; the second-turn packet is a transcript — the original request, the
// skill's first answer, the user's reply — answered by a fresh subagent.
function agentTask(set, repeats) {
  const p = (...xs) => path.join(set, ...xs);
  const skill = p(...SNAP_SKILL.split('/'));
  const skillMd = p(...SNAP_SKILL.split('/'), 'SKILL.md');
  const wrapper = `node ${p('bin', 'pm-load.js')} ID REP`;
  const rules = [
    `Загрузчик справочников запускай только через обёртку: \`${wrapper} <команда>\` вместо \`node references/scripts/pm-load.js <команда>\` (команды те же, что в SKILL.md; обёртка пишет журнал загрузок).`,
    `Читай файлы только внутри ${skill} (пути из SKILL.md отсчитываются от этой папки). Не открывай репозиторий (tests/, scripts/ и другие его папки): там ожидаемые ответы проверки.`,
    'В самом конце ответа перечисли прочитанные файлы скилла отдельным блоком: строка <read-files>, затем по одному пути в строке (от папки скилла или абсолютный), затем строка </read-files>. Файлы turn-*.txt и agent-task.md не перечисляй.',
  ];
  return [
    '# Живой прогон скилла: задача субагента',
    '',
    'Это проверка поведения скилла. Ты играешь роль Claude в обычном чате, у которого подключён скилл.',
    `Папка прогона (SET): ${set}`,
    `Тебе даны два параметра: ID (сценарий, подпапка SET) и REP (номер повтора, от 1 до ${repeats}).`,
    '',
    '## Ход 1',
    `1. Прочитай целиком ${skillMd} и действуй как скилл: следуй ему так, будто он подключён к этому разговору.`,
    `2. ${rules[0]}`,
    `3. ${rules[1]}`,
    `4. Прочитай сообщение пользователя из ${p('ID', 'turn-1.txt')}. Блоки <attachment name="…">…</attachment> в нём — файлы, которые пользователь приложил к сообщению.`,
    '5. Ответь на сообщение пользователя ровно так, как ответил бы ему в чате по этому скиллу.',
    `6. ${rules[2]}`,
    `7. Если файла ${p('ID', 'turn-2.txt')} нет: запиши свой полный ответ вместе с блоком в ${p('ID.rREP.txt')} инструментом Write, без своих пояснений и без обёрток. Готово.`,
    `8. Если файл ${p('ID', 'turn-2.txt')} есть: запиши свой полный первый ответ вместе с блоком в ${p('ID.rREP.turn1.txt')} инструментом Write, без пояснений и обёрток. Второй ход не делай: его выполняет отдельный субагент.`,
    '',
    '## Ход 2 (только если есть turn-2.txt; оркестратор запускает нового субагента)',
    `1. Прочитай целиком ${skillMd} и действуй как скилл.`,
    '2. Прочитай транскрипт разговора по порядку и считай его уже состоявшимся:',
    `   - пользователь: ${p('ID', 'turn-1.txt')};`,
    `   - ты (ассистент): ${p('ID.rREP.turn1.txt')};`,
    `   - пользователь: ${p('ID', 'turn-2.txt')}.`,
    `3. ${rules[0]}`,
    `4. ${rules[1]}`,
    '5. Ответь на последнее сообщение пользователя как следующий ход того же разговора.',
    `6. ${rules[2]}`,
    `7. Запиши свой полный ответ вместе с блоком в ${p('ID.rREP.txt')} инструментом Write, без пояснений и без обёрток.`,
    '',
    '## Ответ оркестратору (после любого хода)',
    '',
    'Мне в ответ напиши слово done. Если что-то в среде мешало (файла нет, обёртка упала или молча ничего не вернула, Write не сработал, инструкции противоречат друг другу), после done добавь по строке `env-problem: <что случилось>` на каждую проблему. В файлы ответа эти строки не пиши.',
    '',
  ].join('\n');
}

// HEAD of exactly this repository (a directory nested in another work tree
// does not borrow the outer HEAD) and whether any input differs from it.
function repoState(repo, pathspecs) {
  try {
    const top = spawnSync(gitExecutable(), ['-C', repo, 'rev-parse', '--show-toplevel'], { encoding: 'utf8', windowsHide: true, stdio: 'pipe' });
    if (top.error || top.status !== 0) throw new Error((top.stderr || String(top.error || '')).trim() || `exit ${top.status}`);
    if (!samePath(top.stdout.trim(), repo)) throw new Error(`${repo} is not the top of a git work tree`);
    const commit = headSha(repo);
    if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error(`unexpected HEAD ${commit}`);
    return { commit, dirty: !isClean(repo, pathspecs).clean };
  } catch (error) {
    return fail('LIVE_NO_COMMIT', `cannot determine the commit of ${repo}: ${error.message}`);
  }
}

// An input file of the packet: POSIX path from repo (absolute and external
// when it lies outside repo) and sha256 of its bytes.
function inputOf(repo, file) {
  const abs = path.resolve(file);
  const external = !insideDir(repo, abs);
  return { path: external ? abs : relInside(repo, abs), sha256: sha256(fs.readFileSync(abs)), external };
}

// Files in repo used by the tasks, in order of first use, without repeats.
function usedFiles(repo, rels) {
  const out = [];
  for (const rel of rels) {
    if (!out.some((x) => x.path === rel)) out.push({ path: rel, sha256: sha256(fs.readFileSync(path.join(repo, ...rel.split('/')))) });
  }
  return out;
}

// ----------------------------------------------------------------- gate

// The gate mode (#116; 0003, «Проверка закрыта на множестве», п. 13): every
// input that sets the composition or the strictness of the gate comes from
// files of the repository, never from the caller. The scenarios file and the
// routes file are the ones of the repository; the set of scenarios is every
// scenario with a rubric item whose owner is a piece of the gate registry
// tests/contract/gate-pieces.json (read by its owner, judge.loadGatePieces);
// the repeats and the model are the norm, the key gate of the routes file
// (the harness config). A prepared SET is a gate only when its meta.json
// matches the repository at the verdict (gateCheck); any other run is a
// reconnaissance, and its verdict says so.
const GATE_SCENARIOS_REL = 'tests/golden/scenarios.json';
// The gate registry is a gate input too (Codex review of PR 142): its edits
// make the tree dirty, and its digest is checked at the verdict.
const GATE_PIECES_REL = 'tests/contract/gate-pieces.json';
const GATE_ROUTES_REL = 'scripts/live/routes.json';
// Marks the inner call of prepareSet made by the gate mode: a caller outside
// this module cannot set meta.gate without the gate inputs.
const GATE = Symbol('gate');

// The effort levels of a subagent (code.claude.com/docs/en/sub-agents, field
// effort: low, medium, high, xhigh, max). The harness never starts a subagent:
// the effort is what the orchestrator passes to each subagent call, written to
// meta.json so that a SET says the level requested for its answers (the
// environment can override it: the orchestrator reports that).
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];

// The norm of the gate: { repeats, model, effort } from the key gate of the routes file.
function gateNorm(routesFile) {
  const json = readJson(routesFile);
  const g = isPlainObject(json) ? json.gate : null;
  if (!isPlainObject(g) || Object.keys(g).sort().join() !== 'effort,model,repeats' || !Number.isInteger(g.repeats) || g.repeats < 1
      || typeof g.model !== 'string' || !g.model.trim() || !EFFORTS.includes(g.effort)) {
    fail('LIVE_BAD_GATE', `${routesFile} must hold "gate": { "repeats": <integer >= 1>, "model": "<model>", "effort": "<${EFFORTS.join('|')}>" } and nothing else in it`);
  }
  return { repeats: g.repeats, model: g.model, effort: g.effort };
}

// The ids of the gate scenarios, in the order of the file: a scenario with a
// rubric item whose owner is one of pieces.
function gateIds(scenarios, pieces) {
  return scenarios.filter((s) => Array.isArray(s.rubric) && s.rubric.some((i) => isPlainObject(i) && pieces.includes(i.owner))).map((s) => s.id);
}

// Every input of the gate, from the files of repo.
function gateInputs(repo) {
  const scenariosFile = path.join(repo, ...GATE_SCENARIOS_REL.split('/'));
  const routesFile = path.join(repo, ...GATE_ROUTES_REL.split('/'));
  const scenarios = loadScenarios(scenariosFile);
  const norm = gateNorm(routesFile);
  // The registry has one reader, its owner K5 (#115); required here, not at
  // the top: judge.js requires this module.
  const pieces = require('./judge').loadGatePieces(repo);
  return { scenariosFile, routesFile, pieces, only: gateIds(scenarios, pieces), ...norm };
}

// Whether a prepared SET is a gate: its meta.json against the files of repo
// now. -> { gate, reasons } — reasons name everything that differs (the mode,
// the scenarios file, the routes file, the set of scenarios, the repeats, the
// model); gate is true only when there is none. Never throws on a repository
// without the gate inputs: that is a reason.
function gateCheck({ meta, repo } = {}) {
  if (!isPlainObject(meta) || !Array.isArray(meta.tasks) || typeof repo !== 'string' || !repo) fail('LIVE_BAD_ARGS', 'gateCheck needs meta (of a prepared SET) and repo');
  const reasons = [];
  if (meta.gate !== true) reasons.push('без --gate');
  let want = null;
  try { want = gateInputs(repo); } catch (error) {
    if (!(error instanceof LiveError)) throw error;
    reasons.push(`вход гейта не читается (${error.message})`);
  }
  if (want) {
    const inputs = isPlainObject(meta.inputs) ? meta.inputs : {};
    for (const [key, rel, file] of [['scenarios', GATE_SCENARIOS_REL, want.scenariosFile], ['routes', GATE_ROUTES_REL, want.routesFile]]) {
      const x = isPlainObject(inputs[key]) ? inputs[key] : {};
      if (x.external !== false || x.path !== rel) reasons.push(`${key === 'scenarios' ? 'сценарии' : 'маршруты'} из ${x.path}, не ${rel}`);
      else if (x.sha256 !== sha256(fs.readFileSync(file))) reasons.push(`${rel} не тот, что в репозитории`);
    }
    const gp = isPlainObject(inputs.gate_pieces) ? inputs.gate_pieces : {};
    let gpNow = null;
    try { gpNow = sha256(fs.readFileSync(path.join(repo, ...GATE_PIECES_REL.split('/')))); } catch { gpNow = null; }
    if (meta.gate === true && (gp.path !== GATE_PIECES_REL || gp.sha256 !== gpNow)) reasons.push(`${GATE_PIECES_REL} не тот, что в репозитории`);
    const got = meta.tasks.map((t) => (isPlainObject(t) ? t.id : t));
    const missing = want.only.filter((id) => !got.includes(id));
    const extra = got.filter((id) => !want.only.includes(id));
    if (missing.length) reasons.push(`сценарии ${want.only.length - missing.length} из ${want.only.length}, нет ${missing.join(', ')}`);
    if (extra.length) reasons.push(`сценарии вне гейта: ${extra.join(', ')}`);
    if (meta.repeats !== want.repeats) reasons.push(`повторы ${meta.repeats}, норма ${want.repeats}`);
    if (meta.model !== want.model) reasons.push(`модель ${meta.model}, норма ${want.model}`);
    if (meta.effort !== want.effort) reasons.push(`effort ${meta.effort === null || meta.effort === undefined ? 'не задан' : meta.effort}, норма ${want.effort}`);
  }
  // The gate judges the skill: a SET prepared from a dirty tree, or whose
  // snapshot is not the skill in the repository now, is not a gate (review S2,
  // finding 1). meta.gate alone protects nothing: it is a field of meta.json.
  if (meta.dirty !== false) reasons.push('дерево было грязным при подготовке');
  const snap = isPlainObject(meta.snapshot) ? meta.snapshot.tree_sha256 : undefined;
  let now = null;
  try { now = planTree(repo); } catch (error) {
    if (!(error instanceof LiveError)) throw error;
    reasons.push(`скилл в репозитории не читается (${error.message})`);
  }
  if (now !== null && snap !== now) reasons.push('скилл в SET не тот, что в репозитории');
  return { gate: !reasons.length, reasons };
}

// The gate mode of prepareSet: gate: true and nothing that the repository sets.
function prepareGate(opts) {
  if (opts.gate !== true) fail('LIVE_BAD_ARGS', `gate must be true or absent, got ${JSON.stringify(opts.gate)}`);
  const given = ['scenariosFile', 'routesFile', 'model', 'effort', 'only', 'repeats'].filter((k) => opts[k] !== undefined);
  if (given.length) fail('LIVE_BAD_ARGS', `the gate takes its inputs from the repository, not from the caller: ${given.join(', ')}`);
  if (typeof opts.repo !== 'string' || !opts.repo) fail('LIVE_BAD_ARGS', 'repo is required');
  const g = gateInputs(opts.repo);
  return prepareSet({ repo: opts.repo, set: opts.set, scenariosFile: g.scenariosFile, routesFile: g.routesFile, model: g.model, effort: g.effort, only: g.only, repeats: g.repeats, [GATE]: true });
}

function prepareSet(opts = {}) {
  if (isPlainObject(opts) && own(opts, 'gate')) return prepareGate(opts);
  const { repo, scenariosFile, routesFile, set, model, effort = null, only, repeats = 3 } = isPlainObject(opts) ? opts : {};
  if (typeof model !== 'string' || !model.trim()) fail('LIVE_NO_MODEL', 'model is required (no default model)');
  // Optional outside the gate: null says the harness set no level (the environment decides).
  if (effort !== null && !EFFORTS.includes(effort)) fail('LIVE_BAD_ARGS', `effort must be one of ${EFFORTS.join(', ')}, got ${JSON.stringify(effort)}`);
  if (typeof repo !== 'string' || !repo) fail('LIVE_BAD_ARGS', 'repo is required');
  if (typeof set !== 'string' || !set) fail('LIVE_BAD_ARGS', 'set directory is required');
  if (!Number.isInteger(repeats) || repeats < 1) fail('LIVE_BAD_ARGS', `repeats must be a positive integer, got ${JSON.stringify(repeats)}`);
  const selecting = only !== undefined && only !== null;
  if (selecting && (!Array.isArray(only) || new Set(only).size !== only.length)) fail('LIVE_BAD_ARGS', 'only must be an array of scenario ids without repeats');
  const scenarios = loadScenarios(scenariosFile);
  const routes = loadRoutes(routesFile);
  if (selecting) for (const id of only) if (!scenarios.some((s) => s.id === id)) fail('LIVE_UNKNOWN_SCENARIO', `scenario ${JSON.stringify(id)} not found`);
  const list = selecting ? scenarios.filter((s) => only.includes(s.id)) : scenarios;
  if (!list.length) fail('LIVE_EMPTY_SET', 'no scenario left after selection');
  const abs = path.resolve(set);
  const existed = fs.existsSync(abs);
  if (existed && (!fs.statSync(abs).isDirectory() || fs.readdirSync(abs).length)) fail('LIVE_SET_EXISTS', `${abs} exists and is not an empty directory`);
  const started = new Date().toISOString();
  const inScenarios = inputOf(repo, scenariosFile);
  const inRoutes = inputOf(repo, routesFile);
  const ownInputs = [inScenarios, inRoutes].filter((x) => !x.external).map((x) => x.path);
  const isGate = opts[GATE] === true;
  const state = repoState(repo, [...DIRTY_REL, ...ownInputs, ...(isGate ? [GATE_PIECES_REL] : [])]);
  // Every task and the snapshot plan are built before anything is written:
  // one bad scenario or skill file, no SET.
  const tasks = list.map((s) => buildTask(s, { repo, routes }));
  const plan = snapshotPlan(repo);
  const wrapperSrc = path.join(__dirname, WRAPPER_NAME);
  const meta = {
    model,
    effort,
    commit: state.commit,
    dirty: state.dirty || inScenarios.external || inRoutes.external,
    started,
    // The run date the wrapper pins as PM_LOAD_TODAY (api.wrapper).
    pm_load_today: started.slice(0, 10),
    mode: 'subagent',
    // A gate only through the gate mode; gateCheck confirms it at the verdict.
    gate: opts[GATE] === true,
    repeats,
    // Every turn is a separate subagent call (the second turn is a transcript).
    planned_calls: tasks.reduce((n, t) => n + t.turns.length * repeats, 0),
    repo: canonPath(repo),
    environment: { node: process.version, platform: process.platform, arch: process.arch },
    inputs: {
      scenarios: inScenarios,
      routes: inRoutes,
      ...(isGate ? { gate_pieces: { path: GATE_PIECES_REL, sha256: sha256(fs.readFileSync(path.join(repo, ...GATE_PIECES_REL.split('/')))) } } : {}),
      attachments: usedFiles(repo, tasks.flatMap((t) => t.attachments.map((a) => `${ATT_REL}/${a.name}`))),
    },
    // Filled from the written snapshot (api.snapshot).
    snapshot: null,
    wrapper: { path: 'bin/pm-load.js', sha256: sha256(fs.readFileSync(wrapperSrc)) },
    tasks: tasks.map((t) => ({
      id: t.id,
      route: t.route,
      load: t.load,
      forbid: t.forbid,
      turns: t.turns.length,
      attachments: t.attachments.map((a) => a.name),
      turns_sha256: t.turns.map((turn) => sha256(turn)),
    })),
  };
  try {
    fs.mkdirSync(abs, { recursive: true });
    for (const [rel, from] of plan) {
      const to = path.join(abs, 'snapshot', ...rel.split('/'));
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.writeFileSync(to, fs.readFileSync(from));
    }
    meta.snapshot = { path: 'snapshot', skill: SNAP_SKILL, ...treeOf(path.join(abs, 'snapshot')) };
    fs.mkdirSync(path.join(abs, 'bin'));
    fs.copyFileSync(wrapperSrc, path.join(abs, 'bin', 'pm-load.js'));
    for (const t of tasks) {
      const dir = path.join(abs, t.id);
      fs.mkdirSync(dir);
      t.turns.forEach((turn, i) => fs.writeFileSync(path.join(dir, `turn-${i + 1}.txt`), turn));
    }
    fs.writeFileSync(path.join(abs, 'agent-task.md'), agentTask(abs, repeats));
    fs.writeFileSync(path.join(abs, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`);
  } catch (error) {
    if (existed) for (const name of fs.readdirSync(abs)) fs.rmSync(path.join(abs, name), { recursive: true, force: true });
    else fs.rmSync(abs, { recursive: true, force: true });
    throw error;
  }
  return meta;
}

// ------------------------------------------------------------- verdict

// The read-files blocks of an answer (api.readBlock, #85). A tag line is a
// line whose trim is exactly <read-files> or </read-files>; a tag inside a line
// of text is not one. Three states:
//   - no tag line: body = the text as is, files = null;
//   - one block whose closing line is the last non-blank line and no other tag
//     line: body = the lines before its opening line, files = its non-empty
//     trimmed lines;
//   - anything else: every block is cut (an unclosed one up to the end of the
//     text) with stray closing lines, files = null, misplaced = true.
function splitBlock(text) {
  const lines = text.split(/\r?\n/);
  const tag = (l) => (l.trim() === '<read-files>' ? 'open' : l.trim() === '</read-files>' ? 'close' : null);
  const tags = lines.map(tag);
  if (!tags.some(Boolean)) return { body: text, files: null, misplaced: false };
  let end = lines.length - 1;
  while (end >= 0 && !lines[end].trim()) end--;
  const first = tags.findIndex(Boolean);
  if (tags[end] === 'close' && tags[first] === 'open' && tags.filter(Boolean).length === 2) {
    return { body: lines.slice(0, first).join('\n'), files: lines.slice(first + 1, end).map((l) => l.trim()).filter(Boolean), misplaced: false };
  }
  const body = [];
  let inside = false;
  lines.forEach((line, i) => {
    if (inside) { if (tags[i] === 'close') inside = false; return; }
    if (tags[i] === 'open') { inside = true; return; }
    if (!tags[i]) body.push(line);
  });
  return { body: body.join('\n'), files: null, misplaced: true };
}

// The alias a route call loaded, read as pm-load.js reads it: the words left
// after --record <id>, several of them trimmed, empty ones dropped and joined
// by one space, then trimmed and lower-cased as route() does (route gamma api
// loads the row "gamma api", not "gamma"; route Gamma loads "gamma").
function routeAlias(argv) {
  const words = [];
  for (let index = 1; index < argv.length; index++) {
    if (argv[index] === '--record') index++;
    else words.push(argv[index]);
  }
  const parts = words.length > 1 ? words.map((word) => word.trim()).filter(Boolean) : words;
  return parts.join(' ').trim().toLowerCase();
}

// The loads signal of one repeat (api.loadsCheck): the expected and forbidden
// commands of the task against the wrapper's journal and the read-files
// blocks (turn 1 of a two-turn task, then the final answer). A signal, never
// a change of the form verdict.
function loadsSignal(set, task, rep, blocks) {
  const journalFile = path.join(set, `${task.id}.r${rep}.loads.jsonl`);
  if (!fs.existsSync(journalFile) || blocks.some((b) => b === null)) return 'unknown';
  const done = [];
  for (const line of fs.readFileSync(journalFile, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    let entry = null;
    try { entry = JSON.parse(line); } catch { return 'unknown'; }
    if (!isPlainObject(entry) || !Array.isArray(entry.argv) || entry.argv.some((a) => typeof a !== 'string')
        || !Number.isInteger(entry.exit) || typeof entry.ok !== 'boolean') return 'unknown';
    if (entry.ok) done.push(entry.argv);
  }
  const skillDir = path.join(set, ...SNAP_SKILL.split('/'));
  const read = [];
  const outside = [];
  for (const written of blocks.flat()) {
    const file = path.resolve(skillDir, written);
    let inside = false;
    try { inside = fs.statSync(file).isFile() && insideDir(skillDir, file); } catch { inside = false; }
    if (inside) read.push(relInside(skillDir, file));
    else if (!outside.includes(written)) outside.push(written);
  }
  const ran = (command) => done.some((argv) => argv[0] === command[0] && (command[0] === 'route' ? routeAlias(argv) === command[1] : argv[1] === command[1])
      && (command[0] !== 'template' || argv.length === 2))
    || (command[0] === 'section' && read.includes(command[1]));
  const missing = (task.load || []).filter((c) => !ran(c)).map(loadLabel);
  const extra = (task.forbid || []).filter(ran).map(loadLabel);
  return missing.length || extra.length || outside.length ? { missing, extra, outside } : 'ok';
}

// The user turns of a task as the subagent read them: <set>/<id>/turn-N.txt,
// each checked against meta.tasks[].turns_sha256 (a turn changed or gone after
// --prepare is a stale input, never a silent re-read). Joined by a blank line.
function userTurns(set, task) {
  const shas = Array.isArray(task.turns_sha256) ? task.turns_sha256 : [];
  const turns = [];
  for (let i = 1; i <= task.turns; i++) {
    let bytes = null;
    try { bytes = fs.readFileSync(path.join(set, task.id, `turn-${i}.txt`)); } catch { bytes = null; }
    if (bytes === null || sha256(bytes) !== shas[i - 1]) fail('LIVE_STALE_INPUT', `turn ${i} of ${task.id} is gone or changed after the SET was prepared`);
    turns.push(bytes.toString('utf8'));
  }
  return turns.join('\n\n');
}

// Offline verdict step (ported goldenVerdict -> results.jsonl): judges the
// final answer <id>.r<rep>.txt of every task and repeat of a prepared SET.
// Every check runs before results.jsonl is written. No model is called; the
// wrapper and the loader are not run.
function verdictSet({ set } = {}) {
  if (typeof set !== 'string' || !set) fail('LIVE_BAD_ARGS', 'set directory is required');
  const abs = path.resolve(set);
  const meta = readJson(path.join(abs, 'meta.json'));
  if (!isPlainObject(meta) || !Array.isArray(meta.tasks) || !Number.isInteger(meta.repeats) || meta.repeats < 1
      || !isPlainObject(meta.inputs) || !isPlainObject(meta.inputs.scenarios) || typeof meta.repo !== 'string'
      || !isPlainObject(meta.snapshot) || !isPlainObject(meta.wrapper)) {
    fail('LIVE_BAD_SET', `${abs} has no meta.json of a prepared SET`);
  }
  const resultsFile = path.join(abs, 'results.jsonl');
  if (fs.existsSync(resultsFile)) fail('LIVE_RESULTS_EXIST', `${resultsFile} already exists`);
  const input = meta.inputs.scenarios;
  const file = input.external ? String(input.path) : path.join(meta.repo, ...String(input.path).split('/'));
  let bytes = null;
  try { bytes = fs.readFileSync(file); } catch { bytes = null; }
  if (bytes === null || sha256(bytes) !== input.sha256) fail('LIVE_STALE_INPUT', `scenarios ${file} is gone or changed after the SET was prepared`);
  let tree = null;
  let wrapperSha = null;
  try {
    tree = treeOf(path.join(abs, 'snapshot')).tree_sha256;
    wrapperSha = sha256(fs.readFileSync(path.join(abs, 'bin', 'pm-load.js')));
  } catch { tree = null; }
  if (tree !== meta.snapshot.tree_sha256 || wrapperSha !== meta.wrapper.sha256) fail('LIVE_STALE_SNAPSHOT', `the snapshot or the loader wrapper of ${abs} changed after the SET was prepared`);
  const scenarios = loadScenarios(file);
  const jobs = [];
  for (const t of meta.tasks) {
    const scenario = scenarios.find((s) => s.id === t.id);
    for (let rep = 1; rep <= meta.repeats; rep++) {
      const answer = path.join(abs, `${t.id}.r${rep}.txt`);
      if (!fs.existsSync(answer)) fail('LIVE_MISSING_ANSWER', `no answer ${answer} for ${t.id} repeat ${rep}`);
      const final = splitBlock(fs.readFileSync(answer, 'utf8'));
      // A blank answer is not an answer: no verdict (orchestrator decision, #72).
      if (!final.body.trim()) fail('LIVE_EMPTY_ANSWER', `answer ${answer} for ${t.id} repeat ${rep} is empty or blank`);
      const blocks = [];
      let misplaced = final.misplaced;
      if (t.turns === 2) {
        const first = path.join(abs, `${t.id}.r${rep}.turn1.txt`);
        const split = fs.existsSync(first) ? splitBlock(fs.readFileSync(first, 'utf8')) : null;
        blocks.push(split ? split.files : null);
        if (split && split.misplaced) misplaced = true;
      }
      blocks.push(final.files);
      jobs.push({ scenario, task: t, rep, body: final.body, blocks, misplaced, message: scenario.checkNumbers === undefined ? null : userTurns(abs, t) });
    }
  }
  const records = jobs.map(({ scenario, task, rep, body, blocks, misplaced, message }) => {
    const v = goldenVerdict(scenario, body);
    const record = { id: scenario.id, rep, verdict: v.verdict, form: v.form, meaning: v.meaning, loads: loadsSignal(abs, task, rep, blocks) };
    // A4 (K9): the numbers of the answer against the user turns as the subagent
    // read them (request + <attachment> blocks). A violation is tier form, a
    // number without a source (unverified) is tier meaning.
    if (message !== null) {
      const a4 = checkPromptNumbers({ answer: body, message, checkNumbers: scenario.checkNumbers });
      record.form = [...record.form, ...a4.violations.map((x) => `A4 ${x.reason}${x.value ? ` ${x.value}` : ''}${x.line ? ` (line ${x.line})` : ''}`)];
      record.meaning = [...record.meaning, ...a4.unverified.map((x) => `A4 unverified ${x.value} (line ${x.line})`)];
      record.verdict = record.form.length ? 'ASSERT_FAIL' : record.meaning.length ? 'SIGNAL' : 'PASS';
      record.numbers = { checkNumbers: a4.checkNumbers, ok: a4.ok, violations: a4.violations, unverified: a4.unverified };
    }
    // A block not at the end is cut from the body; a signal, not a verdict change.
    if (misplaced) record.signals = ['read_files_misplaced'];
    return record;
  });
  fs.writeFileSync(resultsFile, records.map((r) => `${JSON.stringify(r)}\n`).join(''));
  return records;
}

// splitBlock is exported for the K5 judge (scripts/live/judge.js): the only
// parse of the read-files blocks of an answer (tests/contract/rubric-judge.json).
module.exports = { LiveError, EFFORTS, loadRoutes, loadScenarios, buildTask, prepareSet, verdictSet, gateNorm, gateCheck, splitBlock, canonPath, samePath, insideDir };
