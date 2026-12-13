#!/usr/bin/env node
// Adversarial mutation tests for validate-registry.js. All writes are confined
// to a temporary fixture tree; repository runtime files remain read-only.

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { defaultPolicyFile, validateMigrationMapDocument, validateRegistry, validateSourceKinds } = require('./validate-registry');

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
  // research_alias (spec 0012): must name another existing route alias.
  researchAliasMissing(f) { editJson(f.index, (v) => { v.routing[0].research_alias = 'no-such-alias'; }); },
  researchAliasSelf(f) { editJson(f.index, (v) => { v.routing[0].research_alias = v.routing[0].alias; }); },
  researchAliasValid(f) {
    editJson(f.index, (v) => {
      v.routing.push({ ...v.routing[0], alias: 'test work' });
      v.routing[0].research_alias = 'test work';
    });
  },
};
assert(!fixtureManifest.cases.some((c) => /^researchAlias/.test(c.mutation)), 'research_alias cases are defined inline below');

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

// [RESEARCH-ALIAS] inline cases: the fixture manifest is owned elsewhere.
for (const testCase of [
  { name: 'research-alias-missing', mutation: 'researchAliasMissing', error: 'research_alias' },
  { name: 'research-alias-self', mutation: 'researchAliasSelf', error: 'research_alias' },
  { name: 'research-alias-valid', mutation: 'researchAliasValid', pass: true },
]) {
  const fixture = buildFixture();
  try {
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
  // Sol and Terra left ChatGPT and Codex on 2026-12-23 and were removed from
  // the registry; only Luna keeps app and Codex records.
  const appIds = ['openai.gpt-5-6-luna.app'];
  const codexIds = ['openai.gpt-5-6-luna.codex'];
  for (const id of [...apiIds, ...appIds, ...codexIds]) assert(actualRecords.has(id), `missing GPT-5.6 record ${id}`);
  for (const id of ['openai.gpt-5-6-sol.app', 'openai.gpt-5-6-terra.app', 'openai.gpt-5-6-sol.codex', 'openai.gpt-5-6-terra.codex']) {
    assert(!actualRecords.has(id), `${id} was removed with its 2026-12-23 retirement and must not come back`);
  }
  assert(apiIds.every((id) => actualRecords.get(id).surface === 'api'), 'GPT-5.6 API records must stay on api surface');
  assert(appIds.every((id) => actualRecords.get(id).surface === 'app'), 'GPT-5.6 ChatGPT records must stay on app surface');
  assert(codexIds.every((id) => actualRecords.get(id).surface === 'codex'), 'GPT-5.6 Codex records must stay on codex surface');
  // v1.49.0: GPT-6 Astra takes the OpenAI route defaults; the GPT-5.6 tier
  // above stays reachable as candidates. One record per surface, same split.
  const astraIds = {
    api: 'openai.gpt-6-astra.api',
    app: 'openai.gpt-6-astra.app',
    codex: 'openai.gpt-6-astra.codex',
  };
  for (const [surface, id] of Object.entries(astraIds)) {
    assert(actualRecords.has(id), `missing GPT-6 Astra record ${id}`);
    assert(actualRecords.get(id).surface === surface, `${id} must stay on the ${surface} surface`);
    assert(actualRecords.get(id).channel === 'production', `${id} must be channel production`);
    assert(actualRecords.get(id).availability.status === 'public', `${id} must read public; no cited page gates GPT-6 Astra on this surface`);
    assert(actualRecords.get(id).model_id === 'gpt-6-astra', `${id} must carry model_id gpt-6-astra`);
  }
  // 2026-12-11: GPT-6.3 Astra took the API defaults ("If you're not sure where
  // to start, use GPT-6.3 Astra", api/docs/models); GPT-6 Astra stays a candidate.
  for (const alias of ['openai-api', 'openai-reasoning']) {
    assert(routes.get(alias)?.default_record_id === 'openai.gpt-6-3-astra.api', `${alias} must default to GPT-6.3 Astra API`);
    assert(routes.get(alias).candidate_record_ids.includes(astraIds.api), `${alias} must keep GPT-6 Astra reachable`);
  }
  for (const alias of ['gpt', 'openai', 'gpt-5.6', 'gpt-5.6-sol', 'gpt-5.6-terra', 'gpt-5.6-luna', 'astra', 'gpt-6', 'gpt-6-astra',
    'gpt-6.2', 'gpt-6.2-astra', 'gpt-6.2-sol', 'sol 6.2', 'gpt-6.1-terra', 'terra', 'gpt-6.3', 'gpt-6.3-astra']) {
    assert(routes.get(alias) && !routes.get(alias).default_record_id, `${alias} must require surface resolution`);
  }
  // v1.54.0 model aliases: each names exactly its model, one record per surface.
  for (const [alias, model] of [['gpt-6.3-astra', 'gpt-6.3-astra'], ['gpt-6.3', 'gpt-6.3-astra'], ['gpt-6.2-astra', 'gpt-6.2-astra'], ['gpt-6.2-sol', 'gpt-6.2-sol'], ['sol 6.2', 'gpt-6.2-sol'], ['gpt-6.1-terra', 'gpt-6.1-terra'], ['terra', 'gpt-6.1-terra']]) {
    const ids = routes.get(alias).candidate_record_ids;
    assert(ids.length === 3 && ids.every((id) => actualRecords.get(id)?.model_id === model), `${alias} must offer only ${model}`);
    assert(new Set(ids.map((id) => actualRecords.get(id).surface)).size === 3, `${alias} must offer api, app and codex once each`);
  }
  assert(routes.get('gpt-6.2').candidate_record_ids.every((id) => /^gpt-6\.2-/.test(actualRecords.get(id)?.model_id)), 'gpt-6.2 must offer only GPT-6.2 models');
  // gpt-image-2.6: two successors named by the vendor, so no default.
  assert(!routes.get('gpt-image-2.6').default_record_id && routes.get('gpt-image-2.6').candidate_record_ids.length === 2, 'gpt-image-2.6 must offer Sunburst and Flare without picking one');
  // Gamma API: the agent API record is account-gated and cannot be a default.
  assert(!routes.get('gamma api').default_record_id, 'gamma api must not default to an account-gated record');
  for (const alias of ['chatgpt', 'chatgpt chat', 'chatgpt work']) {
    const route = routes.get(alias);
    // Work and Codex: "For most tasks in ChatGPT Work or Codex, start with GPT-6.2
    // Sol" (learn.chatgpt.com/docs/model-selection). Chat keeps GPT-6 Astra:
    // GPT-6.2 Astra/Sol are Work-only.
    const expected = alias === 'chatgpt work' ? 'openai.gpt-6-2-sol.app' : astraIds.app;
    assert(route?.default_record_id === expected, `${alias} must default to ${expected}`);
    assert(route.candidate_record_ids.every((id) => actualRecords.get(id)?.surface === 'app'), `${alias} must contain only app records`);
  }
  assert(routes.get('codex')?.default_record_id === 'openai.gpt-6-2-sol.codex', 'codex must default to the documented GPT-6.2 Sol starting point');
  assert(routes.get('codex').candidate_record_ids.every((id) => actualRecords.get(id)?.surface === 'codex'), 'codex must contain only codex records');

  // [PMO-03] App intelligence and Codex/API effort are separate settings. Ultra support
  // is a capability flag; disabling Ultra for Luna must not erase the native
  // subagent trigger on either receiving surface.
  const claimOf = (record, key) => (record.claims || []).find((item) => item.key === key)?.value;
  const assertUltraMode = (record, expected, label) => {
    assert(record, `${label} record must exist`);
    const modes = claimOf(record, 'app_modes');
    assert(modes && modes.ultra_supported === expected, `${label} Ultra support must be ${expected}`);
    if (record.surface === 'codex') {
      const levels = claimOf(record, 'effort_levels');
      assert(Array.isArray(levels) && levels.includes('ultra') === expected, `${label} effort_levels must ${expected ? 'include' : 'exclude'} ultra`);
    }
    assert(typeof modes.parallel_subagents === 'string' && modes.parallel_subagents.length > 0, `${label} must retain a native delegation trigger independently of Ultra`);
    if (!expected) assert(/does not disable|does not require|without Ultra/i.test(modes.ultra_access || ''), `${label} must say that no Ultra does not mean no delegation`);
    return modes;
  };
  const solWork = assertUltraMode(actualRecords.get('openai.gpt-6-1-sol.app'), true, 'GPT-6.1 Sol Work');
  const solCodex = assertUltraMode(actualRecords.get('openai.gpt-6-1-sol.codex'), true, 'GPT-6.1 Sol Codex');
  const lunaWork = assertUltraMode(actualRecords.get('openai.gpt-6-luna.app'), false, 'GPT-6 Luna Work');
  const lunaCodex = assertUltraMode(actualRecords.get('openai.gpt-6-luna.codex'), false, 'GPT-6 Luna Codex');
  assert(/explicit request/i.test(solWork.parallel_subagents), 'Work delegation must remain explicit outside Ultra');
  assert(/explicit request/i.test(solCodex.parallel_subagents) && /AGENTS\.md|skill/i.test(solCodex.parallel_subagents), 'Codex delegation must follow a direct request or applicable instructions');
  assert(/explicit request/i.test(lunaWork.parallel_subagents), 'Luna Work must keep requested native subagents despite no Ultra');
  assert(/explicit request/i.test(lunaCodex.parallel_subagents) && /AGENTS\.md|skill/i.test(lunaCodex.parallel_subagents), 'Luna Codex must keep its runtime trigger despite no Ultra');
  const solApi = actualRecords.get('openai.gpt-6-1-sol.api');
  assert(solApi.model_id === actualRecords.get('openai.gpt-6-1-sol.app').model_id, 'model identity must be shared across API and Work records');
  assert(solApi.surface === 'api' && actualRecords.get('openai.gpt-6-1-sol.app').surface === 'app', 'the receiving surface must remain separate from model identity');
  assert(!(claimOf(solApi, 'reasoning_effort_values') || []).some((value) => /ultra/i.test(value)), 'Work Ultra must not leak into API reasoning-effort values');

  // [PMO-07] Bite checks: a capability bit flipped in either direction must fail the
  // same contract used against live registry records.
  for (const [id, replacement, expected, label] of [
    ['openai.gpt-6-1-sol.app', false, true, 'Sol Work Ultra removal'],
    ['openai.gpt-6-luna.app', true, false, 'Luna Work Ultra overclaim'],
  ]) {
    const mutated = JSON.parse(JSON.stringify(actualRecords.get(id)));
    claimOf(mutated, 'app_modes').ultra_supported = replacement;
    let rejected = false;
    try { assertUltraMode(mutated, expected, label); } catch (_) { rejected = true; }
    assert(rejected, `${label} mutation must be rejected`);
  }
  // [PMO-03-N3][P2] Keep the flag true but remove the selectable Codex effort.
  // The same contract must reject the exact inconsistency found in review.
  const missingCodexUltra = JSON.parse(JSON.stringify(actualRecords.get('openai.gpt-6-1-sol.codex')));
  const codexEfforts = missingCodexUltra.claims.find((item) => item.key === 'effort_levels');
  codexEfforts.value = codexEfforts.value.filter((level) => level !== 'ultra');
  let missingCodexUltraError = '';
  try { assertUltraMode(missingCodexUltra, true, 'GPT-6.1 Sol Codex'); } catch (error) { missingCodexUltraError = error.message; }
  assert(missingCodexUltraError === 'GPT-6.1 Sol Codex effort_levels must include ultra', 'PMO-03-N3 must reject missing Codex ultra for the effort contract');
  assert(routes.get('gpt').candidate_record_ids.includes('openai.gpt-5-5.api'), 'GPT-5.5 must remain reachable for compatibility');
  assert(!['gpt', 'openai', 'openai-api', 'openai-reasoning'].some((alias) => routes.get(alias)?.default_record_id === 'openai.gpt-5-5.api'), 'GPT-5.5 must not remain a generic default');
  const multiAgent = actualRecords.get('openai.responses-multi-agent-v1.api');
  assert(multiAgent?.channel === 'beta', 'Responses Multi-agent capability must remain beta');
  assert(!actualIndex.routing.some((route) => route.default_record_id === multiAgent.id), 'Responses Multi-agent beta must never be a default');
  for (const alias of ['openai-multi-agent', 'responses-multi-agent']) {
    const multiRoute = routes.get(alias);
    assert(multiRoute?.default_record_id === 'openai.gpt-6-1-sol.api', `${alias} must select the explicitly documented GPT-6.1 Sol`);
    // The beta guide lists GPT-6.3 Astra, GPT-6.2 Astra, GPT-6.2 Sol, GPT-6.1 Sol and GPT-5.6 (2026-12-11).
    assert(multiRoute.candidate_record_ids.every((id) => /^openai\.gpt-6-2-(astra|sol)\.api$/.test(id) || id === 'openai.gpt-6-3-astra.api' || id === 'openai.gpt-6-1-sol.api' || /^openai\.gpt-5-6-.*\.api$/.test(id)), `${alias} must contain only models explicitly supported by the beta`);
    assert(JSON.stringify(multiRoute.capability_record_ids) === JSON.stringify([multiAgent.id]), `${alias} must load its beta capability record`);
  }
  assert(![...actualRecords.values()].some((record) => record.model_id === 'gpt-5.6-pro'), 'gpt-5.6-pro is not a valid model slug');
  passed++;
} catch (error) {
  failed++;
  console.error(`FAIL openai-production-routing: ${error.message}`);
}

try {
  const routesAnthropic = new Map(actualIndex.routing.map((route) => [route.alias, route]));
  const opus5Api = 'anthropic.claude-opus-5.api';
  const opus5App = 'anthropic.claude-opus-5.app';
  const currentOpus = 'anthropic.claude-opus-5-5.api';
  assert(actualRecords.has(opus5Api), `missing Claude Opus 5 record ${opus5Api}`);
  assert(actualRecords.has(opus5App), `missing Claude Opus 5 record ${opus5App}`);
  assert(actualRecords.get(opus5Api).channel === 'legacy', 'Opus 5 is Active (legacy) in the current official model page');
  assert(actualRecords.get(opus5App).surface === 'app', 'Claude Opus 5 app record must stay on app surface');
  assert(actualRecords.get(currentOpus)?.channel === 'production', 'the current default must be the documented production Opus 5.5');
  for (const alias of ['claude', 'anthropic', 'claude code', 'claude-code', 'opus']) {
    const route = routesAnthropic.get(alias);
    assert(route?.default_record_id === currentOpus, `${alias} must default to the current Opus 5.5 API`);
    assert(route.candidate_record_ids.includes(opus5Api), `${alias} must list Claude Opus 5 API as a candidate`);
  }
  for (const alias of ['opus 5', 'claude opus 5', 'claude-opus-5']) {
    const route = routesAnthropic.get(alias);
    assert(route && !route.default_record_id, `${alias} must preserve the legacy target without making it a generic default`);
    assert(route.candidate_record_ids.includes(opus5Api) && route.candidate_record_ids.includes(opus5App), `${alias} must retain both explicit legacy surfaces`);
  }
  // fable/mythos stay family aliases whose surface fork is unresolved. The
  // explicit frontier route does resolve, to Fable 5.2 on the API surface
  // (Fable 5.1 went legacy when Fable 5.2 launched on 2026-11-09),
  // while bare "claude" follows the current Opus (pinned in the loop above).
  for (const alias of ['fable', 'mythos']) {
    const route = routesAnthropic.get(alias);
    assert(route && !route.default_record_id, `${alias} must not carry an implicit default`);
  }
  const fable51Api = 'anthropic.claude-fable-5-1.api';
  const fable52Api = 'anthropic.claude-fable-5-2.api';
  const mythos51App = 'anthropic.claude-mythos-5-1.app';
  const frontier = routesAnthropic.get('claude-frontier');
  assert(frontier?.default_record_id === fable52Api, `claude-frontier must default to ${fable52Api}, not ${frontier?.default_record_id}`);
  assert(frontier.candidate_record_ids.includes(fable52Api), 'claude-frontier must list the Fable 5.2 API record as a candidate');
  assert(routesAnthropic.get('fable').candidate_record_ids.includes(fable52Api), 'fable must reach the Fable 5.2 API record');
  assert(routesAnthropic.get('fable').candidate_record_ids.includes(fable51Api), 'fable must still reach the legacy Fable 5.1 API record');
  assert(frontier.candidate_record_ids.includes(mythos51App) || routesAnthropic.get('mythos').candidate_record_ids.includes(mythos51App), 'Mythos 5.1 has no route of its own and must stay reachable through mythos or claude-frontier');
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
  // v1.49.0. Wave B's chat rules are tag-driven, so they can name behaviour
  // without naming models. That only holds while each tag stays on exactly
  // the records it was written for — same shape as the Opus 5 guard above.
  const ASTRA_TAGGED = ['openai.gpt-6-astra.api', 'openai.gpt-6-astra.app', 'openai.gpt-6-astra.codex'];
  const FABLE_TAGGED = ['anthropic.claude-fable-5-1.api', 'anthropic.claude-fable-5-1.app'];
  const TAG_OWNERS = {
    prose_default: [...ASTRA_TAGGED, ...FABLE_TAGGED],
    positive_formatting: [...ASTRA_TAGGED, ...FABLE_TAGGED],
    ask_when_material: [...ASTRA_TAGGED, ...FABLE_TAGGED],
    anti_slop: ASTRA_TAGGED,
    implied_action: ASTRA_TAGGED,
    tool_applicability_required: FABLE_TAGGED,
    // Spec 0006: only API records whose vendor documents an anti-early-stop
    // block for unattended runs. The Codex and app records stay untagged.
    early_stop_guard: [
      'anthropic.claude-fable-5-2.api',
      'anthropic.claude-opus-5-5.api',
      'openai.gpt-6-2-astra.api',
      'openai.gpt-6-2-sol.api',
      'openai.gpt-6-3-astra.api',
    ],
  };
  for (const [tag, owners] of Object.entries(TAG_OWNERS)) {
    for (const id of owners) {
      assert(actualRecords.has(id), `missing record ${id}, which must carry ${tag}`);
      assert((actualRecords.get(id).prompting_constraints || []).includes(tag), `${id} must carry ${tag}`);
    }
    const carriers = [...actualRecords.values()].filter((r) => (r.prompting_constraints || []).includes(tag)).map((r) => r.id).sort();
    assert(
      JSON.stringify(carriers) === JSON.stringify([...owners].sort()),
      `${tag} must be carried by exactly [${[...owners].sort().join(', ')}]; found [${carriers.join(', ')}]`,
    );
  }
  passed++;
} catch (error) {
  failed++;
  console.error(`FAIL wave-b-prompting-tags: ${error.message}`);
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
  // older-but-healthy record" — applies verbatim to all the others. Changing a
  // default is a deliberate act and should require editing this map.
  const PINNED_DEFAULTS = {
    // Advisor Tool (2026-12-09, owner's card): the route picks the executor; the
    // tool record is a capability. Docs quick start: Sonnet executor, Opus advisor.
    'advisor': 'anthropic.claude-sonnet-5-5.api',
    'advisor tool': 'anthropic.claude-sonnet-5-5.api',
    'anthropic': 'anthropic.claude-opus-5-5.api',
    'antigravity': 'google.gemini-4-hydrogen.api',
    'bigmodel': 'zai-bigmodel.glm-5-4.api',
    'chatgpt': 'openai.gpt-6-astra.app',
    'chatgpt chat': 'openai.gpt-6-astra.app',
    'chatgpt work': 'openai.gpt-6-2-sol.app',
    'claude': 'anthropic.claude-opus-5-5.api',
    'claude code': 'anthropic.claude-opus-5-5.api',
    'claude-code': 'anthropic.claude-opus-5-5.api',
    'claude-frontier': 'anthropic.claude-fable-5-2.api',
    'codex': 'openai.gpt-6-2-sol.codex',
    'gamma': 'gamma.gamma-app.app',
    'gemini': 'google.gemini-4-hydrogen.api',
    'glm': 'zai-bigmodel.glm-5-4.api',
    'google': 'google.gemini-4-hydrogen.api',
    // gpt-image: no default. gpt-image-2 is deprecated (shutdown 2027-02-10) and
    // the deprecations page names two successors, "gpt-image-2.6-sunburst or
    // gpt-image-2.6-flare", not one; both are candidates (2026-12-04).
    'grok': 'xai.grok-4-7.api',
    'haiku': 'anthropic.claude-haiku-5-5.api',
    'kimi': 'moonshot-ai.kimi-k3-1-pro.api',
    'managed-agents': 'anthropic.claude-opus-5-5.api',
    'moonshot': 'moonshot-ai.kimi-k3-1-pro.api',
    'nano banana': 'google.gemini-nano-banana-3.images-api',
    'openai-api': 'openai.gpt-6-3-astra.api',
    'openai-multi-agent': 'openai.gpt-6-1-sol.api',
    'openai-reasoning': 'openai.gpt-6-3-astra.api',
    'opus': 'anthropic.claude-opus-5-5.api',
    'perplexity': 'perplexity.agent-api.agent-api',
    'responses-multi-agent': 'openai.gpt-6-1-sol.api',
    'runway': 'runway.gen4-5.video-api',
    'sonnet': 'anthropic.claude-sonnet-5-5.api',
    'sonar': 'perplexity.agent-api.agent-api',
    'stability ai': 'stability-ai.sd3-5-large.api',
    'stable diffusion': 'stability-ai.sd3-5-large.api',
    'xai': 'xai.grok-4-7.api',
    'z.ai': 'zai-bigmodel.glm-5-4.api',
    'zai': 'zai-bigmodel.glm-5-4.api',
    'zhipu': 'zai-bigmodel.glm-5-4.api',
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
    actualRecords.get(PINNED_DEFAULTS.google).surface === 'api',
    'the Google default must be a text/api record, not an image or video one',
  );

  // Deprecated OpenAI reasoning models must not drift back to production.
  for (const id of ['openai.o3.api', 'openai.o4-mini.api']) {
    const record = actualRecords.get(id);
    assert(record, `missing ${id}`);
    assert(['deprecated', 'retired'].includes(record.channel), `${id} is labelled Deprecated upstream (o4-mini shut down 2026-10-23) and must not be production`);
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
  for (const id of ['deepseek.deepseek-v4-pro.api', 'deepseek.deepseek-flash.api', 'deepseek.deepseek-v4-flash.api']) {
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
  for (const [id, sunset] of [['google.gemini-3-1-flash-lite.api', '2027-05-07'], ['google.gemini-2-5-flash-image.images-api', '2027-03-15']]) {
    assert(actualRecords.get(id)?.availability.sunset_on === sunset, `${id} must record its announced shutdown date ${sunset}`);
  }

  // Perplexity presets: the tier rename is only half the correction; the page
  // lists six tiers and the sweep first captured five.
  const presets = (actualRecords.get('perplexity.agent-api.agent-api')?.claims || []).find((c) => c.key === 'presets');
  assert(presets, 'perplexity.agent-api must keep the presets claim');
  for (const tier of ['fast', 'low', 'medium', 'high', 'xhigh', 'ultra']) {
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

  // Routing: five family aliases resolve to the flagship (GLM-5.4 since
  // 2026-12-04, "our latest flagship model GLM-5.4"), with GLM-5.3 and 5.2
  // still reachable; the two agentic aliases stay defaultless because their
  // records are account-gated.
  for (const alias of ['glm', 'bigmodel', 'z.ai', 'zai', 'zhipu']) {
    const route = routes.get(alias);
    assert(route?.default_record_id === 'zai-bigmodel.glm-5-4.api',
      `${alias} must default to zai-bigmodel.glm-5-4.api`);
    assert(route.candidate_record_ids.includes('zai-bigmodel.glm-5-3.api'),
      `${alias} must keep GLM-5.3 reachable as a candidate`);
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
    assert(route.candidate_record_ids.includes('zai-bigmodel.glm-5-4.coding-plan-api'),
      `${alias} must offer the GLM-5.4 coding-plan record`);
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
// v1.45.1: the date passed. The Model List now says "Calls to these models now
// return a 404 (model not found) error", so the four records are retired and
// unavailable, and the date they carry is the shutdown that happened.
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
      record.channel === 'retired',
      `${id}: the platform shut it down on ${SUNSET} (calls return 404), so its channel must be retired, not ${record.channel}`,
    );
    assert(
      record.availability.status === 'unavailable',
      `${id}: shut down on ${SUNSET}, so its availability must be unavailable, not ${record.availability.status}`,
    );
    assert(
      record.availability.sunset_on === SUNSET,
      `${id} must record the announced shutdown date ${SUNSET}`,
    );
    assert(
      (record.claims || []).some((c) => c.key === 'shutdown_on' && c.value === SUNSET),
      `${id} must carry shutdown_on ${SUNSET} like every other retired record`,
    );
    assert(
      record.prompting_constraints.includes('deprecated_do_not_default'),
      `${id} must carry deprecated_do_not_default`,
    );
    assert(
      !actualIndex.routing.some((route) => route.default_record_id === id),
      `${id} is being shut down and must not be any alias's default`,
    );
  }

  // Still selectable when named — like every other retired record, so a caller
  // who names the model gets the shutdown fact instead of silence.
  assert(
    routes.get('kimi').candidate_record_ids.includes('moonshot-ai.kimi-k2-5.api'),
    'kimi-k2.5 must stay a candidate so a caller who names it learns it was shut down',
  );
  for (const id of RETIRING.slice(1)) {
    assert(
      routes.get('kimi').candidate_record_ids.includes(id),
      `${id} must stay reachable as a candidate`,
    );
  }

  // K3 is unaffected by the sunset and stays reachable; since 2026-12-04 the
  // default is K3.1 Pro ("our most capable 3T-class open-weight model to date").
  for (const alias of ['kimi', 'moonshot']) {
    assert(
      routes.get(alias)?.default_record_id === 'moonshot-ai.kimi-k3-1-pro.api',
      `${alias} must default to moonshot-ai.kimi-k3-1-pro.api`,
    );
    assert(routes.get(alias).candidate_record_ids.includes('moonshot-ai.kimi-k3.api'), `${alias} must keep K3 reachable`);
  }

  // Keep historical K2.5 figures separate from the current K3 limits. The
  // original 1,500 figure counts tool calls, not sequential steps.
  const swarm = actualRecords.get('moonshot-ai.kimi-agent-swarm.app');
  const limits = swarm.claims.find((c) => c.key === 'agent_swarm_limits');
  assert(limits, 'the swarm record must keep agent_swarm_limits');
  assert(
    limits.value['historical_kimi_k2.5']?.subagents_up_to === 100
      && limits.value['historical_kimi_k2.5']?.tool_calls_more_than === 1500
      && limits.value.current_model === 'kimi-k3'
      && limits.value.subagents_up_to === 300
      && limits.value.tool_calls_more_than === 4000,
    'the swarm record must distinguish documented K2.5 and K3 subagent and tool-call limits',
  );

  // The parameter reference no longer lists any of the four, so none of them
  // may cite it, and the sampling claims it used to support are gone with it.
  for (const id of RETIRING) {
    const record = actualRecords.get(id);
    assert(!record.source.some((s) => s.url === 'https://platform.kimi.ai/docs/api/models-overview'),
      `${id}: the parameter reference no longer documents this model and must not be cited`);
    assert(!(record.claims || []).some((c) => ['full_sampling_parameters', 'default_temperature', 'context_window_tokens', 'thinking_mode'].includes(c.key)),
      `${id}: a retired model must not carry operating claims no page documents any more`);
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
    'kimi-code: disabling thinking substitutes another model (K2.8 Preview since late 2026), so the record must carry thinking_required');
  const thinking = code.claims.find((c) => c.key === 'thinking_mode');
  assert(thinking && /K2\.8/.test(thinking.value),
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

  // Every callable id stays recorded: naming the wrong one is a request error
  // and the model version name is rejected outright. k3 and k3-256k left the
  // plan on 2026-12-18 (#153) and must not come back as callable ids.
  const variants = code.claims.find((c) => c.key === 'model_variants');
  assert(variants, 'kimi-code must keep model_variants');
  for (const id of ['k3', 'k3-256k']) {
    assert(!variants.value.some((v) => v.startsWith(`${id} `)), `kimi-code model_variants must not offer the retired id ${id}`);
  }
  for (const id of ['k3.1-pro', 'k3.1-pro-highspeed', 'kimi-for-coding', 'kimi-for-coding-highspeed']) {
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
    assert(route.default_record_id === 'zai-bigmodel.glm-5-4.api',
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

// ── v1.45.1: the registry refresh that found more than dates ────────────────
// 67 records re-read against their cited pages. Each pin below is a value a
// page contradicted, a lifecycle a page changed, or a citation that had
// stopped documenting the record. A green suite said nothing about any of
// them before this block existed.
try {
  const routes = new Map(actualIndex.routing.map((route) => [route.alias, route]));
  const claimOf = (id, key) => (actualRecords.get(id)?.claims || []).find((c) => c.key === key)?.value;
  const cites = (id, host) => (actualRecords.get(id)?.source || []).some((s) => s.url.includes(host));

  // Google: Omni moved to a versioned, non-preview id; Veo GA ids live on Vertex.
  const omni = actualRecords.get('google.gemini-omni-flash-preview.interactions-api');
  assert(omni.model_id === 'gemini-omni-1.2-flash', 'the Omni record must carry the versioned Omni id gemini-omni-1.2-flash (1.1 routes to 1.2 since 2026-12-03); the page no longer names the preview id');
  assert(omni.channel === 'production' && omni.availability.status === 'public', 'gemini-omni-1.2-flash has no preview suffix and no gating wording, so it must read production/public');
  assert(!(claimOf('google.veo-3-1-fast-generate-001.video-api', 'resolutions') || []).includes('4K'), 'veo-3.1-fast-generate-001 must not offer 4K: "Supported output resolutions: 720p, 1080p"');
  const lite001 = actualRecords.get('google.veo-3-1-lite-generate-001.video-api');
  assert(lite001.channel === 'preview' && lite001.availability.status === 'region_gated', 'Vertex Lite must retain its documented Preview stage and regional access restriction');
  for (const id of ['google.veo-3-1-generate-001.video-api', 'google.veo-3-1-fast-generate-001.video-api', 'google.veo-3-1-lite-generate-001.video-api']) {
    assert(cites(id, 'docs.cloud.google.com'), `${id} must cite the Vertex AI page; the Gemini API page names no -001 id`);
    assert(actualRecords.get(id).availability.status === 'region_gated', `${id} must expose its regional restriction`);
    assert(JSON.stringify(actualRecords.get(id).availability.regions) === JSON.stringify(['us-central1']), `${id} must not imply global deployment`);
  }
  assert(routes.get('veo') && !routes.get('veo').default_record_id, 'veo must resolve deployment and region before selecting a gated Vertex record');

  // Black Forest Labs: dev has no hosted API; guidance and steps belong to flex alone.
  const dev = actualRecords.get('black-forest-labs.flux-2-dev.api');
  assert(dev.channel === 'retired' && dev.availability.status === 'unavailable', 'FLUX.2 [dev] has no hosted API ("Local only … no hosted API") and must stay retired/unavailable on the api surface');
  assert(claimOf('black-forest-labs.flux-2-klein.api', 'reference_image_limit') === 4, 'klein takes at most 4 reference images ("like Pro but max 4 images"), not 8');
  // Operation-conditioned limits (PR #34 review): a flat maximum lets the media
  // profile recommend an edit the API rejects.
  const flux3Size = claimOf('black-forest-labs.flux-3-image.api', 'size_constraints');
  assert(flux3Size?.max_total_pixels === 16822272 && flux3Size?.max_total_pixels_with_reference_images === 4194304,
    'FLUX 3 Image must keep the lower pixel cap for requests with reference images ("at most 4194304 with reference images")');
  assert(claimOf('black-forest-labs.flux-3-image-klein.api', 'size_constraints')?.max_total_pixels_with_reference_images === undefined,
    'FLUX 3 Klein documents no reference-conditioned pixel cap; do not copy the FLUX 3 Image one');
  for (const id of ['luma-ai.uni-1.images-api', 'luma-ai.uni-1-max.images-api']) {
    const refs = claimOf(id, 'reference_image_limit');
    assert(refs?.text_to_image === 9 && refs?.image_editing === 8, `${id}: "up to 9 reference images ... for text-to-image, or up to 8 for image editing" must stay split by operation`);
  }
  for (const id of ['black-forest-labs.flux-2-klein.api', 'black-forest-labs.flux-2-pro.api', 'black-forest-labs.flux-2-max.api', 'black-forest-labs.flux-2-dev.api']) {
    assert(claimOf(id, 'guidance_range') === undefined && claimOf(id, 'steps_range') === undefined, `${id}: guidance and steps belong to flex alone; only Flux2FlexInputs declares them`);
  }
  assert(Array.isArray(claimOf('black-forest-labs.flux-2-flex.api', 'guidance_range')), 'flex must keep guidance_range; it is the one FLUX.2 model whose schema exposes it');

  // xAI: reasoning defaults to high and cannot be disabled.
  assert(claimOf('xai.grok-4-5.api', 'default_reasoning_effort') === 'high', 'grok-4.5 defaults to high: "If not specified, reasoning_effort defaults to \"high\""');
  assert(!(claimOf('xai.grok-4-5.api', 'reasoning_effort_values') || []).includes('none'), 'grok-4.5 reasoning cannot be disabled, so "none" is not an effort value');

  // DeepSeek: the preserve rule has two branches and the models are public.
  for (const id of ['deepseek.deepseek-v4-pro.api', 'deepseek.deepseek-flash.api', 'deepseek.deepseek-v4-flash.api']) {
    const rule = String(claimOf(id, 'preserve_thinking'));
    assert(/with the tools parameter/i.test(rule) && /without tools/i.test(rule), `${id}: preserve_thinking must state both branches — required with tools, not required without`);
    assert(actualRecords.get(id).availability.status === 'public', `${id}: no cited page gates the model ("API is updated & available today!"), so it must read public`);
    const ignored = claimOf(id, 'ignored_parameters');
    // Since late 2026 deepseek-v4-pro ignores top_p in thinking mode instead of
    // non-thinking mode ("in thinking mode your value is ignored ... in
    // non-thinking mode it takes effect"); the Flash models kept the old split.
    const pro = id === 'deepseek.deepseek-v4-pro.api';
    assert(
      JSON.stringify(ignored?.thinking) === JSON.stringify(pro ? ['temperature', 'presence_penalty', 'frequency_penalty', 'top_p'] : ['temperature', 'presence_penalty', 'frequency_penalty'])
        && JSON.stringify(ignored?.non_thinking) === JSON.stringify(pro ? [] : ['top_p']),
      `${id}: ignored parameters must be scoped to thinking and non-thinking modes`,
    );
  }

  // Anthropic: two API records are legacy; Haiku 4.5 uses extended, not adaptive, thinking.
  for (const id of ['anthropic.claude-sonnet-4-6.api', 'anthropic.claude-fable-5.api']) {
    assert(actualRecords.get(id).channel === 'legacy', `${id} is under "Legacy models (still available)" on the models overview and must read legacy`);
    assert(actualRecords.get(id).availability.status === 'public', `${id} is still served (deprecations table: Active) and must stay public`);
  }
  const fable51 = actualRecords.get('anthropic.claude-fable-5-1.api');
  assert(fable51?.channel === 'legacy', 'anthropic.claude-fable-5-1.api reads "Active (legacy)" since Fable 5.2 launched and must not stay production');
  assert(fable51.availability.status === 'public', 'Fable 5.1 is still on the Claude API for all customers, so its API record must read public');
  const fable52 = actualRecords.get('anthropic.claude-fable-5-2.api');
  assert(fable52?.channel === 'production', 'anthropic.claude-fable-5-2.api is the current frontier record and must read production');
  assert(fable52.availability.status === 'public', 'Fable 5.2 needs no access approval on the Claude API, so its API record must read public');
  const haiku = actualRecords.get('anthropic.claude-haiku-4-5-20251001.api');
  assert(!haiku.prompting_constraints.includes('adaptive_thinking') && !haiku.prompting_constraints.includes('fixed_thinking_budget_forbidden'), 'Haiku 4.5 has Extended thinking with effort "Not supported" per the models overview; it must not carry the adaptive-thinking tags');

  // OpenAI: quality auto, no Codex cloud on 5.6 Luna, shutdown dates cited where they live.
  assert((claimOf('openai.gpt-image-2.images-api', 'quality_values') || []).includes('auto'), 'gpt-image-2 quality must include auto; auto is the documented default');
  // 5.6 Sol was the one GPT-5.6 model with Codex cloud; its Codex record is gone (2026-12-23).
  assert(!(claimOf('openai.gpt-5-6-luna.codex', 'platforms_supported') || []).includes('Codex cloud'), 'openai.gpt-5-6-luna.codex is not supported in Codex cloud per the model matrix');
  for (const id of ['openai.gpt-image-1-5.images-api', 'openai.gpt-image-1-mini.images-api', 'openai.chatgpt-image-latest.images-api', 'openai.dall-e-2.variations-api', 'openai.sora-2.video-api', 'openai.sora-2-pro.video-api']) {
    assert(cites(id, '/api/docs/deprecations'), `${id} must cite the deprecations page; it is the only page that states its shutdown date`);
  }

  // Stability, Runway.
  for (const id of ['stability-ai.sd3-5-large.api', 'stability-ai.sd3-5-large-turbo.api', 'stability-ai.sd3-5-medium.api', 'stability-ai.sd3-5-flash.api']) {
    assert(JSON.stringify(claimOf(id, 'cfg_scale_range')) === '[1,10]', `${id}: cfg_scale is 1..10 on the sd3 endpoint ("cfg_scale number [ 1 .. 10 ]"), not 1..20`);
  }
  const ratios = claimOf('runway.gen4-5.video-api', 'ratio_values') || [];
  assert(ratios.length === 6 && !ratios.includes('672:1584'), 'gen4.5 has six ratios; 672:1584 has zero occurrences in the API reference');
  assert(JSON.stringify(claimOf('runway.aleph2.video-api', 'duration_range_seconds')) === '[2,30]', 'aleph2 accepts a 2–30-second input video ("Aleph 2.0 supports input videos from 2–30 seconds")');

  // Midjourney, Lightricks: superseded models are legacy and carry no default.
  const mj = actualRecords.get('midjourney.v8-1.app');
  assert(mj.channel === 'legacy' && claimOf('midjourney.v8-1.app', 'version_released_on') === '2026-04-14', 'V8.2 is the default since 2026-07-24; V8.1 is legacy and was released 2026-04-14 (2026-06-10 was its default-since date)');
  for (const id of ['lightricks.ltx-2-3-22b-dev.open-weights', 'lightricks.ltx-2-3-22b-distilled-1-1.open-weights']) {
    assert(actualRecords.get(id).channel === 'legacy', `${id} is legacy behind LTX-2.5 ("#### Legacy: LTX-2.3")`);
  }
  for (const alias of ['lightricks', 'ltx']) {
    assert(!routes.get(alias)?.default_record_id, `${alias} must carry no default until an LTX-2.5 record exists; every candidate is legacy`);
  }

  // Kling, ByteDance.
  for (const id of ['kling-ai.kling-v3.video-api', 'kling-ai.kling-v3-omni.video-api']) {
    assert(claimOf(id, 'mode_values') === undefined && claimOf(id, 'extension_endpoint') === undefined, `${id}: the current endpoint has a resolution enum, no mode field, and no extension endpoint`);
    assert((claimOf(id, 'resolutions') || []).includes('4k'), `${id} must list 4k among its resolutions ("4k: Output video with a resolution of 4K.")`);
  }
  const lite = actualRecords.get('bytedance.seedream-5-0-lite.modelark-api');
  assert(lite.model_id === 'seedream-5-0-lite-260128' && !(claimOf('bytedance.seedream-5-0-lite.modelark-api', 'resolutions') || []).includes('1K'), 'Seedream 5.0 Lite is the dated seedream-5-0-lite-260128 and starts at 2K ("Optional values: 2K, 3K, 4K")');
  assert(cites('bytedance.doubao-seedance-2-0-260128.modelark-api', 'volcengine.com'), 'the doubao record must cite Volcengine; nothing crosses the brand boundary from the dreamina record');

  passed++;
} catch (error) {
  failed++;
  console.error(`FAIL v1451-registry-refresh: ${error.message}`);
}

try {
  // v1.46.0 RC-4. The staleness windows were literals in the validator and prose
  // in SKILL.md at the same time; the two could disagree and nothing compared
  // them. They are data now, so prove the validator actually reads that data:
  // move the production window and a record that was fresh must go stale.
  const policy = JSON.parse(fs.readFileSync(defaultPolicyFile, 'utf8'));
  assert(policy.document_type === 'policy', 'references/policy.json must declare document_type policy');
  assert(policy.staleness.short_window_days === 14, 'short window must be 14 days');
  assert(policy.staleness.production_window_days === 60, 'production window must be 60 days');

  const fixture = buildFixture();
  // The record is production and verified 30 days ago: inside the real 60-day
  // window, outside a 1-day one.
  editJson(fixture.shard, (value) => {
    value.records[0].last_verified = new Date(Date.parse(`${fixtureManifest.today}T00:00:00Z`) - 30 * 86400000).toISOString().slice(0, 10);
  });
  const shipped = validateRegistry({ skillDir: fixture.skillDir, today: fixtureManifest.today });
  assert(shipped.ok, `30-day-old production record must be fresh under the shipped policy: ${shipped.errors.join('; ')}`);

  const policyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prompt-master-policy-'));
  const tightFile = path.join(policyDir, 'policy.json');
  const tight = JSON.parse(JSON.stringify(policy));
  tight.staleness.production_window_days = 1;
  writeJson(tightFile, tight);
  const tightened = validateRegistry({ skillDir: fixture.skillDir, today: fixtureManifest.today, policyFile: tightFile });
  assert(!tightened.ok, 'a 1-day production window must make the same record stale');
  assert(
    tightened.errors.some((error) => error.includes('stale for routing (30 days; maximum 1)')),
    `the error must quote the window from policy.json; got: ${tightened.errors.join('; ')}`,
  );

  // Same file, reached through the documented environment override.
  const previousPath = process.env.PM_POLICY_PATH;
  process.env.PM_POLICY_PATH = tightFile;
  let viaEnv;
  try { viaEnv = validateRegistry({ skillDir: fixture.skillDir, today: fixtureManifest.today }); }
  finally {
    if (previousPath === undefined) delete process.env.PM_POLICY_PATH;
    else process.env.PM_POLICY_PATH = previousPath;
  }
  assert(!viaEnv.ok, 'PM_POLICY_PATH must override the shipped policy file');

  // Fail closed: no policy means no thresholds, not "every window is infinite".
  const missing = validateRegistry({ skillDir: fixture.skillDir, today: fixtureManifest.today, policyFile: path.join(policyDir, 'absent.json') });
  assert(!missing.ok, 'a missing staleness policy must fail closed');
  assert(missing.errors.some((error) => error.includes('staleness policy')), `missing policy must be named in the error; got: ${missing.errors.join('; ')}`);

  // --horizon warns before the window closes; it never turns an error into a warning.
  const near = buildFixture();
  editJson(near.shard, (value) => {
    value.records[0].last_verified = new Date(Date.parse(`${fixtureManifest.today}T00:00:00Z`) - 55 * 86400000).toISOString().slice(0, 10);
  });
  const quiet = validateRegistry({ skillDir: near.skillDir, today: fixtureManifest.today });
  assert(quiet.ok && quiet.warnings.length === 0, 'without --horizon there are no warnings');
  const warned = validateRegistry({ skillDir: near.skillDir, today: fixtureManifest.today, horizon: 14 });
  assert(warned.ok, 'a record inside its window must still validate under --horizon');
  assert(
    warned.warnings.some((warning) => warning.includes('expires in 5 days')),
    `--horizon must warn 5 days before a 60-day window closes; got: ${warned.warnings.join('; ')}`,
  );
  const stale = buildFixture();
  editJson(stale.shard, (value) => {
    value.records[0].last_verified = new Date(Date.parse(`${fixtureManifest.today}T00:00:00Z`) - 61 * 86400000).toISOString().slice(0, 10);
  });
  editJson(stale.index, (value) => { delete value.routing[0].default_record_id; });
  const past = validateRegistry({ skillDir: stale.skillDir, today: fixtureManifest.today, horizon: 14 });
  assert(!past.ok, 'an already-stale record must still error under --horizon');
  assert(past.warnings.length === 0, 'an already-stale record must not be downgraded to a warning');
  passed++;
} catch (error) {
  failed++;
  console.error(`FAIL v146-policy-thresholds: ${error.message}`);
}

// ── v1.51.0 T-14 / G-06 (RC-5): family claim-key parity ─────────────────────
// A production record's claim-key SET must match its siblings *in the same
// model family*: same vendor, same surface, same channel, same family stem.
// Astra shipped without the default_reasoning_effort/knobs that every other
// GPT-5.6-tier .api record carries (F07); nothing enforced that two records
// answering the same "which fields does this surface carry" question agree.
// The check runs over every vendor (G-06), not only OpenAI.
//
// Grouping refinement (v1.51.0): the first cut grouped by vendor + surface
// alone. That lumps records that answer different questions — a video model
// beside an image model on bytedance|modelark-api, a Claude Code capability
// record beside a model, a GLM-5 generation beside GLM-5.3 — and it demanded
// 245 written exceptions across 48 records. An exception list that long is a
// whitelist, not an invariant; this repository has already paid for that class
// once ("a whitelist keyed by name absorbs the regression it should notice",
// v1.44.0). Grouping by family leaves 52 exceptions across
// 19 records over 10 of the 17 compared families,
// each one a documented product difference. The refinement is not a loosening
// by count alone: 17 families are compared where the vendor+surface cut had 20
// groups, and the three GPT-5.6 variants are now compared on all three
// surfaces (api, app, codex) instead of being averaged in with GPT-6 and
// GPT-5.5 on api.
//
// familyStem(model_id): lowercase, normalise '_' to '-', drop a trailing
// YYMMDD/YYYYMMDD date stamp, then keep the tokens up to and including the
// first token containing a digit, plus any consecutive purely numeric tokens
// continuing it. Everything after — the variant name — is dropped. A model id
// with no digit at all keeps only its first token, so a brand ships one family
// per surface:
//   gpt-5.6-sol / gpt-5.6-terra / gpt-5.6-luna -> gpt-5.6
//   gpt-6-astra                                -> gpt-6
//   gemini-3.7-flash                           -> gemini-3.7
//   seedream-5-0-260128 / seedream-5-0-lite    -> seedream-5-0
//   dreamina-seedance-2-0-fast-260128          -> dreamina-seedance-2-0
//   claude-haiku-4-5-20251001                  -> claude-haiku-4-5
//   sd3.5-large-turbo                          -> sd3.5
//   sonar-deep-research                        -> sonar
//
// Decision, documented rather than implicit: a version bump ends a family.
// `gpt-6` and `gpt-5.6` are NOT one family, and neither are `glm-5` and
// `glm-5.3`; `seedream-*` and `seedance-*` are different products and were
// never one. A vendor that reworks the documented parameter set across a
// generation is doing so deliberately, and forcing parity across that boundary
// produces exceptions that record nothing. The cost is that a family with a
// single production record on a surface is not compared at all — Astra is one
// — which is why T-15 pins that record's keys directly.
//
// Capability records (any id listed in a route's capability_record_ids) are
// excluded: they describe a host feature, not a model, and carry a different
// claim set by construction.

// Map: record id -> array of { key, reason }. A record listed here is exempt
// from the parity check for exactly the named key(s), and T-15 reads it as the
// documented-absent form of a key it would otherwise require.
// Filled by C4 (wave C, v1.51.0) and re-derived by C5 under family grouping:
// only the exceptions still required by a same-family comparison survived,
// with their original reasons. Every entry names a product difference or a page
// that does not document the key; "not verified this wave" is not a reason.
// Pages re-read on 2026-09-06 say so; what a page was found to lack is
// recorded in docs/sources.md.
const FAMILY_CLAIM_EXCEPTIONS = {
  // ── openai | api | gpt-6 ─────────────────────────────────────────────
  // Not required by the parity check (GPT-6 Astra is the only production
  // record in its family on this surface); T-15 below reads this entry as
  // the documented-absent form of default_reasoning_effort.
  'openai.gpt-6-astra.api': [
    { key: 'default_reasoning_effort', reason: 'vendor page states no default; NOT_DOCUMENTED 2026-09-06 (models/gpt-6-astra and guides/latest-model re-read 2026-09-06: the migration section says only "If you currently use none or minimal, start with low and compare results" and names no default). Recorded in docs/sources.md' },
  ],

  // ── black-forest-labs | api | production | flux-2 ───────────────────────────
  'black-forest-labs.flux-2-klein.api': [
    { key: 'guidance_range', reason: 'klein is step-distilled and carries steps/guidance in unsupported_parameters; only the [flex] endpoint exposes a guidance range' },
    { key: 'image_capabilities', reason: 'grounding is a FLUX.2 [max] capability; the klein page lists no image capability of this kind' },
    { key: 'safety_tolerance_range', reason: 'the safety_tolerance range is documented on the [flex] endpoint reference; the klein page states none' },
    { key: 'steps_range', reason: 'same: klein runs a fixed 4-step schedule and lists steps as unsupported' },
  ],
  'black-forest-labs.flux-2-pro.api': [
    { key: 'architecture', reason: 'architecture and weights are published for the open-weight [klein] family only; the hosted [pro] endpoint page states none' },
    { key: 'guidance_range', reason: 'pro carries steps/guidance in unsupported_parameters; only [flex] exposes a guidance range' },
    { key: 'image_capabilities', reason: 'grounding is a [max] capability; the pro page lists none' },
    { key: 'model_variants', reason: 'the variant list (4b / 9b / 9b-preview) belongs to the open-weight klein family; [pro] is a single hosted endpoint' },
    { key: 'safety_tolerance_range', reason: 'the range is documented on the [flex] endpoint reference; the pro page states none' },
    { key: 'steps_range', reason: 'same: pro lists steps as unsupported' },
  ],
  'black-forest-labs.flux-2-flex.api': [
    { key: 'architecture', reason: 'architecture is published for the open-weight [klein] family only' },
    { key: 'image_capabilities', reason: 'grounding is a [max] capability; the flex page lists none' },
    { key: 'model_variants', reason: 'the variant list belongs to the open-weight klein family; [flex] is a single hosted endpoint' },
    { key: 'unsupported_parameters', reason: 'inverted by design: [flex] is the endpoint that supports steps and guidance, which is why it is the only one carrying steps_range and guidance_range and the only one with nothing to list as unsupported' },
  ],
  'black-forest-labs.flux-2-max.api': [
    { key: 'architecture', reason: 'architecture is published for the open-weight [klein] family only' },
    { key: 'guidance_range', reason: 'max carries steps/guidance in unsupported_parameters; only [flex] exposes a guidance range' },
    { key: 'model_variants', reason: 'the variant list belongs to the open-weight klein family' },
    { key: 'safety_tolerance_range', reason: 'the range is documented on the [flex] endpoint reference; the max page states none' },
    { key: 'steps_range', reason: 'same: max lists steps as unsupported' },
  ],

  // ── bytedance | modelark-api | production | dreamina-seedance-2-0 ───────────
  'bytedance.dreamina-seedance-2-0-fast-260128.modelark-api': [
    { key: 'audio_support', reason: 'native audio is documented for the full Dreamina Seedance 2.0 model; the fast variant is listed in the capability table without it (NOT_DOCUMENTED, 2026-09-06)' },
    { key: 'endpoint', reason: 'the fast variant appears in the capability tables (ModelArk 1330310 / 1544106) without its own endpoint path (NOT_DOCUMENTED, 2026-09-06)' },
    { key: 'request_content_roles', reason: 'the content-role list is documented on the full Dreamina Seedance 2.0 page; the fast variant row does not repeat it (NOT_DOCUMENTED, 2026-09-06)' },
  ],
  'bytedance.dreamina-seedance-2-0-mini-260615.modelark-api': [
    { key: 'audio_support', reason: 'native audio is documented for the full Dreamina Seedance 2.0 model; the mini variant row states none (NOT_DOCUMENTED, 2026-09-06)' },
    { key: 'endpoint', reason: 'the mini variant appears in the capability tables without its own endpoint path (NOT_DOCUMENTED, 2026-09-06)' },
    { key: 'request_content_roles', reason: 'the content-role list is not repeated for the mini variant (NOT_DOCUMENTED, 2026-09-06)' },
  ],

  // ── bytedance | modelark-api | production | seedream-5-0 ────────────────────
  'bytedance.seedream-5-0-260128.modelark-api': [
    { key: 'resolutions', reason: 'the Seedream 5.0 page expresses output size through the documented `size` knob rather than a resolution-tier list (its knobs claim carries "size")' },
  ],
  'bytedance.seedream-5-0-lite.modelark-api': [
    { key: 'knobs', reason: 'the Seedream 5.0 Lite page (ModelArk 1544106) lists the model in the capability table and does not repeat the request-parameter list documented for the full Seedream 5.0 model (NOT_DOCUMENTED, 2026-09-06)' },
  ],

  // ── google | images-api | production | gemini-3.1 ───────────────────────────
  'google.gemini-3-1-flash-image.images-api': [
    { key: 'reference_image_limit', reason: 'the image-generation page (re-read 2026-09-06) gives this model three per-category caps - up to 10 object, 4 character, 3 style images - not one flat limit; only Gemini 3.1 Flash Lite Image has a single cap (14). A single number here would be false' },
  ],

  // ── kling-ai | video-api | production | kling-v3 ────────────────────────────
  'kling-ai.kling-v3.video-api': [
    { key: 'video_operations', reason: 'multi-shot, element/voice references and native audio are the Omni feature set; the capability map lists them for Kling v3 Omni, and Kling v3 is the base video model without them' },
  ],

  // ── moonshot-ai | api | production | kimi-k2.7 ──────────────────────────────
  'moonshot-ai.kimi-k2-7-code-highspeed.api': [
    { key: 'default_max_tokens', reason: 'the highspeed row is a throughput/pricing tier of the same K2.7 Code model and repeats none of the request defaults (NOT_DOCUMENTED, 2026-09-06)' },
    { key: 'default_n', reason: 'same row, same gap (NOT_DOCUMENTED, 2026-09-06)' },
    { key: 'default_temperature', reason: 'same row, same gap (NOT_DOCUMENTED, 2026-09-06)' },
    { key: 'default_top_p', reason: 'same row, same gap (NOT_DOCUMENTED, 2026-09-06)' },
    { key: 'modalities', reason: 'the highspeed row states no modality list (NOT_DOCUMENTED, 2026-09-06)' },
  ],

  // ── perplexity | sonar-api | production | sonar ─────────────────────────────
  'perplexity.sonar.sonar-api': [
    { key: 'context_window_tokens', reason: 'the context window is stated on the sonar-deep-research model page; the shared prompt guide and filters page state none for the base Sonar tier (NOT_DOCUMENTED, 2026-09-06)' },
    { key: 'pricing_snapshot', reason: 'the "reasoning, citation and search-query tokens billed separately" note is on the deep-research model page; the prompt guide states no pricing (NOT_DOCUMENTED, 2026-09-06)' },
  ],
  'perplexity.sonar-pro.sonar-api': [
    { key: 'context_window_tokens', reason: 'stated on the deep-research model page only; sonar-pro cites the prompt guide, which states none (NOT_DOCUMENTED, 2026-09-06)' },
    { key: 'filter_limits', reason: 'the search_domain_filter cap and recency enum are on docs/sonar/filters, which only the base sonar record cites (NOT_DOCUMENTED on the cited page, 2026-09-06)' },
    { key: 'pricing_snapshot', reason: 'stated on the deep-research model page only (NOT_DOCUMENTED, 2026-09-06)' },
  ],
  'perplexity.sonar-reasoning-pro.sonar-api': [
    { key: 'context_window_tokens', reason: 'stated on the deep-research model page only (NOT_DOCUMENTED, 2026-09-06)' },
    { key: 'filter_limits', reason: 'the filters page is not cited by this record (NOT_DOCUMENTED on the cited page, 2026-09-06)' },
    { key: 'pricing_snapshot', reason: 'stated on the deep-research model page only (NOT_DOCUMENTED, 2026-09-06)' },
  ],
  'perplexity.sonar-deep-research.sonar-api': [
    { key: 'filter_limits', reason: 'the filters page is not cited by this record; its model page states no filter caps (NOT_DOCUMENTED, 2026-09-06)' },
  ],

  // ── xai | images-api | production | grok ────────────────────────────────────
  'xai.grok-imagine-image-quality.images-api': [
    { key: 'base_url', reason: 'the grok-imagine-image-quality model page (re-read 2026-09-06) states no base URL; only the grok-imagine-image page does (NOT_DOCUMENTED)' },
    { key: 'reference_image_limit', reason: 'the same page (re-read 2026-09-06) states no reference-image cap for the quality tier (NOT_DOCUMENTED)' },
  ],

  // ── zai-bigmodel | api | production | glm-5.3 ───────────────────────────────
  'zai-bigmodel.glm-5-3.api': [
    { key: 'architecture', reason: 'parameter counts and attention design are published for the open-weight GLM-5.3-Flash (HuggingFace card and z.ai blog); the hosted GLM-5.3 guide page states none (NOT_DOCUMENTED, 2026-09-06)' },
    { key: 'image_capabilities', reason: 'GLM-5.3-Flash is the VLM record (guides/vlm/) and its page documents the image_url content block; the GLM-5.3 guide is a text-LLM page (its modalities claim is text-in/text-out)' },
    { key: 'model_variants', reason: 'the variants claim records the Flash open-weights release (hosted id plus the MIT-licensed HuggingFace weights); GLM-5.3 has no published weights' },
    { key: 'platforms_supported', reason: 'SGLang/vLLM/TokenSpeed/KTransformers are self-hosting runtimes for the open-weight Flash model; GLM-5.3 is hosted-only' },
  ],

  // ── zai-bigmodel | coding-plan-api | production | glm-5.3 ───────────────────
  'zai-bigmodel.glm-5-3.coding-plan-api': [
    { key: 'modalities', reason: 'the modality list belongs to the GLM-5.3-Flash VLM guide (text/image/video/file in); the devpack pages for the GLM-5.3 coding plan state no modality list (NOT_DOCUMENTED, 2026-09-06)' },
    { key: 'pricing_snapshot', reason: 'the Flash coding-plan record carries plan-credit multipliers from devpack/latest-model; the GLM-5.3 coding-plan record already expresses its cost through that same comparison note on the Flash record, and its own devpack rows state no separate multiplier set (NOT_DOCUMENTED, 2026-09-06)' },
  ],
  'zai-bigmodel.glm-5-3-flashx.api': [
    { key: 'architecture', reason: 'parameter counts and attention design are published only for the open-weight GLM-5.3-Flash; the FlashX pricing and model-list rows state none (NOT_DOCUMENTED, 2026-12-04)' },
    { key: 'platforms_supported', reason: 'SGLang/vLLM/TokenSpeed/KTransformers are self-hosting runtimes for the open-weight Flash weights; FlashX is a hosted-only API tier with no published weights (2026-12-04)' },
  ],
  'zai-bigmodel.glm-5-3-flash.coding-plan-api': [
    { key: 'model_variants', reason: 'the variants claim records GLM-5.3\'s 1M-context id (glm-5.3[1m] with CLAUDE_CODE_AUTO_COMPACT_WINDOW); Flash ships one coding-plan id with no long-context variant' },
  ],
};

function exceptedClaimsFor(recordId) {
  return FAMILY_CLAIM_EXCEPTIONS[recordId] || [];
}

function exceptedKeysFor(recordId) {
  return new Set(exceptedClaimsFor(recordId).map((entry) => entry.key));
}

try {
  const familyStem = (modelId) => {
    const normalised = String(modelId).toLowerCase().replace(/_/g, '-').replace(/-(?:\d{6}|\d{8})$/, '');
    const tokens = normalised.split('-').filter(Boolean);
    const versioned = tokens.findIndex((token) => /\d/.test(token));
    if (versioned < 0) return tokens[0] || normalised;
    const stem = tokens.slice(0, versioned + 1);
    for (let j = versioned + 1; j < tokens.length && /^\d+(?:\.\d+)*$/.test(tokens[j]); j++) stem.push(tokens[j]);
    return stem.join('-');
  };

  // Unit table for the stem rule itself: the grouping decides what the parity
  // check even looks at, so a silent change to it must fail here, not quietly
  // widen or empty the groups.
  const FAMILY_STEM_CASES = [
    ['gpt-5.6-sol', 'gpt-5.6'],
    ['gpt-5.6-terra', 'gpt-5.6'],
    ['gpt-5.6-luna', 'gpt-5.6'],
    ['gpt-6-astra', 'gpt-6'],
    ['gpt-5.5', 'gpt-5.5'],
    ['gpt-image-2', 'gpt-image-2'],
    ['gemini-3.7-flash', 'gemini-3.7'],
    ['gemini-3.5-flash-lite', 'gemini-3.5'],
    ['gemini-3.1-flash-image', 'gemini-3.1'],
    ['gemini-3-pro-image', 'gemini-3'],
    ['gemini-omni-1.1-flash', 'gemini-omni-1.1'],
    ['veo-3.1-fast-generate-001', 'veo-3.1'],
    ['claude-haiku-4-5-20251001', 'claude-haiku-4-5'],
    ['claude-fable-5-1', 'claude-fable-5-1'],
    ['claude-fable-5', 'claude-fable-5'],
    ['seedream-5-0-260128', 'seedream-5-0'],
    ['seedream-5-0-lite-260128', 'seedream-5-0'],
    ['dreamina-seedance-2-0-fast-260128', 'dreamina-seedance-2-0'],
    ['doubao-seedance-2-0-260128', 'doubao-seedance-2-0'],
    ['glm-5.3-flash', 'glm-5.3'],
    ['glm-5-turbo', 'glm-5'],
    ['sd3.5-large-turbo', 'sd3.5'],
    ['sonar-deep-research', 'sonar'],
    ['sonar', 'sonar'],
    ['kimi-k2.7-code-highspeed', 'kimi-k2.7'],
    ['kimi-k3', 'kimi-k3'],
    ['kimi-researcher', 'kimi'],
    ['grok-imagine-image-quality', 'grok'],
    ['grok-4.5', 'grok-4.5'],
    ['gen4.5', 'gen4.5'],
    ['flux-2-klein-4b', 'flux-2'],
  ];
  for (const [modelId, expectedStem] of FAMILY_STEM_CASES) {
    assert(familyStem(modelId) === expectedStem, `familyStem(${modelId}) must be ${expectedStem}, got ${familyStem(modelId)}`);
  }
  assert(familyStem('seedream-5-0-260128') !== familyStem('dreamina-seedance-2-0-260128'), 'seedream and seedance must never share a family stem');
  assert(familyStem('gpt-6-astra') !== familyStem('gpt-5.6-sol'), 'a version bump must end a family (gpt-6 vs gpt-5.6)');

  const capabilityRecordIds = new Set();
  for (const route of actualIndex.routing) {
    for (const id of route.capability_record_ids || []) capabilityRecordIds.add(id);
  }

  const groups = new Map();
  for (const record of actualRecords.values()) {
    if (record.channel !== 'production') continue;
    if (capabilityRecordIds.has(record.id)) continue;
    const groupKey = `${record.vendor}|${record.surface}|${record.channel}|${familyStem(record.model_id)}`;
    if (!groups.has(groupKey)) groups.set(groupKey, []);
    groups.get(groupKey).push(record);
  }

  // The refinement must not empty the check: if family grouping ever leaves no
  // comparable pair at all, this test would pass while asserting nothing.
  const comparedGroups = [...groups.values()].filter((records) => records.length >= 2);
  // 15 until 2026-12-04; that refresh moved Sonar, Kimi K2.6/K2.7 and the
  // older GPT-6 Sol / GPT-5.6 Luna surfaces out of production, so 13 families
  // remain. The floor guards against an emptied check, not a family count.
  assert(comparedGroups.length >= 12, `family grouping must still compare at least 12 families; got ${comparedGroups.length}`);

  const parityFailures = [];
  for (const [groupKey, records] of [...groups.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    if (records.length < 2) continue;
    const keySetById = new Map(records.map((r) => [r.id, new Set((r.claims || []).map((c) => c.key))]));
    const unionKeys = new Set();
    for (const keySet of keySetById.values()) for (const key of keySet) unionKeys.add(key);
    const peerIds = records.map((r) => r.id);
    for (const record of records) {
      const own = keySetById.get(record.id);
      const missing = [...unionKeys].filter((key) => !own.has(key)).sort();
      const unexcepted = missing.filter((key) => !exceptedKeysFor(record.id).has(key));
      if (unexcepted.length) {
        const peers = peerIds.filter((id) => id !== record.id).join(', ');
        parityFailures.push(
          `${groupKey}: ${record.id} is missing claim key(s) [${unexcepted.join(', ')}] carried by at least one sibling production record in the same model family (siblings: ${peers})`,
        );
      }
    }
  }
  if (parityFailures.length) {
    throw new Error(`family claim-key parity violated in ${parityFailures.length} record(s) across ${new Set(parityFailures.map((f) => f.split(':')[0])).size} family group(s):\n    ${parityFailures.join('\n    ')}`);
  }
  passed++;
} catch (error) {
  failed++;
  console.error(`FAIL T-14 [F07][RC-5][G-06] family-claim-key-parity: ${error.message}`);
}

// ── v1.51.0 T-15 (RC-5): openai.gpt-6-astra.api documented limits ──────────
// hosted-text.md tells the skill to read default_reasoning_effort and knobs
// off the record; Astra's record carries neither, and never states the
// parameter incompatibilities the model card documents (no temperature/top_p/
// top_logprobs, no tool calling on Chat Completions). Silence here reads as
// "no restriction" to a prompt author, which is the opposite of the truth.
//
// default_reasoning_effort is "present OR documented-absent": the record may
// carry the claim, or FAMILY_CLAIM_EXCEPTIONS may carry an entry for that key
// whose reason states NOT_DOCUMENTED. Both cited pages were re-read on
// 2026-09-06 and neither names a default, so writing a value would be the worse
// defect: a registry that guesses is worse than one that records that it looked
// and the page was silent, and the exception makes that a written claim instead
// of an absence. unsupported_parameters is NOT relaxed — the model card
// documents those removals explicitly, so silence there is a gap, not a fact.
try {
  const astra = actualRecords.get('openai.gpt-6-astra.api');
  assert(astra, 'openai.gpt-6-astra.api must exist');

  const unsupported = (astra.claims || []).find((c) => c.key === 'unsupported_parameters');
  assert(unsupported, 'openai.gpt-6-astra.api must carry claim unsupported_parameters');
  assert(Array.isArray(unsupported.value), 'unsupported_parameters must be an array');
  const items = unsupported.value.map((item) => String(item));
  for (const rx of [/temperature/i, /top_p/i, /top_logprobs/i]) {
    assert(items.some((item) => rx.test(item)), `unsupported_parameters must include an item matching ${rx}; got ${JSON.stringify(items)}`);
  }
  assert(
    items.some((item) => /tool calling.*chat completions|chat completions.*tool/i.test(item)),
    `unsupported_parameters must include an item describing the tool-calling restriction on Chat Completions; got ${JSON.stringify(items)}`,
  );

  const sourceRx = /developers\.openai\.com\/api\/docs\/guides\/latest-model|models\/gpt-6-astra/;
  const sourceFor = (key) => (astra.source || []).find((s) => (s.supports || []).includes(`claims.${key}`) && sourceRx.test(s.url));
  assert(
    sourceFor('unsupported_parameters'),
    `claims.unsupported_parameters must be supported by a source citing guides/latest-model or models/gpt-6-astra; got sources: ${JSON.stringify(astra.source)}`,
  );

  const defaultEffort = (astra.claims || []).find((c) => c.key === 'default_reasoning_effort');
  const documentedAbsent = exceptedClaimsFor('openai.gpt-6-astra.api')
    .find((entry) => entry.key === 'default_reasoning_effort' && /NOT_DOCUMENTED/.test(entry.reason || ''));
  assert(
    defaultEffort || documentedAbsent,
    'openai.gpt-6-astra.api must either carry claim default_reasoning_effort, or FAMILY_CLAIM_EXCEPTIONS must record it as NOT_DOCUMENTED with the page that was read',
  );
  if (defaultEffort) {
    assert(typeof defaultEffort.value === 'string' && defaultEffort.value.length > 0, 'default_reasoning_effort must be a non-empty string');
    assert(
      sourceFor('default_reasoning_effort'),
      `claims.default_reasoning_effort must be supported by a source citing guides/latest-model or models/gpt-6-astra; got sources: ${JSON.stringify(astra.source)}`,
    );
  } else {
    // Documented-absent is a claim of its own and carries the same burden of
    // proof: the record must still cite the page that was read and found silent.
    assert(
      (astra.source || []).some((s) => sourceRx.test(s.url)),
      'a NOT_DOCUMENTED default_reasoning_effort must still cite guides/latest-model or models/gpt-6-astra as the page that was read',
    );
    assert(
      /re-read 2026-09-06|re-read on 2026-09-06|read 2026-09-06/.test(documentedAbsent.reason),
      'the NOT_DOCUMENTED reason must name the date the page was read',
    );
  }
  passed++;
} catch (error) {
  failed++;
  console.error(`FAIL T-15 [F07][RC-5] astra-api-documented-limits: ${error.message}`);
}

// ── SOURCE-KIND (#51, spec 0003 AC-10): source kind by surface ─────────────
// Rule cases for validateSourceKinds on synthetic records. The real registry
// is checked by validate-registry.js itself (rules and debt are data in
// tests/registry/); this block proves the rule, its control case and that the
// debt list can only shrink. Proof against the pre-fix tree (772fb6f) is a run,
// not a case here: see issue #51.
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prompt-master-source-kind-'));
  const HELP = 'https://help.example.com/modes';
  const API = 'https://developers.example.com/api';
  const NEWS = 'https://example.com/blog/launch';
  const sourceSchema = { $defs: { surface: { enum: ['app', 'api'] } } };
  const baseRules = {
    retrieval_methods: ['direct', 'firecrawl', 'mcp', 'browser'],
    surfaces: {
      app: { kinds: ['official_support'], requires_retrieval: true, lifecycle_claims: { keys: ['version_released_on'], kinds: ['official_support', 'official_announcement'] } },
      api: { kinds: ['official_docs', 'official_model_card'], requires_retrieval: false },
    },
    ungoverned_surfaces: {},
    required_claims: { 'gamma.gamma-app.app': { claims: ['app_modes'], origin: 'K1 line' } },
  };
  const appRecord = (claims, source) => ({ id: 'gamma.gamma-app.app', vendor: 'gamma', surface: 'app', claims, source });
  const run = ({ record, extra = [], quotes = {}, retrieved = {}, debt = [], rules = baseRules }) => {
    fs.writeFileSync(path.join(dir, 'rules.json'), JSON.stringify(rules));
    fs.writeFileSync(path.join(dir, 'debt.json'), JSON.stringify({ debt }));
    fs.writeFileSync(path.join(dir, 'gamma.json'), JSON.stringify({ vendor: 'gamma', retrieved_via: retrieved, records: { 'gamma.gamma-app.app': quotes } }));
    const records = new Map([record, ...extra].map((r) => [r.id, { record: r }]));
    return validateSourceKinds({ records, schema: sourceSchema, rulesFile: path.join(dir, 'rules.json'), debtFile: path.join(dir, 'debt.json'), evidenceDir: dir });
  };
  const good = appRecord([{ key: 'app_modes', value: 'x' }], [{ url: HELP, kind: 'official_support', supports: ['claims.app_modes'] }]);
  const quoted = { [HELP]: ['The agent asks a few questions'] };
  const cases = [
    // Control case of issue #51: official_support + quote + "read via Firecrawl" passes.
    ['control: official_support, quoted, retrieved_via firecrawl', { record: good, quotes: quoted, retrieved: { [HELP]: 'firecrawl' } }, null],
    // 772fb6f shape: app claim backed only by an API reference page.
    ['app claim backed only by official_docs (the 772fb6f shape)', { record: appRecord([{ key: 'app_modes', value: 'x' }], [{ url: API, kind: 'official_docs', supports: ['claims.app_modes'] }]), quotes: { [API]: ['Quality preset'] } }, 'gamma.gamma-app.app app_modes: no source of kind official_support'],
    ['app claim with official_support but no stored quote', { record: good, retrieved: { [HELP]: 'firecrawl' } }, 'app_modes: no stored verbatim quote'],
    ['quote stored under another URL than the backing source', { record: good, quotes: { [API]: ['Quality preset'] }, retrieved: { [HELP]: 'firecrawl' } }, 'app_modes: no stored verbatim quote'],
    ['app claim quoted, retrieval method not recorded', { record: good, quotes: quoted }, 'app_modes: docs/registry-evidence/gamma.json has no retrieved_via'],
    ['unknown retrieval method', { record: good, quotes: quoted, retrieved: { [HELP]: 'scraped' } }, '"scraped" is not one of'],
    ['required claim app_modes is missing (the 772fb6f record had none)', { record: appRecord([], []) }, 'required claim app_modes is missing'],
    ['lifecycle app claim may cite an announcement', { record: appRecord([{ key: 'app_modes', value: 'x' }, { key: 'version_released_on', value: '2026-01-01' }], [...good.source, { url: NEWS, kind: 'official_announcement', supports: ['claims.version_released_on'] }]), quotes: { ...quoted, [NEWS]: ['Released today'] }, retrieved: { [HELP]: 'firecrawl' } }, null],
    ['api claim backed only by a help-centre article', { record: good, quotes: quoted, retrieved: { [HELP]: 'firecrawl' }, extra: [{ id: 'gamma.x.api', vendor: 'gamma', surface: 'api', claims: [{ key: 'k', value: 1 }], source: [{ url: HELP, kind: 'official_support', supports: ['claims.k'] }] }] }, 'gamma.x.api k: no source of kind official_docs | official_model_card'],
    ['debt entry for a claim that does not exist fails', { record: good, debt: [{ id: 'gamma.gamma-app.app', claim: 'other', problem: 'kind' }], quotes: quoted, retrieved: { [HELP]: 'firecrawl' } }, 'gamma.gamma-app.app other: listed in debt.json but no such governed claim exists'],
    ['debt only shrinks: a complying entry must be removed', { record: good, quotes: quoted, retrieved: { [HELP]: 'firecrawl' }, debt: [{ id: 'gamma.gamma-app.app', claim: 'app_modes', problem: 'retrieval' }] }, 'app_modes: now backed; remove it'],
    ['debt entry does not cover a different problem', { record: good, quotes: quoted, debt: [{ id: 'gamma.gamma-app.app', claim: 'app_modes', problem: 'kind' }] }, 'debt lists "kind", actual problem is "retrieval"'],
    ['a required claim cannot be parked on the debt list', { record: good, quotes: quoted, debt: [{ id: 'gamma.gamma-app.app', claim: 'app_modes', problem: 'retrieval' }] }, 'a required claim cannot be on the debt list'],
    ['a surface missing from the rules fails (closed by default)', { record: good, quotes: quoted, retrieved: { [HELP]: 'firecrawl' }, rules: { ...baseRules, surfaces: { app: baseRules.surfaces.app } } }, 'surface api: must be classified'],
  ];
  for (const [name, input, expected] of cases) {
    try {
      const errors = run(input);
      if (expected === null) assert(errors.length === 0, `expected no errors, got:\n  ${errors.join('\n  ')}`);
      else assert(errors.some((e) => e.includes(expected)), `expected an error containing "${expected}", got:\n  ${errors.join('\n  ') || '(none)'}`);
      passed++;
    } catch (error) {
      failed++;
      console.error(`FAIL SOURCE-KIND ${name}: ${error.message}`);
    }
  }
  try {
    const real = validateRegistry({ today: fixtureManifest.today, integrityOnly: true }).errors.filter((e) => e.startsWith('[SOURCE-KIND]'));
    assert(real.length === 0, `the repository registry breaks the source-kind rule:\n  ${real.join('\n  ')}`);
    passed++;
  } catch (error) {
    failed++;
    console.error(`FAIL SOURCE-KIND repository registry: ${error.message}`);
  }
  fs.rmSync(dir, { recursive: true, force: true });
}

if (failed) {
  console.error(`\n${failed}/${passed + failed} registry mutation tests failed`);
  process.exitCode = 1;
} else {
  console.log(`OK: ${passed}/${passed} registry validation tests passed`);
}
