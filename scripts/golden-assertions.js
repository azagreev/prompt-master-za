function isReasoningLeakPattern(pattern) {
  return /step\[ -\]by\[ -\]step|шаг за шагом|chain\[ -\]of\[ -\]thought|chain of thought|<thinking>|think through/i.test(
    pattern
  );
}

const CLAUSE_BOUNDARY =
  /[.!?;\n]+|(?:,\s*|[—–-]\s*|\s+)(?:but|however|yet|although|though|но|однако|зато)\s+/giu;

const LOCAL_NEGATION = new RegExp(
  [
    "do\\s+not",
    "don't",
    'must\\s+not',
    'should\\s+not',
    'never',
    'without',
    'avoid(?:ing)?',
    'forbid(?:den|s|ding)?',
    'не\\s+(?:должен|должна|должно|должны|следует)(?=\\s|$|[,:])',
    'не(?=\\s|$|[,:])',
    'нельзя(?=\\s|$|[,:])',
    'никогда(?=\\s|$|[,:])',
    'без(?=\\s|$|[,:])',
    'избегай(?:те)?(?=\\s|$|[,:])',
    'запрещено(?=\\s|$|[,:])',
  ].join('|'),
  'iu'
);

function clauseBounds(text, index) {
  let start = 0;
  let end = text.length;
  for (const match of text.matchAll(CLAUSE_BOUNDARY)) {
    const boundaryStart = match.index || 0;
    const boundaryEnd = boundaryStart + match[0].length;
    if (boundaryEnd <= index) start = boundaryEnd;
    else if (boundaryStart >= index) {
      end = boundaryStart;
      break;
    }
  }
  return { start, end };
}

function hasNegationBefore(text, index) {
  const { start } = clauseBounds(text, index);
  return LOCAL_NEGATION.test(text.slice(start, index));
}

function isLocallyNegated(text, index, matchLength) {
  if (hasNegationBefore(text, index)) return true;
  const { end } = clauseBounds(text, index);
  const after = text.slice(index + matchLength, end);
  return /^[^,:]{0,50}(?:\b(?:is|are)\s+forbidden\b|\b(?:must|should)\s+not\b|запрещено|нельзя)/iu.test(after);
}

function compilePattern(pattern, flags) {
  try {
    return { regex: new RegExp(pattern, flags) };
  } catch (error) {
    return { error: error.message };
  }
}

function hasForbiddenMatch(text, pattern) {
  const compiled = compilePattern(pattern, 'ig');
  if (compiled.error) return true;
  const matches = [...text.matchAll(compiled.regex)];
  if (!matches.length) return false;
  if (!isReasoningLeakPattern(pattern)) return true;
  return matches.some((match) => !isLocallyNegated(text, match.index || 0, match[0].length));
}

// Закрытая схема полей сценария golden (#75): имя -> { required, text }, где
// text — инвариант значения. Владелец формата — этот модуль; другие куски
// (обвязка K4 scripts/live/) импортируют scenarioFieldErrors и своих списков
// полей не держат. Новое поле куска добавляется сюда.
const SCENARIO_SCHEMA = {
  id: { required: true, text: 'непустая строка, уникальна в файле' },
  request: { required: false, text: 'строка: первый ход пользователя' },
  mustMatch: { required: false, text: 'непустой массив корректных regex; у сценария хотя бы одно утверждение mustMatch или mustNotMatch' },
  mustNotMatch: { required: false, text: 'непустой массив корректных regex' },
  tier: { required: false, text: '{ mustMatch?, mustNotMatch? }: по ярусу form | meaning на каждое утверждение поля' },
  why: { required: false, text: 'строка: зачем сценарий; не судится' },
  ac: { required: false, text: 'массив ключей tests/golden/ac-conditions.json (у deck-* обязателен, проверяет scripts/test-golden-regex.js)' },
  route: { required: false, text: 'собственный ключ scripts/live/routes.json (у deck-* обязателен, проверяет scripts/test-golden-regex.js)' },
  attachments: { required: false, text: 'массив имён файлов из tests/fixtures/attachments/ (живой прогон K4)' },
  checkNumbers: { required: false, text: "строка 'forbid' | 'allow' — режим скрипта A4 scripts/lib/prompt-numbers.js по ответу сценария в живом прогоне (K9, docs/specs/0002 «A4 — скрипт без модели»): forbid — цель сама читает файл, отличительное число вложения в промпте — провал; allow — данные дословной таблицей, число строки таблицы без источника — провал; провал — ярус form, unverified[] — ярус meaning (scripts/live/lib.js verdictSet)" },
  followUp: { required: false, text: 'непустая строка: второй ход пользователя (живой прогон K4)' },
  rubric: { required: false, text: 'массив из 3–5 объектов { id, text, data, owner } без других ключей: id — S1…S9, уникален в сценарии; text — непустая строка; data — boolean (пункт о данных критичен); owner — кусок таблицы кусков docs/specs/0003, который добавил пункт (K<n>, #107): судья рубрики считает пункт в гейте, только если owner есть в реестре tests/contract/gate-pieces.json (#115); сценарные пункты судьи рубрики B (K5, docs/specs/0002 «Слой B»); закреплённая копия с checked_on и badSamples — golden.scenarios.<id> ровно одного контракта tests/contract/*.json (общая проверка рубрик scripts/test-golden-regex.js, мера S4, 0003 п.11, #108)' },
  evidence: { required: false, text: 'непустой массив объектов { mustMatch, request } без других ключей: mustMatch — индекс утверждения mustMatch (один раз), request — литерал, которым это утверждение совпадает; литерал стоит в request сценария отдельным словом и в шаблоне утверждения (исключение п.8 0003 «образец совпадения дословно задан запросом», #103; ярус по живой базе проверяет scripts/test-golden-regex.js)' },
  deck: { required: false, text: 'объект { slides, decision, ownPlan } без других ключей (у deck-* обязателен, #137, решение владельца 2026-12-09 «Поля в сценарии вместо regex»): slides — целое ≥ 1, число слайдов или карточек из запроса, или null, если запрос его не называет; верхняя граница из запроса («не больше 6») заполняется этим числом; decision — boolean: вся цель колоды — решение аудитории (утвердить, одобрить, выбрать); ownPlan — boolean: пользователь дал свой план или текст слайдов. Заполняет автор сценария, ревью сверяет с запросом; условия AC-5 и AC-5-split выводятся из поля (fields в tests/golden/ac-conditions.json, deckConditionHolds), а не из текста запроса; обязательность у deck-* и вывод ac проверяет scripts/test-golden-regex.js' },
  rule_clauses: { required: false, text: 'непустой массив объектов { source, section, lead, clauses } без других ключей: source — путь файла-владельца правила от корня репозитория, section — заголовок «## …» в нём, lead — начало абзаца правила (ровно один абзац раздела) или строки таблицы (lead начинается с «|», ровно одна строка раздела); clauses — непустой массив { text, witness } или { text, not_in_answer }: text — предложение абзаца, witness — корректный regex яруса meaning (проходит на каждом проходящем образце сценария), not_in_answer — строка «<слой>: <почему>», слой держит клаузу вне ответа и взят из закрытого множества: пункт рубрики этого сценария (S1…), пункт рубрики B (B1…), тег проверки куска K<n>-NN из scripts/test-*.js, reference или limits (что слой существует, проверяет scripts/test-golden-regex.js) (0003 п.12, #120; обязательно у каждого сценария с полем rubric — мера S4; какие абзацы разобрать, задаёт контракт куска: golden.scenarios.<id>.rule_units; множество предложений и свидетелей проверяет scripts/test-golden-regex.js)' },
};

// Режимы A4 (K9): значения поля checkNumbers; тот же список — MODES в
// scripts/lib/prompt-numbers.js (сверяет scripts/test-grounding.js, K9-05).
const CHECK_NUMBERS_MODES = ['forbid', 'allow'];

// Проверка полей одного сценария по схеме: поле вне схемы и отсутствующее
// обязательное поле. Значения утверждений проверяет validateScenarios.
function scenarioFieldErrors(scenario) {
  if (!scenario || typeof scenario !== 'object' || Array.isArray(scenario)) return ['scenario must be an object'];
  const label = typeof scenario.id === 'string' && scenario.id ? scenario.id : 'scenario';
  const errors = [];
  for (const key of Object.keys(scenario)) {
    if (!Object.prototype.hasOwnProperty.call(SCENARIO_SCHEMA, key)) errors.push(`${label}: unknown field ${JSON.stringify(key)} (schema: SCENARIO_SCHEMA in scripts/golden-assertions.js)`);
  }
  for (const [key, def] of Object.entries(SCENARIO_SCHEMA)) {
    if (def.required && !(key in scenario)) errors.push(`${label}: missing required field ${JSON.stringify(key)}`);
  }
  return errors;
}

function validateScenarios(scenarios) {
  const errors = [];
  if (!Array.isArray(scenarios) || scenarios.length === 0) {
    return ['scenarios must be a non-empty array'];
  }

  const seen = new Set();
  for (const [index, scenario] of scenarios.entries()) {
    const label = scenario?.id || `index ${index}`;
    if (!scenario || typeof scenario !== 'object') {
      errors.push(`scenario at index ${index} must be an object`);
      continue;
    }
    if (typeof scenario.id !== 'string' || !scenario.id.trim()) {
      errors.push(`scenario at index ${index} has an empty id`);
    } else if (seen.has(scenario.id)) {
      errors.push(`duplicate scenario id: ${scenario.id}`);
    } else {
      seen.add(scenario.id);
    }

    for (const error of scenarioFieldErrors(scenario)) if (!/missing required field "id"/.test(error)) errors.push(error);

    let assertionCount = 0;
    for (const field of ['mustMatch', 'mustNotMatch']) {
      if (!(field in scenario)) continue;
      if (!Array.isArray(scenario[field]) || scenario[field].length === 0) {
        errors.push(`${label}: ${field} must be a non-empty array when present`);
        continue;
      }
      assertionCount += scenario[field].length;
      for (const [patternIndex, pattern] of scenario[field].entries()) {
        if (typeof pattern !== 'string' || !pattern.trim()) {
          errors.push(`${label}: ${field}[${patternIndex}] must be a non-empty regex string`);
          continue;
        }
        const compiled = compilePattern(pattern, 'i');
        if (compiled.error) {
          errors.push(`${label}: malformed ${field}[${patternIndex}] /${pattern}/: ${compiled.error}`);
        }
      }
    }
    if (assertionCount === 0) errors.push(`${label}: no assertions defined`);
    if ('tier' in scenario) errors.push(...tierErrors(scenario, label));
    if ('rubric' in scenario) errors.push(...rubricErrors(scenario.rubric, label));
    if ('evidence' in scenario) errors.push(...evidenceErrors(scenario, label));
    if ('checkNumbers' in scenario && !CHECK_NUMBERS_MODES.includes(scenario.checkNumbers)) errors.push(`${label}: checkNumbers must be one of ${CHECK_NUMBERS_MODES.join(' | ')}, got ${JSON.stringify(scenario.checkNumbers)}`);
    if ('rule_clauses' in scenario) errors.push(...ruleClauseErrors(scenario.rule_clauses, label));
    if ('deck' in scenario) errors.push(...deckFieldErrors(scenario.deck, label));
  }
  return errors;
}

// Поле deck (#137): форма значения. Обязательность у deck-* и вывод ac из поля
// проверяет scripts/test-golden-regex.js.
const DECK_KEYS = ['slides', 'decision', 'ownPlan'];
function deckFieldErrors(deck, label) {
  if (!deck || typeof deck !== 'object' || Array.isArray(deck)) return [`${label}: deck must be an object { slides, decision, ownPlan }`];
  const errors = [];
  for (const key of Object.keys(deck)) if (!DECK_KEYS.includes(key)) errors.push(`${label}: deck unknown key ${JSON.stringify(key)}`);
  for (const key of DECK_KEYS) if (!(key in deck)) errors.push(`${label}: deck.${key} is missing`);
  if ('slides' in deck && deck.slides !== null && !(Number.isInteger(deck.slides) && deck.slides >= 1)) errors.push(`${label}: deck.slides must be an integer ≥ 1 or null, got ${JSON.stringify(deck.slides)}`);
  for (const key of ['decision', 'ownPlan']) if (key in deck && typeof deck[key] !== 'boolean') errors.push(`${label}: deck.${key} must be boolean, got ${JSON.stringify(deck[key])}`);
  return errors;
}

// Условие AC по полю deck (#137): fields = { anyOf: { decision?: true, slidesAtLeast?: n,
// slidesOver?: n }, noneOf?: { ownPlan?: true } }. Выполнено, когда выполнен хоть один член
// anyOf и ни один член noneOf. Без поля deck условие не выполнено (отсутствие поля ловит
// scripts/test-golden-regex.js).
const DECK_ANY_KEYS = ['decision', 'slidesAtLeast', 'slidesOver'];
const DECK_NONE_KEYS = ['ownPlan'];
function deckConditionErrors(fields, label) {
  const errors = [];
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) return [`${label}: fields must be an object { anyOf, noneOf? }`];
  for (const key of Object.keys(fields)) if (!['anyOf', 'noneOf'].includes(key)) errors.push(`${label}: fields unknown key ${JSON.stringify(key)}`);
  const any = fields.anyOf;
  if (!any || typeof any !== 'object' || Array.isArray(any) || !Object.keys(any).length) errors.push(`${label}: fields.anyOf must be a non-empty object`);
  else for (const [k, v] of Object.entries(any)) {
    if (!DECK_ANY_KEYS.includes(k)) errors.push(`${label}: fields.anyOf unknown key ${JSON.stringify(k)}`);
    else if (k === 'decision' ? v !== true : !(Number.isInteger(v) && v >= 1)) errors.push(`${label}: fields.anyOf.${k} must be ${k === 'decision' ? 'true' : 'an integer ≥ 1'}, got ${JSON.stringify(v)}`);
  }
  if ('noneOf' in fields) {
    const none = fields.noneOf;
    if (!none || typeof none !== 'object' || Array.isArray(none) || !Object.keys(none).length) errors.push(`${label}: fields.noneOf must be a non-empty object`);
    else for (const [k, v] of Object.entries(none)) if (!DECK_NONE_KEYS.includes(k) || v !== true) errors.push(`${label}: fields.noneOf.${k} must be one of ${DECK_NONE_KEYS.join(', ')} set to true`);
  }
  return errors;
}
function deckConditionHolds(fields, deck) {
  if (!deck || typeof deck !== 'object') return false;
  const any = fields.anyOf || {};
  const slides = Number.isInteger(deck.slides) ? deck.slides : null;
  const anyHolds = (any.decision === true && deck.decision === true)
    || (any.slidesAtLeast !== undefined && slides !== null && slides >= any.slidesAtLeast)
    || (any.slidesOver !== undefined && slides !== null && slides > any.slidesOver);
  const noneHolds = Object.keys(fields.noneOf || {}).some((k) => deck[k] === true);
  return anyHolds && !noneHolds;
}

// Сверка образцов с правилом (0003 п.12, класс B волны 2, #120): форма поля
// rule_clauses. Что текст клаузы — предложение абзаца и что свидетель проходит
// на образцах, проверяет scripts/test-golden-regex.js (нужны файлы и образцы).
const RULE_GROUP_KEYS = ['source', 'section', 'lead', 'clauses'];
function ruleClauseErrors(list, label) {
  if (!Array.isArray(list) || list.length === 0) return [`${label}: rule_clauses must be a non-empty array of { source, section, lead, clauses }`];
  const errors = [];
  list.forEach((group, g) => {
    if (!group || typeof group !== 'object' || Array.isArray(group)) { errors.push(`${label}: rule_clauses[${g}] must be an object`); return; }
    for (const key of Object.keys(group)) if (!RULE_GROUP_KEYS.includes(key)) errors.push(`${label}: rule_clauses[${g}] unknown key ${JSON.stringify(key)}`);
    for (const key of ['source', 'section', 'lead']) if (typeof group[key] !== 'string' || !group[key].trim()) errors.push(`${label}: rule_clauses[${g}].${key} must be a non-empty string`);
    if (!Array.isArray(group.clauses) || group.clauses.length === 0) { errors.push(`${label}: rule_clauses[${g}].clauses must be a non-empty array`); return; }
    group.clauses.forEach((c, i) => {
      const where = `${label}: rule_clauses[${g}].clauses[${i}]`;
      if (!c || typeof c !== 'object' || Array.isArray(c)) { errors.push(`${where} must be an object`); return; }
      for (const key of Object.keys(c)) if (!['text', 'witness', 'not_in_answer'].includes(key)) errors.push(`${where} unknown key ${JSON.stringify(key)}`);
      if (typeof c.text !== 'string' || !c.text.trim()) errors.push(`${where}.text must be a non-empty string`);
      const hasW = 'witness' in c;
      const hasN = 'not_in_answer' in c;
      if (hasW === hasN) { errors.push(`${where} needs exactly one of witness | not_in_answer`); return; }
      if (hasW) {
        if (typeof c.witness !== 'string' || !c.witness.trim()) errors.push(`${where}.witness must be a non-empty regex string`);
        else if (compilePattern(c.witness, 'i').error) errors.push(`${where}: malformed witness /${c.witness}/`);
      }
      if (hasN && (typeof c.not_in_answer !== 'string' || !/^[^\s:]+: \S/.test(c.not_in_answer))) errors.push(`${where}.not_in_answer must name the layer that holds the clause: «<layer>: <why>»`);
    });
  });
  return errors;
}

// Ярусы утверждений (план 2026-12, находка В-5 ревью v5). Сценарий может
// нести tier: { mustMatch: [...], mustNotMatch: [...] } — по ярусу на каждое
// утверждение, в том же порядке. form — критерий (провал = ASSERT_FAIL),
// meaning — лексическое приближение смысла, сигнал для ручного разбора
// (провал = SIGNAL, приёмку не валит). Утверждение без яруса — form, то есть
// сценарии без поля tier ведут себя как раньше.
const TIERS = ['form', 'meaning'];

function tierErrors(scenario, label) {
  const errors = [];
  const t = scenario.tier;
  if (!t || typeof t !== 'object' || Array.isArray(t)) return [`${label}: tier must be an object { mustMatch?, mustNotMatch? }`];
  for (const key of Object.keys(t)) {
    if (!['mustMatch', 'mustNotMatch'].includes(key)) { errors.push(`${label}: tier.${key} is not an assertion field`); continue; }
    const list = t[key];
    const n = (scenario[key] || []).length;
    if (!Array.isArray(list) || list.length !== n) errors.push(`${label}: tier.${key} must list one tier per ${key} assertion (${n})`);
    else list.forEach((v, i) => { if (!TIERS.includes(v)) errors.push(`${label}: tier.${key}[${i}] must be form | meaning, got ${JSON.stringify(v)}`); });
  }
  return errors;
}

// Сценарные пункты рубрики B (K5, docs/specs/0002 «Слой B — рубрика»): 3–5
// бинарных пунктов под конкретный сценарий; data: true — пункт о данных,
// критичный по правилу прохода. Судья scripts/live/judge.js читает поле только
// через loadScenarios, своей проверки не держит.
const RUBRIC_ITEM_KEYS = ['id', 'text', 'data', 'owner'];

function rubricErrors(list, label) {
  if (!Array.isArray(list) || list.length < 3 || list.length > 5) return [`${label}: rubric must be an array of 3 to 5 items`];
  const errors = [];
  const seen = new Set();
  list.forEach((item, i) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      errors.push(`${label}: rubric[${i}].id: item must be an object { id, text, data, owner }`);
      return;
    }
    for (const key of Object.keys(item)) if (!RUBRIC_ITEM_KEYS.includes(key)) errors.push(`${label}: rubric[${i}] unknown key ${JSON.stringify(key)}`);
    if (typeof item.id !== 'string' || !/^S[1-9]$/.test(item.id)) errors.push(`${label}: rubric[${i}].id must be S1..S9, got ${JSON.stringify(item.id)}`);
    else if (seen.has(item.id)) errors.push(`${label}: rubric duplicate id ${item.id}`);
    else seen.add(item.id);
    if (typeof item.text !== 'string' || !item.text.trim()) errors.push(`${label}: rubric[${i}].text must be a non-empty string`);
    if (typeof item.data !== 'boolean') errors.push(`${label}: rubric[${i}].data must be boolean`);
    if (typeof item.owner !== 'string' || !/^K[1-9][0-9]*$/.test(item.owner)) errors.push(`${label}: rubric[${i}].owner must be a piece K<n>, got ${JSON.stringify(item.owner)}`);
  });
  return errors;
}

// Свидетельство «образец совпадения дословно задан запросом» (0003, «Проверка
// закрыта на множестве», п.8; #103): утверждение mustMatch совпадает литералом,
// который пользователь сам написал в запросе (число из заметок, имя функции).
// Только такое утверждение может стоять в ярусе form, пока у сценария нет
// живой базы; правило яруса — scripts/test-golden-regex.js. Литерал стоит в
// request отдельным словом (не частью другого числа или слова) и в шаблоне.
const EVIDENCE_KEYS = ['mustMatch', 'request'];

// Литерал как отдельное слово: число не продолжается цифрой (90 в «90k» и
// «90 тыс» — да, 19 в «2019» — нет), слово — ни буквой, ни цифрой.
function literalRegex(literal, flags = 'u') {
  const esc = literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const edge = (ch) => (/\p{N}/u.test(ch) ? '\\p{N}' : '\\p{L}\\p{N}_');
  return new RegExp(`(?<![${edge(literal[0])}])${esc}(?![${edge(literal[literal.length - 1])}])`, flags.includes('u') ? flags : `${flags}u`);
}

function literalInText(literal, text) {
  return literalRegex(literal).test(normalizeOutput(text));
}

function evidenceErrors(scenario, label) {
  const list = scenario.evidence;
  if (!Array.isArray(list) || list.length === 0) return [`${label}: evidence must be a non-empty array of { mustMatch, request }`];
  const errors = [];
  const seen = new Set();
  const mm = Array.isArray(scenario.mustMatch) ? scenario.mustMatch : [];
  list.forEach((item, i) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) { errors.push(`${label}: evidence[${i}] must be an object { mustMatch, request }`); return; }
    for (const key of Object.keys(item)) if (!EVIDENCE_KEYS.includes(key)) errors.push(`${label}: evidence[${i}] unknown key ${JSON.stringify(key)}`);
    if (!Number.isInteger(item.mustMatch) || item.mustMatch < 0 || item.mustMatch >= mm.length) { errors.push(`${label}: evidence[${i}].mustMatch must be the index of a mustMatch assertion, got ${JSON.stringify(item.mustMatch)}`); return; }
    if (seen.has(item.mustMatch)) errors.push(`${label}: evidence names mustMatch[${item.mustMatch}] twice`);
    seen.add(item.mustMatch);
    if (typeof item.request !== 'string' || !item.request.trim()) { errors.push(`${label}: evidence[${i}].request must be the literal the assertion matches`); return; }
    if (!literalInText(item.request, scenario.request || '')) errors.push(`${label}: evidence[${i}].request ${JSON.stringify(item.request)} is not a word of the scenario request — the user did not write it`);
    if (typeof mm[item.mustMatch] === 'string' && !mm[item.mustMatch].includes(item.request)) errors.push(`${label}: evidence[${i}].request ${JSON.stringify(item.request)} is not in the pattern of mustMatch[${item.mustMatch}]`);
  });
  return errors;
}

function tierOf(scenario, field, index) {
  const list = scenario.tier && scenario.tier[field];
  return Array.isArray(list) && TIERS.includes(list[index]) ? list[index] : 'form';
}

// Ответ модели приводится к одному виду до любой проверки: CRLF и одиночный CR
// становятся LF, неразрывные пробелы (U+00A0, U+2007, U+202F) — обычным
// пробелом. Без этого ответ с Windows-переводами строк не проходит шаблоны с
// буквальным \n, а неразрывный пробел не совпадает с буквальным пробелом в
// шаблоне (\s в JavaScript его и так покрывает).
function normalizeOutput(output) {
  return String(output == null ? '' : output).replace(/\r\n?/g, '\n').replace(/[\u00A0\u2007\u202F]/g, ' ');
}

function evaluateScenarioByTier(scenario, rawOutput) {
  const output = normalizeOutput(rawOutput);
  const out = { form: [], meaning: [] };
  (scenario.mustMatch || []).forEach((pattern, i) => {
    const compiled = compilePattern(pattern, 'i');
    if (compiled.error) out.form.push(`invalid /${pattern}/i: ${compiled.error}`);
    else if (!compiled.regex.test(output)) out[tierOf(scenario, 'mustMatch', i)].push(`missing /${pattern}/i`);
  });
  (scenario.mustNotMatch || []).forEach((pattern, i) => {
    const compiled = compilePattern(pattern, 'i');
    if (compiled.error) out.form.push(`invalid /${pattern}/i: ${compiled.error}`);
    else if (hasForbiddenMatch(output, pattern)) out[tierOf(scenario, 'mustNotMatch', i)].push(`forbidden /${pattern}/i present`);
  });
  return out;
}

// Вердикт живого прогона: PASS, ASSERT_FAIL (провал яруса form) или SIGNAL
// (провалы только яруса meaning).
function goldenVerdict(scenario, output) {
  const byTier = evaluateScenarioByTier(scenario, output);
  const verdict = byTier.form.length ? 'ASSERT_FAIL' : byTier.meaning.length ? 'SIGNAL' : 'PASS';
  return { verdict, form: byTier.form, meaning: byTier.meaning };
}

function evaluateScenario(scenario, rawOutput) {
  const output = normalizeOutput(rawOutput);
  const problems = [];
  for (const pattern of scenario.mustMatch || []) {
    const compiled = compilePattern(pattern, 'i');
    if (compiled.error) problems.push(`invalid /${pattern}/i: ${compiled.error}`);
    else if (!compiled.regex.test(output)) problems.push(`missing /${pattern}/i`);
  }
  for (const pattern of scenario.mustNotMatch || []) {
    const compiled = compilePattern(pattern, 'i');
    if (compiled.error) problems.push(`invalid /${pattern}/i: ${compiled.error}`);
    else if (hasForbiddenMatch(output, pattern)) problems.push(`forbidden /${pattern}/i present`);
  }
  return problems;
}

// Перечень формулировок (docs/PROCESS.md, раздел 7): две и больше альтернатив
// шаблона со словами. Владелец стража — deckLiveBaseProblems в
// scripts/test-golden-regex.js; здесь функция общая, чтобы ею пользовались и тесты кусков.
function isWordList(pattern) {
  // Альтернативы верхнего и вложенных уровней: '|' вне класса [...] и не после
  // экранирующего '\\'. Перед поиском слов снимаются escape-последовательности
  // (\n, \uXXXX, \p{…}) и имена групп (?<name>…).
  const src = String(pattern);
  const parts = [];
  let cur = '';
  let inClass = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === '\\') { cur += ch + (src[i + 1] || ''); i++; continue; }
    if (inClass) { if (ch === ']') inClass = false; cur += ch; continue; }
    if (ch === '[') { inClass = true; cur += ch; continue; }
    if (ch === '|') { parts.push(cur); cur = ''; continue; }
    cur += ch;
  }
  parts.push(cur);
  const words = (a) => /\p{L}{2,}/u.test(a
    .replace(/\[(?:\\.|[^\]\\])*\]/g, ' ')
    .replace(/\\(?:u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|[pP]\{[^}]*\}|k<[^>]*>|.)/g, ' ')
    .replace(/\(\?<[A-Za-z_]\w*>/g, '('));
  return parts.filter(words).length >= 2;
}
module.exports = {
  CHECK_NUMBERS_MODES,
  DECK_KEYS,
  deckConditionErrors,
  deckConditionHolds,
  deckFieldErrors,
  isWordList,
  SCENARIO_SCHEMA,
  TIERS,
  clauseBounds,
  evaluateScenario,
  evaluateScenarioByTier,
  goldenVerdict,
  literalInText,
  literalRegex,
  hasForbiddenMatch,
  hasNegationBefore,
  isLocallyNegated,
  normalizeOutput,
  isReasoningLeakPattern,
  tierOf,
  scenarioFieldErrors,
  validateScenarios,
};
