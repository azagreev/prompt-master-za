#!/usr/bin/env node
// Adversarial mutation tests for validate-registry.js. All writes are confined
// to a temporary fixture tree; repository runtime files remain read-only.

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { validateMigrationMapDocument, validateRegistry } = require('./validate-registry');

const repoRoot = path.join(__dirname, '..');
const schemaSource = path.join(
  repoRoot,
  'plugins/prompt-master/skills/prompt-master/references/facts/schema.json'
);
const fixtureManifest = JSON.parse(fs.readFileSync(
  path.join(repoRoot, 'tests/registry/fixtures/mutations.json'),
  'utf8'
));
const migrationMap = JSON.parse(fs.readFileSync(
  path.join(repoRoot, 'tests/fixtures/registry/v1.32-to-v1.33-migration-map.json'),
  'utf8'
));
const profileNames = [
  'builders-workflows.md', 'coding-agents.md', 'decompiler-fallback.md',
  'hosted-text.md', 'local-text.md', 'media.md', 'research-browser.md',
];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function writeJson(file, value) {
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function baseRecord(overrides = {}) {
  return {
    id: 'openai.test-model.api',
    vendor: 'openai',
    model_id: 'test-model',
    surface: 'api',
    channel: 'production',
    availability: { status: 'public', scope: ['api'], regions: ['global'], sunset_on: null },
    recommended_for: ['general'],
    routing_default_for: [],
    prompting_constraints: [],
    claims: [],
    last_verified: '2026-07-10',
    source: [{
      url: 'https://developers.openai.com/api/docs/models',
      kind: 'official_docs',
      supports: ['model_id', 'channel', 'availability'],
    }],
    ...overrides,
  };
}

function buildFixture() {
  const skillDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prompt-master-registry-'));
  const references = path.join(skillDir, 'references');
  const facts = path.join(references, 'facts');
  const profiles = path.join(references, 'profiles');
  fs.mkdirSync(facts, { recursive: true });
  fs.mkdirSync(profiles, { recursive: true });
  fs.copyFileSync(schemaSource, path.join(facts, 'schema.json'));
  writeJson(path.join(facts, 'openai.json'), {
    $schema: './schema.json',
    document_type: 'provider_shard',
    provider_family: 'openai',
    records: [baseRecord()],
  });
  writeJson(path.join(facts, 'index.json'), {
    $schema: './schema.json',
    document_type: 'registry_index',
    schema_version: '1.0.0',
    shards: [{ provider_family: 'openai', path: 'openai.json' }],
    routing: [{ alias: 'test', default_record_id: 'openai.test-model.api', candidate_record_ids: ['openai.test-model.api'] }],
  });
  for (const name of profileNames) fs.writeFileSync(path.join(profiles, name), `# ${name}\n`);
  const rows = profileNames.map((name, index) => {
    const fact = index === 3 ? '[route: `test`](facts/index.json)' : 'none (evergreen-only)';
    return `| **Route ${index + 1}** | route-${index + 1} | [${name}](profiles/${name}) | ${fact} | — |`;
  });
  fs.writeFileSync(path.join(references, 'tool-profiles.md'), [
    '# Tool Profiles',
    '| Route (legacy-compatible) | Match / preserved aliases | Primary profile | Fact lookup | Add-on only for explicit composite |',
    '|---|---|---|---|---|',
    ...rows,
    '',
  ].join('\n'));
  return { skillDir, facts, profiles, index: path.join(facts, 'index.json'), shard: path.join(facts, 'openai.json') };
}

function editJson(file, update) {
  const value = readJson(file);
  update(value);
  writeJson(file, value);
}

function secondRecord(overrides = {}) {
  return baseRecord({ id: 'openai.other-model.api', model_id: 'other-model', ...overrides });
}

const mutations = {
  invalidChannel(f) { editJson(f.shard, (v) => { v.records[0].channel = 'nightly'; }); },
  staleRoutingDefault(f) { editJson(f.shard, (v) => { v.records[0].last_verified = '2026-01-01'; }); },
  legacyRoutingDefault(f) { editJson(f.shard, (v) => { v.records[0].channel = 'legacy'; }); },
  invalidAvailability(f) { editJson(f.shard, (v) => { v.records[0].availability.status = 'secret'; }); },
  invalidTag(f) { editJson(f.shard, (v) => { v.records[0].prompting_constraints = ['invented']; }); },
  missingSource(f) { editJson(f.shard, (v) => { delete v.records[0].source; }); },
  unofficialSource(f) { editJson(f.shard, (v) => { v.records[0].source[0].kind = 'community_post'; }); },
  insecureSource(f) { editJson(f.shard, (v) => { v.records[0].source[0].url = 'http://example.test/model'; }); },
  missingDate(f) { editJson(f.shard, (v) => { delete v.records[0].last_verified; }); },
  invalidDate(f) { editJson(f.shard, (v) => { v.records[0].last_verified = '2026-02-30'; }); },
  recordDefault(f) { editJson(f.shard, (v) => { v.records[0].routing_default_for = ['test']; }); },
  duplicateId(f) { editJson(f.shard, (v) => { v.records.push({ ...secondRecord(), id: v.records[0].id }); }); },
  duplicateModelSurface(f) { editJson(f.shard, (v) => { v.records.push(secondRecord({ model_id: v.records[0].model_id })); }); },
  duplicateAlias(f) { editJson(f.index, (v) => { v.routing.push({ ...v.routing[0] }); }); },
  previewDefault(f) { editJson(f.shard, (v) => { v.records[0].channel = 'preview'; }); },
  betaDefault(f) { editJson(f.shard, (v) => { v.records[0].channel = 'beta'; }); },
  limitedDefault(f) { editJson(f.shard, (v) => { v.records[0].availability.status = 'limited'; }); },
  unavailableDefault(f) { editJson(f.shard, (v) => { v.records[0].availability.status = 'unavailable'; }); },
  deprecatedDefault(f) { editJson(f.shard, (v) => { v.records[0].channel = 'deprecated'; }); },
  retiredDefault(f) { editJson(f.shard, (v) => { v.records[0].channel = 'retired'; }); },
  sunsetDefault(f) {
    editJson(f.shard, (v) => {
      v.records[0].availability.status = 'sunset_scheduled';
      v.records[0].availability.sunset_on = '2026-12-01';
    });
  },
  accountDefault(f) { editJson(f.shard, (v) => { v.records[0].availability.status = 'account_gated'; }); },
  // A shutdown that already happened is not "scheduled". The date is compared to
  // today, exactly like the freshness window, so this rule starts failing on its
  // own the day a announced shutdown passes — which is the point.
  pastSunset(f) {
    editJson(f.shard, (v) => {
      v.records[0].availability.status = 'sunset_scheduled';
      v.records[0].availability.sunset_on = '2026-01-01';
    });
    editJson(f.index, (v) => { delete v.routing[0].default_record_id; });
  },
  // The counterpart: once the record is retired the same past date is correct,
  // and must not be flagged — otherwise every shut-down model becomes an error
  // forever.
  retiredPastSunset(f) {
    editJson(f.shard, (v) => {
      v.records[0].channel = 'retired';
      v.records[0].availability.status = 'unavailable';
      v.records[0].availability.sunset_on = '2026-01-01';
    });
    editJson(f.index, (v) => { delete v.routing[0].default_record_id; });
  },
  // The counterpart to accountDefault: gating is only disqualifying for the
  // default. As a candidate the record must stay legal, or the new rule would
  // quietly delete a whole class of reachable models.
  gatedCandidate(f) {
    editJson(f.shard, (v) => {
      const gated = secondRecord();
      gated.availability = { ...gated.availability, status: 'account_gated' };
      v.records.push(gated);
    });
    editJson(f.index, (v) => { v.routing[0].candidate_record_ids.push('openai.other-model.api'); });
  },
  regionDefault(f) { editJson(f.shard, (v) => { v.records[0].availability.status = 'region_gated'; }); },
  latestAccount(f) {
    editJson(f.shard, (v) => { v.records[0].availability.status = 'account_gated'; });
    editJson(f.index, (v) => { v.routing[0].alias = 'latest'; });
    fs.writeFileSync(path.join(f.skillDir, 'references/tool-profiles.md'), fs.readFileSync(path.join(f.skillDir, 'references/tool-profiles.md'), 'utf8').replace('`test`', '`latest`'));
  },
  latestPreview(f) {
    editJson(f.shard, (v) => { v.records[0].channel = 'preview'; });
    editJson(f.index, (v) => { v.routing[0].alias = 'latest'; });
    fs.writeFileSync(path.join(f.skillDir, 'references/tool-profiles.md'), fs.readFileSync(path.join(f.skillDir, 'references/tool-profiles.md'), 'utf8').replace('`test`', '`latest`'));
  },
  stalePreview(f) { setStale(f, 'preview', 'public', 15); },
  staleBeta(f) { setStale(f, 'beta', 'public', 15); },
  staleLimited(f) { setStale(f, 'legacy', 'limited', 15); },
  staleProduction(f) { setStale(f, 'production', 'public', 61); },
  orphanCandidate(f) { editJson(f.index, (v) => { v.routing[0].candidate_record_ids.push('openai.missing.api'); }); },
  orphanCapability(f) { editJson(f.index, (v) => { v.routing[0].capability_record_ids = ['openai.missing.api']; }); },
  capabilityAlsoCandidate(f) { editJson(f.index, (v) => { v.routing[0].capability_record_ids = [v.routing[0].candidate_record_ids[0]]; }); },
  orphanRecord(f) { editJson(f.shard, (v) => { v.records.push(secondRecord()); }); },
  orphanDiskShard(f) { fs.copyFileSync(f.shard, path.join(f.facts, 'extra.json')); },
  missingIndexShard(f) { editJson(f.index, (v) => { v.shards[0].path = 'missing.json'; }); },
  danglingProfileAlias(f) {
    const file = path.join(f.skillDir, 'references/tool-profiles.md');
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('`test`', '`missing`'));
  },
  unreachableProfile(f) {
    const file = path.join(f.skillDir, 'references/tool-profiles.md');
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('[media.md](profiles/media.md)', '[hosted-text.md](profiles/hosted-text.md)'));
  },
  twoAddons(f) {
    const file = path.join(f.skillDir, 'references/tool-profiles.md');
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(
      '| [hosted-text.md](profiles/hosted-text.md) | [route: `test`](facts/index.json) | — |',
      '| [hosted-text.md](profiles/hosted-text.md) | [route: `test`](facts/index.json) | [media](profiles/media.md), [local](profiles/local-text.md) |'
    ));
  },
  danglingLink(f) { fs.appendFileSync(path.join(f.profiles, 'hosted-text.md'), '[missing](missing.md)\n'); },
  unsupportedClaim(f) {
    editJson(f.shard, (v) => { v.records[0].claims = [{ key: 'knobs', value: ['x'] }]; });
  },
  weakenSchema(f) {
    editJson(path.join(f.facts, 'schema.json'), (v) => { v.$defs.channel.enum.push('nightly'); });
  },
};

const migrationMutations = {
  baselineSha(value) { value.sources[0].source_sha256 = '0'.repeat(64); },
  lineCount(value) { value.sources[0].line_count++; },
  missingLine(value) { value.sources[0].classifications.pop(); },
  duplicateLine(value) { value.sources[0].classifications.push({ ...value.sources[0].classifications[0] }); },
  invalidClass(value) { value.sources[0].classifications[0].classification = ''; },
  unknownRecord(value) {
    const entry = value.sources[0].classifications.find((item) => item.record_ids.length);
    entry.record_ids[0] = 'openai.missing.api';
  },
  unknownAlias(value) {
    const entry = value.sources[0].classifications.find((item) => item.route_aliases.length);
    entry.route_aliases[0] = 'missing-alias';
  },
  duplicateRecordRef(value) {
    const entry = value.sources[0].classifications.find((item) => item.record_ids.length);
    entry.record_ids.push(entry.record_ids[0]);
  },
  removedClaimsRef(value) {
    const entry = value.sources[0].classifications.find((item) => item.classification === 'removed_unverified');
    entry.record_ids.push('openai.gpt-5-5.api');
  },
  noteOnNormal(value) { value.sources[0].classifications[0].note = 'not allowed here'; },
  classAllowlist(value) { value.classification_values.push('unreviewed'); },
};

function setStale(fixture, channel, status, days) {
  editJson(fixture.shard, (value) => {
    value.records[0].channel = channel;
    value.records[0].availability.status = status;
    value.records[0].last_verified = new Date(Date.parse(`${fixtureManifest.today}T00:00:00Z`) - days * 86400000).toISOString().slice(0, 10);
  });
  editJson(fixture.index, (value) => { delete value.routing[0].default_record_id; });
}

let failed = 0;
let passed = 0;

const clean = buildFixture();
const cleanResult = validateRegistry({ skillDir: clean.skillDir, today: fixtureManifest.today });
if (!cleanResult.ok) {
  failed++;
  console.error(`FAIL valid-registry: ${cleanResult.errors.join('; ')}`);
} else {
  passed++;
}

for (const testCase of fixtureManifest.cases) {
  const fixture = buildFixture();
  try {
    assert(typeof mutations[testCase.mutation] === 'function', `unknown mutation ${testCase.mutation}`);
    mutations[testCase.mutation](fixture);
    const result = validateRegistry({ skillDir: fixture.skillDir, today: fixtureManifest.today });
    if (testCase.pass) {
      assert(result.ok, `expected pass; got: ${result.errors.join('; ')}`);
    } else {
      assert(!result.ok, 'mutation passed unexpectedly');
      assert(result.errors.some((error) => error.includes(testCase.error)), `missing expected error '${testCase.error}'; got: ${result.errors.join('; ')}`);
    }
    passed++;
  } catch (error) {
    failed++;
    console.error(`FAIL ${testCase.name}: ${error.message}`);
  }
}

const actualIndex = readJson(path.join(
  repoRoot,
  'plugins/prompt-master/skills/prompt-master/references/facts/index.json'
));
const actualRecordIds = new Set();
const actualRecords = new Map();
for (const shard of actualIndex.shards) {
  const value = readJson(path.join(
    repoRoot,
    'plugins/prompt-master/skills/prompt-master/references/facts',
    shard.path
  ));
  for (const record of value.records) {
    actualRecordIds.add(record.id);
    actualRecords.set(record.id, record);
  }
}
const actualAliases = new Set(actualIndex.routing.map((route) => route.alias));
const migrationClean = validateMigrationMapDocument(migrationMap, actualRecordIds, actualAliases);
if (migrationClean.length) {
  failed++;
  console.error(`FAIL valid-migration-map: ${migrationClean.join('; ')}`);
} else passed++;

for (const testCase of fixtureManifest.migration_cases) {
  try {
    const value = JSON.parse(JSON.stringify(migrationMap));
    assert(typeof migrationMutations[testCase.mutation] === 'function', `unknown migration mutation ${testCase.mutation}`);
    migrationMutations[testCase.mutation](value);
    const result = validateMigrationMapDocument(value, actualRecordIds, actualAliases);
    assert(result.some((error) => error.includes(testCase.error)), `missing expected error '${testCase.error}'; got: ${result.join('; ')}`);
    passed++;
  } catch (error) {
    failed++;
    console.error(`FAIL ${testCase.name}: ${error.message}`);
  }
}

try {
  const routes = new Map(actualIndex.routing.map((route) => [route.alias, route]));
  const apiIds = [
    'openai.gpt-5-6-sol.api',
    'openai.gpt-5-6-terra.api',
    'openai.gpt-5-6-luna.api',
  ];
  const appIds = [
    'openai.gpt-5-6-sol.app',
    'openai.gpt-5-6-terra.app',
    'openai.gpt-5-6-luna.app',
  ];
  const codexIds = [
    'openai.gpt-5-6-sol.codex',
    'openai.gpt-5-6-terra.codex',
    'openai.gpt-5-6-luna.codex',
  ];
  for (const id of [...apiIds, ...appIds, ...codexIds]) assert(actualRecords.has(id), `missing GPT-5.6 record ${id}`);
  assert(apiIds.every((id) => actualRecords.get(id).surface === 'api'), 'GPT-5.6 API records must stay on api surface');
  assert(appIds.every((id) => actualRecords.get(id).surface === 'app'), 'GPT-5.6 ChatGPT records must stay on app surface');
  assert(codexIds.every((id) => actualRecords.get(id).surface === 'codex'), 'GPT-5.6 Codex records must stay on codex surface');
  for (const alias of ['openai-api', 'openai-reasoning']) {
    assert(routes.get(alias)?.default_record_id === apiIds[0], `${alias} must default to GPT-5.6 Sol API`);
  }
  for (const alias of ['gpt', 'openai', 'gpt-5.6', 'gpt-5.6-sol', 'gpt-5.6-terra', 'gpt-5.6-luna']) {
    assert(routes.get(alias) && !routes.get(alias).default_record_id, `${alias} must require surface resolution`);
  }
  for (const alias of ['chatgpt', 'chatgpt work']) {
    const route = routes.get(alias);
    assert(route?.default_record_id === appIds[0], `${alias} must default to GPT-5.6 Sol app record`);
    assert(route.candidate_record_ids.every((id) => actualRecords.get(id)?.surface === 'app'), `${alias} must contain only app records`);
  }
  assert(routes.get('codex')?.default_record_id === codexIds[0], 'codex must default to GPT-5.6 Sol Codex record');
  assert(routes.get('codex').candidate_record_ids.every((id) => actualRecords.get(id)?.surface === 'codex'), 'codex must contain only codex records');
  assert(routes.get('gpt').candidate_record_ids.includes('openai.gpt-5-5.api'), 'GPT-5.5 must remain reachable for compatibility');
  assert(!['gpt', 'openai', 'openai-api', 'openai-reasoning'].some((alias) => routes.get(alias)?.default_record_id === 'openai.gpt-5-5.api'), 'GPT-5.5 must not remain a generic default');
  const multiAgent = actualRecords.get('openai.responses-multi-agent-v1.api');
  assert(multiAgent?.channel === 'beta', 'Responses Multi-agent capability must remain beta');
  assert(!actualIndex.routing.some((route) => route.default_record_id === multiAgent.id), 'Responses Multi-agent beta must never be a default');
  const multiRoute = routes.get('responses-multi-agent');
  assert(multiRoute?.default_record_id === apiIds[0], 'Responses Multi-agent must select a production model separately');
  assert(JSON.stringify(multiRoute.capability_record_ids) === JSON.stringify([multiAgent.id]), 'Responses Multi-agent route must load its beta capability record');
  assert(![...actualRecords.values()].some((record) => record.model_id === 'gpt-5.6-pro'), 'gpt-5.6-pro is not a valid model slug');
  passed++;
} catch (error) {
  failed++;
  console.error(`FAIL gpt-5.6-production-routing: ${error.message}`);
}

try {
  const routesAnthropic = new Map(actualIndex.routing.map((route) => [route.alias, route]));
  const opus5Api = 'anthropic.claude-opus-5.api';
  const opus5App = 'anthropic.claude-opus-5.app';
  assert(actualRecords.has(opus5Api), `missing Claude Opus 5 record ${opus5Api}`);
  assert(actualRecords.has(opus5App), `missing Claude Opus 5 record ${opus5App}`);
  assert(actualRecords.get(opus5Api).channel === 'production', 'Claude Opus 5 API record must be production');
  assert(actualRecords.get(opus5App).surface === 'app', 'Claude Opus 5 app record must stay on app surface');
  for (const alias of ['claude', 'anthropic', 'claude code', 'claude-code', 'opus', 'opus 5', 'claude opus 5', 'claude-opus-5']) {
    const route = routesAnthropic.get(alias);
    assert(route?.default_record_id === opus5Api, `${alias} must default to Claude Opus 5 API`);
    assert(route.candidate_record_ids.includes(opus5Api), `${alias} must list Claude Opus 5 API as a candidate`);
  }
  for (const alias of ['fable', 'mythos', 'claude-frontier']) {
    const route = routesAnthropic.get(alias);
    assert(route && !route.default_record_id, `${alias} must not carry an implicit default`);
  }
  for (const id of ['anthropic.claude-opus-4-8.api', 'anthropic.claude-opus-4-7.api']) {
    assert(actualRecords.get(id)?.channel === 'legacy', `${id} must be channel legacy after Claude Opus 5`);
    assert(!actualIndex.routing.some((route) => route.default_record_id === id), `${id} must not remain a default`);
  }
  for (const tag of ['self_verifying', 'explicit_length_required']) {
    assert(actualRecords.get(opus5Api).prompting_constraints.includes(tag), `Claude Opus 5 API record must carry ${tag}`);
    assert(actualRecords.get(opus5App).prompting_constraints.includes(tag), `Claude Opus 5 app record must carry ${tag}`);
    assert([...actualRecords.values()].every((r) => r.id.startsWith('anthropic.claude-opus-5.') || !(r.prompting_constraints || []).includes(tag)), `${tag} must be carried only by Claude Opus 5 records`);
  }
  passed++;
} catch (error) {
  failed++;
  console.error(`FAIL anthropic-opus5-routing: ${error.message}`);
}

try {
  // v1.42.0 registry-correction sweep. Each of these encodes a defect that was
  // actually found, so a regression re-breaks the test rather than going unnoticed.
  const routes = new Map(actualIndex.routing.map((route) => [route.alias, route]));

  // The google/gemini/antigravity default pointed at model_id "gemini-3-pro",
  // which returns HTTP 404 and is absent from the catalogue. The record now
  // describes the real, retired gemini-3-pro-preview.
  const retiredPro = actualRecords.get('google.gemini-3-pro.api');
  assert(retiredPro, 'google.gemini-3-pro.api must still exist (its id is frozen by the migration map)');
  assert(retiredPro.model_id === 'gemini-3-pro-preview', 'google.gemini-3-pro.api must describe the real retired model, not the id that 404s');
  assert(retiredPro.channel === 'retired', 'the shut-down Gemini Pro record must stay channel retired');
  assert(retiredPro.availability.status === 'unavailable', 'the shut-down Gemini Pro record must stay unavailable');
  assert(!actualIndex.routing.some((route) => route.default_record_id === 'google.gemini-3-pro.api'), 'a shut-down model must never be a routing default');

  // Google must keep at least one usable TEXT model, and the three aliases must
  // resolve to it. Before this sweep there was exactly one Google text record and
  // it was broken.
  // GENERIC contract first. The 404 defect was not "Gemini is wrong", it was
  // "a routing default pointed at a model nobody could call". Assert that for
  // every alias, so the next dead default is caught without being named here.
  for (const route of actualIndex.routing) {
    // 31 of 69 aliases deliberately carry candidates only and no default, so the
    // model picks. Absence of a default is the convention, not a defect.
    if (!route.default_record_id) continue;
    const selected = actualRecords.get(route.default_record_id);
    assert(selected, `${route.alias}: default ${route.default_record_id} must resolve to a real record`);
    assert(selected.channel === 'production', `${route.alias}: default ${selected.id} must be a production record, not ${selected.channel}`);
    assert(selected.availability.status === 'public', `${route.alias}: default ${selected.id} must be public, not ${selected.availability.status}`);
    assert(
      !(selected.prompting_constraints || []).includes('deprecated_do_not_default'),
      `${route.alias}: default ${selected.id} carries deprecated_do_not_default`,
    );
    // Real today, like validate-registry's staleness rule — a literal date here
    // ages into a guard that can never fire.
    const today = new Date().toISOString().slice(0, 10);
    const sunset = selected.availability.sunset_on;
    assert(!sunset || sunset > today, `${route.alias}: default ${selected.id} reaches its sunset date ${sunset} on or before today`);
  }

  // Then the identity pins. The generic loop above still passes if a default
  // silently reverts to an older-but-healthy record, which is exactly what the
  // "flagship" rows in traceability.md claim to prevent.
  // Pin EVERY default, not just the two flagships. The argument for pinning the
  // flagships — "the generic contract still passes if a default reverts to an
  // older-but-healthy record" — applies verbatim to the other 33. Changing a
  // default is a deliberate act and should require editing this map.
  const PINNED_DEFAULTS = {
    'anthropic': 'anthropic.claude-opus-5.api',
    'antigravity': 'google.gemini-3-7-flash.api',
    'bigmodel': 'zai-bigmodel.glm-5-3.api',
    'chatgpt': 'openai.gpt-5-6-sol.app',
    'chatgpt work': 'openai.gpt-5-6-sol.app',
    'claude': 'anthropic.claude-opus-5.api',
    'claude code': 'anthropic.claude-opus-5.api',
    'claude opus 5': 'anthropic.claude-opus-5.api',
    'claude-code': 'anthropic.claude-opus-5.api',
    'claude-opus-5': 'anthropic.claude-opus-5.api',
    'codex': 'openai.gpt-5-6-sol.codex',
    'gamma': 'gamma.gamma-app.app',
    'gemini': 'google.gemini-3-7-flash.api',
    'glm': 'zai-bigmodel.glm-5-3.api',
    'google': 'google.gemini-3-7-flash.api',
    'gpt-image': 'openai.gpt-image-2.images-api',
    'grok': 'xai.grok-4-5.api',
    'kimi': 'moonshot-ai.kimi-k3.api',
    'lightricks': 'lightricks.ltx-2-3-22b-dev.open-weights',
    'ltx': 'lightricks.ltx-2-3-22b-dev.open-weights',
    'moonshot': 'moonshot-ai.kimi-k3.api',
    'nano banana': 'google.gemini-3-1-flash-image.images-api',
    'openai-api': 'openai.gpt-5-6-sol.api',
    'openai-multi-agent': 'openai.gpt-5-6-sol.api',
    'openai-reasoning': 'openai.gpt-5-6-sol.api',
    'opus': 'anthropic.claude-opus-5.api',
    'opus 5': 'anthropic.claude-opus-5.api',
    'perplexity': 'perplexity.agent-api.agent-api',
    'responses-multi-agent': 'openai.gpt-5-6-sol.api',
    'runway': 'runway.gen4-5.video-api',
    'sonar': 'perplexity.sonar.sonar-api',
    'stability ai': 'stability-ai.sd3-5-large.api',
    'stable diffusion': 'stability-ai.sd3-5-large.api',
    'veo': 'google.veo-3-1-generate-001.video-api',
    'xai': 'xai.grok-4-5.api',
    'z.ai': 'zai-bigmodel.glm-5-3.api',
    'zai': 'zai-bigmodel.glm-5-3.api',
    'zhipu': 'zai-bigmodel.glm-5-3.api',
  };
  const liveDefaults = actualIndex.routing.filter((r) => r.default_record_id);
  assert(
    liveDefaults.length === Object.keys(PINNED_DEFAULTS).length,
    `the registry has ${liveDefaults.length} routing defaults but ${Object.keys(PINNED_DEFAULTS).length} are pinned; add or remove the pin deliberately`,
  );
  for (const [alias, expected] of Object.entries(PINNED_DEFAULTS)) {
    assert(actualRecords.get(expected), `${expected} must exist in the registry`);
    assert(
      routes.get(alias)?.default_record_id === expected,
      `${alias} must default to ${expected}, not ${routes.get(alias)?.default_record_id}`,
    );
  }
  assert(
    actualRecords.get('google.gemini-3-7-flash.api').surface === 'api',
    'the Google default must be a text/api record, not an image or video one',
  );

  // Deprecated OpenAI reasoning models must not drift back to production.
  for (const id of ['openai.o3.api', 'openai.o4-mini.api']) {
    const record = actualRecords.get(id);
    assert(record, `missing ${id}`);
    assert(record.channel === 'deprecated', `${id} is labelled Deprecated upstream and must not be production`);
    assert((record.prompting_constraints || []).includes('deprecated_do_not_default'), `${id} must carry deprecated_do_not_default`);
    assert(!actualIndex.routing.some((route) => route.default_record_id === id), `${id} must not be a routing default`);
  }

  // The inverted Kimi fact: the registry asserted web search needs thinking OFF,
  // while the web-search guide says k2.6 searches with thinking ENABLED. No record
  // may state the disproved direction as a fact, and no record may carry the tag.
  for (const record of actualRecords.values()) {
    const claim = (record.claims || []).find((c) => c.key === 'web_search_requires_thinking_disabled');
    assert(
      !claim || (typeof claim.value === 'string' && !/^(true|1|yes)$/i.test(claim.value.trim())),
      `${record.id}: web_search_requires_thinking_disabled must not assert the disproved direction; the sources disagree`,
    );
    assert(!(record.prompting_constraints || []).includes('thinking_disabled_for_web_search'), `${record.id} must not carry thinking_disabled_for_web_search while the sources conflict`);
  }
  // Describing the conflict is the contract, so deleting the claim must fail too.
  const k26 = actualRecords.get('moonshot-ai.kimi-k2-6.api');
  const conflict = (k26?.claims || []).find((c) => c.key === 'web_search_requires_thinking_disabled');
  assert(conflict, 'kimi-k2.6 must keep the web_search claim describing the source conflict');
  assert(/contested/i.test(String(conflict.value)), 'the web_search claim must be marked contested, not silently resolved');
  assert(/thinking enabled/i.test(String(conflict.value)) && /incompatible/i.test(String(conflict.value)), 'the claim must state BOTH readings so the skill can surface the divergence');
  const k26urls = (k26.source || []).map((s) => s.url).join(' ');
  assert(/use-web-search/.test(k26urls) && /benchmark/i.test(k26urls), 'both conflicting pages must stay cited on the record');

  // deepseek preserve_thinking must not re-narrow to "only after tool calls".
  for (const id of ['deepseek.deepseek-v4-pro.api', 'deepseek.deepseek-v4-flash.api']) {
    const claim = (actualRecords.get(id)?.claims || []).find((c) => c.key === 'preserve_thinking');
    assert(claim, `${id} must keep a preserve_thinking claim`);
    assert(!/after assistant tool calls/i.test(String(claim.value)), `${id}: preserve_thinking is unconditional upstream and must not be scoped to tool calls`);
  }

  // gpt-5.5 reasoning effort: the sweep widened it from three values to the five
  // documented ones and added the default the registry never expressed.
  const gpt55 = actualRecords.get('openai.gpt-5-5.api');
  const effort = (gpt55?.claims || []).find((c) => c.key === 'effort_levels');
  assert(effort, 'openai.gpt-5-5.api must keep effort_levels');
  for (const level of ['none', 'low', 'medium', 'high', 'xhigh']) {
    assert(effort.value.includes(level), `gpt-5.5 effort_levels must include the documented "${level}"`);
  }
  const gpt55default = (gpt55.claims || []).find((c) => c.key === 'default_reasoning_effort');
  assert(gpt55default?.value === 'medium', 'gpt-5.5 must record its documented default reasoning effort of medium');

  // Gamma: the release deleted these claims, then restored them from the vendor's
  // aggregated docs. Deleting them again must not be silent — the schema sets no
  // minItems, so only a test can hold this.
  const gammaApi = actualRecords.get('gamma.generate-api.generate-api');
  const dimensions = (gammaApi?.claims || []).find((c) => c.key === 'dimensions');
  assert(dimensions, 'gamma generate-api must keep the dimensions claim');
  assert(Array.isArray(dimensions.value), 'gamma dimensions is one flat enum upstream, not a per-format partition');
  for (const value of ['a4', 'letter', 'pageless']) {
    assert(dimensions.value.includes(value), `gamma dimensions must keep the documented print format "${value}"`);
  }
  const knobs = (gammaApi.claims || []).find((c) => c.key === 'knobs');
  assert(knobs, 'gamma generate-api must keep the knobs claim');
  assert(!knobs.value.includes('textOptions.textMode'), 'textMode is top-level upstream; textOptions.textMode is not a real request path');
  const gammaEndpoint = (gammaApi.claims || []).find((c) => c.key === 'endpoint');
  assert(gammaEndpoint?.value === '/v1.0/generations', 'gamma endpoint must be the documented versioned path');

  // Every Gamma claim must be covered by a source that documents it. The app
  // record lost its claims because neither cited page evidenced them; if claims
  // come back, they come back with a source.
  // Every record, both directions: no claim without a supporting source, and no
  // supports entry pointing at a claim that no longer exists. The second half is
  // what catches a retraction that removed the claim but left the citation.
  for (const record of actualRecords.values()) {
    const supported = new Set((record.source || []).flatMap((s) => s.supports));
    const claimKeys = new Set((record.claims || []).map((c) => c.key));
    for (const key of claimKeys) {
      assert(supported.has(`claims.${key}`), `${record.id}: claim ${key} has no source that supports it`);
    }
    for (const entry of supported) {
      if (!entry.startsWith('claims.')) continue;
      assert(claimKeys.has(entry.slice('claims.'.length)), `${record.id}: source supports ${entry}, but no such claim exists`);
    }
  }

  // Managed Agents: the overview page states AWS support in a callout. The sweep
  // trimmed this claim and review round 1 deleted it, both on a false reading of
  // the page. Pin it so the third attempt is not silent.
  const cma = actualRecords.get('anthropic.managed-agents-2026-04-01.api');
  const platforms = (cma?.claims || []).find((c) => c.key === 'platforms_supported');
  assert(platforms, 'managed-agents must keep platforms_supported; the overview page states it');
  assert(platforms.value.includes('Claude Platform on AWS'), 'managed-agents runs on Claude Platform on AWS per its own overview page');

  // kimi-k3: the flagship was missing entirely. Pin the fields a prompt depends on.
  const k3 = actualRecords.get('moonshot-ai.kimi-k3.api');
  assert(k3, 'moonshot-ai.kimi-k3.api must exist');
  const k3effort = (k3.claims || []).find((c) => c.key === 'reasoning_effort_values');
  assert(k3effort && ['low', 'high', 'max'].every((v) => k3effort.value.includes(v)), 'kimi-k3 must record the documented reasoning_effort values');
  assert((k3.prompting_constraints || []).includes('thinking_required'), 'kimi-k3 forces thinking upstream and must carry thinking_required');

  // Reasoning-native records must suppress Chain-of-Thought scaffolding. A record
  // that advertises thinking knobs while carrying none of the four suppressing
  // tags makes the skill tell a thinking model to reason step by step.
  // The trigger is a reasoning BUDGET knob, not the mere presence of thinking_mode:
  // alibaba.qwen2-5-family records thinking_mode "non-thinking instruct variants",
  // and for a genuinely non-thinking model CoT scaffolding is the right output.
  const SUPPRESS = ['no_cot', 'adaptive_thinking', 'outcome_first', 'no_visible_reasoning'];
  for (const record of actualRecords.values()) {
    const keys = new Set((record.claims || []).map((c) => c.key));
    const thinking = (record.claims || []).find((c) => c.key === 'thinking_mode');
    // thinking_mode alone is not enough: alibaba.qwen2-5-family states
    // "non-thinking instruct variants", and for a genuinely non-thinking model
    // CoT scaffolding is the correct output.
    const thinks = thinking && !/non-thinking|no thinking|not a thinking/i.test(String(thinking.value));
    const budgetKnob = keys.has('effort_levels') || keys.has('reasoning_effort_values');
    if (!budgetKnob && !thinks) continue;
    if (record.channel === 'retired') continue;
    assert(
      (record.prompting_constraints || []).some((tag) => SUPPRESS.includes(tag)),
      `${record.id} advertises a reasoning budget knob but carries no CoT-suppressing tag, so the skill would add step-by-step scaffolding`,
    );
  }
  // Five of the six Gemini text records deliberately carry no effort_levels (their
  // pages state a bare "Thinking Supported"), so the invariant above cannot see
  // them. Pin them directly — this is what stops "промпт для Gemini" telling a
  // thinking model to reason step by step.
  for (const record of actualRecords.values()) {
    if (record.vendor !== 'google' || record.surface !== 'api') continue;
    if (record.channel === 'retired') continue;
    assert(
      (record.prompting_constraints || []).some((tag) => SUPPRESS.includes(tag)),
      `${record.id}: Gemini reasons internally before responding, so the record must suppress CoT scaffolding`,
    );
  }

  // Google lifecycle: a model with an announced shutdown date must record it.
  for (const [id, sunset] of [['google.gemini-3-1-flash-lite.api', '2027-05-07'], ['google.gemini-2-5-flash-image.images-api', '2026-10-02']]) {
    assert(actualRecords.get(id)?.availability.sunset_on === sunset, `${id} must record its announced shutdown date ${sunset}`);
  }

  // Perplexity presets: the tier rename is only half the correction; the page
  // lists six tiers and the sweep first captured five.
  const presets = (actualRecords.get('perplexity.agent-api.agent-api')?.claims || []).find((c) => c.key === 'presets');
  assert(presets, 'perplexity.agent-api must keep the presets claim');
  for (const tier of ['fast', 'low', 'medium', 'high', 'xhigh', 'wide-research']) {
    assert(presets.value.includes(tier), `perplexity presets must include the documented tier "${tier}"`);
  }

  // The Perplexity catalogue must not carry wildcard pseudo-ids again.
  const variants = (actualRecords.get('perplexity.agent-api.agent-api')?.claims || []).find((c) => c.key === 'model_variants');
  assert(variants, 'perplexity.agent-api must keep model_variants');
  assert(variants.value.every((id) => !/[*]|\.x$/.test(id)), 'model_variants must list callable ids, not wildcards like gpt-5.x or grok-4.20-*');

  passed++;
} catch (error) {
  failed++;
  console.error(`FAIL v142-registry-corrections: ${error.message}`);
}

// ── v1.43.0: GLM-5.3 ────────────────────────────────────────────────────────
// Written against the documented contract, not against today's output. Each
// assertion names the specific way the release could silently rot.
try {
  const routes = new Map(actualIndex.routing.map((route) => [route.alias, route]));
  const glm = new Map();
  for (const record of actualRecords.values()) {
    if (record.vendor === 'zai-bigmodel') glm.set(record.id, record);
  }
  const api = glm.get('zai-bigmodel.glm-5-3.api');
  const plan = glm.get('zai-bigmodel.glm-5-3.coding-plan-api');
  assert(api, 'zai-bigmodel.glm-5-3.api must exist');
  assert(plan, 'zai-bigmodel.glm-5-3.coding-plan-api must exist');

  // Reasoning is unswitchable on BOTH bindings; the tag is what the profile
  // branch reads, so losing it on either record silently restores the old
  // "disable it for simple extraction" advice.
  for (const record of [api, plan]) {
    assert(record.prompting_constraints.includes('thinking_required'),
      `${record.id}: GLM-5.3 forces reasoning on and must carry thinking_required`);
    assert(record.prompting_constraints.includes('no_cot'),
      `${record.id}: GLM-5.3 reasons internally and must carry no_cot`);
    const effort = record.claims.find((c) => c.key === 'reasoning_effort_values');
    assert(effort, `${record.id}: must state its reasoning_effort_values`);
    for (const forbidden of ['none', 'minimal', 'medium', 'xhigh']) {
      assert(!effort.value.includes(forbidden),
        `${record.id}: reasoning_effort_values must not offer ${forbidden}; GLM-5.3 accepts low/high/max`);
    }
    assert(record.claims.find((c) => c.key === 'default_reasoning_effort')?.value === 'max',
      `${record.id}: the documented default reasoning effort is max`);
  }

  // 128K is the model's output limit. 131072 is the max_tokens parameter range
  // shared by every model on the endpoint — reading the range as the limit is
  // how the integration report got this wrong.
  assert(api.claims.find((c) => c.key === 'max_output_tokens')?.value === 128000,
    'glm-5.3 max_output_tokens must be 128000, the documented output limit, not the 131072 parameter range');
  assert(api.claims.find((c) => c.key === 'context_window_tokens')?.value === 1000000,
    'glm-5.3 context window must be 1000000');

  // Parameter counts are published for GLM-5, never for GLM-5.2 or GLM-5.3.
  for (const id of ['zai-bigmodel.glm-5-3.api', 'zai-bigmodel.glm-5-3.coding-plan-api', 'zai-bigmodel.glm-5-2.api']) {
    assert(!glm.get(id).claims.some((c) => c.key === 'architecture'),
      `${id}: no page states this model's parameter counts; the 744B/40B figure belongs to GLM-5`);
  }

  // The two endpoints are different products. Crossing them changes billing and
  // the served model set, so the general record must never carry the coding host.
  const apiEndpoint = api.claims.find((c) => c.key === 'endpoint')?.value;
  assert(typeof apiEndpoint === 'string' && apiEndpoint.includes('/api/paas/v4'),
    'the GLM-5.3 API record must address the general endpoint');
  assert(!apiEndpoint.includes('/api/coding/'),
    'the GLM-5.3 API record must not address the coding-plan endpoint');
  const planEndpoint = plan.claims.find((c) => c.key === 'endpoint')?.value;
  assert(planEndpoint && typeof planEndpoint === 'object',
    'the coding-plan record must enumerate its protocol endpoints');
  assert(planEndpoint.openai_compatible.includes('/api/coding/paas/v4'),
    'the coding-plan record must address the coding endpoint');

  // GLM-5.2 on the Coding Plan is gone, and the plan has since narrowed further:
  // it serves 5.3 and 5.3-Flash, routing 5.2 / 5.1 to the former and 5-Turbo / 4.7
  // to the latter. A record that still claims to run 5.2 there would produce a
  // prompt tuned for a model that never answers.
  const oldPlan = glm.get('zai-bigmodel.glm-5-2.coding-plan-api');
  assert(oldPlan, 'the GLM-5.2 coding-plan record must stay reachable for compatibility');
  assert(oldPlan.channel === 'retired' && oldPlan.availability.status === 'unavailable',
    'the GLM-5.2 coding-plan record must stay retired/unavailable; the plan no longer serves it');
  assert(oldPlan.prompting_constraints.includes('deprecated_do_not_default'),
    'the GLM-5.2 coding-plan record must carry deprecated_do_not_default');

  // GLM-5.2 on the general API is untouched and still selectable.
  const legacy = glm.get('zai-bigmodel.glm-5-2.api');
  assert(legacy.channel === 'production' && legacy.availability.status === 'public',
    'GLM-5.2 stays available on the general API and must not be retired with the coding-plan record');
  assert(!legacy.prompting_constraints.includes('thinking_required'),
    'GLM-5.2 allows thinking to be disabled; tagging it thinking_required would forbid a supported call');

  // Routing: five family aliases resolve to the flagship, the two agentic
  // aliases stay defaultless because their record is account-gated.
  for (const alias of ['glm', 'bigmodel', 'z.ai', 'zai', 'zhipu']) {
    const route = routes.get(alias);
    assert(route?.default_record_id === 'zai-bigmodel.glm-5-3.api',
      `${alias} must default to zai-bigmodel.glm-5-3.api`);
    assert(route.candidate_record_ids.includes('zai-bigmodel.glm-5-2.api'),
      `${alias} must keep GLM-5.2 reachable as a candidate`);
  }
  for (const alias of ['glm coding plan', 'zcode']) {
    const route = routes.get(alias);
    assert(route, `${alias} must remain a route`);
    assert(!route.default_record_id,
      `${alias} must not carry a default; its records are account-gated`);
    assert(route.candidate_record_ids[0] === 'zai-bigmodel.glm-5-3.coding-plan-api',
      `${alias} must offer the GLM-5.3 coding-plan record first`);
  }

  // Generic: the rule the validator now enforces, restated over live data so a
  // gated record cannot become anyone's default.
  for (const route of actualIndex.routing) {
    if (!route.default_record_id) continue;
    const selected = actualRecords.get(route.default_record_id);
    assert(selected.availability.status === 'public',
      `${route.alias}: default ${selected.id} is ${selected.availability.status}, not public`);
  }

  passed++;
} catch (error) {
  failed++;
  console.error(`FAIL v143-glm-5-3: ${error.message}`);
}

// ── v1.43.1: the Moonshot platform sunset of 2026-08-31 ─────────────────────
// The Model List announced it; the registry had all four records open-ended.
try {
  const routes = new Map(actualIndex.routing.map((route) => [route.alias, route]));
  const SUNSET = '2026-08-31';
  const RETIRING = [
    'moonshot-ai.kimi-k2-5.api',
    'moonshot-ai.moonshot-v1-8k.api',
    'moonshot-ai.moonshot-v1-32k.api',
    'moonshot-ai.moonshot-v1-128k.api',
  ];

  for (const id of RETIRING) {
    const record = actualRecords.get(id);
    assert(record, `${id} must stay in the registry for compatibility`);
    assert(
      record.availability.status === 'sunset_scheduled',
      `${id}: the platform sunsets it on ${SUNSET}, so its availability must be sunset_scheduled, not ${record.availability.status}`,
    );
    assert(
      record.availability.sunset_on === SUNSET,
      `${id} must record the announced shutdown date ${SUNSET}`,
    );
    assert(
      !actualIndex.routing.some((route) => route.default_record_id === id),
      `${id} is being shut down and must not be any alias's default`,
    );
  }

  // kimi-k2.5 was the one still described as a healthy production model.
  const k25 = actualRecords.get('moonshot-ai.kimi-k2-5.api');
  assert(k25.channel === 'deprecated', 'kimi-k2.5 is withdrawn from new registrations and must not read as production');
  assert(
    k25.prompting_constraints.includes('deprecated_do_not_default'),
    'kimi-k2.5 must carry deprecated_do_not_default',
  );

  // Still selectable when named — a shutdown is not a reason to make an existing
  // caller's model unreachable before it actually stops answering.
  assert(
    routes.get('kimi').candidate_record_ids.includes('moonshot-ai.kimi-k2-5.api'),
    'kimi-k2.5 must stay a candidate while it still answers',
  );
  for (const id of RETIRING.slice(1)) {
    assert(
      routes.get('kimi').candidate_record_ids.includes(id),
      `${id} must stay reachable as a candidate`,
    );
  }

  // K3 is unaffected by the sunset and must stay the default.
  for (const alias of ['kimi', 'moonshot']) {
    assert(
      routes.get(alias)?.default_record_id === 'moonshot-ai.kimi-k3.api',
      `${alias} must default to moonshot-ai.kimi-k3.api`,
    );
  }

  // The swarm's only substantive claim is keyed to a model that is being shut
  // down on the API platform. The blog still states these figures for K2.5, and
  // the app is a separate product from the API, so the value stands — but it is
  // pinned so the coupling cannot be edited away silently.
  const swarm = actualRecords.get('moonshot-ai.kimi-agent-swarm.app');
  const limits = swarm.claims.find((c) => c.key === 'agent_swarm_limits');
  assert(limits, 'the swarm record must keep agent_swarm_limits');
  assert(
    limits.value['kimi-k2.5'] && limits.value['kimi-k2.5'].subagents === 100 && limits.value['kimi-k2.5'].steps === 1500,
    'the swarm blog states 100 sub-agents and over 1,500 tool calls for Kimi K2.5; the record must say exactly that',
  );

  // The Model List documents these models with a description and a context
  // length only. Sampling defaults come from the parameter reference.
  for (const id of RETIRING.slice(1)) {
    const record = actualRecords.get(id);
    const byUrl = Object.fromEntries(record.source.map((s) => [s.url, new Set(s.supports)]));
    const list = byUrl['https://platform.kimi.ai/docs/models.md'];
    assert(list && !list.has('claims.full_sampling_parameters'),
      `${id}: the Model List does not document sampling parameters and must not be cited for them`);
    const params = byUrl['https://platform.kimi.ai/docs/api/models-overview'];
    assert(params && params.has('claims.full_sampling_parameters') && params.has('claims.default_temperature'),
      `${id}: the parameter reference must be cited for the sampling claims`);
  }

  passed++;
} catch (error) {
  failed++;
  console.error(`FAIL v1431-moonshot-sunset: ${error.message}`);
}

// ── v1.44.0: Kimi Code, the second subscription-plus-harness binding ────────
try {
  const routes = new Map(actualIndex.routing.map((route) => [route.alias, route]));
  const code = actualRecords.get('moonshot-ai.kimi-code.coding-plan-api');
  assert(code, 'moonshot-ai.kimi-code.coding-plan-api must exist');

  // Turning thinking off here does not lower effort — it answers with a
  // different model. That is why the tag is on the record and why the profile
  // branch reads it.
  assert(code.prompting_constraints.includes('thinking_required'),
    'kimi-code: disabling thinking substitutes K2.6, so the record must carry thinking_required');
  const thinking = code.claims.find((c) => c.key === 'thinking_mode');
  assert(thinking && /K2\.6/.test(thinking.value),
    'kimi-code: the thinking_mode claim must name the model a disabled toggle silently routes to');

  // The subscription default differs from the pay-as-you-go platform's. Copying
  // the platform value across is the mistake this pins.
  assert(code.claims.find((c) => c.key === 'default_reasoning_effort')?.value === 'high',
    'kimi-code default reasoning effort is high on this subscription, not the platform\'s max');
  const platform = actualRecords.get('moonshot-ai.kimi-k3.api');
  assert(platform.claims.find((c) => c.key === 'default_reasoning_effort')?.value === 'max',
    'the pay-as-you-go K3 record keeps its own default of max');

  // Two products, two hosts, two keys.
  const endpoint = code.claims.find((c) => c.key === 'endpoint')?.value;
  assert(endpoint && endpoint.openai_compatible.includes('api.kimi.com/coding'),
    'kimi-code must address the subscription host');
  assert(!JSON.stringify(endpoint).includes('api.moonshot.ai'),
    'kimi-code must not address the pay-as-you-go host');
  assert(!JSON.stringify(platform.claims).includes('api.kimi.com/coding'),
    'the pay-as-you-go record must not address the subscription host');

  // All four callable ids stay recorded: naming the wrong one is a request error
  // and the model version name is rejected outright.
  const variants = code.claims.find((c) => c.key === 'model_variants');
  assert(variants, 'kimi-code must keep model_variants');
  for (const id of ['k3', 'k3-256k', 'kimi-for-coding', 'kimi-for-coding-highspeed']) {
    assert(variants.value.some((v) => v.startsWith(`${id} `)),
      `kimi-code model_variants must document the callable id ${id}`);
  }

  // Gated record, so no alias may default to it.
  const route = routes.get('kimi code');
  assert(route, 'the "kimi code" alias must exist');
  assert(!route.default_record_id, '"kimi code" must not carry a default; the record is account-gated');
  assert(route.candidate_record_ids.includes('moonshot-ai.kimi-code.coding-plan-api'),
    '"kimi code" must offer the Kimi Code record');
  assert(!routes.get('kimi').candidate_record_ids.includes('moonshot-ai.kimi-code.coding-plan-api'),
    'the chat alias must not offer the subscription record; that is what the binding split separates');

  passed++;
} catch (error) {
  failed++;
  console.error(`FAIL v144-kimi-code: ${error.message}`);
}

// ── v1.45.0: GLM-5.3-Flash, and the corrections the refresh forced ─────────
try {
  const routes = new Map(actualIndex.routing.map((route) => [route.alias, route]));
  const glm = new Map();
  for (const record of actualRecords.values()) {
    if (record.vendor === 'zai-bigmodel') glm.set(record.id, record);
  }
  const flash = glm.get('zai-bigmodel.glm-5-3-flash.api');
  const flashPlan = glm.get('zai-bigmodel.glm-5-3-flash.coding-plan-api');
  assert(flash, 'zai-bigmodel.glm-5-3-flash.api must exist');
  assert(flashPlan, 'zai-bigmodel.glm-5-3-flash.coding-plan-api must exist');

  // Flash rejects a disabled toggle exactly like the flagship. A guard keyed to
  // the literal id 'glm-5.3' would not have covered this record at all.
  for (const record of [flash, flashPlan]) {
    assert(record.prompting_constraints.includes('thinking_required'),
      `${record.id}: GLM-5.3-Flash forces reasoning on and must carry thinking_required`);
    assert(record.prompting_constraints.includes('no_cot'),
      `${record.id}: GLM-5.3-Flash reasons internally and must carry no_cot`);
    const effort = record.claims.find((c) => c.key === 'reasoning_effort_values');
    assert(effort, `${record.id}: must state its reasoning_effort_values`);
    for (const forbidden of ['none', 'minimal', 'medium', 'xhigh']) {
      assert(!effort.value.includes(forbidden),
        `${record.id}: reasoning_effort_values must not offer ${forbidden}; Flash accepts low/high/max`);
    }
  }

  // The first natively multimodal member of the family. Without this the whole
  // family keeps being treated as text-only and visual work is refused.
  const modalities = flash.claims.find((c) => c.key === 'modalities')?.value;
  assert(modalities && !Array.isArray(modalities), 'the Flash record must state modalities as input/output, not a flat list');
  for (const kind of ['image', 'video', 'file']) {
    assert(modalities.input.includes(kind), `glm-5.3-flash must accept ${kind} input; it is natively multimodal`);
  }
  assert(modalities.output.length === 1 && modalities.output[0] === 'text',
    'glm-5.3-flash returns text only, whatever it accepts as input');
  assert(flash.claims.some((c) => c.key === 'image_capabilities'),
    'glm-5.3-flash must document how an image is actually passed, not merely that it accepts one');

  // Pricing must record the list price. The launch promotion halves it until
  // 2026-09-09; storing the promotional number makes the record wrong on the
  // 10th with nothing to notice.
  const price = flash.claims.find((c) => c.key === 'pricing_snapshot')?.value;
  assert(price && price.per_million_output_usd === 0.5,
    'the Flash record must store the list price of 0.5 per Mtok output, not the promotional 0.25');
  assert(price.per_million_input_usd === 0.15,
    'the Flash record must store the list price of 0.15 per Mtok input, not the promotional 0.075');
  assert(typeof price.promotion === 'string' && /2026-09-09/.test(price.promotion),
    'the promotion and its end date belong in the record, so the discount is visible without being mistaken for the price');
  const flagshipPrice = glm.get('zai-bigmodel.glm-5-3.api').claims.find((c) => c.key === 'pricing_snapshot').value;
  assert(price.per_million_output_usd < flagshipPrice.per_million_output_usd,
    'Flash is the economy tier; if it is not cheaper than the flagship the snapshot is wrong');

  // Parameter counts ARE published for Flash — blog, model page, model card and
  // release notes all state them — which is why it may carry a claim GLM-5.3
  // must not.
  assert(flash.claims.some((c) => c.key === 'architecture'),
    'the Flash parameter counts are published in four places and belong in the record');
  assert(flash.source.some((s) => s.kind === 'official_model_card'),
    'the published checkpoint gives this record a model card; cite it');
  assert(flash.availability.scope.includes('open-weights'),
    'the Flash weights are public, so availability.scope must say so');

  // Endpoints stay separated exactly as they are for the flagship.
  const flashEndpoint = flash.claims.find((c) => c.key === 'endpoint')?.value;
  assert(typeof flashEndpoint === 'string' && !flashEndpoint.includes('/api/coding/'),
    'the Flash API record must not address the coding-plan endpoint');

  // Flash is offered everywhere the flagship is, and defaults nowhere: it is the
  // cheaper sibling, not the replacement.
  for (const alias of ['glm', 'bigmodel', 'z.ai', 'zai', 'zhipu']) {
    const route = routes.get(alias);
    assert(route.default_record_id === 'zai-bigmodel.glm-5-3.api',
      `"${alias}" default must stay on the flagship; Flash is the economy tier, not the successor`);
    assert(route.candidate_record_ids.includes('zai-bigmodel.glm-5-3-flash.api'),
      `"${alias}" must offer the Flash record as a candidate`);
  }
  for (const alias of ['zcode', 'glm coding plan']) {
    assert(routes.get(alias).candidate_record_ids.includes('zai-bigmodel.glm-5-3-flash.coding-plan-api'),
      `"${alias}" must offer Flash on the plan; it is fully available there`);
  }
  for (const route of actualIndex.routing) {
    assert(!/glm-5-3-flash/.test(route.default_record_id || ''),
      `"${route.alias}" must not default to a Flash record`);
  }

  // ── what the 2026-09-07 re-verification changed ──────────────────────────
  // The migration guide stopped carrying a model list, so it can no longer
  // support the existence or status of anything.
  for (const record of glm.values()) {
    for (const source of record.source) {
      if (!source.url.includes('migrate-to-glm-new')) continue;
      for (const field of ['channel', 'availability']) {
        assert(!source.supports.includes(field),
          `${record.id}: the GLM-5.3 migration guide documents no model list and cannot support ${field}`);
      }
    }
  }

  // GLM-4.6V's page has Input / Output / Context cards and no output-token card
  // at all. The 32000 that used to sit here was on no page we could find.
  const v46 = glm.get('zai-bigmodel.glm-4-6v.api');
  assert(!v46.claims.some((c) => c.key === 'max_output_tokens'),
    'glm-4.6V: no page documents an output limit for this model, so the record must not claim one');
  assert(v46.claims.find((c) => c.key === 'context_window_tokens')?.value === 128000,
    'glm-4.6V: the page does state a 128K context window');
  for (const id of ['zai-bigmodel.glm-4-6v.api', 'zai-bigmodel.glm-4-5v.api']) {
    const m = glm.get(id).claims.find((c) => c.key === 'modalities')?.value;
    assert(m && !Array.isArray(m) && m.input.includes('video') && m.input.includes('file'),
      `${id}: the page lists Video / Image / Text / File input, not just text and image`);
  }

  // Absent from the OpenAPI model enum, the docs index, the pricing tables and
  // the release notes. Nothing announced it, so nothing would have caught it.
  const z1 = glm.get('zai-bigmodel.glm-z1-family.api');
  assert(z1.channel === 'retired' && z1.availability.status === 'unavailable',
    'glm-z1-family must stay retired/unavailable; no surface offers it any more');
  assert(!z1.source.some((s) => s.url.includes('migrate-to-glm-new')),
    'glm-z1-family must not cite a page that never mentions it');

  passed++;
} catch (error) {
  failed++;
  console.error(`FAIL v145-glm-5-3-flash: ${error.message}`);
}

if (failed) {
  console.error(`\n${failed}/${passed + failed} registry mutation tests failed`);
  process.exitCode = 1;
} else {
  console.log(`OK: ${passed}/${passed} registry validation tests passed`);
}
