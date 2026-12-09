#!/usr/bin/env node
'use strict';

// v1.42.0 W0-P4 — cross-provider agentic/non-agentic binding audit (blocker B3).
//
// Every agentic harness must route to the coding-agents profile. Vendor-managed
// swarms are deliberate exceptions and must NOT be "fixed": the templates forbid
// scripting topology for a swarm the vendor orchestrates, so hosted-text is the
// correct destination for them.
//
// The audit was originally run inline and only its output was committed, which
// left the traceability row claiming a re-runnable script that did not exist.
// This is that script. Read-only: it prints a classification and, with --check,
// fails if the classification has drifted from the committed artefact.
//
//   node scripts/w1-harness/v142-binding-audit.js          # print
//   node scripts/w1-harness/v142-binding-audit.js --check   # compare to the artefact

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const REFS = path.join(ROOT, 'plugins', 'prompt-master', 'skills', 'prompt-master', 'references');
// The baseline is the NEWEST release-evidence artefact, not a frozen one.
// Pinning it to v1.42.0 meant adding a routing row in v1.43.0 broke --check
// against evidence that must not be rewritten. Each release pins its own
// baseline; older artefacts stay exactly as they shipped.
const EVIDENCE = path.join(ROOT, 'docs', 'release-evidence');
const ARTEFACT = fs.readdirSync(EVIDENCE)
  .filter((name) => /^v\d+\.\d+\.\d+$/.test(name))
  .filter((name) => fs.existsSync(path.join(EVIDENCE, name, 'binding-audit.json')))
  .sort((a, b) => {
    const pa = a.slice(1).split('.').map(Number);
    const pb = b.slice(1).split('.').map(Number);
    return pa[0] - pb[0] || pa[1] - pb[1] || pa[2] - pb[2];
  })
  .map((name) => path.join(EVIDENCE, name, 'binding-audit.json'))
  .pop();
if (!ARTEFACT) throw new Error('no binding-audit.json found under docs/release-evidence/');

// A row is an agentic harness when its Match column names repository work, an
// IDE/CLI executor, or a named coding-agent product.
const AGENTIC_MARKERS = [
  'coding plan', 'zcode', 'codex', 'claude code', 'cortex code', 'antigravity',
  'cursor', 'windsurf', 'cline', 'copilot', 'devin', 'swe-agent', 'agentic ide',
  'repository work', 'code execution',
  // A marker the audit cannot see is a binding it cannot police. Kimi Code was
  // missing from this list, so the Kimi row scored zero hits and the gap stayed
  // invisible even after the audit joined the gate.
  'kimi code', 'kimi-for-coding', 'kimi for coding',
  // Cursor became Grok Build on 2026-11-30. The row keeps 'cursor' as an old
  // name, but a request that says only "Grok Build" must still be policed.
  'grok build', 'agents window',
];

// Rows that sit in a non-agentic profile on purpose. The reason is part of the
// audit: without it, a later maintainer "fixes" a vendor-managed swarm.
const DELIBERATE_EXCEPTIONS = {
  'Claude Advisor Tool': 'bounded advisory checkpoint, explicitly not an executor',
  'Claude Managed Agents': 'hosted agent runtime, not a repository — the agent decides when to delegate or start a workflow run; its system prompt says when to use a run; hosted-text is correct',
  'OpenAI Responses Multi-agent': 'vendor-managed swarm — templates forbid scripting topology; hosted-text is correct',
  'Kimi / Moonshot AI': 'chat and API use only — the swarm is a research-browser add-on, and Kimi Code has its own agentic row since v1.44.0',
  'Manus / multi-agent orchestrators': 'vendor-hosted general agent, not a repository executor',
  'Computer-Use / Browser agents': 'GUI actuation, not repository work',
};

function parseRows(markdown) {
  const rows = [];
  for (const line of markdown.split('\n')) {
    const m = /^\|\s*\*\*(.+?)\*\*\s*\|(.*)$/.exec(line.trim());
    if (!m) continue;
    const cells = m[2].split('|').map((c) => c.trim());
    if (cells.length < 3) continue;
    const profileCell = cells[1] || '';
    const profile = (/\[([a-z-]+)\]/.exec(profileCell) || [, profileCell])[1];
    const routeCell = cells[2] || '';
    const route = (/route:\s*`([^`]+)`/.exec(routeCell) || [, null])[1];
    rows.push({ row: m[1], match: cells[0], profile, route, factsCell: routeCell });
  }
  return rows;
}

const toolProfiles = fs.readFileSync(path.join(REFS, 'tool-profiles.md'), 'utf8');
const index = JSON.parse(fs.readFileSync(path.join(REFS, 'facts', 'index.json'), 'utf8'));
const rows = parseRows(toolProfiles);

const violations = [];
const exceptions = [];
const ok = [];

// A row may name a binding in order to EXCLUDE it ("… — chat and API use, not
// the Coding Plan"). Substring matching cannot tell that from a claim, and scored
// the v1.43.0 fix as the very violation it removed. Drop negated clauses before
// looking for markers.
function claimedAliases(text) {
  return text.replace(/\bnot\s+(?:the\s+)?[^,;|]+/gi, ' ');
}

for (const row of rows) {
  const haystack = claimedAliases(`${row.row} ${row.match}`).toLowerCase();
  const hits = AGENTIC_MARKERS.filter((marker) => haystack.includes(marker));
  const isAgentic = hits.length > 0;
  const routesToAgents = row.profile === 'coding-agents';

  if (Object.hasOwn(DELIBERATE_EXCEPTIONS, row.row)) {
    // The whitelist excuses a row's identity — "this is a swarm, not an
    // executor" — not whatever that row may later come to claim. Every excepted
    // row currently carries zero agentic markers, and acquiring one means the
    // row has changed into something the exception was never written for. Left
    // as a blanket amnesty, the whitelist would silently absorb exactly the
    // regression the audit exists to catch.
    if (isAgentic && !routesToAgents) {
      violations.push({ ...row, hits, kind: 'a deliberately excepted row acquired an agentic marker its exception does not cover' });
    } else {
      exceptions.push({ ...row, hits, reason: DELIBERATE_EXCEPTIONS[row.row] });
    }
  } else if (isAgentic && !routesToAgents) {
    violations.push({ ...row, hits, kind: 'agentic harness routed to a non-agentic profile' });
  } else {
    ok.push({ ...row, hits });
  }
}

// Every alias a row points at must exist in the registry index, or the row is
// unreachable however it is classified.
const aliases = new Set(index.routing.map((r) => r.alias));
const dangling = rows.filter((r) => r.route && !aliases.has(r.route)).map((r) => `${r.row} -> ${r.route}`);

const result = {
  counts: {
    routing_rows: rows.length,
    ok: ok.length,
    violations: violations.length,
    deliberate_exceptions: exceptions.length,
    aliases_checked: aliases.size,
  },
  // ok_rows and deliberate_exceptions are emitted because --check reads them
  // back as its baseline. Without them the script could not produce an artefact
  // it could itself verify — the v1.42.0 file was assembled by other means.
  ok_rows: ok,
  deliberate_exceptions: exceptions,
  violations,
  dangling,
};

const args = process.argv.slice(2);
if (!args.includes('--check')) {
  console.log(JSON.stringify(result, null, 1));
  process.exit(0);
}

// --check: the classification must still match what the release shipped.
let failures = 0;
const fail = (message) => {
  failures += 1;
  console.error(`FAIL ${message}`);
};

if (dangling.length) fail(`routing rows point at aliases absent from index.json: ${dangling.join(', ')}`);

const committed = JSON.parse(fs.readFileSync(ARTEFACT, 'utf8'));
for (const key of ['routing_rows', 'ok', 'violations', 'deliberate_exceptions', 'aliases_checked']) {
  if (result.counts[key] !== committed.counts[key]) {
    fail(`binding-audit ${key}: artefact says ${committed.counts[key]}, live tree says ${result.counts[key]}`);
  }
}
const liveViolations = violations.map((v) => v.row).sort().join(', ');
const committedViolations = committed.violations.map((v) => v.row).sort().join(', ');
if (liveViolations !== committedViolations) {
  fail(`binding-audit violations drifted: artefact [${committedViolations}] vs live [${liveViolations}]`);
}

// Counts alone cannot see a row that moved between profiles, because it just
// changes which bucket it lands in. Compare each row's destination by name.
const committedProfiles = new Map();
for (const entry of [...committed.ok_rows, ...committed.deliberate_exceptions, ...committed.violations]) {
  committedProfiles.set(entry.row, entry.profile);
}
for (const row of rows) {
  if (!committedProfiles.has(row.row)) {
    fail(`routing row "${row.row}" is not in the committed audit; a row was added or renamed`);
    continue;
  }
  if (committedProfiles.get(row.row) !== row.profile) {
    fail(`row "${row.row}" moved profile: artefact ${committedProfiles.get(row.row)}, live ${row.profile}`);
  }
}
for (const rowName of committedProfiles.keys()) {
  if (!rows.some((r) => r.row === rowName)) fail(`routing row "${rowName}" from the committed audit has disappeared`);
}

// The artefact records the route alias only for violations and exceptions, so
// those are the rows whose fact lookup can be compared. Everything else is
// covered by the dangling-alias check above, and this script does NOT claim to
// detect a row silently repointed at a different existing alias.
for (const entry of [...committed.deliberate_exceptions, ...committed.violations]) {
  const live = rows.find((r) => r.row === entry.row);
  if (live && entry.route && live.route !== entry.route) {
    fail(`row "${entry.row}" repointed: artefact route ${entry.route}, live ${live.route}`);
  }
}

if (failures) {
  console.error(`\n${failures} binding-audit check(s) failed`);
  process.exit(1);
}
console.log(`OK binding audit: ${result.counts.routing_rows} rows, ${violations.length} violation(s), ${exceptions.length} deliberate exception(s), matches the committed artefact`);
