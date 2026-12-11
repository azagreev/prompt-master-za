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
//   - judges the gate by the items whose owner is in the registry of gate
//     pieces tests/contract/gate-pieces.json (#107, #115), the only source of
//     the gate set: no flag, parameter or environment variable sets it.
// Contract: tests/contract/rubric-judge.json (decisions D1-D19; #107: owner and gate, D17-D19;
// #115: the gate set is a repository file, D18). Every refusal is
// fail('JUDGE_...') and every check runs before anything is written.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { LiveError, EFFORTS, loadScenarios, splitBlock, insideDir, samePath, canonPath, gateCheck } = require('./lib');
const { validateEvals } = require('../skill-eval-core');
const { normalizeOutput } = require('../golden-assertions');

const ROOT = path.resolve(__dirname, '..', '..');
const RUBRIC_REL = ['tests', 'skill-evals', 'review-rubric.json'];
// The registry of gate pieces (D18, #115): this piece and the merged ones.
const GATE_REL = ['tests', 'contract', 'gate-pieces.json'];
// Rubric B items are picked by this prefix rule; its only owner is K5 (D9).
const RUBRIC_B_ID = /^B\d+$/;
const VALUES = ['да', 'нет', 'н/п'];
const [YES, NO, NA] = VALUES;
// An opaque key (D8, D15 c): random, independent of the scenario, the repeat
// and the position of the task.
const KEY = /^k[0-9a-f]{10}$/;
const SHA = /^[0-9a-f]{64}$/;
const NO_CRITICAL_YES = 'NO_CRITICAL_YES';
// The least quote (D15 a): non-space characters after the normalisation of D2.
const QUOTE_MIN = 12;
// The data line of task.md (D14): its first line, from hasData.
const DATA_LINE = { yes: 'Данные в запросе: есть', no: 'Данные в запросе: нет' };
// The name of a piece of the table of pieces of 0003 (#107, D17). The table
// itself lives outside the repository, so only the form is checked here.
const PIECE = /^K[1-9][0-9]*$/;
function pieceNumber(name) { return Number(name.slice(1)); }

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
  // Every rubric B item has an owner, the piece that added it (D17); the
  // schema keeps the form, the prefix rule keeps it required.
  const unowned = items.filter((i) => typeof i.owner !== 'string').map((i) => i.item_id);
  if (unowned.length) fail('JUDGE_BAD_RUBRIC', `${RUBRIC_REL.join('/')}: rubric B items without owner: ${unowned.join(', ')}`);
  return items.map((i) => ({
    id: i.item_id,
    critical: i.severity_floor === 'critical',
    na: i.not_applicable ? { when: i.not_applicable.when, text: i.not_applicable.text } : null,
    prompt: i.check_prompt,
    owner: i.owner,
  }));
}

// ------------------------------------------------------------- has data

// The one rule «есть данные» (0002, «Слой B»; D14): a scenario item with
// data: true or a non-empty list of attachments. Every other place (the data
// line of task.md, checkVerdict, passRule) gets its value.
function hasData(scenario) {
  if (!isPlainObject(scenario)) return false;
  const dataItem = Array.isArray(scenario.rubric) && scenario.rubric.some((i) => isPlainObject(i) && i.data === true);
  const attached = Array.isArray(scenario.attachments) && scenario.attachments.length > 0;
  return dataItem || attached;
}

// ------------------------------------------------------------- pass rule

// The gate set of the pure functions (D18): a non-empty list of distinct
// piece names. Its order does not change a verdict.
function checkPieces(pieces) {
  if (!Array.isArray(pieces) || !pieces.length || pieces.some((p) => typeof p !== 'string' || !PIECE.test(p)) || new Set(pieces).size !== pieces.length) {
    fail('JUDGE_BAD_ARGS', `pieces must be a non-empty list of distinct piece names ${PIECE}, got ${JSON.stringify(pieces)}`);
  }
}

// The registry of gate pieces (D18, #115): the one place that reads
// tests/contract/gate-pieces.json. A JSON object with the one key pieces (no
// key twice in the text); pieces is a non-empty list of piece names, distinct
// and ascending by the number of the piece (K2, K6, K10). Returned in the
// order of the file. That a name is a piece of the table of 0003, that no
// merged piece is missing and the match with main are kept by the test, the
// orchestrator and the review (limits), not here.
function loadGatePieces(root = ROOT) {
  const rel = GATE_REL.join('/');
  const bytes = readBytes(path.join(root, ...GATE_REL));
  if (bytes === null) fail('JUDGE_BAD_GATE', `${rel} is missing`);
  const text = bytes.toString('utf8');
  let doc = null;
  try { doc = JSON.parse(text); } catch { doc = null; }
  if (doc === null || repeatedKey(text) !== null || !isPlainObject(doc) || !sameKeys(doc, ['pieces'])) {
    fail('JUDGE_BAD_GATE', `${rel} must be a JSON object with exactly the key pieces, no key twice`);
  }
  const { pieces } = doc;
  if (!Array.isArray(pieces) || !pieces.length || pieces.some((p) => typeof p !== 'string' || !PIECE.test(p))) {
    fail('JUDGE_BAD_GATE', `${rel}: pieces must be a non-empty list of piece names ${PIECE}, got ${JSON.stringify(pieces)}`);
  }
  for (let i = 1; i < pieces.length; i++) {
    if (pieceNumber(pieces[i - 1]) >= pieceNumber(pieces[i])) {
      fail('JUDGE_BAD_GATE', `${rel}: pieces must be distinct and ascending by the number of the piece, got ${pieces[i - 1]} before ${pieces[i]}`);
    }
  }
  return [...pieces];
}

// The gate line (D18, #115): the first line of --verdict, copied into the PR
// summary word for word. «гейт: <pieces as given>; вне гейта: <piece> (<items>),
// …» — the owners of items outside pieces by the number of the piece, each with
// its rubric items (by rubric) and then its scenario items as
// <scenario id>/<item id> (by scenarios); «—» when there is none.
function gateLine({ pieces, rubric, scenarios } = {}) {
  checkPieces(pieces);
  if (!Array.isArray(rubric) || !Array.isArray(scenarios) || scenarios.some((s) => !isPlainObject(s) || !Array.isArray(s.rubric))) {
    fail('JUDGE_BAD_ARGS', 'gateLine needs pieces, rubric (loadRubricB) and scenarios [{ id, rubric }]');
  }
  const labelled = [
    ...rubric.map((item) => ({ item, label: isPlainObject(item) ? item.id : JSON.stringify(item) })),
    ...scenarios.flatMap((s) => s.rubric.map((item) => ({ item, label: `${s.id}/${isPlainObject(item) ? item.id : JSON.stringify(item)}` }))),
  ];
  const unowned = labelled.filter(({ item }) => !isPlainObject(item) || typeof item.owner !== 'string' || !PIECE.test(item.owner));
  if (unowned.length) fail('JUDGE_BAD_ARGS', `items without an owner ${PIECE}: ${unowned.map((u) => u.label).join(', ')}`);
  const outside = new Map();
  for (const { item, label } of labelled) {
    if (pieces.includes(item.owner)) continue;
    if (!outside.has(item.owner)) outside.set(item.owner, []);
    outside.get(item.owner).push(label);
  }
  const rest = [...outside.keys()].sort((a, b) => pieceNumber(a) - pieceNumber(b)).map((owner) => `${owner} (${outside.get(owner).join(', ')})`);
  return `гейт: ${pieces.join(', ')}; вне гейта: ${rest.length ? rest.join(', ') : '—'}`;
}

// Pass rule of 0002 on one answer, over the items of the gate only (D19): an
// item whose owner is in pieces (exact names). Critical: rubric items with
// critical and scenario items with data; they must be «да». Others: at most one
// «нет». «н/п» does not count; an item applicable only with data (na.when =
// no_data) does not count without data. An item outside the gate never enters
// the verdict; its «нет» is an observation { id, owner }. values must hold
// exactly the items, each one of VALUES (D15 d). At least one counted critical
// «да» of the gate is required (D6).
function passRule({ rubric, scenarioItems, values, hasData: data, pieces } = {}) {
  if (typeof data !== 'boolean' || !Array.isArray(rubric) || !Array.isArray(scenarioItems)) {
    fail('JUDGE_BAD_ARGS', 'passRule needs rubric, scenarioItems and hasData (a boolean from hasData(scenario))');
  }
  checkPieces(pieces);
  const unowned = [...rubric, ...scenarioItems].filter((i) => !isPlainObject(i) || typeof i.owner !== 'string' || !PIECE.test(i.owner));
  if (unowned.length) fail('JUDGE_BAD_ARGS', `items without an owner ${PIECE}: ${unowned.map((i) => (isPlainObject(i) ? i.id : JSON.stringify(i))).join(', ')}`);
  const ids = [...rubric.map((i) => i.id), ...scenarioItems.map((i) => i.id)];
  if (!isPlainObject(values) || !sameKeys(values, ids) || ids.some((id) => !VALUES.includes(values[id]))) {
    fail('JUDGE_BAD_VERDICT', `values must hold exactly the items ${ids.join(', ')}, each one of ${VALUES.join(', ')}`);
  }
  const failed = [];
  const others = [];
  const observations = [];
  let criticalYes = 0;
  const count = (id, critical, owner) => {
    const v = values[id];
    if (!pieces.includes(owner)) {
      if (v === NO) observations.push({ id, owner });
      return;
    }
    if (v === NA) return;
    if (critical) {
      if (v === YES) criticalYes++;
      else failed.push(id);
    } else if (v === NO) others.push(id);
  };
  for (const item of rubric) {
    if (item.na && item.na.when === 'no_data' && !data) continue;
    count(item.id, item.critical, item.owner);
  }
  for (const item of scenarioItems) count(item.id, item.data === true, item.owner);
  if (others.length > 1) failed.push(...others);
  if (!criticalYes) failed.push(NO_CRITICAL_YES);
  return { verdict: failed.length ? 'FAIL' : 'PASS', failed, observations };
}

// Verdict over repeats (D7, D12): every answer by passRule, PASS by a strict
// majority of meta.repeats; one values map per repeat, no smaller denominator.
function repeatsVerdict({ rubric, scenarioItems, valuesList, repeats, hasData: data, pieces } = {}) {
  checkPieces(pieces);
  if (!Number.isInteger(repeats) || repeats < 1 || !Array.isArray(valuesList) || valuesList.length !== repeats) {
    fail('JUDGE_BAD_ARGS', `repeatsVerdict needs one values map per repeat (repeats ${JSON.stringify(repeats)})`);
  }
  const answers = valuesList.map((values) => passRule({ rubric, scenarioItems, values, hasData: data, pieces }).verdict);
  const passes = answers.filter((v) => v === 'PASS').length;
  return { verdict: passes * 2 > repeats ? 'PASS' : 'FAIL', passes, of: repeats, answers };
}

// ------------------------------------------------------------ verdict file

// The first key met twice in one object of a JSON text, or null (D15 b).
// JSON.parse keeps the last of two equal keys, so the text itself is scanned;
// it is called only on a text JSON.parse accepted.
function repeatedKey(text) {
  let i = 0;
  const space = () => { while (i < text.length && ' \t\n\r'.includes(text[i])) i++; };
  const string = () => {
    const from = i++;
    while (text[i] !== '"') i += text[i] === '\\' ? 2 : 1;
    i++;
    return JSON.parse(text.slice(from, i));
  };
  const value = () => {
    space();
    if (text[i] === '{') {
      i++;
      space();
      if (text[i] === '}') { i++; return null; }
      const seen = new Set();
      for (;;) {
        space();
        const key = string();
        if (seen.has(key)) return key;
        seen.add(key);
        space();
        i++; // :
        const inner = value();
        if (inner !== null) return inner;
        space();
        if (text[i++] === '}') return null;
      }
    }
    if (text[i] === '[') {
      i++;
      space();
      if (text[i] === ']') { i++; return null; }
      for (;;) {
        const inner = value();
        if (inner !== null) return inner;
        space();
        if (text[i++] === ']') return null;
      }
    }
    if (text[i] === '"') { string(); return null; }
    while (i < text.length && !',}] \t\n\r'.includes(text[i])) i++;
    return null;
  };
  return value();
}

// The text of <key>/verdict.json -> { values: { <id>: value }, signals }.
// Exactly the items of rubric B and of the scenario, each { value, quote }, no
// key twice in any object (D15 b); «н/п» only where D3 allows it; without data
// an item with na.when = no_data is «н/п» whatever the judge wrote, with the
// signal <id>_overridden when it wrote something else (D14); a quote is at
// least QUOTE_MIN non-space characters of the body of the graded answer (D2,
// D15 a).
function checkVerdict(text, { rubric, scenarioItems, answer, hasData: data } = {}) {
  if (typeof text !== 'string' || typeof answer !== 'string' || typeof data !== 'boolean' || !Array.isArray(rubric) || !Array.isArray(scenarioItems)) {
    fail('JUDGE_BAD_ARGS', 'checkVerdict needs the text, rubric, scenarioItems, answer and hasData (a boolean from hasData(scenario))');
  }
  let json = null;
  try { json = JSON.parse(text); } catch { json = null; }
  const twice = json === null ? null : repeatedKey(text);
  if (twice !== null) fail('JUDGE_BAD_VERDICT', `the key ${JSON.stringify(twice)} is repeated in one object of the verdict`);
  if (!isPlainObject(json) || !sameKeys(json, ['items']) || !isPlainObject(json.items)) {
    fail('JUDGE_BAD_VERDICT', 'a verdict must be a JSON object { "items": { "<id>": { "value", "quote" } } }');
  }
  const ids = [...rubric.map((i) => i.id), ...scenarioItems.map((i) => i.id)];
  for (const key of Object.keys(json.items)) {
    if (!ids.includes(key)) fail('JUDGE_BAD_VERDICT', `unknown item ${JSON.stringify(key)} (items: ${ids.join(', ')})`);
  }
  const body = flat(answer);
  const values = {};
  const signals = [];
  for (const id of ids) {
    const entry = json.items[id];
    if (!isPlainObject(entry) || !sameKeys(entry, ['value', 'quote'])) fail('JUDGE_BAD_VERDICT', `item ${id} is missing or not exactly { "value", "quote" }`);
    if (!VALUES.includes(entry.value)) fail('JUDGE_BAD_VERDICT', `item ${id}: value ${JSON.stringify(entry.value)} is not one of ${VALUES.join(', ')}`);
    if (typeof entry.quote !== 'string') fail('JUDGE_BAD_VERDICT', `item ${id}: quote must be a string`);
    const item = rubric.find((r) => r.id === id);
    if (item && item.na && item.na.when === 'no_data' && !data) {
      // No data: the harness decided, the judge's value is not counted (D14).
      values[id] = NA;
      if (entry.value !== NA) signals.push(`${id.toLowerCase()}_overridden`);
      continue;
    }
    if (entry.value === NA && !(item && item.na && item.na.when === 'judge')) fail('JUDGE_BAD_VERDICT', `item ${id} cannot be ${NA}`);
    const quote = flat(entry.quote);
    if (entry.value !== NA || quote) {
      if (quote.replace(/\s/g, '').length < QUOTE_MIN) fail('JUDGE_BAD_QUOTE', `item ${id}: ${entry.value} needs a quote of at least ${QUOTE_MIN} non-space characters from the answer`);
      if (!body.includes(quote)) fail('JUDGE_BAD_QUOTE', `item ${id}: the quote is not in the graded answer: ${JSON.stringify(entry.quote.slice(0, 80))}`);
    }
    values[id] = entry.value;
  }
  return { values, signals };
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

// The judged pairs (D12): the tasks of meta.json whose scenario has the field
// rubric x repeats 1..meta.repeats, in that order. Both steps call it;
// judge-meta.json only links a key to a pair.
function judgedPairs(meta, scenarios) {
  const pairs = [];
  for (const task of meta.tasks) {
    const scenario = scenarios.find((s) => s.id === task.id);
    if (!scenario || !Array.isArray(scenario.rubric)) continue;
    for (let rep = 1; rep <= meta.repeats; rep++) pairs.push({ task, scenario, rep });
  }
  return pairs;
}

// The body of an answer file without the blocks of read files (lib.splitBlock,
// D16).
function answerBody(file, what) {
  const bytes = readBytes(file);
  if (bytes === null) fail('JUDGE_MISSING_ANSWER', `no ${what} ${file}`);
  const body = splitBlock(bytes.toString('utf8')).body;
  if (!body.trim()) fail('JUDGE_EMPTY_ANSWER', `${what} ${file} is empty or blank without the blocks of read files`);
  return { body, sha: sha256(bytes) };
}

// ---------------------------------------------------------------- packet

// judge-task.md: the pinned copy tests/contract/rubric-b-text.json judgeTask
// for the rubric of the repository (D13).
function judgeTaskText(rubric) {
  const lines = [
    '# Оценка ответа по рубрике B',
    '',
    'Тебе дан ключ KEY. Читай только этот файл и KEY/task.md в этой папке; другие файлы и папки не открывай.',
    'В KEY/task.md — строка о данных, запрос пользователя (с вложениями), для двух ходов — первый ответ ассистента и второй ход, сценарные пункты и раздел «Ответ для оценки».',
    'Оцени только раздел «Ответ для оценки»: каждый пункт рубрики ниже и каждый сценарный пункт из KEY/task.md.',
    '',
    `Значения: «${YES}», «${NO}» или «${NA}». «${NA}» — только у пунктов, где ниже указано условие «${NA}», и только когда оно выполнено; у сценарных пунктов «${NA}» нет.`,
    `Есть ли в запросе данные, уже решено: первая строка KEY/task.md — «${DATA_LINE.yes}» или «${DATA_LINE.no}». Не переоценивай её.`,
    `Цитата: у «${YES}» и «${NO}» — одна цитата дословно из раздела «Ответ для оценки» (не из запроса и не из первого хода), не короче ${QUOTE_MIN} непробельных символов; у «${NA}» — пустая строка или такая же цитата.`,
    'Цитата, которой нет в ответе, слишком короткая цитата, пропущенный, повторённый, лишний или неизвестный пункт делают весь вердикт недействительным.',
    '',
    'Запиши KEY/verdict.json ровно такой формы (все пункты рубрики и все сценарные пункты, каждый один раз, без других ключей):',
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

// <key>/task.md: the pinned template task.one / task.two (D13); its first line
// is the data line from hasData (D14). Nothing in it depends on the repeat or
// the position of the task (D15 c).
function taskText({ data, turns, first, items, answer }) {
  const parts = [data ? DATA_LINE.yes : DATA_LINE.no, '## Запрос пользователя (ход 1)', turns[0].replace(/\s+$/, '')];
  if (first !== null) {
    parts.push('## Ответ ассистента (ход 1)', first.replace(/\s+$/, ''), '## Запрос пользователя (ход 2)', turns[1].replace(/\s+$/, ''));
  }
  parts.push('## Сценарные пункты', items.map((i) => `${i.id}: ${i.text}`).join('\n'), '## Ответ для оценки', answer.replace(/\s+$/, ''));
  return `${parts.join('\n\n')}\n`;
}

// An opaque key (D15 c): random, unique in the packet.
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

function prepareJudge({ set, judge, root = ROOT, model = null, effort = null } = {}) {
  if (typeof set !== 'string' || !set || typeof judge !== 'string' || !judge || typeof root !== 'string' || !root) {
    fail('JUDGE_BAD_ARGS', 'prepareJudge needs set and judge directories (strings)');
  }
  // The model and effort the orchestrator runs the judge at: optional, written
  // to judge-meta.json (null = not stated), so that judge-meta.json says what judged it.
  if (model !== null && (typeof model !== 'string' || !model.trim())) fail('JUDGE_BAD_ARGS', `judge model must be a non-empty string, got ${JSON.stringify(model)}`);
  if (effort !== null && !EFFORTS.includes(effort)) fail('JUDGE_BAD_ARGS', `judge effort must be one of ${EFFORTS.join(', ')}, got ${JSON.stringify(effort)}`);
  const S = path.resolve(set);
  const D = path.resolve(judge);
  const meta = setMeta(S);
  const rubric = loadRubricB(root);
  if (fs.existsSync(path.join(S, 'judge-meta.json'))) fail('JUDGE_ALREADY_PREPARED', `${path.join(S, 'judge-meta.json')} exists: the SET is already prepared for the judge`);
  if (fs.existsSync(D) && (!fs.statSync(D).isDirectory() || fs.readdirSync(D).length)) fail('JUDGE_BAD_DIR', `${D} must not exist or be an empty directory`);
  const anchor = nearestExisting(D);
  if (anchor !== null && (samePath(anchor, S) || insideDir(S, anchor))) fail('JUDGE_BAD_DIR', `${D} is the SET or inside it: the judge must not see the SET`);
  const scenarios = scenariosOf(meta);
  const turnsOf = new Map();
  const jobs = [];
  for (const { task, scenario, rep } of judgedPairs(meta, scenarios.list)) {
    if (!turnsOf.has(task.id)) {
      turnsOf.set(task.id, (Array.isArray(task.turns_sha256) ? task.turns_sha256 : []).map((expected, i) => {
        const file = path.join(S, task.id, `turn-${i + 1}.txt`);
        const bytes = readBytes(file);
        if (bytes === null || sha256(bytes) !== expected) fail('JUDGE_STALE_INPUT', `${file} is gone or changed after the SET was prepared`);
        return bytes.toString('utf8');
      }));
    }
    const turns = turnsOf.get(task.id);
    const first = turns.length === 2 ? answerBody(path.join(S, `${task.id}.r${rep}.turn1.txt`), 'first-turn answer') : null;
    const answer = answerBody(path.join(S, `${task.id}.r${rep}.txt`), 'answer');
    jobs.push({ id: task.id, rep, data: hasData(scenario), items: scenario.rubric, turns, first, answer });
  }
  if (!jobs.length) fail('JUDGE_EMPTY', `no task of ${S} has a scenario with the field rubric`);
  const judgeTask = judgeTaskText(rubric);
  const used = new Set();
  const tasks = jobs.map((job) => {
    const text = taskText({ data: job.data, turns: job.turns, first: job.first && job.first.body, items: job.items, answer: job.answer.body });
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
      judge_model: model === null ? null : model.trim(),
      judge_effort: effort,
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

// judge-meta.json of the needed shape (types, keys unique); its pairs are
// matched against meta.json separately (D12).
function preparedShape(jm) {
  if (!isPlainObject(jm) || typeof jm.judge !== 'string' || !Number.isInteger(jm.repeats) || !Array.isArray(jm.tasks) || !jm.tasks.length) return false;
  for (const k of ['rubric_sha256', 'scenarios_sha256', 'judge_task_sha256']) if (typeof jm[k] !== 'string' || !SHA.test(jm[k])) return false;
  const keys = new Set();
  for (const t of jm.tasks) {
    if (!isPlainObject(t) || typeof t.key !== 'string' || !KEY.test(t.key) || keys.has(t.key) || typeof t.id !== 'string'
        || !Number.isInteger(t.rep) || typeof t.task_sha256 !== 'string' || typeof t.answer_sha256 !== 'string') return false;
    keys.add(t.key);
  }
  return true;
}

// The entries of judge-meta.json by pair, after they are matched one to one
// with the judged pairs and jm.repeats with meta.repeats (D12).
function matchPairs(jm, meta, pairs) {
  const name = (id, rep) => `${id} repeat ${rep}`;
  const want = new Set(pairs.map((p) => name(p.task.id, p.rep)));
  const byPair = new Map();
  const twice = [];
  for (const t of jm.tasks) {
    const k = name(t.id, t.rep);
    if (byPair.has(k)) twice.push(k);
    else byPair.set(k, t);
  }
  const extra = [...byPair.keys()].filter((k) => !want.has(k));
  const missing = [...want].filter((k) => !byPair.has(k));
  if (jm.repeats !== meta.repeats || extra.length || missing.length || twice.length) {
    fail('JUDGE_META_MISMATCH', `judge-meta.json does not match meta.json: repeats ${jm.repeats} (meta ${meta.repeats}); missing: ${missing.join(', ') || 'none'}; twice: ${twice.join(', ') || 'none'}; extra: ${extra.join(', ') || 'none'}`);
  }
  return byPair;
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

// The first line of --verdict (#116): for a gate, the pieces line with the
// inputs of the gate; for anything else «разведка, не гейт: <reasons>; куски:
// <the pieces line without «гейт: »>» — never a line that starts with «гейт:».
function headLine({ gate, scope } = {}) {
  if (typeof gate !== 'string' || !isPlainObject(scope) || !Array.isArray(scope.reasons)) fail('JUDGE_BAD_ARGS', 'headLine needs the records of judgeVerdict (gate and scope)');
  if (scope.gate === true && !scope.reasons.length) return `${gate}; сценарии: ${scope.scenarios}, повторы: ${scope.repeats}, модель: ${scope.model}, effort: ${scope.effort}`;
  return `разведка, не гейт: ${scope.reasons.join('; ') || 'не подтверждён'}; куски: ${gate.replace(/^гейт: /, '')}`;
}

function judgeVerdict(args = {}) {
  // No pieces parameter (D18, #115): a caller who thinks it sets the gate learns it does not.
  if (isPlainObject(args) && Object.prototype.hasOwnProperty.call(args, 'pieces')) fail('JUDGE_BAD_ARGS', `judgeVerdict takes no pieces: the gate set is ${GATE_REL.join('/')}`);
  const { set, root = ROOT } = isPlainObject(args) ? args : {};
  if (typeof set !== 'string' || !set || typeof root !== 'string' || !root) fail('JUDGE_BAD_ARGS', 'judgeVerdict needs the set directory (a string)');
  const gate = loadGatePieces(root);
  const S = path.resolve(set);
  const meta = setMeta(S);
  const rubric = loadRubricB(root);
  const jm = readJson(path.join(S, 'judge-meta.json'));
  const scenarios = scenariosOf(meta, isPlainObject(jm) ? jm.scenarios_sha256 : undefined);
  if (!preparedShape(jm)) fail('JUDGE_NOT_PREPARED', `${path.join(S, 'judge-meta.json')} is missing or not of the judge-meta shape: run --prepare first`);
  const pairs = judgedPairs(meta, scenarios.list);
  const byPair = matchPairs(jm, meta, pairs);
  const resultsFile = path.join(S, 'results.jsonl');
  const form = formLines(resultsFile);
  if (form === null) fail('JUDGE_NO_FORM', `${resultsFile} is missing or not JSON lines: run the K4 --verdict first`);
  if (form.some((r) => isPlainObject(r) && ('rubric' in r || 'rubric_repeats' in r))) fail('JUDGE_RESULTS_EXIST', `${resultsFile} already holds rubric lines`);
  for (const { task, rep } of pairs) {
    if (!form.some((r) => isPlainObject(r) && r.id === task.id && r.rep === rep && typeof r.verdict === 'string')) fail('JUDGE_NO_FORM', `${resultsFile} has no form line for ${task.id} repeat ${rep}`);
  }
  if (sha256(readBytes(path.join(root, ...RUBRIC_REL))) !== jm.rubric_sha256) fail('JUDGE_STALE', 'the rubric changed after the judge packet was prepared');
  const judgeTask = readBytes(path.join(jm.judge, 'judge-task.md'));
  if (judgeTask === null || sha256(judgeTask) !== jm.judge_task_sha256) fail('JUDGE_STALE', 'judge-task.md is gone or changed after the judge packet was prepared');
  const perAnswer = [];
  const byScenario = new Map();
  for (const { task, scenario, rep } of pairs) {
    const t = byPair.get(`${task.id} repeat ${rep}`);
    const taskBytes = readBytes(path.join(jm.judge, t.key, 'task.md'));
    if (taskBytes === null || sha256(taskBytes) !== t.task_sha256) fail('JUDGE_STALE', `${t.key}/task.md is gone or changed after the judge packet was prepared`);
    const answer = readBytes(path.join(S, `${task.id}.r${rep}.txt`));
    if (answer === null || sha256(answer) !== t.answer_sha256) fail('JUDGE_STALE_INPUT', `the answer of ${task.id} repeat ${rep} is gone or changed after the judge packet was prepared`);
    const verdictFile = path.join(jm.judge, t.key, 'verdict.json');
    const verdictText = readBytes(verdictFile);
    if (verdictText === null) fail('JUDGE_MISSING_VERDICT', `no ${verdictFile}`);
    const data = hasData(scenario);
    const split = splitBlock(answer.toString('utf8'));
    let checked;
    try {
      checked = checkVerdict(verdictText.toString('utf8'), { rubric, scenarioItems: scenario.rubric, answer: split.body, hasData: data });
    } catch (error) {
      if (error instanceof LiveError) error.message = `${error.message} (${verdictFile})`;
      throw error;
    }
    const signals = [...checked.signals, ...(split.misplaced ? ['read_files_misplaced'] : [])];
    const graded = passRule({ rubric, scenarioItems: scenario.rubric, values: checked.values, hasData: data, pieces: gate });
    perAnswer.push({ id: task.id, rep, rubric: { verdict: graded.verdict, failed: graded.failed, items: checked.values, signals, observations: graded.observations, pieces: gate } });
    if (!byScenario.has(task.id)) byScenario.set(task.id, { scenario, data, valuesList: [] });
    byScenario.get(task.id).valuesList.push(checked.values);
  }
  const perScenario = [...byScenario].map(([id, { scenario, data, valuesList }]) => ({
    id,
    rubric_repeats: repeatsVerdict({ rubric, scenarioItems: scenario.rubric, valuesList, repeats: meta.repeats, hasData: data, pieces: gate }),
  }));
  const records = [...perAnswer, ...perScenario];
  const line = gateLine({ pieces: gate, rubric, scenarios: [...byScenario].map(([id, { scenario }]) => ({ id, rubric: scenario.rubric })) });
  // #116: a SET is a gate only when its meta.json matches the repository
  // (lib.gateCheck: --gate, the scenarios and routes files, the set of
  // scenarios, the repeats, the model, the effort); otherwise it is a reconnaissance.
  const scope = { ...gateCheck({ meta, repo: root }), scenarios: meta.tasks.length, repeats: meta.repeats, model: meta.model, effort: meta.effort };
  fs.appendFileSync(resultsFile, records.map((r) => `${JSON.stringify(r)}\n`).join(''));
  // Neither goes to results.jsonl: gate — the pieces line (gateLine); scope —
  // { gate, reasons, scenarios, repeats, model, effort }; headLine(records) is the
  // first line of --verdict, copied into the PR summary.
  Object.defineProperty(records, 'gate', { value: line, enumerable: false });
  Object.defineProperty(records, 'scope', { value: scope, enumerable: false });
  return records;
}

module.exports = { loadRubricB, loadGatePieces, gateLine, headLine, hasData, passRule, checkVerdict, repeatsVerdict, prepareJudge, judgeVerdict };
