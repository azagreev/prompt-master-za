'use strict';

// The shared META of the piece provers (#139; rule 0003 п.2, docs/PROCESS.md §3, §8):
// every check the contract trace marks `kind: "list"` has at least one mutation marked
// `probe: 'remainder'` in the prover of its piece — a mutation that slips an element
// outside the pinned set into the list (an extra line, record, route, scenario) and
// requires the check to catch it. Without such a probe a list check can be open on
// the remainder and still pass every «drop one» mutation.
//
// One implementation for all provers (k6, k7, k8, k9, k10, k11, k11b): the prover only
// passes its trace and its mutation list. Owner: see docs/PROCESS.md §8.
//
// Which check a mutation aims at (checksOf):
//   - m.tag, when set (k7, k9, k11);
//   - m.expect, when it is a bare check id such as 'K10-01' or 'K11b-05' (k10, k11b);
//   - otherwise every bracketed check id in m.expect, such as '[K6-17] …' (k6, k8).
// A prover with another shape passes its own checksOf.

const CHECK_ID = /^[A-Z]+\d+[a-z]?-\d+$/;
const BRACKETED = /\[([A-Z]+\d+[a-z]?-\d+)\]/g;

function defaultChecksOf(m) {
  if (typeof m.tag === 'string' && m.tag) return [m.tag];
  if (typeof m.expect !== 'string') return [];
  if (CHECK_ID.test(m.expect)) return [m.expect];
  return [...m.expect.matchAll(BRACKETED)].map((x) => x[1]);
}

function listRows(trace) {
  if (!Array.isArray(trace)) throw new Error('remainder-meta: the contract trace must be an array');
  return trace.filter((r) => r && r.kind === 'list');
}

// The list checks of the trace without a remainder probe among the mutations.
// Returns [{ check, set }], empty when every list check has one.
function missingRemainderProbes(trace, mutations, { checksOf = defaultChecksOf } = {}) {
  if (!Array.isArray(mutations)) throw new Error('remainder-meta: the mutations must be an array');
  const probed = new Set();
  for (const m of mutations) if (m && m.probe === 'remainder') for (const id of checksOf(m)) probed.add(id);
  return listRows(trace).filter((r) => !probed.has(r.check)).map((r) => ({ check: r.check, set: r.set || '' }));
}

const SYNTHETIC = '__META-SELF-CHECK__';

// «META bites»: (1) a copy of the trace with an extra list row no mutation probes is
// reported; (2) with the remainder probes taken off the mutations, every list check of
// the trace is reported. Returns the reasons it does not bite (empty — it bites).
function remainderMetaBites(trace, mutations, opts = {}) {
  const out = [];
  const withRow = [...listRows(trace).map((r) => ({ ...r })), { check: SYNTHETIC, kind: 'list', set: 'a list check without a probe (self-check)' }];
  if (!missingRemainderProbes(withRow, mutations, opts).some((r) => r.check === SYNTHETIC)) out.push('a list check without a remainder probe added to a copy of the trace is not reported');
  const stripped = mutations.map((m) => (m && m.probe === 'remainder' ? { ...m, probe: undefined } : m));
  const reported = new Set(missingRemainderProbes(trace, stripped, opts).map((r) => r.check));
  const missed = listRows(trace).map((r) => r.check).filter((id) => !reported.has(id));
  if (missed.length) out.push(`with the remainder probes taken off, the list checks ${missed.join(', ')} are not reported`);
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

module.exports = { remainderMeta, missingRemainderProbes, remainderMetaBites, defaultChecksOf };
