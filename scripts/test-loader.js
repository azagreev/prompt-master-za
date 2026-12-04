#!/usr/bin/env node
// Offline tests for the reference context loader (references/scripts/pm-load.js).
//
// Every expectation is rebuilt here from the tracked files with an independent
// parse; the loader is never asked to confirm itself. The clock is pinned so
// staleness verdicts cannot drift with the calendar.

'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const repoRoot = path.join(__dirname, '..');
const skillRoot = path.join(repoRoot, 'plugins/prompt-master/skills/prompt-master');
const loaderFile = path.join(skillRoot, 'references/scripts/pm-load.js');
const TODAY = '2026-09-02';
const DAY_MS = 24 * 60 * 60 * 1000;
const TODAY_MS = Date.parse(`${TODAY}T00:00:00Z`);

process.env.PM_LOAD_TODAY = TODAY;
const loader = require(loaderFile);

let passed = 0;
let failed = 0;

function check(name, body) {
  try {
    body();
    passed++;
  } catch (error) {
    failed++;
    console.error(`FAIL ${name}: ${error.message}`);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function readJson(...parts) {
  return JSON.parse(fs.readFileSync(path.join(...parts), 'utf8').replace(/^﻿/, ''));
}

function readText(relative) {
  return fs.readFileSync(path.join(skillRoot, ...relative.split('/')), 'utf8').replace(/^﻿/, '');
}

// Structural comparison. Returns a path-qualified difference, or null.
function diff(actual, expected, at = '$') {
  if (Array.isArray(expected) || Array.isArray(actual)) {
    if (!Array.isArray(actual) || !Array.isArray(expected)) return `${at}: array vs non-array`;
    if (actual.length !== expected.length) return `${at}: length ${actual.length} != ${expected.length}`;
    for (let index = 0; index < expected.length; index++) {
      const found = diff(actual[index], expected[index], `${at}[${index}]`);
      if (found) return found;
    }
    return null;
  }
  if (expected && typeof expected === 'object') {
    if (!actual || typeof actual !== 'object') return `${at}: object vs ${JSON.stringify(actual)}`;
    const keys = new Set([...Object.keys(expected), ...Object.keys(actual)]);
    for (const key of keys) {
      const found = diff(actual[key], expected[key], `${at}.${key}`);
      if (found) return found;
    }
    return null;
  }
  if (actual !== expected) return `${at}: ${JSON.stringify(actual)} != ${JSON.stringify(expected)}`;
  return null;
}

// ---- independent markdown model -------------------------------------------

// Fence-aware section split, written separately from the loader's version.
function sections(text) {
  const lines = text.split('\n');
  const found = [];
  let openMarker = null;
  lines.forEach((line, index) => {
    const stripped = line.replace(/^ {0,3}/, '');
    const isFence = /^(`{3,}|~{3,})/.test(stripped) && line.length - stripped.length < 4;
    if (isFence) {
      const marker = stripped.match(/^(`{3,}|~{3,})/)[1];
      if (openMarker === null) openMarker = marker;
      else if (marker[0] === openMarker[0] && marker.length >= openMarker.length
        && stripped.slice(marker.length).trim() === '') openMarker = null;
      return;
    }
    if (openMarker !== null) return;
    const heading = /^(#{1,6})[ \t]+(.*?)[ \t]*$/.exec(line);
    if (heading) found.push({ level: heading[1].length, text: heading[2], start: index });
  });
  return found.map((heading, position) => {
    let end = lines.length;
    for (let next = position + 1; next < found.length; next++) {
      if (found[next].level <= heading.level) { end = found[next].start; break; }
    }
    const body = lines.slice(heading.start, end).join('\n');
    return { level: heading.level, text: heading.text, start: heading.start, body };
  });
}

const markdownFiles = ['references/templates.md', 'references/agentic.md', 'references/tool-profiles.md']
  .concat(fs.readdirSync(path.join(skillRoot, 'references/profiles')).filter((n) => n.endsWith('.md')).sort()
    .map((name) => `references/profiles/${name}`))
  .concat(fs.readdirSync(path.join(skillRoot, 'references/patterns')).filter((n) => n.endsWith('.md')).sort()
    .map((name) => `references/patterns/${name}`));

// ---- independent registry model -------------------------------------------

const factsIndex = readJson(skillRoot, 'references/facts/index.json');
const policy = readJson(skillRoot, 'references/policy.json');

const recordsById = new Map();
for (const name of fs.readdirSync(path.join(skillRoot, 'references/facts'))) {
  if (!name.endsWith('.json') || name === 'index.json' || name === 'schema.json') continue;
  const shard = readJson(skillRoot, 'references/facts', name);
  for (const record of shard.records || []) {
    recordsById.set(record.id, { record, shard: `references/facts/${name}` });
  }
}

function expectedStaleness(record) {
  const rules = policy.staleness;
  const short = rules.short_window_channels.includes(record.channel)
    || rules.short_window_statuses.includes(record.availability && record.availability.status);
  let windowDays = null;
  if (short) windowDays = rules.short_window_days;
  else if (record.channel === 'production') windowDays = rules.production_window_days;
  const verified = /^\d{4}-\d{2}-\d{2}$/.test(record.last_verified || '')
    ? Date.parse(`${record.last_verified}T00:00:00Z`) : null;
  const ageDays = verified === null ? null : Math.floor((TODAY_MS - verified) / DAY_MS);
  let verdict = 'unbounded';
  if (windowDays !== null && ageDays !== null) verdict = ageDays > windowDays ? 'stale' : 'fresh';
  return { last_verified: record.last_verified || null, age_days: ageDays, window_days: windowDays, verdict };
}

const routeLink = /\[route:\s*`([^`]+)`\]\([^)]*facts\/index\.json[^)]*\)/g;
const profileFiles = ['references/tool-profiles.md'].concat(
  fs.readdirSync(path.join(skillRoot, 'references/profiles')).filter((n) => n.endsWith('.md')).sort()
    .map((name) => `references/profiles/${name}`));

function expectedProfiles(alias) {
  const wanted = alias.toLowerCase();
  const out = [];
  for (const file of profileFiles) {
    for (const entry of sections(readText(file))) {
      if (entry.level !== 2) continue;
      const named = [...entry.body.matchAll(routeLink)].map((match) => match[1].trim().toLowerCase());
      if (named.includes(wanted)) out.push({ file, heading: entry.text });
    }
  }
  return out;
}

function expectedRoute(row, recordId) {
  const candidates = row.candidate_record_ids || [];
  const capabilities = row.capability_record_ids || [];
  const selectedId = recordId || row.default_record_id || null;
  let selected = null;
  let staleness = null;
  let shard = null;
  if (selectedId) {
    const hit = recordsById.get(selectedId);
    assert(hit, `record ${selectedId} is missing from the shards`);
    const record = hit.record;
    shard = hit.shard;
    selected = {
      id: record.id,
      model_id: record.model_id || null,
      surface: record.surface || null,
      channel: record.channel || null,
      // v1.51.0 T-16 [F09][RC-6]: the loader returns the whole availability
      // object (Q2), not just status+sunset_on — scope and regions matter for
      // gated records (e.g. anthropic.claude-mythos-5.app's verified-organizations).
      availability: {
        status: (record.availability || {}).status || null,
        scope: (record.availability || {}).scope || null,
        regions: (record.availability || {}).regions || null,
        sunset_on: (record.availability || {}).sunset_on === undefined ? null : record.availability.sunset_on,
      },
      prompting_constraints: record.prompting_constraints || [],
      recommended_for: record.recommended_for || [],
      claims: record.claims || [],
    };
    staleness = expectedStaleness(record);
  }
  return {
    alias: row.alias,
    default: row.default_record_id || null,
    candidates,
    capabilities,
    selected,
    staleness,
    shard,
    profiles: expectedProfiles(row.alias),
  };
}

// ---- (a) route for every alias in the index --------------------------------

for (const row of factsIndex.routing) {
  check(`route ${row.alias}`, () => {
    const found = diff(loader.route(row.alias), expectedRoute(row));
    assert(!found, found || '');
  });
}

// One --record selection per alias that has an alternative candidate.
for (const row of factsIndex.routing) {
  const alternative = (row.candidate_record_ids || []).find((id) => id !== row.default_record_id);
  if (!alternative) continue;
  check(`route ${row.alias} --record ${alternative}`, () => {
    const found = diff(loader.route(row.alias, alternative), expectedRoute(row, alternative));
    assert(!found, found || '');
  });
}

check('route alias match is case-insensitive', () => {
  const row = factsIndex.routing.find((entry) => /[a-z]/.test(entry.alias));
  const found = diff(loader.route(row.alias.toUpperCase()), expectedRoute(row));
  assert(!found, found || '');
});

// ---- (b) section for every heading -----------------------------------------

let templateMBytes = 0;
for (const file of markdownFiles) {
  const parsed = sections(readText(file));
  const counts = new Map();
  for (const entry of parsed) counts.set(entry.text, (counts.get(entry.text) || 0) + 1);
  for (const entry of parsed) {
    check(`section ${file} "${entry.text}"`, () => {
      if (counts.get(entry.text) > 1) {
        // A repeated heading must be reported as ambiguous, never guessed.
        let reason = null;
        try { loader.section(file, entry.text); } catch (error) { reason = error.reason || error.message; }
        assert(reason && /ambiguous/.test(reason), `expected an ambiguity error, got ${reason}`);
        return;
      }
      const found = diff(loader.section(file, entry.text), {
        file,
        heading: entry.text,
        level: entry.level,
        bytes: Buffer.byteLength(entry.body, 'utf8'),
        text: entry.body,
      });
      assert(!found, found || '');
      if (file === 'references/templates.md' && /^Template M\b/.test(entry.text)) {
        templateMBytes = Buffer.byteLength(entry.body, 'utf8');
      }
    });
  }
}

check('Template M survives the fenced "## " lines inside it', () => {
  const result = loader.template('M');
  assert(result.bytes === templateMBytes, `template M (${result.bytes}) != section M (${templateMBytes})`);
  assert(/^## Template M\b/.test(result.text), 'Template M text must start at its own heading');
  const fencedBody = result.text.slice(result.text.indexOf('```'));
  assert(/Goal:[\s\S]*Context:[\s\S]*Deliverable:[\s\S]*Boundaries:/i.test(fencedBody), 'Template M must preserve its goal-first fenced brief');
  assert(/runnable code test is not a universal definition of done/i.test(result.text), 'Template M must preserve artifact-specific acceptance guidance');
});

check('template resolves a letter and a name to the same section', () => {
  const found = diff(loader.template('L'), loader.section('references/templates.md', 'Template L — Prompt Decompiler'));
  assert(!found, found || '');
});

check('template P resolves to the multi-agent developer message section', () => {
  const found = diff(loader.template('P'), loader.section('references/templates.md', 'Template P — Multi-Agent Developer Message'));
  assert(!found, found || '');
});

// ---- pattern ids resolve through the index ---------------------------------

const patternIndex = readJson(skillRoot, 'references/patterns/index.json');
for (const entry of patternIndex.patterns) {
  check(`pattern ${entry.id}`, () => {
    const file = `references/patterns/${entry.file}`;
    const expected = sections(readText(file)).filter((heading) => heading.text.startsWith(entry.id));
    assert(expected.length === 1, `${entry.id} matches ${expected.length} headings in ${file}`);
    const found = diff(loader.pattern(entry.id), {
      file,
      heading: expected[0].text,
      level: expected[0].level,
      bytes: Buffer.byteLength(expected[0].body, 'utf8'),
      text: expected[0].body,
    });
    assert(!found, found || '');
  });
}

// ---- (c) error paths: JSON on stdout, exit code 0 --------------------------

function runCli(args) {
  const result = spawnSync(process.execPath, [loaderFile, ...args], {
    cwd: repoRoot,
    encoding: 'utf8',
    env: { ...process.env, PM_LOAD_TODAY: TODAY },
  });
  return { status: result.status, stdout: result.stdout || '', stderr: result.stderr || '' };
}

const errorCases = [
  ['unknown alias', ['route', 'no-such-alias']],
  ['unknown file', ['section', 'references/does-not-exist.md', 'Anything']],
  ['parent traversal', ['section', '../../../README.md', 'Anything']],
  ['file outside the manifest', ['section', '.claude-plugin/plugin.json', 'Anything']],
  ['record that is not a candidate', ['route', 'claude', '--record', 'openai.gpt-5-6-sol.api']],
];

for (const [name, args] of errorCases) {
  check(`error path: ${name}`, () => {
    const result = runCli(args);
    assert(result.status === 0, `exit code ${result.status}, stderr: ${result.stderr.trim()}`);
    const payload = JSON.parse(result.stdout);
    assert(payload.status === 'error', `expected status error, got ${JSON.stringify(payload).slice(0, 120)}`);
    assert(typeof payload.reason === 'string' && payload.reason.length > 0, 'error needs a reason');
    assert(typeof payload.fallback === 'string' && payload.fallback.length > 0, 'error needs a fallback');
  });
}

// ---- T-16 [F09][RC-6]: the loader must expose the whole availability object

function reachingRoute(recordId) {
  for (const row of factsIndex.routing) {
    if (row.default_record_id === recordId) return { alias: row.alias, arg: undefined };
    if ((row.candidate_record_ids || []).includes(recordId) || (row.capability_record_ids || []).includes(recordId)) {
      return { alias: row.alias, arg: recordId };
    }
  }
  return null;
}

function shardAvailabilityOf(record) {
  const availability = record.availability || {};
  return {
    status: availability.status || null,
    scope: availability.scope || null,
    regions: availability.regions || null,
    sunset_on: availability.sunset_on === undefined ? null : availability.sunset_on,
  };
}

check('T-16 [F09][RC-6] route claude-frontier --record anthropic.claude-mythos-5.app carries scope+regions', () => {
  const result = loader.route('claude-frontier', 'anthropic.claude-mythos-5.app');
  assert(result.selected, 'route claude-frontier --record anthropic.claude-mythos-5.app must resolve a record');
  const availability = result.selected.availability;
  assert(Array.isArray(availability.scope), `availability.scope must be an array, got ${JSON.stringify(availability.scope)}`);
  assert(Array.isArray(availability.regions), `availability.regions must be an array, got ${JSON.stringify(availability.regions)}`);
  assert(availability.regions.includes('verified-organizations'), `availability.regions must include "verified-organizations"; got ${JSON.stringify(availability.regions)}`);
});

check('T-16 [F09][RC-6] every record: loader availability deep-equals the shard availability object', () => {
  const mismatches = [];
  const seen = new Set();
  for (const [id, { record }] of recordsById) {
    const reach = reachingRoute(id);
    if (!reach) { mismatches.push(`${id}: not reachable through any routing row (default/candidate/capability)`); continue; }
    if (seen.has(id)) continue;
    seen.add(id);
    const result = reach.arg ? loader.route(reach.alias, reach.arg) : loader.route(reach.alias);
    const actual = result.selected ? result.selected.availability : null;
    const expected = shardAvailabilityOf(record);
    const found = diff(actual, expected);
    if (found) mismatches.push(`${id} (via route ${reach.alias}${reach.arg ? ` --record ${reach.arg}` : ''}): ${found}`);
  }
  assert(
    mismatches.length === 0,
    `availability mismatches for ${mismatches.length} record(s):\n  ${mismatches.slice(0, 25).join('\n  ')}${mismatches.length > 25 ? `\n  ... and ${mismatches.length - 25} more` : ''}`,
  );
});

check('the CLI prints the same JSON the module returns', () => {
  const result = runCli(['route', 'claude-code']);
  assert(result.status === 0, `exit code ${result.status}`);
  const found = diff(JSON.parse(result.stdout), loader.route('claude-code'));
  assert(!found, found || '');
});

check('--help prints usage and exits 0', () => {
  const result = runCli(['--help']);
  assert(result.status === 0, `exit code ${result.status}`);
  assert(/route <alias>/.test(result.stdout), 'usage must list the route subcommand');
});

// ---- (d) static bans on the loader source ----------------------------------

const loaderSource = fs.readFileSync(loaderFile, 'utf8');
for (const banned of ['http://', 'https://', 'child_process', 'fs.write', 'writeFileSync', "require('net')"]) {
  check(`loader source contains no ${banned}`, () => {
    assert(!loaderSource.includes(banned), `loader must stay read-only and offline: found ${banned}`);
  });
}

// ---- (e) staleness fixtures at both window edges ---------------------------

function fixtureRecord(channel, status, ageDays) {
  return {
    id: 'fixture.record.api',
    channel,
    availability: { status, sunset_on: null },
    last_verified: new Date(TODAY_MS - ageDays * DAY_MS).toISOString().slice(0, 10),
  };
}

const shortWindow = policy.staleness.short_window_days;
const productionWindow = policy.staleness.production_window_days;
const shortChannel = policy.staleness.short_window_channels[0];
const shortStatus = policy.staleness.short_window_statuses[0];

const stalenessCases = [
  ['short window, one day inside', fixtureRecord(shortChannel, 'public', shortWindow - 1), 'fresh', shortWindow],
  ['short window, exactly at the edge', fixtureRecord(shortChannel, 'public', shortWindow), 'fresh', shortWindow],
  ['short window, one day over', fixtureRecord(shortChannel, 'public', shortWindow + 1), 'stale', shortWindow],
  ['short window by status', fixtureRecord('production', shortStatus, shortWindow + 1), 'stale', shortWindow],
  ['production window, one day inside', fixtureRecord('production', 'public', productionWindow - 1), 'fresh', productionWindow],
  ['production window, exactly at the edge', fixtureRecord('production', 'public', productionWindow), 'fresh', productionWindow],
  ['production window, one day over', fixtureRecord('production', 'public', productionWindow + 1), 'stale', productionWindow],
  ['no window for a retired channel', fixtureRecord('retired', 'unavailable', productionWindow + 500), 'unbounded', null],
];

for (const [name, record, verdict, windowDays] of stalenessCases) {
  check(`staleness: ${name}`, () => {
    const result = loader.staleness(record, policy, TODAY_MS);
    const found = diff(result, {
      last_verified: record.last_verified,
      age_days: Math.floor((TODAY_MS - Date.parse(`${record.last_verified}T00:00:00Z`)) / DAY_MS),
      window_days: windowDays,
      verdict,
    });
    assert(!found, found || '');
  });
}

// Surface and endpoint differences that must survive the actual context loader.
check('[PMO-03] OpenAI model, surface, intelligence, and runtime capabilities stay distinct', () => {
  const chat = loader.route('chatgpt chat');
  const work = loader.route('chatgpt work');
  const codex = loader.route('codex');
  assert(chat.selected.model_id === 'gpt-6-astra', 'Work defaults must not replace the Chat model');
  assert(work.selected.model_id === 'gpt-6.2-sol' && work.selected.surface === 'app', 'Work must load its current model binding');
  assert(codex.selected.model_id === 'gpt-6.2-sol' && codex.selected.surface === 'codex', 'Codex must load its own binding');
  const getClaim = (record, key) => record.claims.find((item) => item.key === key)?.value;
  assert(getClaim(work.selected, 'app_modes').unsupported_surfaces.includes('Chat'), 'a Work model must retain its Chat exclusion');
  assert(getClaim(work.selected, 'eligibility').requires, 'access prerequisites must reach the prompt author');
  assert(work.selected.model_id && !work.selected.claims.some((item) => item.key === 'model_id'), 'model identity remains a top-level record field, separate from Work mode settings');
  assert(work.selected.model_id === codex.selected.model_id && work.selected.id !== codex.selected.id, 'the same model identity must remain distinct across app and Codex surfaces');
  const workModes = getClaim(work.selected, 'app_modes');
  const codexModes = getClaim(codex.selected, 'app_modes');
  // Ultra is a per-model capability. The defaults moved to GPT-6.2 Sol on
  // 2026-12-04, and its pages do not say whether it offers Ultra, so the routed
  // default must not claim it while still scoping access; the documented Sol 6.1
  // Ultra contract is checked on its explicit records.
  assert(workModes.ultra_supported !== true && /eligible accounts|account|workspace/i.test(workModes.ultra_access), 'Work Ultra availability must be capability-scoped, not assumed for the default');
  assert(codexModes.ultra_supported !== true && /\/model|client|settings/i.test(codexModes.ultra_access), 'Codex Ultra configuration must stay attached to Codex capability');
  assert(!getClaim(codex.selected, 'effort_levels').includes('ultra'), 'an undocumented Ultra effort must not reach the prompt author');
  const sol61Work = loader.route('chatgpt work', 'openai.gpt-6-1-sol.app').selected;
  const sol61Codex = loader.route('codex', 'openai.gpt-6-1-sol.codex').selected;
  assert(sol61Work && sol61Codex, 'GPT-6.1 Sol must stay selectable on Work and Codex');
  assert(getClaim(sol61Work, 'app_modes').ultra_supported === true && /account|client|workspace/i.test(getClaim(sol61Work, 'app_modes').ultra_access), 'Sol 6.1 Work Ultra availability must be capability-scoped');
  assert(getClaim(sol61Codex, 'app_modes').ultra_supported === true && /client|settings/i.test(getClaim(sol61Codex, 'app_modes').ultra_access), 'Sol 6.1 Codex Ultra configuration must stay attached to Codex capability');
  assert(getClaim(sol61Codex, 'effort_levels').includes('ultra'), '[P2] Codex routing must expose the supported Sol 6.1 ultra effort to the prompt author');
  assert(!getClaim(work.selected, 'effort_levels').includes('Ultra'), 'Work Ultra must not be inserted into the model effort enum');
  assert(/not an API reasoning\.effort value/i.test(workModes.ultra_access), 'Work Ultra must remain app intelligence rather than an API reasoning value');
  assert(/Explicit request/.test(workModes.parallel_subagents), 'Sol Work must retain the explicit delegation trigger outside Ultra');
  assert(/Direct request|Explicit request/i.test(codexModes.parallel_subagents) && /AGENTS\.md|skill/i.test(codexModes.parallel_subagents), 'Codex delegation must follow a user request or applicable instructions');
  for (const [alias, id, surface] of [
    ['gpt-6.1-sol', 'openai.gpt-6-1-sol.api', 'api'],
    ['gpt-6-sol', 'openai.gpt-6-sol.codex', 'codex'],
    ['gpt-6-luna', 'openai.gpt-6-luna.app', 'app'],
  ]) {
    assert(loader.route(alias).selected === null, `${alias} must wait for a surface`);
    const selected = loader.route(alias, id).selected;
    assert(selected.id === id && selected.surface === surface, 'explicit older/model-specific targets must survive');
    assert(!chat.candidates.includes(id), 'new Sol/Luna models must not enter Chat');
  }
  const sol = loader.route('openai-api', 'openai.gpt-6-1-sol.api').selected;
  const luna = loader.route('openai-api', 'openai.gpt-6-luna.api').selected;
  const lunaWork = loader.route('gpt-6-luna', 'openai.gpt-6-luna.app').selected;
  const lunaCodex = loader.route('gpt-6-luna', 'openai.gpt-6-luna.codex').selected;
  assert(!getClaim(sol, 'reasoning_effort_values').includes('none'), 'Sol 6.1 must reject none effort');
  assert(!getClaim(sol, 'reasoning_effort_values').includes('minimal'), 'Sol 6.1 must reject minimal effort');
  assert(!getClaim(sol, 'reasoning_effort_values').includes('ultra'), 'Codex Ultra must not leak into API reasoning-effort values');
  assert(!getClaim(lunaCodex, 'effort_levels').includes('ultra'), 'Luna Codex must not inherit Sol Ultra support');
  assert(getClaim(luna, 'reasoning_effort_values').includes('none'), 'Luna must preserve its direct mode');
  for (const [surface, record] of [['Work', lunaWork], ['Codex', lunaCodex]]) {
    const modes = getClaim(record, 'app_modes');
    assert(modes.ultra_supported === false, `${surface} Luna record must keep Ultra unavailable`);
    assert(typeof modes.parallel_subagents === 'string' && modes.parallel_subagents.length > 0, `${surface} Luna must retain its delegation trigger without Ultra`);
    assert(/does not disable|does not require|not disable|not require/i.test(modes.ultra_access), `${surface} Luna must distinguish no Ultra from no delegation`);
  }
  assert(getClaim(sol, 'preferred_api') === 'responses', 'tool workflows must retain Responses routing');
  for (const [route, capability] of [[work, 'openai.work-runtime.app'], [codex, 'openai.codex-runtime.codex']]) {
    assert(route.capabilities.includes(capability), 'runtime mechanics must be discoverable');
    const loaded = loader.route(route.alias, capability).selected;
    assert(getClaim(loaded, 'agent_tools') && getClaim(loaded, 'mode_values'), 'capability selection must return delegation and Goal controls');
  }
  const beta = loader.route('responses-multi-agent');
  assert(beta.selected.id === 'openai.gpt-6-1-sol.api', 'beta must use its documented Sol 6.1 binding');
  assert(!beta.candidates.includes('openai.gpt-6-astra.api') && !beta.candidates.includes('openai.gpt-6-luna.api'), 'beta support must not be inferred across the family');
  assert(loader.section('references/modes/openai-workflows.md', 'Goals and long-running work').text.length > 0, 'conditional Goal guidance must load from the shipped manifest');
});

check('provider refresh preserves legacy targets and region-gated deployments', () => {
  const current = loader.route('claude');
  assert(current.selected.model_id === 'claude-opus-5-5' && current.selected.channel === 'production', 'generic Claude must load the current production Opus');
  const legacy = loader.route('opus 5');
  assert(legacy.selected === null, 'an explicit legacy family must not create an eligible generic default');
  const requested = loader.route('opus 5', 'anthropic.claude-opus-5.api');
  assert(requested.selected.model_id === 'claude-opus-5' && requested.selected.channel === 'legacy', 'an explicit older API target must remain selectable');
  const veo = loader.route('veo');
  assert(veo.selected === null, 'Veo must resolve the receiving deployment before selecting a region-gated model');
  const vertex = loader.route('veo', 'google.veo-3-1-generate-001.video-api').selected;
  assert(vertex.channel === 'production' && vertex.availability.status === 'region_gated', 'GA status must not erase regional eligibility');
  assert(JSON.stringify(vertex.availability.regions) === JSON.stringify(['us-central1']), 'the loader must preserve the documented Vertex region');
});

// ---- (f) the comparison must be able to bite -------------------------------

check('drift injection is caught', () => {
  const row = factsIndex.routing.find((entry) => entry.default_record_id);
  const drifted = JSON.parse(JSON.stringify(expectedRoute(row)));
  drifted.default = 'vendor.some-other-model.api';
  assert(diff(loader.route(row.alias), drifted), 'a mutated default must not compare equal');

  const shifted = JSON.parse(JSON.stringify(expectedRoute(row)));
  shifted.staleness.age_days += 1;
  assert(diff(loader.route(row.alias), shifted), 'a mutated age must not compare equal');

  const trimmed = sections(readText('references/templates.md')).find((entry) => /^Template M\b/.test(entry.text));
  assert(diff(loader.template('M'), { ...trimmed, file: 'references/templates.md', heading: trimmed.text, bytes: 239, text: trimmed.body }),
    'a mutated byte count must not compare equal');
});

if (failed) {
  console.error(`\n${failed}/${passed + failed} loader tests failed`);
  process.exitCode = 1;
} else {
  console.log(`OK: ${passed}/${passed} loader tests passed`);
}
