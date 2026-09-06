#!/usr/bin/env node
// Deterministic validator for project-scoped Codex role policies.
// Reads local TOML only; no subprocesses, model clients, credentials, or network.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const repoRoot = path.join(__dirname, '..');

const expectedRoles = {
  adversarial_reviewer: { model: 'gpt-6-astra', effort: 'high', sandbox: 'read-only' },
  docs_author: { model: 'gpt-6-astra', effort: 'medium', sandbox: 'read-only' },
  docs_reviewer: { model: 'gpt-6-astra', effort: 'high', sandbox: 'read-only' },
  eval_architect: { model: 'gpt-6-astra', effort: 'high', sandbox: 'read-only' },
  package_checker: { model: 'gpt-6-astra', effort: 'low', sandbox: 'read-only' },
  repo_explorer: { model: 'gpt-6-astra', effort: 'medium', sandbox: 'read-only' },
  runtime_author: { model: 'gpt-6-astra', effort: 'high', sandbox: null },
  test_author: { model: 'gpt-6-astra', effort: 'high', sandbox: null },
  test_runner: { model: 'gpt-6-astra', effort: 'low', sandbox: 'read-only' },
};

const allowedAgentKeys = new Set([
  'name',
  'description',
  'model',
  'model_reasoning_effort',
  'sandbox_mode',
  'nickname_candidates',
  'developer_instructions',
]);

function rel(root, file) {
  return path.relative(root, file).replace(/\\/g, '/');
}

function parseScalar(raw, file, lineNumber) {
  if (raw.startsWith('[')) {
    try {
      const value = JSON.parse(raw);
      if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
        throw new Error('expected an array of strings');
      }
      return value;
    } catch (error) {
      throw new Error(`${file}:${lineNumber}: invalid string array (${error.message})`);
    }
  }
  if (raw.startsWith('"')) {
    try {
      const value = JSON.parse(raw);
      if (typeof value !== 'string') throw new Error('expected a string');
      return value;
    } catch (error) {
      throw new Error(`${file}:${lineNumber}: invalid quoted string (${error.message})`);
    }
  }
  if (/^(?:true|false)$/.test(raw)) return raw === 'true';
  if (/^\d+$/.test(raw)) return Number(raw);
  throw new Error(`${file}:${lineNumber}: unsupported TOML value: ${raw}`);
}

function parseFlatAgentToml(text, file) {
  if (text.includes('\r')) throw new Error(`${file}: CRLF/CR line endings are not allowed`);
  const values = {};
  const lines = text.replace(/^\uFEFF/, '').split('\n');
  let multilineKey = null;
  let multilineStart = 0;
  let multiline = [];

  for (let index = 0; index < lines.length; index += 1) {
    const lineNumber = index + 1;
    const line = lines[index];
    if (multilineKey) {
      if (line === '"""') {
        values[multilineKey] = multiline.join('\n');
        multilineKey = null;
        multiline = [];
      } else {
        multiline.push(line);
      }
      continue;
    }
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    const match = line.match(/^([a-z][a-z0-9_]*)\s*=\s*(.+)$/);
    if (!match) throw new Error(`${file}:${lineNumber}: unsupported TOML syntax`);
    const [, key, raw] = match;
    if (!allowedAgentKeys.has(key)) throw new Error(`${file}:${lineNumber}: unsupported key ${key}`);
    if (Object.prototype.hasOwnProperty.call(values, key)) {
      throw new Error(`${file}:${lineNumber}: duplicate key ${key}`);
    }
    if (raw === '"""') {
      multilineKey = key;
      multilineStart = lineNumber;
      multiline = [];
    } else {
      values[key] = parseScalar(raw, file, lineNumber);
    }
  }
  if (multilineKey) {
    throw new Error(`${file}:${multilineStart}: unterminated multiline string ${multilineKey}`);
  }
  return values;
}

function parseProjectConfig(text, file) {
  if (text.includes('\r')) throw new Error(`${file}: CRLF/CR line endings are not allowed`);
  const lines = text.replace(/^\uFEFF/, '').split('\n');
  let table = null;
  const agents = {};
  for (let index = 0; index < lines.length; index += 1) {
    const lineNumber = index + 1;
    const line = lines[index].trim();
    if (!line || line.startsWith('#')) continue;
    const tableMatch = line.match(/^\[([a-z][a-z0-9_]*)\]$/);
    if (tableMatch) {
      table = tableMatch[1];
      if (table !== 'agents') throw new Error(`${file}:${lineNumber}: unsupported table [${table}]`);
      continue;
    }
    if (table !== 'agents') throw new Error(`${file}:${lineNumber}: setting outside [agents]`);
    const match = line.match(/^([a-z][a-z0-9_]*)\s*=\s*(\d+|true|false)$/);
    if (!match) throw new Error(`${file}:${lineNumber}: unsupported [agents] setting`);
    const [, key, raw] = match;
    if (!['max_threads', 'max_depth', 'interrupt_message'].includes(key)) {
      throw new Error(`${file}:${lineNumber}: unsupported [agents] key ${key}`);
    }
    if (Object.prototype.hasOwnProperty.call(agents, key)) {
      throw new Error(`${file}:${lineNumber}: duplicate [agents] key ${key}`);
    }
    agents[key] = /^(?:true|false)$/.test(raw) ? raw === 'true' : Number(raw);
  }
  return agents;
}

function validateCodexAgents(root = repoRoot) {
  const errors = [];
  const configFile = path.join(root, '.codex', 'config.toml');
  const agentsDir = path.join(root, '.codex', 'agents');
  let config = null;

  try {
    if (!fs.existsSync(configFile)) throw new Error(`${rel(root, configFile)}: required file missing`);
    config = parseProjectConfig(fs.readFileSync(configFile, 'utf8'), rel(root, configFile));
    if (config.max_threads !== 4) errors.push('.codex/config.toml: agents.max_threads must equal 4');
    if (config.max_depth !== 1) errors.push('.codex/config.toml: agents.max_depth must equal 1');
    if (config.interrupt_message !== true) errors.push('.codex/config.toml: agents.interrupt_message must equal true');
  } catch (error) {
    errors.push(error.message);
  }

  let files = [];
  if (!fs.existsSync(agentsDir)) {
    errors.push('.codex/agents: required directory missing');
  } else {
    files = fs.readdirSync(agentsDir).filter((name) => name.endsWith('.toml')).sort();
  }

  const expectedFiles = Object.keys(expectedRoles).map((name) => `${name}.toml`).sort();
  if (JSON.stringify(files) !== JSON.stringify(expectedFiles)) {
    errors.push(`.codex/agents inventory mismatch: expected ${expectedFiles.join(', ')}, got ${files.join(', ') || '(none)'}`);
  }

  const seenNames = new Map();
  const parsed = {};
  for (const filename of files) {
    const file = path.join(agentsDir, filename);
    const relative = rel(root, file);
    let values;
    try {
      values = parseFlatAgentToml(fs.readFileSync(file, 'utf8'), relative);
      parsed[filename] = values;
    } catch (error) {
      errors.push(error.message);
      continue;
    }

    for (const key of ['name', 'description', 'developer_instructions']) {
      if (typeof values[key] !== 'string' || !values[key].trim()) {
        errors.push(`${relative}: required non-empty string ${key}`);
      }
    }
    if (typeof values.name === 'string') {
      if (!/^[a-z0-9_]+$/.test(values.name)) errors.push(`${relative}: invalid agent name ${values.name}`);
      if (`${values.name}.toml` !== filename) errors.push(`${relative}: filename must match name ${values.name}`);
      if (seenNames.has(values.name)) errors.push(`${relative}: duplicate agent name ${values.name}`);
      else seenNames.set(values.name, relative);
    }

    const role = expectedRoles[values.name];
    if (!role) {
      errors.push(`${relative}: unexpected role ${values.name || '(missing)'}`);
      continue;
    }
    if (values.model !== role.model) errors.push(`${relative}: model must equal ${role.model}`);
    if (values.model_reasoning_effort !== role.effort) {
      errors.push(`${relative}: model_reasoning_effort must equal ${role.effort}`);
    }
    if (role.sandbox === null) {
      if (Object.prototype.hasOwnProperty.call(values, 'sandbox_mode')) {
        errors.push(`${relative}: author role must inherit sandbox; sandbox_mode must be omitted`);
      }
    } else if (values.sandbox_mode !== role.sandbox) {
      errors.push(`${relative}: sandbox_mode must equal ${role.sandbox}`);
    }
    if (typeof values.model === 'string' && /ultra/i.test(values.model)) {
      errors.push(`${relative}: Ultra is an orchestration mode, not a model slug`);
    }
    if (!Array.isArray(values.nickname_candidates) || values.nickname_candidates.length === 0) {
      errors.push(`${relative}: nickname_candidates must be a non-empty string array`);
    } else if (new Set(values.nickname_candidates).size !== values.nickname_candidates.length) {
      errors.push(`${relative}: nickname_candidates must be unique`);
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    summary: {
      config: config ? { max_threads: config.max_threads, max_depth: config.max_depth } : null,
      expected_profiles: expectedFiles.length,
      parsed_profiles: Object.keys(parsed).length,
      names: [...seenNames.keys()].sort(),
    },
  };
}

const EXPECTED_ENVELOPE_ROLES = [
  'repo_explorer',
  'eval_architect',
  'runtime_author',
  'test_author',
  'docs_author',
  'adversarial_reviewer',
  'test_runner',
  'package_checker',
  'docs_reviewer',
];

const REQUIRED_ENVELOPE_KEYS = [
  'transport',
  'logical_role',
  'thread_id',
  'cli_version',
  'role_profile_sha256',
  'developer_instructions_sha256',
  'task_packet_sha256',
  'requested_model',
  'effective_model',
  'requested_effort',
  'effective_effort',
  'requested_sandbox',
  'effective_sandbox',
  'argv_sha256',
  'started_at',
  'ended_at',
  'exit_code',
  'timed_out',
  'timeout_seconds',
  'sanitized_rollout_projection_sha256',
  'collaboration_tool_calls',
  'nested_thread_count',
  'git_before',
  'git_after',
  'changed_paths',
  'max_observed_worker_overlap',
  'verdict',
];

const HEX64 = /^[0-9a-f]{64}$/;

function sha256Hex(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

// Fail-closed structural/hash validation of the Codex role-binding envelopes.
// Offline only: recomputes the two offline-reproducible digests (raw role-profile
// file SHA-256 and canonical TOML-decoded developer_instructions SHA-256) and
// checks structural facts. The raw-rollout and argv digests are NOT recomputable
// offline; their structural presence is validated but never re-derived here. A
// worker-set verdict is never trusted for closure; the root attests separately.
function validateEnvelopes(evidence, root = repoRoot) {
  const errors = [];
  const push = (code, envelope, message) => errors.push({ code, envelope, message });

  if (!evidence || typeof evidence !== 'object') {
    push('E-ENVKEY', '(root)', 'evidence must be an object');
    return { ok: false, errors, codes: ['E-ENVKEY'], summary: { envelopes: 0, roles: 0, probe: 0 } };
  }

  if (evidence.raw_rollouts_tracked !== false) {
    push('E-RAWROLLOUT', '(root)', 'top-level raw_rollouts_tracked must be exactly false');
  }

  const envelopes = [];
  if (Array.isArray(evidence.roles)) envelopes.push(...evidence.roles);
  if (evidence.non_recursion_probe && typeof evidence.non_recursion_probe === 'object') {
    envelopes.push(evidence.non_recursion_probe);
  }

  for (const env of envelopes) {
    if (!env || typeof env !== 'object') {
      push('E-ENVKEY', '(unknown)', 'envelope must be an object');
      continue;
    }
    const label = typeof env.logical_role === 'string' ? env.logical_role : '(unknown)';

    for (const key of REQUIRED_ENVELOPE_KEYS) {
      if (!Object.prototype.hasOwnProperty.call(env, key)) {
        push('E-ENVKEY', label, `missing canonical key ${key}`);
      }
    }

    const notApplicable = env.profile_binding === 'not_applicable';

    if (!notApplicable && !(typeof env.role_profile_sha256 === 'string' && HEX64.test(env.role_profile_sha256))) {
      push('E-NULL', label, 'role_profile_sha256 must be non-null 64-hex unless profile_binding=="not_applicable"');
    }

    if (!notApplicable) {
      if (!EXPECTED_ENVELOPE_ROLES.includes(env.logical_role)) {
        push('E-ROLE', label, `logical_role ${env.logical_role} is not one of the 9 expected roles`);
      } else {
        let raw = null;
        try {
          raw = fs.readFileSync(path.join(root, '.codex', 'agents', `${env.logical_role}.toml`));
        } catch (error) {
          push('E-ROLE', label, `cannot read role profile ${env.logical_role}.toml: ${error.message}`);
        }
        if (raw) {
          const rawHex = sha256Hex(raw);
          if (rawHex !== env.role_profile_sha256) {
            push('E-ROLE', label, `role_profile_sha256 mismatch: recomputed ${rawHex} != ${env.role_profile_sha256}`);
          }
          let decodedHex = null;
          try {
            const parsed = parseFlatAgentToml(raw.toString('utf8'), `${env.logical_role}.toml`);
            if (typeof parsed.developer_instructions === 'string') {
              decodedHex = sha256Hex(Buffer.from(parsed.developer_instructions, 'utf8'));
            } else {
              push('E-DEVBIND', label, 'profile developer_instructions is not a decodable string');
            }
          } catch (error) {
            push('E-DEVBIND', label, `cannot decode developer_instructions: ${error.message}`);
          }
          if (decodedHex !== null && decodedHex !== env.developer_instructions_sha256) {
            push('E-DEVBIND', label, `developer_instructions_sha256 mismatch: recomputed ${decodedHex} != ${env.developer_instructions_sha256}`);
          }
        }
      }
    }

    for (const dimension of ['model', 'effort', 'sandbox']) {
      if (env[`requested_${dimension}`] !== env[`effective_${dimension}`]) {
        push('E-TUPLE', label, `requested_${dimension} !== effective_${dimension}`);
      }
    }

    if (env.verdict === 'PASS' && !(env.timed_out === false && env.exit_code === 0)) {
      push('E-TIMEOUT', label, 'PASS verdict requires timed_out===false and exit_code===0');
    }

    if (!(typeof env.max_observed_worker_overlap === 'number' && env.max_observed_worker_overlap <= 3)) {
      push('E-OVERLAP', label, 'max_observed_worker_overlap must be a number <= 3');
    }

    if (!(env.collaboration_tool_calls === 0 && env.nested_thread_count === 0)) {
      push('E-RECURSION', label, 'collaboration_tool_calls and nested_thread_count must both be 0');
    }

    const before = env.git_before && typeof env.git_before === 'object' ? env.git_before.snapshot_sha256 : undefined;
    const after = env.git_after && typeof env.git_after === 'object' ? env.git_after.snapshot_sha256 : undefined;
    if (!(typeof before === 'string' && before === after && Array.isArray(env.changed_paths) && env.changed_paths.length === 0)) {
      push('E-GITDRIFT', label, 'git_before/git_after snapshot must match with zero changed_paths');
    }
  }

  const codes = [...new Set(errors.map((error) => error.code))].sort();
  return {
    ok: errors.length === 0,
    errors,
    codes,
    summary: {
      envelopes: envelopes.length,
      roles: Array.isArray(evidence.roles) ? evidence.roles.length : 0,
      probe: evidence.non_recursion_probe ? 1 : 0,
    },
  };
}

if (require.main === module) {
  const result = validateCodexAgents();
  const evidencePath = path.join(repoRoot, 'docs', 'release-evidence', 'v1.49.0', 'orchestration', 'g0b-static-rebind.json');
  let envelopes;
  try {
    envelopes = validateEnvelopes(JSON.parse(fs.readFileSync(evidencePath, 'utf8')));
  } catch (error) {
    envelopes = {
      ok: false,
      errors: [{ code: 'E-ENVKEY', envelope: '(root)', message: `cannot read g0b-static-rebind.json: ${error.message}` }],
      codes: ['E-ENVKEY'],
      summary: { envelopes: 0, roles: 0, probe: 0 },
    };
  }
  const combined = { ok: result.ok && envelopes.ok, errors: result.errors, summary: result.summary, envelopes };
  console.log(JSON.stringify(combined, null, 2));
  process.exitCode = combined.ok ? 0 : 1;
}

module.exports = { expectedRoles, parseFlatAgentToml, parseProjectConfig, validateCodexAgents, validateEnvelopes };
