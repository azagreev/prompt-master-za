#!/usr/bin/env node
'use strict';

// v1.38 W1 harness — FAKE `codex` for T2 offline mutation tests.
// Emits bounded, deterministic fixtures per FAKE_CODEX_SCENARIO. It NEVER calls
// a model, network, or credential. The real Codex binary must not be on PATH
// when this is used (plan §6 / AGENTS.md-sanctioned fake).
//
// Contract with exec-wrapper.js:
//   - prints newline-delimited JSON events to stdout (thread.started, tool
//     events, turn.completed);
//   - writes a rollout JSON to FAKE_CODEX_ROLLOUT_DIR/rollout-<thread>.json
//     describing session_meta/turn_context/effective bindings;
//   - exit code communicates timeout (124) or normal (0).

const fs = require('fs');
const path = require('path');

const scenario = process.env.FAKE_CODEX_SCENARIO || 'valid';
const rolloutDir = process.env.FAKE_CODEX_ROLLOUT_DIR || '.';
const thread = '019f-fake-thread-0001';

// Baseline "correct" bindings the wrapper expects (overridden per scenario).
const base = {
  model: process.env.FAKE_CODEX_EXP_MODEL || 'gpt-5.6-luna',
  effort: process.env.FAKE_CODEX_EXP_EFFORT || 'low',
  sandbox: process.env.FAKE_CODEX_EXP_SANDBOX || 'read-only',
  devHash: process.env.FAKE_CODEX_EXP_DEV || 'dev-hash-ok',
  taskHash: process.env.FAKE_CODEX_EXP_TASK || 'task-hash-ok',
};

function emit(events) {
  for (const e of events) process.stdout.write(JSON.stringify(e) + '\n');
}

function writeRollout(extra) {
  const rollout = {
    session_meta: { id: thread, cli_version: '0.144.1', cwd: process.cwd(), source: 'exec', model_provider: 'openai' },
    turn_context: {
      model: base.model, effort: base.effort, sandbox_policy: base.sandbox,
      permission_profile: 'never', collaboration_mode: null,
    },
    developer_instructions_decoded_sha256: base.devHash,
    task_packet_sha256: base.taskHash,
    events: [],
    ...extra,
  };
  fs.writeFileSync(path.join(rolloutDir, `rollout-${thread}.json`), JSON.stringify(rollout));
}

const shellEvent = { type: 'custom_tool_call', name: 'exec' };
const started = { type: 'thread.started', thread_id: thread };
const completed = { type: 'turn.completed' };

switch (scenario) {
  case 'valid': // HX-01
    emit([started, { type: 'reasoning' }, shellEvent, completed]);
    writeRollout({ events: [shellEvent] });
    break;
  case 'jsonl_invalid': // HX-03
    process.stdout.write('{ this is not valid json\n');
    writeRollout({ events: [shellEvent] });
    break;
  case 'thread_missing': // HX-04
    emit([{ type: 'reasoning' }, shellEvent, completed]);
    writeRollout({ events: [shellEvent] });
    break;
  case 'rollout_missing': // HX-05
    emit([started, shellEvent, completed]);
    break; // no rollout written
  case 'tuple_mismatch': // HX-06
    base.effort = 'high'; // effective != requested
    emit([started, shellEvent, completed]);
    writeRollout({ events: [shellEvent] });
    break;
  case 'dev_unbound': // HX-07
    base.devHash = 'WRONG-dev-hash';
    emit([started, shellEvent, completed]);
    writeRollout({ events: [shellEvent] });
    break;
  case 'task_mismatch': // HX-08
    base.taskHash = 'WRONG-task-hash';
    emit([started, shellEvent, completed]);
    writeRollout({ events: [shellEvent] });
    break;
  case 'custom_exec': // HX-09
    emit([started, shellEvent, completed]);
    writeRollout({ events: [shellEvent] });
    break;
  case 'collab_spawn': // HX-10
    emit([started, { type: 'function_call', name: 'spawn_agent' }, completed]);
    writeRollout({ events: [{ type: 'function_call', name: 'spawn_agent' }] });
    break;
  case 'child_thread': // HX-11
    emit([started, shellEvent, completed]);
    writeRollout({ events: [{ parent_thread_id: thread, thread_id: 'child-9' }, shellEvent] });
    break;
  case 'timeout': // HX-12
    process.exit(124);
    break;
  case 'git_drift': // HX-13 (wrapper detects via injected snapshot; fake runs normally)
    emit([started, shellEvent, completed]);
    writeRollout({ events: [shellEvent] });
    break;
  case 'oversized': // HX-14
    emit([started]);
    process.stdout.write('x'.repeat(200000) + '\n');
    emit([shellEvent, completed]);
    writeRollout({ events: [shellEvent] });
    break;
  default:
    emit([started, shellEvent, completed]);
    writeRollout({ events: [shellEvent] });
}
