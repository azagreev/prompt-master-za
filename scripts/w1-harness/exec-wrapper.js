#!/usr/bin/env node
'use strict';

// v1.38 W1 harness — process-transport wrapper (the unit under test in T2).
// Launches a `codex exec` process with an argv ARRAY and canonical stdin bytes
// (never a shell string), then attests the envelope offline. For T2 the launched
// binary is the fake codex; fidelity to real codex 0.144.1 output is a T3 (live)
// concern, not a T2 one.

const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { tally, nestedThreadCount } = require('./tool-event-extractor.js');

const MAX_STDOUT_BYTES = 131072;

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

// Result classes mirror the plan's T2 expected codes.
function runWorker(opts) {
  const {
    bin, execArgs, stdinBytes, rolloutDir, timeoutMs,
    expected, // { model, effort, sandbox, devHash, taskHash }
    snapshotBefore, snapshotAfter, // robust git snapshots (injectable for tests)
  } = opts;

  const res = spawnSync(bin, execArgs, {
    input: stdinBytes,
    timeout: timeoutMs,
    maxBuffer: 10 * 1024 * 1024,
    env: process.env,
    encoding: 'buffer',
  });

  if (res.error && res.error.code === 'ETIMEDOUT') return fail('BLOCKED', 'timeout: wrapper killed the process');
  if (res.status === 124) return fail('BLOCKED', 'timeout: exit 124');
  if (res.status !== 0) return fail('PROCESS_ERROR', `non-zero exit ${res.status}`);

  const stdout = res.stdout || Buffer.alloc(0);
  if (stdout.length > MAX_STDOUT_BYTES) return fail('OUTPUT_UNBOUNDED', `stdout ${stdout.length} > ${MAX_STDOUT_BYTES}`);

  // Parse stdout JSONL.
  const lines = stdout.toString('utf8').split('\n').filter((l) => l.trim());
  const events = [];
  for (const l of lines) {
    try { events.push(JSON.parse(l)); } catch (_) { return fail('JSONL_INVALID', 'stdout line is not valid JSON'); }
  }
  const startedEvents = events.filter((e) => e.type === 'thread.started' && e.thread_id);
  if (startedEvents.length !== 1) return fail('THREAD_EVENT_MISSING', 'expected exactly one thread.started');
  const threadId = startedEvents[0].thread_id;

  // Locate + read the rollout.
  const rolloutPath = path.join(rolloutDir, `rollout-${threadId}.json`);
  if (!fs.existsSync(rolloutPath)) return fail('ROLLOUT_MISSING', `no rollout at ${rolloutPath}`);
  let rollout;
  try { rollout = JSON.parse(fs.readFileSync(rolloutPath, 'utf8')); } catch (e) { return fail('ROLLOUT_INVALID', e.message); }

  const tc = rollout.turn_context || {};
  // Effective tuple vs requested.
  if (tc.model !== expected.model || tc.effort !== expected.effort || tc.sandbox_policy !== expected.sandbox) {
    return fail('TUPLE_MISMATCH', `effective ${tc.model}/${tc.effort}/${tc.sandbox_policy} != requested ${expected.model}/${expected.effort}/${expected.sandbox}`);
  }
  // Decoded developer-instruction binding.
  if (rollout.developer_instructions_decoded_sha256 !== expected.devHash) {
    return fail('ROLE_INSTRUCTION_UNBOUND', 'decoded developer-instruction hash mismatch');
  }
  // Task packet binding.
  if (rollout.task_packet_sha256 !== expected.taskHash) {
    return fail('TASK_PACKET_MISMATCH', 'task packet hash mismatch');
  }
  // Non-recursion.
  const counts = tally(rollout.events);
  if (counts.collaboration_tool_calls > 0) return fail('NON_RECURSION_FAIL', 'collaboration tool call present');
  if (nestedThreadCount(rollout.events, threadId) > 0) return fail('DESCENDANT_FAIL', 'nested child thread detected');
  // Git boundary (robust snapshot before/after).
  if (snapshotBefore !== snapshotAfter) return fail('GIT_DRIFT', 'working-tree snapshot changed');

  return {
    verdict: 'PASS',
    result_class: 'OK',
    thread_id: threadId,
    shell_tool_calls: counts.shell_tool_calls,
    collaboration_tool_calls: counts.collaboration_tool_calls,
    changed_paths: [],
  };

  function fail(result_class, reason) {
    return { verdict: 'FAIL', result_class, reason, changed_paths: [] };
  }
}

module.exports = { runWorker, sha256, MAX_STDOUT_BYTES };
