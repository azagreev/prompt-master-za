#!/usr/bin/env node
// Offline mutation tests for the deterministic Codex role-policy validator.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { validateCodexAgents, validateEnvelopes } = require('./validate-codex-agents');

const repoRoot = path.join(__dirname, '..');
const source = path.join(repoRoot, '.codex');

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function withFixture(mutator, expectedPattern) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'prompt-master-codex-agents-'));
  try {
    fs.cpSync(source, path.join(root, '.codex'), { recursive: true });
    mutator(root);
    const result = validateCodexAgents(root);
    assert(!result.ok, `mutation unexpectedly passed: ${expectedPattern}`);
    assert(
      result.errors.some((error) => expectedPattern.test(error)),
      `mutation missed ${expectedPattern}; errors: ${result.errors.join(' | ')}`
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

const baseline = validateCodexAgents();
assert(baseline.ok, `baseline failed: ${baseline.errors.join(' | ')}`);

withFixture((root) => {
  const file = path.join(root, '.codex/agents/repo_explorer.toml');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/^description = .*\n/m, ''));
}, /required non-empty string description/);

withFixture((root) => {
  const sourceFile = path.join(root, '.codex/agents/repo_explorer.toml');
  const target = path.join(root, '.codex/agents/docs_author.toml');
  fs.writeFileSync(target, fs.readFileSync(sourceFile, 'utf8'));
}, /filename must match name repo_explorer|duplicate agent name repo_explorer/);

withFixture((root) => {
  const file = path.join(root, '.codex/agents/docs_reviewer.toml');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('sandbox_mode = "read-only"', 'sandbox_mode = "workspace-write"'));
}, /sandbox_mode must equal read-only/);

withFixture((root) => {
  const file = path.join(root, '.codex/agents/test_runner.toml');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('model_reasoning_effort = "low"', 'model_reasoning_effort = "ultra"'));
}, /model_reasoning_effort must equal low/);

withFixture((root) => {
  const file = path.join(root, '.codex/agents/eval_architect.toml');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('model = "gpt-6-astra"', 'model = "gpt-6-astra-ultra"'));
}, /model must equal gpt-6-astra|Ultra is an orchestration mode/);

withFixture((root) => {
  const file = path.join(root, '.codex/config.toml');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('max_depth = 1', 'max_depth = 2'));
}, /agents\.max_depth must equal 1/);

withFixture((root) => {
  const file = path.join(root, '.codex/agents/runtime_author.toml');
  fs.appendFileSync(file, 'sandbox_mode = "danger-full-access"\n');
}, /author role must inherit sandbox/);

withFixture((root) => {
  const oldFile = path.join(root, '.codex/agents/repo_explorer.toml');
  const newFile = path.join(root, '.codex/agents/repo-explorer.toml');
  fs.renameSync(oldFile, newFile);
  fs.writeFileSync(newFile, fs.readFileSync(newFile, 'utf8').replace('name = "repo_explorer"', 'name = "repo-explorer"'));
}, /inventory mismatch|invalid agent name/);

// --- Codex role-binding envelope hardening (offline, in-memory clones only) ---
// The frozen artefact is the v1.49.0 static re-bind: it pins the SHA-256 of every
// .codex/agents/*.toml, so an unreviewed profile edit fails E-ROLE / E-DEVBIND.
// It is a static declaration, not a codex-exec run: execution-only fields are null
// and every envelope verdict is STATIC_REBIND, so the "PASS implies clean exit"
// rule is exercised by setting verdict PASS inside the E-TIMEOUT mutation itself.
const evidencePath = path.join(repoRoot, 'docs', 'release-evidence', 'v1.49.0', 'orchestration', 'g0b-static-rebind.json');
const rebindEvidence = JSON.parse(fs.readFileSync(evidencePath, 'utf8'));

const envelopeBaseline = validateEnvelopes(rebindEvidence);
assert(envelopeBaseline.ok, `envelope baseline failed: ${JSON.stringify(envelopeBaseline.codes)} :: ${envelopeBaseline.errors.map((e) => e.message).join(' | ')}`);

function withEnvelope(mutate, expectedCode) {
  const evidence = JSON.parse(JSON.stringify(rebindEvidence));
  mutate(evidence);
  const result = validateEnvelopes(evidence);
  assert(!result.ok, `envelope mutation unexpectedly passed: expected ${expectedCode}`);
  assert(
    result.codes.length === 1 && result.codes[0] === expectedCode,
    `envelope mutation expected only ${expectedCode} but got ${JSON.stringify(result.codes)}; errors: ${result.errors.map((e) => e.message).join(' | ')}`
  );
}

const envelopeMutations = [
  ['E-ROLE', (e) => { e.roles[0].role_profile_sha256 = 'f'.repeat(64); }],
  ['E-DEVBIND', (e) => { e.roles[1].developer_instructions_sha256 = '0'.repeat(64); }],
  ['E-TUPLE', (e) => { e.roles[2].effective_model = `${e.roles[2].effective_model}-drift`; }],
  ['E-ENVKEY', (e) => { delete e.roles[3].thread_id; }],
  ['E-RECURSION', (e) => { e.roles[4].nested_thread_count = 1; }],
  ['E-OVERLAP', (e) => { e.roles[5].max_observed_worker_overlap = 4; }],
  ['E-TIMEOUT', (e) => { e.roles[6].verdict = 'PASS'; e.roles[6].timed_out = true; }],
  ['E-GITDRIFT', (e) => { e.roles[7].changed_paths = ['scripts/injected.js']; }],
  ['E-RAWROLLOUT', (e) => { e.raw_rollouts_tracked = true; }],
];
for (const [code, mutate] of envelopeMutations) withEnvelope(mutate, code);

console.log(JSON.stringify({
  ok: true,
  baseline_profiles: baseline.summary.parsed_profiles,
  mutations: 8,
  envelope_baseline: envelopeBaseline.summary.envelopes,
  envelope_mutations: envelopeMutations.length,
}, null, 2));
