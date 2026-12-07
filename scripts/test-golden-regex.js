#!/usr/bin/env node
// Offline regression tests for golden scenario assertions. No model calls.

const fs = require('fs');
const path = require('path');
const { evaluateScenario, goldenVerdict, validateScenarios } = require('./golden-assertions');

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

for (const [name, definitions, expectedFragment] of [
  [
    'duplicate IDs',
    [{ id: 'duplicate', mustMatch: ['x'] }, { id: 'duplicate', mustMatch: ['y'] }],
    'duplicate scenario id',
  ],
  ['empty assertion array', [{ id: 'empty', mustMatch: [] }], 'mustMatch must be a non-empty array'],
  ['malformed regex', [{ id: 'malformed', mustNotMatch: ['('] }], 'malformed mustNotMatch'],
  ['tier list shorter than assertions', [{ id: 't1', mustMatch: ['a', 'b'], tier: { mustMatch: ['form'] } }], 'one tier per mustMatch'],
  ['unknown tier', [{ id: 't2', mustMatch: ['a'], tier: { mustMatch: ['soft'] } }], 'must be form | meaning'],
  ['tier for a missing field', [{ id: 't3', mustMatch: ['a'], tier: { mustMatch: ['form'], mustNotMatch: ['form'] } }], 'one tier per mustNotMatch'],
  ['unknown tier key', [{ id: 't4', mustMatch: ['a'], tier: { mustMatch: ['form'], extra: ['form'] } }], 'tier.extra is not an assertion field'],
  ['tier is not an object', [{ id: 't5', mustMatch: ['a'], tier: ['form'] }], 'tier must be an object'],
]) {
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

// Тест сверен с требованием (issue #52, класс B; 0003 шаг 1). Проверка «кусается»
// выше не видит теста, который требует больше, чем AC. Правило, а не текст
// сценария: условия AC — данные в tests/golden/ac-conditions.json, выполнено ли
// условие — решает запрос сценария (detect), а не автор.
//   - у каждого deck-* сценария есть поле ac и хороший образец "minimal": true
//     (минимальный по AC), который проходит все утверждения;
//   - условие не выполнено → в минимальном образце нет условных элементов (значит,
//     ни один mustMatch их не требует), а минимальный образец с добавленным
//     условным элементом тоже проходит (значит, ни один mustNotMatch его не
//     запрещает);
//   - условие выполнено → без любого условного элемента минимальный образец
//     проваливается (требование действительно предъявлено);
//   - каждое условие, на которое опирается хоть один deck-* сценарий, встречается
//     в паре: где-то выполнено и где-то нет.
function acConditionProblems(deckScenarios, allFixtures, acData) {
  const problems = [];
  const clauses = acData.clauses || {};
  const usage = new Map();
  const passes = (s, text) => evaluateScenario(s, text).length === 0;
  for (const s of deckScenarios) {
    if (!Array.isArray(s.ac) || s.ac.length === 0) { problems.push(`${s.id}: deck-* scenarios name their AC clauses in "ac" (keys of tests/golden/ac-conditions.json)`); continue; }
    const minimal = allFixtures.filter((f) => f.id === s.id && f.minimal === true);
    if (minimal.length !== 1 || !minimal[0].expectedPass) { problems.push(`${s.id}: needs exactly one expectedPass:true fixture marked "minimal": true (минимальный по AC)`); continue; }
    const sample = minimal[0].output;
    for (const [field, list] of [['mustMatch', s.mustMatch || []], ['mustNotMatch', s.mustNotMatch || []]]) {
      list.forEach((pattern, i) => {
        if (!passes({ id: s.id, [field]: [pattern] }, sample)) problems.push(`${s.id}: ${field}[${i}] fails on the minimal-by-AC sample — the test asks for more than the AC (or the sample is not minimal-correct)`);
      });
    }
    for (const clauseId of s.ac) {
      const clause = clauses[clauseId];
      if (!clause) { problems.push(`${s.id}: unknown AC clause ${clauseId}`); continue; }
      for (const [condId, cond] of Object.entries(clause.conditions || {})) {
        const holds = new RegExp(cond.detect, 'i').test(s.request || '');
        const key = `${clauseId}/${condId}`;
        if (!usage.has(key)) usage.set(key, new Set());
        usage.get(key).add(holds);
        for (const [element, pattern] of Object.entries(cond.elements || {})) {
          const rx = new RegExp(pattern, 'gi');
          if (holds) {
            if (!new RegExp(pattern, 'i').test(sample)) problems.push(`${s.id}: ${key} holds, but the minimal-by-AC sample lacks ${element}`);
            else if (passes(s, sample.replace(rx, ''))) problems.push(`${s.id}: ${key} holds (request), but no assertion requires ${element}: the minimal sample without it still passes`);
          } else {
            if (new RegExp(pattern, 'i').test(sample)) problems.push(`${s.id}: ${key} does not hold (request), so the minimal-by-AC sample must not carry the conditional ${element}`);
          }
        }
        if (!holds && cond.optional_sample && !passes(s, `${sample}\n\n${cond.optional_sample}`)) {
          problems.push(`${s.id}: ${key} does not hold, yet adding the optional conditional element fails the scenario — a mustNotMatch forbids what the AC leaves optional`);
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
  // ловится, корректная пара проходит, одиночный сценарий без пары ловится.
  const probeData = { clauses: { 'AC-X': { conditions: { exact: { detect: 'fixed order', elements: { template: 'template' }, optional_sample: 'A template is optional.' } } } } };
  const probeA = { id: 'deck-probe-a', ac: ['AC-X'], request: 'deck, fixed order', mustMatch: ['target 8', 'template'] };
  const probeB = { id: 'deck-probe-b', ac: ['AC-X'], request: 'deck', mustMatch: ['target 8'] };
  const fxA = { id: 'deck-probe-a', minimal: true, expectedPass: true, output: 'target 8, use a template' };
  const fxB = { id: 'deck-probe-b', minimal: true, expectedPass: true, output: 'target 8' };
  for (const [name, scenarios, fxs, want] of [
    ['correct pair', [probeA, probeB], [fxA, fxB], ''],
    ['unconditional requirement (the 772fb6f shape)', [probeA, { ...probeB, mustMatch: ['target 8', 'template'] }], [fxA, fxB], 'mustMatch[1] fails on the minimal-by-AC sample'],
    ['condition holds but nothing requires the element', [{ ...probeA, mustMatch: ['target 8'] }, probeB], [fxA, fxB], 'no assertion requires template'],
    ['optional element forbidden when the condition is absent', [probeA, { ...probeB, mustNotMatch: ['template'] }], [fxA, fxB], 'a mustNotMatch forbids what the AC leaves optional'],
    ['minimal sample carries the optional element', [probeA, probeB], [fxA, { ...fxB, output: 'target 8, template' }], 'must not carry the conditional template'],
    ['no pair', [probeA], [fxA], 'add the paired scenario'],
    ['no minimal sample', [probeA, probeB], [fxA], 'needs exactly one expectedPass:true fixture marked "minimal": true'],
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
