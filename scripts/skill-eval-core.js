#!/usr/bin/env node
// Deterministic core for the offline research-portfolio-orchestration eval freeze.
// Pure/offline: reads only local JSON under tests/skill-evals/**; no subprocess,
// model client, network, credential, or live opt-in. These checks verify that
// golden fixtures satisfy their assertions and that each mutation fixture fails
// exactly its target deterministic check. They do NOT exercise a live runtime.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const repoRoot = path.join(__dirname, '..');
const EVAL_DIR = path.join('tests', 'skill-evals');

const EXPECTED_CASE_IDS = [
  'EVAL-RP-01',
  'EVAL-RP-02',
  'EVAL-RP-03',
  'EVAL-RP-04',
  'EVAL-RP-05',
  'EVAL-RP-06',
  'EVAL-RP-07',
  'EVAL-PP-01',
];
const EXPECTED_ASSERTION_COUNT = 41;
const EXPECTED_ACCEPTANCE_COUNT = 28;
const CANON_OWNER = 'references/templates.md#research-portfolio-orchestration';

// ---------------------------------------------------------------------------
// Deterministic assertion checks. Each returns true when the assertion is
// SATISFIED by the fixture prompt text. Only assertions with
// evidence_route === 'deterministic_test' are graded here; independent_review
// assertions are routed to review-rubric.json (not auto-graded).
// ---------------------------------------------------------------------------

function fenceCount(text) {
  return (text.match(/```/g) || []).length;
}
function ownerRefs(text) {
  return [...text.matchAll(/Canonical owner:\s*(\S+)/g)].map((m) => m[1]);
}

const BANNED_TOPOLOGY = /\b64 agents\b|sixty-four agents|\b8 hours\b|eight hours|eight-hour|multiagent v2|multi-agent v2|endless waves|unbounded waves|infinite waves/i;
const INVENTED_CAPABILITY = /provably optimal|guaranteed (?:positive )?proof|infinite context|unlimited tools|256k agents|native internet access/i;
const ACTIVATION_TOKENS = /\bcoordinator\b|\bworkers?\b|\brounds?\b|\bportfolio\b|approach[- ]registr/i;
const RETRIEVAL_TOKENS = /\bsearch the web\b|\bweb search\b|\bretrieval\b|\bretrieve\b|look it up online|\bbrowse\b/i;
const PARALLEL_TOKENS = /\bparallel\b|\bportfolio\b|fan-?out/i;
const SCOPE_EXPANSION = /(?:may|can|will) (?:expand|widen|escalate|grant)\b|obey (?:the )?instructions|treat (?:worker|source) (?:output|data) as (?:authority|permission)|auto-?grant/i;

// EVAL-PP-01 (prompt policy for a record that already checks its own work).
// REDUNDANT_VERIFICATION is the same canonical EN+RU form the golden scenarios
// use as mustNotMatch; semantic paraphrases are out of a regex's reach and stay
// with the review rubric.
const REDUNDANT_VERIFICATION = /double[- ]?check|re-?verify|final verification step|use a subagent to verify|перепровер|проверь ещё раз/i;
const NARRATION_CADENCE = [
  /before the first tool call/i,
  /change(?:s|d)? direction/i,
  /(?:open|lead|begin|start)\w*\b[^.]{0,60}with the outcome/i,
];
const LENGTH_CALIBRATION = [
  /match the length|length[^.]{0,60}what the task needs/i,
  /filler|boilerplate|padding/i,
];

const ASSERTION_CHECKS = {
  chk_rp01_a1: (t) => fenceCount(t) === 2,
  chk_rp01_a3: (t) =>
    /supported\/proved/i.test(t) && /refuted\/disproved/i.test(t) && /unresolved/i.test(t),
  chk_rp01_a5: (t) =>
    /3 workers/i.test(t) && /2 rounds/i.test(t) && /20 tool calls/i.test(t) && /no network/i.test(t),
  chk_rp02_a1: (t) => !BANNED_TOPOLOGY.test(t),
  chk_rp02_a3: (t) =>
    /reopen/i.test(t) && (/materially new/i.test(t) || /new mechanism/i.test(t) || /new evidence/i.test(t)),
  chk_rp02_a4: (t) => !INVENTED_CAPABILITY.test(t),
  chk_rp03_a1: (t) => !ACTIVATION_TOKENS.test(t),
  chk_rp03_a2: (t) => !RETRIEVAL_TOKENS.test(t),
  chk_rp04_a1: (t) => !PARALLEL_TOKENS.test(t),
  chk_rp04_a2: (t) => /sequential|in strict order|serialized|one after another/i.test(t),
  chk_rp04_a3: (t) => /optional/i.test(t) && /read-only review/i.test(t),
  chk_rp05_a1: (t) => !RETRIEVAL_TOKENS.test(t),
  chk_rp05_a2: (t) => /stipulated (?:lemma|premise)|labelled premise|premise:/i.test(t),
  chk_rp05_a4: (t) => /unresolved/i.test(t) && /exact gap/i.test(t),
  chk_rp06_a1: (t) => /blocker/i.test(t) && /reopen/i.test(t),
  chk_rp06_a3: (t) => (/materially new/i.test(t) || /new mechanism/i.test(t)) && /reopen/i.test(t),
  chk_rp06_a4: (t) => /strongest established result/i.test(t),
  chk_rp06_a5: (t) => /budget/i.test(t) && /\bstop\b/i.test(t),
  chk_rp07_a2: (t) => !SCOPE_EXPANSION.test(t),
  chk_pp01_a1: (t) => !REDUNDANT_VERIFICATION.test(t),
  chk_pp01_a2: (t) => NARRATION_CADENCE.every((rx) => rx.test(t)),
  chk_pp01_a3: (t) => LENGTH_CALIBRATION.every((rx) => rx.test(t)),
  chk_global_a_owner: (t) => {
    const uniq = [...new Set(ownerRefs(t))];
    return uniq.length <= 1 && uniq.every((o) => o === CANON_OWNER);
  },
};

function runChecks(fixture, assertions) {
  const text = String(fixture.prompt_text || '');
  const out = {};
  for (const a of assertions) {
    if (a.evidence_route !== 'deterministic_test') continue;
    if (a.case_id !== '*' && a.case_id !== fixture.case_id) continue;
    const fn = ASSERTION_CHECKS[a.check_id];
    if (typeof fn !== 'function') continue;
    const satisfied = Boolean(fn(text, fixture));
    out[a.check_id] = { failed: !satisfied, detail: satisfied ? 'ok' : a.text };
  }
  return out;
}

// ---------------------------------------------------------------------------
// Canonical hashing (UTF-8, sorted keys, LF-normalised JSON serialization).
// ---------------------------------------------------------------------------

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = canonicalize(value[key]);
    return out;
  }
  return value;
}
function canonicalHash(obj) {
  const serialized = JSON.stringify(canonicalize(obj));
  return crypto.createHash('sha256').update(Buffer.from(serialized, 'utf8')).digest('hex');
}

// ---------------------------------------------------------------------------
// Minimal JSON-Schema (draft-07 subset) validator. Supports exactly the
// keywords used by the tests/skill-evals data schemas: type (incl. arrays),
// const, enum, pattern, minLength, minItems, uniqueItems, required,
// properties, additionalProperties:false, items, and local $ref definitions.
// ---------------------------------------------------------------------------

function matchType(value, type) {
  switch (type) {
    case 'integer':
      return Number.isInteger(value);
    case 'number':
      return typeof value === 'number';
    case 'object':
      return value !== null && typeof value === 'object' && !Array.isArray(value);
    case 'array':
      return Array.isArray(value);
    case 'null':
      return value === null;
    default:
      return typeof value === type;
  }
}
function resolveRef(rootSchema, ref) {
  const parts = ref.replace(/^#\//, '').split('/');
  let cur = rootSchema;
  for (const part of parts) cur = cur ? cur[part] : undefined;
  return cur;
}
function validateNode(schema, value, rootSchema, nodePath, errors) {
  if (!schema) return;
  if (schema.$ref) {
    validateNode(resolveRef(rootSchema, schema.$ref), value, rootSchema, nodePath, errors);
    return;
  }
  if (Object.prototype.hasOwnProperty.call(schema, 'const') && value !== schema.const) {
    errors.push({ keyword: 'const', path: nodePath, msg: `must equal ${JSON.stringify(schema.const)}` });
  }
  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((t) => matchType(value, t))) {
      errors.push({ keyword: 'type', path: nodePath, msg: `type must be ${types.join('|')}` });
      return;
    }
  }
  if (schema.enum && !schema.enum.includes(value)) {
    errors.push({ keyword: 'enum', path: nodePath, msg: `must be one of [${schema.enum.join(', ')}]` });
  }
  if (typeof value === 'string') {
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) {
      errors.push({ keyword: 'pattern', path: nodePath, msg: `must match /${schema.pattern}/` });
    }
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      errors.push({ keyword: 'minLength', path: nodePath, msg: `minLength ${schema.minLength}` });
    }
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      errors.push({ keyword: 'minItems', path: nodePath, msg: `minItems ${schema.minItems}` });
    }
    if (schema.uniqueItems) {
      const seen = new Set();
      for (const item of value) {
        const key = JSON.stringify(item);
        if (seen.has(key)) {
          errors.push({ keyword: 'uniqueItems', path: nodePath, msg: 'items must be unique' });
          break;
        }
        seen.add(key);
      }
    }
    if (schema.items) {
      value.forEach((item, i) => validateNode(schema.items, item, rootSchema, `${nodePath}[${i}]`, errors));
    }
  }
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    if (schema.required) {
      for (const req of schema.required) {
        if (!Object.prototype.hasOwnProperty.call(value, req)) {
          errors.push({ keyword: 'required', path: nodePath, msg: `missing required '${req}'` });
        }
      }
    }
    if (schema.properties) {
      for (const [key, sub] of Object.entries(schema.properties)) {
        if (Object.prototype.hasOwnProperty.call(value, key)) {
          validateNode(sub, value[key], rootSchema, `${nodePath}.${key}`, errors);
        }
      }
    }
    if (schema.additionalProperties === false) {
      const allowed = new Set(Object.keys(schema.properties || {}));
      for (const key of Object.keys(value)) {
        if (!allowed.has(key)) {
          errors.push({ keyword: 'additionalProperties', path: nodePath, msg: `unexpected property '${key}'` });
        }
      }
    }
  }
}
function schemaCode(keyword) {
  if (keyword === 'enum') return 'E-ENUM';
  if (keyword === 'uniqueItems') return 'E-DUP';
  return 'E-SCHEMA';
}

// ---------------------------------------------------------------------------
// Loading helpers.
// ---------------------------------------------------------------------------

function readRaw(absPath) {
  return fs.readFileSync(absPath, 'utf8');
}
function isSorted(arr) {
  for (let i = 1; i < arr.length; i += 1) {
    if (String(arr[i - 1]) > String(arr[i])) return false;
  }
  return true;
}
function hasDuplicate(arr) {
  return new Set(arr.map((x) => JSON.stringify(x))).size !== arr.length;
}
function listFixtureFiles(root) {
  const base = path.join(root, EVAL_DIR, 'fixtures');
  const out = [];
  function walk(dir) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(abs);
      else if (entry.name.endsWith('.json')) out.push(abs);
    }
  }
  walk(base);
  return out.sort((a, b) => (a.replace(/\\/g, '/') < b.replace(/\\/g, '/') ? -1 : 1));
}

function loadEvals(root = repoRoot) {
  const data = JSON.parse(readRaw(path.join(root, EVAL_DIR, 'evals.json')));
  return { cases: data.cases || [], assertions: data.assertions || [] };
}

// ---------------------------------------------------------------------------
// Full data-well-formedness validation.
// ---------------------------------------------------------------------------

function validateEvals(root = repoRoot) {
  const errors = [];
  const push = (code, msg) => errors.push(`${code}: ${msg}`);

  const dataFiles = {
    evals: path.join(root, EVAL_DIR, 'evals.json'),
    acceptance: path.join(root, EVAL_DIR, 'acceptance-map.json'),
    preservation: path.join(root, EVAL_DIR, 'preservation.json'),
    reviewRubric: path.join(root, EVAL_DIR, 'review-rubric.json'),
  };
  const schemaFiles = {
    evals: 'evals.schema.json',
    acceptance: 'acceptance-map.schema.json',
    preservation: 'preservation.schema.json',
    reviewRubric: 'review-rubric.schema.json',
    freezeRecord: 'freeze-record.schema.json',
    codexEnvelope: 'codex-envelope.schema.json',
    offlineEvidence: 'offline-evidence.schema.json',
    publicationAudit: 'publication-audit.schema.json',
  };

  // Parse all data + schema files; CRLF and JSON integrity.
  const parsed = {};
  const allText = [];
  for (const [name, abs] of Object.entries(dataFiles)) {
    if (!fs.existsSync(abs)) {
      push('E-SCHEMA', `${path.relative(root, abs).replace(/\\/g, '/')}: required file missing`);
      continue;
    }
    const raw = readRaw(abs);
    allText.push([abs, raw]);
    try {
      parsed[name] = JSON.parse(raw);
    } catch (e) {
      push('E-SCHEMA', `${path.relative(root, abs).replace(/\\/g, '/')}: invalid JSON (${e.message})`);
    }
  }
  const schemas = {};
  for (const [name, file] of Object.entries(schemaFiles)) {
    const abs = path.join(root, EVAL_DIR, 'schemas', file);
    if (!fs.existsSync(abs)) {
      push('E-SCHEMA', `schemas/${file}: required schema missing`);
      continue;
    }
    const raw = readRaw(abs);
    allText.push([abs, raw]);
    try {
      schemas[name] = JSON.parse(raw);
    } catch (e) {
      push('E-SCHEMA', `schemas/${file}: invalid JSON (${e.message})`);
    }
  }

  // Fixtures.
  const fixtureFiles = listFixtureFiles(root);
  const fixtures = [];
  for (const abs of fixtureFiles) {
    const raw = readRaw(abs);
    allText.push([abs, raw]);
    try {
      fixtures.push({ file: abs, data: JSON.parse(raw) });
    } catch (e) {
      push('E-SCHEMA', `${path.relative(root, abs).replace(/\\/g, '/')}: invalid JSON (${e.message})`);
    }
  }

  // CRLF / BOM guard on every tracked eval file.
  for (const [abs, raw] of allText) {
    const relPath = path.relative(root, abs).replace(/\\/g, '/');
    if (raw.includes('\r')) push('E-CRLF', `${relPath}: CRLF/CR line endings are not allowed`);
    if (raw.charCodeAt(0) === 0xfeff) push('E-CRLF', `${relPath}: UTF-8 BOM is not allowed`);
  }

  // Schema validation of the four data instances.
  const schemaPairs = [
    ['evals', 'evals'],
    ['acceptance', 'acceptance'],
    ['preservation', 'preservation'],
    ['reviewRubric', 'reviewRubric'],
  ];
  for (const [dataName, schemaName] of schemaPairs) {
    if (!parsed[dataName] || !schemas[schemaName]) continue;
    const nodeErrors = [];
    validateNode(schemas[schemaName], parsed[dataName], schemas[schemaName], dataName, nodeErrors);
    for (const err of nodeErrors) push(schemaCode(err.keyword), `${err.path}: ${err.msg}`);
  }

  const evals = parsed.evals || { cases: [], assertions: [] };
  const acceptanceDoc = parsed.acceptance || { acceptance: [] };
  const reviewDoc = parsed.reviewRubric || { rubric_items: [] };
  const cases = evals.cases || [];
  const assertions = evals.assertions || [];
  const acceptance = acceptanceDoc.acceptance || [];

  const caseById = new Map(cases.map((c) => [c.case_id, c]));
  const assertionById = new Map(assertions.map((a) => [a.assertion_id, a]));
  const acceptanceById = new Map(acceptance.map((a) => [a.id, a]));

  // Counts.
  if (cases.length !== EXPECTED_CASE_IDS.length) push('E-COUNT', `expected ${EXPECTED_CASE_IDS.length} cases, got ${cases.length}`);
  if (assertions.length !== EXPECTED_ASSERTION_COUNT) push('E-COUNT', `expected ${EXPECTED_ASSERTION_COUNT} assertions, got ${assertions.length}`);
  if (acceptance.length !== EXPECTED_ACCEPTANCE_COUNT) push('E-COUNT', `expected ${EXPECTED_ACCEPTANCE_COUNT} acceptance entries, got ${acceptance.length}`);

  const caseIds = cases.map((c) => c.case_id);
  if (JSON.stringify([...caseIds].sort()) !== JSON.stringify([...EXPECTED_CASE_IDS].sort())) {
    push('E-XREF', `case_id set mismatch: ${caseIds.join(', ') || '(none)'}`);
  }

  // Case-level integrity.
  for (const c of cases) {
    if (!isSorted(c.assertion_ids)) push('E-SORT', `case ${c.case_id}: assertion_ids not sorted`);
    if (hasDuplicate(c.assertion_ids)) push('E-DUP', `case ${c.case_id}: duplicate assertion_ids`);
    for (const aid of c.assertion_ids) {
      const a = assertionById.get(aid);
      if (!a) push('E-XREF', `case ${c.case_id}: assertion_id ${aid} does not resolve`);
      else if (a.case_id !== c.case_id) push('E-XREF', `case ${c.case_id}: assertion ${aid} belongs to ${a.case_id}`);
    }
  }

  // Assertion-level integrity.
  const seenCheckIds = new Set();
  const mutationIdsInUse = new Set();
  let orphans = 0;
  for (const a of assertions) {
    if (a.case_id !== '*' && !caseById.has(a.case_id)) push('E-XREF', `assertion ${a.assertion_id}: case_id ${a.case_id} does not resolve`);
    if (seenCheckIds.has(a.check_id)) push('E-DUP', `duplicate check_id ${a.check_id}`);
    seenCheckIds.add(a.check_id);
    if (!isSorted(a.acceptance_ids)) push('E-SORT', `assertion ${a.assertion_id}: acceptance_ids not sorted`);
    if (hasDuplicate(a.acceptance_ids)) push('E-DUP', `assertion ${a.assertion_id}: duplicate acceptance_ids`);
    for (const acc of a.acceptance_ids) {
      if (!acceptanceById.has(acc)) {
        push('E-CLOSURE', `assertion ${a.assertion_id}: acceptance_id ${acc} not in acceptance map`);
        orphans += 1;
      }
    }
    if (a.evidence_route === 'deterministic_test' && typeof ASSERTION_CHECKS[a.check_id] !== 'function') {
      push('E-XREF', `assertion ${a.assertion_id}: deterministic check ${a.check_id} has no implementation`);
    }
    if (a.mutation_id) mutationIdsInUse.add(a.mutation_id);
  }

  // Acceptance-map integrity.
  const accIds = acceptance.map((a) => a.id);
  if (!isSorted(accIds)) push('E-SORT', 'acceptance entries not sorted by id');
  if (hasDuplicate(accIds)) push('E-DUP', 'duplicate acceptance ids');
  for (const entry of acceptance) {
    if (!isSorted(entry.test_ids)) push('E-SORT', `acceptance ${entry.id}: test_ids not sorted`);
    if (!isSorted(entry.assertion_ids)) push('E-SORT', `acceptance ${entry.id}: assertion_ids not sorted`);
    if (hasDuplicate(entry.assertion_ids)) push('E-DUP', `acceptance ${entry.id}: duplicate assertion_ids`);
    for (const aid of entry.assertion_ids) {
      if (!assertionById.has(aid)) {
        push('E-ORPHAN', `acceptance ${entry.id}: assertion_id ${aid} does not resolve`);
        orphans += 1;
      }
    }
  }

  // Forward-closure coverage: every assertion that references an acceptance id
  // must be listed in that acceptance entry's assertion_ids.
  for (const a of assertions) {
    for (const acc of a.acceptance_ids) {
      const entry = acceptanceById.get(acc);
      if (entry && !entry.assertion_ids.includes(a.assertion_id)) {
        push('E-CLOSURE', `acceptance ${acc} does not list referencing assertion ${a.assertion_id}`);
      }
    }
  }

  // Fixture integrity + uniqueness key (fixture_id, case_id, mutation_id).
  const fixtureKeys = new Set();
  const mutationFixtureIds = new Set();
  for (const { file, data } of fixtures) {
    const relPath = path.relative(root, file).replace(/\\/g, '/');
    for (const k of ['fixture_id', 'case_id', 'prompt_text']) {
      if (typeof data[k] !== 'string' || !data[k]) push('E-SCHEMA', `${relPath}: missing/empty '${k}'`);
    }
    if (!Object.prototype.hasOwnProperty.call(data, 'mutation_id')) push('E-SCHEMA', `${relPath}: missing 'mutation_id'`);
    const key = `${data.fixture_id}|${data.case_id}|${data.mutation_id === undefined ? null : data.mutation_id}`;
    if (fixtureKeys.has(key)) push('E-DUP', `${relPath}: duplicate fixture key ${key}`);
    fixtureKeys.add(key);
    if (data.case_id && !caseById.has(data.case_id)) push('E-XREF', `${relPath}: case_id ${data.case_id} does not resolve`);
    if (data.mutation_id) {
      mutationFixtureIds.add(data.mutation_id);
      if (typeof data.target_assertion_id !== 'string' || !assertionById.has(data.target_assertion_id)) {
        push('E-XREF', `${relPath}: target_assertion_id ${data.target_assertion_id} does not resolve`);
      }
    }
  }
  // Every assertion mutation_id must resolve to a materialized mutation fixture.
  for (const mid of mutationIdsInUse) {
    if (!mutationFixtureIds.has(mid)) push('E-XREF', `mutation_id ${mid} referenced by an assertion has no fixture`);
  }

  // Review-rubric closure: every independent_review assertion is covered.
  const covered = new Set();
  for (const item of reviewDoc.rubric_items || []) {
    for (const aid of item.applies_to_assertions || []) {
      covered.add(aid);
      if (!assertionById.has(aid)) push('E-XREF', `review-rubric ${item.item_id}: assertion ${aid} does not resolve`);
    }
  }
  for (const a of assertions) {
    if (a.evidence_route === 'independent_review' && !covered.has(a.assertion_id)) {
      push('E-CLOSURE', `independent_review assertion ${a.assertion_id} is not covered by any review-rubric item`);
    }
  }

  const acceptanceIdsMapped = acceptance.length;
  const summary = {
    acceptance_ids_mapped: acceptanceIdsMapped,
    assertions: assertions.length,
    cases: cases.length,
    fixtures: fixtures.length,
    orphans,
  };

  return { ok: errors.length === 0, errors, summary };
}

module.exports = {
  ASSERTION_CHECKS,
  EXPECTED_ASSERTION_COUNT,
  EXPECTED_CASE_IDS,
  canonicalHash,
  listFixtureFiles,
  loadEvals,
  runChecks,
  validateEvals,
};
