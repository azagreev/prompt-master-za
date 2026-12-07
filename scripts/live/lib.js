'use strict';

// K4 `live-harness`: the live-run harness of prompt-master, prepare-only.
//
// Builds the task packet of a golden scenario for a subagent run: the system
// prompt (SKILL.md plus the references of the scenario's route, in order), the
// user turns (request + <attachment name="…"> blocks, optional followUp) and
// meta.json (model, commit, dirty, time, environment). It never calls a model
// and never starts the claude CLI: the orchestrator runs the subagents by the
// packet (agent-task.md). Contract: tests/contract/live-harness.json.
//
// Fail-closed: a missing or unrecognised input (route, reference, attachment,
// turn, model, commit, selection) is an error with a LIVE_* code, never a
// default or a silent skip. Ported from research/iterations/live/live-run.js,
// whose "SKILL.md + intent.md always" staging is replaced by routes.json.
//
// Exports: loadRoutes, buildTask, prepareSet, LiveError.

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { gitExecutable, headSha, isClean } = require('../lib/release-state');

const SKILL_REL = 'plugins/prompt-master/skills/prompt-master';
const PLUGIN_REL = 'plugins/prompt-master';
const ATT_REL = 'tests/fixtures/attachments';
const REF_PREFIX = 'references/';
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

class LiveError extends Error {
  constructor(code, message) {
    super(`${code}: ${message}`);
    this.name = 'LiveError';
    this.code = code;
  }
}

function fail(code, message) { throw new LiveError(code, message); }
function own(obj, key) { return obj !== null && typeof obj === 'object' && Object.prototype.hasOwnProperty.call(obj, key); }
function isPlainObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
function inside(dir, file) {
  const rel = path.relative(dir, file);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

// --------------------------------------------------------------- routes

function loadRoutes(file) {
  let json;
  try {
    json = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    fail('LIVE_BAD_ROUTES', `cannot read routes file ${file}: ${error.message}`);
  }
  if (!own(json, 'routes') || !isPlainObject(json.routes)) fail('LIVE_BAD_ROUTES', `${file} has no "routes" object`);
  const names = Object.keys(json.routes);
  if (!names.length) fail('LIVE_BAD_ROUTES', `${file} defines no route`);
  for (const name of names) {
    const route = json.routes[name];
    if (!isPlainObject(route) || !Array.isArray(route.references)) {
      fail('LIVE_BAD_ROUTES', `${file}: route "${name}" must be { "references": [...] }`);
    }
  }
  return json.routes;
}

// A reference path: a relative POSIX path under references/ of the skill
// directory, no '..', no backslash, an existing regular file that does not
// resolve (through links) outside references/.
function stageReference(skillDir, ref) {
  if (typeof ref !== 'string' || !ref.startsWith(REF_PREFIX) || ref.includes('\\')
      || path.posix.isAbsolute(ref) || path.isAbsolute(ref)
      || ref.split('/').some((seg) => seg === '..' || seg === '.' || seg === '')) {
    fail('LIVE_BAD_REFERENCE', `reference ${JSON.stringify(ref)} must be a path under ${REF_PREFIX} of the skill`);
  }
  const refRoot = path.join(skillDir, REF_PREFIX);
  const file = path.join(skillDir, ...ref.split('/'));
  if (!inside(refRoot, file)) fail('LIVE_BAD_REFERENCE', `reference ${ref} leaves ${REF_PREFIX}`);
  let stat;
  try { stat = fs.statSync(file); } catch { fail('LIVE_MISSING_REFERENCE', `reference ${ref} not found in ${skillDir}`); }
  if (!stat.isFile()) fail('LIVE_MISSING_REFERENCE', `reference ${ref} is not a file`);
  if (!inside(fs.realpathSync(refRoot), fs.realpathSync(file))) fail('LIVE_BAD_REFERENCE', `reference ${ref} resolves outside ${REF_PREFIX}`);
  return fs.readFileSync(file, 'utf8');
}

function stage(repo, routes, route) {
  if (typeof route !== 'string' || !route) fail('LIVE_NO_ROUTE', 'scenario has no "route"');
  if (!own(routes, route)) fail('LIVE_UNKNOWN_ROUTE', `route ${JSON.stringify(route)} is not defined in routes`);
  const refs = routes[route] && routes[route].references;
  if (!Array.isArray(refs)) fail('LIVE_BAD_REFERENCE', `route ${route} has no "references" array`);
  const skillDir = path.join(repo, SKILL_REL);
  const skillFile = path.join(skillDir, 'SKILL.md');
  if (!fs.existsSync(skillFile)) fail('LIVE_MISSING_REFERENCE', `SKILL.md not found in ${skillDir}`);
  let text = fs.readFileSync(skillFile, 'utf8');
  const parts = ['SKILL.md'];
  for (const ref of refs) {
    if (parts.includes(ref)) fail('LIVE_BAD_REFERENCE', `route ${route} lists ${ref} twice`);
    const body = stageReference(skillDir, ref);
    text += `\n\n<!-- ${ref}, staged by scripts/live/ for route ${route} -->\n${body}`;
    parts.push(ref);
  }
  return { parts, text };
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
    if (!inside(fs.realpathSync(attDir), fs.realpathSync(file))) fail('LIVE_BAD_ATTACHMENT', `${name} resolves outside ${ATT_REL}/`);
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
  if (!isPlainObject(scenario)) fail('LIVE_BAD_SCENARIO', 'scenario must be an object');
  if (typeof repo !== 'string' || !repo) fail('LIVE_BAD_ARGS', 'repo is required');
  const { parts, text } = stage(repo, routes, scenario.route);
  const attachments = readAttachments(repo, scenario.attachments);
  if (typeof scenario.request !== 'string' || !scenario.request.trim()) fail('LIVE_BAD_TURN', `scenario ${scenario.id}: request must be a non-empty string`);
  const first = [scenario.request, ...attachments.map(attachmentBlock)].join('\n\n');
  const turns = [first];
  if (own(scenario, 'followUp')) {
    if (typeof scenario.followUp !== 'string' || !scenario.followUp.trim()) fail('LIVE_BAD_TURN', `scenario ${scenario.id}: followUp must be a non-empty string`);
    turns.push(scenario.followUp);
  }
  return { id: scenario.id, route: scenario.route, parts, systemPrompt: text, turns, attachments };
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

function selectScenarios(scenarios, only) {
  if (!Array.isArray(scenarios)) fail('LIVE_BAD_SCENARIO', 'scenarios must be an array');
  const seen = new Set();
  for (const s of scenarios) {
    if (!isPlainObject(s) || typeof s.id !== 'string' || !SAFE_ID.test(s.id)) {
      fail('LIVE_BAD_SCENARIO', `scenario id ${JSON.stringify(s && s.id)} must match ${SAFE_ID}`);
    }
    if (seen.has(s.id)) fail('LIVE_BAD_SCENARIO', `duplicate scenario id ${s.id}`);
    seen.add(s.id);
  }
  if (only === undefined || only === null) return scenarios;
  if (!Array.isArray(only)) fail('LIVE_BAD_ARGS', 'only must be an array of scenario ids');
  for (const id of only) if (!seen.has(id)) fail('LIVE_UNKNOWN_SCENARIO', `scenario ${JSON.stringify(id)} not found`);
  return scenarios.filter((s) => only.includes(s.id));
}

// HEAD of exactly this repository: a directory nested in another work tree
// does not borrow the outer HEAD.
function repoState(repo) {
  try {
    const top = spawnSync(gitExecutable(), ['-C', repo, 'rev-parse', '--show-toplevel'], { encoding: 'utf8', windowsHide: true, stdio: 'pipe' });
    if (top.error || top.status !== 0) throw new Error((top.stderr || String(top.error || '')).trim() || `exit ${top.status}`);
    if (fs.realpathSync(top.stdout.trim()) !== fs.realpathSync(repo)) throw new Error(`${repo} is not the top of a git work tree`);
    const commit = headSha(repo);
    if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error(`unexpected HEAD ${commit}`);
    return { commit, dirty: !isClean(repo, [PLUGIN_REL]).clean };
  } catch (error) {
    return fail('LIVE_NO_COMMIT', `cannot determine the commit of ${repo}: ${error.message}`);
  }
}

function prepareSet({ repo, routes, scenarios, set, model, only, repeats = 3 } = {}) {
  if (typeof model !== 'string' || !model.trim()) fail('LIVE_NO_MODEL', 'model is required (no default model)');
  if (typeof repo !== 'string' || !repo) fail('LIVE_BAD_ARGS', 'repo is required');
  if (typeof set !== 'string' || !set) fail('LIVE_BAD_ARGS', 'set directory is required');
  if (!Number.isInteger(repeats) || repeats < 1) fail('LIVE_BAD_ARGS', `repeats must be a positive integer, got ${JSON.stringify(repeats)}`);
  const list = selectScenarios(scenarios, only);
  if (!list.length) fail('LIVE_EMPTY_SET', 'no scenario left after selection');
  const abs = path.resolve(set);
  const existed = fs.existsSync(abs);
  if (existed && (!fs.statSync(abs).isDirectory() || fs.readdirSync(abs).length)) fail('LIVE_SET_EXISTS', `${abs} exists and is not an empty directory`);
  const started = new Date().toISOString();
  const { commit, dirty } = repoState(repo);
  // Every task is built before anything is written: one bad scenario, no SET.
  const tasks = list.map((s) => buildTask(s, { repo, routes }));
  const meta = {
    model,
    commit,
    dirty,
    started,
    mode: 'subagent',
    repeats,
    environment: { node: process.version, platform: process.platform, arch: process.arch },
    tasks: tasks.map((t) => ({ id: t.id, route: t.route, parts: t.parts, turns: t.turns.length, attachments: t.attachments.map((a) => a.name) })),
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

module.exports = { LiveError, loadRoutes, buildTask, prepareSet };
