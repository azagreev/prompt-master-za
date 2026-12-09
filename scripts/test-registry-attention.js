#!/usr/bin/env node
// Tests for the calendar/integrity split in validate-registry.js and for
// scripts/registry-attention.js, plus the workflow contract that ties them
// together in the scheduled registry-sources job.
//
// Root cause these tests pin: the job gated its refresh PR on the full
// validator, which fails whenever any record is stale or past its sunset date.
// Those are calendar facts, true on the very days the job is meant to repair,
// so confirmed records were never published and the issue step never ran.
//
// Offline only: fixtures live under os.tmpdir(), pages come from --page-cache.

'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { validateRegistry, parseArgs } = require('./validate-registry');
const attention = require('./registry-attention');

const ROOT = path.resolve(__dirname, '..');
const SKILL = path.join(ROOT, 'plugins/prompt-master/skills/prompt-master');
const EVIDENCE = path.join(ROOT, 'docs/registry-evidence');
const FAR_FUTURE = '2030-01-01';

let failures = 0;
let passed = 0;
function check(name, fn) {
  try { fn(); passed += 1; console.log(`PASS ${name}`); }
  catch (error) { failures += 1; console.log(`FAIL ${name}: ${error.message}`); }
}
function assert(condition, message) { if (!condition) throw new Error(message); }
function node(script, args) {
  return spawnSync(process.execPath, [path.join(__dirname, script), ...args], { encoding: 'utf8', env: { ...process.env, NO_LIVE_MODEL_CALLS: '1' } });
}
function copySkill() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prompt-master-attention-'));
  const skill = path.join(dir, 'skill');
  const evidence = path.join(dir, 'evidence');
  fs.cpSync(SKILL, skill, { recursive: true });
  fs.cpSync(EVIDENCE, evidence, { recursive: true });
  return { dir, skill, evidence, facts: path.join(skill, 'references/facts') };
}
function today() { return new Date().toISOString().slice(0, 10); }

// --- validate-registry: calendar vs integrity ------------------------------

check('baseline: the shipped registry has no integrity errors today', () => {
  const result = validateRegistry({ today: today(), integrityOnly: true });
  assert(result.ok, `integrity errors: ${result.errors.slice(0, 3).join('; ')}`);
});

check('reverse/regression: without --integrity-only a stale record is still an error', () => {
  const result = validateRegistry({ today: FAR_FUTURE });
  assert(!result.ok, 'far-future date must fail the full validator');
  assert(result.errors.some((error) => /stale for routing/.test(error)), 'stale error text must stay (mutation staleRoutingDefault relies on it)');
});

check('positive: --integrity-only passes the same registry on the same date', () => {
  const result = validateRegistry({ today: FAR_FUTURE, integrityOnly: true });
  assert(result.ok, `unexpected errors: ${result.errors.slice(0, 3).join('; ')}`);
  assert(!result.errors.some((error) => /stale for routing|has passed/.test(error)), 'calendar findings leaked into errors');
});

check('calendar findings are reported in both modes, with kind and id', () => {
  const full = validateRegistry({ today: FAR_FUTURE });
  const integrity = validateRegistry({ today: FAR_FUTURE, integrityOnly: true });
  assert(full.calendar.length > 0 && full.calendar.length === integrity.calendar.length, 'calendar must not depend on the flag');
  for (const item of integrity.calendar) {
    assert(['stale', 'sunset_passed', 'expiring'].includes(item.kind), `unknown kind ${item.kind}`);
    assert(typeof item.id === 'string' && item.id && typeof item.message === 'string', `malformed item: ${JSON.stringify(item)}`);
  }
  const calendarErrors = full.calendar.filter((item) => item.kind !== 'expiring').map((item) => item.message);
  assert(full.errors.length - integrity.errors.length === calendarErrors.length, 'only calendar errors may be dropped');
});

check('sunset dates that passed are classified as calendar, not integrity', () => {
  const sunsets = [];
  for (const name of fs.readdirSync(path.join(SKILL, 'references/facts'))) {
    if (name === 'index.json' || name === 'schema.json') continue;
    for (const record of JSON.parse(fs.readFileSync(path.join(SKILL, 'references/facts', name), 'utf8')).records) {
      if (record.availability?.status === 'sunset_scheduled' && record.availability.sunset_on) sunsets.push(record.id);
    }
  }
  if (!sunsets.length) return; // nothing scheduled: the rule has nothing to classify
  const result = validateRegistry({ today: FAR_FUTURE, integrityOnly: true });
  const passedSunsets = new Set(result.calendar.filter((item) => item.kind === 'sunset_passed').map((item) => item.id));
  for (const id of sunsets) assert(passedSunsets.has(id), `${id} sunset not reported`);
});

check('--horizon findings are calendar warnings, never errors', () => {
  const result = validateRegistry({ today: FAR_FUTURE, horizon: 100000 });
  // Every record is either stale or expiring; neither kind may turn a warning into an error.
  const expiring = result.calendar.filter((item) => item.kind === 'expiring');
  for (const item of expiring) assert(result.warnings.includes(item.message) && !result.errors.includes(item.message), item.message);
});

check('negative: --integrity-only still fails on a real integrity defect', () => {
  const fx = copySkill();
  const file = path.join(fx.facts, 'anthropic.json');
  const shard = JSON.parse(fs.readFileSync(file, 'utf8'));
  shard.records[0].vendor = 'not-anthropic';
  fs.writeFileSync(file, JSON.stringify(shard, null, 2));
  const result = validateRegistry({ skillDir: fx.skill, today: FAR_FUTURE, integrityOnly: true });
  assert(!result.ok && result.errors.some((error) => /vendor must match/.test(error)), 'integrity defect was hidden');
});

check('negative: --integrity-only still fails on an unreachable record', () => {
  const fx = copySkill();
  const file = path.join(fx.facts, 'anthropic.json');
  const shard = JSON.parse(fs.readFileSync(file, 'utf8'));
  const clone = JSON.parse(JSON.stringify(shard.records[0]));
  clone.id = `${clone.id}-orphan`;
  clone.model_id = `${clone.model_id}-orphan`;
  shard.records.push(clone);
  fs.writeFileSync(file, JSON.stringify(shard, null, 2));
  const result = validateRegistry({ skillDir: fx.skill, today: today(), integrityOnly: true });
  assert(!result.ok && result.errors.some((error) => /unreachable from index routing/.test(error)), 'routing defect was hidden');
});

check('CLI: --integrity-only exits 0 and prints CALENDAR lines; plain run exits 1', () => {
  const loose = node('validate-registry.js', ['--today', FAR_FUTURE, '--integrity-only']);
  assert(loose.status === 0, `exit ${loose.status}: ${loose.stderr.slice(-400)}`);
  assert(/CALENDAR: .*stale for routing/.test(loose.stderr), 'calendar findings must stay visible');
  const strict = node('validate-registry.js', ['--today', FAR_FUTURE]);
  assert(strict.status === 1 && /stale for routing/.test(strict.stderr), 'plain run must keep failing');
});

check('parseArgs accepts --integrity-only and still rejects unknown flags', () => {
  assert(parseArgs(['--integrity-only']).integrityOnly === true, 'flag not parsed');
  let threw = false;
  try { parseArgs(['--integrity']); } catch { threw = true; }
  assert(threw, 'prefix of the flag must not be accepted');
});

// --- registry-attention: pure builder --------------------------------------

const REPORT = {
  errors: [],
  records: [
    { id: 'v.ok', status: 'confirmed', sources: [{ url: 'https://a', status: 'confirmed', missing: [] }] },
    { id: 'v.moved', status: 'quote_missing', sources: [
      { url: 'https://a', status: 'confirmed', missing: [] },
      { url: 'https://b', status: 'quote_missing', missing: ['old text'] },
    ] },
    { id: 'v.down', status: 'fetch_failed', sources: [{ url: 'https://c', status: 'fetch_failed', error: 'HTTP 503', missing: [] }] },
    { id: 'v.none', status: 'no_evidence', sources: [] },
  ],
};

check('builder: nothing to report gives an empty body (the workflow closes the issue)', () => {
  assert(attention.buildAttention({ sources: { report: { errors: [], records: [REPORT.records[0]] } }, calendar: [] }) === '', 'expected empty');
});

check('builder: quote_missing and fetch_failed are listed with url, error and missing quote', () => {
  const body = attention.buildAttention({ sources: { report: REPORT } });
  assert(body.includes('`v.moved` (quote_missing)') && body.includes('https://b') && body.includes('missing: "old text"'), body);
  assert(body.includes('`v.down` (fetch_failed)') && body.includes('https://c: HTTP 503'), body);
  assert(!body.includes('v.ok') && !body.includes('v.none') && !body.includes('https://a'), 'confirmed or no-evidence items leaked');
});

check('builder: a reference claim (no facts record) that failed or did not render needs a person too (PR 129 review)', () => {
  const ref = [
    { id: 'copilot-template', vendor: 'microsoft', status: 'fetch_failed', sources: [{ url: 'https://ref-down', status: 'fetch_failed', error: 'HTTP 503' }] },
    { id: 'copilot-ok', vendor: 'microsoft', status: 'confirmed', sources: [{ url: 'https://ref-ok', status: 'confirmed' }] },
  ];
  const body = attention.buildAttention({ sources: { report: { errors: [], records: [REPORT.records[0]], reference: ref } } });
  assert(body.includes('`copilot-template` (fetch_failed)') && body.includes('https://ref-down: HTTP 503'), body);
  assert(!body.includes('copilot-ok') && !body.includes('https://ref-ok'), 'confirmed reference leaked');
  // Reverse: the same report without the reference group gives an empty body.
  assert(attention.buildAttention({ sources: { report: { errors: [], records: [REPORT.records[0]] } } }) === '', 'expected empty without reference');
});

check('builder: a record with one vanished and one unrendered source shows each source in its own section (PR 69 review)', () => {
  const mixed = { id: 'v.mixed', status: 'quote_missing', sources: [
    { url: 'https://gone', status: 'quote_missing', missing: ['old text'], seen_by: 'rendered' },
    { url: 'https://spa', status: 'unrendered', missing: ['shell text'], error: 'no browser to render the page' },
  ] };
  const body = attention.buildAttention({ sources: { report: { errors: [], records: [mixed] } } });
  const gone = body.split('## Stored quotes not found again')[1]?.split('\n## ')[0] || '';
  const unseen = body.split('## Page not seen')[1]?.split('\n## ')[0] || '';
  assert(gone.includes('`v.mixed` (quote_missing)') && gone.includes('https://gone') && !gone.includes('https://spa'), body);
  assert(unseen.includes('`v.mixed`') && unseen.includes('https://spa: no browser to render the page') && !unseen.includes('https://gone'), body);
});

check('builder: each calendar kind gets its own section, deduplicated by id', () => {
  const calendar = [
    { kind: 'stale', id: 'v.s', message: 'facts/v.json.records[0]: stale for routing (70 days; maximum 60)' },
    { kind: 'stale', id: 'v.s', message: 'facts/v.json.records[0]: stale for routing (70 days; maximum 60)' },
    { kind: 'sunset_passed', id: 'v.p', message: 'facts/v.json.records[1]: sunset_on 2026-01-01 has passed' },
    { kind: 'expiring', id: 'v.e', message: 'facts/v.json.records[2]: last_verified window expires in 3 days' },
  ];
  const body = attention.buildAttention({ sources: { report: { errors: [], records: [] } }, calendar });
  for (const title of ['Stale for routing', 'Sunset date has passed', 'Window closes soon']) assert(body.includes(`## ${title}`), title);
  assert(body.split('`v.s`').length === 2, 'duplicate stale entry');
  assert(body.includes('- `v.s`: stale for routing (70 days; maximum 60)'), 'location prefix should be stripped');
});

check('builder: a stale record with no stored quotes is reported (the old issue step missed it)', () => {
  const body = attention.buildAttention({
    sources: { report: { errors: [], records: [{ id: 'v.legacy', status: 'no_evidence', sources: [] }] } },
    calendar: [{ kind: 'stale', id: 'v.legacy', message: 'facts/v.json.records[3]: stale for routing (61 days; maximum 60)' }],
  });
  assert(body.includes('`v.legacy`'), body);
});

check('builder: a missing quote report and integrity errors are surfaced, not swallowed', () => {
  const body = attention.buildAttention({ sources: { error: 'could not read x.json: ENOENT' }, integrityErrors: ['fact record v.x: vendor must match'] });
  assert(body.includes('## Quote check did not run') && body.includes('ENOENT'), body);
  assert(body.includes('## Registry integrity errors') && body.includes('vendor must match'), body);
  const structural = attention.buildAttention({ sources: { report: { errors: ['docs/registry-evidence/x.json: no matching facts shard'], records: [] } } });
  assert(structural.includes('## Quote check errors'), structural);
});

check('builder: output is deterministic', () => {
  const input = { sources: { report: REPORT }, calendar: [{ kind: 'stale', id: 'v.s', message: 'm v.s' }] };
  assert(attention.buildAttention(input) === attention.buildAttention(JSON.parse(JSON.stringify(input))), 'not deterministic');
});

check('readSourcesReport: missing file, bad JSON and wrong shape are errors', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prompt-master-attention-'));
  assert(attention.readSourcesReport(path.join(dir, 'nope.json')).error, 'missing');
  fs.writeFileSync(path.join(dir, 'bad.json'), '{');
  assert(attention.readSourcesReport(path.join(dir, 'bad.json')).error, 'bad json');
  fs.writeFileSync(path.join(dir, 'shape.json'), '{}');
  assert(attention.readSourcesReport(path.join(dir, 'shape.json')).error, 'shape');
  assert(attention.readSourcesReport(undefined).error, 'none given');
});

check('CLI: --out is required, unknown flags are rejected', () => {
  assert(node('registry-attention.js', []).status === 2, 'missing --out accepted');
  assert(node('registry-attention.js', ['--out', '/dev/null', '--bogus']).status === 2, 'unknown flag accepted');
});

// --- end-to-end regression: the scenario from the review --------------------
// One record whose quotes are all found again, the rest of its vendor stale
// with quotes that are gone. Before the fix the PR gate failed here, so the
// confirmed record was never published and nobody heard about the stale ones.

check('regression: confirmed record is bumped and publishable while others are stale and reported', () => {
  const fx = copySkill();
  const vendor = 'anthropic';
  const shard = JSON.parse(fs.readFileSync(path.join(fx.facts, `${vendor}.json`), 'utf8'));
  const evidence = JSON.parse(fs.readFileSync(path.join(fx.evidence, `${vendor}.json`), 'utf8')).records;
  const quotesOf = (record) => (record.source || []).flatMap((source) => evidence[record.id]?.[source.url] || []);
  const covered = shard.records.filter((record) => (record.source || []).length && record.source.every((source) => (evidence[record.id]?.[source.url] || []).length));
  assert(covered.length >= 2, 'fixture needs two covered records');
  const target = covered[0];
  const targetQuotes = new Set(quotesOf(target));
  const victim = covered.find((record) => record !== target && quotesOf(record).some((quote) => !targetQuotes.has(quote)));
  assert(victim, 'fixture needs a record with a quote the target lacks');

  // Every page of the vendor carries only the target's quotes.
  const cache = path.join(fx.dir, 'cache');
  fs.mkdirSync(cache);
  const page = [...targetQuotes].join('\n\n');
  for (const record of shard.records) for (const source of record.source || []) {
    const key = crypto.createHash('sha1').update(source.url).digest('hex').slice(0, 12);
    fs.writeFileSync(path.join(cache, `${key}.txt`), page);
    // Same text after rendering: the victim's quote is really gone, not unseen (#39).
    fs.writeFileSync(path.join(cache, `${key}.rendered.txt`), page);
  }
  const report = path.join(fx.dir, 'sources.json');
  const run = node('check-registry-sources.js', ['--fetch', '--bump', '--vendor', vendor, '--today', FAR_FUTURE,
    '--facts-dir', fx.facts, '--evidence-dir', fx.evidence, '--page-cache', cache, '--report', report]);
  assert(run.status === 0, `checker exit ${run.status}: ${run.stdout.slice(-400)}`);
  const bumped = JSON.parse(fs.readFileSync(path.join(fx.facts, `${vendor}.json`), 'utf8')).records;
  assert(bumped.find((record) => record.id === target.id).last_verified === FAR_FUTURE, 'target was not bumped');
  assert(bumped.find((record) => record.id === victim.id).last_verified !== FAR_FUTURE, 'victim must not be bumped');

  // The old gate: fails, so the PR would never open.
  const strict = node('validate-registry.js', ['--skill-dir', fx.skill, '--today', FAR_FUTURE]);
  assert(strict.status === 1, 'precondition: the full validator fails on this day');
  // The new gate: passes, the PR opens.
  const gate = node('validate-registry.js', ['--skill-dir', fx.skill, '--today', FAR_FUTURE, '--integrity-only']);
  assert(gate.status === 0, `integrity gate exit ${gate.status}: ${gate.stderr.slice(-400)}`);

  const out = path.join(fx.dir, 'issue.md');
  const built = node('registry-attention.js', ['--sources', report, '--out', out, '--skill-dir', fx.skill, '--today', FAR_FUTURE]);
  assert(built.status === 0, `attention exit ${built.status}: ${built.stderr}`);
  const body = fs.readFileSync(out, 'utf8');
  assert(body.includes(`\`${victim.id}\` (quote_missing)`), 'victim quote loss not reported');
  const staleSection = body.split('## Stale for routing')[1]?.split('\n## ')[0] || '';
  assert(staleSection.includes(`\`${victim.id}\``), 'victim staleness not reported');
  assert(!staleSection.includes(`\`${target.id}\``), 'bumped record wrongly reported stale');
});

check('regression: a clean day writes an empty issue body', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prompt-master-attention-'));
  const report = path.join(dir, 'sources.json');
  fs.writeFileSync(report, JSON.stringify({ errors: [], records: [] }));
  const out = path.join(dir, 'issue.md');
  // Today with a zero-day horizon: nothing in the shipped registry is overdue.
  const run = node('registry-attention.js', ['--sources', report, '--out', out, '--horizon', '0']);
  assert(run.status === 0, run.stderr);
  const body = fs.readFileSync(out, 'utf8');
  assert(body === '' || !/## Stale for routing|## Sunset date has passed|## Registry integrity errors/.test(body), body);
});

// --- workflow contract ------------------------------------------------------

check('workflow: the refresh PR is gated on integrity only, and the report always runs', () => {
  const ci = fs.readFileSync(path.join(ROOT, '.github/workflows/ci.yml'), 'utf8');
  const job = ci.split('\n  registry-sources:\n')[1]?.split(/\n  [a-z][\w-]*:\n/)[0];
  assert(job, 'registry-sources job not found');
  const steps = job.split('\n      - name: ').slice(1);
  const pr = steps.find((step) => step.startsWith('Open or update the refresh PR'));
  const report = steps.find((step) => step.startsWith('Report what still needs a person'));
  assert(pr && /node scripts\/validate-registry\.js --integrity-only/.test(pr), 'PR step must gate with --integrity-only');
  assert(!/node scripts\/validate-registry\.js\s*\n/.test(pr), 'bare full validator must not gate the PR');
  assert(report && /\n        if: always\(\)/.test(report), 'report step must run even after a failure');
  assert(/node scripts\/registry-attention\.js --sources/.test(report), 'report step must build the body with registry-attention.js');
  assert(steps.indexOf(pr) < steps.indexOf(report), 'report must come after the PR step');
});

// The scheduled run reports through a PR and an issue; a repository setting
// that forbids either must degrade to a warning and the run summary, not to a
// red run that repeats every day (2026-12-05: HTTP 403 on the PR, 410 on issues).
check('workflow: repository settings degrade to a warning, not a red run', () => {
  const ci = fs.readFileSync(path.join(ROOT, '.github/workflows/ci.yml'), 'utf8');
  const job = ci.split('\n  registry-sources:\n')[1]?.split(/\n  [a-z][\w-]*:\n/)[0];
  const steps = job.split('\n      - name: ').slice(1);
  const pr = steps.find((step) => step.startsWith('Open or update the refresh PR'));
  const report = steps.find((step) => step.startsWith('Report what still needs a person'));
  assert(/not permitted to create or approve pull requests" "\$RUNNER_TEMP\/pr\.err" \|\| exit 1/.test(pr),
    'only the Actions-may-not-open-PRs refusal may be tolerated');
  assert(/::warning title=Refresh PR not opened::/.test(pr) && /compare\/\$base\.\.\.\$BRANCH/.test(pr),
    'a refused PR must leave a warning with the compare link');
  assert(/--jq \.has_issues\)" != "true"/.test(report), 'report must check whether issues are enabled');
  assert(/::warning title=Registry issue not opened::/.test(report), 'disabled issues must leave a warning');
  assert(/cat "\$RUNNER_TEMP\/issue\.md"; \} >> "\$GITHUB_STEP_SUMMARY"/.test(report), 'the list must reach the run summary');
  assert(report.indexOf('GITHUB_STEP_SUMMARY') < report.indexOf('.has_issues'), 'summary must be written before the issues check exits');
  assert(/repos\/\$GITHUB_REPOSITORY\/labels" -f name=registry-refresh/.test(report), 'the lookup label must be created before the issue');

  const freshness = ci.split('\n  registry-freshness:\n')[1]?.split(/\n  [a-z][\w-]*:\n/)[0];
  assert(/continue-on-error: \$\{\{ github\.event_name == 'schedule' \}\}/.test(freshness),
    'registry-freshness must stay a gate on push and PR but not fail the daily run');
});

console.log(`\n${passed} passed, ${failures} failed`);
process.exitCode = failures ? 1 : 0;
