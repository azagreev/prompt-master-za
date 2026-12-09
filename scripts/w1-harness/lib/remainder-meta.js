'use strict';

// The shared META of the piece provers (#139; rule 0003 п.2, docs/PROCESS.md §3, §8):
// every check the contract trace marks `kind: "list"` has at least one mutation marked
// `probe: 'remainder'` in the prover of its piece — a mutation that slips an element
// outside the pinned set into the list (an extra line, record, route, scenario) and
// requires the check to catch it. Without such a probe a list check can be open on
// the remainder and still pass every «drop one» mutation.
//
// One implementation for all provers (k6, k7, k8, k9, k10, k11, k11b): the prover only
// passes its trace and its mutation list. Owner: see docs/PROCESS.md §8. That every
// contract with list rows has a prover in scripts/test-safe.js calling it is held by
// scripts/test-remainder-meta.js.
//
// The trace is required: a missing trace, a row without a check id, a kind outside
// KINDS (a typo such as "List") or a trace without a single list row is an error, not
// an empty META. A prover whose contract has no list check does not call the META.
//
// Which check a mutation aims at (checksOf) — exactly one check, never every id it
// mentions, so a cross-reference in a message does not close another check:
//   - m.tag, when set (k7, k9, k11);
//   - m.expect, when it is a bare check id such as 'K10-01' or 'K11b-05' (k10, k11b);
//   - otherwise the check id the expected message starts with, '[K6-17] …' (k6, k8).
// A prover with another shape passes its own checksOf. A remainder probe that checksOf
// attributes to more than one check is an error.

const CHECK_ID = /^[A-Z]+\d+[a-z]?-\d+$/;
const LEADING = /^\[([A-Z]+\d+[a-z]?-\d+)\]/;
// The trace kinds of the contracts (scripts/test-template-o.js TRACE_KINDS is the widest).
const KINDS = new Set(['list', 'pinned', 'positive', 'form', 'meaning', 'meta']);

function defaultChecksOf(m) {
  if (typeof m.tag === 'string' && m.tag) return [m.tag];
  if (typeof m.expect !== 'string') return [];
  if (CHECK_ID.test(m.expect)) return [m.expect];
  const lead = m.expect.match(LEADING);
  return lead ? [lead[1]] : [];
}

// The rows of the trace, checked: an array of { check, kind } with a known kind.
function rowsOf(trace) {
  if (!Array.isArray(trace)) throw new Error('remainder-meta: the contract trace must be an array (missing trace)');
  for (const r of trace) {
    if (!r || typeof r !== 'object' || typeof r.check !== 'string' || !r.check) throw new Error(`remainder-meta: a trace row without a check id: ${JSON.stringify(r)}`);
    if (!KINDS.has(r.kind)) throw new Error(`remainder-meta: trace row ${r.check} has an unknown kind ${JSON.stringify(r.kind)} (known: ${[...KINDS].join(', ')})`);
  }
  return trace;
}

function listRows(trace) {
  return rowsOf(trace).filter((r) => r.kind === 'list');
}

function probesOf(mutations) {
  if (!Array.isArray(mutations)) throw new Error('remainder-meta: the mutations must be an array');
  return mutations.filter((m) => m && m.probe === 'remainder');
}

// The list checks of the trace without a remainder probe among the mutations.
// Returns [{ check, set }], empty when every list check has one.
function missingRemainderProbes(trace, mutations, { checksOf = defaultChecksOf } = {}) {
  const probed = new Set();
  for (const m of probesOf(mutations)) {
    const ids = checksOf(m);
    if (ids.length > 1) throw new Error(`remainder-meta: the remainder probe «${m.name || ''}» is attributed to ${ids.length} checks (${ids.join(', ')}); a probe aims at one check`);
    for (const id of ids) probed.add(id);
  }
  return listRows(trace).filter((r) => !probed.has(r.check)).map((r) => ({ check: r.check, set: r.set || '' }));
}

const SYNTHETIC = '__META-SELF-CHECK__';

// «META bites»: (0) the trace has list rows at all; (1) a copy of the trace with an
// extra list row no mutation probes is reported; (2) with the remainder probes taken
// off the mutations, every list check of the trace is reported; (3) the probes of one
// list check A alone leave every other list check B reported — a probe of A is not
// counted for B. Returns the reasons it does not bite (empty — it bites).
function remainderMetaBites(trace, mutations, opts = {}) {
  const out = [];
  const lists = listRows(trace);
  if (!lists.length) return ['the trace has no list row: the META has nothing to require (a contract without list checks does not call it)'];
  const withRow = [...lists.map((r) => ({ ...r })), { check: SYNTHETIC, kind: 'list', set: 'a list check without a probe (self-check)' }];
  if (!missingRemainderProbes(withRow, mutations, opts).some((r) => r.check === SYNTHETIC)) out.push('a list check without a remainder probe added to a copy of the trace is not reported');
  const stripped = mutations.map((m) => (m && m.probe === 'remainder' ? { ...m, probe: undefined } : m));
  const reported = new Set(missingRemainderProbes(trace, stripped, opts).map((r) => r.check));
  const missed = lists.map((r) => r.check).filter((id) => !reported.has(id));
  if (missed.length) out.push(`with the remainder probes taken off, the list checks ${missed.join(', ')} are not reported`);
  const checksOf = opts.checksOf || defaultChecksOf;
  for (const a of lists) {
    const own = mutations.map((m) => (m && m.probe === 'remainder' && !checksOf(m).includes(a.check) ? { ...m, probe: undefined } : m));
    const left = new Set(missingRemainderProbes(trace, own, opts).map((r) => r.check));
    const counted = lists.map((r) => r.check).filter((b) => b !== a.check && !left.has(b));
    if (counted.length) out.push(`the remainder probes of ${a.check} alone are counted for ${counted.join(', ')}`);
  }
  return out;
}

// Both at once, for a prover: { lists, missing, bites } — lists: the list check ids of
// the trace; missing: what missingRemainderProbes returns; bites: remainderMetaBites.
function remainderMeta(trace, mutations, opts = {}) {
  return {
    lists: listRows(trace).map((r) => r.check),
    missing: missingRemainderProbes(trace, mutations, opts),
    bites: remainderMetaBites(trace, mutations, opts),
  };
}

module.exports = { remainderMeta, missingRemainderProbes, remainderMetaBites, defaultChecksOf, KINDS };
