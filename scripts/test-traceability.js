#!/usr/bin/env node
'use strict';

// The gate's answer to RC-0: "the suite is green because someone thought to
// check, not because the check bites".
//
// tests/traceability/review-2026-09-06.json maps the twelve review findings
// (F01..F12) onto the seven root causes (RC-1..RC-7) and onto the tests that
// hold them down. This script proves the map is not decoration:
//
//   * every finding and every root cause appears in the matrix;
//   * everything wave C owns has a live test, not a promise;
//   * every live test's file exists and really contains the [Fnn][RC-n] tag it
//     claims to print, so a failure in CI names the review item;
//   * every live test has a mutation spec, and every mutation anchor is present
//     exactly once in the file it targets — an anchor that no longer matches is
//     an error here, before the mutation harness has to discover it;
//   * a "pending" row is allowed only while the test genuinely is not written.
//     The moment the tag appears in the named file, the row must be filled in.
//
// Offline, no network, reads only. Nothing here writes to the repository.

const fs = require('fs');
const path = require('path');

const repoRoot = path.join(__dirname, '..');
const MATRIX = 'tests/traceability/review-2026-09-06.json';
const FINDINGS = Array.from({ length: 12 }, (_, i) => `F${String(i + 1).padStart(2, '0')}`);
const ROOT_CAUSES = Array.from({ length: 7 }, (_, i) => `RC-${i + 1}`);
const TAG_RX = /^(?:\[F\d{2}\])?\[RC-\d\](?:\[G-\d{2}\])?$/;
const MUTATION_KINDS = new Set(['create-file', 'delete-file', 'remove-claim', 'env']);

let passed = 0;
let failed = 0;

function check(name, body) {
  try {
    body();
    passed++;
  } catch (error) {
    failed++;
    console.error(`FAIL ${name}: ${error.message}`);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function readText(relative) {
  return fs.readFileSync(path.join(repoRoot, relative), 'utf8').replace(/^﻿/, '');
}

function exists(relative) {
  return fs.existsSync(path.join(repoRoot, relative));
}

function occurrences(haystack, needle) {
  if (!needle) return 0;
  let count = 0;
  let at = haystack.indexOf(needle);
  while (at !== -1) {
    count++;
    at = haystack.indexOf(needle, at + needle.length);
  }
  return count;
}

// ---------------------------------------------------------------------------

let matrix;
check(`${MATRIX} parses`, () => {
  assert(exists(MATRIX), `${MATRIX} does not exist`);
  matrix = JSON.parse(readText(MATRIX));
  assert(Array.isArray(matrix.entries) && matrix.entries.length > 0, 'entries must be a non-empty array');
  assert(matrix.findings && typeof matrix.findings === 'object', 'findings must map Fnn -> RC-n');
  assert(matrix.root_causes && typeof matrix.root_causes === 'object', 'root_causes must describe every RC');
  assert(matrix.waves && matrix.waves.C && matrix.waves.D, 'waves must describe C and D');
});

if (!matrix) {
  console.error('\ntraceability matrix could not be read; nothing else can be checked');
  process.exit(1);
}

const entries = matrix.entries;
const active = entries.filter((entry) => entry.status !== 'pending');
const pending = entries.filter((entry) => entry.status === 'pending');

check('every finding F01..F12 is mapped to a root cause', () => {
  const missing = FINDINGS.filter((finding) => !matrix.findings[finding]);
  assert(missing.length === 0, `unmapped findings: ${missing.join(', ')}`);
  const bad = Object.entries(matrix.findings).filter(([, rc]) => !ROOT_CAUSES.includes(rc));
  assert(bad.length === 0, `findings pointing at unknown root causes: ${bad.map(([f, rc]) => `${f}->${rc}`).join(', ')}`);
});

check('every root cause RC-1..RC-7 is described', () => {
  const missing = ROOT_CAUSES.filter((rc) => !matrix.root_causes[rc]);
  assert(missing.length === 0, `undescribed root causes: ${missing.join(', ')}`);
});

check('test ids are unique', () => {
  const seen = new Map();
  const duplicates = [];
  for (const entry of entries) {
    if (seen.has(entry.test_id)) duplicates.push(entry.test_id);
    seen.set(entry.test_id, true);
  }
  assert(duplicates.length === 0, `duplicate test ids: ${duplicates.join(', ')}`);
});

check('every finding F01..F12 has at least one test in the matrix', () => {
  const covered = new Set();
  for (const entry of entries) for (const finding of entry.findings || []) covered.add(finding);
  const missing = FINDINGS.filter((finding) => !covered.has(finding));
  assert(missing.length === 0, `findings with no test at all: ${missing.join(', ')}`);
});

check('every root cause RC-1..RC-7 has at least one test in the matrix', () => {
  const covered = new Set();
  for (const entry of entries) for (const rc of entry.rcs || []) covered.add(rc);
  const missing = ROOT_CAUSES.filter((rc) => !covered.has(rc));
  assert(missing.length === 0, `root causes with no test at all: ${missing.join(', ')}`);
});

// The strong form of the coverage rule, scoped to what has actually shipped: a
// root cause this wave claims to have fixed must be held down by a test that
// runs today. Wave D's rows are promises and are checked as promises below.
const waveCRootCauses = new Set(matrix.waves.C.root_causes || []);
const waveCFindings = FINDINGS.filter((finding) => waveCRootCauses.has(matrix.findings[finding]));

check('every root cause wave C claims to fix has a live (non-pending) test', () => {
  const covered = new Set();
  for (const entry of active) for (const rc of entry.rcs || []) covered.add(rc);
  const missing = [...waveCRootCauses].filter((rc) => !covered.has(rc));
  assert(missing.length === 0, `wave C root causes with only pending tests: ${missing.join(', ')}`);
});

check('every finding wave C claims to fix has a live (non-pending) test', () => {
  const covered = new Set();
  for (const entry of active) for (const finding of entry.findings || []) covered.add(finding);
  const missing = waveCFindings.filter((finding) => !covered.has(finding));
  assert(missing.length === 0, `wave C findings with only pending tests: ${missing.join(', ')}`);
});

check('every finding is filed under the root cause the matrix assigns it', () => {
  const wrong = [];
  for (const entry of entries) {
    for (const finding of entry.findings || []) {
      const expected = matrix.findings[finding];
      if (expected && !(entry.rcs || []).includes(expected)) {
        wrong.push(`${entry.test_id}: ${finding} belongs to ${expected}, row lists ${(entry.rcs || []).join('+') || '(none)'}`);
      }
    }
  }
  assert(wrong.length === 0, wrong.join('; '));
});

for (const entry of active) {
  check(`${entry.test_id} row is well formed`, () => {
    assert(typeof entry.file === 'string' && entry.file, 'file must be a repository-relative path');
    assert(TAG_RX.test(entry.assertion_tag || ''), `assertion_tag must look like [Fnn][RC-n], got ${JSON.stringify(entry.assertion_tag)}`);
    assert(Array.isArray(entry.rcs) && entry.rcs.length > 0, 'rcs must be a non-empty array');
    assert(typeof entry.asserts === 'string' && entry.asserts.length > 20, 'asserts must say what the test claims');
  });

  check(`${entry.test_id} test file exists and prints its tag`, () => {
    assert(exists(entry.file), `${entry.file} does not exist`);
    const text = readText(entry.file);
    assert(
      text.includes(entry.assertion_tag),
      `${entry.file} does not contain the literal ${entry.assertion_tag}; a failure there would not name the review finding`,
    );
    if (entry.failure_marker) {
      assert(
        entry.failure_marker.includes(entry.assertion_tag),
        `failure_marker ${JSON.stringify(entry.failure_marker)} must contain the assertion tag ${entry.assertion_tag}`,
      );
    }
  });

  check(`${entry.test_id} has a usable mutation spec`, () => {
    const mutation = entry.mutation;
    assert(mutation && typeof mutation === 'object', 'a live test must carry a mutation spec (plan §2.3)');
    assert(typeof mutation.description === 'string' && mutation.description.length > 20, 'the mutation must describe what it puts back');

    const anchors = mutation.anchors || (mutation.anchor ? [mutation.anchor] : []);
    if (anchors.length) {
      for (const anchor of anchors) {
        assert(anchor && anchor.file, 'each anchor needs a file');
        assert(exists(anchor.file), `mutation target ${anchor.file} does not exist`);
        assert(typeof anchor.find === 'string' && anchor.find.length > 0, 'each anchor needs a non-empty find string');
        assert(typeof anchor.replace === 'string', 'each anchor needs a replace string (may be empty)');
        const found = occurrences(readText(anchor.file), anchor.find);
        assert(
          found === 1,
          `the anchor must match ${anchor.file} exactly once, matched ${found} times: ${JSON.stringify(anchor.find.slice(0, 80))}`,
        );
      }
      return;
    }

    assert(MUTATION_KINDS.has(mutation.kind), `a mutation needs an anchor or a known kind, got ${JSON.stringify(mutation.kind)}`);
    if (mutation.kind === 'remove-claim') {
      assert(mutation.file && exists(mutation.file), `remove-claim target ${mutation.file} does not exist`);
      const shard = JSON.parse(readText(mutation.file));
      const record = (shard.records || []).find((candidate) => candidate.id === mutation.record);
      assert(record, `${mutation.file} holds no record ${mutation.record}`);
      assert(
        (record.claims || []).some((claim) => claim.key === mutation.key),
        `${mutation.record} carries no claim ${mutation.key} to remove`,
      );
    }
    if (mutation.kind === 'create-file') {
      assert(mutation.path, 'create-file needs a path');
      assert(!exists(mutation.path), `create-file target ${mutation.path} already exists in the tree`);
      assert(typeof mutation.content === 'string' && mutation.content.length > 0, 'create-file needs content');
    }
    if (mutation.kind === 'delete-file') {
      assert(mutation.path && exists(mutation.path), `delete-file target ${mutation.path} does not exist`);
    }
  });
}

for (const entry of pending) {
  check(`${entry.test_id} is honestly pending`, () => {
    assert(entry.wave === 'D', `only wave D rows may be pending; ${entry.test_id} says wave ${JSON.stringify(entry.wave)}`);
    assert(entry.mutation === null || entry.mutation === undefined, 'a pending row must not claim a mutation it cannot run');
    assert(TAG_RX.test(entry.assertion_tag || ''), `assertion_tag must look like [Fnn][RC-n], got ${JSON.stringify(entry.assertion_tag)}`);
    // The one thing that makes "pending" honest: the test really is not there.
    // Once wave D writes it, this row stops being a promise and must be filled
    // in with a mutation, or the gate stops proving that the new test bites.
    const present = exists(entry.file) && readText(entry.file).includes(entry.assertion_tag);
    assert(
      !present,
      `${entry.file} already prints ${entry.assertion_tag}: the test exists, so the row must leave "pending" and carry a mutation`,
    );
  });
}

check('the mutation harness reads this matrix', () => {
  const harness = 'scripts/w1-harness/v151-prove-review-tests-bite.js';
  assert(exists(harness), `${harness} does not exist`);
  assert(readText(harness).includes(MATRIX), `${harness} must drive itself from ${MATRIX}, not from a second copy of the list`);
});

if (failed) {
  console.error(`\n${failed}/${passed + failed} traceability checks failed`);
  process.exitCode = 1;
} else {
  console.log(`OK: ${passed}/${passed} traceability checks passed`);
}
