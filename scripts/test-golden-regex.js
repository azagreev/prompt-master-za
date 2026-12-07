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
