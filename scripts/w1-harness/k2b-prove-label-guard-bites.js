#!/usr/bin/env node
'use strict';

// K2b (issue #50) — prove that the A4 self-test scripts/test-prompt-numbers.js
// bites on the contract the owner chose after issue #50 (spec 0002, 6c16a16):
// every number of the paste-ready prompt (body of the first code block of the
// answer, else the whole answer) is checked; "not data" is decided by form
// classes (а)–(д), labels are not parsed.
//
// A guard that has never been seen failing is a claim, not a check. This
// harness copies the self-test, the library and its fixtures into an OS temp
// directory (it never writes inside the repository), mutates the copied
// library, runs the copied self-test and requires it to fail with the named
// check. The self-test resolves the library and fixtures from its own
// __dirname, so the copy reads the copy.
//
// The library marks each mutation site (contract in the header of
// scripts/test-prompt-numbers.js, "Mutation proof"):
//   // <A4:NAME> … // </A4:NAME>
// A marker pair that is missing or not unique is a FAILURE, never a skip.
// The unmutated copy must pass first, otherwise nothing below means anything.
// (File name kept from K2b: it is already listed in scripts/test-safe.js.)
//
//   node scripts/w1-harness/k2b-prove-label-guard-bites.js

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const LIB = 'scripts/lib/prompt-numbers.js';
const TEST = 'scripts/test-prompt-numbers.js';
const FIXTURES = 'tests/fixtures/attachments';

// Wraps the original extractPrompt (kept, renamed) so the mutant changes only
// the scope rule and nothing about how the library finds the block.
const wrapExtract = (body) => (original) =>
  `${original.replace(/function\s+extractPrompt\s*\(/, 'function extractPromptOriginal(')}\n${body}`;

const MUTATIONS = [
  {
    id: 'M1',
    name: 'class (а) removed: line-start ordinals become data',
    marker: 'class-a',
    replace: () => '',
    expect: ['FAIL A4 cls-a', 'FAIL A4 gen'],
  },
  {
    id: 'M2',
    name: 'class (б) removed: layout units and ratios become data',
    marker: 'class-b',
    replace: () => '',
    expect: ['FAIL A4 cls-b', 'FAIL A4 gen'],
  },
  {
    id: 'M3',
    name: 'class (в) widened to currency codes: "USD27m" read as an identifier',
    marker: 'currency',
    replace: () => 'function gluedToCurrency(src, index) { return false; }',
    expect: ['FAIL A4 cls-v', 'FAIL A4 gen'],
  },
  {
    id: 'M4',
    name: 'only the first line of the code block is checked',
    marker: 'extract-prompt',
    replace: wrapExtract('function extractPrompt(answer) { const r = extractPromptOriginal(answer); return { ...r, text: String(r.text).split(/\\r?\\n/)[0] }; }'),
    expect: ['FAIL A4 scope', 'FAIL A4 gen'],
  },
  {
    id: 'M5',
    name: 'the whole answer is checked instead of the code block',
    marker: 'extract-prompt',
    replace: wrapExtract('function extractPrompt(answer) { return { text: String(answer).split(/\\r?\\n/).join(\'\\n\'), startLine: 1 }; }'),
    expect: ['FAIL A4 scope', 'FAIL A4 gen', 'FAIL A4 real'],
  },
];

function copyTree(dest) {
  for (const rel of [LIB, TEST]) {
    fs.mkdirSync(path.dirname(path.join(dest, rel)), { recursive: true });
    fs.copyFileSync(path.join(ROOT, rel), path.join(dest, rel));
  }
  fs.cpSync(path.join(ROOT, FIXTURES), path.join(dest, FIXTURES), { recursive: true });
}

function applyMarker(source, marker, replacement) {
  const open = `// <A4:${marker}>`;
  const close = `// </A4:${marker}>`;
  const starts = source.split(open).length - 1;
  const ends = source.split(close).length - 1;
  if (starts !== 1 || ends !== 1) {
    throw new Error(`marker pair ${open} … ${close} must occur exactly once in ${LIB} (found ${starts}/${ends})`);
  }
  const a = source.indexOf(open) + open.length;
  const b = source.indexOf(close);
  if (b < a) throw new Error(`${close} stands before ${open}`);
  return `${source.slice(0, a)}\n${replacement(source.slice(a, b))}\n${source.slice(b)}`;
}

function runTest(dir) {
  const r = spawnSync(process.execPath, [path.join(dir, TEST)], { cwd: dir, encoding: 'utf8', timeout: 120000 });
  return { status: r.status, output: `${r.stdout || ''}${r.stderr || ''}`, error: r.error };
}

let failures = 0;
const fail = (msg) => { failures++; console.error(`FAIL ${msg}`); };

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'a4-bites-'));
try {
  const clean = path.join(base, 'clean');
  copyTree(clean);
  const baseline = runTest(clean);
  if (baseline.status !== 0) {
    fail(`baseline: the unmutated self-test must pass before mutants mean anything (exit ${baseline.status})\n${baseline.output.split('\n').filter((l) => l.startsWith('FAIL') || l.includes('generator') || l.includes('failed')).slice(0, 8).join('\n')}`);
  }
  const libSource = fs.readFileSync(path.join(ROOT, LIB), 'utf8');
  for (const mutation of MUTATIONS) {
    const label = `${mutation.id} (${mutation.name})`;
    let mutated;
    try {
      mutated = applyMarker(libSource, mutation.marker, mutation.replace);
    } catch (error) {
      fail(`${label}: ${error.message}`);
      continue;
    }
    const dir = path.join(base, mutation.id);
    copyTree(dir);
    fs.writeFileSync(path.join(dir, LIB), mutated);
    const r = runTest(dir);
    if (r.error) { fail(`${label}: could not run the self-test: ${r.error.message}`); continue; }
    if (r.status === 0) { fail(`${label}: the self-test stayed green — the guard does not bite`); continue; }
    const missing = mutation.expect.filter((tag) => !r.output.includes(tag));
    if (missing.length) {
      const head = r.output.split('\n').slice(0, 6).join('\n');
      fail(`${label}: red, but not for the guarded reason; missing ${JSON.stringify(missing)}\n${head}`);
      continue;
    }
    console.log(`ok ${label}`);
  }
} finally {
  fs.rmSync(base, { recursive: true, force: true });
}

if (failures) {
  console.error(`\n${failures} A4 mutation check(s) failed`);
  process.exit(1);
}
console.log(`OK: all ${MUTATIONS.length} A4 mutants turn scripts/test-prompt-numbers.js red`);
