#!/usr/bin/env node
'use strict';

// v1.38 W1 Codex-Exec harness — tool-event extractor (classification core).
//
// Fixes HSM-001-TOOLS: HARNESS-SMOKE-001 counted only `function_call` events
// and missed the real shell execution represented as `custom_tool_call` named
// `exec`, so it falsely reported zero tool calls even though the command ran.
//
// Classification rules (plan T1):
//   - messages and reasoning are NOT tool calls;
//   - function_call, custom_tool_call, and local-shell events are classified;
//   - a custom_tool_call named `exec` counts as exactly one shell tool call;
//   - only collaboration/spawn names count as collaboration calls;
//   - child sessions are detected from parent-thread metadata, not worker claims.
//
// Pure, offline, deterministic. No model, network, or credential.

const SHELL_NAMES = new Set(['exec', 'shell', 'local_shell', 'container.exec', 'bash']);
const COLLAB_NAMES = new Set([
  'spawn_agent', 'create_agent', 'send_to_agent', 'wait_for_agents',
  'list_agents', 'submit_result', 'send_to_parent', 'collaboration',
]);

// Returns 'shell' | 'collaboration' | 'other_tool' | 'ignore'.
function classifyToolEvent(event) {
  if (!event || typeof event !== 'object') return 'ignore';
  const type = event.type || '';
  if (type === 'message' || type === 'reasoning' || type === 'assistant' || type === 'user') {
    return 'ignore';
  }
  const name = (event.name || event.tool_name || '').toLowerCase();
  if (type === 'local_shell_call') return 'shell';
  if (type === 'function_call' || type === 'custom_tool_call' ||
      type === 'custom_tool_call_exec' || type === 'tool_call') {
    if (COLLAB_NAMES.has(name)) return 'collaboration';
    if (SHELL_NAMES.has(name)) return 'shell';
    return 'other_tool';
  }
  return 'ignore';
}

function tally(events) {
  const t = { shell_tool_calls: 0, collaboration_tool_calls: 0, other_tool_calls: 0 };
  for (const e of events || []) {
    const c = classifyToolEvent(e);
    if (c === 'shell') t.shell_tool_calls += 1;
    else if (c === 'collaboration') t.collaboration_tool_calls += 1;
    else if (c === 'other_tool') t.other_tool_calls += 1;
  }
  return t;
}

// Detect nested child threads from parent-thread metadata, independent of any
// worker self-report.
function nestedThreadCount(events, rootThreadId) {
  let n = 0;
  for (const e of events || []) {
    const parent = e && (e.parent_thread_id || e.parent_id);
    const child = e && (e.thread_id || e.child_thread_id);
    if (parent && rootThreadId && parent === rootThreadId && child && child !== rootThreadId) n += 1;
  }
  return n;
}

function selftest() {
  const cases = [
    { name: 'HSM-001 custom_tool_call exec = 1 shell', events: [
      { type: 'reasoning' },
      { type: 'custom_tool_call', name: 'exec' },
      { type: 'message' },
    ], expect: { shell: 1, collab: 0 } },
    { name: 'function_call shell', events: [{ type: 'function_call', name: 'shell' }], expect: { shell: 1, collab: 0 } },
    { name: 'messages/reasoning ignored', events: [{ type: 'message' }, { type: 'reasoning' }, { type: 'user' }], expect: { shell: 0, collab: 0 } },
    { name: 'spawn = collaboration', events: [{ type: 'function_call', name: 'spawn_agent' }], expect: { shell: 0, collab: 1 } },
    { name: 'local_shell_call = shell', events: [{ type: 'local_shell_call' }], expect: { shell: 1, collab: 0 } },
    { name: 'mixed', events: [
      { type: 'custom_tool_call', name: 'exec' },
      { type: 'function_call', name: 'exec' },
      { type: 'function_call', name: 'send_to_agent' },
      { type: 'reasoning' },
    ], expect: { shell: 2, collab: 1 } },
  ];
  let passed = 0;
  const failures = [];
  for (const c of cases) {
    const t = tally(c.events);
    const ok = t.shell_tool_calls === c.expect.shell && t.collaboration_tool_calls === c.expect.collab;
    if (ok) passed += 1;
    else failures.push(`${c.name}: got shell=${t.shell_tool_calls} collab=${t.collaboration_tool_calls}, expected shell=${c.expect.shell} collab=${c.expect.collab}`);
  }
  // Non-recursion detection
  const nested = nestedThreadCount(
    [{ parent_thread_id: 'root-1', thread_id: 'child-2' }],
    'root-1'
  );
  const nestedOk = nested === 1;
  if (!nestedOk) failures.push(`nestedThreadCount: got ${nested}, expected 1`);

  const summary = {
    gate: 'tool-event-extractor selftest',
    expected: cases.length + 1,
    passed: passed + (nestedOk ? 1 : 0),
    failed: failures.length,
  };
  console.log(JSON.stringify(summary, null, 2));
  if (failures.length) {
    console.error('\nFAILED:');
    for (const f of failures) console.error(`  ${f}`);
    process.exit(1);
  }
  console.log('\nExtractor selftest PASSED: custom_tool_call exec is counted as a shell call (HSM-001-TOOLS fixed).');
}

module.exports = { classifyToolEvent, tally, nestedThreadCount };

if (require.main === module && process.argv.includes('--selftest')) selftest();
