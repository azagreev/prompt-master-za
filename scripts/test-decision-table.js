#!/usr/bin/env node
// Offline totality/consistency checker for the Prompt Master decision table
// (tests/contract/decision-table.json). No model calls, no network.
//
// A row's `match` gives each input field either a literal value or the
// wildcard "*". A row matches an input when every non-wildcard field equals
// the input's value for that field. Among the matching rows for a given
// input, the row with the most non-wildcard ("pinned") fields wins — the
// "most-specific row wins" rule. Two checks fall out of that model:
//
//   totality    every input the table is meant to cover matches at least one
//               row, and among the matches there is exactly one row at the
//               maximum specificity (no uncovered input, no ambiguous tie).
//   consistency no two rows declare the exact same match criteria while
//               disagreeing on output — that would make the table's meaning
//               depend on row order, which "most-specific row wins" forbids.
//
// tests/contract/decision-table.negative.json is a small fixture that
// deliberately violates consistency twice (the two historical collisions);
// this script also runs the consistency check against it and asserts both
// are caught, to prove the checker actually checks something.

const fs = require('fs');
const path = require('path');

const repoRoot = path.join(__dirname, '..');
const TABLE_PATH = path.join(repoRoot, 'tests/contract/decision-table.json');
const NEGATIVE_PATH = path.join(repoRoot, 'tests/contract/decision-table.negative.json');
const SCENARIOS_PATH = path.join(repoRoot, 'tests/golden/scenarios.json');

const WILD = '*';
const SAMPLE_COUNT = 3000; // >= 2000 required

// Domains the random totality sampler draws from. These match the domains
// the table was authored against (see the row-generation notes in
// decision-table.json's rows) so that "random" coverage is a genuine
// end-to-end check of the shipped table, not of a narrower toy domain.
const DOMAINS = {
  target_named: [true, false],
  surface_named: [true, false],
  format_known: [true, false],
  ordinary_text: [true, false],
  questions_remaining: [0, 1, 2, 3],
  risk_tier: [null, 'R1', 'R2', 'R3', 'R4', 'R5', 'R6'],
  taste_task: [true, false],
  variants_requested: [null, 1, 2, 3],
  split_requested: [true, false],
  pasted_prompt: [true, false],
  route_resolved: [true, false],
  hard_incompatibility: [true, false],
  user_constraint_conflicts: [true, false],
};

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function rowMatches(row, input, fields) {
  for (const f of fields) {
    const rv = row.match[f];
    if (rv === WILD) continue;
    if (rv !== input[f]) return false;
  }
  return true;
}

function specificity(row, fields) {
  let s = 0;
  for (const f of fields) if (row.match[f] !== WILD) s += 1;
  return s;
}

function evaluate(rows, input, fields) {
  const matched = rows.filter((r) => rowMatches(r, input, fields));
  if (matched.length === 0) return { matched, winners: [] };
  const maxSpec = Math.max(...matched.map((r) => specificity(r, fields)));
  const winners = matched.filter((r) => specificity(r, fields) === maxSpec);
  return { matched, winners };
}

function randomInput(fields) {
  const input = {};
  for (const f of fields) {
    const domain = DOMAINS[f];
    if (!domain) throw new Error(`no sampling domain declared for field ${f}`);
    input[f] = domain[Math.floor(Math.random() * domain.length)];
  }
  return input;
}

function canonicalMatchKey(row, fields) {
  return JSON.stringify(fields.map((f) => row.match[f]));
}

// Returns an array of conflict descriptions: rows that share an identical
// `match` object but disagree on `output`.
function findConsistencyConflicts(rows, fields) {
  const byKey = new Map();
  for (const row of rows) {
    const key = canonicalMatchKey(row, fields);
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(row);
  }
  const conflicts = [];
  for (const [key, group] of byKey.entries()) {
    if (group.length < 2) continue;
    const outputsSeen = new Map(); // serialized output -> [row ids]
    for (const row of group) {
      const outKey = JSON.stringify(row.output);
      if (!outputsSeen.has(outKey)) outputsSeen.set(outKey, []);
      outputsSeen.get(outKey).push(row.id);
    }
    if (outputsSeen.size > 1) {
      conflicts.push({
        matchKey: key,
        rowIds: group.map((r) => r.id),
        outputs: [...outputsSeen.entries()].map(([out, ids]) => ({ rowIds: ids, output: JSON.parse(out) })),
      });
    }
  }
  return conflicts;
}

function validateRowShape(row, fields, index) {
  const problems = [];
  const label = row && row.id ? row.id : `row[${index}]`;
  if (!row || typeof row !== 'object') return [`${label}: row must be an object`];
  if (typeof row.id !== 'string' || !row.id.trim()) problems.push(`${label}: missing id`);
  if (!row.match || typeof row.match !== 'object') {
    problems.push(`${label}: missing match object`);
  } else {
    for (const f of fields) {
      if (!(f in row.match)) problems.push(`${label}: match is missing field "${f}"`);
    }
  }
  if (!row.output || typeof row.output !== 'object') problems.push(`${label}: missing output object`);
  return problems;
}

const results = []; // { name, ok, detail }
function check(name, fn) {
  try {
    const detail = fn();
    results.push({ name, ok: true, detail: detail || '' });
  } catch (error) {
    results.push({ name, ok: false, detail: error.message });
  }
}

// ---------------------------------------------------------------------
// Load main table
// ---------------------------------------------------------------------
const table = readJson(TABLE_PATH);
const fields = table.fields;
if (!Array.isArray(fields) || fields.length === 0) {
  throw new Error('decision-table.json: fields must be a non-empty array');
}
const mainRows = table.rows;
if (!Array.isArray(mainRows) || mainRows.length === 0) {
  throw new Error('decision-table.json: rows must be a non-empty array');
}

check('table rows are well-formed (id, full match, output)', () => {
  const problems = [];
  mainRows.forEach((row, i) => problems.push(...validateRowShape(row, fields, i)));
  if (problems.length) throw new Error(problems.slice(0, 10).join(' | '));
  return `${mainRows.length} rows`;
});

check(`totality: ${SAMPLE_COUNT} random input combinations each match exactly one most-specific row`, () => {
  let uncovered = 0;
  let ambiguous = 0;
  const examples = [];
  for (let i = 0; i < SAMPLE_COUNT; i += 1) {
    const input = randomInput(fields);
    const { matched, winners } = evaluate(mainRows, input, fields);
    if (matched.length === 0) {
      uncovered += 1;
      if (examples.length < 5) examples.push({ reason: 'uncovered', input });
      continue;
    }
    if (winners.length > 1) {
      ambiguous += 1;
      if (examples.length < 5) {
        examples.push({ reason: 'ambiguous', input, winners: winners.map((w) => w.id) });
      }
    }
  }
  if (uncovered || ambiguous) {
    const dump = examples.map((e) => JSON.stringify(e)).join('\n  ');
    throw new Error(`${uncovered} uncovered, ${ambiguous} ambiguous out of ${SAMPLE_COUNT}\n  ${dump}`);
  }
  return `${SAMPLE_COUNT}/${SAMPLE_COUNT} sampled inputs matched exactly one row`;
});

check('consistency: main table has no identical-match rows with differing outputs', () => {
  const conflicts = findConsistencyConflicts(mainRows, fields);
  if (conflicts.length) {
    throw new Error(`${conflicts.length} conflict(s): ${conflicts.map((c) => c.rowIds.join('/')).join(', ')}`);
  }
  return 'no conflicts';
});

check('scenario coverage: every scenario id maps to exactly one existing row', () => {
  const scenarios = readJson(SCENARIOS_PATH).scenarios;
  const scenarioIds = scenarios.map((s) => s.id);
  const rowIds = new Set(mainRows.map((r) => r.id));
  const scenarioRows = table.scenario_rows || {};
  const missing = scenarioIds.filter((id) => !(id in scenarioRows));
  const orphaned = Object.keys(scenarioRows).filter((id) => !scenarioIds.includes(id));
  const danglingRow = Object.entries(scenarioRows).filter(([, rowId]) => !rowIds.has(rowId));
  const problems = [];
  if (missing.length) problems.push(`missing scenario_rows entries: ${missing.join(', ')}`);
  if (orphaned.length) problems.push(`scenario_rows entries for unknown scenario ids: ${orphaned.join(', ')}`);
  if (danglingRow.length) {
    problems.push(`scenario_rows point at nonexistent rows: ${danglingRow.map(([id, r]) => `${id}->${r}`).join(', ')}`);
  }
  if (problems.length) throw new Error(problems.join(' | '));
  return `${scenarioIds.length}/${scenarioIds.length} scenarios covered`;
});

// ---------------------------------------------------------------------
// Negative fixture: must be REJECTED — both historical collisions caught
// ---------------------------------------------------------------------
const negativeTable = readJson(NEGATIVE_PATH);
const negativeConflicts = findConsistencyConflicts(negativeTable.rows, negativeTable.fields || fields);

check('negative fixture rejected: PM-056 taste-branch vs "no variants without request" collision detected', () => {
  const hit = negativeConflicts.find((c) => c.rowIds.some((id) => id.includes('pm056')));
  if (!hit) throw new Error('checker did not flag the PM-056 / no-variants collision');
  if (hit.rowIds.length !== 2) throw new Error(`expected exactly 2 colliding rows, got ${hit.rowIds.length}`);
  return `flagged: ${hit.rowIds.join(' vs ')}`;
});

check('negative fixture rejected: two different "Variants suppressed" tokens collision detected', () => {
  const hit = negativeConflicts.find((c) => c.rowIds.some((id) => id.includes('suppress')));
  if (!hit) throw new Error('checker did not flag the duplicate-suppression-token collision');
  const tokenTexts = hit.outputs.map((o) => JSON.stringify(o.output.tokens));
  if (new Set(tokenTexts).size < 2) throw new Error('collision rows do not actually carry two different token texts');
  return `flagged: ${hit.rowIds.join(' vs ')} (tokens: ${tokenTexts.join(' | ')})`;
});

check('negative fixture as a whole reports exactly the two known collisions (no more, no fewer)', () => {
  if (negativeConflicts.length !== 2) {
    throw new Error(`expected exactly 2 conflicts in the negative fixture, found ${negativeConflicts.length}`);
  }
  return '2/2 known collisions, nothing extra';
});

// ---------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------
let failed = 0;
for (const r of results) {
  if (r.ok) {
    console.log(`ok - ${r.name}${r.detail ? ` (${r.detail})` : ''}`);
  } else {
    failed += 1;
    console.error(`FAIL - ${r.name}: ${r.detail}`);
  }
}

if (failed) {
  console.error(`\n${failed}/${results.length} decision-table checks failed`);
  process.exit(1);
}
console.log(`\nOK: ${results.length}/${results.length} decision-table checks passed`);
