#!/usr/bin/env node
'use strict';

// The shared remainder META of the piece provers (#139; docs/PROCESS.md §8, owner there):
// scripts/w1-harness/lib/remainder-meta.js. Two halves, both fast and static:
//
//   [RM-LIB]    the library itself: a missing trace, a row without a check id, an unknown
//               kind (a typo such as "List") are errors; a trace without list rows does
//               not bite; a remainder probe aims at one check — the id its expected message
//               starts with, a tag or a bare id — and a cross-reference in the message does
//               not close another check; a checksOf that attributes a probe to every check
//               is an error; the probes of check A are not counted for check B.
//   [RM-BUDGET] the mutation counter (docs/PROCESS.md §3): a 4th mutation on a check
//               without a ceiling, a count above or below its frozen ceiling in
//               tests/contract/mutation-budget.json and a ceiling with no mutation left
//               are errors, and so is a free tag outside the trace; another piece's
//               ceilings are not; remainderMeta throws, always on the file's budget;
//               the file's keys are trace checks and its sum equals FROZEN_TOTAL.
//   [RM-WIRING] every contract tests/contract/*.json whose trace has a list row has a prover
//               among the checks of scripts/test-safe.js (DEFAULT_CHECKS) that names the
//               contract, requires lib/remainder-meta and calls remainderMeta (outside a
//               comment). Without it a new piece with list checks, or a prover that drops
//               the call, would never be asked for a remainder probe.
//
// Each half is put in front of its defect (a contract with list rows and no prover, a
// prover without the call, a call in a comment, a prover out of test-safe): the guard
// must report it. A guard that is not shown to report is a FAIL.

const fs = require('fs');
const path = require('path');
const { remainderMeta, missingRemainderProbes, remainderMetaBites, defaultChecksOf, mutationBudget, readBudget } = require('./w1-harness/lib/remainder-meta');

const ROOT = path.resolve(__dirname, '..');
const CONTRACTS_DIR = 'tests/contract';
const LIB = 'scripts/w1-harness/lib/remainder-meta.js';

const problems = [];
const fail = (tag, msg) => problems.push(`[${tag}] ${msg}`);
const throws = (fn, re) => { try { fn(); return false; } catch (e) { return re.test(e.message); } };

// ------------------------------------------------------------------ [RM-LIB]
{
  const T = [
    { check: 'X1-01', kind: 'list', set: 'a' },
    { check: 'X1-02', kind: 'list', set: 'b' },
    { check: 'X1-03', kind: 'positive', set: 'c' },
  ];
  const probeA = { name: 'probe A', expect: '[X1-01] extra element (see also [X1-02])', probe: 'remainder' };
  const probeB = { name: 'probe B', tag: 'X1-02', probe: 'remainder' };
  if (!throws(() => remainderMeta(undefined, [probeA]), /trace must be an array/)) fail('RM-LIB', 'a missing trace is not an error');
  if (!throws(() => remainderMeta([{ kind: 'list' }], [probeA]), /without a check id/)) fail('RM-LIB', 'a trace row without a check id is not an error');
  if (!throws(() => remainderMeta([{ check: 'X1-01', kind: 'List' }], [probeA]), /unknown kind/)) fail('RM-LIB', 'the kind "List" (a typo) is not an error');
  if (!throws(() => remainderMeta([{ check: 'X1-01' }], [probeA]), /unknown kind/)) fail('RM-LIB', 'a trace row without a kind is not an error');
  if (!remainderMetaBites([{ check: 'X1-03', kind: 'positive' }], [probeA]).some((p) => /no list row/.test(p))) fail('RM-LIB', 'a trace without list rows passes the self-check');
  if (!remainderMetaBites([], []).some((p) => /no list row/.test(p))) fail('RM-LIB', 'an empty trace passes the self-check');
  // A cross-reference: probe A names X1-02 in brackets but aims at X1-01.
  const missing = missingRemainderProbes(T, [probeA]).map((r) => r.check);
  if (!missing.includes('X1-02')) fail('RM-LIB', 'a bracketed cross-reference in the expected message closes another check (X1-02)');
  if (missing.includes('X1-01')) fail('RM-LIB', 'the leading id of the expected message is not counted (X1-01)');
  if (JSON.stringify(defaultChecksOf({ expect: 'X1-01' })) !== '["X1-01"]') fail('RM-LIB', 'a bare check id in expect is not its check (k10, k11b)');
  if (defaultChecksOf({ expect: 'X1-01 and more' }).length) fail('RM-LIB', 'expect that is not a bare id nor starts with [id] is attributed to a check');
  if (defaultChecksOf({ expect: 'see [X1-01]' }).length) fail('RM-LIB', 'an id in brackets not at the start of expect is attributed to a check');
  if (remainderMeta(T, [probeA, probeB]).missing.length) fail('RM-LIB', 'both list checks probed, still reported');
  if (remainderMeta(T, [probeA, probeB]).bites.length) fail('RM-LIB', `the META does not bite on a sound trace: ${remainderMeta(T, [probeA, probeB]).bites.join('; ')}`);
  // A checksOf that gives a probe every check of the trace.
  const everyCheck = () => T.map((r) => r.check);
  if (!throws(() => remainderMeta(T, [probeA], { checksOf: everyCheck }), /attributed to 3 checks/)) fail('RM-LIB', 'a checksOf that attributes a probe to every check passes');
  // The probes of A alone: B stays reported (a probe of A is not counted for B).
  if (!missingRemainderProbes(T, [probeA, { ...probeA, name: 'probe A2' }]).some((r) => r.check === 'X1-02')) fail('RM-LIB', 'the probes of X1-01 alone are counted for X1-02');
}

// ------------------------------------------------------------------ [RM-BUDGET]
// The mutation counter (docs/PROCESS.md §3): at most `limit` mutations per check, a
// frozen ceiling above it only for the checks listed in tests/contract/mutation-budget.json,
// and the ceiling only goes down. remainderMeta throws on a count outside the budget.
{
  const T = [{ check: 'X1-01', kind: 'list' }, { check: 'X1-02', kind: 'positive' }];
  const aim = (id, n) => Array.from({ length: n }, (_, i) => ({ name: `m${i}`, tag: id }));
  const none = (n) => Array.from({ length: n }, (_, i) => ({ name: `n${i}` }));
  const B = (ceilings) => ({ budget: { limit: 3, ceilings } });
  if (mutationBudget(T, aim('X1-01', 3), B({})).length) fail('RM-BUDGET', '3 mutations on a check without a ceiling are reported');
  if (!mutationBudget(T, aim('X1-01', 4), B({})).some((e) => /X1-01: 4 mutations, at most 3/.test(e))) fail('RM-BUDGET', 'a 4th mutation on a check without a ceiling is not reported');
  if (!mutationBudget(T, none(4), B({})).some((e) => /X1:\(no check\): 4 mutations/.test(e))) fail('RM-BUDGET', '4 mutations that name no check are not counted under X1:(no check)');
  if (mutationBudget(T, aim('X1-01', 6), B({ 'X1-01': 6 })).length) fail('RM-BUDGET', 'a count equal to its ceiling is reported');
  if (!mutationBudget(T, aim('X1-01', 7), B({ 'X1-01': 6 })).some((e) => /above its ceiling 6/.test(e))) fail('RM-BUDGET', 'a count above its ceiling is not reported');
  if (!mutationBudget(T, aim('X1-01', 5), B({ 'X1-01': 6 })).some((e) => /lower the ceiling .* to 5/.test(e))) fail('RM-BUDGET', 'a count below its ceiling does not ask to lower it');
  if (!mutationBudget(T, aim('X1-01', 2), B({ 'X1-01': 6 })).some((e) => /remove the entry/.test(e))) fail('RM-BUDGET', 'a count at the limit under a ceiling does not ask to remove the entry');
  if (!mutationBudget(T, aim('X1-01', 1), B({ 'X1-02': 6 })).some((e) => /X1-02: no mutation aims at it/.test(e))) fail('RM-BUDGET', 'a ceiling of the piece with no mutation left is not reported');
  if (mutationBudget(T, aim('X1-01', 1), B({ 'Y2-02': 6, 'Y2:(no check)': 9 })).length) fail('RM-BUDGET', "another piece's ceilings are reported for this one");
  if (!throws(() => remainderMeta(T, [...aim('X1-01', 4).map((m, i) => (i ? m : { ...m, probe: 'remainder' }))], B({})), /mutation budget/)) fail('RM-BUDGET', 'remainderMeta does not throw on a count outside the budget');
  if (!throws(() => mutationBudget([{ check: 'X1-01', kind: 'list' }, { check: 'Y2-01', kind: 'list' }], [], B({})), /one piece prefix/)) fail('RM-BUDGET', 'a trace mixing two pieces is not an error');
  if (!mutationBudget(T, aim('X1-01/2', 1), B({})).some((e) => /X1-01\/2 \(«m0»\): the mutation aims at a check that is not in the contract trace/.test(e))) fail('RM-BUDGET', 'a free tag outside the trace opens a count of its own');
  if (!mutationBudget(T, aim('__proto__', 1), B({})).some((e) => /__proto__ \(«m0»\): the mutation aims at a check/.test(e))) fail('RM-BUDGET', 'the tag __proto__ escapes the counter');
  if (!mutationBudget(T, aim('X1-01', 3), B({ 'X1-01': 3 })).some((e) => /ceiling 3 is not above the limit 3/.test(e))) fail('RM-BUDGET', 'a ceiling at the limit is not reported');
  if (!mutationBudget(T, none(4), { ...B({}), checksOf: () => ['X1-01', 'X1-02'] }).some((e) => /^X1-01: 4 mutations/.test(e))) fail('RM-BUDGET', 'a mutation aimed at two checks is not counted under the first');
  // The path a prover takes: remainderMeta reads the file whatever opts.budget says, and
  // counts with the prover's own checksOf.
  if (!throws(() => remainderMeta(T, aim('X1-01', 4), { budget: { limit: 1e9, ceilings: {} } }), /X1-01: 4 mutations, at most 3/)) fail('RM-BUDGET', 'opts.budget passed to remainderMeta switches the counter off');
  if (!throws(() => remainderMeta(T, none(4), { checksOf: (m) => (m.probe ? ['X1-01'] : ['X1-02']) }), /X1-02: 4 mutations/)) fail('RM-BUDGET', 'remainderMeta does not count with the checksOf it is given');
  if (!throws(() => mutationBudget(T, [null], B({})), /a mutation is not an object/)) fail('RM-BUDGET', 'a null mutation is not reported by the library');
}

// The ceilings file. FROZEN_TOTAL is the sum of the ceilings and must equal it, so a PR
// that lowers a ceiling lowers this number too, and a PR that raises the sum has to raise
// it here, in plain sight of the review. A move between two ceilings keeps the sum and
// is left to review (docs/PROCESS.md §3).
// Every key is a check of a contract trace, or <piece>:(no check) of a piece that has one.
const FROZEN_TOTAL = 545;
{
  const real = readBudget();
  if (real.limit !== 3) fail('RM-BUDGET', `tests/contract/mutation-budget.json limit is ${real.limit}, docs/PROCESS.md §3 says 3`);
  const ids = new Set();
  const pieces = new Set();
  for (const rel of fs.readdirSync(path.join(ROOT, CONTRACTS_DIR)).filter((n) => n.endsWith('.json'))) {
    let o;
    try { o = JSON.parse(fs.readFileSync(path.join(ROOT, CONTRACTS_DIR, rel), 'utf8')); } catch { continue; }
    for (const r of (o && Array.isArray(o.trace) ? o.trace : [])) {
      if (!r || typeof r.check !== 'string') continue;
      ids.add(r.check);
      const pc = r.check.match(/^([A-Z]+\d+[a-z]?)-\d+$/);
      if (pc) pieces.add(pc[1]);
    }
  }
  let total = 0;
  for (const [k, v] of Object.entries(real.ceilings)) {
    if (!Number.isInteger(v) || v <= real.limit) fail('RM-BUDGET', `tests/contract/mutation-budget.json: ${k} has ceiling ${v}, not an integer above ${real.limit}`);
    const none = k.match(/^([A-Z]+\d+[a-z]?):\(no check\)$/);
    if (none ? !pieces.has(none[1]) : !ids.has(k)) fail('RM-BUDGET', `tests/contract/mutation-budget.json: ${k} is not a check of a contract trace nor <piece>:(no check) of a known piece`);
    total += Number(v) || 0;
  }
  if (total !== FROZEN_TOTAL) fail('RM-BUDGET', `tests/contract/mutation-budget.json: the ceilings sum to ${total}, FROZEN_TOTAL is ${FROZEN_TOTAL}; a ceiling only goes down — after lowering one, lower FROZEN_TOTAL to ${total}`);
}

// ------------------------------------------------------------------ [RM-WIRING]
function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}
function listContracts(root) {
  return fs.readdirSync(path.join(root, CONTRACTS_DIR)).filter((n) => n.endsWith('.json')).sort().map((n) => `${CONTRACTS_DIR}/${n}`);
}
// Contracts whose trace has a list row (a kind that reads «list» in any case counts:
// a typo must not take the contract off the guard).
function listContractsOf(contracts, readFile) {
  const out = [];
  for (const rel of contracts) {
    let o;
    try { o = JSON.parse(readFile(rel)); } catch (e) { continue; }
    const trace = o && Array.isArray(o.trace) ? o.trace : [];
    if (trace.some((r) => r && typeof r.kind === 'string' && r.kind.trim().toLowerCase() === 'list')) out.push(rel);
  }
  return out;
}
function scriptsOf(checks) {
  return checks.map((c) => (c.args || []).find((a) => /\.js$/.test(a))).filter(Boolean);
}
// The problems of the wiring: one per contract with list rows that no prover of the
// checks names while requiring the library and calling remainderMeta.
function wiringProblems({ contracts, checks, readFile }) {
  const out = [];
  const sources = new Map();
  for (const rel of scriptsOf(checks)) {
    try { sources.set(rel, stripComments(readFile(rel))); } catch (e) { /* a missing script is test-safe's business */ }
  }
  for (const contract of listContractsOf(contracts, readFile)) {
    const naming = [...sources].filter(([, src]) => src.includes(`'${contract}'`) || src.includes(`"${contract}"`));
    const wired = naming.filter(([, src]) => /require\(\s*['"]\.\/lib\/remainder-meta(\.js)?['"]\s*\)/.test(src) && /\bremainderMeta\s*\(/.test(src));
    if (!wired.length) {
      out.push(naming.length
        ? `${contract} has list checks, but no check of scripts/test-safe.js that names it calls remainderMeta from lib/remainder-meta (${naming.map(([r]) => r).join(', ')})`
        : `${contract} has list checks, but no check of scripts/test-safe.js names it (no prover runs the remainder META on it)`);
    }
  }
  return out;
}

const safe = require('./test-safe.js');
const real = { contracts: listContracts(ROOT), checks: safe.DEFAULT_CHECKS, readFile: (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8') };
const wiredContracts = listContractsOf(real.contracts, real.readFile);
if (!wiredContracts.length) fail('RM-WIRING', 'no contract with list checks found: the guard reads nothing');
for (const p of wiringProblems(real)) fail('RM-WIRING', p);
if (!fs.existsSync(path.join(ROOT, LIB))) fail('RM-WIRING', `${LIB} is missing`);

// The guard put in front of its defects.
{
  const K11 = 'scripts/w1-harness/k11-prove-visuals-bites.js';
  const VIS = 'tests/contract/visuals.json';
  const over = (files) => ({ ...real, readFile: (rel) => (Object.prototype.hasOwnProperty.call(files, rel) ? files[rel] : real.readFile(rel)) });
  const src = real.readFile(K11);
  const cases = [
    ['a contract with list checks and no prover', { ...over({ 'tests/contract/zz-synthetic.json': JSON.stringify({ trace: [{ check: 'Z1-01', kind: 'list' }] }) }), contracts: [...real.contracts, 'tests/contract/zz-synthetic.json'] }, 'zz-synthetic.json'],
    ['a contract whose list row says "List" and no prover', { ...over({ 'tests/contract/zz-synthetic.json': JSON.stringify({ trace: [{ check: 'Z1-01', kind: 'List' }] }) }), contracts: [...real.contracts, 'tests/contract/zz-synthetic.json'] }, 'zz-synthetic.json'],
    ['the K11 prover without the remainderMeta call', over({ [K11]: src.replace(/\bremainderMeta\s*\(/g, 'noMeta(') }), VIS],
    ['the K11 prover with the call only in a comment', over({ [K11]: src.replace(/^(.*\bremainderMeta\s*\(.*)$/gm, '// $1') }), VIS],
    ['the K11 prover without the require of the library', over({ [K11]: src.replace(/require\(\s*['"]\.\/lib\/remainder-meta['"]\s*\)/g, "require('./lib/other')") }), VIS],
    ['the K11 prover out of scripts/test-safe.js', { ...real, checks: real.checks.filter((c) => !(c.args || []).includes(K11)) }, VIS],
  ];
  for (const [name, input, want] of cases) {
    const got = wiringProblems(input);
    if (!got.some((p) => p.includes(want))) fail('RM-WIRING', `self-check «${name}»: not reported (${got.join('; ') || 'no problem'})`);
  }
}

if (problems.length) {
  for (const p of problems) console.log(`FAIL ${p}`);
  console.log(`\n${problems.length} remainder META problem(s)`);
  process.exit(1);
}
console.log(`OK: remainder META library holds; ${wiredContracts.length} contracts with list checks each have a prover in test-safe calling it (${wiredContracts.map((c) => path.basename(c, '.json')).join(', ')})`);
