'use strict';

// K5 `rubric-judge` (docs/specs/0003, row K5; docs/specs/0002, «Слой B —
// рубрика»): the offline half of the rubric B judge. The judge itself is a
// subagent of the orchestrator; this module never calls a model. It
//   - reads rubric B from tests/skill-evals/review-rubric.json after the
//     existing validator validateEvals (items whose item_id is B<n>);
//   - prepares a blind packet JDIR for the judge: judge-task.md and one
//     <key>/task.md per (task with a scenario rubric x repeat), the link of a
//     key to its answer is kept in SET/judge-meta.json, which the judge does
//     not see;
//   - checks the verdicts <key>/verdict.json fail-closed, grades every answer
//     by the pass rule of 0002 and the scenario by the majority of its answers
//     (0003, «Бюджет живых вызовов»), and appends both to SET/results.jsonl
//     next to the form lines of K4.
// Contract: tests/contract/rubric-judge.json (decisions D1-D11). Every refusal
// is fail('JUDGE_...') and every check runs before anything is written.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { LiveError, loadScenarios, splitBlock, insideDir, samePath, canonPath } = require('./lib');
const { validateEvals } = require('../skill-eval-core');
const { normalizeOutput } = require('../golden-assertions');

const ROOT = path.resolve(__dirname, '..', '..');
const RUBRIC_REL = ['tests', 'skill-evals', 'review-rubric.json'];
// Rubric B items are picked by this prefix rule; its only owner is K5 (D9).
const RUBRIC_B_ID = /^B\d+$/;
const VALUES = ['да', 'нет', 'н/п'];
const [YES, NO, NA] = VALUES;
const KEY = /^[a-z][a-z0-9]*$/;
const SHA = /^[0-9a-f]{64}$/;
const NO_CRITICAL_YES = 'NO_CRITICAL_YES';

function fail(code, message) { throw new LiveError(code, message); }
function sha256(data) { return crypto.createHash('sha256').update(data).digest('hex'); }
function isPlainObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
function sameKeys(obj, keys) { return JSON.stringify(Object.keys(obj).sort()) === JSON.stringify([...keys].sort()); }
// Bytes of a file, or null when it cannot be read.
function readBytes(file) { try { return fs.readFileSync(file); } catch { return null; } }
function readJson(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } }
// One normalisation for quotes and answers (D2): normalizeOutput of the golden
// format owner, then runs of white space -> one space, trim.
function flat(text) { return normalizeOutput(text).replace(/\s+/g, ' ').trim(); }

// ---------------------------------------------------------------- rubric

function loadRubricB(root = ROOT) {
  const checked = validateEvals(root);
  if (!checked.ok) fail('JUDGE_BAD_RUBRIC', `tests/skill-evals does not pass validateEvals: ${checked.errors.join('; ')}`);
  const doc = readJson(path.join(root, ...RUBRIC_REL));
  const items = doc.rubric_items.filter((i) => RUBRIC_B_ID.test(i.item_id));
  if (!items.length) fail('JUDGE_BAD_RUBRIC', `${RUBRIC_REL.join('/')} has no rubric B item (item_id ${RUBRIC_B_ID})`);
  return items.map((i) => ({
    id: i.item_id,
    critical: i.severity_floor === 'critical',
    na: i.not_applicable ? { when: i.not_applicable.when, text: i.not_applicable.text } : null,
    prompt: i.check_prompt,
  }));
}

// ------------------------------------------------------------- pass rule

// Pass rule of 0002 on one answer. Critical: rubric items with critical and
// scenario items with data; they must be «да». Others: at most one «нет».
// «н/п» does not count; a missing or unknown value counts as «нет»; an item
// applicable only with data (na.when = no_data) does not count without data.
// At least one counted critical «да» is required (D6).
function passRule({ rubric, scenarioItems, values }) {
  const hasData = scenarioItems.some((i) => i.data);
  const failed = [];
  const others = [];
  let criticalYes = 0;
  const count = (id, critical) => {
    const v = values[id];
    if (v === NA) return;
    if (critical) {
      if (v === YES) criticalYes++;
      else failed.push(id);
    } else if (v !== YES) others.push(id);
  };
  for (const item of rubric) {
    if (item.na && item.na.when === 'no_data' && !hasData) continue;
    count(item.id, item.critical);
  }
  for (const item of scenarioItems) count(item.id, item.data === true);
  if (others.length > 1) failed.push(...others);
  if (!criticalYes) failed.push(NO_CRITICAL_YES);
  return { verdict: failed.length ? 'FAIL' : 'PASS', failed };
}

// Verdict over repeats (D7): every answer by passRule, PASS by a strict
// majority of the answers.
function repeatsVerdict({ rubric, scenarioItems, valuesList }) {
  const answers = valuesList.map((values) => passRule({ rubric, scenarioItems, values }).verdict);
  const passes = answers.filter((v) => v === 'PASS').length;
  const of = answers.length;
  return { verdict: passes * 2 > of ? 'PASS' : 'FAIL', passes, of, answers };
}

// ------------------------------------------------------------ verdict file

// The text of <key>/verdict.json -> { <id>: value }. Exactly the items of
// rubric B and of the scenario, each { value, quote }; the quote is found in
// the body of the graded answer (D2); «н/п» only where D3 allows it.
function checkVerdict(text, { rubric, scenarioItems, answer }) {
  let json = null;
  try { json = JSON.parse(text); } catch { json = null; }
  if (!isPlainObject(json) || !sameKeys(json, ['items']) || !isPlainObject(json.items)) {
    fail('JUDGE_BAD_VERDICT', 'a verdict must be a JSON object { "items": { "<id>": { "value", "quote" } } }');
  }
  const hasData = scenarioItems.some((i) => i.data);
  const ids = [...rubric.map((i) => i.id), ...scenarioItems.map((i) => i.id)];
  for (const key of Object.keys(json.items)) {
    if (!ids.includes(key)) fail('JUDGE_BAD_VERDICT', `unknown item ${JSON.stringify(key)} (items: ${ids.join(', ')})`);
  }
  const body = flat(answer);
  const values = {};
  for (const id of ids) {
    const entry = json.items[id];
    if (!isPlainObject(entry) || !sameKeys(entry, ['value', 'quote'])) fail('JUDGE_BAD_VERDICT', `item ${id} is missing or not exactly { "value", "quote" }`);
    if (!VALUES.includes(entry.value)) fail('JUDGE_BAD_VERDICT', `item ${id}: value ${JSON.stringify(entry.value)} is not one of ${VALUES.join(', ')}`);
    if (typeof entry.quote !== 'string') fail('JUDGE_BAD_VERDICT', `item ${id}: quote must be a string`);
    const item = rubric.find((r) => r.id === id);
    const naAllowed = Boolean(item && item.na && (item.na.when === 'judge' || (item.na.when === 'no_data' && !hasData)));
    if (entry.value === NA && !naAllowed) fail('JUDGE_BAD_VERDICT', `item ${id} cannot be ${NA}`);
    const quote = flat(entry.quote);
    if (entry.value !== NA && !quote) fail('JUDGE_BAD_QUOTE', `item ${id}: ${entry.value} needs a quote from the answer`);
    if (quote && !body.includes(quote)) fail('JUDGE_BAD_QUOTE', `item ${id}: the quote is not in the graded answer: ${JSON.stringify(entry.quote.slice(0, 80))}`);
    values[id] = entry.value;
  }
  return values;
}

// -------------------------------------------------------------------- SET

function setMeta(set) {
  const meta = readJson(path.join(set, 'meta.json'));
  if (!isPlainObject(meta) || !Array.isArray(meta.tasks) || !Number.isInteger(meta.repeats) || meta.repeats < 1
      || !isPlainObject(meta.inputs) || !isPlainObject(meta.inputs.scenarios) || typeof meta.repo !== 'string') {
    fail('JUDGE_BAD_SET', `${set} has no meta.json of a prepared K4 SET`);
  }
  return meta;
}

// The scenarios of the SET, only through lib.loadScenarios, after their
// sha256 is checked against meta.inputs.scenarios (and judge-meta, if given).
function scenariosOf(meta, preparedSha) {
  const input = meta.inputs.scenarios;
  const file = input.external ? String(input.path) : path.join(meta.repo, ...String(input.path).split('/'));
  const bytes = readBytes(file);
  const sha = bytes === null ? null : sha256(bytes);
  if (sha === null || sha !== input.sha256 || (preparedSha !== undefined && sha !== preparedSha)) {
    fail('JUDGE_STALE_INPUT', `scenarios ${file} are gone or changed after the SET was prepared`);
  }
  return { list: loadScenarios(file), sha };
}

// The body of an answer file without the block of read files at its end.
function answerBody(file, what) {
  const bytes = readBytes(file);
  if (bytes === null) fail('JUDGE_MISSING_ANSWER', `no ${what} ${file}`);
  const body = splitBlock(bytes.toString('utf8')).body;
  if (!body.trim()) fail('JUDGE_EMPTY_ANSWER', `${what} ${file} is empty or blank without the block of read files`);
  return { body, sha: sha256(bytes) };
}

// ---------------------------------------------------------------- packet

function judgeTaskText(rubric) {
  const lines = [
    '# Оценка ответа по рубрике B',
    '',
    'Тебе дан ключ KEY. Читай только этот файл и KEY/task.md в этой папке; другие файлы и папки не открывай.',
    'В KEY/task.md — запрос пользователя (с вложениями), для двух ходов — первый ответ ассистента и второй ход, сценарные пункты и раздел «Ответ для оценки».',
    'Оцени только раздел «Ответ для оценки»: каждый пункт рубрики ниже и каждый сценарный пункт из KEY/task.md.',
    '',
    `Значения: «${YES}», «${NO}» или «${NA}». «${NA}» — только у пунктов, где ниже указано условие «${NA}», и только когда оно выполнено; у сценарных пунктов «${NA}» нет.`,
    `Цитата: у «${YES}» и «${NO}» — одна непустая цитата дословно из раздела «Ответ для оценки» (не из запроса и не из первого хода); у «${NA}» — пустая строка или цитата оттуда же.`,
    'Цитата, которой нет в ответе, или пропущенный, лишний или неизвестный пункт делают весь вердикт недействительным.',
    '',
    'Запиши KEY/verdict.json ровно такой формы (все пункты рубрики и все сценарные пункты, без других ключей):',
    '',
    '```json',
    `{ "items": { "<id пункта>": { "value": "${YES}", "quote": "дословная цитата из ответа" } } }`,
    '```',
    '',
    '## Пункты рубрики',
    '',
  ];
  for (const item of rubric) {
    lines.push(`- ${item.id}: ${item.prompt}`);
    if (item.na) lines.push(`  «${NA}»: ${item.na.text}`);
  }
  lines.push('', '## Сценарные пункты', '', 'Перечислены в KEY/task.md в виде «id: текст»; это бинарные пункты под конкретный сценарий.');
  return `${lines.join('\n')}\n`;
}

function taskText({ turns, first, items, answer }) {
  const parts = ['## Запрос пользователя (ход 1)', turns[0].replace(/\s+$/, '')];
  if (first !== null) {
    parts.push('## Ответ ассистента (ход 1)', first.replace(/\s+$/, ''), '## Запрос пользователя (ход 2)', turns[1].replace(/\s+$/, ''));
  }
  parts.push('## Сценарные пункты', items.map((i) => `${i.id}: ${i.text}`).join('\n'), '## Ответ для оценки', answer.replace(/\s+$/, ''));
  return `${parts.join('\n\n')}\n`;
}

// An opaque key: no scenario id, no repeat number, unique in the packet.
function newKey(used) {
  let key;
  do key = `k${crypto.randomBytes(5).toString('hex')}`; while (used.has(key) || !KEY.test(key));
  used.add(key);
  return key;
}

// The nearest existing directory of a path (the path itself when it exists).
function nearestExisting(p) {
  let cur = p;
  while (!fs.existsSync(cur)) {
    const up = path.dirname(cur);
    if (up === cur) return null;
    cur = up;
  }
  return cur;
}

function prepareJudge({ set, judge, root = ROOT } = {}) {
  if (typeof set !== 'string' || !set || typeof judge !== 'string' || !judge || typeof root !== 'string' || !root) {
    fail('JUDGE_BAD_ARGS', 'prepareJudge needs set and judge directories (strings)');
  }
  const S = path.resolve(set);
  const D = path.resolve(judge);
  const meta = setMeta(S);
  const rubric = loadRubricB(root);
  if (fs.existsSync(path.join(S, 'judge-meta.json'))) fail('JUDGE_ALREADY_PREPARED', `${path.join(S, 'judge-meta.json')} exists: the SET is already prepared for the judge`);
  if (fs.existsSync(D) && (!fs.statSync(D).isDirectory() || fs.readdirSync(D).length)) fail('JUDGE_BAD_DIR', `${D} must not exist or be an empty directory`);
  const anchor = nearestExisting(D);
  if (anchor !== null && (samePath(anchor, S) || insideDir(S, anchor))) fail('JUDGE_BAD_DIR', `${D} is the SET or inside it: the judge must not see the SET`);
  const scenarios = scenariosOf(meta);
  const jobs = [];
  for (const task of meta.tasks) {
    const scenario = scenarios.list.find((s) => s.id === task.id);
    if (!scenario || !Array.isArray(scenario.rubric)) continue;
    const turns = (Array.isArray(task.turns_sha256) ? task.turns_sha256 : []).map((expected, i) => {
      const file = path.join(S, task.id, `turn-${i + 1}.txt`);
      const bytes = readBytes(file);
      if (bytes === null || sha256(bytes) !== expected) fail('JUDGE_STALE_INPUT', `${file} is gone or changed after the SET was prepared`);
      return bytes.toString('utf8');
    });
    for (let rep = 1; rep <= meta.repeats; rep++) {
      const first = turns.length === 2 ? answerBody(path.join(S, `${task.id}.r${rep}.turn1.txt`), 'first-turn answer') : null;
      const answer = answerBody(path.join(S, `${task.id}.r${rep}.txt`), 'answer');
      jobs.push({ id: task.id, rep, items: scenario.rubric, turns, first, answer });
    }
  }
  if (!jobs.length) fail('JUDGE_EMPTY', `no task of ${S} has a scenario with the field rubric`);
  const judgeTask = judgeTaskText(rubric);
  const used = new Set();
  const tasks = jobs.map((job) => {
    const text = taskText({ turns: job.turns, first: job.first && job.first.body, items: job.items, answer: job.answer.body });
    return { key: newKey(used), id: job.id, rep: job.rep, text, task_sha256: sha256(text), answer_sha256: job.answer.sha };
  });
  const existed = fs.existsSync(D);
  let jmeta;
  try {
    fs.mkdirSync(D, { recursive: true });
    fs.writeFileSync(path.join(D, 'judge-task.md'), judgeTask);
    for (const t of tasks) {
      fs.mkdirSync(path.join(D, t.key));
      fs.writeFileSync(path.join(D, t.key, 'task.md'), t.text);
    }
    jmeta = {
      judge: canonPath(D),
      rubric_sha256: sha256(readBytes(path.join(root, ...RUBRIC_REL))),
      scenarios_sha256: scenarios.sha,
      judge_task_sha256: sha256(judgeTask),
      repeats: meta.repeats,
      tasks: tasks.map(({ key, id, rep, task_sha256, answer_sha256 }) => ({ key, id, rep, task_sha256, answer_sha256 })),
    };
    fs.writeFileSync(path.join(S, 'judge-meta.json'), `${JSON.stringify(jmeta, null, 2)}\n`);
  } catch (error) {
    if (existed) for (const name of fs.readdirSync(D)) fs.rmSync(path.join(D, name), { recursive: true, force: true });
    else fs.rmSync(D, { recursive: true, force: true });
    fs.rmSync(path.join(S, 'judge-meta.json'), { force: true });
    throw error;
  }
  return jmeta;
}

// ---------------------------------------------------------------- verdict

// judge-meta.json of the needed shape whose tasks resolve to scenarios with
// the field rubric.
function preparedShape(jm, scenarios) {
  if (!isPlainObject(jm) || typeof jm.judge !== 'string' || !Number.isInteger(jm.repeats) || !Array.isArray(jm.tasks) || !jm.tasks.length) return false;
  for (const k of ['rubric_sha256', 'scenarios_sha256', 'judge_task_sha256']) if (typeof jm[k] !== 'string' || !SHA.test(jm[k])) return false;
  const keys = new Set();
  for (const t of jm.tasks) {
    if (!isPlainObject(t) || typeof t.key !== 'string' || !KEY.test(t.key) || keys.has(t.key) || typeof t.id !== 'string'
        || !Number.isInteger(t.rep) || t.rep < 1 || t.rep > jm.repeats || typeof t.task_sha256 !== 'string' || typeof t.answer_sha256 !== 'string') return false;
    keys.add(t.key);
    const scenario = scenarios.find((s) => s.id === t.id);
    if (!scenario || !Array.isArray(scenario.rubric)) return false;
  }
  return true;
}

function formLines(file) {
  const bytes = readBytes(file);
  if (bytes === null) return null;
  const out = [];
  for (const line of bytes.toString('utf8').split('\n')) {
    if (!line.trim()) continue;
    try { out.push(JSON.parse(line)); } catch { return null; }
  }
  return out;
}

function judgeVerdict({ set, root = ROOT } = {}) {
  if (typeof set !== 'string' || !set || typeof root !== 'string' || !root) fail('JUDGE_BAD_ARGS', 'judgeVerdict needs the set directory (a string)');
  const S = path.resolve(set);
  const meta = setMeta(S);
  const rubric = loadRubricB(root);
  const jm = readJson(path.join(S, 'judge-meta.json'));
  const scenarios = scenariosOf(meta, isPlainObject(jm) ? jm.scenarios_sha256 : undefined);
  if (!preparedShape(jm, scenarios.list)) fail('JUDGE_NOT_PREPARED', `${path.join(S, 'judge-meta.json')} is missing or not of the judge-meta shape: run --prepare first`);
  const resultsFile = path.join(S, 'results.jsonl');
  const form = formLines(resultsFile);
  if (form === null) fail('JUDGE_NO_FORM', `${resultsFile} is missing or not JSON lines: run the K4 --verdict first`);
  if (form.some((r) => isPlainObject(r) && ('rubric' in r || 'rubric_repeats' in r))) fail('JUDGE_RESULTS_EXIST', `${resultsFile} already holds rubric lines`);
  for (const t of jm.tasks) {
    if (!form.some((r) => isPlainObject(r) && r.id === t.id && r.rep === t.rep && typeof r.verdict === 'string')) fail('JUDGE_NO_FORM', `${resultsFile} has no form line for ${t.id} repeat ${t.rep}`);
  }
  if (sha256(readBytes(path.join(root, ...RUBRIC_REL))) !== jm.rubric_sha256) fail('JUDGE_STALE', 'the rubric changed after the judge packet was prepared');
  const judgeTask = readBytes(path.join(jm.judge, 'judge-task.md'));
  if (judgeTask === null || sha256(judgeTask) !== jm.judge_task_sha256) fail('JUDGE_STALE', 'judge-task.md is gone or changed after the judge packet was prepared');
  const perAnswer = [];
  const byScenario = new Map();
  for (const t of jm.tasks) {
    const task = readBytes(path.join(jm.judge, t.key, 'task.md'));
    if (task === null || sha256(task) !== t.task_sha256) fail('JUDGE_STALE', `${t.key}/task.md is gone or changed after the judge packet was prepared`);
    const answer = readBytes(path.join(S, `${t.id}.r${t.rep}.txt`));
    if (answer === null || sha256(answer) !== t.answer_sha256) fail('JUDGE_STALE_INPUT', `the answer of ${t.id} repeat ${t.rep} is gone or changed after the judge packet was prepared`);
    const verdictFile = path.join(jm.judge, t.key, 'verdict.json');
    const verdictText = readBytes(verdictFile);
    if (verdictText === null) fail('JUDGE_MISSING_VERDICT', `no ${verdictFile}`);
    const items = scenarios.list.find((s) => s.id === t.id).rubric;
    let values;
    try {
      values = checkVerdict(verdictText.toString('utf8'), { rubric, scenarioItems: items, answer: splitBlock(answer.toString('utf8')).body });
    } catch (error) {
      if (error instanceof LiveError) error.message = `${error.message} (${verdictFile})`;
      throw error;
    }
    const graded = passRule({ rubric, scenarioItems: items, values });
    perAnswer.push({ id: t.id, rep: t.rep, rubric: { verdict: graded.verdict, failed: graded.failed, items: values } });
    if (!byScenario.has(t.id)) byScenario.set(t.id, { items, valuesList: [] });
    byScenario.get(t.id).valuesList.push(values);
  }
  const perScenario = [...byScenario].map(([id, { items, valuesList }]) => ({ id, rubric_repeats: repeatsVerdict({ rubric, scenarioItems: items, valuesList }) }));
  const records = [...perAnswer, ...perScenario];
  fs.appendFileSync(resultsFile, records.map((r) => `${JSON.stringify(r)}\n`).join(''));
  return records;
}

module.exports = { loadRubricB, passRule, checkVerdict, repeatsVerdict, prepareJudge, judgeVerdict };
