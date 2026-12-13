#!/usr/bin/env node
// Offline tests for the reference context loader (references/scripts/pm-load.js).
//
// Every expectation is rebuilt here from the tracked files with an independent
// parse; the loader is never asked to confirm itself. The clock is pinned so
// staleness verdicts cannot drift with the calendar.

'use strict';

const fs = require('fs');
const os = require('os');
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

// ---- (c1) a multi-word alias split by the shell -----------------------------
// Requirement: SKILL.md shows route "<alias>", but a caller that copies a
// multi-word alias unquoted (route chatgpt work) hands the loader several
// words. The words left after --record <id> form one alias, so the unquoted
// call gives the same output as the quoted one, wherever --record stands.

const multiWordAliases = factsIndex.routing.map((row) => row.alias).filter((alias) => /\s/.test(alias));

check('cli: every multi-word alias resolves the same unquoted as quoted', () => {
  assert(multiWordAliases.length > 0, 'the registry has no multi-word alias to check');
  for (const alias of multiWordAliases) {
    const quoted = runCli(['route', alias]).stdout;
    const unquoted = runCli(['route', ...alias.split(/\s+/)]).stdout;
    assert(JSON.parse(quoted).alias === alias, `route "${alias}" did not resolve: ${quoted.slice(0, 160)}`);
    assert(unquoted === quoted, `route ${alias} (unquoted) differs from route "${alias}": ${unquoted.slice(0, 160)}`);
  }
});

check('cli: --record before, between or after the words of an unquoted alias', () => {
  // A candidate that is not the default: the output differs from a call that lost --record.
  const row = factsIndex.routing.find((entry) => /\s/.test(entry.alias)
    && (entry.candidate_record_ids || []).some((id) => id !== entry.default_record_id));
  assert(row, 'no multi-word alias with a non-default candidate');
  const record = row.candidate_record_ids.find((id) => id !== row.default_record_id);
  const words = row.alias.split(/\s+/);
  const expected = runCli(['route', row.alias, '--record', record]).stdout;
  const payload = JSON.parse(expected);
  assert(payload.alias === row.alias && payload.selected && payload.selected.id === record,
    `route "${row.alias}" --record ${record} did not select it: ${expected.slice(0, 160)}`);
  assert(runCli(['route', row.alias]).stdout !== expected, `the default of ${row.alias} gives the same output as --record ${record}`);
  const orders = [
    ['--record', record, ...words],
    [words[0], '--record', record, ...words.slice(1)],
    [...words, '--record', record],
  ];
  for (const order of orders) {
    const found = runCli(['route', ...order]).stdout;
    assert(found === expected, `route ${order.join(' ')} differs from the quoted call: ${found.slice(0, 160)}`);
  }
});

check('cli: words of an alias with empty or extra whitespace; an unknown option is an error', () => {
  const quoted = runCli(['route', 'chatgpt work']).stdout;
  for (const args of [['chatgpt', '', 'work'], ['chatgpt ', 'work'], ['', 'chatgpt', 'work']]) {
    const found = runCli(['route', ...args]).stdout;
    assert(found === quoted, `route ${JSON.stringify(args)} differs from route "chatgpt work": ${found.slice(0, 160)}`);
  }
  for (const option of ['--record=x', '--json', '--']) {
    const payload = JSON.parse(runCli(['route', 'chatgpt', 'work', option]).stdout);
    assert(payload.status === 'error' && payload.reason === `unknown option: ${option}`, `route chatgpt work ${option}: ${JSON.stringify(payload.reason)}`);
  }
});

check('cli: unquoted research-mode words still give the research_mode hint', () => {
  const payload = JSON.parse(runCli(['route', 'chatgpt', 'deep', 'research']).stdout);
  assert(payload.status === 'error' && payload.reason === 'unknown route alias: chatgpt deep research', `reason ${JSON.stringify(payload.reason)}`);
  assert(payload.research_mode && payload.research_mode.route === 'chatgpt work', `research_mode ${JSON.stringify(payload.research_mode)}`);
});

// ---- (c2) unknown alias that names a registry record ------------------------
// Requirement: when route <X> misses every alias but X names a registry record
// (its id, its model_id, or a display name normalised to the model_id), the
// error stays an error, says it is a record and not a route, and lists
// matches [{record, routes}] so the caller retries with --record. It never
// selects. Every expectation below is rebuilt from index.json and the shards.

const PLAIN_FALLBACK = 'read references/facts/index.json, then the shard listed there';

const registryRecords = [];
for (const shard of factsIndex.shards || []) {
  const parsed = readJson(skillRoot, 'references/facts', shard.path);
  for (const record of parsed.records || []) registryRecords.push(record);
}

const linkedRouteAliases = new Set();
for (const file of profileFiles) {
  for (const match of readText(file).matchAll(routeLink)) linkedRouteAliases.add(match[1].trim().toLowerCase());
}

function recordNamedBy(record, query) {
  const lower = query.trim().toLowerCase();
  // Edge punctuation ("Opus 5.5.") is not part of the name.
  const slug = lower.split(/[\s._]+/).join('-').split('-').filter((part) => part.length > 0).join('-');
  if (String(record.id || '').toLowerCase() === lower) return true;
  // Both sides normalised: a model_id such as gemini-3.7-flash is named by
  // itself and by "Gemini 3.7 Flash".
  const model = String(record.model_id || '').toLowerCase().split(/[\s._]+/).join('-');
  if (!model) return false;
  if (model === slug) return true;
  // A bare word (flash, pro, api) or a one-part fragment (4b, 8k) names no record:
  // a suffix match needs a letter, a digit and at least two parts.
  const parts = slug.split('-').filter((part) => part.length > 0);
  return /[a-z]/.test(slug) && /[0-9]/.test(slug) && parts.length >= 2 && model.endsWith(`-${slug}`);
}

function routesReaching(recordId) {
  return factsIndex.routing
    .filter((row) => (row.candidate_record_ids || []).includes(recordId)
      || (row.capability_record_ids || []).includes(recordId))
    .map((row) => row.alias);
}

function expectedMatches(query) {
  const out = [];
  for (const record of registryRecords) {
    if (!recordNamedBy(record, query)) continue;
    const reaching = routesReaching(record.id);
    const linked = reaching.filter((alias) => linkedRouteAliases.has(String(alias).toLowerCase()));
    const routes = linked.length ? linked : reaching;
    if (routes.length) out.push({ record: record.id, routes });
  }
  return out;
}

// Order-insensitive form: the requirement fixes membership, not ordering.
function canonicalMatches(matches) {
  return (matches || []).map((m) => ({ record: m.record, routes: [...m.routes].map(String).sort() }))
    .sort((a, b) => (a.record < b.record ? -1 : a.record > b.record ? 1 : 0));
}

const isAlias = (query) => factsIndex.routing.some((row) => String(row.alias).toLowerCase() === query.trim().toLowerCase());

const opusRecord = registryRecords.find((record) => String(record.model_id || '').toLowerCase() === 'claude-opus-5-5');
const recordByModel = (modelId) => registryRecords.find((record) => String(record.model_id || '').toLowerCase() === modelId);
// [query, model_id of the record it must name]; the record itself comes from the registry.
const recordQueries = [
  ['Claude Opus 5.5', 'claude-opus-5-5'], ['opus 5.5', 'claude-opus-5-5'], ['claude-opus-5-5', 'claude-opus-5-5'],
  ['CLAUDE_OPUS_5_5', 'claude-opus-5-5'], ['  Claude  Opus 5.5 ', 'claude-opus-5-5'],
  // Dotted model_ids: the record is named by its own model_id and by its display name.
  // Production records, so a refresh that prunes deprecated ones keeps the fixture.
  ['GPT 6.1 Terra', 'gpt-6.1-terra'], ['gpt 6.1 terra', 'gpt-6.1-terra'], ['gpt-5.5', 'gpt-5.5'],
  // A one-part tail names nothing alone, but the full name still does.
  ['Kimi K3', 'kimi-k3'], ['klein 4b', 'flux-2-klein-4b'], ['v1 8k', 'moonshot-v1-8k'],
  // Edge punctuation does not break the name.
  ['Opus 5.5.', 'claude-opus-5-5'], ['kimi-k3-', 'kimi-k3'], ['klein - 4b', 'flux-2-klein-4b'], ['opus - 5.5', 'claude-opus-5-5'],
].concat(opusRecord ? [[opusRecord.id, 'claude-opus-5-5'], [`  ${opusRecord.id.toUpperCase()}  `, 'claude-opus-5-5']] : []);

// Each route must appear in the fallback as a whole list item, not as a substring
// of a longer alias (claude inside claude-code).
function fallbackListsRoute(fallback, alias) {
  const escaped = String(alias).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`[\\s(:,]${escaped}[,;)]`).test(fallback) || new RegExp(`[\\s(:,]${escaped}$`).test(fallback);
}

check('record-name fixture: the registry has a claude-opus-5-5 record reached by a route', () => {
  assert(opusRecord, 'no record with model_id claude-opus-5-5 in the shards listed by index.json');
  assert(routesReaching(opusRecord.id).length > 0, `${opusRecord.id} is reached by no routing row`);
});

for (const [query, modelId] of recordQueries) {
  check(`record-name alias: ${JSON.stringify(query)} lists matches and never selects`, () => {
    assert(!isAlias(query), `${query} is a real alias; fixture is wrong`);
    const expected = expectedMatches(query);
    assert(expected.length > 0, `oracle found no record for ${query}`);
    const target = recordByModel(modelId);
    assert(target, `no record with model_id ${modelId} in the shards listed by index.json`);
    assert(expected.some((m) => m.record === target.id), `oracle missed ${target.id} for ${query}`);
    const result = runCli(['route', query]);
    assert(result.status === 0, `exit code ${result.status}, stderr: ${result.stderr.trim()}`);
    const payload = JSON.parse(result.stdout);
    assert(payload.status === 'error', `expected status error, got ${String(payload.status)}`);
    assert(payload.reason === `unknown route alias: ${query}`, `reason was ${JSON.stringify(payload.reason)}`);
    const extra = Object.keys(payload).filter((key) => !['status', 'reason', 'fallback', 'matches'].includes(key));
    assert(extra.length === 0, `unexpected keys (the loader must not pick a row): ${extra.join(', ')}`);
    const found = diff(canonicalMatches(payload.matches), canonicalMatches(expected));
    assert(!found, `matches: ${found}`);
    assert(payload.fallback !== PLAIN_FALLBACK, 'fallback must not be the generic index fallback');
    assert(/not a route/i.test(payload.fallback), 'fallback must say the string names a record, not a route');
    assert(payload.fallback.includes('--record'), 'fallback must tell the caller to pass --record');
    assert(/route <alias>/.test(payload.fallback), 'fallback must show route <alias> --record <id>');
    for (const match of expected) {
      assert(payload.fallback.includes(match.record), `fallback must name ${match.record}`);
      for (const alias of match.routes) {
        assert(fallbackListsRoute(payload.fallback, alias), `fallback must list route ${alias} for ${match.record}`);
      }
    }
  });
}

// An anchor that does not reuse the oracle: if the matching rule and the oracle
// drifted together, this fixed expectation still fails.
check('record-name alias: fixed anchor for "Claude Opus 5.5"', () => {
  const payload = JSON.parse(runCli(['route', 'Claude Opus 5.5']).stdout);
  const ids = (payload.matches || []).map((match) => match.record).sort();
  const want = ['anthropic.claude-opus-5-5.api', 'anthropic.claude-opus-5-5.app'];
  assert(JSON.stringify(ids) === JSON.stringify(want), `matches were ${JSON.stringify(ids)}`);
  assert(payload.matches.every((match) => match.routes.includes('claude')), 'route claude must be offered for each Opus 5.5 record');
  assert(!JSON.parse(runCli(['route', 'claude-opus-5.5x']).stdout).matches, 'a near-miss name must not match');
});

check('record-name alias: only profile-linked routes are listed when any reach the record', () => {
  const reaching = routesReaching(opusRecord.id);
  const linked = reaching.filter((alias) => linkedRouteAliases.has(String(alias).toLowerCase()));
  assert(linked.length > 0 && linked.length < reaching.length,
    `fixture must have both linked and unlinked routes (linked ${linked.length}, reaching ${reaching.length})`);
  const payload = JSON.parse(runCli(['route', 'Claude Opus 5.5']).stdout);
  const listed = (payload.matches || []).find((m) => m.record === opusRecord.id);
  assert(listed, `no match for ${opusRecord.id}`);
  const unlinked = listed.routes.filter((alias) => !linkedRouteAliases.has(String(alias).toLowerCase()));
  assert(unlinked.length === 0, `routes not linked from any profile were listed: ${unlinked.join(', ')}`);
});

// Every route the error offers must actually accept the record: whole registry,
// one query per record id, in process.
check('record-name alias: every offered route works with --record <record>', () => {
  let verified = 0;
  for (const record of registryRecords) {
    if (!record || !record.id || isAlias(record.id)) continue;
    const expected = expectedMatches(record.id);
    let thrown = null;
    try { loader.route(record.id); } catch (error) { thrown = error; }
    assert(thrown && thrown.reason === `unknown route alias: ${record.id}`, `route ${record.id}: expected unknown alias`);
    const found = diff(canonicalMatches(thrown.matches), canonicalMatches(expected));
    assert(!found, `route ${record.id}: ${found}`);
    if (!expected.length) {
      assert(thrown.fallback === PLAIN_FALLBACK, `route ${record.id}: expected the plain fallback`);
      continue;
    }
    for (const match of thrown.matches) {
      for (const alias of match.routes) {
        let routed = null;
        try { routed = loader.route(alias, match.record); } catch (error) {
          throw new Error(`route ${alias} --record ${match.record}: ${error.reason || error.message}`);
        }
        assert(routed.selected && routed.selected.id === match.record,
          `route ${alias} --record ${match.record} selected ${routed.selected && routed.selected.id}`);
        verified++;
      }
    }
  }
  assert(verified > 0, 'no offered route was verified');
});

// The same contract across the whole registry, in process: query each model_id.
check('record-name alias: every model_id in the registry yields the oracle matches', () => {
  let probed = 0;
  for (const model of new Set(registryRecords.map((record) => record.model_id).filter(Boolean))) {
    if (isAlias(model)) continue;
    const expected = expectedMatches(model);
    let thrown = null;
    try { loader.route(model); } catch (error) { thrown = error; }
    assert(thrown, `route ${model} did not fail`);
    assert(thrown.reason === `unknown route alias: ${model}`, `route ${model}: reason ${thrown.reason}`);
    if (!expected.length) {
      assert(!thrown.matches, `route ${model}: matches given for a record no route reaches`);
      assert(thrown.fallback === PLAIN_FALLBACK, `route ${model}: expected the plain fallback`);
      continue;
    }
    const found = diff(canonicalMatches(thrown.matches), canonicalMatches(expected));
    assert(!found, `route ${model}: ${found}`);
    probed++;
  }
  assert(probed > 0, 'no model_id produced matches');
});

// One-part fragments with a letter and a digit (sizes, context windows, version
// tails) end some model_ids but name no record on their own.
for (const query of ['no-such-alias', 'exa', '5.5', 'flash', 'pro', 'api', 'slides', 'code', 'sol', 'chat', 'family', 'preview',
  '4b', '8k', '32k', 'k3', 'v3', '6v', '-k3', 'k3-', '.k3']) {
  check(`non-record alias: ${JSON.stringify(query)} keeps the plain fallback`, () => {
    assert(!isAlias(query), `${query} is a real alias; fixture is wrong`);
    assert(expectedMatches(query).length === 0, `oracle says ${query} names a record`);
    const result = runCli(['route', query]);
    assert(result.status === 0, `exit code ${result.status}`);
    const payload = JSON.parse(result.stdout);
    assert(payload.status === 'error', 'expected status error');
    assert(payload.reason === `unknown route alias: ${query}`, `reason was ${JSON.stringify(payload.reason)}`);
    assert(payload.fallback === PLAIN_FALLBACK, `fallback was ${JSON.stringify(payload.fallback)}`);
    assert(!('matches' in payload), 'no matches for a string that names no record');
  });
}

// ---- (c3) route alias plus research-mode words ------------------------------
// Requirement (spec 0012, round 2): route <X>, where X is no alias and names no
// record, but X minus research-mode words (whole words only) and filler is
//  - the Fact lookup alias of a Routing index row of tool-profiles.md that
//    links research-browser as its primary profile or in its add-on column, or
//  - an alias that carries research_alias in index.json, or
//  - the alias such a row's research_alias points to,
// prints an error with research_mode {route, add_on: research-browser, template:
// N}, route being the matched alias's research_alias when it has one. No matches,
// no selection. Every other row (hosted-text rows without research-browser,
// media, coding, builders, workflows) keeps the plain fallback. Expectations below come from tool-profiles.md and index.json.

const RESEARCH_ADD_ON = 'references/profiles/research-browser.md';

const researchRowAliases = new Set();
for (const line of readText('references/tool-profiles.md').split('\n')) {
  if (!/^\| \*\*/.test(line)) continue;
  const cells = line.split(/(?<!\\)\|/).slice(1, -1).map((cell) => cell.trim());
  if (cells.length !== 5) continue;
  const named = [cells[2], cells[4]].some((cell) => /\(profiles\/research-browser\.md\)/.test(cell));
  if (!named) continue;
  for (const match of cells[3].matchAll(/route: `([^`]+)`/g)) researchRowAliases.add(match[1].trim().toLowerCase());
}
const routingByAlias = new Map(factsIndex.routing.map((row) => [String(row.alias).toLowerCase(), row]));

function researchEligible(alias) {
  const row = routingByAlias.get(alias);
  if (!row) return false;
  if (researchRowAliases.has(alias) || typeof row.research_alias === 'string') return true;
  return factsIndex.routing.some((other) => researchRowAliases.has(String(other.alias).toLowerCase())
    && other.research_alias === row.alias);
}
const expectedResearchRoute = (alias) => {
  const row = routingByAlias.get(alias);
  return typeof row.research_alias === 'string' ? row.research_alias : row.alias;
};

// Minimal shell tokenizer: whitespace splits, "..." and '...' group.
function shellWords(text) {
  const words = [];
  for (const match of text.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)) words.push(match[1] ?? match[2] ?? match[3]);
  return words;
}

// "run route <args> (" or up to the first comma/semicolon: the command the fallback tells the caller to run.
function fallbackCommandArgs(fallback) {
  const match = fallback.match(/\brun (route(?:\s+(?:"[^"]*"|'[^']*'|[^\s"'(,;]+))+)/);
  return match ? shellWords(match[1]) : null;
}

function researchProblems(payload, query, route) {
  const problems = [];
  if (payload.reason !== `unknown route alias: ${query}`) problems.push(`reason ${JSON.stringify(payload.reason)}`);
  if (payload.matches !== undefined) problems.push('matches must be absent');
  const found = diff(payload.researchMode || payload.research_mode, { route, add_on: RESEARCH_ADD_ON, template: 'N' });
  if (found) problems.push(`research_mode: ${found}`);
  const fallback = String(payload.fallback || '');
  if (!/research request/i.test(fallback)) problems.push('fallback must say it is a research request');
  if (!/not a route alias/i.test(fallback)) problems.push('fallback must say it is not a route alias');
  if (!fallback.includes(`route "${route}"`)) problems.push(`fallback must name route "${route}" (quoted)`);
  // The command in the fallback, split as shell arguments, must resolve the route.
  const args = fallbackCommandArgs(fallback);
  if (!args || args[0] !== 'route') problems.push('fallback has no "run route ..." command');
  else {
    try {
      const routed = loader.route(...args.slice(1));
      if (!routed || routed.alias !== route) problems.push(`${args.join(' | ')} resolved ${routed && routed.alias}`);
    } catch (error) { problems.push(`fallback command ${JSON.stringify(args)} fails: ${error.reason || error.message}`); }
  }
  if (!fallback.includes(RESEARCH_ADD_ON)) problems.push(`fallback must name ${RESEARCH_ADD_ON}`);
  if (!/template N\b/i.test(fallback)) problems.push('fallback must name template N');
  return problems;
}

check('research-mode oracle: research-browser rows found in tool-profiles.md; research_alias names a real alias', () => {
  for (const alias of ['claude', 'chatgpt', 'grok', 'gemini', 'kimi', 'perplexity']) {
    assert(researchRowAliases.has(alias), `${alias} is not a Fact lookup alias of a row naming research-browser`);
  }
  for (const alias of ['deepseek', 'qwen', 'glm', 'advisor', 'managed-agents', 'openai-api', 'image', 'video', 'codex', 'claude-code', 'gamma', 'kimi code', 'zcode']) {
    assert(!researchRowAliases.has(alias), `${alias} must not be a research row alias`);
  }
  for (const row of factsIndex.routing) {
    if (row.research_alias === undefined) continue;
    assert(routingByAlias.has(String(row.research_alias).toLowerCase()) && row.research_alias !== row.alias,
      `${row.alias}: research_alias ${row.research_alias} names no other alias`);
  }
});

// Fixed anchors through the CLI. The expected route comes from index.json; the
// one literal anchor below pins ChatGPT deep research to chatgpt work.
check('research-mode anchor: index.json sends chatgpt research to chatgpt work', () => {
  assert(expectedResearchRoute('chatgpt') === 'chatgpt work', `chatgpt research_alias is ${routingByAlias.get('chatgpt').research_alias}`);
  assert(expectedResearchRoute('chatgpt chat') === 'chatgpt work', 'chatgpt chat must carry research_alias chatgpt work');
});

for (const [query, alias] of [
  ['ChatGPT deep research', 'chatgpt'], ['deep research в ChatGPT', 'chatgpt'], ['chatgpt chat deep research', 'chatgpt chat'],
  ['chatgpt work deep research', 'chatgpt work'], ['глубокое исследование в ChatGPT', 'chatgpt'],
  ['chatgpt-deep-research', 'chatgpt'], ['ChatGPT deep research?', 'chatgpt'], ['дип ресёрч в ChatGPT', 'chatgpt'],
  ['Claude Research', 'claude'], ['дип рисерч claude', 'claude'], ['Gemini Deep Research', 'gemini'],
  ['ресёрч в gemini', 'gemini'], ['deep researcher grok', 'grok'],
]) {
  check(`research-mode alias: ${JSON.stringify(query)} -> research_mode for ${alias}`, () => {
    assert(!isAlias(query) && expectedMatches(query).length === 0, `${query} is an alias or names a record; fixture is wrong`);
    assert(researchEligible(alias), `oracle: ${alias} is not research-eligible; fixture is wrong`);
    const route = expectedResearchRoute(alias);
    const result = runCli(['route', query]);
    assert(result.status === 0, `exit code ${result.status}`);
    const payload = JSON.parse(result.stdout);
    assert(payload.status === 'error', `expected status error, got ${String(payload.status)}`);
    const keys = Object.keys(payload).sort().join(',');
    assert(keys === 'fallback,reason,research_mode,status', `keys ${keys} (no matches, no selection)`);
    const problems = researchProblems(payload, query, route);
    assert(problems.length === 0, problems.join('; '));
    const args = fallbackCommandArgs(payload.fallback);
    const retry = JSON.parse(runCli(args).stdout);
    assert(retry.status !== 'error' && retry.alias === route, `pm-load.js ${JSON.stringify(args)} must resolve ${route}, got ${JSON.stringify(retry).slice(0, 160)}`);
  });
}

for (const query of ['deep research', 'exa research', 'Deep Research mode', 'глубокое исследование', 'researchgpt',
  'chatgptresearch', 'midjourney deep research', 'image research', 'video deep research', 'codex research',
  'claude-code deep research', 'claude code research', 'gamma research', 'kimi code research', 'zcode research',
  'z.ai deep research', 'DeepSeek deep research', 'qwen research', 'deep research в glm', 'advisor research',
  'managed-agents deep research', 'openai-api research']) {
  check(`research-mode plain: ${JSON.stringify(query)} keeps the plain fallback`, () => {
    assert(!isAlias(query) && expectedMatches(query).length === 0, `${query} is an alias or names a record; fixture is wrong`);
    const payload = JSON.parse(runCli(['route', query]).stdout);
    assert(payload.status === 'error', 'expected status error');
    assert(payload.reason === `unknown route alias: ${query}`, `reason was ${JSON.stringify(payload.reason)}`);
    assert(payload.fallback === PLAIN_FALLBACK, `fallback was ${JSON.stringify(payload.fallback)}`);
    assert(!('matches' in payload) && !('research_mode' in payload), `extra keys: ${Object.keys(payload).join(', ')}`);
  });
}

for (const query of ['kimi-researcher', 'Kimi Researcher', 'sonar-deep-research']) {
  check(`research-mode words naming a record: ${JSON.stringify(query)} keeps matches, no research_mode`, () => {
    const expected = expectedMatches(query);
    assert(expected.length > 0, `oracle found no record for ${query}; fixture is wrong`);
    const payload = JSON.parse(runCli(['route', query]).stdout);
    assert(payload.status === 'error', 'expected status error');
    assert(!('research_mode' in payload), 'a record name must not carry research_mode');
    const found = diff(canonicalMatches(payload.matches), canonicalMatches(expected));
    assert(!found, `matches: ${found}`);
  });
}

// Whole routing table, in process (no child per query).
const researchShapes = [
  (alias) => `${alias} deep research`,
  (alias) => `deep research в ${alias}`,
  (alias) => `${alias} Research`,
  (alias) => `глубокое исследование через ${alias}`,
  (alias) => `${alias.toUpperCase()} DEEP RESEARCH MODE`,
  (alias) => `${alias}-deep-research`,
  (alias) => `${alias} — deep research?`,
  (alias) => `дип ресёрч ${alias}`,
  (alias) => `deep researcher ${alias}`,
];

check('research-mode sweep: every routing alias plus mode words follows the profile rule', () => {
  const failures = [];
  let eligible = 0;
  let plain = 0;
  for (const alias of routingByAlias.keys()) {
    const wantResearch = researchEligible(alias);
    for (const shape of researchShapes) {
      const query = shape(alias);
      if (isAlias(query) || expectedMatches(query).length) continue;
      let thrown = null;
      try { loader.route(query); } catch (error) { thrown = error; }
      if (!thrown) { failures.push(`${JSON.stringify(query)}: resolved instead of an error`); continue; }
      if (wantResearch) {
        eligible++;
        const problems = researchProblems(thrown, query, expectedResearchRoute(alias));
        if (problems.length) failures.push(`${JSON.stringify(query)}: ${problems.join('; ')}`);
      } else {
        plain++;
        if (thrown.researchMode !== undefined) failures.push(`${JSON.stringify(query)}: research_mode ${JSON.stringify(thrown.researchMode)} for a non-text row`);
        else if (thrown.fallback !== PLAIN_FALLBACK) failures.push(`${JSON.stringify(query)}: fallback ${JSON.stringify(thrown.fallback)}`);
      }
    }
    if (wantResearch) {
      try { loader.route(expectedResearchRoute(alias)); } catch (error) { failures.push(`route ${expectedResearchRoute(alias)}: ${error.reason || error.message}`); }
    }
  }
  assert(eligible > 0 && plain > 0, `sweep probed ${eligible} research and ${plain} plain queries`);
  assert(failures.length === 0,
    `${failures.length} research-mode failure(s):\n  ${failures.slice(0, 20).join('\n  ')}${failures.length > 20 ? `\n  ... and ${failures.length - 20} more` : ''}`);
});

// Synthetic registries on a copy of the skill tree: the copied loader finds the
// copied runtime-manifest.json two levels above its skill root, as in the plugin.
function withSkillCopy(mutate, body) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-load-c2-'));
  try {
    const copyRoot = path.join(base, 'skills', 'prompt-master');
    fs.cpSync(skillRoot, copyRoot, { recursive: true });
    fs.copyFileSync(path.join(skillRoot, '..', '..', 'runtime-manifest.json'), path.join(base, 'runtime-manifest.json'));
    const factsDir = path.join(copyRoot, 'references/facts');
    const edit = (name, change) => {
      const file = path.join(factsDir, name);
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
      change(parsed);
      fs.writeFileSync(file, JSON.stringify(parsed, null, 2));
    };
    mutate({ factsDir, edit });
    const cli = (args) => {
      const result = spawnSync(process.execPath, [path.join(copyRoot, 'references/scripts/pm-load.js'), ...args], {
        cwd: base, encoding: 'utf8', env: { ...process.env, PM_LOAD_TODAY: TODAY },
      });
      assert(result.status === 0, `copy: exit ${result.status}, stderr: ${(result.stderr || '').trim()}`);
      return JSON.parse(result.stdout);
    };
    body(cli);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
}

const shardOf = (recordId) => path.basename(recordsById.get(recordId).shard);

check('synthetic: a named record no route reaches keeps the plain fallback', () => {
  const reachedRow = factsIndex.routing.find((row) => (row.candidate_record_ids || []).length);
  const shard = shardOf(reachedRow.candidate_record_ids[0]);
  withSkillCopy(({ edit }) => {
    edit(shard, (parsed) => parsed.records.push(
      { id: 'synthetic.orphan-9-9.api', model_id: 'orphan-9-9' },
      { id: 'synthetic.reached-9-9.api', model_id: 'reached-9-9' },
    ));
    edit('index.json', (parsed) => {
      parsed.routing.find((row) => row.alias === reachedRow.alias).candidate_record_ids.push('synthetic.reached-9-9.api');
    });
  }, (cli) => {
    // Positive control: the same copy does produce a hint for a reached record.
    const reached = cli(['route', 'Reached 9.9']);
    assert(Array.isArray(reached.matches) && reached.matches.some((m) => m.record === 'synthetic.reached-9-9.api'),
      `control: no hint for the reached synthetic record: ${JSON.stringify(reached).slice(0, 200)}`);
    for (const query of ['Orphan 9.9', 'orphan-9-9', 'synthetic.orphan-9-9.api']) {
      const payload = cli(['route', query]);
      assert(payload.status === 'error' && payload.reason === `unknown route alias: ${query}`, `${query}: ${payload.reason}`);
      assert(payload.fallback === PLAIN_FALLBACK, `${query}: fallback was ${JSON.stringify(payload.fallback)}`);
      assert(!('matches' in payload), `${query}: matches for a record no route reaches`);
    }
  });
});

check('synthetic: null records and an unparsable shard neither crash nor block the hint', () => {
  const intact = shardOf(opusRecord.id);
  const shards = factsIndex.shards.map((entry) => entry.path).filter((name) => name !== intact);
  const [nullShard, brokenShard] = shards;
  const nullRecord = registryRecords.find((record) => shardOf(record.id) === nullShard && expectedMatches(record.id).length);
  withSkillCopy(({ factsDir, edit }) => {
    edit(nullShard, (parsed) => { parsed.records = [null, ...parsed.records, null]; });
    fs.writeFileSync(path.join(factsDir, brokenShard), '{ "records": [ not json');
  }, (cli) => {
    const nope = cli(['route', 'nope']);
    assert(nope.status === 'error', 'route nope must be an error');
    assert(nope.reason === 'unknown route alias: nope', `reason was ${JSON.stringify(nope.reason)}`);
    assert(nope.fallback === PLAIN_FALLBACK, `fallback was ${JSON.stringify(nope.fallback)}`);
    assert(!('matches' in nope), 'route nope must not carry matches');
    const opus = cli(['route', 'Claude Opus 5.5']);
    const found = diff(canonicalMatches(opus.matches), canonicalMatches(expectedMatches('Claude Opus 5.5')));
    assert(!found, `hint from the intact shard ${intact}: ${found}`);
    if (nullRecord) {
      const hinted = cli(['route', nullRecord.id]);
      assert((hinted.matches || []).some((m) => m.record === nullRecord.id), `hint for ${nullRecord.id} in the null-padded shard`);
    }
  });
});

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

  const query = 'Claude Opus 5.5';
  const thrown = (() => { try { loader.route(query); } catch (error) { return error; } return null; })();
  assert(thrown && Array.isArray(thrown.matches) && thrown.matches.length > 0, `route ${query} gave no matches`);
  const expected = expectedMatches(query);
  assert(!diff(canonicalMatches(thrown.matches), canonicalMatches(expected)), 'baseline matches must compare equal');
  const lostRoute = expected.map((m, i) => ({ record: m.record, routes: i === 0 ? m.routes.slice(1).concat('no-such-route') : m.routes }));
  assert(diff(canonicalMatches(thrown.matches), canonicalMatches(lostRoute)), 'a mutated route list must not compare equal');
  const extraRecord = expected.concat({ record: 'vendor.some-other-model.api', routes: ['claude'] });
  assert(diff(canonicalMatches(thrown.matches), canonicalMatches(extraRecord)), 'an extra matched record must not compare equal');
});

if (failed) {
  console.error(`\n${failed}/${passed + failed} loader tests failed`);
  process.exitCode = 1;
} else {
  console.log(`OK: ${passed}/${passed} loader tests passed`);
}
