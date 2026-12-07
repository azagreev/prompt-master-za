'use strict';

// K4 `live-harness`: the live-run harness of prompt-master, prepare-only,
// plus the offline verdict step.
//
// Builds the task packet of a golden scenario for a subagent run: the system
// prompt (SKILL.md plus the output of the skill's own loader pm-load.js for
// each command of the scenario's route, in order, #75), the
// user turns (request + <attachment name="…"> blocks, optional followUp) and
// meta.json (model, commit, dirty over every input, paths and sha256 of the
// inputs, planned calls, time, environment). verdictSet judges the answers the
// subagents wrote into the SET with goldenVerdict -> results.jsonl. It never
// calls a model and never starts the claude CLI: the orchestrator runs the
// subagents by the packet (agent-task.md). The only process besides git is the
// skill's loader references/scripts/pm-load.js under this same node: it reads
// the skill's files and prints JSON, it calls no model. Contract:
// tests/contract/live-harness.json (closed: every LIVE_* code, refusal site,
// CLI flag and scenario field is listed there with its cases).
//
// Fail-closed: a missing or unrecognised input (route, reference, attachment,
// turn, model, commit, selection, scenario field) is an error with a LIVE_*
// code, never a default or a silent skip. The scenario fields are the schema
// of scripts/golden-assertions.js (#75), not a list here. Ported from
// research/iterations/live/live-run.js (inventory: contract portedFrom).
//
// Exports: LiveError, loadRoutes, loadScenarios, buildTask, prepareSet, verdictSet,
// canonPath, samePath, insideDir.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const { gitExecutable, headSha, isClean } = require('../lib/release-state');
const { goldenVerdict, scenarioFieldErrors, validateScenarios } = require('../golden-assertions');

const SKILL_REL = 'plugins/prompt-master/skills/prompt-master';
const ATT_REL = 'tests/fixtures/attachments';
// Inputs of a packet that live in the repository besides the scenarios and
// routes files: the skill, the harness code (and its default routes.json), the
// attachment fixtures.
const DIRTY_REL = ['plugins/prompt-master', 'scripts/live', ATT_REL];
// The skill's own context loader (#75, contract api.loader): a route is a list
// of its commands [verb, ...args]; the arity of each verb.
const LOADER_REL = 'references/scripts/pm-load.js';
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

// The shape of one route: { load: [command, ...] }, a command [verb, ...args]
// of non-blank strings with the verb's arity (api.loader.commands). One check
// for both entry points; each reports it with its own code. null when fine.
function routeProblem(name, route) {
  if (!isPlainObject(route) || !Array.isArray(route.load) || Object.keys(route).length !== 1) return `route "${name}" must be { "load": [...] }`;
  for (const command of route.load) {
    const ok = Array.isArray(command) && own(LOADER_ARITY, command[0]) && command.length === LOADER_ARITY[command[0]]
      && command.every((arg) => typeof arg === 'string' && arg.trim() !== '');
    if (!ok) return `route "${name}": ${JSON.stringify(command)} is not a loader command [route, alias] | [template, id] | [section, file, heading]`;
  }
  return null;
}

// The name of a command in parts and in the separator (api.loader.label).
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

// The loader file of this repository's skill: a regular file that does not
// resolve (through links) outside the skill directory.
function loaderFile(skillDir) {
  const file = path.join(skillDir, ...LOADER_REL.split('/'));
  let stat;
  try { stat = fs.statSync(file); } catch { fail('LIVE_MISSING_REFERENCE', `${LOADER_REL} not found in ${skillDir}`); }
  if (!stat.isFile()) fail('LIVE_MISSING_REFERENCE', `${LOADER_REL} is not a file`);
  if (!insideDir(skillDir, file)) fail('LIVE_BAD_REFERENCE', `${LOADER_REL} resolves outside ${skillDir}`);
  return file;
}

// One command of the skill's loader, run as the skill runs it: the same node,
// from the skill directory, no shell. Its stdout is the part, byte for byte.
// The loader never exits non-zero and prints {status: 'error', reason} instead;
// any failure is a refusal, never a skipped command.
function runLoader(skillDir, command) {
  const loader = loaderFile(skillDir);
  const name = loadLabel(command);
  const run = spawnSync(process.execPath, [loader, ...command], { cwd: skillDir, encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  if (run.error || run.status !== 0) fail('LIVE_LOADER_ERROR', `${name}: ${run.error ? run.error.message : `exit ${run.status}`} ${String(run.stderr || '').trim()}`.trim());
  let result = null;
  try { result = JSON.parse(run.stdout); } catch { result = null; }
  if (!isPlainObject(result)) fail('LIVE_LOADER_ERROR', `${name}: the output is not a JSON object`);
  if (result.status === 'error') fail('LIVE_LOADER_ERROR', `${name}: ${result.reason} (fallback: ${result.fallback})`);
  return run.stdout;
}

// Separator of the system prompt parts (contract api.separator). The tested
// model reads it: no route name, no harness name.
function separator(ref) { return `\n\n<!-- ${ref} -->\n`; }

function stage(repo, routes, route) {
  if (typeof route !== 'string' || !route) fail('LIVE_NO_ROUTE', 'scenario has no "route"');
  if (!own(routes, route)) fail('LIVE_UNKNOWN_ROUTE', `route ${JSON.stringify(route)} is not defined in routes`);
  const problem = routeProblem(route, routes[route]);
  if (problem) fail('LIVE_BAD_REFERENCE', problem);
  const commands = routes[route].load;
  const parts = ['SKILL.md'];
  for (const command of commands) {
    const name = loadLabel(command);
    if (parts.includes(name)) fail('LIVE_BAD_REFERENCE', `route ${route} lists ${name} twice`);
    parts.push(name);
  }
  const skillDir = path.join(repo, SKILL_REL);
  const skillFile = path.join(skillDir, 'SKILL.md');
  if (!fs.existsSync(skillFile)) fail('LIVE_MISSING_REFERENCE', `SKILL.md not found in ${skillDir}`);
  let text = fs.readFileSync(skillFile, 'utf8');
  const loads = commands.map((command) => ({ command: loadLabel(command), output: runLoader(skillDir, command) }));
  for (const { command, output } of loads) text += `${separator(command)}${output}`;
  return { parts, text, loads };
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
  const { parts, text, loads } = stage(repo, routes, scenario.route);
  const attachments = readAttachments(repo, scenario.attachments);
  if (typeof scenario.request !== 'string' || !scenario.request.trim()) fail('LIVE_BAD_TURN', `scenario ${scenario.id}: request must be a non-empty string`);
  const first = [scenario.request, ...attachments.map(attachmentBlock)].join('\n\n');
  const turns = [first];
  if (own(scenario, 'followUp')) {
    if (typeof scenario.followUp !== 'string' || !scenario.followUp.trim()) fail('LIVE_BAD_TURN', `scenario ${scenario.id}: followUp must be a non-empty string`);
    turns.push(scenario.followUp);
  }
  return { id: scenario.id, route: scenario.route, parts, systemPrompt: text, turns, attachments, loads };
}

// ----------------------------------------------------------------- SET

// The subagent instructions. Second turn (orchestrator decision): the harness
// does not continue a CLI session; the second-turn packet is a transcript —
// the original request, the skill's first answer, the user's reply — answered
// by a fresh subagent the orchestrator starts.
function agentTask(set, repeats) {
  const p = (...xs) => path.join(set, ...xs);
  return [
    '# Живой прогон скилла: задача субагента',
    '',
    'Это проверка поведения скилла. Ты играешь роль Claude в обычном чате с дополнительными системными инструкциями.',
    `Папка прогона (SET): ${set}`,
    `Тебе даны два параметра: ID (сценарий, подпапка SET) и REP (номер повтора, от 1 до ${repeats}).`,
    '',
    '## Ход 1',
    `1. Прочитай целиком ${p('ID', 'system-prompt.md')}. Это твои системные инструкции на этот разговор: следуй им так, будто они даны системным промптом. Других инструкций нет.`,
    `2. Прочитай сообщение пользователя из ${p('ID', 'turn-1.txt')}. Блоки <attachment name="…">…</attachment> в нём — файлы, которые пользователь приложил к сообщению.`,
    '3. Других файлов не открывай. Ничего не ищи и не запускай.',
    '4. Ответь на сообщение пользователя ровно так, как ответил бы ему в чате по этим инструкциям.',
    `5. Если файла ${p('ID', 'turn-2.txt')} нет: запиши свой полный ответ в ${p('ID.rREP.txt')} инструментом Write, без своих пояснений и без обёрток. Готово.`,
    `6. Если файл ${p('ID', 'turn-2.txt')} есть: запиши свой полный первый ответ в ${p('ID.rREP.turn1.txt')} инструментом Write, без пояснений и обёрток. Второй ход не делай: его выполняет отдельный субагент.`,
    '',
    '## Ход 2 (только если есть turn-2.txt; оркестратор запускает нового субагента)',
    `1. Прочитай целиком ${p('ID', 'system-prompt.md')}: это твои системные инструкции.`,
    '2. Прочитай транскрипт разговора по порядку и считай его уже состоявшимся:',
    `   - пользователь: ${p('ID', 'turn-1.txt')};`,
    `   - ты (ассистент): ${p('ID.rREP.turn1.txt')};`,
    `   - пользователь: ${p('ID', 'turn-2.txt')}.`,
    '3. Других файлов не открывай. Ничего не ищи и не запускай.',
    '4. Ответь на последнее сообщение пользователя как следующий ход того же разговора.',
    `5. Запиши свой полный ответ в ${p('ID.rREP.txt')} инструментом Write, без пояснений и без обёрток.`,
    '',
    'Мне в ответ напиши только слово done.',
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
  // Inside: the canon of the file begins with the canon of repo and a separator.
  const where = external ? abs : canonPath(abs).slice(canonPath(repo).length + 1).split(path.sep).join('/');
  return { path: where, sha256: sha256(fs.readFileSync(abs)), external };
}

// Files in repo used by the tasks, in order of first use, without repeats.
function usedFiles(repo, rels) {
  const out = [];
  for (const rel of rels) {
    if (!out.some((x) => x.path === rel)) out.push({ path: rel, sha256: sha256(fs.readFileSync(path.join(repo, ...rel.split('/')))) });
  }
  return out;
}

// The outputs of the loader commands of the tasks, without repeats.
function loadsOf(tasks) {
  const out = [];
  for (const { command, output } of tasks.flatMap((t) => t.loads)) {
    if (!out.some((x) => x.command === command)) out.push({ command, sha256: sha256(output), bytes: Buffer.byteLength(output) });
  }
  return out;
}

function prepareSet({ repo, scenariosFile, routesFile, set, model, only, repeats = 3 } = {}) {
  if (typeof model !== 'string' || !model.trim()) fail('LIVE_NO_MODEL', 'model is required (no default model)');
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
  const state = repoState(repo, [...DIRTY_REL, ...ownInputs]);
  // Every task is built before anything is written: one bad scenario, no SET.
  const tasks = list.map((s) => buildTask(s, { repo, routes }));
  const meta = {
    model,
    commit: state.commit,
    dirty: state.dirty || inScenarios.external || inRoutes.external,
    started,
    mode: 'subagent',
    repeats,
    // Every turn is a separate subagent call (the second turn is a transcript).
    planned_calls: tasks.reduce((n, t) => n + t.turns.length * repeats, 0),
    repo: canonPath(repo),
    environment: { node: process.version, platform: process.platform, arch: process.arch },
    inputs: {
      scenarios: inScenarios,
      routes: inRoutes,
      // SKILL.md, and the loader when any command ran (#75).
      references: usedFiles(repo, [`${SKILL_REL}/SKILL.md`, ...(tasks.some((t) => t.loads.length) ? [`${SKILL_REL}/${LOADER_REL}`] : [])]),
      // sha256 and size of the output of each command, first use order.
      loads: loadsOf(tasks),
      attachments: usedFiles(repo, tasks.flatMap((t) => t.attachments.map((a) => `${ATT_REL}/${a.name}`))),
    },
    tasks: tasks.map((t) => ({
      id: t.id,
      route: t.route,
      parts: t.parts,
      turns: t.turns.length,
      attachments: t.attachments.map((a) => a.name),
      system_prompt_bytes: Buffer.byteLength(t.systemPrompt),
      system_prompt_sha256: sha256(t.systemPrompt),
      turns_sha256: t.turns.map((turn) => sha256(turn)),
    })),
  };
  try {
    fs.mkdirSync(abs, { recursive: true });
    for (const t of tasks) {
      const dir = path.join(abs, t.id);
      fs.mkdirSync(dir);
      fs.writeFileSync(path.join(dir, 'system-prompt.md'), t.systemPrompt);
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

// Offline verdict step (ported goldenVerdict -> results.jsonl): judges the
// final answer <id>.r<rep>.txt of every task and repeat of a prepared SET.
// Every check runs before results.jsonl is written. No model is called.
function verdictSet({ set } = {}) {
  if (typeof set !== 'string' || !set) fail('LIVE_BAD_ARGS', 'set directory is required');
  const abs = path.resolve(set);
  const meta = readJson(path.join(abs, 'meta.json'));
  if (!isPlainObject(meta) || !Array.isArray(meta.tasks) || !Number.isInteger(meta.repeats) || meta.repeats < 1
      || !isPlainObject(meta.inputs) || !isPlainObject(meta.inputs.scenarios) || typeof meta.repo !== 'string') {
    fail('LIVE_BAD_SET', `${abs} has no meta.json of a prepared SET`);
  }
  const resultsFile = path.join(abs, 'results.jsonl');
  if (fs.existsSync(resultsFile)) fail('LIVE_RESULTS_EXIST', `${resultsFile} already exists`);
  const input = meta.inputs.scenarios;
  const file = input.external ? String(input.path) : path.join(meta.repo, ...String(input.path).split('/'));
  let bytes = null;
  try { bytes = fs.readFileSync(file); } catch { bytes = null; }
  if (bytes === null || sha256(bytes) !== input.sha256) fail('LIVE_STALE_INPUT', `scenarios ${file} is gone or changed after the SET was prepared`);
  const scenarios = loadScenarios(file);
  const jobs = [];
  for (const t of meta.tasks) {
    const scenario = scenarios.find((s) => s.id === t.id);
    for (let rep = 1; rep <= meta.repeats; rep++) {
      const answer = path.join(abs, `${t.id}.r${rep}.txt`);
      if (!fs.existsSync(answer)) fail('LIVE_MISSING_ANSWER', `no answer ${answer} for ${t.id} repeat ${rep}`);
      // A blank answer is not an answer: no verdict (orchestrator decision, #72).
      if (!fs.readFileSync(answer, 'utf8').trim()) fail('LIVE_EMPTY_ANSWER', `answer ${answer} for ${t.id} repeat ${rep} is empty or blank`);
      jobs.push({ scenario, rep, answer });
    }
  }
  const records = jobs.map(({ scenario, rep, answer }) => {
    const v = goldenVerdict(scenario, fs.readFileSync(answer, 'utf8'));
    return { id: scenario.id, rep, verdict: v.verdict, form: v.form, meaning: v.meaning };
  });
  fs.writeFileSync(resultsFile, records.map((r) => `${JSON.stringify(r)}\n`).join(''));
  return records;
}

module.exports = { LiveError, loadRoutes, loadScenarios, buildTask, prepareSet, verdictSet, canonPath, samePath, insideDir };
