#!/usr/bin/env node
'use strict';

// K2b (issue #50) — prove that the label-form guard in
// scripts/test-prompt-numbers.js bites.
//
// The K2 library was fixed form by form twice in one PR while the class stayed
// open: 51 of 69 forms of the same label passed as ok:true. A guard that has
// never been seen failing is a claim, not a check. This harness copies the
// self-test, the library and its fixtures into an OS temp directory (it never
// writes inside the repository), mutates the copied library, runs the copied
// self-test and requires it to fail with a "K2b" check. The self-test resolves
// the library and fixtures from its own __dirname, so the copy reads the copy.
//
// The library marks each mutation site (contract in the header of
// scripts/test-prompt-numbers.js, "Mutation proof"):
//   // <K2b:NAME> … // </K2b:NAME>
// A marker pair that is missing or not unique is a FAILURE, never a skip.
// The unmutated copy must pass first, otherwise nothing below means anything.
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

// The positional regex of b0e7761 (main before K2b), self-contained: the
// "return the old LABEL_RE" mutant. It knows no unknown labels and no
// normalisation, exactly like the code issue #50 was filed against.
const OLD_MATCH_LABEL = String.raw`function matchLabel(line) {
  const names = ['Data and charts', 'Data', 'Sections', 'Role', 'Audience', 'Goal / outcome', 'Key message',
    'Delivery', 'Narrative', 'Card count', 'Target slides', 'Tone', 'Text density', 'Visuals', 'Layout',
    'Exclusions', 'Language', 'Closing', 'Assumed settings', 'Recommended setup'];
  const aliases = new Map([...names.map((n) => [n.toLowerCase(), n]), ['данные', 'Data'], ['разделы', 'Sections']]);
  const esc = (s) => s.replace(/[.*+?^$(){}|[\]\\/]/g, '\\$&');
  const gear = '(?:\\u2699\\uFE0F?[ \\t]*)?';
  const re = new RegExp(
    '^ {0,3}(#{1,6}[ \\t]+)?' + gear + '(\\*\\*)?[ \\t]*' + gear +
    '(' + [...aliases.keys()].sort((a, b) => b.length - a.length).map(esc).join('|') + ')' +
    '[ \\t]*(?:\\([^)\\n]*\\))?[ \\t]*(\\*\\*)?[ \\t]*(?:\\([^)\\n]*\\))?[ \\t]*(:)?(.*)$',
    'iu'
  );
  const m = re.exec(line);
  if (!m) return null;
  const [, heading, boldOpen, written, boldClose, colon, rest] = m;
  const name = aliases.get(written.toLowerCase());
  if (colon) return { name, rest };
  if (rest.trim() !== '') return null;
  if (heading || (boldOpen && boldClose)) return { name, rest };
  return null;
}`;

const MUTATIONS = [
  {
    id: 'M1',
    name: 'emphasis is no longer stripped before the name is compared',
    marker: 'strip-emphasis',
    replace: '',
    expect: ['FAIL K2b gen'],
  },
  {
    id: 'M2',
    name: 'list-marker prefixes ("- ", "* ", "1. ") are no longer stripped',
    marker: 'strip-list-prefix',
    replace: '',
    expect: ['FAIL K2b gen'],
  },
  {
    id: 'M3',
    name: 'an unknown label-shaped line no longer raises unknown-label (open on skip again)',
    marker: 'unknown-label',
    replace: '',
    expect: ['FAIL K2b unknown-label'],
  },
  {
    id: 'M4',
    name: 'matchLabel goes back to the positional LABEL_RE of b0e7761',
    marker: 'match-label',
    replace: OLD_MATCH_LABEL,
    expect: ['FAIL K2b gen', 'FAIL K2b unknown-label'],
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
  const open = `// <K2b:${marker}>`;
  const close = `// </K2b:${marker}>`;
  const starts = source.split(open).length - 1;
  const ends = source.split(close).length - 1;
  if (starts !== 1 || ends !== 1) {
    throw new Error(`marker pair ${open} … ${close} must occur exactly once in ${LIB} (found ${starts}/${ends})`);
  }
  const a = source.indexOf(open) + open.length;
  const b = source.indexOf(close);
  if (b < a) throw new Error(`${close} stands before ${open}`);
  return `${source.slice(0, a)}\n${replacement}\n${source.slice(b)}`;
}

function runTest(dir) {
  const r = spawnSync(process.execPath, [path.join(dir, TEST)], { cwd: dir, encoding: 'utf8', timeout: 120000 });
  return { status: r.status, output: `${r.stdout || ''}${r.stderr || ''}`, error: r.error };
}

let failures = 0;
const fail = (msg) => { failures++; console.error(`FAIL ${msg}`); };

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'k2b-bites-'));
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
  console.error(`\n${failures} K2b mutation check(s) failed`);
  process.exit(1);
}
console.log(`OK: all ${MUTATIONS.length} K2b mutants turn scripts/test-prompt-numbers.js red`);
