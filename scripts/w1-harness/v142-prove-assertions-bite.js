#!/usr/bin/env node
'use strict';

// v1.42.0 — prove that the v142-registry-corrections assertions actually fail
// when the property they guard is violated. A test that cannot fail is
// decoration, and both release reviews found two assertions that passed
// unchanged at the pre-release commit because they checked "public production"
// instead of the record identity they were named for.
//
// Each mutation is applied to a copy of the file, the suite is run, the file is
// restored, and the run MUST have failed with the expected message.
//
// Restoration is guarded three ways, because a `finally` block alone is not
// enough: Node does not unwind `finally` when the process is killed by a
// default-handled signal, and a review run that hit a CI timeout mid-mutation
// left a corrupted registry in the working tree. SIGINT/SIGTERM/SIGHUP and
// uncaught exceptions now restore before exiting.
//
//   node scripts/w1-harness/v142-prove-assertions-bite.js

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const FACTS = 'plugins/prompt-master/skills/prompt-master/references/facts';

// Files currently holding a mutation, mapped to their original bytes.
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

const MUTATIONS = [
  // ── the original five, from the correction sweep ──────────────────────────
  {
    name: 'o3 back to production',
    file: `${FACTS}/openai.json`,
    find: '"model_id": "o3",\n      "surface": "api",\n      "channel": "deprecated",',
    replace: '"model_id": "o3",\n      "surface": "api",\n      "channel": "production",',
    expect: 'must not be production',
  },
  {
    name: 'retired Gemini Pro back to production',
    file: `${FACTS}/google.json`,
    find: '"model_id": "gemini-3-pro-preview",\n      "surface": "api",\n      "channel": "retired",',
    replace: '"model_id": "gemini-3-pro-preview",\n      "surface": "api",\n      "channel": "production",',
    expect: 'must stay channel retired',
  },
  {
    name: 'deepseek preserve_thinking re-narrowed to tool calls',
    file: `${FACTS}/deepseek.json`,
    // Re-anchored in v1.45.1: the claim now states both branches of the upstream rule.
    find: '"value": "with the tools parameter: pass reasoning_content back in every subsequent request, including turns with no tool call (omitting it returns 400); without tools it is not required and is ignored"',
    replace: '"value": "return reasoning_content after assistant tool calls"',
    expect: 'must not be scoped to tool calls',
  },
  {
    name: 'perplexity wildcard id reintroduced',
    file: `${FACTS}/perplexity.json`,
    find: '"perplexity/sonar"]',
    replace: '"perplexity/sonar", "openai/gpt-5.x"]',
    expect: 'must list callable ids, not wildcards',
  },
  {
    name: 'kimi web-search fact re-asserted as true',
    file: `${FACTS}/moonshot-ai.json`,
    find: '{ "key": "web_search_requires_thinking_disabled", "value": "contested:',
    replace: '{ "key": "web_search_requires_thinking_disabled", "value": "true", "unused": "contested:',
    expect: 'must not assert the disproved direction',
  },

  // ── added after the reviews: the defects the old assertions could not see ──
  {
    name: 'kimi web-search claim deleted outright',
    file: `${FACTS}/moonshot-ai.json`,
    find: '{ "key": "web_search_requires_thinking_disabled", "value": "contested:',
    replace: '{ "key": "unused_placeholder", "value": "contested:',
    expect: 'must keep the web_search claim describing the source conflict',
  },
  {
    // Deliberately a HEALTHY record: reverting to the retired Pro is caught by
    // the generic shut-down guard, so it would not prove the identity pin. Only
    // a public production api record isolates the pin — and that is exactly the
    // regression the reviews found the old assertion could not see.
    name: 'gemini defaults silently revert to another healthy record',
    file: `${FACTS}/index.json`,
    find: '"default_record_id": "google.gemini-3-7-flash.api"',
    replace: '"default_record_id": "google.gemini-3-5-flash.api"',
    all: true, // all three aliases, not just whichever appears first
    expect: 'must default to google.gemini-3-7-flash.api',
  },
  {
    // Not a flagship: proves the pin covers all 38 defaults, not just the two
    // families this release happened to touch.
    name: 'a non-flagship default reverts (glm)',
    file: `${FACTS}/index.json`,
    find: '"default_record_id": "zai-bigmodel.glm-5-2.api"',
    // glm-5.1 is production/public, so the generic contract stays silent and only
    // the identity pin can object — which is the point of the mutation.
    replace: '"default_record_id": "zai-bigmodel.glm-5-1.api"',
    all: true,
    expect: 'must default to zai-bigmodel.glm-5-2.api',
  },
  {
    // The claim the sweep trimmed and round 1 deleted, both times on a misreading
    // of the page that states it.
    name: 'managed-agents loses the AWS platform again',
    file: `${FACTS}/anthropic.json`,
    find: '{ "key": "platforms_supported", "value": ["Claude API", "Claude Platform on AWS"] }\n      ],',
    replace: '{ "key": "platforms_supported", "value": ["Claude API"] }\n      ],',
    expect: 'runs on Claude Platform on AWS',
  },
  {
    // A reasoning-native record with no budget-knob claim: invisible to the
    // generic invariant until it was widened to cover thinking_mode.
    name: 'a thinking-mode record without a budget knob loses no_cot (kimi-k2.6)',
    file: `${FACTS}/moonshot-ai.json`,
    find: '"prompting_constraints": ["no_cot", "thinking_required", "temperature_fixed", "preserve_reasoning_content"],',
    replace: '"prompting_constraints": ["thinking_required", "temperature_fixed", "preserve_reasoning_content"],',
    expect: 'carries no CoT-suppressing tag',
  },
  {
    // A retraction that removes the claim but leaves the citation behind.
    name: 'a source keeps supporting a claim that no longer exists',
    file: `${FACTS}/perplexity.json`,
    find: '{ "key": "presets", "value": ["fast", "low", "medium", "high", "xhigh", "wide-research"] },',
    replace: '',
    expect: 'but no such claim exists',
  },
  {
    name: 'kimi default reverts to the superseded k2.6',
    file: `${FACTS}/index.json`,
    find: '"default_record_id": "moonshot-ai.kimi-k3.api"',
    replace: '"default_record_id": "moonshot-ai.kimi-k2-6.api"',
    expect: 'must default to moonshot-ai.kimi-k3.api',
  },
  {
    name: 'gamma dimensions back to the invented per-format partition',
    file: `${FACTS}/gamma.json`,
    find: '{ "key": "dimensions", "value": ["16x9", "1x1", "4x3", "4x5", "9x16", "a4", "fluid", "letter", "pageless"] }',
    replace: '{ "key": "dimensions", "value": { "presentation": ["16x9"], "social": ["1x1"] } }',
    expect: 'one flat enum upstream',
  },
  {
    name: 'gamma knobs names a request path that does not exist',
    file: `${FACTS}/gamma.json`,
    find: '"value": ["numCards", "textMode", "textOptions.amount"',
    replace: '"value": ["numCards", "textOptions.textMode", "textOptions.amount"',
    expect: 'not a real request path',
  },
  {
    name: 'gpt-5.5 effort levels narrowed back to three',
    file: `${FACTS}/openai.json`,
    find: '{ "key": "effort_levels", "value": ["none", "low", "medium", "high", "xhigh"] }',
    replace: '{ "key": "effort_levels", "value": ["low", "medium", "high"] }',
    expect: 'effort_levels must include the documented',
  },
  {
    name: 'perplexity presets drop the sixth documented tier',
    file: `${FACTS}/perplexity.json`,
    find: '["fast", "low", "medium", "high", "xhigh", "wide-research"]',
    replace: '["fast", "low", "medium", "high", "xhigh"]',
    expect: 'presets must include the documented tier',
  },
  {
    // 3.6-flash carries no effort_levels, so the generic reasoning-budget
    // invariant cannot see it. Only the Gemini-specific pin catches this, which
    // is the whole reason that pin exists.
    name: 'a Gemini record with no effort_levels loses its CoT-suppressing tags',
    file: `${FACTS}/google.json`,
    find: '"model_id": "gemini-3.6-flash",\n      "surface": "api",\n      "channel": "production",\n      "availability": { "status": "public", "scope": ["api"], "regions": ["global"], "sunset_on": null },\n      "recommended_for": ["general", "fast", "multimodal", "long_context", "structured_output"],\n      "routing_default_for": [],\n      "prompting_constraints": ["no_cot"],',
    replace: '"model_id": "gemini-3.6-flash",\n      "surface": "api",\n      "channel": "production",\n      "availability": { "status": "public", "scope": ["api"], "regions": ["global"], "sunset_on": null },\n      "recommended_for": ["general", "fast", "multimodal", "long_context", "structured_output"],\n      "routing_default_for": [],\n      "prompting_constraints": [],',
    expect: 'must suppress CoT scaffolding',
  },
  {
    name: 'an announced shutdown date is dropped',
    file: `${FACTS}/google.json`,
    find: '"sunset_on": "2027-05-07"',
    replace: '"sunset_on": null',
    expect: 'must record its announced shutdown date',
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
    // Restore before anything else can observe the mutated tree.
    fs.writeFileSync(target, original);
    dirty.delete(target);
  }

  // The verdict must come from the block under test, not from "something,
  // somewhere, went red". A mutation that trips an unrelated validator is not
  // evidence that THIS assertion works.
  const blockFailure = output
    .split('\n')
    .find((line) => line.startsWith('FAIL v142-registry-corrections:'));
  const matched = Boolean(blockFailure) && blockFailure.includes(mutation.expect);
  const verdict = matched ? 'BITES' : 'DID NOT BITE';
  if (verdict === 'BITES') bit += 1;
  console.log(`${verdict.padEnd(13)} ${mutation.name}`);
  if (verdict !== 'BITES') {
    const fails = output.split('\n').filter((l) => /FAIL/.test(l)).join(' | ');
    console.log(`    expected in the v142 block: ${mutation.expect}`);
    console.log(`    got: ${blockFailure || '(the v142 block did not fail — the defect went unnoticed)'}`);
    const elsewhere = output.split('\n').filter((l) => /^FAIL/.test(l) && l !== blockFailure);
    if (elsewhere.length) console.log(`    (other checks that did fire: ${elsewhere.join(' | ')})`);
  }
}

console.log(`\n${bit}/${MUTATIONS.length} mutations were caught${skipped ? ` (${skipped} skipped)` : ''}`);
if (bit !== MUTATIONS.length) process.exitCode = 1;
