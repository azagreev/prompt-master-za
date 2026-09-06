#!/usr/bin/env node
// Offline totality/consistency/semantics checker for the Prompt Master
// decision table (tests/contract/decision-table.json). No model calls,
// no network.
//
// A row's `match` gives each input field either a literal value or the
// wildcard "*". A row matches an input when every non-wildcard field equals
// the input's value for that field. Among the matching rows for a given
// input, the row with the most non-wildcard ("pinned") fields wins — the
// "most-specific row wins" rule. Four checks fall out of that model:
//
//   totality    EVERY input in the declared domain product (114,688
//               combinations) matches at least one row, and among the
//               matches there is exactly one row at the maximum specificity
//               (no uncovered input, no ambiguous tie). Until v1.52.0 this
//               was 3,000 random samples while CHANGELOG 1.47.0 claimed the
//               table was "total over all 114,688 input combinations" — the
//               claim is now actually proven, by enumeration.
//   consistency no two rows declare the exact same match criteria while
//               disagreeing on output — that would make the table's meaning
//               depend on row order, which "most-specific row wins" forbids.
//   invariants  T-12 [F08][RC-3]: the winning row's output obeys every
//               invariant in tests/contract/decision-invariants.js, on every
//               one of the 114,688 inputs. Form, single-winner and
//               reachability checks do not know what a row MEANS; without an
//               oracle a row can emit three variants at R6 and stay green
//               (review 2026-09-06 found exactly that in 128 rows).
//               G-04: each invariant must cite a sentence that still exists
//               verbatim in the core file it names, so invariants cannot
//               drift away from the rules they encode.
//   scenarios   T-13 [F08][RC-3]: every scenario_rows entry names a row AND
//               carries the expected_output of that row (deep equality), so
//               the mapping is checked against a value, not just a row id.
//
// tests/contract/decision-table.negative.json is a small fixture that
// deliberately violates consistency twice (the two historical collisions)
// and deliberately violates the invariants three times (the PM-056 taste
// regression, an alternate suppression wording, and an R6 row that emits
// variants); this script runs both the consistency check and the invariant
// check against it and asserts exactly those are caught, to prove the
// checker actually checks something.

const fs = require('fs');
const path = require('path');

const repoRoot = path.join(__dirname, '..');
// PM_DECISION_TABLE points the checker at a mutated copy of the table. It
// exists for the mutation harness (prove the checks bite) and is announced
// loudly on stderr, so a stray value in CI cannot silently green the gate by
// pointing it at a different file.
const TABLE_OVERRIDE = process.env.PM_DECISION_TABLE || '';
const TABLE_PATH = TABLE_OVERRIDE || path.join(repoRoot, 'tests/contract/decision-table.json');
if (TABLE_OVERRIDE) {
  console.error(`!! PM_DECISION_TABLE override active — checking ${TABLE_OVERRIDE}, NOT the shipped table`);
}
const NEGATIVE_PATH = path.join(repoRoot, 'tests/contract/decision-table.negative.json');
const SCENARIOS_PATH = path.join(repoRoot, 'tests/golden/scenarios.json');
const INVARIANTS_PATH = path.join(repoRoot, 'tests/contract/decision-invariants.js');

const { invariants } = require(INVARIANTS_PATH);

const WILD = '*';

// Optional machine-readable dump of every invariant violation, for the agent
// that regenerates rows:
//   PM_DECISION_VIOLATIONS_OUT=/path/violating-rows.json node scripts/test-decision-table.js
const VIOLATIONS_OUT = process.env.PM_DECISION_VIOLATIONS_OUT || '';

// Domains the totality/invariant enumeration walks. These match the domains
// the table was authored against (see the row-generation notes in
// decision-table.json's rows) so that coverage is a genuine end-to-end check
// of the shipped table, not of a narrower toy domain.
//
// Conventions relied on by tests/contract/decision-invariants.js:
//   variants_requested === null -> the user did not ask for variants
//   questions_remaining === 0   -> "no questions"
//   risk_tier === null          -> no risk tier assigned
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

function specificity(row, fields) {
  let s = 0;
  for (const f of fields) if (row.match[f] !== WILD) s += 1;
  return s;
}

function canonicalMatchKey(row, fields) {
  return JSON.stringify(fields.map((f) => row.match[f]));
}

function deepEqual(a, b) {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a).sort();
  const kb = Object.keys(b).sort();
  if (ka.length !== kb.length) return false;
  for (let i = 0; i < ka.length; i += 1) {
    if (ka[i] !== kb[i]) return false;
    if (!deepEqual(a[ka[i]], b[ka[i]])) return false;
  }
  return true;
}

// ---------------------------------------------------------------------
// Exhaustive enumeration engine
// ---------------------------------------------------------------------
// Row membership is precomputed as a bitset per (field, domain value): bit i
// is set when row i either wildcards that field or pins it to that value.
// Walking the domain product then ANDs 13 bitsets instead of re-testing
// 546 rows field by field, which keeps the full 114,688-input sweep at
// O(rows x inputs) word operations — a couple of seconds, not minutes.
function buildEngine(rows, fields) {
  const words = Math.ceil(rows.length / 32) || 1;
  const spec = rows.map((r) => specificity(r, fields));
  const masks = fields.map((f) =>
    DOMAINS[f].map((value) => {
      const mask = new Uint32Array(words);
      rows.forEach((row, i) => {
        const rv = row.match[f];
        if (rv === WILD || rv === value) mask[i >>> 5] |= 1 << (i & 31);
      });
      return mask;
    })
  );
  return { words, spec, masks };
}

function walkDomain(rows, fields, engine, onLeaf, onUncovered) {
  const { words, masks } = engine;
  const depth = fields.length;
  const partials = [];
  for (let d = 0; d <= depth; d += 1) partials.push(new Uint32Array(words));
  for (let i = 0; i < rows.length; i += 1) partials[0][i >>> 5] |= 1 << (i & 31);
  const input = {};
  // remaining[d] = number of full inputs below depth d (used to count the
  // inputs skipped when a prefix already matches no row at all).
  const remaining = new Array(depth + 1).fill(1);
  for (let d = depth - 1; d >= 0; d -= 1) remaining[d] = remaining[d + 1] * DOMAINS[fields[d]].length;

  function recurse(d) {
    if (d === depth) {
      onLeaf(input, partials[depth]);
      return;
    }
    const domain = DOMAINS[fields[d]];
    const cur = partials[d];
    const next = partials[d + 1];
    for (let vi = 0; vi < domain.length; vi += 1) {
      const mask = masks[d][vi];
      let any = 0;
      for (let w = 0; w < words; w += 1) {
        const v = cur[w] & mask[w];
        next[w] = v;
        any |= v;
      }
      input[fields[d]] = domain[vi];
      if (any === 0) {
        onUncovered(input, remaining[d + 1]);
        continue;
      }
      recurse(d + 1);
    }
  }
  recurse(0);
}

function winnersOf(bits, engine, rows) {
  const { words, spec } = engine;
  let best = -1;
  const winners = [];
  for (let w = 0; w < words; w += 1) {
    let word = bits[w];
    while (word !== 0) {
      const bit = word & -word;
      const i = (w << 5) + (31 - Math.clz32(bit >>> 0));
      word ^= bit;
      const s = spec[i];
      if (s > best) {
        best = s;
        winners.length = 0;
        winners.push(rows[i]);
      } else if (s === best) {
        winners.push(rows[i]);
      }
    }
  }
  return winners;
}

// ---------------------------------------------------------------------
// scenario_rows schema: legacy row-id string, or { row, expected_output }
// ---------------------------------------------------------------------
function normalizeScenarioRows(scenarioRows) {
  const entries = [];
  const schemaProblems = [];
  for (const [scenarioId, value] of Object.entries(scenarioRows || {})) {
    if (typeof value === 'string') {
      entries.push({ scenarioId, row: value, expected_output: undefined, legacy: true });
      continue;
    }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      if (typeof value.row !== 'string' || !value.row.trim()) {
        schemaProblems.push(`${scenarioId}: object form must carry a string "row"`);
        continue;
      }
      const eo = value.expected_output;
      if ('expected_output' in value && (!eo || typeof eo !== 'object' || Array.isArray(eo))) {
        schemaProblems.push(`${scenarioId}: "expected_output" must be an object`);
        continue;
      }
      entries.push({ scenarioId, row: value.row, expected_output: eo, legacy: false });
      continue;
    }
    schemaProblems.push(`${scenarioId}: must be a row id string or { row, expected_output }`);
  }
  return { entries, schemaProblems };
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
for (const f of fields) {
  if (!DOMAINS[f]) throw new Error(`no enumeration domain declared for field ${f}`);
}
const TOTAL_INPUTS = fields.reduce((n, f) => n * DOMAINS[f].length, 1);

check('table rows are well-formed (id, full match, output)', () => {
  const problems = [];
  mainRows.forEach((row, i) => problems.push(...validateRowShape(row, fields, i)));
  if (problems.length) throw new Error(problems.slice(0, 10).join(' | '));
  return `${mainRows.length} rows`;
});

// ---------------------------------------------------------------------
// G-04 (half): every invariant cites a core sentence that actually exists
// ---------------------------------------------------------------------
// The same rule, applied to the one citation the table carries outside the
// invariants. question_budget was a number and a prose quote nobody compared
// against the file it names, so the quote could describe a ceiling the core no
// longer states and every check here would still pass.
check('G-04 [F08][RC-3] question_budget.quote is a verbatim sentence of the core file it cites', () => {
  const budget = table.question_budget;
  if (!budget || typeof budget !== 'object' || Array.isArray(budget)) {
    throw new Error('question_budget must be an object { default_ceiling, source, quote }');
  }
  if (!Number.isInteger(budget.default_ceiling)) {
    throw new Error('question_budget.default_ceiling must be an integer');
  }
  if (typeof budget.source !== 'string' || !budget.source.trim()) {
    throw new Error('question_budget.source must name the core file the ceiling comes from');
  }
  if (typeof budget.quote !== 'string' || !budget.quote.trim()) {
    throw new Error('question_budget.quote must carry the cited sentence');
  }
  const relative = budget.source.replace(/:\d+(?:-\d+)?$/, '');
  let text;
  try {
    text = fs.readFileSync(path.join(repoRoot, relative), 'utf8');
  } catch {
    throw new Error(`question_budget.source ${relative} cannot be read`);
  }
  if (!text.includes(budget.quote)) {
    throw new Error(
      `question_budget.quote is not a verbatim substring of ${relative}: ${JSON.stringify(budget.quote)}`
    );
  }
  if (!budget.quote.includes(String(budget.default_ceiling))) {
    throw new Error(
      `question_budget.quote does not state the ceiling ${budget.default_ceiling} it is supposed to evidence`
    );
  }
  return `ceiling ${budget.default_ceiling}, quote found verbatim in ${relative}`;
});

check('G-04 [F08][RC-3] every invariant cites a sentence that exists verbatim in the core file it names', () => {
  const fileCache = new Map();
  const readSource = (rel) => {
    if (!fileCache.has(rel)) fileCache.set(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'));
    return fileCache.get(rel);
  };
  const problems = [];
  const seen = new Set();
  for (const inv of invariants) {
    if (!inv.id || typeof inv.id !== 'string') problems.push('an invariant is missing an id');
    if (seen.has(inv.id)) problems.push(`${inv.id}: duplicate invariant id`);
    seen.add(inv.id);
    if (typeof inv.when !== 'function' || typeof inv.then !== 'function') {
      problems.push(`${inv.id}: when/then must both be functions`);
    }
    const cites = [inv.source, ...(inv.also_derived_from || [])];
    for (const cite of cites) {
      if (!cite || typeof cite.file !== 'string' || typeof cite.sentence !== 'string' || !cite.sentence.trim()) {
        problems.push(`${inv.id}: source must be { file, sentence }`);
        continue;
      }
      let text;
      try {
        text = readSource(cite.file);
      } catch (e) {
        problems.push(`${inv.id}: cited file ${cite.file} cannot be read`);
        continue;
      }
      if (!text.includes(cite.sentence)) {
        problems.push(`${inv.id}: sentence not found in ${cite.file}: "${cite.sentence.slice(0, 70)}"`);
      }
    }
  }
  if (!invariants.length) problems.push('no invariants declared — the oracle is empty');
  if (problems.length) throw new Error(problems.join(' | '));
  const citeCount = invariants.reduce((n, i) => n + 1 + (i.also_derived_from || []).length, 0);
  return `${invariants.length} invariants, ${citeCount} core citations all resolve`;
});

// ---------------------------------------------------------------------
// One sweep of the full domain: totality + invariants
// ---------------------------------------------------------------------
const sweepStart = Date.now();
const engine = buildEngine(mainRows, fields);
let uncovered = 0;
let ambiguous = 0;
let evaluated = 0;
const coverageExamples = [];
// invariant id -> { inputs, rows: Map(rowId -> count), examples: [] }
const violations = new Map();
for (const inv of invariants) violations.set(inv.id, { inputs: 0, rows: new Map(), examples: [] });

walkDomain(
  mainRows,
  fields,
  engine,
  (input, bits) => {
    const winners = winnersOf(bits, engine, mainRows);
    if (winners.length > 1) {
      ambiguous += 1;
      if (coverageExamples.length < 5) {
        coverageExamples.push({ reason: 'ambiguous', input: { ...input }, winners: winners.map((w) => w.id) });
      }
      return;
    }
    const row = winners[0];
    evaluated += 1;
    for (const inv of invariants) {
      if (!inv.when(input)) continue;
      const verdict = inv.then(row.output, input);
      if (verdict === true) continue;
      const v = violations.get(inv.id);
      v.inputs += 1;
      v.rows.set(row.id, (v.rows.get(row.id) || 0) + 1);
      if (v.examples.length < 3) {
        v.examples.push({ row: row.id, why: String(verdict), input: { ...input } });
      }
    }
  },
  (input, count) => {
    uncovered += count;
    if (coverageExamples.length < 5) coverageExamples.push({ reason: 'uncovered', input: { ...input } });
  }
);
const sweepMs = Date.now() - sweepStart;

check(`totality: all ${TOTAL_INPUTS.toLocaleString('en-US')} input combinations match exactly one most-specific row`, () => {
  if (uncovered || ambiguous) {
    const dump = coverageExamples.map((e) => JSON.stringify(e)).join('\n  ');
    throw new Error(`${uncovered} uncovered, ${ambiguous} ambiguous out of ${TOTAL_INPUTS}\n  ${dump}`);
  }
  return `${evaluated}/${TOTAL_INPUTS} inputs enumerated exhaustively in ${sweepMs} ms`;
});

check(`T-12 [F08][RC-3] core invariants hold on all ${TOTAL_INPUTS.toLocaleString('en-US')} inputs`, () => {
  const lines = [];
  for (const inv of invariants) {
    const v = violations.get(inv.id);
    if (!v.inputs) continue;
    const rowIds = [...v.rows.keys()].sort();
    const head = rowIds.slice(0, 20).join(', ');
    const more = rowIds.length > 20 ? `, ... (+${rowIds.length - 20} more)` : '';
    lines.push(
      `FAIL T-12 [F08][RC-3] invariant ${inv.id} violated on ${v.inputs} inputs across ${rowIds.length} rows: ${head}${more}`
    );
    lines.push(`    source ${inv.source.file}:${inv.source.line} — "${inv.source.sentence.slice(0, 90)}"`);
    for (const ex of v.examples) lines.push(`    e.g. ${ex.row}: ${ex.why}`);
  }
  if (lines.length) throw new Error(`\n${lines.join('\n')}`);
  return `${invariants.length} invariants clean over ${evaluated} winning-row evaluations`;
});

check('consistency: main table has no identical-match rows with differing outputs', () => {
  const conflicts = findConsistencyConflicts(mainRows, fields);
  if (conflicts.length) {
    throw new Error(`${conflicts.length} conflict(s): ${conflicts.map((c) => c.rowIds.join('/')).join(', ')}`);
  }
  return 'no conflicts';
});

// ---------------------------------------------------------------------
// scenario_rows: coverage (existing) + expected_output (T-13 / G-04)
// ---------------------------------------------------------------------
const scenarios = readJson(SCENARIOS_PATH).scenarios;
const scenarioIds = scenarios.map((s) => s.id);
const rowsById = new Map(mainRows.map((r) => [r.id, r]));
const { entries: scenarioEntries, schemaProblems } = normalizeScenarioRows(table.scenario_rows);

check('scenario coverage: every scenario id maps to exactly one existing row', () => {
  const mapped = new Map(scenarioEntries.map((e) => [e.scenarioId, e.row]));
  const missing = scenarioIds.filter((id) => !mapped.has(id));
  const orphaned = [...mapped.keys()].filter((id) => !scenarioIds.includes(id));
  const danglingRow = [...mapped.entries()].filter(([, rowId]) => !rowsById.has(rowId));
  const problems = [];
  if (schemaProblems.length) problems.push(`malformed scenario_rows entries: ${schemaProblems.slice(0, 5).join('; ')}`);
  if (missing.length) problems.push(`missing scenario_rows entries: ${missing.join(', ')}`);
  if (orphaned.length) problems.push(`scenario_rows entries for unknown scenario ids: ${orphaned.join(', ')}`);
  if (danglingRow.length) {
    problems.push(`scenario_rows point at nonexistent rows: ${danglingRow.map(([id, r]) => `${id}->${r}`).join(', ')}`);
  }
  if (problems.length) throw new Error(problems.join(' | '));
  return `${scenarioIds.length}/${scenarioIds.length} scenarios covered`;
});

check('T-13 [F08][RC-3] every scenario_rows entry carries the expected_output of its row (deep equality)', () => {
  const lacking = scenarioEntries.filter((e) => e.expected_output === undefined).map((e) => e.scenarioId).sort();
  const mismatched = [];
  for (const e of scenarioEntries) {
    if (e.expected_output === undefined) continue;
    const row = rowsById.get(e.row);
    if (!row) continue; // already reported by the coverage check
    if (!deepEqual(e.expected_output, row.output)) mismatched.push(`${e.scenarioId} (${e.row})`);
  }
  const lines = [];
  if (schemaProblems.length) {
    lines.push(
      `FAIL T-13 [F08][RC-3] G-04 schema: ${schemaProblems.length} scenario_rows entries are neither a row id nor { row, expected_output }: ${schemaProblems.slice(0, 20).join('; ')}`
    );
  }
  if (lacking.length) {
    const head = lacking.slice(0, 20).join(', ');
    const more = lacking.length > 20 ? `, ... (+${lacking.length - 20} more)` : '';
    lines.push(
      `FAIL T-13 [F08][RC-3] ${lacking.length} of ${scenarioEntries.length} scenario_rows entries lack expected_output: ${head}${more}`
    );
  }
  if (mismatched.length) {
    const head = mismatched.slice(0, 20).join(', ');
    const more = mismatched.length > 20 ? `, ... (+${mismatched.length - 20} more)` : '';
    lines.push(
      `FAIL T-13 [F08][RC-3] ${mismatched.length} scenario expected_output values differ from the mapped row output: ${head}${more}`
    );
  }
  if (lines.length) throw new Error(`\n${lines.join('\n')}`);
  return `${scenarioEntries.length}/${scenarioEntries.length} scenarios carry an expected_output equal to their row`;
});

// ---------------------------------------------------------------------
// Negative fixture: must be REJECTED
// ---------------------------------------------------------------------
const negativeTable = readJson(NEGATIVE_PATH);
const negativeFields = negativeTable.fields || fields;
const negativeConflicts = findConsistencyConflicts(negativeTable.rows, negativeFields);

check('negative fixture rejected: PM-056 taste-branch vs "no variants without request" collision detected', () => {
  const hit = negativeConflicts.find((c) => c.rowIds.some((id) => id.includes('pm056')));
  if (!hit) throw new Error('checker did not flag the PM-056 / no-variants collision');
  if (hit.rowIds.length !== 2) throw new Error(`expected exactly 2 colliding rows, got ${hit.rowIds.length}`);
  return `flagged: ${hit.rowIds.join(' vs ')}`;
});

check('negative fixture rejected: two different "Variants suppressed" tokens collision detected', () => {
  const hit = negativeConflicts.find((c) => c.rowIds.some((id) => id.includes('suppress-a') || id.includes('suppress-b')));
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

// A representative input for a fixture row: pinned fields keep their value,
// wildcards take the neutral domain value (false / null / 0), so a fixture
// row is judged on what it pins, not on an accident of wildcard expansion.
function representativeInput(row, fieldList) {
  const input = {};
  for (const f of fieldList) {
    const rv = row.match[f];
    if (rv !== WILD) {
      input[f] = rv;
      continue;
    }
    const domain = DOMAINS[f];
    input[f] = domain.includes(false) ? false : domain[0];
  }
  return input;
}

check('negative fixture rejected: invariant oracle flags exactly the rows that break core (incl. an R6 row emitting variants)', () => {
  const expected = {
    'neg-pm056-a-generic-no-variants-rule': ['INV-TASTE-EXCEPTION'],
    'neg-pm056-b-taste-branch-labels': [],
    'neg-suppress-a-canonical-token': [],
    'neg-suppress-b-alternate-wording': ['INV-ONE-SUPPRESSION-TOKEN', 'INV-R56-NO-VARIANTS'],
    'neg-r6-emits-variants': ['INV-R56-NO-VARIANTS'],
  };
  const actual = {};
  for (const row of negativeTable.rows) {
    const input = representativeInput(row, negativeFields);
    const hits = [];
    for (const inv of invariants) {
      if (!inv.when(input)) continue;
      if (inv.then(row.output, input) !== true) hits.push(inv.id);
    }
    actual[row.id] = hits.sort();
  }
  const problems = [];
  for (const [rowId, want] of Object.entries(expected)) {
    if (!(rowId in actual)) {
      problems.push(`negative fixture is missing row ${rowId}`);
      continue;
    }
    if (JSON.stringify(actual[rowId]) !== JSON.stringify([...want].sort())) {
      problems.push(
        `${rowId}: expected violations ${JSON.stringify([...want].sort())}, got ${JSON.stringify(actual[rowId])}`
      );
    }
  }
  for (const rowId of Object.keys(actual)) {
    if (!(rowId in expected)) problems.push(`unexpected negative row ${rowId} — declare its expected violations`);
  }
  if (problems.length) throw new Error(problems.join(' | '));
  const flagged = Object.entries(actual).filter(([, v]) => v.length).length;
  return `${flagged} of ${negativeTable.rows.length} fixture rows flagged, exactly as declared`;
});

// ---------------------------------------------------------------------
// Optional machine-readable dump of the violations (for row regeneration)
// ---------------------------------------------------------------------
if (VIOLATIONS_OUT) {
  const dump = {
    generated_by: 'scripts/test-decision-table.js',
    table: 'tests/contract/decision-table.json',
    total_inputs: TOTAL_INPUTS,
    sweep_ms: sweepMs,
    invariants: invariants.map((inv) => {
      const v = violations.get(inv.id);
      return {
        id: inv.id,
        source: inv.source,
        violating_inputs: v.inputs,
        violating_rows: [...v.rows.keys()].sort(),
        violating_row_input_counts: Object.fromEntries([...v.rows.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))),
        examples: v.examples,
      };
    }),
  };
  fs.mkdirSync(path.dirname(VIOLATIONS_OUT), { recursive: true });
  fs.writeFileSync(VIOLATIONS_OUT, `${JSON.stringify(dump, null, 2)}\n`);
  console.log(`# violations written to ${VIOLATIONS_OUT}`);
}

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
console.log(`\nOK: ${results.length}/${results.length} decision-table checks passed (full sweep ${sweepMs} ms)`);
