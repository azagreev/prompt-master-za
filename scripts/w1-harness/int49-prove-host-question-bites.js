#!/usr/bin/env node
'use strict';

// [INT-49] (#176) — prove that the contract on the host question tool bites.
// SKILL.md NEEDS REVISION says to ask the forks «via the host's question tool if any,
// else as text». Before 1.77.4 it named text only, and grok.com asked in plain text
// although it offers ask_user_question. Each mutation below damages that sentence in
// one way; scripts/test-contracts.js must then fail with the named tag. Every check
// INT-49a..d has a mutation; the prover fails if one has none (META).
// [INT-52] (#192) — the same subject in other files: a sentence elsewhere in the skill
// that says how a question is delivered, puts a number on questions, or names the
// host question tool must fail.
//
// It never writes inside the repository: one sandbox copy, restored after each mutation.
// Offline: no network, no model calls, no Claude CLI.
//   node scripts/w1-harness/int49-prove-host-question-bites.js

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { createSandbox } = require('./lib/sandbox');

const ROOT = path.resolve(__dirname, '..', '..');
const SKILL_MD = 'plugins/prompt-master/skills/prompt-master/SKILL.md';
const INTENT_MD = 'plugins/prompt-master/skills/prompt-master/references/intent.md';
const AGENTIC_MD = 'plugins/prompt-master/skills/prompt-master/references/agentic.md';
const CONTRACTS = 'scripts/test-contracts.js';
const RULE = "Ask concrete A/B forks with a free-text escape via the host's question tool if any, else as text.";

const results = [];
const ok = (name) => results.push({ name, pass: true });
const bad = (name, why) => results.push({ name, pass: false, why });

function edit(dir, from, to, rel = SKILL_MD) {
  const file = path.join(dir, rel);
  const text = fs.readFileSync(file, 'utf8');
  if (text.split(from).length !== 2) throw new Error(`"${from.slice(0, 60)}" is not in ${path.basename(rel)} exactly once`);
  fs.writeFileSync(file, text.replace(from, to));
}

function run(dir) {
  const r = spawnSync(process.execPath, [CONTRACTS], { cwd: dir, encoding: 'utf8' });
  return { code: r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
}

// At most 3 mutations per check (docs/PROCESS.md section 3).
const M = [
  { name: 'a decoy NEEDS REVISION line before the real one', tag: 'INT-49a',
    fn: (d) => edit(d, '- **NEEDS REVISION** →', '- **NEEDS REVISION** → ask everything in text.\n- **NEEDS REVISION** →') },
  { name: '«if questions are allowed» is dropped (the rule asks under no questions)', tag: 'INT-49a',
    fn: (d) => edit(d, '- **NEEDS REVISION** → if questions are allowed, take', '- **NEEDS REVISION** → take') },
  { name: 'the NEEDS REVISION line is renamed', tag: 'INT-49a',
    fn: (d) => edit(d, '- **NEEDS REVISION** →', '- **REVISE** →') },
  { name: 'the rule goes back to text only (the sentence of 1.77.3 and earlier)', tag: 'INT-49b',
    fn: (d) => edit(d, RULE, 'Phrase questions as concrete A/B forks with a free-text escape when the options may not fit.') },
  { name: 'the host question tool is dropped', tag: 'INT-49b',
    fn: (d) => edit(d, "via the host's question tool if any, ", '') },
  { name: 'a host restriction is put in front of the rule', tag: 'INT-49b',
    fn: (d) => edit(d, ` ${RULE}`, ` For Claude hosts only: ${RULE}`) },
  { name: 'the text fallback is dropped: without the tool, no question', tag: 'INT-49c',
    fn: (d) => edit(d, 'if any, else as text.', 'if any, else assume.') },
  { name: 'the text fallback is cut off after «if any»', tag: 'INT-49c',
    fn: (d) => edit(d, 'if any, else as text.', 'if any.') },
  { name: 'a second sentence overrides the rule for one host', tag: 'INT-49d',
    fn: (d) => edit(d, RULE, `${RULE} On grok.com never call ask_user_question.`) },
  { name: 'a later line sends questions to plain text', tag: 'INT-49d',
    fn: (d) => edit(d, '## Reference Files', 'Always ask clarifying questions in plain text.\n\n## Reference Files') },
  { name: 'intent.md goes back to «as A) B) lines» (the sentence of 1.80.0 and earlier, #192)', tag: 'INT-52a',
    fn: (d) => edit(d, 'Give a clarifying question concrete A/B answer options with a free-text escape, delivered as the SKILL.md NEEDS REVISION rule says;',
      'Write the answer options of a clarifying question as A) B) lines with a free-text escape;', INTENT_MD) },
  { name: 'agentic.md asks clarifying questions as a numbered list', tag: 'INT-52a',
    fn: (d) => edit(d, '## Execution Mode\n', '## Execution Mode\n\nAsk each clarifying question as a numbered list.\n', AGENTIC_MD) },
  { name: 'agentic.md sets its own question number', tag: 'INT-52b',
    fn: (d) => edit(d, '## Execution Mode\n', '## Execution Mode\n\nAsk at most two follow-up questions before the template.\n', AGENTIC_MD) },
  { name: 'intent.md forbids the host question tool (the reverse contradiction)', tag: 'INT-52c',
    fn: (d) => edit(d, '## Subtasks\n', '## Subtasks\n\nNever call the host question tool; it is unreliable.\n', INTENT_MD) },
  { name: 'intent.md sets a per-turn number', tag: 'INT-52b',
    fn: (d) => edit(d, '## Subtasks\n', '## Subtasks\n\nAsk two questions per turn.\n', INTENT_MD) },
];

// BEFORE: the contracts are green on the tree as it is.
const base = run(ROOT);
if (base.code === 0) ok('BEFORE: test-contracts.js is green on the tree');
else bad('BEFORE: test-contracts.js is green on the tree', base.out.split('\n').filter((l) => /FAIL|INT-/.test(l)).slice(0, 3).join(' | '));

const sb = createSandbox(ROOT, { prefix: 'int49-prove-sb-' });
try {
  for (const m of M) {
    try { m.fn(sb.dir); } catch (e) { bad(`MUTATE [${m.tag}] ${m.name}`, `not applied: ${e.message}`); sb.restore(); continue; }
    const r = run(sb.dir);
    if (r.code !== 0 && r.out.includes(`[${m.tag}]`)) ok(`MUTATE [${m.tag}] ${m.name}`);
    else bad(`MUTATE [${m.tag}] ${m.name}`, r.code === 0 ? 'the contracts stayed green' : 'failed without the tag');
    sb.restore();
  }
} catch (e) {
  bad('MUTATE loop: every mutation runs and the tree is restored after it', e.message);
} finally { sb.dispose(); }

const tags = new Set(M.map((m) => m.tag));
for (const t of ['INT-49a', 'INT-49b', 'INT-49c', 'INT-49d', 'INT-52a', 'INT-52b', 'INT-52c']) {
  const n = M.filter((m) => m.tag === t).length;
  if (n >= 1 && n <= 3) ok(`META [${t}] has ${n} mutation(s), within 1..3`);
  else bad(`META [${t}] has 1..3 mutations`, `has ${n}`);
}
if (tags.size !== 7) bad('META: mutations name only INT-49a..d and INT-52a..c', [...tags].join(', '));

let failed = 0;
for (const r of results) {
  if (r.pass) console.log(`PASS ${r.name}`);
  else { failed++; console.error(`FAIL ${r.name}: ${r.why}`); }
}
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
