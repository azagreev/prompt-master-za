#!/usr/bin/env node
'use strict';

// S5 (issue #122): freshness is counted per quote. Prove that the guards of
// scripts/test-registry-sources.js bite (docs/PROCESS.md, section 3: at most 3
// mutations per new guard):
//
//   P  pass: a reference quote dated inside the window of its kind;
//   A  fail: a quote source without a verified_on date;
//   B  fail: a date older than the window of its kind;
//   C  fail: --bump does not move the date of a confirmed reference quote.
//
// It never writes inside the repository: the three scripts and policy.json are
// copied into an OS temp directory, the copy of check-registry-sources.js is
// damaged one way at a time, and the named case of the test must FAIL. A
// mutation whose anchor is not found is a failure, never a skip.
//
// Offline: no network, no model calls.
//   node scripts/w1-harness/s5-prove-quote-dates-bites.js

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const CODE = 'scripts/check-registry-sources.js';
const TEST = 'scripts/test-registry-sources.js';
const FILES = [CODE, TEST, 'scripts/validate-registry.js', 'plugins/prompt-master/skills/prompt-master/references/policy.json'];

const PASS_IN_WINDOW = /FAIL quote dates must pass: a reference quote dated inside the window/;
const NO_DATE = /FAIL quote dates must fail: a reference quote without a date/;
const STALE = /FAIL quote dates must fail: a reference date older than the window of its kind/;
const NO_CAL = /FAIL quote dates, --no-calendar: a stale date passes/;
const BUMP = /FAIL quote dates must fail: --bump moves verified_on of a confirmed reference quote/;

// [guard, name, find (exactly once in the code), replace, expected FAIL line]
const MUTATIONS = [
  ['P', 'the last day of a window counts as stale', 'if (age > window.days) errors.push(', 'if (age >= window.days) errors.push(', PASS_IN_WINDOW],
  ['A', 'a source without a date is not reported', "errors.push(`${where}: no verified_on date for its quotes`); continue;", 'continue;', NO_DATE],
  ['A', 'the walk reads `records` only', "const QUOTE_GROUPS = ['records', 'reference'];", "const QUOTE_GROUPS = ['records'];", NO_DATE],
  ['B', 'a stale date is not reported', 'if (age > window.days) errors.push(', 'if (age > window.days) void (', STALE],
  ['B', 'window_kind is ignored (every claim gets the production window)', "const asRecord = staleness.short_window_statuses.includes(kind) ? { availability: { status: kind } } : { channel: kind };", "const asRecord = { channel: 'production' };", STALE],
  ['B', 'the offline run does not read the calendar', "options.mode === 'offline' && !options.noCalendar ? (options.today", "false ? (options.today", STALE],
  ['N', '--no-calendar is ignored (the required fast group reds by date)', "options.mode === 'offline' && !options.noCalendar ?", "options.mode === 'offline' ?", NO_CAL],
  ['C', 'confirmed reference sources are not bumped', "...confirmedOf(report.reference, 'reference')", '', BUMP],
  ['C', 'quote dates are never written', 'report.quote_dates_moved += bumpQuoteDates(file, sources, today);', 'void [file, sources];', BUMP],
  ['C', 'unconfirmed sources are bumped too', "r.sources.filter((s) => s.status === 'confirmed')", 'r.sources.filter(() => true)', BUMP],
];

function copy(dir) {
  for (const rel of FILES) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.copyFileSync(path.join(ROOT, rel), path.join(dir, rel));
  }
}

// The baseline runs every case; a mutation runs only the case its expected FAIL line
// names (--only, the case name is the line without its FAIL prefix), so a mutation
// costs one fixture instead of all of them.
function runTest(dir, expect) {
  const env = { ...process.env, NO_LIVE_MODEL_CALLS: '1' };
  delete env.REGISTRY_BROWSER;
  delete env.PM_POLICY_PATH;
  const only = expect ? ['--only', expect.source.replace(/^FAIL /, '^')] : [];
  const r = spawnSync(process.execPath, [path.join(dir, TEST), ...only], { cwd: dir, encoding: 'utf8', env, timeout: 120000 });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 's5-prove-'));
let problems = 0;
try {
  const base = path.join(tmp, 'base');
  copy(base);
  const baseline = runTest(base);
  if (baseline.code !== 0) {
    problems += 1;
    console.log(`FAIL baseline: ${TEST} is not green on the unmutated copy\n${baseline.out}`);
  } else console.log('PASS baseline: the unmutated copy is green');

  const perGuard = {};
  MUTATIONS.forEach(([guard, name, find, replace, expect], i) => {
    perGuard[guard] = (perGuard[guard] || 0) + 1;
    const dir = path.join(tmp, `m${i}`);
    copy(dir);
    const file = path.join(dir, CODE);
    const text = fs.readFileSync(file, 'utf8');
    const hits = text.split(find).length - 1;
    if (hits !== 1) { problems += 1; console.log(`FAIL [${guard}] ${name}: anchor found ${hits} times, expected once: ${find}`); return; }
    fs.writeFileSync(file, text.replace(find, replace));
    const r = runTest(dir, expect);
    if (r.code !== 0 && expect.test(r.out)) console.log(`PASS [${guard}] ${name}`);
    else { problems += 1; console.log(`FAIL [${guard}] ${name}: the test did not fail with ${expect}\n${r.out.split('\n').filter((l) => l.startsWith('FAIL') || l.startsWith('OK')).join('\n')}`); }
  });
  for (const [guard, n] of Object.entries(perGuard)) {
    if (n > 3) { problems += 1; console.log(`FAIL guard ${guard} has ${n} mutations; docs/PROCESS.md section 3 allows at most 3`); }
  }
  for (const guard of ['P', 'A', 'B', 'C']) {
    if (!perGuard[guard]) { problems += 1; console.log(`FAIL guard ${guard} has no mutation`); }
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(problems ? `FAILED: ${problems} S5 quote-date proof problem(s)` : `OK: all ${MUTATIONS.length} S5 quote-date mutations bite`);
process.exitCode = problems ? 1 : 0;
