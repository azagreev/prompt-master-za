#!/usr/bin/env node
'use strict';

// The gate's answer to RC-0: "the suite is green because someone thought to
// check, not because the check bites".
//
// tests/traceability/review-2026-09-06.json maps the twelve review findings
// (F01..F12) onto the seven root causes (RC-1..RC-7) and onto the tests that
// hold them down. One matrix for both waves, one schema for every row:
//
//   test_id        unique id of the test or guard row (T-nn / G-nn)
//   wave           "C" (v1.51.0) or "D" (v1.52.0) — who wrote the test
//   status         "active", or "pending" while the test is genuinely unwritten
//   harness        "v151" | "v152" — which harness proves this row's mutation
//   findings       non-empty [Fnn, ...] the row holds down
//   rc             the single RC-n those findings belong to
//   file           ONE repository-relative path: the test file that prints the
//                  tag. Never a list, never a path#function.
//   also_runs      optional [path, ...]: further checkers this row's harness
//                  cases run, when one defect shows up in two of them
//   assertion_tag  exactly "[Fnn][RC-n]" — the finding+root-cause pair the test
//                  prints on failure. A test printing "[T-07][F03][RC-2]"
//                  carries "[F03][RC-2]" as a substring, and that is the tag.
//   tag_in         optional: the data file carrying the tag literal, for a test
//                  that prints a tag it reads from data (the golden fixtures).
//                  Accepted only if that file holds the tag AND `file` names it.
//   failure_marker optional literal the failing test prints; must contain the tag
//   asserts        what the test claims, in prose
//   mutation       v151: { description, anchor {file,find,replace} | anchors []
//                          | kind create-file|delete-file|remove-claim|env }
//                  v152: { description, cases: [MUTATIONS[].id over there] }
//
// This script proves the map is not decoration:
//
//   * every finding and every root cause appears in the matrix, and every
//     finding is filed under the root cause the matrix itself assigns it;
//   * everything either shipped wave owns has a live test, not a promise;
//   * every live test's file exists and really contains the [Fnn][RC-n] tag it
//     claims to print, so a failure in CI names the review item;
//   * every live test has a mutation spec its declared harness can run: a v151
//     anchor is present exactly once in the file it targets, and a v152 row
//     names cases that harness actually defines, run against the file the row
//     declares — an anchor or a case id that no longer resolves is an error
//     here, before the harness has to discover it;
//   * every case defined in the v152 harness is claimed by exactly one row, so
//     a mutation cannot exist without a traced test, nor a test without one;
//   * a "pending" row is allowed only while the test genuinely is not written,
//     and both waves have shipped, so none may be left.
//
// Offline, no network, reads only. Nothing here writes to the repository.

const fs = require('fs');
const path = require('path');

const repoRoot = path.join(__dirname, '..');
const MATRIX = 'tests/traceability/review-2026-09-06.json';
const V151_HARNESS = 'scripts/w1-harness/v151-prove-review-tests-bite.js';
const V152_HARNESS = 'scripts/w1-harness/v152-prove-decision-tests-bite.js';
const FINDINGS = Array.from({ length: 12 }, (_, i) => `F${String(i + 1).padStart(2, '0')}`);
const ROOT_CAUSES = Array.from({ length: 7 }, (_, i) => `RC-${i + 1}`);
const TAG_RX = /^\[(F\d{2})\]\[(RC-\d)\]$/;
const PATH_RX = /^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/;
const HARNESSES = new Set(['v151', 'v152']);
const MUTATION_KINDS = new Set(['create-file', 'delete-file', 'remove-claim', 'env']);
const WAVES = ['C', 'D'];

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

// The v152 harness is required, not grepped: its case list is the authority on
// what it can prove, and a second copy of that list here would be exactly the
// "derived view instead of the artefact" this matrix exists to prevent. The
// harness defines its cases and returns when it is not the main module.
let v152Cases = null;
let v152LoadError = null;
try {
  ({ MUTATIONS: v152Cases } = require(path.join(repoRoot, V152_HARNESS)));
} catch (error) {
  v152LoadError = error;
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
  assert(
    matrix.schema && typeof matrix.schema === 'object',
    'the file must carry its own schema, so a row cannot be written to a shape nobody stated',
  );
  for (const field of ['test_id', 'wave', 'status', 'harness', 'findings', 'rc', 'file', 'assertion_tag', 'mutation']) {
    assert(typeof matrix.schema[field] === 'string' && matrix.schema[field].length > 10, `schema must document ${field}`);
  }
});

if (!matrix) {
  console.error('\ntraceability matrix could not be read; nothing else can be checked');
  process.exit(1);
}

const entries = matrix.entries;
const active = entries.filter((entry) => entry.status !== 'pending');
const pending = entries.filter((entry) => entry.status === 'pending');

check('the v152 harness can be read for its case list', () => {
  assert(!v152LoadError, `${V152_HARNESS} could not be required: ${v152LoadError && v152LoadError.message}`);
  assert(Array.isArray(v152Cases) && v152Cases.length > 0, `${V152_HARNESS} must export a non-empty MUTATIONS array`);
  const ids = v152Cases.map((mutation) => mutation.id);
  assert(new Set(ids).size === ids.length, `${V152_HARNESS} defines a case id twice: ${ids.join(', ')}`);
  for (const mutation of v152Cases) {
    assert(typeof mutation.id === 'string' && mutation.id, 'every v152 case needs an id');
    assert(typeof mutation.run === 'string' && mutation.run, `v152 case ${mutation.id} names no checker to run`);
  }
});
const v152ById = new Map((v152Cases || []).map((mutation) => [mutation.id, mutation]));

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
  const covered = new Set(entries.map((entry) => entry.rc).filter(Boolean));
  const missing = ROOT_CAUSES.filter((rc) => !covered.has(rc));
  assert(missing.length === 0, `root causes with no test at all: ${missing.join(', ')}`);
});

// The strong form of the coverage rule, scoped to what has actually shipped: a
// root cause a wave claims to have fixed must be held down by a test that runs
// today. Both waves have shipped, so both are held to it.
for (const wave of WAVES) {
  const waveRootCauses = new Set(matrix.waves[wave].root_causes || []);
  const waveFindings = FINDINGS.filter((finding) => waveRootCauses.has(matrix.findings[finding]));

  check(`every root cause wave ${wave} claims to fix has a live (non-pending) test`, () => {
    const covered = new Set(active.map((entry) => entry.rc).filter(Boolean));
    const missing = [...waveRootCauses].filter((rc) => !covered.has(rc));
    assert(missing.length === 0, `wave ${wave} root causes with only pending tests: ${missing.join(', ')}`);
  });

  check(`every finding wave ${wave} claims to fix has a live (non-pending) test`, () => {
    const covered = new Set();
    for (const entry of active) for (const finding of entry.findings || []) covered.add(finding);
    const missing = waveFindings.filter((finding) => !covered.has(finding));
    assert(missing.length === 0, `wave ${wave} findings with only pending tests: ${missing.join(', ')}`);
  });
}

check('every finding is filed under the root cause the matrix assigns it', () => {
  const wrong = [];
  for (const entry of entries) {
    for (const finding of entry.findings || []) {
      const expected = matrix.findings[finding];
      if (expected && entry.rc !== expected) {
        wrong.push(`${entry.test_id}: ${finding} belongs to ${expected}, row says ${entry.rc || '(none)'}`);
      }
    }
  }
  assert(wrong.length === 0, wrong.join('; '));
});

check('both waves have shipped, so no row may be left pending', () => {
  assert(pending.length === 0, `rows still pending: ${pending.map((entry) => entry.test_id).join(', ')}`);
});

for (const entry of active) {
  check(`${entry.test_id} row is well formed`, () => {
    assert(WAVES.includes(entry.wave), `wave must be one of ${WAVES.join(' | ')}, got ${JSON.stringify(entry.wave)}`);
    assert(entry.status === 'active', `status must be "active" or "pending", got ${JSON.stringify(entry.status)}`);
    assert(
      HARNESSES.has(entry.harness),
      `harness must be one of ${[...HARNESSES].join(' | ')}, got ${JSON.stringify(entry.harness)}: a row nothing proves`,
    );
    assert(Array.isArray(entry.findings) && entry.findings.length > 0, 'findings must be a non-empty array');
    const unknown = entry.findings.filter((finding) => !FINDINGS.includes(finding));
    assert(unknown.length === 0, `unknown findings: ${unknown.join(', ')}`);
    assert(ROOT_CAUSES.includes(entry.rc), `rc must be one of RC-1..RC-7, got ${JSON.stringify(entry.rc)}`);
    assert(entry.rcs === undefined, 'rcs is the old wave-C shape; a row carries one rc');
    assert(
      typeof entry.file === 'string' && PATH_RX.test(entry.file),
      `file must be ONE repository-relative path, got ${JSON.stringify(entry.file)}`,
    );
    const tag = TAG_RX.exec(entry.assertion_tag || '');
    assert(tag, `assertion_tag must look like [Fnn][RC-n], got ${JSON.stringify(entry.assertion_tag)}`);
    assert(entry.findings.includes(tag[1]), `assertion_tag names ${tag[1]}, which this row does not list among its findings`);
    assert(tag[2] === entry.rc, `assertion_tag names ${tag[2]}, the row says ${entry.rc}`);
    for (const extra of entry.also_runs || []) {
      assert(typeof extra === 'string' && PATH_RX.test(extra), `also_runs must hold repository-relative paths, got ${JSON.stringify(extra)}`);
      assert(exists(extra), `also_runs names ${extra}, which does not exist`);
    }
    assert(typeof entry.asserts === 'string' && entry.asserts.length > 20, 'asserts must say what the test claims');
  });

  check(`${entry.test_id} test file exists and prints its tag`, () => {
    assert(exists(entry.file), `${entry.file} does not exist`);
    const text = readText(entry.file);
    if (entry.tag_in) {
      // The one alternative, and it is not a loophole: the tag lives in the data
      // the test prints, so the test must name that data file, and the file must
      // really hold the tag.
      assert(PATH_RX.test(entry.tag_in), `tag_in must be a repository-relative path, got ${JSON.stringify(entry.tag_in)}`);
      assert(exists(entry.tag_in), `tag_in names ${entry.tag_in}, which does not exist`);
      assert(
        readText(entry.tag_in).includes(entry.assertion_tag),
        `${entry.tag_in} does not contain the literal ${entry.assertion_tag}, so ${entry.file} has no tag to print`,
      );
      assert(
        text.includes(entry.tag_in),
        `${entry.file} never names ${entry.tag_in}: it cannot print a tag out of a file it does not read`,
      );
    } else {
      assert(
        text.includes(entry.assertion_tag),
        `${entry.file} does not contain the literal ${entry.assertion_tag}; a failure there would not name the review finding`,
      );
    }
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

    if (entry.harness === 'v152') {
      assert(!mutation.anchor && !mutation.anchors && !mutation.kind, 'a v152 row names cases, not anchors: the anchors live in the harness');
      assert(Array.isArray(mutation.cases) && mutation.cases.length > 0, 'a v152 row must name the harness cases that prove it');
      assert(v152Cases, `${V152_HARNESS} could not be read, so these case ids cannot be checked`);
      const allowed = [entry.file, ...(entry.also_runs || [])];
      let runsOwnFile = false;
      for (const id of mutation.cases) {
        const found = v152ById.get(id);
        assert(found, `${V152_HARNESS} defines no case ${JSON.stringify(id)}`);
        assert(
          allowed.includes(found.run),
          `case ${id} runs ${found.run}, which this row declares neither as its file nor in also_runs`,
        );
        if (found.run === entry.file) runsOwnFile = true;
      }
      assert(runsOwnFile, `no case of ${entry.test_id} runs ${entry.file}, the file the row says prints the tag`);
      return;
    }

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
    // Once the test is written, this row stops being a promise and must be
    // filled in with a mutation, or the gate stops proving that it bites.
    const present = exists(entry.file) && readText(entry.file).includes(entry.assertion_tag);
    assert(
      !present,
      `${entry.file} already prints ${entry.assertion_tag}: the test exists, so the row must leave "pending" and carry a mutation`,
    );
  });
}

// The other direction of the v152 cross-check. The harness itself refuses to run
// unless every one of its cases is claimed here; this repeats it from the matrix
// side, so a case nothing traces fails the fast check too, not only the slow one.
check('every case of the v152 harness is claimed by exactly one row', () => {
  assert(v152Cases, `${V152_HARNESS} could not be read`);
  const claimedBy = new Map();
  for (const entry of active) {
    if (entry.harness !== 'v152') continue;
    for (const id of (entry.mutation && entry.mutation.cases) || []) {
      if (!claimedBy.has(id)) claimedBy.set(id, []);
      claimedBy.get(id).push(entry.test_id);
    }
  }
  const problems = [];
  for (const mutation of v152Cases) {
    const owners = claimedBy.get(mutation.id) || [];
    if (owners.length === 0) problems.push(`case ${mutation.id} is traced by no row: a mutation with no test`);
    else if (owners.length > 1) problems.push(`case ${mutation.id} is claimed by ${owners.join(' and ')}`);
  }
  for (const [id, owners] of claimedBy) {
    if (!v152ById.has(id)) problems.push(`${owners.join(' and ')} names case ${id}, which the harness does not define`);
  }
  assert(problems.length === 0, problems.join('; '));
});

check('both mutation harnesses read this matrix', () => {
  for (const harness of [V151_HARNESS, V152_HARNESS]) {
    assert(exists(harness), `${harness} does not exist`);
    assert(readText(harness).includes(MATRIX), `${harness} must drive itself from ${MATRIX}, not from a second copy of the list`);
  }
});

check('every live row is claimed by one of the two harnesses', () => {
  const counted = { v151: 0, v152: 0 };
  for (const entry of active) counted[entry.harness] = (counted[entry.harness] || 0) + 1;
  assert(
    counted.v151 + counted.v152 === active.length,
    `${active.length} live rows but ${counted.v151} v151 + ${counted.v152} v152`,
  );
  assert(counted.v151 > 0 && counted.v152 > 0, 'both harnesses must own rows, or one of them is dead code');
});

if (failed) {
  console.error(`\n${failed}/${passed + failed} traceability checks failed`);
  process.exitCode = 1;
} else {
  const v151Rows = active.filter((entry) => entry.harness === 'v151').length;
  const v152Rows = active.filter((entry) => entry.harness === 'v152').length;
  console.log(
    `OK: ${passed}/${passed} traceability checks passed`
    + ` (${active.length} live rows: ${v151Rows} proven by v151, ${v152Rows} by v152 over ${(v152Cases || []).length} cases)`,
  );
}
