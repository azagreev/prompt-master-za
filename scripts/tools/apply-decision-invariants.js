#!/usr/bin/env node
// Reproducible row-regeneration transform for tests/contract/decision-table.json
// [F08][RC-3] — see docs/PLAN_review-fixes_2026-09-06.md §4.1, decision Q3.
//
// scripts/test-decision-table.js (D2, not edited here) proved by exhaustive
// enumeration that 128 rows of 546 are, at some point in the domain, the
// WINNING row for an R5/R6 input while emitting nonzero variants — violating
// tests/contract/decision-invariants.js's INV-R56-NO-VARIANTS — and that 32
// of those are also winners for an explicit variants_requested=2 or 3 input
// while emitting a fixed 3 — violating INV-VARIANTS-REQUESTED. This script
// is the mechanical fix. It never mutates a row's `match` in place and never
// deletes a row; the two things it can do are (a) correct the `output`/`why`
// of a row that already commits its match to a single risk tier, or (b) add
// a new row. Whichever it does, on a second run every fix and every addition
// is already present, so it does nothing — trivially idempotent.
//
// WHY "128 wildcard-risk_tier rows" IS THE WRONG MODEL (a dead end this
// script's design tried and rejected — kept here because a future reader
// will reach for it too): the 128 violating rows split into two shapes that
// need two different fixes.
//
//   Shape 1 — 96 rows ALREADY commit `match.risk_tier` to the literal 'R5'
//   (never 'R6' — every R6-pinned row in the table already suppresses
//   correctly). Naively "splitting" these — adding a new row pinned to R5 —
//   would duplicate a match key that already exists, which is exactly the
//   consistency violation the table's own checker exists to catch (two rows,
//   identical match, different output — verified against decision-table.json
//   pre-transform: every one of these 96 already has an exact-match R6
//   sibling with correct output, e.g. row-0423 pins R5 wrongly next to
//   row-0419 which pins R6 correctly with all other fields identical). The
//   only correct fix for Shape 1 is to overwrite THAT row's own `output`.
//
//   Shape 2 — 32 rows wildcard `risk_tier` (the PM-056 taste branch, emits 3
//   unconditionally) and have NO existing R5/R6-pinned sibling at all. These
//   are genuine gaps: adding two new rows (risk_tier pinned to R5, to R6) is
//   the only way to cover the input space the wildcard incorrectly wins
//   today.
//
// Telling the two apart is the same operation either way: does a row with
// this EXACT match (every field, including the tier) already exist? The
// rules below ask that question through one shared helper
// (`ensureSuppressed`) instead of assuming the answer from `match.risk_tier`
// alone, so the transform stays correct even if the table's authoring style
// changes (a future violator that already pins its tier gets corrected in
// place; one that wildcards it gets a new row; nothing has to know in
// advance which shape it will meet).
//
// THE TWO RULES:
//
//   Rule A (risk suppression): a row whose output emits nonzero
//   `variants_emitted` while its match still PERMITS an R5 or R6 input
//   (risk_tier wildcarded, or pinned to R5, or pinned to R6) cannot be
//   correct there (SKILL.md:24 "or R5/R6 work ... state `Variants
//   suppressed:` ..."; :27 "High-risk suppression above wins."). For each
//   permitted tier, `ensureSuppressed` either fixes the exact-match row's
//   output in place (Shape 1) or adds one (Shape 2) — never both, and never
//   a duplicate.
//
//   Rule B (variant-count correction): a row whose match wildcards
//   `variants_requested` cannot be correct for an explicit N=2 or N=3
//   request unless its fixed output already equals that N (SKILL.md:27
//   "requested N=2 means exactly Variant A/B; N=3 means exactly A/B/C"). Not
//   applicable when `hard_incompatibility` is pinned true (the invariant is
//   silent there — precedence, SKILL.md:16), nor when `risk_tier` is already
//   pinned to R5/R6 (Rule A already forces 0 for every N there). For each N
//   in {2, 3} where the row's current output does not already equal N,
//   `ensureSuppressed`'s sibling `ensureCount` fixes an exact-match row in
//   place or adds one.
//
// THE CASCADE (why the loop runs to a fixed point instead of one pass): the
// 32 Shape-2 rows wildcard BOTH risk_tier and variants_requested. Round 1
// gives each one two new risk-pinned rows (Rule A) and one new
// variants_requested=2-pinned row (Rule B — N=3 needs nothing, the taste
// branch already emits 3). That N=2 row still wildcards risk_tier and now
// emits a nonzero 2, so round 2's Rule A fires on IT — adding the genuine
// R5-meets-N=2 and R6-meets-N=2 intersection rows, which round 3 finds
// nothing left to do with (both fields now pinned). Net for a Shape-2 row:
// 5 new rows (2 risk + 1 count + 2 intersection). Shape-1 rows add zero rows
// (in-place fixes only). 32*5 = 160 new rows, 546 -> 706. D2's traceability
// reference (decision-table.corrected.json) instead enumerated the full 7x4
// Cartesian product per wildcard-both row regardless of shape (546 -> 1,410)
// to prove the oracle is satisfiable at all; this script produces the
// smallest table that still makes every check pass.
//
// Usage:
//   node scripts/tools/apply-decision-invariants.js
//     [--table <path>] [--out <path>] [--report <path>] [--check]
//
//   --table   table to read (default tests/contract/decision-table.json)
//   --out     where to write the result (default: same as --table, in place)
//   --report  write a JSON summary (rows before/after, fixes/splits per
//             invariant, per-row list) to this path
//   --check   do not write anything; exit 1 if applying the transform would
//             change the table (i.e. prove idempotence without touching disk)

'use strict';

const fs = require('fs');
const path = require('path');

const repoRoot = path.join(__dirname, '..', '..');
const DEFAULT_TABLE = path.join(repoRoot, 'tests/contract/decision-table.json');
const INVARIANTS_PATH = path.join(repoRoot, 'tests/contract/decision-invariants.js');

// Pulled from the oracle itself (tests/contract/decision-invariants.js, not
// edited by this script) so the transform can never quietly drift from the
// canonical suppression wording it is trying to satisfy.
const { SUPPRESSION_TOKEN } = require(INVARIANTS_PATH);

const WILD = '*';
const VARIANT_CLAUSE_RE = /variant|taste|prototype/i;
const SUPPRESSION_LIKE = /^variants?\s+suppress/i;

function parseArgs(argv) {
  const args = { table: DEFAULT_TABLE, out: null, report: null, check: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--table') args.table = path.resolve(argv[(i += 1)]);
    else if (a === '--out') args.out = path.resolve(argv[(i += 1)]);
    else if (a === '--report') args.report = path.resolve(argv[(i += 1)]);
    else if (a === '--check') args.check = true;
    else throw new Error(`unknown argument: ${a}`);
  }
  if (!args.out) args.out = args.table;
  return args;
}

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function deepClone(x) {
  return JSON.parse(JSON.stringify(x));
}

// Splits `why` on ' / ', replaces the ONE clause matching `matcher` with
// `replacement` (appends if none match — defensive; every current violator
// has exactly one match, verified against the shipped table). Throws if more
// than one clause matches, since a silent pick would leave the "why" wrong
// for whichever clause it did not choose.
function replaceClause(why, matcher, replacement) {
  const clauses = why.split(' / ');
  let idx = -1;
  for (let i = 0; i < clauses.length; i += 1) {
    if (matcher(clauses[i])) {
      if (idx !== -1) {
        throw new Error(`why has more than one matching clause, cannot pick one: ${JSON.stringify(why)}`);
      }
      idx = i;
    }
  }
  if (idx === -1) clauses.push(replacement);
  else clauses[idx] = replacement;
  return clauses.join(' / ');
}

function riskSuppressedOutput(parentOutput) {
  const out = deepClone(parentOutput);
  out.variants_emitted = 0;
  const kept = (Array.isArray(out.tokens) ? out.tokens : []).filter((t) => !(typeof t === 'string' && SUPPRESSION_LIKE.test(t)));
  out.tokens = [SUPPRESSION_TOKEN, ...kept];
  return out;
}

function countOverrideOutput(parentOutput, n) {
  const out = deepClone(parentOutput);
  out.variants_emitted = n;
  return out;
}

const RISK_WHY = 'R5/R6 suppresses variants (SKILL.md:24/:27)';
function countWhy(n) {
  return `variants explicitly requested (N=${n}) — exactly ${n} emitted, not the taste default (SKILL.md:27)`;
}

// ---------------------------------------------------------------------
// The transform
// ---------------------------------------------------------------------
function applyTransform(table) {
  const fields = table.fields;
  const rows = table.rows.map(deepClone);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const order = rows.map((r) => r.id);
  // canonical match key -> row id, kept in sync as rows are added (never as
  // rows are fixed in place, since a fix never touches `match`).
  const matchKey = (m) => JSON.stringify(fields.map((f) => m[f]));
  const keyIndex = new Map(rows.map((r) => [matchKey(r.match), r.id]));
  // parent -> ordered list of child ids, for the final reviewable ordering
  // (each row's descendants are emitted right after it, not dumped at EOF).
  const childrenOf = new Map();

  const riskDone = new Set();
  const variantsDone = new Set();
  const log = { risk_fixed: [], risk_added: [], variants_fixed: [], variants_added: [] };

  function addChild(parentId, child) {
    if (byId.has(child.id)) return false; // idempotent: already present
    byId.set(child.id, child);
    order.push(child.id);
    keyIndex.set(matchKey(child.match), child.id);
    if (!childrenOf.has(parentId)) childrenOf.set(parentId, []);
    childrenOf.get(parentId).push(child.id);
    return true;
  }

  // Ensures a row with `targetMatch` has variants_emitted:0 and the
  // canonical suppression token. If an exact-match row already exists
  // (Shape 1 — some other row in the table already pins this exact tier),
  // its output/why are corrected in place when wrong, untouched when
  // already right. Otherwise a new row is added (Shape 2), derived from
  // `contextRow` (the row that revealed the gap).
  function ensureSuppressed(targetMatch, contextRow, logTag) {
    const key = matchKey(targetMatch);
    const existingId = keyIndex.get(key);
    if (existingId) {
      const existing = byId.get(existingId);
      if (existing.output.variants_emitted !== 0) {
        existing.output = riskSuppressedOutput(existing.output);
        existing.why = replaceClause(existing.why, (c) => VARIANT_CLAUSE_RE.test(c), RISK_WHY);
        log.risk_fixed.push({ id: existingId, via: logTag, reason: 'match already pinned this tier but emitted variants' });
        return true;
      }
      return false; // Shape 1, already correct — nothing to do
    }
    const childId = `${contextRow.id}-${targetMatch.risk_tier.toLowerCase()}`;
    const child = {
      id: childId,
      match: { ...targetMatch },
      output: riskSuppressedOutput(contextRow.output),
      why: replaceClause(contextRow.why, (c) => VARIANT_CLAUSE_RE.test(c), RISK_WHY),
    };
    const added = addChild(contextRow.id, child);
    if (added) log.risk_added.push({ parent: contextRow.id, child: childId, via: logTag });
    return added;
  }

  // Same idea for an explicit variants_requested = n.
  function ensureCount(targetMatch, contextRow, n, logTag) {
    const key = matchKey(targetMatch);
    const existingId = keyIndex.get(key);
    if (existingId) {
      const existing = byId.get(existingId);
      if (existing.output.variants_emitted !== n) {
        existing.output = countOverrideOutput(existing.output, n);
        existing.why = replaceClause(existing.why, (c) => VARIANT_CLAUSE_RE.test(c), countWhy(n));
        log.variants_fixed.push({ id: existingId, via: logTag, n, reason: 'match already pinned this N but emitted a different count' });
        return true;
      }
      return false;
    }
    const childId = `${contextRow.id}-n${n}`;
    const child = {
      id: childId,
      match: { ...targetMatch },
      output: countOverrideOutput(contextRow.output, n),
      why: replaceClause(contextRow.why, (c) => VARIANT_CLAUSE_RE.test(c), countWhy(n)),
    };
    const added = addChild(contextRow.id, child);
    if (added) log.variants_added.push({ parent: contextRow.id, child: childId, n, via: logTag });
    return added;
  }

  function tiersPermittedBy(riskTierMatchValue) {
    if (riskTierMatchValue === WILD) return ['R5', 'R6'];
    if (riskTierMatchValue === 'R5') return ['R5'];
    if (riskTierMatchValue === 'R6') return ['R6'];
    return [];
  }

  let changed = true;
  while (changed) {
    changed = false;
    for (const id of [...order]) {
      const row = byId.get(id);
      if (!row) continue;

      // Rule A: match permits an R5 and/or R6 input, output emits variants.
      if (!riskDone.has(id) && row.output.variants_emitted !== 0) {
        const tiers = tiersPermittedBy(row.match.risk_tier);
        if (tiers.length) {
          riskDone.add(id);
          for (const tier of tiers) {
            const targetMatch = { ...row.match, risk_tier: tier };
            if (ensureSuppressed(targetMatch, row, id)) changed = true;
          }
        }
      }

      // Rule B: variants_requested wildcarded, not already exempt via a
      // hard incompatibility or an already-R5/R6-pinned match (Rule A
      // covers those unconditionally for every N).
      const riskAlreadyHigh = row.match.risk_tier === 'R5' || row.match.risk_tier === 'R6';
      if (
        !variantsDone.has(id) &&
        row.match.variants_requested === WILD &&
        row.match.hard_incompatibility !== true &&
        !riskAlreadyHigh
      ) {
        variantsDone.add(id);
        for (const n of [2, 3]) {
          if (row.output.variants_emitted === n) continue; // already correct for this N — smallest split
          const targetMatch = { ...row.match, variants_requested: n };
          if (ensureCount(targetMatch, row, n, id)) changed = true;
        }
      }
    }
  }

  // Final ordering: original rows keep their original relative order; each
  // row's descendants (recursively) are emitted immediately after it, in the
  // order they were created. Rows with no descendants (including every
  // Shape-1 row, fixed in place) are unaffected — this is why the diff
  // against the shipped file is small and reviewable: in-place fixes show as
  // one-line output/why changes, additions show as small local insertions,
  // nothing is ever reordered.
  const originalOrder = table.rows.map((r) => r.id);
  const emitted = new Set();
  const finalRows = [];
  function emit(id) {
    if (emitted.has(id)) return;
    emitted.add(id);
    finalRows.push(byId.get(id));
    for (const childId of childrenOf.get(id) || []) emit(childId);
  }
  for (const id of originalOrder) emit(id);
  for (const id of order) emit(id); // defensive: nothing reachable only via `order` is dropped

  return { rows: finalRows, log };
}

// ---------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------
function main() {
  const args = parseArgs(process.argv.slice(2));
  const table = readJson(args.table);
  const before = table.rows.length;
  const { rows: afterRows, log } = applyTransform(table);
  const after = afterRows.length;

  const outTable = { ...table, rows: afterRows };
  const isNoop =
    log.risk_fixed.length === 0 && log.risk_added.length === 0 && log.variants_fixed.length === 0 && log.variants_added.length === 0;

  const summary = {
    table: args.table,
    rows_before: before,
    rows_after: after,
    rows_added: after - before,
    risk_suppression: {
      rows_fixed_in_place: log.risk_fixed.length,
      rows_added: log.risk_added.length,
      fixed: log.risk_fixed,
      added: log.risk_added,
    },
    variant_count: {
      rows_fixed_in_place: log.variants_fixed.length,
      rows_added: log.variants_added.length,
      fixed: log.variants_fixed,
      added: log.variants_added,
    },
    idempotent_this_run: isNoop,
  };

  console.log(`decision-table transform: ${before} -> ${after} rows (+${after - before})`);
  console.log(`  risk suppression:  ${log.risk_fixed.length} rows fixed in place, +${log.risk_added.length} rows added`);
  console.log(`  variant count:     ${log.variants_fixed.length} rows fixed in place, +${log.variants_added.length} rows added`);
  console.log(isNoop ? '  no changes (idempotent)' : '  table changed');

  if (args.report) {
    fs.mkdirSync(path.dirname(args.report), { recursive: true });
    fs.writeFileSync(args.report, `${JSON.stringify(summary, null, 2)}\n`);
    console.log(`report written to ${args.report}`);
  }

  if (args.check) {
    process.exit(isNoop ? 0 : 1);
  }

  fs.writeFileSync(args.out, `${JSON.stringify(outTable, null, 2)}\n`);
  console.log(`wrote ${args.out}`);
}

main();
