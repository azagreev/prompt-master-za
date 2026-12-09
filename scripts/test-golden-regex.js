#!/usr/bin/env node
// Offline regression tests for golden scenario assertions. No model calls.

const fs = require('fs');
const path = require('path');
const { deckConditionErrors, deckConditionHolds, evaluateScenario, goldenVerdict, validateScenarios } = require('./golden-assertions');

const repoRoot = path.join(__dirname, '..');
const scenariosPath = path.join(repoRoot, 'tests/golden/scenarios.json');
const fixturesPath = path.join(repoRoot, 'tests/golden/offline-fixtures.json');

const scenarioList = JSON.parse(fs.readFileSync(scenariosPath, 'utf8')).scenarios;
const { fixtures } = JSON.parse(fs.readFileSync(fixturesPath, 'utf8'));

const definitionErrors = validateScenarios(scenarioList);
if (definitionErrors.length) {
  for (const error of definitionErrors) console.error(`FAIL scenario definition: ${error}`);
  process.exit(1);
}
const scenarios = new Map(scenarioList.map((s) => [s.id, s]));

if (!Array.isArray(fixtures) || fixtures.length === 0) {
  console.error('FAIL: tests/golden/offline-fixtures.json must contain at least one fixture');
  process.exit(1);
}

for (const fixture of fixtures) {
  if (fixture && fixture.review_tag !== undefined && !/^\[F\d{2}\]\[RC-\d\]$/.test(fixture.review_tag)) {
    console.error(`FAIL: review_tag must look like [Fnn][RC-n], got ${JSON.stringify(fixture.review_tag)}`);
    process.exit(1);
  }
  if (
    !fixture ||
    typeof fixture.id !== 'string' ||
    typeof fixture.name !== 'string' ||
    typeof fixture.output !== 'string' ||
    typeof fixture.expectedPass !== 'boolean'
  ) {
    console.error('FAIL: every offline fixture requires id, name, output, and boolean expectedPass');
    process.exit(1);
  }
}

// Negative probes of the validator live in tests/golden/validator-probes.json:
// the K4 live harness (scripts/test-live-harness.js LH-78) runs the same table
// through its loadScenarios (#72), so a new probe is a harness case too.
const validatorProbes = JSON.parse(fs.readFileSync(path.join(repoRoot, 'tests/golden/validator-probes.json'), 'utf8')).probes;
if (!Array.isArray(validatorProbes) || validatorProbes.length === 0) {
  console.error('FAIL: tests/golden/validator-probes.json must list validator probes');
  process.exit(1);
}
for (const [name, definitions, expectedFragment] of validatorProbes) {
  const errors = validateScenarios(definitions);
  if (!errors.some((error) => error.includes(expectedFragment))) {
    console.error(`FAIL validator probe ${name}: ${errors.join('; ') || 'invalid input was accepted'}`);
    process.exit(1);
  }
}

// Ярусы живого прогона (план 2026-12, В-5): провал form — ASSERT_FAIL,
// провал только meaning — SIGNAL, без поля tier всё form (прежнее поведение).
{
  const sc = { id: 'tier-probe', mustMatch: ['FORM-OK', 'MEANING-OK'], mustNotMatch: ['FORBIDDEN'], tier: { mustMatch: ['form', 'meaning'], mustNotMatch: ['form'] } };
  const legacy = { id: 'tier-legacy', mustMatch: ['FORM-OK', 'MEANING-OK'] };
  for (const [name, s, text, want] of [
    ['all assertions hold', sc, 'FORM-OK MEANING-OK', 'PASS'],
    ['meaning assertion fails only', sc, 'FORM-OK', 'SIGNAL'],
    ['form mustMatch fails', sc, 'MEANING-OK', 'ASSERT_FAIL'],
    ['form mustNotMatch fails, meaning too', sc, 'FORM-OK FORBIDDEN', 'ASSERT_FAIL'],
    ['scenario without tier: every failure is form', legacy, 'FORM-OK', 'ASSERT_FAIL'],
  ]) {
    const v = goldenVerdict(s, text).verdict;
    if (v !== want) {
      console.error(`FAIL tier probe ${name}: verdict ${v}, expected ${want}`);
      process.exit(1);
    }
  }
  // Нормализация ответа: CRLF и неразрывный пробел не меняют вердикт.
  const anchored = { id: 'norm-probe', mustMatch: ['(?:^|\\n)Assumed goal: \\S'], mustNotMatch: ['Assumed goal:\\s*$'] };
  for (const [name, text, want] of [
    ['LF answer', 'Intro\nAssumed goal: ship it', 'PASS'],
    ['CRLF answer', 'Intro\r\nAssumed goal: ship it\r\n', 'PASS'],
    ['CR-only answer', 'Intro\rAssumed goal: ship it', 'PASS'],
    ['NBSP after the label', 'Intro\nAssumed goal:\u00A0ship it', 'PASS'],
    ['empty label with NBSP padding', 'Intro\nAssumed goal:\u00A0\u202F', 'ASSERT_FAIL'],
  ]) {
    const v = goldenVerdict(anchored, text).verdict;
    const legacy = evaluateScenario(anchored, text).length ? 'ASSERT_FAIL' : 'PASS';
    if (v !== want || legacy !== want) {
      console.error(`FAIL normalization probe ${name}: goldenVerdict ${v}, evaluateScenario ${legacy}, expected ${want}`);
      process.exit(1);
    }
  }
  // Шаблоны с буквальным \n и буквальным пробелом: на ненормализованном ответе
  // все три пробы проваливаются (CRLF, U+2007, U+202F).
  for (const [name, sc, text] of [
    ['CRLF between lines', { id: 'n1', mustMatch: ['Assumed goal: .+\\nNext step'] }, 'Assumed goal: ship it\r\nNext step: x'],
    ['figure space after the label', { id: 'n2', mustMatch: ['Assumed goal: ship'] }, 'Assumed goal:\u2007ship it'],
    ['narrow NBSP after the label', { id: 'n3', mustMatch: ['Assumed goal: ship'] }, 'Assumed goal:\u202Fship it'],
  ]) {
    const v = goldenVerdict(sc, text).verdict;
    const legacy = evaluateScenario(sc, text).length ? 'ASSERT_FAIL' : 'PASS';
    if (v !== 'PASS' || legacy !== 'PASS') {
      console.error(`FAIL normalization probe ${name}: goldenVerdict ${v}, evaluateScenario ${legacy}, expected PASS`);
      process.exit(1);
    }
  }
  // Ярус mustNotMatch: запрет яруса meaning даёт SIGNAL, а не ASSERT_FAIL.
  {
    const sc = { id: 'tier-not', mustMatch: ['OK'], mustNotMatch: ['BAD'], tier: { mustMatch: ['form'], mustNotMatch: ['meaning'] } };
    const v = goldenVerdict(sc, 'OK BAD').verdict;
    if (v !== 'SIGNAL') {
      console.error(`FAIL tier probe mustNotMatch meaning: verdict ${v}, expected SIGNAL`);
      process.exit(1);
    }
  }
  const runner = fs.readFileSync(path.join(repoRoot, 'scripts/run-golden.js'), 'utf8');
  if (!/goldenVerdict\(s, out\)/.test(runner) || /evaluateScenario\(/.test(runner) || !/TIERS form:/.test(runner)) {
    console.error('FAIL: scripts/run-golden.js must judge answers through goldenVerdict (form = failure, meaning = signal) and print the TIERS line');
    process.exit(1);
  }
  for (const s of scenarioList.filter((x) => x.id.startsWith('intent-'))) {
    if (!s.tier) {
      console.error(`FAIL ${s.id}: intent-* scenarios carry a tier for every assertion`);
      process.exit(1);
    }
  }
}

// Сценарии фичи «промпты для презентаций» (id deck-…, docs/specs/0003): каждое
// утверждение обязано кусаться. Для каждого mustMatch / mustNotMatch должен быть
// плохой образец (expectedPass: false), который это утверждение само по себе
// ловит, и хотя бы один хороший образец; у сценария есть ярус, у образца —
// source synthetic | live (synthetic — до реализации, live — с живого гейта).
{
  const deckProblems = [];
  for (const s of scenarioList.filter((x) => x.id.startsWith('deck-'))) {
    if (!s.tier) deckProblems.push(`${s.id}: deck-* scenarios carry a tier for every assertion`);
    const own = fixtures.filter((f) => f.id === s.id);
    for (const f of own) {
      if (!['synthetic', 'live'].includes(f.source)) deckProblems.push(`${s.id}: fixture "${f.name}" must carry source synthetic | live`);
    }
    if (!own.some((f) => f.expectedPass)) deckProblems.push(`${s.id}: no expectedPass:true fixture, the wanted behaviour is unproven`);
    const bad = own.filter((f) => !f.expectedPass);
    for (const field of ['mustMatch', 'mustNotMatch']) {
      (s[field] || []).forEach((pattern, i) => {
        const probe = { id: s.id, [field]: [pattern] };
        if (!bad.some((f) => evaluateScenario(probe, f.output).length)) {
          deckProblems.push(`${s.id}: ${field}[${i}] is caught by no expectedPass:false fixture — add the bad sample it exists to catch`);
        }
      });
    }
  }
  if (deckProblems.length) {
    for (const problem of deckProblems) console.error(`FAIL deck bite: ${problem}`);
    process.exit(1);
  }
}

// Условия AC по полю deck (#137, решение владельца 2026-12-09 «Поля в сценарии
// вместо regex»). Условие с fields (tests/golden/ac-conditions.json) читается не из
// текста запроса, а из поля deck { slides, decision, ownPlan }, которое объявляет
// автор сценария (ревью сверяет поле с запросом). Здесь:
//   - у каждого deck-* сценария есть поле deck (форму значения проверяет
//     validateScenarios); без поля — провал (проба остатка);
//   - у условия ровно одно из detect | fields; fields — корректная формула; у
//     условия по полю нет exceptions (вывод из поля, а не перечень автора);
//   - вывод ac в обе стороны на каждом deck-* сценарии, выдающем промпт: условие
//     выполнено → клауза в ac; клауза в ac → выполнено её условие по полю или другое
//     условие той же клаузы (AC без условия — провал); у сценария без промпта
//     (вопросы) — только второе направление;
//   - условие не выполнено → минимальные образцы сценария без условного элемента;
//   - пара: условие где-то выполнено и где-то нет (на сценариях с промптом).
function acFieldProblems(deckScenarios, allFixtures, acData) {
  const problems = [];
  let walked = 0;
  const prompting = new Set(deckScenarios.filter((s) => givesPrompt(s, allFixtures)).map((s) => s.id));
  for (const s of deckScenarios) {
    if (!('deck' in s)) problems.push(`${s.id}: deck-* scenarios declare the field deck { slides, decision, ownPlan } (#137: AC-5 and AC-5-split are derived from it, not from the request text)`);
  }
  for (const [clauseId, clause] of Object.entries(acData.clauses || {})) {
    const conds = Object.entries((clause && clause.conditions) || {});
    for (const [condId, cond] of conds) {
      const key = `${clauseId}/${condId}`;
      const hasD = cond && 'detect' in cond;
      const hasF = cond && 'fields' in cond;
      if (hasD === hasF) { problems.push(`${key}: a condition carries exactly one of detect | fields`); continue; }
      if (!hasF) continue;
      const formErrors = deckConditionErrors(cond.fields, key);
      if (formErrors.length) { problems.push(...formErrors); continue; }
      if ('exceptions' in cond) problems.push(`${key}: a field condition takes no exceptions — the field decides (#137)`);
      const seen = new Set();
      for (const s of deckScenarios) {
        const holds = conditionHolds(cond, s);
        const inAc = Array.isArray(s.ac) && s.ac.includes(clauseId);
        const gives = prompting.has(s.id);
        if (gives) { walked++; seen.add(holds); }
        if (holds && gives && !inAc) problems.push(`${s.id}: ${key} holds by the deck field ${JSON.stringify(s.deck)}, but ${clauseId} is not in "ac" (condition without AC, #137)`);
        if (inAc && !holds) {
          const other = conds.some(([id, c]) => id !== condId && conditionHolds(c, s));
          if (!other) problems.push(`${s.id}: ${clauseId} is in "ac", but ${key} does not hold by the deck field ${JSON.stringify(s.deck)} and no other condition of ${clauseId} holds (AC without condition, #137)`);
        }
        if (!holds && gives && !inAc) {
          for (const f of allFixtures.filter((x) => x.id === s.id && x.minimal === true && x.expectedPass === true)) {
            for (const [element, spec] of Object.entries(cond.elements || {})) {
              for (const [name, pattern] of Object.entries(elementPaths(element, spec))) {
                if (new RegExp(pattern, 'i').test(f.output)) problems.push(`${s.id}: ${key} does not hold by the deck field, so the minimal-by-AC sample [${f.name}] must not carry the conditional ${name}`);
              }
            }
          }
        }
      }
      if (seen.size !== 2) problems.push(`${key}: prompt-giving deck-* scenarios cover only the case where the field condition ${seen.has(true) ? 'holds' : 'does not hold'}; add the paired scenario`);
    }
  }
  return { problems, walked };
}

{
  const acData = JSON.parse(fs.readFileSync(path.join(repoRoot, 'tests/golden/ac-conditions.json'), 'utf8'));
  // Самопроверки на синтетике: пара по полю проходит; сценарий без поля, условие без
  // AC, AC без условия, исключение у условия по полю, условие с detect и fields,
  // noneOf снимает AC ловятся; AC держится другим условием клаузы.
  const data = (extra = {}) => ({ clauses: { 'AC-X': { conditions: { f: { fields: { anyOf: { decision: true, slidesOver: 12 }, noneOf: { ownPlan: true } }, elements: { line: 'two-step' }, ...extra }, r: { detect: 'three sources', elements: {} } } } } });
  const fence = '```\nKey message: x\n```';
  const fx = (id, output) => ({ id, name: id, minimal: true, expectedPass: true, output });
  const big = { id: 'deck-fld-a', request: 'a deck', ac: ['AC-X'], deck: { slides: 20, decision: false, ownPlan: false } };
  const small = { id: 'deck-fld-b', request: 'a deck', ac: ['AC-1'], deck: { slides: 5, decision: false, ownPlan: false } };
  const fxs = [fx('deck-fld-a', `${fence}\ntwo-step`), fx('deck-fld-b', fence)];
  for (const [name, list, d, want] of [
    ['a correct pair', [big, small], data(), ''],
    ['a deck-* scenario without the field', [big, (({ deck, ...x }) => x)(small)], data(), 'declare the field deck'],
    ['condition without AC (slides over the threshold)', [big, { ...small, deck: { ...small.deck, slides: 13 } }], data(), 'deck-fld-b: AC-X/f holds by the deck field'],
    ['condition without AC (decision)', [big, { ...small, deck: { ...small.deck, decision: true } }], data(), 'deck-fld-b: AC-X/f holds by the deck field'],
    ['AC without condition', [big, { ...small, ac: ['AC-X'] }], data(), 'deck-fld-b: AC-X is in "ac", but AC-X/f does not hold'],
    ['AC held by another condition of the clause', [big, { ...small, ac: ['AC-X'], request: 'three sources' }], data(), ''],
    ['ownPlan takes the AC away', [{ ...big, deck: { ...big.deck, ownPlan: true } }, small], data(), 'deck-fld-a: AC-X is in "ac", but AC-X/f does not hold'],
    ['an exception on a field condition', [big, small], data({ exceptions: [] }), 'takes no exceptions'],
    ['detect and fields together', [big, small], data({ detect: 'x' }), 'exactly one of detect | fields'],
    ['a malformed formula', [big, small], data({ fields: { anyOf: { slidesOver: '12' } } }), 'fields.anyOf.slidesOver must be'],
    ['no pair', [big], data(), 'add the paired scenario'],
  ]) {
    const got = acFieldProblems(list, fxs, d).problems;
    const ok = want ? got.some((p) => p.includes(want)) : got.length === 0;
    if (!ok) {
      console.error(`FAIL ac-fields probe ${name}: ${got.join('; ') || 'no problem reported'}`);
      process.exit(1);
    }
  }
  const deckList = scenarioList.filter((x) => x.id.startsWith('deck-'));
  const res = acFieldProblems(deckList, fixtures, acData);
  if (res.problems.length) {
    for (const problem of res.problems) console.error(`FAIL deck AC fields: ${problem}`);
    process.exit(1);
  }
  console.log(`deck AC fields: ${deckList.length} deck-* scenarios declare deck; ${res.walked} prompt-giving scenario × field-condition pairs derived both ways`);
}

// Тест сверен с требованием (issue #52, класс B; 0003 шаг 1). Проверка «кусается»
// выше не видит теста, который требует больше, чем AC. Правило, а не текст
// сценария: условия AC — данные в tests/golden/ac-conditions.json, выполнено ли
// условие — решает запрос сценария (detect) или поле deck сценария (fields, #137:
// AC-5 и AC-5-split; поле объявляет автор, сверяет ревью).
//   - у каждого deck-* сценария есть поле ac и хотя бы один хороший образец
//     "minimal": true (минимальный по AC); каждый проходит все утверждения;
//   - элемент условия — либо один regex, либо {"anyOf": {путь: regex, ...}}, когда
//     AC допускает несколько путей («шаблон или режим с явными границами»);
//   - условие не выполнено → в минимальных образцах нет условных элементов ни по
//     одному пути (значит, ни один mustMatch их не требует), а минимальный образец
//     с каждым из optional_samples тоже проходит (значит, ни один mustNotMatch их
//     не запрещает);
//   - условие выполнено → каждый минимальный образец несёт каждый элемент хотя бы
//     по одному пути, и без элемента (все его пути вырезаны) проваливается
//     (требование действительно предъявлено); каждый путь anyOf — единственный
//     путь хотя бы в одном минимальном образце (значит, тест принимает каждый
//     путь, который допускает AC, а не только один из них);
//   - каждое условие, на которое опирается хоть один deck-* сценарий, встречается
//     в паре: где-то выполнено и где-то нет.
function elementPaths(element, spec) {
  if (typeof spec === 'string') return { [element]: spec };
  if (spec && typeof spec === 'object' && spec.anyOf && Object.keys(spec.anyOf).length) return spec.anyOf;
  throw new Error(`ac-conditions: element ${element} is neither a regex nor {"anyOf": {...}}`);
}

// Выполнено ли условие на сценарии: detect — regex по запросу; fields — формула по полю
// deck сценария (#137, решение владельца 2026-12-09 «Поля в сценарии вместо regex»).
function conditionHolds(cond, s) {
  if (cond && cond.fields) return deckConditionHolds(cond.fields, s.deck);
  return new RegExp(cond.detect, 'i').test(s.request || '');
}

function acConditionProblems(deckScenarios, allFixtures, acData) {
  const problems = [];
  const clauses = acData.clauses || {};
  const usage = new Map();
  const passes = (s, text) => evaluateScenario(s, text).length === 0;
  for (const s of deckScenarios) {
    if (!Array.isArray(s.ac) || s.ac.length === 0) { problems.push(`${s.id}: deck-* scenarios name their AC clauses in "ac" (keys of tests/golden/ac-conditions.json)`); continue; }
    const minimal = allFixtures.filter((f) => f.id === s.id && f.minimal === true);
    if (minimal.length === 0 || minimal.some((f) => !f.expectedPass)) { problems.push(`${s.id}: needs at least one fixture marked "minimal": true (минимальный по AC), all of them expectedPass:true`); continue; }
    const samples = minimal.map((f) => ({ name: f.name, text: f.output }));
    const tag = (sample) => (samples.length > 1 ? ` [${sample.name}]` : '');
    for (const sample of samples) {
      for (const [field, list] of [['mustMatch', s.mustMatch || []], ['mustNotMatch', s.mustNotMatch || []]]) {
        list.forEach((pattern, i) => {
          if (!passes({ id: s.id, [field]: [pattern] }, sample.text)) problems.push(`${s.id}: ${field}[${i}] fails on the minimal-by-AC sample${tag(sample)} — the test asks for more than the AC (or the sample is not minimal-correct)`);
        });
      }
    }
    for (const clauseId of s.ac) {
      const clause = clauses[clauseId];
      if (!clause) { problems.push(`${s.id}: unknown AC clause ${clauseId}`); continue; }
      for (const [condId, cond] of Object.entries(clause.conditions || {})) {
        const holds = conditionHolds(cond, s);
        const by = cond.fields ? 'deck field' : 'request';
        const key = `${clauseId}/${condId}`;
        if (!cond.fields) {
          if (!usage.has(key)) usage.set(key, new Set());
          usage.get(key).add(holds);
        }
        for (const [element, spec] of Object.entries(cond.elements || {})) {
          const paths = Object.entries(elementPaths(element, spec));
          const soleCovered = new Set();
          for (const sample of samples) {
            const present = paths.filter(([, pattern]) => new RegExp(pattern, 'i').test(sample.text)).map(([name]) => name);
            if (holds) {
              if (present.length === 0) { problems.push(`${s.id}: ${key} holds, but the minimal-by-AC sample${tag(sample)} lacks ${element}`); continue; }
              if (present.length === 1) soleCovered.add(present[0]);
              const stripped = paths.reduce((text, [, pattern]) => text.replace(new RegExp(pattern, 'gi'), ''), sample.text);
              if (passes(s, stripped)) problems.push(`${s.id}: ${key} holds (${by}), but no assertion requires ${element}: the minimal sample${tag(sample)} without it still passes`);
            } else {
              for (const name of present) problems.push(`${s.id}: ${key} does not hold (${by}), so the minimal-by-AC sample${tag(sample)} must not carry the conditional ${name}`);
            }
          }
          if (holds && paths.length > 1) {
            for (const [name] of paths) {
              if (!soleCovered.has(name)) problems.push(`${s.id}: ${key} holds and AC allows ${element} by ${paths.map(([n]) => n).join(' or ')}, but no minimal-by-AC sample takes only the ${name} path — add one; the test must accept every path the AC allows`);
            }
          }
        }
        const optional = [].concat(cond.optional_samples || []);
        if (!holds) {
          for (const extra of optional) {
            for (const sample of samples) {
              if (!passes(s, `${sample.text}\n\n${extra}`)) problems.push(`${s.id}: ${key} does not hold (${by}), yet adding the optional conditional element fails the scenario — a mustNotMatch forbids what the AC leaves optional (${extra.slice(0, 60)}…)`);
            }
          }
        }
      }
    }
  }
  for (const [key, seen] of usage) {
    if (seen.size !== 2) problems.push(`${key}: deck-* scenarios cover only the case where the condition ${seen.has(true) ? 'holds' : 'does not hold'}; add the paired scenario`);
  }
  return problems;
}

{
  const acData = JSON.parse(fs.readFileSync(path.join(repoRoot, 'tests/golden/ac-conditions.json'), 'utf8'));
  // Самопроверки правила на синтетике: безусловное требование условного элемента
  // ловится, корректная пара проходит, одиночный сценарий без пары ловится,
  // тест, принимающий только один из путей AC «или», ловится.
  const probeData = { clauses: { 'AC-X': { conditions: { exact: { detect: 'fixed order', elements: { route: { anyOf: { template: 'template', breaks: 'breaks' } } }, optional_samples: ['A template is optional.', 'Card breaks are optional.'] } } } } };
  const probeA = { id: 'deck-probe-a', ac: ['AC-X'], request: 'deck, fixed order', mustMatch: ['target 8', 'template|breaks'] };
  const probeB = { id: 'deck-probe-b', ac: ['AC-X'], request: 'deck', mustMatch: ['target 8'] };
  const fxA = { id: 'deck-probe-a', name: 'a-template', minimal: true, expectedPass: true, output: 'target 8, use a template' };
  const fxA2 = { id: 'deck-probe-a', name: 'a-breaks', minimal: true, expectedPass: true, output: 'target 8, use breaks' };
  const fxB = { id: 'deck-probe-b', name: 'b', minimal: true, expectedPass: true, output: 'target 8' };
  for (const [name, scenarios, fxs, want] of [
    ['correct pair', [probeA, probeB], [fxA, fxA2, fxB], ''],
    ['unconditional requirement (the 772fb6f shape)', [probeA, { ...probeB, mustMatch: ['target 8', 'template'] }], [fxA, fxA2, fxB], 'mustMatch[1] fails on the minimal-by-AC sample'],
    ['condition holds but nothing requires the element', [{ ...probeA, mustMatch: ['target 8'] }, probeB], [fxA, fxA2, fxB], 'no assertion requires route'],
    ['test accepts only one path of an AC "or"', [{ ...probeA, mustMatch: ['target 8', 'template'] }, probeB], [fxA, fxA2, fxB], 'mustMatch[1] fails on the minimal-by-AC sample [a-breaks]'],
    ['no minimal sample for one path of an AC "or"', [probeA, probeB], [fxA, fxB], 'no minimal-by-AC sample takes only the breaks path'],
    ['optional element forbidden when the condition is absent', [probeA, { ...probeB, mustNotMatch: ['breaks'] }], [fxA, fxA2, fxB], 'a mustNotMatch forbids what the AC leaves optional'],
    ['minimal sample carries the optional element', [probeA, probeB], [fxA, fxA2, { ...fxB, output: 'target 8, template' }], 'must not carry the conditional template'],
    ['no pair', [probeA], [fxA, fxA2], 'add the paired scenario'],
    ['no minimal sample', [probeA, probeB], [fxA, fxA2], 'needs at least one fixture marked "minimal": true'],
  ]) {
    const got = acConditionProblems(scenarios, fxs, probeData);
    const ok = want ? got.some((p) => p.includes(want)) : got.length === 0;
    if (!ok) {
      console.error(`FAIL ac-condition probe ${name}: ${got.join('; ') || 'no problem reported'}`);
      process.exit(1);
    }
  }
  const acProblems = acConditionProblems(scenarioList.filter((x) => x.id.startsWith('deck-')), fixtures, acData);
  if (acProblems.length) {
    for (const problem of acProblems) console.error(`FAIL deck AC: ${problem}`);
    process.exit(1);
  }
}

// Условия AC на множестве (issue #121, класс C волны 2; 0003 п.1–2). Блок выше
// идёт по клаузам из поля ac сценария — по перечню автора. Здесь множество —
// все deck-* сценарии, выдающие промпт (каждый их минимальный образец несёт
// огороженный блок), × все условия всех клауз tests/golden/ac-conditions.json:
//   - detect выполняется на запросе → клауза в ac сценария, либо условие
//     называет сценарий в exceptions [{ scenario, reason, decided_by }];
//   - исключение — непустые reason и decided_by; сценарий исключения выдаёт
//     промпт, detect на нём выполняется (иначе запись устарела), клаузы в его
//     ac нет (иначе запись лишняя);
//   - клауза в ac при невыполненном detect — сторона пары, её проверяет блок
//     выше (минимальный образец без условного элемента).
// Строка итога печатает число обойдённых пар «сценарий × условие» и число
// исключений: обход виден, а не подразумевается.
function givesPrompt(s, allFixtures) {
  const minimal = allFixtures.filter((f) => f.id === s.id && f.minimal === true && f.expectedPass === true);
  return minimal.length > 0 && minimal.every((f) => /```/.test(f.output));
}
function acCoverageProblems(deckScenarios, allFixtures, acData) {
  const problems = [];
  let pairs = 0;
  let excepted = 0;
  const byId = new Map(deckScenarios.map((s) => [s.id, s]));
  const prompting = deckScenarios.filter((s) => givesPrompt(s, allFixtures));
  const promptIds = new Set(prompting.map((s) => s.id));
  for (const [clauseId, clause] of Object.entries(acData.clauses || {})) {
    for (const [condId, cond] of Object.entries((clause && clause.conditions) || {})) {
      const key = `${clauseId}/${condId}`;
      if (cond && cond.fields) continue; // условие по полю deck: вывод ac в обе стороны — acFieldProblems (#137)
      const rx = new RegExp(cond.detect, 'i');
      const exceptions = cond.exceptions === undefined ? [] : cond.exceptions;
      if (!Array.isArray(exceptions)) { problems.push(`${key}: exceptions must be an array of { scenario, reason, decided_by }`); continue; }
      const excused = new Set();
      for (const e of exceptions) {
        const ok = e && typeof e === 'object' && ['scenario', 'reason', 'decided_by'].every((k) => typeof e[k] === 'string' && e[k].trim());
        if (!ok) { problems.push(`${key}: an exception needs scenario, reason and decided_by (non-empty strings), got ${JSON.stringify(e).slice(0, 80)}`); continue; }
        const s = byId.get(e.scenario);
        if (!s || !promptIds.has(e.scenario)) { problems.push(`${key}: the exception names ${e.scenario}, not a deck-* scenario that gives a prompt`); continue; }
        if (!rx.test(s.request || '')) problems.push(`${key}: the exception for ${e.scenario} is stale — the detect does not hold on its request`);
        if (Array.isArray(s.ac) && s.ac.includes(clauseId)) problems.push(`${key}: the exception for ${e.scenario} is redundant — ${clauseId} is in its ac`);
        excused.add(e.scenario);
      }
      for (const s of prompting) {
        pairs++;
        if (!rx.test(s.request || '')) continue;
        if (Array.isArray(s.ac) && s.ac.includes(clauseId)) continue;
        if (excused.has(s.id)) { excepted++; continue; }
        problems.push(`${s.id}: ${key} holds on the request, but ${clauseId} is not in "ac" and the condition lists no exception for it — the AC applies to this deck (#121)`);
      }
    }
  }
  return { problems, pairs, excepted, scenarios: prompting.length };
}

{
  const acData = JSON.parse(fs.readFileSync(path.join(repoRoot, 'tests/golden/ac-conditions.json'), 'utf8'));
  // Самопроверки на синтетике: остаток (detect выполняется, клаузы нет) ловится;
  // сценарий без промпта (вопросы) не обходится; исключение без decided_by,
  // устаревшее и лишнее ловятся.
  const data = (exceptions) => ({ clauses: { 'AC-X': { conditions: { c: { detect: 'decision', elements: {}, ...(exceptions ? { exceptions } : {}) } } } } });
  const prompt = { id: 'deck-cov-a', request: 'a decision deck', ac: ['AC-X'] };
  const other = { id: 'deck-cov-b', request: 'a plain deck', ac: ['AC-1'] };
  const fx = (id, output) => ({ id, name: id, minimal: true, expectedPass: true, output });
  const fence = '```\nKey message: x\n```';
  const ex = (o) => ({ scenario: 'deck-cov-a', reason: 'r', decided_by: 'orchestrator', ...o });
  for (const [name, list, fxs, d, want] of [
    ['clause present', [prompt, other], [fx('deck-cov-a', fence), fx('deck-cov-b', fence)], data(), ''],
    ['remainder: the detect holds, the clause is not in ac', [{ ...prompt, ac: ['AC-1'] }, other], [fx('deck-cov-a', fence), fx('deck-cov-b', fence)], data(), 'deck-cov-a: AC-X/c holds on the request'],
    ['a questions-only scenario is not a prompt', [{ ...prompt, ac: ['AC-1'] }], [fx('deck-cov-a', 'Who will see the deck?')], data(), ''],
    ['an exception with a reason and an owner', [{ ...prompt, ac: ['AC-1'] }], [fx('deck-cov-a', fence)], data([ex({})]), ''],
    ['an exception without decided_by', [{ ...prompt, ac: ['AC-1'] }], [fx('deck-cov-a', fence)], data([ex({ decided_by: '' })]), 'an exception needs scenario, reason and decided_by'],
    ['a stale exception (the detect does not hold)', [{ ...prompt, request: 'a deck', ac: ['AC-1'] }], [fx('deck-cov-a', fence)], data([ex({})]), 'is stale'],
    ['a redundant exception (the clause is in ac)', [prompt], [fx('deck-cov-a', fence)], data([ex({})]), 'is redundant'],
    ['an exception for a scenario that gives no prompt', [{ ...prompt, ac: ['AC-1'] }], [fx('deck-cov-a', 'Who?')], data([ex({})]), 'not a deck-* scenario that gives a prompt'],
  ]) {
    const got = acCoverageProblems(list, fxs, d).problems;
    const ok = want ? got.some((p) => p.includes(want)) : got.length === 0;
    if (!ok) {
      console.error(`FAIL ac-coverage probe ${name}: ${got.join('; ') || 'no problem reported'}`);
      process.exit(1);
    }
  }
  const cov = acCoverageProblems(scenarioList.filter((x) => x.id.startsWith('deck-')), fixtures, acData);
  if (cov.problems.length) {
    for (const problem of cov.problems) console.error(`FAIL deck AC coverage: ${problem}`);
    process.exit(1);
  }
  console.log(`deck AC coverage: ${cov.scenarios} prompt-giving deck-* scenarios × conditions = ${cov.pairs} pairs walked, ${cov.excepted} by a recorded exception`);
}

// Сверка проходящих образцов с правилом (0003 п.12, редакция класса B волны 2,
// issue #120). Поле rule_clauses сценария (схема — scripts/golden-assertions.js):
// абзацы правила, на которые опирается why, и все их предложения — клаузы. У
// клаузы witness (regex яруса meaning) или not_in_answer (слой, который её
// держит). Здесь:
//   - множество: все предложения названного абзаца файла-владельца (или строки
//     таблицы, когда lead начинается с «|»); клауза вне абзаца и предложение
//     без клаузы (остаток) — провал;
//   - witness проходит на каждом образце expectedPass: true сценария и не
//     проходит хотя бы на одном expectedPass: false (иначе свидетель пустой);
//   - каждый сценарий со сценарными пунктами рубрики (любого куска: множество
//     сценариев, а не перечень кусков; S4, docs/PROCESS.md раздел 8) обязан
//     нести rule_clauses: его why ссылается на правило, пункты судят ответ по нему.
//   - номер пункта нумерованного абзаца («1. Each…», раздел Visuals, K11) —
//     часть его первого предложения, а не отдельное предложение;
//   - not_in_answer — «<слой>: <почему>», слой из закрытого множества (ревью S4,
//     раунд 1, важное 2): пункт рубрики этого сценария (S1…), пункт рубрики B
//     (B1…, tests/skill-evals/review-rubric.json), тег проверки K<n>-NN, который
//     стоит меткой «[K<n>-NN]» в scripts/test-*.js, или reference (текст
//     справочника) | limits. Слой, которого нет, — провал. Связь слоя со
//     сценарием (ревью S4, раунд 2, п.1): тег K<n>-NN — только своего куска
//     (кусок сценария — owner его сценарных пунктов рубрики, их копию закрепляет
//     контракт куска); limits — только если в limits контракта, который
//     закрепляет сценарий, есть запись, где названы сценарий (id) или текст
//     клаузы; reference механически не связан ни с чем: связь reference с
//     текстом справочника держит ревью;
//   - у сценария хотя бы одна клауза со свидетелем (witness): правило, ни одно
//     предложение которого не видно в ответе, — не правило сценария (раунд 2, п.1);
//   - какие абзацы правила сценарий обязан разобрать, задаёт не сценарий, а
//     контракт куска: golden.scenarios.<id>.rule_units (проверка «rubric pins»
//     ниже: множество групп rule_clauses = rule_units).
// Данные кусков для общих проверок рубрик: golden.scenarios.<id> контрактов
// tests/contract/*.json (мера S4). golden.scenarios, когда есть, — объект
// { <id сценария>: { … } } (ревью S4, раунд 1, мелочь 3): массив или строка на
// его месте — провал, а не молчаливый пропуск.
function contractGoldenOf(contracts) {
  const entries = [];
  const problems = [];
  for (const { file, json } of contracts) {
    const golden = json && typeof json === 'object' ? json.golden : undefined;
    if (golden === undefined) continue;
    if (!golden || typeof golden !== 'object' || Array.isArray(golden)) { problems.push(`${file}: golden must be an object`); continue; }
    if (!('scenarios' in golden)) continue;
    const map = golden.scenarios;
    if (!map || typeof map !== 'object' || Array.isArray(map)) { problems.push(`${file}: golden.scenarios must be an object { <scenario id>: { … } }, got ${JSON.stringify(map).slice(0, 40)}`); continue; }
    for (const [id, spec] of Object.entries(map)) {
      if (!spec || typeof spec !== 'object' || Array.isArray(spec)) { problems.push(`${file}: golden.scenarios.${id} must be an object`); continue; }
      entries.push({ file, id, spec, contract: json });
    }
  }
  return { entries, problems };
}
const rubricBItems = JSON.parse(fs.readFileSync(path.join(repoRoot, 'tests/skill-evals/review-rubric.json'), 'utf8')).rubric_items.map((i) => i.item_id).filter((x) => /^B\d+$/.test(x));
const contractGolden = (() => {
  for (const [name, json, want] of [
    ['an object', { golden: { scenarios: { a: {} } } }, ''],
    ['no golden', {}, ''],
    ['an array in place of the object', { golden: { scenarios: [{ id: 'a' }] } }, 'golden.scenarios must be an object'],
    ['a string in place of the object', { golden: { scenarios: 'a' } }, 'golden.scenarios must be an object'],
    ['an entry that is not an object', { golden: { scenarios: { a: 'x' } } }, 'golden.scenarios.a must be an object'],
  ]) {
    const got = contractGoldenOf([{ file: 'c.json', json }]).problems;
    if (want ? !got.some((p) => p.includes(want)) : got.length) {
      console.error(`FAIL contract golden probe ${name}: ${got.join('; ') || 'no problem reported'}`);
      process.exit(1);
    }
  }
  const dir = path.join(repoRoot, 'tests/contract');
  const got = contractGoldenOf(fs.readdirSync(dir).filter((n) => n.endsWith('.json')).sort().map((n) => ({ file: `tests/contract/${n}`, json: JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')) })));
  if (got.problems.length) {
    for (const problem of got.problems) console.error(`FAIL contract golden: ${problem}`);
    process.exit(1);
  }
  return got;
})();

const sentencesOf = (paragraph) => paragraph.split(/(?<=[.!?])(?<!^\d+\.)\s+(?=[A-Z`«"])/).map((x) => x.trim()).filter(Boolean);
function ruleParagraph(readFile, source, section, lead) {
  let text;
  try { text = readFile(source).replace(/\r\n?/g, '\n'); } catch (e) { return { error: `${source} is not readable` }; }
  const m = text.match(new RegExp(`^## ${section.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'm'));
  if (!m) return { error: `${source} has no "## ${section}" section` };
  const tail = text.slice(m.index + m[0].length);
  const next = tail.match(/^#{1,2}\s+/m);
  const body = tail.slice(0, next ? next.index : tail.length);
  // Строка таблицы — единица правила, как абзац: lead начинается с «|».
  const units = lead.startsWith('|') ? body.split('\n') : body.split(/\n[ \t]*\n/);
  const paras = units.map((p) => p.trim()).filter((p) => p.startsWith(lead));
  if (paras.length !== 1) return { error: `${source} "## ${section}": ${paras.length} ${lead.startsWith('|') ? 'table rows' : 'paragraphs'} start with ${JSON.stringify(lead)}, exactly one is required` };
  return { paragraph: paras[0] };
}
const LAYER_WORDS = ['reference', 'limits'];
function notInAnswerLayerProblem(s, c, layers) {
  const value = c.not_in_answer;
  const m = typeof value === 'string' ? value.match(/^([^\s:]+): \S/) : null;
  if (!m) return `not_in_answer ${JSON.stringify(String(value).slice(0, 50))} must be «<layer>: <why>»`;
  const layer = m[1];
  if (/^S\d+$/.test(layer)) return (s.rubric || []).some((i) => i.id === layer) ? '' : `not_in_answer names ${layer}, not a rubric item of the scenario`;
  if (/^B\d+$/.test(layer)) return layers.rubricB.has(layer) ? '' : `not_in_answer names ${layer}, not a rubric B item`;
  if (/^K\d+-\d\d$/.test(layer)) {
    if (!layers.checkTags.has(layer)) return `not_in_answer names ${layer}, not a check tag [${layer}] of scripts/test-*.js`;
    const piece = layer.split('-')[0];
    const owners = [...new Set((s.rubric || []).map((i) => i.owner))];
    return owners.includes(piece) ? '' : `not_in_answer names ${layer}, a check of ${piece}, not of the scenario's piece (${owners.join(', ') || 'none: no scenario rubric items'})`;
  }
  if (layer === 'limits') {
    const recs = (layers.limits && layers.limits.get(s.id)) || [];
    return recs.some((t) => t.includes(s.id) || t.includes(c.text)) ? '' : `not_in_answer names limits, but no limits record of the contract that pins ${s.id} names the scenario or the clause`;
  }
  // reference: связь с текстом справочника держит ревью (механически не проверяется).
  if (LAYER_WORDS.includes(layer)) return '';
  return `not_in_answer names the layer ${JSON.stringify(layer)}, outside the closed set (S<n> of the scenario, B<n>, K<n>-NN, ${LAYER_WORDS.join(', ')})`;
}
function ruleClauseProblems(list, allFixtures, readFile, layers) {
  const problems = [];
  let clauses = 0;
  for (const s of list) {
    const required = Array.isArray(s.rubric) && s.rubric.length > 0;
    if (!('rule_clauses' in s)) { if (required) problems.push(`${s.id}: the scenario carries scenario rubric items, so it names the rule it checks in rule_clauses (0003 п.12, #120)`); continue; }
    const own = allFixtures.filter((f) => f.id === s.id);
    const good = own.filter((f) => f.expectedPass === true);
    const bad = own.filter((f) => f.expectedPass === false);
    if (!s.rule_clauses.some((g) => Array.isArray(g.clauses) && g.clauses.some((c) => typeof c.witness === 'string'))) problems.push(`${s.id}: no clause of rule_clauses has a witness — every clause is in not_in_answer, the answer checks nothing of the rule`);
    for (const group of s.rule_clauses) {
      const where = `${s.id}: ${group.section} «${group.lead}»`;
      const got = ruleParagraph(readFile, group.source, group.section, group.lead);
      if (got.error) { problems.push(`${s.id}: ${got.error}`); continue; }
      const sentences = sentencesOf(got.paragraph);
      const named = group.clauses.map((c) => c.text);
      for (const t of named) if (!sentences.includes(t)) problems.push(`${where}: the clause ${JSON.stringify(t.slice(0, 70))} is not a sentence of the paragraph`);
      for (const t of sentences) if (!named.includes(t)) problems.push(`${where}: the sentence ${JSON.stringify(t.slice(0, 70))} has no clause (remainder) — name its witness or the layer that holds it`);
      for (const c of group.clauses) {
        clauses++;
        if (typeof c.witness !== 'string') {
          const bad = notInAnswerLayerProblem(s, c, layers);
          if (bad) problems.push(`${where}: the clause ${JSON.stringify(c.text.slice(0, 50))}: ${bad}`);
          continue;
        }
        const probe = { id: s.id, mustMatch: [c.witness] };
        for (const f of good) if (evaluateScenario(probe, f.output).length) problems.push(`${where}: the witness of ${JSON.stringify(c.text.slice(0, 50))} fails on the passing sample "${f.name.slice(0, 60)}" — the sample breaks the rule its scenario cites`);
        if (!bad.some((f) => evaluateScenario(probe, f.output).length)) problems.push(`${where}: the witness of ${JSON.stringify(c.text.slice(0, 50))} matches every failing sample — an empty witness`);
      }
    }
  }
  return { problems, clauses };
}

{
  // Самопроверки на синтетике (файл-владелец подставлен).
  const owner = '# T\n\n## Q\n\nAsk the delivery first. Offer Doesn\'t matter and Don\'t know [design].\n\nOther paragraph [design].\n\n2. Numbered rule. Its second sentence [design].\n\n| Tool | Text | Status |\n|---|---|---|\n| Tool A | keep my wording | [design] |\n';
  const readFile = (rel) => { if (rel !== 'probe.md') throw new Error('no'); return owner; };
  const probeLayers = { rubricB: new Set(['B5']), checkTags: new Set(['K7-01', 'K11-01']), limits: new Map([['deck-rc', ['deck-rc: нет живой базы']], ['deck-other', ['Offer Doesn\'t matter and Don\'t know [design].']]]) };
  const clauses = (extra = []) => [{ source: 'probe.md', section: 'Q', lead: 'Ask the delivery', clauses: [{ text: 'Ask the delivery first.', witness: '[?]' }, { text: 'Offer Doesn\'t matter and Don\'t know [design].', witness: 'не важно[\\s\\S]*не знаю' }, ...extra] }];
  const s = { id: 'deck-rc', rubric: [{ id: 'S1', text: 't', data: false, owner: 'K7' }], rule_clauses: clauses() };
  const good = { id: 'deck-rc', name: 'good', expectedPass: true, output: 'Как смотреть? Ответ «не важно» или «не знаю».' };
  const bad = { id: 'deck-rc', name: 'bad', expectedPass: false, output: 'Brief.' };
  for (const [name, list, fxs, want] of [
    ['every sentence has a witness that holds', [s], [good, bad], ''],
    ['remainder: a sentence without a clause', [{ ...s, rule_clauses: [{ ...clauses()[0], clauses: clauses()[0].clauses.slice(0, 1) }] }], [good, bad], 'has no clause (remainder)'],
    ['a clause that is not a sentence of the paragraph', [{ ...s, rule_clauses: clauses([{ text: 'Never ask twice.', not_in_answer: 'K7-01: x' }]) }], [good, bad], 'is not a sentence of the paragraph'],
    ['a passing sample breaks the rule (no escapes)', [s], [{ ...good, output: 'Как смотреть?' }, bad], 'fails on the passing sample'],
    ['an empty witness (every failing sample matches)', [s], [good, { ...bad, output: 'Как? не важно, не знаю' }], 'an empty witness'],
    ['a scenario with rubric items without rule_clauses', [{ id: 'deck-rc', rubric: s.rubric }], [good, bad], 'names the rule it checks in rule_clauses'],
    ['any piece is bound (not a list of pieces)', [{ id: 'deck-rc', rubric: [{ ...s.rubric[0], owner: 'K10' }] }], [good, bad], 'names the rule it checks in rule_clauses'],
    ['a scenario without rubric items is not bound', [{ id: 'plain-rc' }], [good, bad], ''],
    ['a table row as the unit of the rule', [{ ...s, rule_clauses: [{ source: 'probe.md', section: 'Q', lead: '| Tool A |', clauses: [{ text: '| Tool A | keep my wording | [design] |', witness: '[?]' }] }] }], [good, bad], ''],
    ['a table row lead that names no row', [{ ...s, rule_clauses: [{ source: 'probe.md', section: 'Q', lead: '| Tool B |', clauses: [{ text: 'x', witness: '[?]' }] }] }], [good, bad], 'table rows start with'],
    ['a numbered paragraph: the number belongs to its first sentence', [{ ...s, rule_clauses: [{ source: 'probe.md', section: 'Q', lead: '2. Numbered', clauses: [{ text: '2. Numbered rule.', witness: '[?]' }, { text: 'Its second sentence [design].', not_in_answer: 'K7-01: x' }] }] }], [good, bad], ''],
    ['a numbered paragraph: the bare number is no sentence', [{ ...s, rule_clauses: [{ source: 'probe.md', section: 'Q', lead: '2. Numbered', clauses: [{ text: '2.', not_in_answer: 'K7-01: x' }, { text: 'Numbered rule.', witness: '[?]' }, { text: 'Its second sentence [design].', not_in_answer: 'K7-01: x' }] }] }], [good, bad], 'is not a sentence of the paragraph'],
    ['a lead that names no paragraph', [{ ...s, rule_clauses: [{ ...clauses()[0], lead: 'Missing' }] }], [good, bad], 'exactly one is required'],
    ['every clause in not_in_answer (no witness)', [{ ...s, rule_clauses: [{ ...clauses()[0], clauses: clauses()[0].clauses.map((c) => ({ text: c.text, not_in_answer: 'S1: x' })) }] }], [good, bad], 'no clause of rule_clauses has a witness'],
    ['limits without a record of the contract that names the scenario or the clause', [{ ...s, id: 'deck-x', rule_clauses: [{ ...clauses()[0], clauses: [clauses()[0].clauses[0], { text: clauses()[0].clauses[1].text, not_in_answer: 'limits: x' }] }] }], [{ ...good, id: 'deck-x' }, { ...bad, id: 'deck-x' }], 'no limits record of the contract that pins deck-x'],
    ['limits named by the clause text in a record of the contract', [{ ...s, id: 'deck-other', rule_clauses: [{ ...clauses()[0], clauses: [clauses()[0].clauses[0], { text: clauses()[0].clauses[1].text, not_in_answer: 'limits: x' }] }] }], [{ ...good, id: 'deck-other' }, { ...bad, id: 'deck-other' }], ''],
    ...[['S1: the item holds it', ''], ['B5: the judge holds it', ''], ['K7-01: the pinned text', ''], ['K11-01: a check of another piece', 'a check of K11, not of the scenario\'s piece (K7)'], ['reference: the text', ''], ['limits: no live base', ''],
      ['x', 'must be «<layer>: <why>»'], ['holds by review', 'must be «<layer>: <why>»'], ['S9: no such item', 'not a rubric item of the scenario'],
      ['B99: no such item', 'not a rubric B item'], ['K99-01: no such check', 'not a check tag'], ['review: someone', 'outside the closed set']]
      .map(([layer, want]) => [`not_in_answer ${JSON.stringify(layer)}`, [{ ...s, rule_clauses: [{ ...clauses()[0], clauses: [clauses()[0].clauses[0], { text: clauses()[0].clauses[1].text, not_in_answer: layer }] }] }], [good, bad], want]),
  ]) {
    const got = ruleClauseProblems(list, fxs, readFile, probeLayers).problems;
    const ok = want ? got.some((p) => p.includes(want)) : got.length === 0;
    if (!ok) {
      console.error(`FAIL rule-clause probe ${name}: ${got.join('; ') || 'no problem reported'}`);
      process.exit(1);
    }
  }
  const checkTags = new Set();
  for (const name of fs.readdirSync(path.join(repoRoot, 'scripts')).filter((n) => /^test-.*\.js$/.test(n) && n !== 'test-golden-regex.js')) {
    for (const m of fs.readFileSync(path.join(repoRoot, 'scripts', name), 'utf8').matchAll(/\[(K\d+-\d\d)\]/g)) checkTags.add(m[1]);
  }
  // limits контракта, который закрепляет сценарий: запись — строка или объект
  // (читаются его строковые значения: what, owner …).
  const limits = new Map();
  for (const e of contractGolden.entries) {
    const recs = Array.isArray(e.contract.limits) ? e.contract.limits : [];
    const texts = recs.map((r) => (typeof r === 'string' ? r : r && typeof r === 'object' ? Object.values(r).filter((v) => typeof v === 'string').join('\n') : ''));
    limits.set(e.id, [...(limits.get(e.id) || []), ...texts]);
  }
  const rc = ruleClauseProblems(scenarioList, fixtures, (rel) => fs.readFileSync(path.join(repoRoot, rel), 'utf8'), { rubricB: new Set(rubricBItems), checkTags, limits });
  if (rc.problems.length) {
    for (const problem of rc.problems) console.error(`FAIL rule clauses: ${problem}`);
    process.exit(1);
  }
  console.log(`rule clauses: ${rc.clauses} clauses read against the samples of ${scenarioList.filter((x) => 'rule_clauses' in x).length} scenarios`);
}

// Пункты рубрики сценария, прочитанные на образцах (0003 п.11, #108; мера S4:
// одна проверка для всех кусков, docs/PROCESS.md раздел 8). Множество — все
// сценарии со сценарными пунктами рубрики, какой бы кусок их ни добавил. Данные
// объявляет контракт куска: golden.scenarios.<id> в tests/contract/*.json, ровно
// в одном контракте на сценарий:
//   rubric      — закреплённая копия пунктов { id, text, data, owner, checked_on }:
//                 текст, который прочитан; checked_on — имена образцов, против
//                 которых его прочитали, = все образцы expectedPass: true сценария;
//   badSamples  — по записи на каждый образец expectedPass: false (по имени):
//                 { name, item } — один пункт (сценария или рубрики B), который
//                 отвечает «нет»; { name, several: [≥ 2 пунктов], why } — образец с
//                 несколькими дефектами или один дефект, на который «нет» отвечают
//                 два пункта; { name, none: why } — дефект без пункта рубрики. why
//                 ссылается на решение или разбор: номер issue (#N) или дату;
//   rule_units  — абзацы правила [{ source, section, lead }], которые сценарий
//                 обязан разобрать в rule_clauses: множество групп rule_clauses =
//                 rule_units (ревью S4, раунд 1, важное 1);
//   no_rubric   — вместо rubric/badSamples/rule_units: почему у названного в
//                 контракте сценария нет сценарных пунктов, с решением (#N или
//                 дата; мелочь 4). Пара сценарий + name образца уникальна (мелочь 1);
//   rubric_in   — вместо rubric/badSamples/rule_units: сценарий общий для двух
//                 контрактов, его пункты закрепляет другой контракт (путь
//                 tests/contract/<file>.json, где golden.scenarios.<id>.rubric
//                 есть). Контракт держит свои данные сценария (копию и т. п.),
//                 рубрику не копирует: дом у пунктов один (deck-deepseek-chat:
//                 visuals.json -> adapters-b.json после PR 146).
// Что пункт — одно утверждение и что судья ответит «нет» именно названным
// пунктом, механически не проверяется: держат ревью тестов и живой гейт.
// Сценарий без сценарных пунктов и без записи в контракте допустим (он не несёт
// пункта рубрики). Поэтому сценарий может потерять rubric вместе со всей своей
// записью golden.scenarios.<id> (например deck-sales-report-sources из
// charts.json) — проверка зелёная: какие сценарии обязаны нести пункты, знает
// только перечень, а перечня нет (ревью S4, раунд 2, п.2). Стража нет, держит
// ревью: удаление rubric сценария или записи golden.scenarios — правка, которую
// ревью тестов куска читает явно.
const PIN_ITEM_KEYS = ['id', 'text', 'data', 'owner', 'checked_on'];
const DECISION_REF = /#\d+|\b20\d\d-\d\d-\d\d\b/;
function rubricPinProblems(list, allFixtures, pins, rubricB) {
  const problems = [];
  const isStr = (x) => typeof x === 'string' && x.trim() !== '';
  const withRubric = new Map(list.filter((s) => Array.isArray(s.rubric) && s.rubric.length).map((s) => [s.id, s]));
  // Образец называют по имени (checked_on, badSamples): пара сценарий + name уникальна.
  const seen = new Set();
  for (const f of allFixtures) {
    const k = `${f.id}\u0000${f.name}`;
    if (seen.has(k)) problems.push(`${f.id}: two samples are named "${String(f.name).slice(0, 60)}" — checked_on and badSamples name a sample by its name, the pair scenario + name is unique`);
    seen.add(k);
  }
  const byId = new Map();
  for (const p of pins) {
    const at = `${p.file}: golden.scenarios.${p.id}`;
    if ('rubric_in' in p.spec) {
      // Ссылка на дом пунктов в другом контракте: сама пунктов не закрепляет.
      const home = p.spec.rubric_in;
      if (['rubric', 'no_rubric', 'badSamples', 'rule_units'].some((k) => k in p.spec)) problems.push(`${at} carries rubric_in together with rubric, no_rubric, badSamples or rule_units — the items have one home`);
      else if (!isStr(home) || home === p.file || !pins.some((q) => q.file === home && q.id === p.id && 'rubric' in q.spec)) problems.push(`${at}.rubric_in must name another contract that pins golden.scenarios.${p.id}.rubric, got ${JSON.stringify(home)}`);
      else if (!withRubric.has(p.id)) problems.push(`${at}.rubric_in: the scenario carries no scenario rubric items (stale reference)`);
      continue;
    }
    if ('no_rubric' in p.spec) {
      // Сценарий без пунктов в контракте — только с причиной (ревью S4, раунд 1, мелочь 4).
      if ('rubric' in p.spec) problems.push(`${at} carries both rubric and no_rubric`);
      else if (!isStr(p.spec.no_rubric) || !DECISION_REF.test(p.spec.no_rubric)) problems.push(`${at}.no_rubric must say why the scenario has no rubric items and name the decision (an issue #N or a date YYYY-MM-DD)`);
      else if (withRubric.has(p.id)) problems.push(`${at}.no_rubric: the scenario carries scenario rubric items — pin them`);
      else if (!list.some((s) => s.id === p.id)) problems.push(`${at}.no_rubric names no scenario of tests/golden/scenarios.json`);
      continue;
    }
    if (!('rubric' in p.spec)) { problems.push(`${at} pins no rubric: a scenario named in a contract carries scenario rubric items (pin rubric, badSamples, rule_units) or the contract says why it has none in no_rubric`); continue; }
    if (!withRubric.has(p.id)) { problems.push(`${at}.rubric pins a scenario without scenario rubric items (stale pin)`); continue; }
    if (!byId.has(p.id)) byId.set(p.id, []);
    byId.get(p.id).push(p);
  }
  let items = 0;
  let bads = 0;
  for (const [id, s] of withRubric) {
    const own = byId.get(id) || [];
    if (own.length !== 1) { problems.push(`${id}: ${own.length ? `pinned in ${own.length} contracts (${own.map((p) => p.file).join(', ')}), exactly one` : 'no contract pins the scenario rubric'} (golden.scenarios.${id}.rubric in tests/contract/*.json)`); continue; }
    const { file, spec } = own[0];
    const where = `${id} (${file})`;
    const good = new Set(allFixtures.filter((f) => f.id === id && f.expectedPass === true).map((f) => f.name));
    const bad = allFixtures.filter((f) => f.id === id && f.expectedPass === false).map((f) => f.name);
    if (!Array.isArray(spec.rubric)) { problems.push(`${where}: rubric must be an array of { ${PIN_ITEM_KEYS.join(', ')} }`); continue; }
    const pinned = new Map();
    spec.rubric.forEach((p, i) => {
      const ok = p && typeof p === 'object' && !Array.isArray(p) && Object.keys(p).every((k) => PIN_ITEM_KEYS.includes(k)) && isStr(p.id) && isStr(p.text) && typeof p.data === 'boolean' && isStr(p.owner) && Array.isArray(p.checked_on) && p.checked_on.every(isStr);
      if (!ok) { problems.push(`${where}: rubric[${i}] must be { ${PIN_ITEM_KEYS.join(', ')} } (checked_on: names of passing samples), got ${JSON.stringify(p).slice(0, 80)}`); return; }
      if (pinned.has(p.id)) problems.push(`${where}: the pinned item ${p.id} is pinned twice`);
      pinned.set(p.id, p);
    });
    for (const i of s.rubric) {
      const p = pinned.get(i.id);
      if (!p) { problems.push(`${where}: the scenario item ${i.id} has no pinned copy (remainder)`); continue; }
      for (const k of ['text', 'data', 'owner']) if (p[k] !== i[k]) problems.push(`${where}: the scenario item ${i.id} differs from its pinned copy in ${k} — the new item was not read against the passing samples (0003 п.11)`);
    }
    for (const k of pinned.keys()) if (!s.rubric.some((i) => i.id === k)) problems.push(`${where}: the pinned item ${k} is not an item of the scenario rubric`);
    // Абзацы правила, которые сценарий обязан разобрать в rule_clauses, задаёт
    // контракт куска, а не сценарий (ревью S4, раунд 1, важное 1): группа,
    // удалённая или подменённая только в сценарии, — провал.
    const unitKey = (u) => `${u.source} "## ${u.section}" «${u.lead}»`;
    const units = spec.rule_units;
    const unitOk = (u) => u && typeof u === 'object' && !Array.isArray(u) && Object.keys(u).sort().join(',') === 'lead,section,source' && isStr(u.source) && isStr(u.section) && isStr(u.lead);
    if (!Array.isArray(units) || !units.length || !units.every(unitOk)) problems.push(`${where}: rule_units must list the rule paragraphs the scenario answers to, [{ source, section, lead }] — the set of rule_clauses groups is the contract's, not the scenario's`);
    else {
      const want = units.map(unitKey);
      const got = (Array.isArray(s.rule_clauses) ? s.rule_clauses : []).map(unitKey);
      for (const [name, keys] of [['rule_units', want], ['rule_clauses', got]]) if (new Set(keys).size !== keys.length) problems.push(`${where}: ${name} names one rule paragraph twice`);
      for (const k of want) if (!got.includes(k)) problems.push(`${where}: the rule unit ${k} has no group in the scenario rule_clauses (remainder)`);
      for (const k of got) if (!want.includes(k)) problems.push(`${where}: the rule_clauses group ${k} is not a rule unit of the contract (rule_units)`);
    }
    for (const p of pinned.values()) {
      items++;
      const read = new Set(p.checked_on);
      for (const n of good) if (!read.has(n)) problems.push(`${where}: the item ${p.id} was not read against the passing sample "${n.slice(0, 60)}" (checked_on, remainder)`);
      for (const n of read) if (!good.has(n)) problems.push(`${where}: the item ${p.id} names in checked_on "${n.slice(0, 60)}", not a passing sample of the scenario`);
    }
    // Один дефект — один пункт, который отвечает «нет» (#108).
    const known = new Set([...s.rubric.map((i) => i.id), ...rubricB]);
    if (!Array.isArray(spec.badSamples)) { problems.push(`${where}: badSamples must list a record for every failing sample of the scenario (#108)`); continue; }
    const recs = new Map();
    spec.badSamples.forEach((b, i) => {
      const keys = b && typeof b === 'object' && !Array.isArray(b) ? Object.keys(b).sort().join(',') : '';
      const one = keys === 'item,name' && isStr(b.item);
      const several = keys === 'name,several,why' && Array.isArray(b.several) && b.several.length >= 2 && b.several.every(isStr) && isStr(b.why);
      const none = keys === 'name,none' && isStr(b.none);
      if (!isStr(b && b.name) || !(one || several || none)) { problems.push(`${where}: badSamples[${i}] must be { name, item } | { name, several: [≥ 2 items], why } | { name, none }, got ${JSON.stringify(b).slice(0, 80)}`); return; }
      if (recs.has(b.name)) problems.push(`${where}: two badSamples records name "${b.name.slice(0, 60)}"`);
      recs.set(b.name, b);
      const label = `${where}: the badSamples record "${b.name.slice(0, 60)}"`;
      if (!bad.includes(b.name)) problems.push(`${label} names no failing sample of the scenario`);
      for (const x of one ? [b.item] : several ? b.several : []) if (!known.has(x)) problems.push(`${label} names ${x}, neither a scenario item nor a rubric B item`);
      if (several && new Set(b.several).size !== b.several.length) problems.push(`${label} repeats an item in several`);
      const why = several ? b.why : none ? b.none : '';
      if ((several || none) && !DECISION_REF.test(why)) problems.push(`${label}: the reason names no decision (an issue #N or a date YYYY-MM-DD)`);
    });
    for (const n of bad) {
      bads++;
      if (!recs.has(n)) problems.push(`${where}: the failing sample "${n.slice(0, 60)}" has no badSamples record — name the one rubric item that answers «no» (#108, remainder)`);
    }
  }
  return { problems, items, bads };
}


// Одна схема полей сценария (#75, docs/specs/0003 «Контракт охватывает и код»):
// закрытый список полей держит владелец формата — SCENARIO_SCHEMA из
// scripts/golden-assertions.js, validateScenarios отвергает поле вне схемы
// (пробы unknown field — tests/golden/validator-probes.json). Другие куски
// (обвязка K4 scripts/live/) схему импортируют и своих списков не держат.
// Здесь: схема экспортируется и описана (имя -> { required, text }); сценарий
// со всеми полями, которые знают куски (golden, K1 ac, K4 route/attachments/
// followUp), валидатор принимает.
{
  const { SCENARIO_SCHEMA, scenarioFieldErrors } = require('./golden-assertions');
  const schemaProblems = [];
  if (!SCENARIO_SCHEMA || typeof SCENARIO_SCHEMA !== 'object' || Array.isArray(SCENARIO_SCHEMA) || !Object.keys(SCENARIO_SCHEMA).length) {
    schemaProblems.push('scripts/golden-assertions.js must export SCENARIO_SCHEMA: { <field>: { required, text } }');
  } else {
    for (const [name, def] of Object.entries(SCENARIO_SCHEMA)) {
      if (!def || typeof def.required !== 'boolean' || typeof def.text !== 'string' || !def.text.trim()) schemaProblems.push(`SCENARIO_SCHEMA.${name} must be { required: boolean, text: non-empty invariant of the value }`);
    }
    if (!SCENARIO_SCHEMA.id || SCENARIO_SCHEMA.id.required !== true) schemaProblems.push('SCENARIO_SCHEMA.id must be required');
  }
  if (typeof scenarioFieldErrors !== 'function') schemaProblems.push('scripts/golden-assertions.js must export scenarioFieldErrors(scenario): the field check of one scenario, used by validateScenarios and by other pieces');
  const full = {
    id: 'schema-probe-full', request: 'r a', mustMatch: ['a'], mustNotMatch: ['b'], tier: { mustMatch: ['form'], mustNotMatch: ['meaning'] },
    why: 'w', ac: ['AC-1'], route: 'core', attachments: ['sales-ru.csv'], followUp: 'f', evidence: [{ mustMatch: 0, request: 'a' }],
    rule_clauses: [{ source: 'f.md', section: 'Q', lead: 'L', clauses: [{ text: 'L.', witness: 'a' }, { text: 'M.', not_in_answer: 'K7-01: x' }] }],
  };
  const fullErrors = validateScenarios([full]);
  if (fullErrors.length) schemaProblems.push(`a scenario with every known field is refused: ${fullErrors.join('; ')}`);
  for (const field of ['routee', 'followup', 'Route', 'attachment']) {
    const errors = validateScenarios([{ ...full, [field]: 'x' }]);
    if (!errors.some((e) => e.includes(`unknown field ${JSON.stringify(field)}`))) schemaProblems.push(`field ${field} outside the schema is accepted by validateScenarios`);
    if (typeof scenarioFieldErrors === 'function') {
      const own = scenarioFieldErrors({ ...full, [field]: 'x' });
      if (!Array.isArray(own) || !own.some((e) => e.includes(`unknown field ${JSON.stringify(field)}`))) schemaProblems.push(`field ${field} outside the schema is accepted by scenarioFieldErrors`);
    }
  }
  if (typeof scenarioFieldErrors === 'function') {
    const clean = scenarioFieldErrors(full);
    if (!Array.isArray(clean) || clean.length) schemaProblems.push(`scenarioFieldErrors refuses a scenario with every known field: ${JSON.stringify(clean)}`);
  }
  if (schemaProblems.length) {
    for (const problem of schemaProblems) console.error(`FAIL scenario schema: ${problem}`);
    process.exit(1);
  }
}

// Маршрут живого прогона (#75): правило над deck-* живёт здесь, у владельца
// правил префикса, а не в тесте обвязки K4. Маршруты — собственные ключи
// scripts/live/routes.json (данные K4, их потребитель — scripts/live/lib.js):
//   - у каждого deck-* есть route, и это собственный ключ routes;
//   - deck-neg-* (не презентация) -> route core; остальные deck-* -> маршрут,
//     чьи команды загрузчика скилла (load: [[verb, ...args]], #75) содержат
//     section references/presentations.md (SKILL.md, «Reference Files»:
//     presentations.md, когда артефакт — презентация, «whatever the route»);
//   - любой сценарий, у которого route есть, называет собственный ключ routes.
// Новый deck-* без route краснеет здесь — в офлайн-гейте автора сценария, до
// слияния, а не только в обвязке K4.
function deckRouteProblems(list, routes) {
  const problems = [];
  const has = (name) => typeof name === 'string' && Object.prototype.hasOwnProperty.call(routes, name);
  for (const s of list) {
    const deck = s.id.startsWith('deck-');
    if (!('route' in s)) {
      if (deck) problems.push(`${s.id}: deck-* scenarios name their live route in "route" (a key of scripts/live/routes.json)`);
      continue;
    }
    if (!has(s.route)) { problems.push(`${s.id}: route ${JSON.stringify(s.route)} is not a key of scripts/live/routes.json`); continue; }
    if (!deck) continue;
    const load = Array.isArray(routes[s.route].load) ? routes[s.route].load : [];
    const loadsPres = load.some((c) => Array.isArray(c) && c[0] === 'section' && c[1] === 'references/presentations.md');
    if (s.id.startsWith('deck-neg-')) {
      if (s.route !== 'core') problems.push(`${s.id}: deck-neg-* is not a presentation, its route is core, got ${s.route}`);
    } else if (!loadsPres) {
      problems.push(`${s.id}: a presentation scenario needs a route that loads references/presentations.md (pm-load.js section), got ${s.route}`);
    }
  }
  return problems;
}

{
  const liveRoutes = JSON.parse(fs.readFileSync(path.join(repoRoot, 'scripts/live/routes.json'), 'utf8')).routes;
  // Самопроверки правила на синтетике (deck-probe-*), как у блока AC.
  const PRES = ['section', 'references/presentations.md', 'Presentations'];
  const probeRoutes = { core: { load: [] }, presentation: { load: [PRES] }, gammaish: { load: [PRES, ['route', 'gamma'], ['template', 'O']] }, templateOnly: { load: [['template', 'O']] } };
  const pres = { id: 'deck-probe-pres', route: 'presentation' };
  const gam = { id: 'deck-probe-gamma', route: 'gammaish' };
  const neg = { id: 'deck-neg-probe', route: 'core' };
  for (const [name, list, want] of [
    ['correct routes', [pres, gam, neg, { id: 'plain', route: 'core' }, { id: 'plain-no-route' }], ''],
    ['deck-* without route', [{ id: 'deck-probe-x' }], 'name their live route'],
    ['deck-* with a misspelt route', [{ ...pres, route: 'presentaton' }], 'is not a key of scripts/live/routes.json'],
    ['deck-* with an inherited key as route', [{ ...pres, route: 'toString' }], 'is not a key of scripts/live/routes.json'],
    ['deck-* with an empty route', [{ ...pres, route: '' }], 'is not a key of scripts/live/routes.json'],
    ['deck-neg-* routed as a presentation', [{ ...neg, route: 'presentation' }], 'its route is core'],
    ['presentation routed to core', [{ ...gam, route: 'core' }], 'loads references/presentations.md'],
    ['presentation routed to a route without presentations.md', [{ ...gam, route: 'templateOnly' }], 'loads references/presentations.md'],
    ['non-deck scenario with an unknown route', [{ id: 'plain', route: 'ghost' }], 'is not a key of scripts/live/routes.json'],
  ]) {
    const got = deckRouteProblems(list, probeRoutes);
    const ok = want ? got.some((p) => p.includes(want)) : got.length === 0;
    if (!ok) {
      console.error(`FAIL deck route probe ${name}: ${got.join('; ') || 'no problem reported'}`);
      process.exit(1);
    }
  }
  if (!liveRoutes || typeof liveRoutes !== 'object' || Array.isArray(liveRoutes)) {
    console.error('FAIL deck route: scripts/live/routes.json has no "routes" object');
    process.exit(1);
  }
  const routeProblems = deckRouteProblems(scenarioList, liveRoutes);
  if (routeProblems.length) {
    for (const problem of routeProblems) console.error(`FAIL deck route: ${problem}`);
    process.exit(1);
  }
}

// Presentation feature (docs/specs/0003, «Клиентские пути»): a deck-* scenario
// is a client path in executable form. Each carries a tier for every assertion,
// and at least one passing and one failing offline sample, each marked with
// its source: synthetic before the live gate, live once a live answer is
// copied in. A fixture source, when present, is one of those two values.
{
  const FIXTURE_SOURCES = ['synthetic', 'live'];
  for (const fixture of fixtures) {
    if (fixture.source !== undefined && !FIXTURE_SOURCES.includes(fixture.source)) {
      console.error(`FAIL ${fixture.name}: fixture source must be synthetic | live, got ${JSON.stringify(fixture.source)}`);
      process.exit(1);
    }
    if (fixture.id.startsWith('deck-') && fixture.source === undefined) {
      console.error(`FAIL ${fixture.name}: deck-* fixtures carry source: synthetic | live`);
      process.exit(1);
    }
  }
  for (const s of scenarioList.filter((x) => x.id.startsWith('deck-'))) {
    const tierProblems = validateScenarios([{ ...s, tier: s.tier || null }]);
    const fullTier = s.tier
      && (!s.mustMatch || (s.tier.mustMatch || []).length === s.mustMatch.length)
      && (!s.mustNotMatch || (s.tier.mustNotMatch || []).length === s.mustNotMatch.length);
    if (!fullTier || tierProblems.length) {
      console.error(`FAIL ${s.id}: deck-* scenarios carry a tier for every assertion${tierProblems.length ? `: ${tierProblems.join('; ')}` : ''}`);
      process.exit(1);
    }
    const own = fixtures.filter((f) => f.id === s.id);
    if (!own.some((f) => f.expectedPass === true) || !own.some((f) => f.expectedPass === false)) {
      console.error(`FAIL ${s.id}: deck-* scenarios need at least one passing and one failing offline fixture`);
      process.exit(1);
    }
  }
}

// Ярус до живой базы (0003, «Проверка закрыта на множестве», п.8; #103). Живая
// база сценария — его проходящий образец source: live (ответ main с живого
// прогона). Пока её нет, каждое утверждение deck-* сценария идёт ярусом
// meaning — все, а не те, что назвал кусок или решение. Исключение одно:
// mustMatch со свидетельством evidence (схема — scripts/golden-assertions.js):
// образец совпадения дословно задан запросом (число из заметок, имя функции).
// Свидетельство проверяется на деле: на каждом проходящем образце сценария
// без этого литерала утверждение падает (литерал держит утверждение, а не
// стоит рядом с ним). Правило префикса deck-* — одно, здесь, для всех кусков;
// идёт после проверок полноты яруса, AC и маршрута, чтобы их сообщения не
// заслонялись.
//
// Регрессия волны (0003 п.8, дополнение #109): то же правило действует для
// сценариев маршрута regression — без проходящего образца source: live каждое
// утверждение идёт ярусом meaning (кроме evidence: request); сценарий
// регрессии без поля tier и без единого образца source: live — провал.
const isRegression = (s) => s.route === 'regression';
// Перечень формулировок (решение владельца 2026-12-09, класс C: #61, #97,
// #102, #103, #119–#121): шаблон, у которого две и больше альтернатив содержат слово, —
// это список способов сказать одно и то же. Он не закрывается ни живой базой
// (#109: живые ответы сказали иначе), ни новым пунктом правила, поэтому по
// ответу модели идёт только ярусом meaning. Ярус form остаётся структуре
// (ограда, знак вопроса, число вопросов, число из запроса) и одиночным
// литералам (имя поля API, продукта). См. docs/PROCESS.md, раздел 7.
const { isWordList } = require('./golden-assertions');
function deckLiveBaseProblems(list, allFixtures) {
  const { literalInText, literalRegex } = require('./golden-assertions');
  const problems = [];
  for (const s of list.filter((x) => x.id.startsWith('deck-') || isRegression(x))) {
    const own = allFixtures.filter((f) => f.id === s.id);
    const live = own.some((f) => f.source === 'live' && f.expectedPass === true);
    if (isRegression(s) && !s.tier && !own.some((f) => f.source === 'live')) problems.push(`${s.id}: a regression scenario carries neither a tier nor a source: live sample — set the tier of every assertion before the live regression of the wave (0003 п.8, #109)`);
    const evidence = new Map((Array.isArray(s.evidence) ? s.evidence : []).map((e) => [e.mustMatch, e.request]));
    for (const field of ['mustMatch', 'mustNotMatch']) {
      (s[field] || []).forEach((pattern, i) => {
        const tier = ((s.tier || {})[field] || [])[i] || 'form';
        if (tier === 'form' && isWordList(pattern) && !(field === 'mustMatch' && evidence.has(i))) {
          problems.push(`${s.id}: ${field}[${i}] is tier form, but the pattern is a list of wordings — it goes meaning even with a live base (docs/PROCESS.md, раздел 7)`);
          return;
        }
        if (tier !== 'form' || live) return;
        if (field === 'mustMatch' && evidence.has(i)) return;
        problems.push(`${s.id}: ${field}[${i}] is tier form, but the scenario has no passing source: live sample (no live base) and ${field === 'mustMatch' ? 'no evidence: request for it' : 'a mustNotMatch has no request evidence'} — it goes meaning until the live base (0003 п.8, ${isRegression(s) ? '#109' : '#103'})`);
      });
    }
    for (const [i, literal] of evidence) {
      if (typeof literal !== 'string' || !Array.isArray(s.mustMatch) || typeof s.mustMatch[i] !== 'string') continue;
      const rx = literalRegex(literal, 'gu');
      for (const f of own.filter((x) => x.expectedPass === true)) {
        if (!literalInText(literal, f.output)) { problems.push(`${s.id}: evidence for mustMatch[${i}] — the passing sample "${f.name.slice(0, 50)}" does not carry the literal ${JSON.stringify(literal)}`); continue; }
        const without = f.output.replace(rx, '⊘');
        if (!evaluateScenario({ id: s.id, mustMatch: [s.mustMatch[i]] }, without).length) problems.push(`${s.id}: evidence for mustMatch[${i}] — the literal ${JSON.stringify(literal)} does not hold the assertion: the passing sample "${f.name.slice(0, 50)}" without it still matches`);
      }
    }
  }
  return problems;
}

// Трещотка для старых сценариев (не deck-* и не regression, docs/PROCESS.md
// раздел 7). Список формулировок в ярусе form запрещён и здесь, кроме записей
// базы tests/golden/legacy-wordlists.json — нарушений, известных на 2026-12-09.
// База только убывает: запись, которой больше нет в сценарии как form-списка,
// тоже провал — её надо удалить из базы.
const legacyKey = (id, field, pattern) => JSON.stringify([id, field, pattern]);
// Потолок базы: число записей на 2026-12-09. Снижать вместе с базой можно,
// поднимать нельзя — иначе база растёт вместе с новым списком.
const LEGACY_WORDLIST_CEILING = 227;
function legacyWordListProblems(list, baseline, ceiling = LEGACY_WORDLIST_CEILING) {
  const problems = [];
  if (baseline.length > ceiling) problems.push(`legacy-wordlists.json: ${baseline.length} entries, the ceiling is ${ceiling} — the base only shrinks`);
  const known = new Map();
  for (const e of baseline) {
    const key = legacyKey(e.id, e.field, e.pattern);
    if (known.has(key)) problems.push(`${e.id}: legacy-wordlists.json lists ${e.field} ${JSON.stringify(e.pattern)} twice`);
    known.set(key, 0);
  }
  // Исключения evidence здесь нет: проверка «литерал держит ассерт» работает
  // только для deck-* и regression.
  for (const s of list.filter((x) => !x.id.startsWith('deck-') && !isRegression(x))) {
    for (const field of ['mustMatch', 'mustNotMatch']) {
      (s[field] || []).forEach((pattern, i) => {
        const tier = ((s.tier || {})[field] || [])[i] || 'form';
        if (tier !== 'form' || !isWordList(pattern)) return;
        const key = legacyKey(s.id, field, pattern);
        if (!known.has(key)) {
          problems.push(`${s.id}: ${field}[${i}] is tier form, but the pattern is a list of wordings and it is not in tests/golden/legacy-wordlists.json — give it tier meaning or a structural assertion (docs/PROCESS.md, раздел 7)`);
          return;
        }
        known.set(key, known.get(key) + 1);
        if (known.get(key) > 1) problems.push(`${s.id}: ${field}[${i}] repeats a list of wordings from the base — one entry covers one assertion`);
      });
    }
  }
  for (const e of baseline) {
    if (known.get(legacyKey(e.id, e.field, e.pattern)) === 0) problems.push(`${e.id}: legacy-wordlists.json lists ${e.field} ${JSON.stringify(e.pattern)}, but the scenario no longer has it as a tier-form list of wordings — remove the entry (the base only shrinks)`);
  }
  return problems;
}
{
  // Самопроверки правила на синтетике (deck-probe-*), как у блока AC.
  const base = { id: 'deck-probe-tier', request: 'notes: rate 19', mustMatch: ['(?<!\\d)19(?!\\d)', 'Key message'], mustNotMatch: ['exactly'], tier: { mustMatch: ['form', 'meaning'], mustNotMatch: ['meaning'] }, evidence: [{ mustMatch: 0, request: '19' }] };
  const good = { id: 'deck-probe-tier', name: 'good', source: 'synthetic', expectedPass: true, output: 'Key message: rate 19' };
  const live = { ...good, name: 'live', source: 'live' };
  for (const [name, list, fxs, want] of [
    ['meaning everywhere, form only with request evidence', [base], [good], ''],
    ['form mustMatch without evidence, synthetic only', [{ ...base, tier: { mustMatch: ['form', 'form'], mustNotMatch: ['meaning'] } }], [good], 'mustMatch[1] is tier form'],
    ['form mustNotMatch, synthetic only', [{ ...base, tier: { mustMatch: ['form', 'meaning'], mustNotMatch: ['form'] } }], [good], 'mustNotMatch[0] is tier form'],
    ['form, the live sample is a failing one', [{ ...base, tier: { mustMatch: ['form', 'form'], mustNotMatch: ['form'] } }], [good, { ...live, expectedPass: false }], 'mustMatch[1] is tier form'],
    ['form with a passing live sample', [{ ...base, tier: { mustMatch: ['form', 'form'], mustNotMatch: ['form'] } }], [good, live], ''],
    ['form word list with a passing live sample', [{ ...base, mustMatch: ['(?<!\\d)19(?!\\d)', '(Key message|Main point)'], tier: { mustMatch: ['form', 'form'], mustNotMatch: ['form'] } }], [good, live], 'pattern is a list of wordings'],
    ['form word list in mustNotMatch with a passing live sample', [{ ...base, mustNotMatch: ['(exactly|ровно)'], tier: { mustMatch: ['form', 'meaning'], mustNotMatch: ['form'] } }], [good, live], 'mustNotMatch[0] is tier form, but the pattern is a list of wordings'],
    ['form structure with alternation of anchors, live sample', [{ ...base, mustMatch: ['(?<!\\d)19(?!\\d)', '(?:^|\\n)Key message'], tier: { mustMatch: ['form', 'form'], mustNotMatch: ['form'] } }], [good, live], ''],
    ['pipe inside a character class is not an alternation', [{ ...base, mustMatch: ['(?<!\\d)19(?!\\d)', 'Key[^|\\n]*message'], tier: { mustMatch: ['form', 'form'], mustNotMatch: ['form'] } }], [good, live], ''],
    ['escapes and group names are not words', [{ ...base, mustMatch: ['(?<!\\d)19(?!\\d)', '(?<open>\\u00AB)|(?<close>\\u00BB)|\\p{Lu}'], tier: { mustMatch: ['form', 'form'], mustNotMatch: ['form'] } }], [good, live], ''],
    ['an escaped backslash before a real alternation', [{ ...base, mustMatch: ['(?<!\\d)19(?!\\d)', '(Key message\\\\|Main point)'], tier: { mustMatch: ['form', 'form'], mustNotMatch: ['form'] } }], [good, live], 'pattern is a list of wordings'],
    ['word list as meaning, live sample', [{ ...base, mustMatch: ['(?<!\\d)19(?!\\d)', '(Key message|Main point)'], tier: { mustMatch: ['form', 'meaning'], mustNotMatch: ['form'] } }], [good, live], ''],
    ['scenario without tier (all form), synthetic only', [{ ...base, tier: undefined }], [good], 'mustMatch[1] is tier form'],
    ['evidence that does not hold the assertion', [{ ...base, request: 'notes: rate 19 or 20', mustMatch: ['19|20', 'Key message'], evidence: [{ mustMatch: 0, request: '19' }] }], [{ ...good, output: 'Key message: rate 19 (was 20)' }], 'does not hold the assertion'],
    ['evidence the passing sample does not carry', [base], [{ ...good, output: 'Key message: rate 19%' }, { ...good, name: 'good2', output: 'Key message: rate' }], 'does not carry the literal'],
    ['regression: no tier and no live sample', [{ ...base, id: 'probe-regr', route: 'regression', tier: undefined, evidence: undefined }], [{ ...good, id: 'probe-regr' }], 'carries neither a tier nor a source: live sample'],
    ['regression: no tier, a passing live sample', [{ ...base, id: 'probe-regr', route: 'regression', tier: undefined, evidence: undefined }], [{ ...live, id: 'probe-regr' }], ''],
    ['regression: tier form, synthetic only', [{ ...base, id: 'probe-regr', route: 'regression', evidence: undefined }], [{ ...good, id: 'probe-regr' }], 'mustMatch[0] is tier form'],
    ['regression: tier meaning, synthetic only', [{ ...base, id: 'probe-regr', route: 'regression', evidence: undefined, tier: { mustMatch: ['meaning', 'meaning'], mustNotMatch: ['meaning'] } }], [{ ...good, id: 'probe-regr' }], ''],
    ['not regression, not deck: the rule does not apply', [{ ...base, id: 'probe-other', route: undefined, tier: undefined, evidence: undefined }], [{ ...good, id: 'probe-other' }], ''],
  ]) {
    const got = deckLiveBaseProblems(list, fxs);
    const ok = want ? got.some((p) => p.includes(want)) : got.length === 0;
    if (!ok) {
      console.error(`FAIL deck tier probe ${name}: ${got.join('; ') || 'no problem reported'}`);
      process.exit(1);
    }
  }
  {
    // Мутации трещотки (PROCESS.md раздел 3): новый список вне базы, устаревшая
    // запись базы; список из базы проходит.
    const sc = { id: 'probe-legacy', request: 'x', mustMatch: ['(format|формат)'] };
    const entry = { id: 'probe-legacy', field: 'mustMatch', pattern: '(format|формат)' };
    for (const [name, list, base, want] of [
      ['a list of wordings that is in the base', [sc], [entry], ''],
      ['a new list of wordings outside the base', [sc], [], 'not in tests/golden/legacy-wordlists.json'],
      ['a new list in mustNotMatch outside the base', [{ ...sc, mustNotMatch: ['(exactly|ровно)'] }], [entry], 'mustNotMatch[0] is tier form'],
      ['evidence does not exempt a legacy list', [{ ...sc, evidence: [{ mustMatch: 0, request: 'x' }] }], [], 'not in tests/golden/legacy-wordlists.json'],
      ['a second copy of a base list', [{ ...sc, mustMatch: ['(format|формат)', '(format|формат)'] }], [entry], 'repeats a list of wordings'],
      ['a base entry listed twice', [sc], [entry, entry], 'twice'],
      ['the base above its ceiling', [sc], [entry], 'the ceiling is 0'],
      ['a base entry the scenario no longer has', [{ ...sc, tier: { mustMatch: ['meaning'] } }], [entry], 'the base only shrinks'],
      ['deck and regression scenarios are not the ratchet', [{ ...sc, id: 'deck-probe-legacy' }, { ...sc, route: 'regression' }], [], ''],
    ]) {
      const got = legacyWordListProblems(list, base, name === 'the base above its ceiling' ? 0 : undefined);
      const ok = want ? got.some((p) => p.includes(want)) : got.length === 0;
      if (!ok) {
        console.error(`FAIL legacy word-list probe ${name}: ${got.join('; ') || 'no problem reported'}`);
        process.exit(1);
      }
    }
    const baselinePath = path.join(repoRoot, 'tests/golden/legacy-wordlists.json');
    const legacyProblems = legacyWordListProblems(scenarioList, JSON.parse(fs.readFileSync(baselinePath, 'utf8')).entries);
    if (legacyProblems.length) {
      for (const problem of legacyProblems) console.error(`FAIL legacy word list: ${problem}`);
      process.exit(1);
    }
  }
  const tierProblems = deckLiveBaseProblems(scenarioList, fixtures);
  if (tierProblems.length) {
    const regressionIds = new Set(scenarioList.filter(isRegression).map((x) => x.id));
    for (const problem of tierProblems) console.error(`FAIL ${regressionIds.has(problem.split(':')[0]) ? 'regression' : 'deck'} tier: ${problem}`);
    process.exit(1);
  }
}

// Пункты рубрики на образцах: после правил яруса, чтобы новый образец сначала
// прошёл их (мутации доказателей правил яруса добавляют образцы).
{
  // Самопроверки на синтетике.
  const item = { id: 'S1', text: 'Ответ задаёт вопрос.', data: false, owner: 'K7' };
  const unit = (lead) => ({ source: 'f.md', section: 'Q', lead });
  const group = (lead) => ({ ...unit(lead), clauses: [{ text: `${lead}.`, not_in_answer: 'reference: r' }] });
  const s = { id: 'deck-rp', rubric: [item, { ...item, id: 'S2', text: 'Нет промпта.' }], rule_clauses: [group('Ask'), group('Layout')] };
  const fxs = [{ id: 'deck-rp', name: 'good', expectedPass: true, output: 'x' }, { id: 'deck-rp', name: 'bad', expectedPass: false, output: 'y' }, { id: 'deck-rp', name: 'base', expectedPass: false, output: 'z' }];
  const spec = () => ({ rubric: s.rubric.map((i) => ({ ...i, checked_on: ['good'] })), badSamples: [{ name: 'bad', item: 'S1' }, { name: 'base', several: ['S1', 'B5'], why: 'несколько дефектов (#108)' }], rule_units: [unit('Ask'), unit('Layout')] });
  const pin = (sp, extra = []) => [{ file: 'c.json', id: 'deck-rp', spec: sp }, ...extra];
  const edit = (f) => { const x = spec(); f(x); return x; };
  for (const [name, list, pins, want, fxsOver] of [
    ['every item pinned, read on every passing sample, every failing sample named', [s], pin(spec()), ''],
    ['an item of any piece needs a pin', [{ ...s, rubric: [{ ...item, owner: 'K10' }] }], [], 'no contract pins the scenario rubric'],
    ['two contracts pin one scenario', [s], pin(spec(), [{ file: 'd.json', id: 'deck-rp', spec: spec() }]), 'pinned in 2 contracts'],
    ['a pin of a scenario without items', [s, { id: 'deck-none' }], pin(spec(), [{ file: 'd.json', id: 'deck-none', spec: spec() }]), 'stale pin'],
    ['an item reworded in the scenario only', [{ ...s, rubric: [{ ...item, text: 'Другое.' }, s.rubric[1]] }], pin(spec()), 'differs from its pinned copy in text'],
    ['a passing sample outside checked_on', [s], pin(edit((x) => { x.rubric[0].checked_on = []; })), 'was not read against the passing sample'],
    ['checked_on names a failing sample', [s], pin(edit((x) => { x.rubric[1].checked_on.push('bad'); })), 'names in checked_on "bad"'],
    ['a failing sample without a record', [s], pin(edit((x) => { x.badSamples.pop(); })), 'has no badSamples record'],
    ['one defect, an item outside the rubric', [s], pin(edit((x) => { x.badSamples[0].item = 'S9'; })), 'names S9, neither'],
    ['several with one item', [s], pin(edit((x) => { x.badSamples[1].several = ['S1']; })), 'must be { name, item }'],
    ['a pinned item without owner', [s], pin(edit((x) => { delete x.rubric[0].owner; })), 'rubric[0] must be {'],
    ['several without a decision', [s], pin(edit((x) => { x.badSamples[1].why = 'просто так'; })), 'the reason names no decision'],
    ['none with a decision', [s], pin(edit((x) => { x.badSamples[0] = { name: 'bad', none: 'без пункта, решение 2026-12-09' }; })), ''],
    ['a rule group removed in the scenario only', [{ ...s, rule_clauses: [group('Ask')] }], pin(spec()), 'the rule unit f.md "## Q" «Layout» has no group'],
    ['a rule group swapped for a foreign paragraph in the scenario only', [{ ...s, rule_clauses: [group('Ask'), group('Other')] }], pin(spec()), 'the rule_clauses group f.md "## Q" «Other» is not a rule unit'],
    ['a contract without rule_units', [s], pin(edit((x) => { delete x.rule_units; })), 'rule_units must list the rule paragraphs'],
    ['rule_units with a stray key', [s], pin(edit((x) => { x.rule_units[0].clauses = []; })), 'rule_units must list the rule paragraphs'],
    ['rule_units names one paragraph twice', [{ ...s, rule_clauses: [group('Ask'), group('Layout'), group('Layout')] }], pin(edit((x) => { x.rule_units.push(unit('Layout')); })), 'rule_units names one rule paragraph twice'],
    ['two samples of a scenario share a name', [s], pin(spec()), 'two samples are named "good"', [...fxs, fxs[0]]],
    ['a contract scenario without items and without no_rubric', [s, { id: 'deck-none' }], pin(spec(), [{ file: 'd.json', id: 'deck-none', spec: { route: 'core' } }]), 'pins no rubric'],
    ['no_rubric with a decision', [s, { id: 'deck-none' }], pin(spec(), [{ file: 'd.json', id: 'deck-none', spec: { no_rubric: 'пара без пунктов, решение 2026-12-09' } }]), ''],
    ['no_rubric without a decision', [s, { id: 'deck-none' }], pin(spec(), [{ file: 'd.json', id: 'deck-none', spec: { no_rubric: 'так' } }]), 'no_rubric must say why'],
    ['no_rubric for a scenario with items', [s], [{ file: 'c.json', id: 'deck-rp', spec: { no_rubric: 'решение 2026-12-09' } }], 'the scenario carries scenario rubric items — pin them'],
    ['rubric_in names the contract that pins the items', [s], pin(spec(), [{ file: 'd.json', id: 'deck-rp', spec: { route: 'core', rubric_in: 'c.json' } }]), ''],
    ['rubric_in names a contract that does not pin the scenario', [s], pin(spec(), [{ file: 'd.json', id: 'deck-rp', spec: { rubric_in: 'e.json' } }]), '.rubric_in must name another contract that pins'],
    ['rubric_in names itself', [s], [{ file: 'c.json', id: 'deck-rp', spec: { rubric_in: 'c.json' } }], '.rubric_in must name another contract that pins'],
    ['rubric_in next to a copy of the items', [s], pin(spec(), [{ file: 'd.json', id: 'deck-rp', spec: { ...spec(), rubric_in: 'c.json' } }]), 'carries rubric_in together with rubric'],
    ['rubric_in and its home both point away (no home)', [s], [{ file: 'c.json', id: 'deck-rp', spec: { rubric_in: 'd.json' } }, { file: 'd.json', id: 'deck-rp', spec: { rubric_in: 'c.json' } }], 'no contract pins the scenario rubric'],
    ['rubric_in for a scenario without items', [s, { id: 'deck-none' }], pin(spec(), [{ file: 'c.json', id: 'deck-none', spec: { rubric: [] } }, { file: 'd.json', id: 'deck-none', spec: { rubric_in: 'c.json' } }]), 'carries no scenario rubric items (stale reference)'],
  ]) {
    const got = rubricPinProblems(list, fxsOver || fxs, pins, ['B5']).problems;
    const ok = want ? got.some((p) => p.includes(want)) : got.length === 0;
    if (!ok) {
      console.error(`FAIL rubric-pin probe ${name}: ${got.join('; ') || 'no problem reported'}`);
      process.exit(1);
    }
  }
  const rp = rubricPinProblems(scenarioList, fixtures, contractGolden.entries, rubricBItems);
  if (rp.problems.length) {
    for (const problem of rp.problems) console.error(`FAIL rubric pins: ${problem}`);
    process.exit(1);
  }
  console.log(`rubric pins: ${rp.items} scenario items pinned and read on the passing samples, ${rp.bads} failing samples name the item that answers «no»`);
}

// rule_units против независимого перечня абзацев (ревью S4, раунд 2, п.3).
// rule_units контракта и rule_clauses сценария — две копии одного множества:
// группа, удалённая в обеих, проходит сверку «rubric pins». Там, где контракт
// куска уже закрепляет абзацы своего раздела отдельным перечнем (его сверяет с
// текстом тест куска), rule_units сверяется с ним: каждый абзац своего раздела в
// rule_units стоит в перечне, а каждый абзац перечня (строки таблицы — нет)
// разобран в rule_clauses — каждым сценарием контракта (each) или хотя бы одним
// (union: в visuals.json сценарии делят раздел). Новых полей нет: где перечень
// лежит, знает этот код.
// Ограничения (держит ревью): questions.json — перечень есть, но сценарии K7
// разбирают часть раздела Questions, поэтому сверяется только «абзац есть в
// перечне», удаление группы из обеих копий не ловится; adapters-a.json —
// единого перечня абзацев Adapters нет (keep, noAdapter, decisions, rows), не
// сверяется; абзацы чужого раздела (Adapters у сценариев K11) не сверяются.
const OWN_RULE_PARAGRAPHS = {
  'tests/contract/charts.json': { cover: 'each', of: (j) => ({ section: j.charts.heading, lines: j.charts.lines }) },
  'tests/contract/template-o.json': { cover: 'each', of: (j) => ({ section: j.templateO.heading, lines: Object.values(j.templateO.paragraphs) }) },
  'tests/contract/visuals.json': { cover: 'union', of: (j) => ({ section: j.section.heading, lines: j.section.lines }) },
  'tests/contract/questions.json': { cover: 'none', of: (j) => ({ section: j.questions.heading, lines: Object.values(j.questions.paragraphs) }) },
};
function ruleUnitListProblems(list, pins, own) {
  const problems = [];
  const byId = new Map(list.map((x) => [x.id, x]));
  for (const [file, { cover, of }] of Object.entries(own)) {
    // Сценарии контракта — и те, чьи пункты (и rule_units) закреплены в другом
    // контракте по ссылке rubric_in: их абзацы этого раздела тоже на счету контракта.
    const mine = pins.filter((p) => p.file === file);
    const ps = [
      ...mine.filter((p) => Array.isArray(p.spec.rule_units)),
      ...mine.filter((p) => typeof p.spec.rubric_in === 'string').map((p) => pins.find((q) => q.file === p.spec.rubric_in && q.id === p.id && Array.isArray(q.spec.rule_units))).filter(Boolean),
    ];
    if (!ps.length) { problems.push(`${file}: pins no scenario with rule_units — the list of own rule paragraphs is stale`); continue; }
    let got;
    try { got = of(mine[0].contract); } catch (e) { got = null; }
    if (!got || typeof got.section !== 'string' || !Array.isArray(got.lines) || !got.lines.length || !got.lines.every((l) => typeof l === 'string')) { problems.push(`${file}: its own list of rule paragraphs is gone (the place this check reads)`); continue; }
    const paras = got.lines.filter((l) => !l.startsWith('|'));
    const covers = (p, line) => {
      const s = byId.get(p.id);
      const leads = p.spec.rule_units.filter((u) => u.section === got.section).map((u) => u.lead);
      return Boolean(s && Array.isArray(s.rule_clauses)) && s.rule_clauses.some((g) => g.section === got.section && leads.includes(g.lead) && Array.isArray(g.clauses) && sentencesOf(line).every((t) => g.clauses.some((c) => c.text === t)));
    };
    for (const p of ps) {
      for (const u of p.spec.rule_units.filter((x) => x.section === got.section)) if (!got.lines.some((l) => l.startsWith(u.lead))) problems.push(`${p.id} (${file}): the rule unit «${u.lead}» is no paragraph of the contract's own list of "## ${got.section}"`);
      if (cover === 'each') for (const line of paras) if (!covers(p, line)) problems.push(`${p.id} (${file}): the pinned paragraph ${JSON.stringify(line.slice(0, 60))} of "## ${got.section}" is no rule unit of the scenario (rule_units, rule_clauses)`);
    }
    if (cover === 'union') for (const line of paras) if (!ps.some((p) => covers(p, line))) problems.push(`${file}: the pinned paragraph ${JSON.stringify(line.slice(0, 60))} of "## ${got.section}" is no rule unit of any scenario of the contract (rule_units, rule_clauses)`);
  }
  return problems;
}
{
  const unit = (lead) => ({ source: 'f.md', section: 'Q', lead });
  const group = (lead, text) => ({ source: 'f.md', section: 'Q', lead, clauses: [{ text, witness: 'a' }] });
  const own = { 'c.json': { cover: 'each', of: (j) => ({ section: 'Q', lines: j.lines }) } };
  const contract = { lines: ['Ask first.', '| row |', 'Layout stays out.'] };
  const pin = (units) => [{ file: 'c.json', id: 'deck-u', spec: { rule_units: units.map(unit) }, contract }];
  const full = [{ id: 'deck-u', rule_clauses: [group('Ask', 'Ask first.'), group('Layout', 'Layout stays out.')] }];
  for (const [name, list, pins, want, cover] of [
    ['every own paragraph is a unit', full, pin(['Ask', 'Layout']), ''],
    ['a group removed from both copies', [{ id: 'deck-u', rule_clauses: [full[0].rule_clauses[0]] }], pin(['Ask']), 'the pinned paragraph "Layout stays out." of "## Q" is no rule unit of the scenario'],
    ['a unit outside the own list', [{ id: 'deck-u', rule_clauses: [...full[0].rule_clauses, group('Other', 'Other.')] }], pin(['Ask', 'Layout', 'Other']), 'the rule unit «Other» is no paragraph'],
    // rubric_in: the units of a scenario whose items another contract pins count for this one.
    ['union over a scenario pinned by rubric_in', full, [{ file: 'u.json', id: 'deck-u', spec: { rubric_in: 'd.json' }, contract }, { file: 'd.json', id: 'deck-u', spec: { rule_units: [unit('Ask'), unit('Layout')] }, contract: {} }], '', 'union'],
    ['union: the referenced home drops a paragraph', [{ id: 'deck-u', rule_clauses: [full[0].rule_clauses[0]] }], [{ file: 'u.json', id: 'deck-u', spec: { rubric_in: 'd.json' }, contract }, { file: 'd.json', id: 'deck-u', spec: { rule_units: [unit('Ask')] }, contract: {} }], 'u.json: the pinned paragraph "Layout stays out." of "## Q" is no rule unit of any scenario', 'union'],
  ]) {
    const got = ruleUnitListProblems(list, pins, cover === 'union' ? { 'u.json': { cover: 'union', of: own['c.json'].of } } : own);
    if (want ? !got.some((p) => p.includes(want)) : got.length) {
      console.error(`FAIL rule-unit list probe ${name}: ${got.join('; ') || 'no problem reported'}`);
      process.exit(1);
    }
  }
  const ru = ruleUnitListProblems(scenarioList, contractGolden.entries, OWN_RULE_PARAGRAPHS);
  if (ru.length) {
    for (const problem of ru) console.error(`FAIL rule units: ${problem}`);
    process.exit(1);
  }
  console.log(`rule units: checked against the own paragraph lists of ${Object.keys(OWN_RULE_PARAGRAPHS).length} contracts`);
}

// A fixture may carry a review tag ([Fnn][RC-n], tests/traceability/review-2026-09-06.json).
// When it does, the tag is printed with the failure, so a red fixture names the
// review finding it belongs to instead of only a scenario name.
function tagOf(fixture) {
  return fixture.review_tag ? `${fixture.review_tag} ` : '';
}

let failed = 0;
for (const fixture of fixtures) {
  const scenario = scenarios.get(fixture.id);
  if (!scenario) {
    console.error(`FAIL ${tagOf(fixture)}${fixture.name}: scenario not found: ${fixture.id}`);
    failed++;
    continue;
  }
  const problems = evaluateScenario(scenario, fixture.output);
  const passed = problems.length === 0;
  if (passed !== fixture.expectedPass) {
    failed++;
    console.error(`FAIL ${tagOf(fixture)}${fixture.name}: expected pass=${fixture.expectedPass}, got pass=${passed}`);
    for (const problem of problems) console.error(`  ${problem}`);
  }
}

if (failed) {
  console.error(`\n${failed}/${fixtures.length} offline golden fixtures failed`);
  process.exit(1);
}
console.log(`OK: ${fixtures.length}/${fixtures.length} offline golden fixtures passed`);
