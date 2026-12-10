#!/usr/bin/env node
// Fixture tests for plugins/prompt-master/hooks/multi-agent-detect.js.
// Tests the detector directly and checks the hook's JSON stdin/stdout contract.
// Integration checks fail closed when the child cannot be executed.
// Usage: node scripts/test-hook.js   → exit 0 all green / exit 1 on failure.

const assert = require('node:assert/strict');
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const HOOK = path.join(
  __dirname,
  '..',
  'plugins',
  'prompt-master',
  'hooks',
  'multi-agent-detect.js'
);
const SKILL_DIR = path.join(
  __dirname,
  '..',
  'plugins',
  'prompt-master',
  'skills',
  'prompt-master'
);
const { shouldFire, buildOutput } = require(HOOK);
const TIMEOUT_MS = 5000;

// The note points into references/templates.md (relative to the skill
// directory) and quotes a heading in it. If either drifts — the file moves,
// or the heading is renamed — the pointer silently rots, so pin both here
// rather than only pinning the note's own text.
let failedEarly = 0;
const NOTE_TARGET_REL = 'references/templates.md';
const NOTE_TARGET_HEADING = 'Agentic Prompt Fragments';
const noteTargetPath = path.join(SKILL_DIR, NOTE_TARGET_REL);
if (!fs.existsSync(noteTargetPath)) {
  console.error(`FAIL: note target does not exist on disk: ${noteTargetPath}`);
  failedEarly++;
} else {
  const noteTargetText = fs.readFileSync(noteTargetPath, 'utf8');
  const headingRx = new RegExp(`^#{1,6}\\s+${NOTE_TARGET_HEADING.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'm');
  if (!headingRx.test(noteTargetText)) {
    console.error(`FAIL: heading "${NOTE_TARGET_HEADING}" not found in ${NOTE_TARGET_REL}`);
    failedEarly++;
  }
}

// [prompt, shouldFire, why]
const FIXTURES = [
  // --- positives: prompt-authoring intent + multi-agent signal ---
  ['напиши промпт для оркестратора агентов', true, 'RU orchestrator'],
  ['improve my prompt for a multi-agent pipeline', true, 'EN multi-agent'],
  ['создай промпт: команда агентов для ресёрча', true, 'RU команда агентов (nominative)'],
  ['напиши промпт — создай команду агентов для ресёрча', true, 'RU команду (accusative)'],
  ['промпт для работы с командой агентов', true, 'RU командой (instrumental)'],
  ['промпт про взаимодействие команд агентов', true, 'RU команд (genitive plural)'],
  ['write a prompt for an agent swarm', true, 'EN agent swarm'],
  ['prompt for a team of agents doing research', true, 'EN team of agents'],
  ['сделай промпт: рой агентов сканирует логи', true, 'RU рой агентов'],
  ['prompt with sub-agents and fan-out', true, 'EN sub-agents'],
  ['write a prompt for Claude Managed Agents to coordinate repo analysis workers', true, 'Claude Managed Agents'],
  ['create a prompt for coordinator-workers that audit separate packages', true, 'coordinator-workers'],
  ['prompt for plan-big-execute-small with a premise worker before fan-out', true, 'plan-big-execute-small'],
  // --- negatives: must stay silent ---
  ['напиши промпт: настрой агента поддержки', false, 'наст-рой is a verb, single agent'],
  ['улучши промпт — построй агента для тикетов', false, 'пост-рой is a verb'],
  ['fix my agentic pipeline so it responds promptly', false, 'promptly is not prompt-authoring'],
  ['respond promptly to agentic workflow questions', false, 'promptly again'],
  ['напиши промпт для агента поддержки', false, 'bare агент is excluded by design'],
  ['help me write a prompt for Midjourney', false, 'no multi-agent signal'],
  ['изучи advisor docs и расскажи, что там важно', false, 'Advisor docs mention, no prompt-authoring intent'],
  ['добавь advisor tool в API клиент', false, 'Advisor API mention, no prompt-authoring intent'],
  ['read the Claude Managed Agents docs before coding', false, 'Managed Agents docs mention, no prompt-authoring intent'],
  ['add plan-big-execute-small support to the API client', false, 'plan-big-execute-small API mention, no prompt-authoring intent'],
  ['configure the user agent header for this request', false, 'no prompt-authoring intent'],
  ['our team of agents needs new laptops', false, 'agents but no prompt intent'],
  // --- regression cases added for the note-shrink pass ---
  ['I need a prompt to coordinate 5 agents', true, 'false negative today: leading "I" pronoun blocked the anchored prompt-for/to pattern'],
  ['fix the multi-agent prompt template in templates.md', false, 'false positive today: "prompt template" is a doc-editing object, not a request to author a prompt'],
  // --- wave B4 fixtures (Execution Mode / Template P follow-up) ---
  ['write a developer message for a root agent that spawns subagents', true, 'EN root-agent developer message: Template P (v1.50.0) is a developer message, so the object regex accepts it'],
  ['set multi_agent.enabled in my API client', false, 'API knob without prompt-authoring verb'],
];

let failed = failedEarly;
for (const [prompt, expected, why] of FIXTURES) {
  const fired = shouldFire(prompt);
  if (fired !== expected) {
    console.error(`FAIL: "${prompt}" — expected fire=${expected} (${why}), got fire=${fired}`);
    failed++;
  }
  if (fired) {
    const output = buildOutput();
    if (output?.hookSpecificOutput?.hookEventName !== 'UserPromptSubmit') {
      console.error(`FAIL: "${prompt}" — hook output missing UserPromptSubmit payload`);
      failed++;
    }
    const context = output?.hookSpecificOutput?.additionalContext || '';
    // The note is now a short pointer, not an inline restatement of the
    // guidance — pin the pointer contract (identity, the loader invocation,
    // the target section, the no-op opt-out) and a byte budget, instead of
    // the full guidance text that now lives only in templates.md.
    for (const [contract, pattern] of [
      ['prompt-master identity', /^prompt-master:/],
      ['agentic fragment target', new RegExp(NOTE_TARGET_HEADING)],
      ['loader invocation', /node references\/scripts\/pm-load\.js/],
      ['loader target file', new RegExp(NOTE_TARGET_REL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))],
      ['no-op opt-out', /ignore if (?:prompt-master is not in use|unused)/i],
    ]) {
      if (!pattern.test(context)) {
        console.error(`FAIL: "${prompt}" — hook context missing ${contract}`);
        failed++;
      }
    }
    const noteBytes = Buffer.byteLength(context, 'utf8');
    if (noteBytes > 400) {
      console.error(`FAIL: "${prompt}" — hook note is ${noteBytes} bytes, expected a short pointer (<=400 bytes)`);
      failed++;
    }
  }
}

const STDIN_FIXTURES = [
  ['prompt for a team of agents doing research', true, 'child positive smoke'],
  ['help me write a prompt for Midjourney', false, 'child negative smoke'],
  ['Do not write a prompt for subagents.', false, 'entire authoring request negated'],
  ['Do not, under any circumstances, write a prompt for subagents.', false, 'parenthetical does not cancel the negation'],
  ['Do not\nwrite a prompt for subagents.', false, 'line wrapping inside the negated request'],
  ['Не пиши промпт для субагентов.', false, 'negated authoring request in Russian'],
  ['Напиши промпт для одного редактора, без субагентов.', false, 'only mention of subagents is an exclusion'],
  ['Write a prompt for one editor. Do not use subagents.', false, 'later instruction excludes subagents'],
  ['Write a prompt for one editor. Subagents must not be used.', false, 'passive prohibition'],
  ["Don't write a prompt for a team of agents. Write a prompt for one editor.", false, 'requested prompt is for one editor'],
  ["Don't write a prompt for one editor. Write a prompt for a team of agents.", true, 'later sentence requests the team'],
  ['Do not write a prompt for a team of agents; write a prompt for one editor.', false, 'team belongs to the rejected prompt'],
  ['Do not write a prompt for one editor; write a prompt for a team of agents.', true, 'team belongs to the requested prompt'],
  ['Не нужен промпт для команды агентов, а нужен промпт для одного редактора.', false, 'two Russian clauses reject the team'],
  ['Не нужен промпт для одного редактора, а нужен промпт для команды агентов.', true, 'two Russian clauses request the team'],
  ['Write a prompt for a team of agents. Do not use subagents; use one editor.', false, 'later restriction overrides the requested team'],
  ['Напиши промпт для команды агентов. Субагентов не используй.', false, 'later Russian prohibition with object first'],
  ['Write a prompt for a team of agents, but do not publish it.', true, 'later restriction concerns publishing'],
  ["Don't use subagents, write a prompt for a team of agents.", true, 'separate prompt request after a prohibition'],
  ['Do not use subagents and then write a prompt for a team of agents.', true, 'sequential prompt request after a prohibition'],
  ['Do not use subagents and write a prompt for a team of agents.', true, 'conjunction introduces an explicit team prompt'],
  ['Не запускай сабагентов и напиши промпт для команды агентов.', true, 'conjunction introduces a Russian team prompt'],
  ['Напиши промпт для одного редактора. Сабагенты запрещены.', false, 'Russian spelling with a postposed ban'],
  ['Write a prompt for one editor instead of a team of agents.', false, 'team is the excluded alternative'],
  ['Write a prompt for a team of agents instead of one editor.', true, 'team is the selected alternative'],
  ['Ask the subagents to review the code directly.', false, 'direct execution without prompt authoring'],
  ['Ask the subagents to review the code. Write a prompt for one editor.', false, 'team is requested only for direct execution'],
  ['Write a prompt for one editor. Ask the subagents to review the code directly.', false, 'direct execution follows the single-editor prompt'],
  ['Write a prompt. Use subagents in that prompt.', true, 'later instruction specifies the prompt target'],
  // Fable review of PR 161: a negation that does not govern the team keeps the hint
  ['Write a prompt for an orchestrator with no more than 3 subagents.', true, 'a quantity limits the team'],
  ['Напиши промпт для оркестратора, не более трёх субагентов.', true, 'a Russian quantity limits the team'],
  ['Write a prompt for an orchestrator that does not let subagents edit files.', true, 'the negation governs another action'],
  ["Write a prompt for a team of agents and don't forget the subagents.", true, 'the negation governs forgetting'],
  ['Write a prompt for a team of agents. Subagents are not allowed to push.', true, 'a ban of one action of the team'],
  ["Write a multi-agent prompt. I don't want subagents to edit files.", true, 'a partial ban of the team'],
  ['Write a prompt for Claude Code v2.1 that uses subagents.', true, 'a version number is not a sentence end'],
  ['Write a prompt, e.g. for a coordinator with subagents.', true, 'an abbreviation is not a sentence end'],
  ['Write a prompt.\n\nIt should orchestrate subagents.', true, 'the next sentence goes on about the prompt'],
  ['Напиши промпт. В нём должны быть субагенты.', true, 'the next Russian sentence goes on about the prompt'],
  ['Напиши промпт для сабагентов.', true, 'the сабагент spelling alone is the team signal'],
  ['Write a prompt for a team of agents, do not use subagents, keep it short.', false, 'a ban resets the request for the rest of the sentence'],
  ['Write a prompt for one editor. Do not use subagents at all.', false, 'a ban with a closing adverb'],
  ['Напиши промпт для одного редактора. Не используй субагентов.', false, 'a Russian ban with the verb first'],
];

for (const [prompt, expected, why] of STDIN_FIXTURES) {
  const res = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ prompt }),
    encoding: 'utf8',
    timeout: TIMEOUT_MS,
  });
  if (res.error && res.error.code === 'ETIMEDOUT') {
    console.error(`FAIL (timeout ${TIMEOUT_MS}ms): "${prompt}" — hook must not hang`);
    failed++;
    continue;
  }
  if (res.error?.code === 'EPERM') {
    console.error(`FAIL (EPERM): "${prompt}" — child smoke check was not executed`);
    failed++;
    continue;
  }
  if (res.error) {
    console.error(`FAIL (${res.error.code || res.error.message}): "${prompt}"`);
    failed++;
    continue;
  }
  if (res.status !== 0) {
    console.error(`FAIL (exit ${res.status}): "${prompt}" — hook must always exit 0`);
    failed++;
    continue;
  }
  try {
    assert.equal(res.stderr, '', 'hook wrote to stderr');
    if (expected) {
      assert.deepEqual(JSON.parse(res.stdout), {
        hookSpecificOutput: {
          hookEventName: 'UserPromptSubmit',
          additionalContext: buildOutput().hookSpecificOutput.additionalContext,
        },
      });
    } else {
      assert.equal(res.stdout, '', 'hook must produce zero bytes of stdout');
    }
  } catch (error) {
    console.error(`FAIL: "${prompt}" (${why}) — ${error.message}`);
    failed++;
  }
}

if (failed) {
  console.error(`\n${failed} failures across ${FIXTURES.length} detector and ${STDIN_FIXTURES.length} stdin fixtures`);
  process.exit(1);
}
console.log(`OK: ${FIXTURES.length} detector and ${STDIN_FIXTURES.length} stdin fixtures passed`);
