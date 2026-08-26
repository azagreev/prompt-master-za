#!/usr/bin/env node
'use strict';

// v1.43.0 — prove that the v143-glm-5-3 assertions fail when the property they
// guard is violated. Sibling of v142-prove-assertions-bite.js, and written for
// the same reason: in v1.42 two headline assertions turned out to pass unchanged
// at the pre-release commit, so "the suite is green" said nothing about them.
//
// Restoration is guarded three ways. A `finally` block alone is not enough —
// Node does not unwind it when the process is killed by a default-handled
// signal, and a killed run once left a corrupted registry in the working tree.
//
//   node scripts/w1-harness/v143-prove-assertions-bite.js

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const FACTS = 'plugins/prompt-master/skills/prompt-master/references/facts';

const dirty = new Map();
function restoreAll() {
  for (const [file, original] of dirty) {
    try {
      fs.writeFileSync(file, original);
    } catch { /* best effort — we are already on the way out */ }
  }
  dirty.clear();
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) {
  process.on(signal, () => {
    restoreAll();
    console.error(`\n${signal} received — working tree restored, no mutation left behind`);
    process.exit(130);
  });
}
process.on('uncaughtException', (error) => {
  restoreAll();
  console.error(`\nuncaught: ${error && error.stack} — working tree restored`);
  process.exit(1);
});
process.on('exit', restoreAll);

const API_CONSTRAINTS = '"prompting_constraints": ["no_cot", "thinking_required", "preserve_reasoning_content", "structured_output_requires_prompt_contract"],';
const PLAN_CONSTRAINTS = '"prompting_constraints": ["no_cot", "thinking_required", "preserve_reasoning_content", "surface_specific"],';

const MUTATIONS = [
  {
    name: 'the flagship API record loses thinking_required',
    file: `${FACTS}/zai-bigmodel.json`,
    find: API_CONSTRAINTS,
    replace: API_CONSTRAINTS.replace('"thinking_required", ', ''),
    expect: 'must carry thinking_required',
  },
  {
    // The per-family check ("at least one GLM record carries the tag") passed
    // this one, which is why the guard is per-record now.
    name: 'the coding-plan record loses thinking_required',
    file: `${FACTS}/zai-bigmodel.json`,
    find: PLAN_CONSTRAINTS,
    replace: PLAN_CONSTRAINTS.replace('"thinking_required", ', ''),
    expect: 'must carry thinking_required',
  },
  {
    // The integration report read the endpoint's shared max_tokens range as the
    // model's output limit. This is that mistake, encoded.
    name: 'max output reverts to the 131072 parameter range',
    file: `${FACTS}/zai-bigmodel.json`,
    find: '{ "key": "max_output_tokens", "value": 128000 },\n        { "key": "modalities"',
    replace: '{ "key": "max_output_tokens", "value": 131072 },\n        { "key": "modalities"',
    expect: 'not the 131072 parameter range',
  },
  {
    name: 'GLM-5 parameter counts are inherited by GLM-5.3',
    file: `${FACTS}/zai-bigmodel.json`,
    find: '{ "key": "context_window_tokens", "value": 1000000 },\n        { "key": "max_output_tokens", "value": 128000 },',
    replace: '{ "key": "context_window_tokens", "value": 1000000 },\n        { "key": "architecture", "value": { "parameters": "744B", "active_parameters": "40B" } },\n        { "key": "max_output_tokens", "value": 128000 },',
    expect: 'belongs to GLM-5',
  },
  {
    name: 'an effort level GLM-5.3 does not accept is offered',
    file: `${FACTS}/zai-bigmodel.json`,
    find: '{ "key": "reasoning_effort_values", "value": ["low", "high", "max"] },\n        { "key": "default_reasoning_effort", "value": "max" },\n        { "key": "default_temperature"',
    replace: '{ "key": "reasoning_effort_values", "value": ["low", "medium", "high", "max"] },\n        { "key": "default_reasoning_effort", "value": "max" },\n        { "key": "default_temperature"',
    expect: 'must not offer medium',
  },
  {
    name: 'the documented default effort is weakened',
    file: `${FACTS}/zai-bigmodel.json`,
    find: '{ "key": "default_reasoning_effort", "value": "max" },\n        { "key": "default_temperature"',
    replace: '{ "key": "default_reasoning_effort", "value": "high" },\n        { "key": "default_temperature"',
    expect: 'default reasoning effort is max',
  },
  {
    name: 'the general record starts addressing the coding endpoint',
    file: `${FACTS}/zai-bigmodel.json`,
    find: '{ "key": "endpoint", "value": "https://api.z.ai/api/paas/v4/chat/completions" },',
    // Keep the general host in the value, or the sibling assert fires first and
    // this mutation proves the wrong guard.
    replace: '{ "key": "endpoint", "value": "https://api.z.ai/api/paas/v4/chat/completions or https://api.z.ai/api/coding/paas/v4/chat/completions" },',
    expect: 'must not address the coding-plan endpoint',
  },
  {
    name: 'the family default silently reverts to GLM-5.2',
    file: `${FACTS}/index.json`,
    find: '"default_record_id": "zai-bigmodel.glm-5-3.api"',
    replace: '"default_record_id": "zai-bigmodel.glm-5-2.api"',
    all: true,
    expect: 'must default to zai-bigmodel.glm-5-3.api',
  },
  {
    name: 'GLM-5.2 is dropped from the family candidates',
    file: `${FACTS}/index.json`,
    find: '"zai-bigmodel.glm-5-3.coding-plan-api", "zai-bigmodel.glm-5-2.api", "zai-bigmodel.glm-5-2.coding-plan-api"',
    replace: '"zai-bigmodel.glm-5-3.coding-plan-api", "zai-bigmodel.glm-5-2.coding-plan-api"',
    all: true,
    expect: 'must keep GLM-5.2 reachable as a candidate',
  },
  {
    name: 'an agentic alias is given a default it cannot reach',
    file: `${FACTS}/index.json`,
    find: '{ "alias": "zcode", "candidate_record_ids":',
    replace: '{ "alias": "zcode", "default_record_id": "zai-bigmodel.glm-5-3.coding-plan-api", "candidate_record_ids":',
    expect: 'must not carry a default',
  },
  {
    name: 'the agentic alias offers the retired 5.2 record first',
    file: `${FACTS}/index.json`,
    find: '{ "alias": "glm coding plan", "candidate_record_ids": ["zai-bigmodel.glm-5-3.coding-plan-api", "zai-bigmodel.glm-5-2.coding-plan-api"] }',
    replace: '{ "alias": "glm coding plan", "candidate_record_ids": ["zai-bigmodel.glm-5-2.coding-plan-api", "zai-bigmodel.glm-5-3.coding-plan-api"] }',
    expect: 'must offer the GLM-5.3 coding-plan record first',
  },
  {
    // The defect this release exists to fix: a record claiming to serve a model
    // the surface routes away.
    name: 'the GLM-5.2 coding-plan record is restored to production',
    file: `${FACTS}/zai-bigmodel.json`,
    find: '"surface": "coding-plan-api",\n      "channel": "retired",\n      "availability": { "status": "unavailable"',
    replace: '"surface": "coding-plan-api",\n      "channel": "production",\n      "availability": { "status": "account_gated"',
    expect: 'must stay retired/unavailable',
  },
  {
    name: 'GLM-5.2 on the general API is retired along with the plan record',
    file: `${FACTS}/zai-bigmodel.json`,
    find: '"model_id": "glm-5.2",\n      "surface": "api",\n      "channel": "production",\n      "availability": { "status": "public"',
    replace: '"model_id": "glm-5.2",\n      "surface": "api",\n      "channel": "retired",\n      "availability": { "status": "unavailable"',
    expect: 'must not be retired with the coding-plan record',
  },
  {
    // Tagging 5.2 forced would make the profile forbid a call its own docs allow.
    name: 'GLM-5.2 is wrongly tagged as forcing reasoning',
    file: `${FACTS}/zai-bigmodel.json`,
    find: '"prompting_constraints": ["no_cot", "preserve_reasoning_content", "structured_output_requires_prompt_contract"],',
    replace: '"prompting_constraints": ["no_cot", "thinking_required", "preserve_reasoning_content", "structured_output_requires_prompt_contract"],',
    expect: 'would forbid a supported call',
  },
  {
    // The generic restatement of the rule the validator now enforces.
    name: 'a routing default becomes account-gated',
    file: `${FACTS}/zai-bigmodel.json`,
    find: '"surface": "api",\n      "channel": "production",\n      "availability": { "status": "public", "scope": ["api"], "regions": ["global"], "sunset_on": null },\n      "recommended_for": ["general", "coding", "agentic", "long_context", "structured_output"],\n      "routing_default_for": [],\n      "prompting_constraints": ["no_cot", "thinking_required"',
    replace: '"surface": "api",\n      "channel": "production",\n      "availability": { "status": "account_gated", "scope": ["api"], "regions": ["global"], "sunset_on": null },\n      "recommended_for": ["general", "coding", "agentic", "long_context", "structured_output"],\n      "routing_default_for": [],\n      "prompting_constraints": ["no_cot", "thinking_required"',
    expect: 'not public',
  },

  // ── v1.43.1: the Moonshot sunset ──────────────────────────────────────────
  {
    name: 'the announced shutdown date is dropped from kimi-k2.5',
    block: 'v1431-moonshot-sunset',
    file: `${FACTS}/moonshot-ai.json`,
    // Anchor taken from the file's own bytes. The first attempt was written from
    // a guess at the record's shape, never matched, and scored SKIP — which
    // reads like a rounding error inside a "19/20 caught" line (see D-007).
    find: '"model_id": "kimi-k2.5",\n      "surface": "api",\n      "channel": "deprecated",\n      "availability": { "status": "sunset_scheduled", "scope": ["api"], "regions": ["global"], "sunset_on": "2026-08-31" },',
    replace: '"model_id": "kimi-k2.5",\n      "surface": "api",\n      "channel": "deprecated",\n      "availability": { "status": "sunset_scheduled", "scope": ["api"], "regions": ["global"], "sunset_on": null },',
    expect: 'must record the announced shutdown date',
  },
  {
    name: 'kimi-k2.5 is restored to a healthy production record',
    block: 'v1431-moonshot-sunset',
    file: `${FACTS}/moonshot-ai.json`,
    find: '"model_id": "kimi-k2.5",\n      "surface": "api",\n      "channel": "deprecated",\n      "availability": { "status": "sunset_scheduled"',
    replace: '"model_id": "kimi-k2.5",\n      "surface": "api",\n      "channel": "production",\n      "availability": { "status": "public"',
    expect: 'must be sunset_scheduled',
  },
  {
    name: 'a moonshot-v1 record loses its sunset date',
    block: 'v1431-moonshot-sunset',
    file: `${FACTS}/moonshot-ai.json`,
    find: '"model_id": "moonshot-v1-32k",\n      "surface": "api",\n      "channel": "legacy",\n      "availability": { "status": "sunset_scheduled", "scope": ["api"], "regions": ["global"], "sunset_on": "2026-08-31" },',
    replace: '"model_id": "moonshot-v1-32k",\n      "surface": "api",\n      "channel": "legacy",\n      "availability": { "status": "public", "scope": ["api"], "regions": ["global"], "sunset_on": null },',
    expect: 'must be sunset_scheduled',
  },
  {
    name: 'the swarm limits drift from the figures the blog states',
    block: 'v1431-moonshot-sunset',
    file: `${FACTS}/moonshot-ai.json`,
    find: '"kimi-k2.5": { "subagents": 100, "steps": 1500 }',
    replace: '"kimi-k2.5": { "subagents": 100, "steps": 1000 }',
    expect: '100 sub-agents and over 1,500 tool calls',
  },
  {
    name: 'the Model List is cited again for sampling parameters it never documents',
    block: 'v1431-moonshot-sunset',
    file: `${FACTS}/moonshot-ai.json`,
    find: '{ "url": "https://platform.kimi.ai/docs/models.md", "kind": "official_docs", "supports": ["model_id", "channel", "availability", "claims.context_window_tokens"] },\n        { "url": "https://platform.kimi.ai/docs/api/models-overview", "kind": "official_docs", "supports": ["prompting_constraints", "claims.full_sampling_parameters", "claims.default_temperature"] }',
    replace: '{ "url": "https://platform.kimi.ai/docs/models.md", "kind": "official_docs", "supports": ["model_id", "channel", "availability", "claims.context_window_tokens", "claims.full_sampling_parameters", "claims.default_temperature"] },\n        { "url": "https://platform.kimi.ai/docs/api/models-overview", "kind": "official_docs", "supports": ["prompting_constraints"] }',
    expect: 'must not be cited for them',
  },

  // ── v1.44.0: Kimi Code ────────────────────────────────────────────────────
  {
    name: 'kimi-code loses thinking_required',
    block: 'v144-kimi-code',
    file: `${FACTS}/moonshot-ai.json`,
    find: '"prompting_constraints": ["no_cot", "thinking_required", "surface_specific"],',
    replace: '"prompting_constraints": ["no_cot", "surface_specific"],',
    expect: 'must carry thinking_required',
  },
  {
    name: 'the subscription default effort is copied from the platform',
    block: 'v144-kimi-code',
    file: `${FACTS}/moonshot-ai.json`,
    find: '{ "key": "default_reasoning_effort", "value": "high" },',
    replace: '{ "key": "default_reasoning_effort", "value": "max" },',
    expect: 'high on this subscription',
  },
  {
    name: 'kimi-code points at the pay-as-you-go host',
    block: 'v144-kimi-code',
    file: `${FACTS}/moonshot-ai.json`,
    find: '{ "key": "endpoint", "value": { "openai_compatible": "https://api.kimi.com/coding/v1", "anthropic_messages": "https://api.kimi.com/coding/" } },',
    replace: '{ "key": "endpoint", "value": { "openai_compatible": "https://api.kimi.com/coding/v1", "anthropic_messages": "https://api.moonshot.ai/v1" } },',
    expect: 'must not address the pay-as-you-go host',
  },
  {
    name: 'a callable model id is dropped from the variants',
    block: 'v144-kimi-code',
    file: `${FACTS}/moonshot-ai.json`,
    find: '"kimi-for-coding-highspeed — K2.7 Code HighSpeed, about 5-6x faster output at 3x quota"',
    replace: '"highspeed — the fast one"',
    expect: 'must document the callable id kimi-for-coding-highspeed',
  },
  {
    name: 'the chat alias absorbs the subscription record',
    block: 'v144-kimi-code',
    file: `${FACTS}/index.json`,
    find: '{ "alias": "kimi", "default_record_id": "moonshot-ai.kimi-k3.api", "candidate_record_ids": ["moonshot-ai.kimi-k3.api"',
    replace: '{ "alias": "kimi", "default_record_id": "moonshot-ai.kimi-k3.api", "candidate_record_ids": ["moonshot-ai.kimi-code.coding-plan-api", "moonshot-ai.kimi-k3.api"',
    expect: 'chat alias must not offer the subscription record',
  },
];

let bit = 0;
let skipped = 0;

for (const mutation of MUTATIONS) {
  const target = path.join(ROOT, mutation.file);
  const original = fs.readFileSync(target, 'utf8');
  const at = original.indexOf(mutation.find);
  if (at === -1) {
    skipped += 1;
    console.log(`SKIP          ${mutation.name} — anchor not found, mutation not applied`);
    continue;
  }

  let output = '';
  try {
    dirty.set(target, original);
    const mutated = mutation.all
      ? original.split(mutation.find).join(mutation.replace)
      : original.slice(0, at) + mutation.replace + original.slice(at + mutation.find.length);
    fs.writeFileSync(target, mutated);
    try {
      output = execFileSync(process.execPath, ['scripts/test-registry.js'], {
        cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (error) {
      output = `${error.stdout || ''}${error.stderr || ''}`;
    }
  } finally {
    fs.writeFileSync(target, original);
    dirty.delete(target);
  }

  // The verdict must come from the block under test. A mutation that only trips
  // some other validator is not evidence that THIS assertion works.
  const block = mutation.block || 'v143-glm-5-3';
  const blockFailure = output.split('\n').find((line) => line.startsWith(`FAIL ${block}:`));
  const matched = Boolean(blockFailure) && blockFailure.includes(mutation.expect);
  if (matched) bit += 1;
  console.log(`${(matched ? 'BITES' : 'DID NOT BITE').padEnd(13)} ${mutation.name}`);
  if (!matched) {
    console.log(`    expected in the ${block} block: ${mutation.expect}`);
    console.log(`    got: ${blockFailure || `(the ${block} block did not fail — the defect went unnoticed)`}`);
    const elsewhere = output.split('\n').filter((l) => /^FAIL/.test(l) && l !== blockFailure);
    if (elsewhere.length) console.log(`    (other checks that did fire: ${elsewhere.join(' | ')})`);
  }
}

console.log(`\n${bit}/${MUTATIONS.length} mutations were caught${skipped ? ` (${skipped} skipped)` : ''}`);
if (bit !== MUTATIONS.length) process.exitCode = 1;
