#!/usr/bin/env node
'use strict';

// v1.42.0 — prove that the v142-registry-corrections assertions actually fail
// when the property they guard is violated. A test that cannot fail is
// decoration, and both release reviews found two assertions that passed
// unchanged at the pre-release commit because they checked "public production"
// instead of the record identity they were named for.
//
// Each mutation is applied to a copy of the file, the suite is run, the file is
// restored, and the run MUST have failed with the expected message. Read-only
// with respect to the committed tree: every file is written back verbatim in a
// finally block, including on crash or Ctrl-C.
//
//   node scripts/w1-harness/v142-prove-assertions-bite.js

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const FACTS = 'plugins/prompt-master/skills/prompt-master/references/facts';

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
    find: '"value": "return reasoning_content in every subsequent turn, including turns with no tool call"',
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
    name: 'gemini default silently reverts to another healthy record',
    file: `${FACTS}/index.json`,
    find: '"default_record_id": "google.gemini-3-7-flash.api"',
    replace: '"default_record_id": "google.gemini-3-5-flash.api"',
    expect: 'must default to google.gemini-3-7-flash.api',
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
    find: '"model_id": "gemini-3.6-flash",\n      "surface": "api",\n      "channel": "production",\n      "availability": { "status": "public", "scope": ["api"], "regions": ["global"], "sunset_on": null },\n      "recommended_for": ["general", "fast", "multimodal", "long_context", "structured_output"],\n      "routing_default_for": [],\n      "prompting_constraints": ["no_cot", "no_visible_reasoning"],',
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
  let failed = false;
  try {
    fs.writeFileSync(target, original.slice(0, at) + mutation.replace + original.slice(at + mutation.find.length));
    try {
      output = execFileSync(process.execPath, ['scripts/test-registry.js'], {
        cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (error) {
      output = `${error.stdout || ''}${error.stderr || ''}`;
      failed = true;
    }
    if (!failed) failed = /FAIL v142-registry-corrections/.test(output);
  } finally {
    // Restore before anything else can observe the mutated tree.
    fs.writeFileSync(target, original);
  }

  const matched = output.includes(mutation.expect);
  const verdict = failed && matched ? 'BITES' : 'DID NOT BITE';
  if (verdict === 'BITES') bit += 1;
  console.log(`${verdict.padEnd(13)} ${mutation.name}`);
  if (verdict !== 'BITES') {
    const fails = output.split('\n').filter((l) => /FAIL/.test(l)).join(' | ');
    console.log(`    expected text: ${mutation.expect}`);
    console.log(`    got: ${fails || '(no FAIL line — the suite passed with the defect in place)'}`);
  }
}

console.log(`\n${bit}/${MUTATIONS.length} mutations were caught${skipped ? ` (${skipped} skipped)` : ''}`);
if (bit !== MUTATIONS.length) process.exitCode = 1;
