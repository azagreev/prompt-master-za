#!/usr/bin/env node
'use strict';

// [INT-50] (#178) — prove that the contract «ask before the prompt» bites.
// SKILL.md:19 says that while you may ask, the reply is the questions only, even when a
// prompt seems expected, and that «never stall» binds only where you may not ask;
// SKILL.md:18 counts the ceiling across all turns. Without these, 1.77.4 wrote the
// prompt at once (sonnet 5/10, DeepSeek 1/10). Each mutation below damages the rule in
// one way; scripts/test-contracts.js must then fail with the named tag. Every check
// INT-50a..d has a mutation; the prover fails if one has none (META). It also
// proves [INT-51a-b]: one extra round only for forks the answers opened or
// contradicted that change target, surface, or prompt shape (owner, 2026-12-11).
//
// It never writes inside the repository: one sandbox copy, restored after each mutation.
// Offline: no network, no model calls, no Claude CLI.
//   node scripts/w1-harness/int50-prove-ask-before-prompt-bites.js

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { createSandbox } = require('./lib/sandbox');

const ROOT = path.resolve(__dirname, '..', '..');
const SKILL_MD = 'plugins/prompt-master/skills/prompt-master/SKILL.md';
const CONTRACTS = 'scripts/test-contracts.js';
const ASK = 'if questions are allowed and it is open, send only the questions, no prompt, even if expected ("write a prompt for X" waives none); else never stall';

const results = [];
const ok = (name) => results.push({ name, pass: true });
const bad = (name, why) => results.push({ name, pass: false, why });

function edit(dir, from, to) {
  const file = path.join(dir, SKILL_MD);
  const text = fs.readFileSync(file, 'utf8');
  if (text.split(from).length !== 2) throw new Error(`"${from.slice(0, 60)}" is not in SKILL.md exactly once`);
  fs.writeFileSync(file, text.replace(from, to));
}

function run(dir) {
  const r = spawnSync(process.execPath, [CONTRACTS], { cwd: dir, encoding: 'utf8' });
  return { code: r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
}

// At most 3 mutations per check (docs/PROCESS.md section 3).
const M = [
  { name: 'back to 1.77.4: «never stall» for every case, no «only the questions»', tag: 'INT-50a',
    fn: (d) => edit(d, `: ${ASK}`, ', and never stall') },
  { name: 'the condition goes back to the modal «while you may ask it» (DeepSeek read it as permission, 6/10)', tag: 'INT-50a',
    fn: (d) => edit(d, 'if questions are allowed and it is open, send', 'while you may ask it, send') },
  { name: 'a bare «write a prompt» waives the questions', tag: 'INT-50a',
    fn: (d) => edit(d, '("write a prompt for X" waives none)', '(unless the user says "write a prompt")') },
  { name: '«never stall» binds while you may ask too', tag: 'INT-50b',
    fn: (d) => edit(d, 'waives none); else never stall', 'waives none); always never stall') },
  { name: 'a second «never stall» elsewhere', tag: 'INT-50b',
    fn: (d) => edit(d, '## Reference Files', 'Never stall: when in doubt, deliver the prompt.\n\n## Reference Files') },
  { name: 'the ceiling counts one turn only', tag: 'INT-50c',
    fn: (d) => edit(d, 'at most 3 clarifying questions across all turns before', 'at most 3 clarifying questions per turn before') },
  { name: 'the extra round is dropped (the 1.77.5 ceiling)', tag: 'INT-51a',
    fn: (d) => edit(d, ', plus one round of at most 2 only for forks the answers newly opened or contradicted that change target, surface, or prompt shape; the rest are assumptions, never "anything else?".', '.') },
  { name: 'the extra round has no size and covers any fork the answers touch', tag: 'INT-51a',
    fn: (d) => edit(d, 'one round of at most 2 only for forks the answers newly opened', 'one round for any forks the answers opened') },
  { name: 'the extra round admits a catch-all question', tag: 'INT-51a',
    fn: (d) => edit(d, '; the rest are assumptions, never "anything else?".', ', or "anything else?".') },
  { name: 'a second line grants another round', tag: 'INT-51b',
    fn: (d) => edit(d, '## Reference Files', 'After the answers you may ask another round of anything still open.\n\n## Reference Files') },
  { name: 'the format fallback narrows to «if not allowed»', tag: 'INT-50c',
    fn: (d) => edit(d, 'if forbidden, capped, or unanswered, `Assumed output format', 'if not allowed, `Assumed output format') },
  { name: '«The user sees only the finished prompt» comes back', tag: 'INT-50d',
    fn: (d) => edit(d, 'and do not output your reasoning.', 'and do not output your reasoning. The user sees only the finished prompt.') },
  { name: '«Zero re-prompts needed» comes back', tag: 'INT-50d',
    fn: (d) => edit(d, 'It works on the first try.', 'It works on the first try. Zero re-prompts needed.') },
];

// BEFORE: the contracts are green on the tree as it is.
const base = run(ROOT);
if (base.code === 0) ok('BEFORE: test-contracts.js is green on the tree');
else bad('BEFORE: test-contracts.js is green on the tree', base.out.split('\n').filter((l) => /FAIL|INT-/.test(l)).slice(0, 3).join(' | '));

const sb = createSandbox(ROOT, { prefix: 'int50-prove-sb-' });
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
for (const t of ['INT-50a', 'INT-50b', 'INT-50c', 'INT-50d', 'INT-51a', 'INT-51b']) {
  const n = M.filter((m) => m.tag === t).length;
  if (n >= 1 && n <= 3) ok(`META [${t}] has ${n} mutation(s), within 1..3`);
  else bad(`META [${t}] has 1..3 mutations`, `has ${n}`);
}
if (tags.size !== 6) bad('META: mutations name only INT-50a..d and INT-51a..b', [...tags].join(', '));

let failed = 0;
for (const r of results) {
  if (r.pass) console.log(`PASS ${r.name}`);
  else { failed++; console.error(`FAIL ${r.name}: ${r.why}`); }
}
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
