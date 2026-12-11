#!/usr/bin/env node
'use strict';

// [INT-49] (#176) — prove that the contract on the host question tool bites.
// SKILL.md NEEDS REVISION says to ask the forks «via the host's question tool if any,
// else as text». Before 1.77.4 it named text only, and grok.com asked in plain text
// although it offers ask_user_question. Each mutation below damages that sentence in
// one way; scripts/test-contracts.js must then fail with the named tag.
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
const CONTRACTS = 'scripts/test-contracts.js';
const RULE = "Ask concrete A/B forks with a free-text escape via the host's question tool if any, else as text.";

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

const M = [
  { name: 'the rule goes back to text only (the 1.77.1 sentence)', tag: 'INT-49b',
    fn: (d) => edit(d, RULE, 'Phrase questions as concrete A/B forks with a free-text escape when the options may not fit.') },
  { name: 'the host question tool is dropped', tag: 'INT-49b',
    fn: (d) => edit(d, "via the host's question tool if any, ", '') },
  { name: 'the text fallback is dropped (the tool becomes mandatory)', tag: 'INT-49b',
    fn: (d) => edit(d, "if any, else as text.", '.') },
  { name: '«if any» is dropped (a host without the tool has no way to ask)', tag: 'INT-49b',
    fn: (d) => edit(d, "question tool if any, else", 'question tool, else') },
  { name: 'the free-text escape is dropped', tag: 'INT-49b',
    fn: (d) => edit(d, 'with a free-text escape via', 'via') },
  { name: 'the rule moves out of the NEEDS REVISION line', tag: 'INT-49b',
    fn: (d) => { edit(d, ` ${RULE}`, ''); edit(d, '## Reference Files', `${RULE}\n\n## Reference Files`); } },
  { name: 'the NEEDS REVISION line is renamed', tag: 'INT-49a',
    fn: (d) => edit(d, '- **NEEDS REVISION** →', '- **REVISE** →') },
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

let failed = 0;
for (const r of results) {
  if (r.pass) console.log(`PASS ${r.name}`);
  else { failed++; console.error(`FAIL ${r.name}: ${r.why}`); }
}
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
