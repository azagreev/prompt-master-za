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
//   - множество: все предложения названного абзаца файла-владельца; клауза вне
//     абзаца и предложение без клаузы (остаток) — провал;
//   - witness проходит на каждом образце expectedPass: true сценария и не
//     проходит хотя бы на одном expectedPass: false (иначе свидетель пустой);
//   - сценарий deck-*, где есть пункт рубрики куска из RULE_CLAUSE_PIECES,
//     обязан нести rule_clauses. Перечень кусков — граница раунда: K7 ввёл
//     поле (раунд 3); K8 и K10 добавляют себя при сведении веток, K6 и K1 —
//     решение оркестратора (их сценарии не трогались).
const RULE_CLAUSE_PIECES = ['K7'];
const sentencesOf = (paragraph) => paragraph.split(/(?<=[.!?])\s+(?=[A-Z`«"])/).map((x) => x.trim()).filter(Boolean);
function ruleParagraph(readFile, source, section, lead) {
  let text;
  try { text = readFile(source).replace(/\r\n?/g, '\n'); } catch (e) { return { error: `${source} is not readable` }; }
  const m = text.match(new RegExp(`^## ${section.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'm'));
  if (!m) return { error: `${source} has no "## ${section}" section` };
  const tail = text.slice(m.index + m[0].length);
  const next = tail.match(/^#{1,2}\s+/m);
  const paras = tail.slice(0, next ? next.index : tail.length).split(/\n[ \t]*\n/).map((p) => p.trim()).filter((p) => p.startsWith(lead));
  if (paras.length !== 1) return { error: `${source} "## ${section}": ${paras.length} paragraphs start with ${JSON.stringify(lead)}, exactly one is required` };
  return { paragraph: paras[0] };
}
function ruleClauseProblems(list, allFixtures, readFile) {
  const problems = [];
  let clauses = 0;
  for (const s of list) {
    const pieces = new Set((Array.isArray(s.rubric) ? s.rubric : []).map((i) => i && i.owner));
    const required = s.id.startsWith('deck-') && RULE_CLAUSE_PIECES.some((p) => pieces.has(p));
    if (!('rule_clauses' in s)) { if (required) problems.push(`${s.id}: the scenario carries a rubric item of ${RULE_CLAUSE_PIECES.filter((p) => pieces.has(p)).join(', ')}, so it names the rule it checks in rule_clauses (0003 п.12, #120)`); continue; }
    const own = allFixtures.filter((f) => f.id === s.id);
    const good = own.filter((f) => f.expectedPass === true);
    const bad = own.filter((f) => f.expectedPass === false);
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
        if (typeof c.witness !== 'string') continue;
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
  const owner = '# T\n\n## Q\n\nAsk the delivery first. Offer Doesn\'t matter and Don\'t know [design].\n\nOther paragraph [design].\n';
  const readFile = (rel) => { if (rel !== 'probe.md') throw new Error('no'); return owner; };
  const clauses = (extra = []) => [{ source: 'probe.md', section: 'Q', lead: 'Ask the delivery', clauses: [{ text: 'Ask the delivery first.', witness: '[?]' }, { text: 'Offer Doesn\'t matter and Don\'t know [design].', witness: 'не важно[\\s\\S]*не знаю' }, ...extra] }];
  const s = { id: 'deck-rc', rubric: [{ id: 'S1', text: 't', data: false, owner: 'K7' }], rule_clauses: clauses() };
  const good = { id: 'deck-rc', name: 'good', expectedPass: true, output: 'Как смотреть? Ответ «не важно» или «не знаю».' };
  const bad = { id: 'deck-rc', name: 'bad', expectedPass: false, output: 'Brief.' };
  for (const [name, list, fxs, want] of [
    ['every sentence has a witness that holds', [s], [good, bad], ''],
    ['remainder: a sentence without a clause', [{ ...s, rule_clauses: [{ ...clauses()[0], clauses: clauses()[0].clauses.slice(0, 1) }] }], [good, bad], 'has no clause (remainder)'],
    ['a clause that is not a sentence of the paragraph', [{ ...s, rule_clauses: clauses([{ text: 'Never ask twice.', not_in_answer: 'K7-01' }]) }], [good, bad], 'is not a sentence of the paragraph'],
    ['a passing sample breaks the rule (no escapes)', [s], [{ ...good, output: 'Как смотреть?' }, bad], 'fails on the passing sample'],
    ['an empty witness (every failing sample matches)', [s], [good, { ...bad, output: 'Как? не важно, не знаю' }], 'an empty witness'],
    ['a K7 deck scenario without rule_clauses', [{ id: 'deck-rc', rubric: s.rubric }], [good, bad], 'names the rule it checks in rule_clauses'],
    ['another piece is not bound yet', [{ id: 'deck-rc', rubric: [{ ...s.rubric[0], owner: 'K6' }] }], [good, bad], ''],
    ['a lead that names no paragraph', [{ ...s, rule_clauses: [{ ...clauses()[0], lead: 'Missing' }] }], [good, bad], 'exactly one is required'],
  ]) {
    const got = ruleClauseProblems(list, fxs, readFile).problems;
    const ok = want ? got.some((p) => p.includes(want)) : got.length === 0;
    if (!ok) {
      console.error(`FAIL rule-clause probe ${name}: ${got.join('; ') || 'no problem reported'}`);
      process.exit(1);
    }
  }
  const rc = ruleClauseProblems(scenarioList, fixtures, (rel) => fs.readFileSync(path.join(repoRoot, rel), 'utf8'));
  if (rc.problems.length) {
    for (const problem of rc.problems) console.error(`FAIL rule clauses: ${problem}`);
    process.exit(1);
  }
  console.log(`rule clauses: ${rc.clauses} clauses read against the samples of ${scenarioList.filter((x) => 'rule_clauses' in x).length} scenarios`);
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
    rule_clauses: [{ source: 'f.md', section: 'Q', lead: 'L', clauses: [{ text: 'L.', witness: 'a' }, { text: 'M.', not_in_answer: 'K7-01' }] }],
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
