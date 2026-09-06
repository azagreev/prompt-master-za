#!/usr/bin/env node
'use strict';

// v1.52.0 — prove that the wave-D decision tests bite.
//
// Sibling of v143-prove-assertions-bite.js and written for the same reason:
// this repository has shipped four releases whose gate was green while the
// defect the gate was supposed to catch sat in the tree. A test that has never
// been observed failing is a claim, not a check.
//
// One difference from v143: that harness mutates the working tree and restores
// it afterwards, which has already cost this repo one corrupted registry when a
// run was killed mid-mutation. This one never writes inside the repository.
// It copies the tree once into an OS temp directory, mutates the copy, and runs
// the checks from the copy — the scripts resolve their repo root from
// __dirname, so a copied scripts/ directory reads the copied tree. The two
// decision-table mutations additionally address the mutated table through
// PM_DECISION_TABLE, the override tests/contract/decision-table.json was given
// for exactly this purpose.
//
// A mutation whose anchor is not found is a FAILURE, never a skip. v1.42 went
// "29/31 with two skipped" and the two skips were unmatched anchors — nothing
// was being tested and the line read like a rounding error.
//
// The matrix is one file across both waves. Every row of it declares the
// harness that proves its mutation, and this harness refuses to run unless every
// case below is claimed by exactly one row and every case a row claims exists
// here: a mutation with no traced test, and a traced test with no mutation, are
// both failures. The v151 harness holds the other half of the same partition.
//
//   node scripts/w1-harness/v152-prove-decision-tests-bite.js

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const SKILL = 'plugins/prompt-master/skills/prompt-master';
const TABLE = 'tests/contract/decision-table.json';
const RULES = `${SKILL}/references/rules/index.json`;

const MATRIX = 'tests/traceability/review-2026-09-06.json';

const CONTRACTS = 'scripts/test-contracts.js';
const RULES_CHECK = 'scripts/validate-rules.js';
const TABLE_CHECK = 'scripts/test-decision-table.js';
const GOLDEN_CHECK = 'scripts/test-golden-regex.js';
const FIXTURES = 'tests/golden/offline-fixtures.json';

// Directories that are either enormous, generated, or irrelevant to the checks.
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', '.idea', '.vs']);

// ---------------------------------------------------------------------------
// Mutations. `find`/`replace` are literal and must match exactly once unless
// `all` is set; `editJson` mutates a parsed JSON file and must throw when the
// thing it wants to mutate is gone.
// ---------------------------------------------------------------------------
const MUTATIONS = [
  {
    id: 'T-07',
    name: 'the precedence bullet goes back to an absolute "only the top tier survives"',
    file: `${SKILL}/SKILL.md`,
    find: 'the top tier — security, approval, credentials, trust boundary — and a hard incompatibility (next rule) outrank an explicit user instruction; below them the instruction wins.',
    replace: 'only the top tier — security, approval, credentials, trust boundary — survives an explicit user instruction to the contrary; below it the instruction wins.',
    run: CONTRACTS,
    expect: ['[T-07][F03][RC-2]'],
  },
  {
    id: 'T-08a',
    name: 'Template M loses the consequence-boundary sentence, so its reviewer ban is absolute again',
    file: `${SKILL}/references/templates.md`,
    find: 'do not put a subagent on reviewing this same work. At a\nconsequence boundary — an irreversible, externally visible, or security-relevant\nchange — one independent correctness-only reviewer stays required.',
    replace: 'do not put a subagent on reviewing this same work.',
    run: CONTRACTS,
    expect: ['[T-08][F04][RC-2]'],
  },
  {
    id: 'T-08b',
    name: 'PM-061 loses the policy carve-out from its Do-not-apply clause',
    file: `${SKILL}/references/patterns/orchestration.md`,
    find: 'without shared mutable state, or an independent check at that consequence boundary — an irreversible, externally visible, or security-relevant change — is required by policy rather than by habit.',
    replace: 'without shared mutable state.',
    run: CONTRACTS,
    expect: ['[T-08][F04][RC-2]'],
  },
  {
    id: 'T-08c',
    name: 'the R-021 copy in coding-agents.md loses its transclusion markers',
    file: `${SKILL}/references/profiles/coding-agents.md`,
    find: '<!-- rule:R-021 -->A routine reviewer pass is not added on top of a self-verifying runnable check; an independent correctness-only reviewer stays required at a consequence boundary — an irreversible, externally visible, or security-relevant change, or any R6 work.<!-- /rule -->',
    replace: 'A routine reviewer pass is not added on top of a self-verifying runnable check; an independent correctness-only reviewer stays required at a consequence boundary — an irreversible, externally visible, or security-relevant change, or any R6 work.',
    run: RULES_CHECK,
    expect: ['R-021', 'restates the rule owned by references/agentic.md'],
  },
  {
    id: 'T-09',
    name: 'a golden fixture that must fail its scenario is marked as passing',
    file: FIXTURES,
    editJson: (doc) => {
      const fixture = (doc.fixtures || []).find((candidate) => candidate.id === 'reviewer-required-at-boundary'
        && candidate.name === 'reviewer present but the boundary that requires it is dropped');
      if (!fixture) throw new Error('the reviewer-boundary negative fixture is gone');
      if (fixture.expectedPass !== false) throw new Error('that fixture no longer expects a failing output');
      // The tag is the point: a red fixture has to name the review finding.
      if (fixture.review_tag !== '[F04][RC-2]') {
        throw new Error(`that fixture carries no [F04][RC-2] review tag (${JSON.stringify(fixture.review_tag)})`);
      }
      fixture.expectedPass = true;
    },
    run: GOLDEN_CHECK,
    expect: ['[F04][RC-2]', 'expected pass=true'],
  },
  {
    id: 'T-10',
    name: 'the review template goes back to "new Important findings only"',
    file: `${SKILL}/references/templates.md`,
    find: 'Convergence: on re-review, report what is still unresolved plus any new\nImportant regression; no new nits.',
    replace: 'Convergence: on re-review, report new Important findings only — no new nits.',
    run: CONTRACTS,
    expect: ['[T-10][F05][RC-2]'],
  },
  {
    id: 'T-11',
    name: 'the "### Codex" heading is renamed, so the host has no section any more',
    file: `${SKILL}/references/modes/context-files.md`,
    find: '### Codex\n',
    replace: '### OpenAI Codex CLI\n',
    run: CONTRACTS,
    expect: ['[T-11][F06][RC-4]'],
  },
  {
    id: 'G-05',
    name: 'the Codex section stops naming AGENTS.md while the description still promises it',
    file: `${SKILL}/references/modes/context-files.md`,
    find: '`AGENTS.md`, then any fallback names in `project_doc_fallback_filenames`',
    replace: 'the project document, then any fallback names in `project_doc_fallback_filenames`',
    run: CONTRACTS,
    expect: ['[G-05][F06][RC-4]'],
  },
  {
    id: 'T-12',
    name: 'row-0423 (R5, variants requested) emits a variant again and drops its suppression token',
    file: TABLE,
    editJson: (table) => {
      const row = (table.rows || []).find((candidate) => candidate.id === 'row-0423');
      if (!row) throw new Error('row-0423 is gone from the table');
      if (row.match.risk_tier !== 'R5') throw new Error(`row-0423 no longer pins risk_tier to R5 (${row.match.risk_tier})`);
      if (row.output.variants_emitted !== 0) throw new Error('row-0423 already emits variants; the fix it guards is gone');
      if (!row.output.tokens.includes('Variants suppressed:')) throw new Error('row-0423 no longer carries the suppression token');
      row.output.variants_emitted = 1;
      row.output.tokens = row.output.tokens.filter((token) => token !== 'Variants suppressed:');
    },
    run: TABLE_CHECK,
    useTableOverride: true,
    expect: ['FAIL T-12 [F08][RC-3]', 'INV-R56-NO-VARIANTS', 'row-0423'],
  },
  {
    id: 'T-13a',
    name: 'one scenario_rows entry reverts to a bare row-id string with no expected output',
    file: TABLE,
    editJson: (table) => {
      const entries = Object.entries(table.scenario_rows || {});
      const hit = entries.find(([, value]) => value && typeof value === 'object' && value.expected_output);
      if (!hit) throw new Error('no scenario_rows entry carries an expected_output to remove');
      table.scenario_rows[hit[0]] = hit[1].row;
    },
    run: TABLE_CHECK,
    useTableOverride: true,
    expect: ['T-13 [F08][RC-3]', 'lack expected_output'],
  },
  {
    id: 'T-13b',
    name: 'one scenario expected_output disagrees with the row it names',
    file: TABLE,
    editJson: (table) => {
      const entries = Object.entries(table.scenario_rows || {});
      const hit = entries.find(([, value]) => value && typeof value === 'object'
        && value.expected_output && value.expected_output.variants_emitted === 0);
      if (!hit) throw new Error('no scenario_rows entry with variants_emitted 0 to disagree with');
      hit[1].expected_output.variants_emitted = 3;
    },
    run: TABLE_CHECK,
    useTableOverride: true,
    expect: ['T-13 [F08][RC-3]', 'differ from the mapped row output'],
  },
  {
    id: 'G-04a',
    name: 'the core sentence an invariant cites is reworded and the invariant is not',
    file: `${SKILL}/SKILL.md`,
    find: 'That is the only suppression token.',
    replace: 'That is the sole suppression token.',
    run: TABLE_CHECK,
    expect: ['G-04 [F08][RC-3]', 'sentence not found in'],
  },
  {
    id: 'G-04b',
    name: 'question_budget.quote states a ceiling the core file never wrote',
    file: TABLE,
    editJson: (table) => {
      const budget = table.question_budget;
      if (!budget || typeof budget.quote !== 'string') throw new Error('question_budget.quote is gone');
      budget.quote = budget.quote.replace('at most 3 clarifying questions', 'at most 5 clarifying questions');
      if (budget.quote.includes('at most 3 clarifying questions')) {
        throw new Error('question_budget.quote no longer states the ceiling this mutation edits');
      }
    },
    run: TABLE_CHECK,
    useTableOverride: true,
    expect: ['question_budget.quote', 'not a verbatim substring'],
  },
  {
    id: 'G-03a',
    name: 'a registered rule is pasted into a second file without markers',
    file: `${SKILL}/references/templates.md`,
    find: '## Stop Conditions\n',
    replace: '## Stop Conditions\n\nHard incompatibility wins; a soft preference does not.\n',
    run: RULES_CHECK,
    expect: ['R-023', 'restates the rule owned by SKILL.md'],
  },
  {
    id: 'G-03b',
    name: 'an unregistered decision sentence is restated in a second file',
    file: `${SKILL}/references/templates.md`,
    find: '## Stop Conditions\n',
    replace: '## Stop Conditions\n\nUnder `no_visible_reasoning`, never ask the target to echo, transcribe,'
      + ' reproduce, or show its reasoning; for visible progress on long runs use a send-to-user tool.\n',
    run: RULES_CHECK,
    expect: ['ERROR: G-03 [F03][RC-2] unregistered near-copy'],
  },
  {
    id: 'G-03c',
    name: 'a known_shared_phrases exemption goes stale and stops matching anything',
    file: RULES,
    editJson: (registry) => {
      const list = registry.known_shared_phrases;
      if (!Array.isArray(list) || !list.length) throw new Error('known_shared_phrases is missing or empty');
      // Rewritten, not extended: extending an entry keeps its old shingles and
      // the exemption would still match.
      list[0].text = 'this exemption text never occurs anywhere in any runtime markdown file of this skill';
    },
    run: RULES_CHECK,
    expect: ['ERROR: G-03 [F03][RC-2]', 'matches no shared phrase any more'],
  },
];

// ---------------------------------------------------------------------------
// The matrix cross-check.
//
// The two harnesses of this repository partition one matrix
// (tests/traceability/review-2026-09-06.json): every row declares the harness
// that proves it. This is the half that keeps the partition honest from here —
// every case above must be claimed by exactly one row, and every case a row
// claims must exist above. Without it a case can be added that no test traces,
// or a row can name a mutation nobody runs, and both read as green.
// ---------------------------------------------------------------------------
function crossCheckMatrix() {
  const matrix = JSON.parse(fs.readFileSync(path.join(ROOT, MATRIX), 'utf8'));
  const problems = [];

  const defined = new Map();
  for (const mutation of MUTATIONS) {
    if (defined.has(mutation.id)) problems.push(`case ${mutation.id} is defined twice in this harness`);
    defined.set(mutation.id, mutation);
  }

  const claimedBy = new Map();
  let rows = 0;
  for (const entry of matrix.entries) {
    if (entry.harness !== 'v152') continue;
    rows += 1;
    const cases = (entry.mutation && entry.mutation.cases) || [];
    if (!cases.length) problems.push(`${entry.test_id} declares harness v152 but names no case: it is traced by nothing`);
    for (const id of cases) {
      if (!claimedBy.has(id)) claimedBy.set(id, []);
      claimedBy.get(id).push(entry.test_id);
    }
  }

  for (const mutation of MUTATIONS) {
    const owners = claimedBy.get(mutation.id) || [];
    if (owners.length === 0) {
      problems.push(`case ${mutation.id} is named by no row of ${MATRIX}: a mutation with no traced test`);
    } else if (owners.length > 1) {
      problems.push(`case ${mutation.id} is claimed by ${owners.join(' and ')}; exactly one row must own it`);
    }
  }
  for (const [id, owners] of claimedBy) {
    if (!defined.has(id)) {
      problems.push(`${owners.join(' and ')} names case ${id}, which this harness does not define: a traced test with no mutation`);
    }
  }
  for (const mutation of MUTATIONS) {
    const owner = (claimedBy.get(mutation.id) || [])[0];
    const entry = matrix.entries.find((candidate) => candidate.test_id === owner);
    if (!entry) continue;
    const allowed = [entry.file, ...(entry.also_runs || [])];
    if (!allowed.includes(mutation.run)) {
      problems.push(`case ${mutation.id} runs ${mutation.run}, which ${entry.test_id} declares neither as its file nor in also_runs`);
    }
  }
  return { problems, rows };
}

// ---------------------------------------------------------------------------
// Temp copy of the tree
// ---------------------------------------------------------------------------
function copyTree(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      copyTree(path.join(from, entry.name), path.join(to, entry.name));
    } else if (entry.isFile()) {
      fs.copyFileSync(path.join(from, entry.name), path.join(to, entry.name));
    }
  }
}

function runCheck(sandbox, script, extraEnv = {}) {
  const result = spawnSync(process.execPath, [path.join(sandbox, script)], {
    cwd: sandbox,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, ...extraEnv },
  });
  return {
    status: result.status,
    output: `${result.stdout || ''}${result.stderr || ''}`,
  };
}

// Exported so scripts/test-traceability.js can check the matrix against the real
// case list rather than a second copy of it. Required as a module this file
// defines its cases and stops; run directly it proves them.
module.exports = { MUTATIONS };
if (require.main !== module) return;

const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-v152-bite-'));
process.on('exit', () => {
  try { fs.rmSync(sandbox, { recursive: true, force: true }); } catch { /* leaving a temp dir is not a failure */ }
});
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) {
  process.on(signal, () => { process.exit(130); });
}

const cross = crossCheckMatrix();
if (cross.problems.length) {
  console.log(`CROSS-CHECK FAIL ${MATRIX}`);
  for (const problem of cross.problems) console.log(`    ${problem}`);
} else {
  console.log(`cross-check OK: ${cross.rows} matrix row(s) delegate all ${MUTATIONS.length} case(s) of this harness, each to exactly one row`);
}

const copyStart = Date.now();
copyTree(ROOT, sandbox);
console.log(`sandbox: a copy of the tree in ${((Date.now() - copyStart) / 1000).toFixed(2)}s (the repository is never written to)\n`);

// ---------------------------------------------------------------------------
// Baseline: every check the mutations use must pass on the UNMUTATED copy.
// Without this, "the mutation failed the check" says nothing — the check might
// have been failing all along.
// ---------------------------------------------------------------------------
let baselineFailures = 0;
for (const script of [...new Set(MUTATIONS.map((mutation) => mutation.run))].sort()) {
  const started = Date.now();
  const { status, output } = runCheck(sandbox, script);
  const seconds = ((Date.now() - started) / 1000).toFixed(2);
  if (status === 0) {
    console.log(`BASELINE OK   ${script} (${seconds}s)`);
  } else {
    baselineFailures += 1;
    console.log(`BASELINE FAIL ${script} (${seconds}s) — the unmutated copy does not pass, so nothing below proves anything`);
    console.log(output.split('\n').filter((line) => /^(FAIL|ERROR)/.test(line)).slice(0, 5).map((line) => `    ${line}`).join('\n'));
  }
}
console.log('');

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------
let bit = 0;
let notApplied = 0;

for (const mutation of MUTATIONS) {
  const target = path.join(sandbox, mutation.file);
  const original = fs.readFileSync(target, 'utf8');
  const started = Date.now();
  let applied = false;
  let problem = '';

  try {
    if (mutation.editJson) {
      const parsed = JSON.parse(original);
      mutation.editJson(parsed);
      fs.writeFileSync(target, `${JSON.stringify(parsed, null, 2)}\n`);
      applied = true;
    } else {
      const occurrences = original.split(mutation.find).length - 1;
      if (occurrences === 0) problem = 'anchor not found';
      else if (occurrences > 1 && !mutation.all) problem = `anchor matches ${occurrences} times; it must be unique`;
      else {
        fs.writeFileSync(target, original.split(mutation.find).join(mutation.replace));
        applied = true;
      }
    }
  } catch (error) {
    problem = error.message;
  }

  if (!applied) {
    // Not a skip. An anchor that no longer matches means this assertion is
    // untested, and an untested assertion is exactly what this harness exists
    // to refuse to report as a pass.
    notApplied += 1;
    const seconds = ((Date.now() - started) / 1000).toFixed(2);
    console.log(`NOT APPLIED   ${mutation.id.padEnd(6)} ${mutation.name} (${seconds}s)`);
    console.log(`    ${mutation.file}: ${problem} — this assertion was NOT proven`);
    fs.writeFileSync(target, original);
    continue;
  }

  const extraEnv = mutation.useTableOverride ? { PM_DECISION_TABLE: target } : {};
  const { status, output } = runCheck(sandbox, mutation.run, extraEnv);
  fs.writeFileSync(target, original);
  const seconds = ((Date.now() - started) / 1000).toFixed(2);

  const missing = mutation.expect.filter((needle) => !output.includes(needle));
  const matched = status !== 0 && missing.length === 0;
  if (matched) bit += 1;
  console.log(`${(matched ? 'BITES' : 'DID NOT BITE').padEnd(13)} ${mutation.id.padEnd(6)} ${mutation.name} (${seconds}s)`);
  if (!matched) {
    console.log(`    ran ${mutation.run}, exit ${status}`);
    if (status === 0) console.log('    the check passed — the defect went unnoticed');
    for (const needle of missing) console.log(`    expected in the output: ${needle}`);
    const failures = output.split('\n').filter((line) => /^(FAIL|ERROR|WARN)/.test(line)).slice(0, 6);
    if (failures.length) console.log(failures.map((line) => `    got: ${line}`).join('\n'));
  }
}

// ---------------------------------------------------------------------------
// Verdict
// ---------------------------------------------------------------------------
console.log(`\n${bit}/${MUTATIONS.length} mutations were caught${notApplied ? ` (${notApplied} never applied)` : ''}`);
if (notApplied) {
  console.error(`${notApplied} mutation(s) never applied — an unmatched anchor tests nothing`);
}
if (baselineFailures) {
  console.error(`${baselineFailures} check(s) failed on the unmutated copy — fix the tree before reading the mutation results`);
}
if (cross.problems.length) {
  console.error(`the matrix cross-check found ${cross.problems.length} problem(s) — a case with no traced test, or a test with no case`);
}
if (bit !== MUTATIONS.length || notApplied || baselineFailures || cross.problems.length) process.exitCode = 1;
