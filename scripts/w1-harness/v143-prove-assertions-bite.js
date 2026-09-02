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
    find: ', "zai-bigmodel.glm-5-2.api"',
    replace: '',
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
    find: '{ "alias": "glm coding plan", "candidate_record_ids": ["zai-bigmodel.glm-5-3.coding-plan-api", ',
    replace: '{ "alias": "glm coding plan", "candidate_record_ids": ["zai-bigmodel.glm-5-2.coding-plan-api", "zai-bigmodel.glm-5-3.coding-plan-api", ',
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

  // ── v1.43.1: the Moonshot sunset (re-anchored in v1.45.1: the date passed) ──
  {
    name: 'the shutdown date is dropped from kimi-k2.5',
    block: 'v1431-moonshot-sunset',
    file: `${FACTS}/moonshot-ai.json`,
    // Anchor taken from the file's own bytes. The first attempt was written from
    // a guess at the record's shape, never matched, and scored SKIP — which
    // reads like a rounding error inside a "19/20 caught" line (see D-007).
    find: '"model_id": "kimi-k2.5",\n      "surface": "api",\n      "channel": "retired",\n      "availability": { "status": "unavailable", "scope": ["api"], "regions": ["global"], "sunset_on": "2026-08-31" },',
    replace: '"model_id": "kimi-k2.5",\n      "surface": "api",\n      "channel": "retired",\n      "availability": { "status": "unavailable", "scope": ["api"], "regions": ["global"], "sunset_on": null },',
    expect: 'must record the announced shutdown date',
  },
  {
    name: 'kimi-k2.5 is restored to a healthy production record',
    block: 'v1431-moonshot-sunset',
    file: `${FACTS}/moonshot-ai.json`,
    find: '"model_id": "kimi-k2.5",\n      "surface": "api",\n      "channel": "retired",\n      "availability": { "status": "unavailable"',
    replace: '"model_id": "kimi-k2.5",\n      "surface": "api",\n      "channel": "production",\n      "availability": { "status": "public"',
    expect: 'must be retired',
  },
  {
    name: 'a moonshot-v1 record is flipped back to scheduled, as if the shutdown had not happened',
    block: 'v1431-moonshot-sunset',
    file: `${FACTS}/moonshot-ai.json`,
    find: '"model_id": "moonshot-v1-32k",\n      "surface": "api",\n      "channel": "retired",\n      "availability": { "status": "unavailable", "scope": ["api"], "regions": ["global"], "sunset_on": "2026-08-31" },',
    replace: '"model_id": "moonshot-v1-32k",\n      "surface": "api",\n      "channel": "retired",\n      "availability": { "status": "sunset_scheduled", "scope": ["api"], "regions": ["global"], "sunset_on": "2026-08-31" },',
    expect: 'must be unavailable',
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
    name: 'a retired moonshot-v1 record regains an operating claim no page documents',
    block: 'v1431-moonshot-sunset',
    file: `${FACTS}/moonshot-ai.json`,
    // Anchored on the 32k record's own retired shape; the claim it regains is the one the Model List used to state.
    find: '"model_id": "moonshot-v1-32k",\n      "surface": "api",\n      "channel": "retired",\n      "availability": { "status": "unavailable", "scope": ["api"], "regions": ["global"], "sunset_on": "2026-08-31" },\n      "recommended_for": ["legacy_compatibility", "general"],\n      "routing_default_for": [],\n      "prompting_constraints": ["deprecated_do_not_default"],\n      "claims": [{ "key": "shutdown_on", "value": "2026-08-31" },',
    replace: '"model_id": "moonshot-v1-32k",\n      "surface": "api",\n      "channel": "retired",\n      "availability": { "status": "unavailable", "scope": ["api"], "regions": ["global"], "sunset_on": "2026-08-31" },\n      "recommended_for": ["legacy_compatibility", "general"],\n      "routing_default_for": [],\n      "prompting_constraints": ["deprecated_do_not_default"],\n      "claims": [{ "key": "shutdown_on", "value": "2026-08-31" }, { "key": "context_window_tokens", "value": 32000 },',
    expect: 'must not carry operating claims',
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

  // ── v1.45.0: GLM-5.3-Flash and the refresh corrections ────────────────────
  {
    name: 'the Flash record loses thinking_required',
    block: 'v145-glm-5-3-flash',
    file: `${FACTS}/zai-bigmodel.json`,
    find: '"prompting_constraints": ["no_cot", "thinking_required", "preserve_reasoning_content", "structured_output_requires_prompt_contract"],\n      "claims": [\n        { "key": "context_window_tokens", "value": 1000000 },\n        { "key": "max_output_tokens", "value": 128000 },\n        { "key": "modalities", "value": { "input": ["text", "image", "video", "file"], "output": ["text"] } },',
    replace: '"prompting_constraints": ["no_cot", "preserve_reasoning_content", "structured_output_requires_prompt_contract"],\n      "claims": [\n        { "key": "context_window_tokens", "value": 1000000 },\n        { "key": "max_output_tokens", "value": 128000 },\n        { "key": "modalities", "value": { "input": ["text", "image", "video", "file"], "output": ["text"] } },',
    expect: 'must carry thinking_required',
  },
  {
    name: 'the promotional half-price is recorded as the price',
    block: 'v145-glm-5-3-flash',
    file: `${FACTS}/zai-bigmodel.json`,
    find: '"per_million_input_usd": 0.15, "per_million_cached_input_usd": 0.03, "per_million_output_usd": 0.5,',
    replace: '"per_million_input_usd": 0.075, "per_million_cached_input_usd": 0.015, "per_million_output_usd": 0.25,',
    expect: 'not the promotional',
  },
  {
    name: 'the multimodal member is described as text-only',
    block: 'v145-glm-5-3-flash',
    file: `${FACTS}/zai-bigmodel.json`,
    find: '{ "key": "modalities", "value": { "input": ["text", "image", "video", "file"], "output": ["text"] } },\n        { "key": "thinking_mode", "value": "forced; thinking.type accepts enabled only and a request sending disabled fails" },\n        { "key": "reasoning_effort_values", "value": ["low", "high", "max"] },\n        { "key": "default_reasoning_effort", "value": "max" },\n        { "key": "default_temperature", "value": 1.0 },',
    replace: '{ "key": "modalities", "value": { "input": ["text"], "output": ["text"] } },\n        { "key": "thinking_mode", "value": "forced; thinking.type accepts enabled only and a request sending disabled fails" },\n        { "key": "reasoning_effort_values", "value": ["low", "high", "max"] },\n        { "key": "default_reasoning_effort", "value": "max" },\n        { "key": "default_temperature", "value": 1.0 },',
    expect: 'must accept image input',
  },
  {
    name: 'the cheaper sibling is promoted to the default',
    block: 'v145-glm-5-3-flash',
    file: `${FACTS}/index.json`,
    find: '{ "alias": "glm", "default_record_id": "zai-bigmodel.glm-5-3.api"',
    replace: '{ "alias": "glm", "default_record_id": "zai-bigmodel.glm-5-3-flash.api"',
    expect: 'default must stay on the flagship',
  },
  {
    name: 'the withdrawn GLM-4.6V output limit comes back',
    block: 'v145-glm-5-3-flash',
    file: `${FACTS}/zai-bigmodel.json`,
    find: '"claims": [{ "key": "context_window_tokens", "value": 128000 }, { "key": "modalities", "value": { "input": ["text", "image", "video", "file"], "output": ["text"] } }],',
    replace: '"claims": [{ "key": "max_output_tokens", "value": 32000 }, { "key": "context_window_tokens", "value": 128000 }, { "key": "modalities", "value": { "input": ["text", "image", "video", "file"], "output": ["text"] } }],',
    expect: 'must not claim one',
  },
  {
    name: 'the uncatalogued GLM-Z1 family is called public again',
    block: 'v145-glm-5-3-flash',
    file: `${FACTS}/zai-bigmodel.json`,
    find: '"channel": "retired",\n      "availability": { "status": "unavailable", "scope": ["api"], "regions": ["global"], "sunset_on": null },\n      "recommended_for": ["legacy_compatibility", "general"],',
    replace: '"channel": "legacy",\n      "availability": { "status": "public", "scope": ["api"], "regions": ["global"], "sunset_on": null },\n      "recommended_for": ["legacy_compatibility", "general"],',
    expect: 'must stay retired/unavailable',
  },
  // ── v1.45.1: the registry refresh ─────────────────────────────────────────
  {
    name: 'the Omni record reverts to the preview id the page no longer names',
    block: 'v1451-registry-refresh',
    file: `${FACTS}/google.json`,
    find: '"model_id": "gemini-omni-1.1-flash",',
    replace: '"model_id": "gemini-omni-flash-preview",',
    expect: 'must carry the versioned Omni id',
  },
  {
    name: 'veo-3.1-fast-generate-001 regains the 4K it inherited from its sibling',
    block: 'v1451-registry-refresh',
    file: `${FACTS}/google.json`,
    find: '"value": ["720p", "1080p"] }, { "key": "platforms_supported", "value": ["Vertex AI (Gemini Enterprise Agent Platform)"] }, { "key": "model_variants", "value": "Vertex AI launch stage GA',
    replace: '"value": ["720p", "1080p", "4K"] }, { "key": "platforms_supported", "value": ["Vertex AI (Gemini Enterprise Agent Platform)"] }, { "key": "model_variants", "value": "Vertex AI launch stage GA',
    expect: 'must not offer 4K',
  },
  {
    name: 'FLUX.2 [dev] is put back on the hosted API',
    block: 'v1451-registry-refresh',
    file: `${FACTS}/black-forest-labs.json`,
    find: '"model_id": "flux-2-dev", "surface": "api", "channel": "retired",',
    replace: '"model_id": "flux-2-dev", "surface": "api", "channel": "production",',
    expect: 'no hosted API',
  },
  {
    name: 'grok-4.5 default effort drifts back to low',
    block: 'v1451-registry-refresh',
    file: `${FACTS}/xai.json`,
    find: '{ "key": "default_reasoning_effort", "value": "high" },\n        { "key": "unsupported_parameters", "value": ["stop", "presencePenalty", "frequencyPenalty"] },',
    replace: '{ "key": "default_reasoning_effort", "value": "low" },\n        { "key": "unsupported_parameters", "value": ["stop", "presencePenalty", "frequencyPenalty"] },',
    expect: 'defaults to high',
  },
  {
    name: 'Haiku 4.5 regains the adaptive-thinking tags',
    block: 'v1451-registry-refresh',
    file: `${FACTS}/anthropic.json`,
    find: '"prompting_constraints": ["no_cot"],',
    replace: '"prompting_constraints": ["no_cot", "adaptive_thinking", "fixed_thinking_budget_forbidden"],',
    expect: 'Extended thinking',
  },
  {
    name: 'gpt-image-2 loses the documented auto quality',
    block: 'v1451-registry-refresh',
    file: `${FACTS}/openai.json`,
    find: '{ "key": "quality_values", "value": ["low", "medium", "high", "auto"] }',
    replace: '{ "key": "quality_values", "value": ["low", "medium", "high"] }',
    expect: 'auto is the documented default',
  },
  {
    name: 'sd3.5-large cfg_scale widens back to 20',
    block: 'v1451-registry-refresh',
    file: `${FACTS}/stability-ai.json`,
    find: '"claims": [{ "key": "cfg_scale_range", "value": [1, 10] }, { "key": "negative_prompt_support", "value": true }, { "key": "style_preset_count", "value": 17 }]',
    replace: '"claims": [{ "key": "cfg_scale_range", "value": [1, 20] }, { "key": "negative_prompt_support", "value": true }, { "key": "style_preset_count", "value": 17 }]',
    expect: 'cfg_scale is 1..10',
  },
  {
    name: 'gen4.5 regains the ratio the API does not accept',
    block: 'v1451-registry-refresh',
    file: `${FACTS}/runway.json`,
    find: '"1584:672"] }',
    replace: '"1584:672", "672:1584"] }',
    expect: 'six ratios',
  },
  {
    name: 'Midjourney V8.1 is restored as a production version',
    block: 'v1451-registry-refresh',
    file: `${FACTS}/midjourney.json`,
    find: '"model_id": "v8.1",\n      "surface": "app",\n      "channel": "legacy",',
    replace: '"model_id": "v8.1",\n      "surface": "app",\n      "channel": "production",',
    expect: 'V8.1 is legacy',
  },
  {
    name: 'a legacy LTX-2.3 checkpoint is made the ltx default again',
    block: 'v1451-registry-refresh',
    file: `${FACTS}/index.json`,
    find: '{ "alias": "ltx", "candidate_record_ids":',
    replace: '{ "alias": "ltx", "default_record_id": "lightricks.ltx-2-3-22b-dev.open-weights", "candidate_record_ids":',
    expect: 'must carry no default until',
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
if (skipped) {
  // A skipped mutation is not a passing one. This run went 29/31 with two
  // anchors quietly unmatchable after an unrelated insertion, and nothing but
  // the count said so.
  console.error(`${skipped} mutation(s) never applied — an unmatched anchor tests nothing`);
}
if (bit !== MUTATIONS.length) process.exitCode = 1;
