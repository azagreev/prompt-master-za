#!/usr/bin/env node
// Offline mutation harness for the skill-eval deterministic checks. Mirrors the
// scripts/test-codex-agents.js style: deterministic assertions over materialized
// fixtures, bounded JSON summary, no model/network/credential access.
//
// Golden ("positive") fixtures must satisfy every deterministic check for their
// case. Each mutation fixture is a golden fixture with exactly one violation and
// must fail exactly its target deterministic check and no other. A mutation
// whose target assertion is review-routed (independent_review) must produce no
// deterministic failure at all, because that violation is graded by review.

const fs = require('fs');
const path = require('path');
const { loadEvals, runChecks, listFixtureFiles } = require('./skill-eval-core');

const repoRoot = path.join(__dirname, '..');

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function main() {
  const { assertions } = loadEvals(repoRoot);
  const assertionById = new Map(assertions.map((a) => [a.assertion_id, a]));

  const fixtures = listFixtureFiles(repoRoot).map((file) => JSON.parse(fs.readFileSync(file, 'utf8')));
  const positives = fixtures.filter((f) => !f.mutation_id);
  const mutations = fixtures.filter((f) => f.mutation_id);

  // Baseline: every golden fixture passes all of its deterministic checks.
  let baselineCases = 0;
  for (const fx of positives) {
    const results = runChecks(fx, assertions);
    for (const [checkId, res] of Object.entries(results)) {
      assert(!res.failed, `baseline ${fx.fixture_id} (${fx.case_id}) unexpectedly failed ${checkId}: ${res.detail}`);
    }
    baselineCases += 1;
  }
  assert(baselineCases === 8, `expected 8 baseline golden fixtures, got ${baselineCases}`);

  // Mutations: each fails exactly its target and nothing else.
  let mutationCount = 0;
  for (const fx of mutations) {
    const target = assertionById.get(fx.target_assertion_id);
    assert(target, `${fx.fixture_id}: unknown target_assertion_id ${fx.target_assertion_id}`);
    const results = runChecks(fx, assertions);

    if (target.evidence_route === 'deterministic_test') {
      const targetCheck = target.check_id;
      assert(
        results[targetCheck] && results[targetCheck].failed === true,
        `${fx.fixture_id}: target check ${targetCheck} did not fail`
      );
      for (const [checkId, res] of Object.entries(results)) {
        if (checkId === targetCheck) continue;
        assert(!res.failed, `${fx.fixture_id}: unrelated check ${checkId} failed (only ${targetCheck} may fail)`);
      }
    } else {
      for (const [checkId, res] of Object.entries(results)) {
        assert(
          !res.failed,
          `${fx.fixture_id}: review-routed mutation must not trip deterministic check ${checkId}`
        );
      }
    }
    mutationCount += 1;
  }
  assert(mutationCount === 13, `expected 13 mutation fixtures, got ${mutationCount}`);

  return { ok: true, baseline_cases: baselineCases, mutations: mutationCount };
}

if (require.main === module) {
  try {
    const summary = main();
    console.log(JSON.stringify(summary, null, 2));
    process.exitCode = 0;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { main };
