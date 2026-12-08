#!/usr/bin/env node
'use strict';

// v1.51.0 — prove that every acceptance test written for the 2026-09-06 review
// actually bites.
//
// RC-0, the cause behind all seven: the gate proves that somebody thought to
// check, never that the check would notice. F08 and F10 were both green gates
// over real defects, and v1.42–v1.45 record the same lesson three times over.
// So each test that shipped this wave is put back in front of the defect it was
// written for: the fix is reverted in a throwaway copy of the repository and the
// named test must fail there, printing its own [Fnn][RC-n] tag.
//
// Unlike v142/v143, this harness never touches the working tree. Each mutation
// gets its own copy of the tracked files under os.tmpdir(), made into a real git
// repository (scripts/test-release-tooling.js seeds its fixtures from
// `git ls-files` of the tree it runs in, so a bare directory would not do), and
// the test runs there.
//
// A mutation whose anchor cannot be found is a FAILURE of this harness, never a
// skip: v1.42 shipped 29/31 with two anchors quietly unmatchable, and the count
// was the only thing that said so.
//
// A mutation reverts one defect, so only the one test written for it has to be
// run. Where the test file supports it (scripts/test-release-tooling.js, whose
// every case builds real git repositories) the mutation run is narrowed with
// --only <test id>; running its other seven tests to observe one is what pushed
// strict-safe (windows-2025) past its 10-minute CI budget. Nothing is skipped:
// each test carries its own controls, the unmutated control below still runs the
// whole file, and a run that did not honour --only is a harness failure here.
//
// One matrix, two harnesses. Every row of
// tests/traceability/review-2026-09-06.json declares the harness that proves its
// mutation; this one runs the rows that say "v151" and the wave-D rows that say
// "v152" are proven by scripts/w1-harness/v152-prove-decision-tests-bite.js.
// That delegation is stated and counted below, never silent: a row belonging to
// neither harness, or a delegated row that names no case over there, fails here.
//
//   node scripts/w1-harness/v151-prove-review-tests-bite.js [--jobs N]

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
// The same git resolution every release script uses: PROMPT_MASTER_SAFE_GIT when
// the strict gate has pinned an absolute executable, plain `git` otherwise. The
// gate hands its children a PATH that is not the caller's.
const { gitExecutable } = require('../lib/release-state');
const { EXPECTED_ROOT, validateRuntimeInventory } = require('../validate-runtime-inventory');

const ROOT = path.resolve(__dirname, '..', '..');
const MATRIX = 'tests/traceability/review-2026-09-06.json';
const VERSION_FILE = 'plugins/prompt-master/.claude-plugin/plugin.json';
const RUN_TIMEOUT_MS = 300000;
// One worker per core, at most 6. The earlier `cores - 2` gave 2 workers on the
// 4-core CI runners, where the K4 prover already runs 4.
const DEFAULT_JOBS = Math.max(2, Math.min(6, typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length));

const TMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-v151-bite-'));

function rmrf(target) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      fs.rmSync(target, { recursive: true, force: true, maxRetries: 5 });
      return true;
    } catch {
      // Windows holds handles open for a moment after a child exits.
    }
  }
  return false;
}

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) {
  process.on(signal, () => {
    rmrf(TMP_ROOT);
    console.error(`\n${signal} received — temporary copies removed`);
    process.exit(130);
  });
}

// ---------------------------------------------------------------------------
// building a throwaway copy of the repository
// ---------------------------------------------------------------------------

function git(cwd, args, options = {}) {
  return spawnSync(gitExecutable(), ['-C', cwd, ...args], {
    encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024, ...options,
  });
}

function mustGit(cwd, args) {
  const result = git(cwd, args);
  if (result.error || result.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed in ${cwd}: ${(result.stderr || result.error?.message || '').trim()}`);
  }
  return result;
}

let trackedCache = null;
function trackedFiles() {
  if (trackedCache) return trackedCache;
  const listed = mustGit(ROOT, ['ls-files', '-z']).stdout.split('\0').filter(Boolean);
  if (listed.length < 50) throw new Error(`refusing to copy from only ${listed.length} tracked files`);
  const runtime = validateRuntimeInventory();
  if (!runtime.ok) throw new Error(`cannot copy an invalid runtime: ${runtime.errors.join(' | ')}`);
  trackedCache = [...new Set([...listed, ...runtime.files.map((rel) => `${EXPECTED_ROOT}/${rel}`)])];
  return trackedCache;
}

function makeCopy(name) {
  const dest = path.join(TMP_ROOT, name);
  fs.mkdirSync(dest, { recursive: true });
  for (const rel of trackedFiles()) {
    const src = path.join(ROOT, rel);
    if (!fs.existsSync(src)) continue; // deleted in the working tree
    const target = path.join(dest, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(src, target);
  }
  mustGit(dest, ['init', '--quiet', '-b', 'main']);
  mustGit(dest, ['config', 'user.email', 'harness@prompt-master.invalid']);
  mustGit(dest, ['config', 'user.name', 'v151 harness']);
  mustGit(dest, ['config', 'commit.gpgsign', 'false']);
  mustGit(dest, ['config', 'tag.gpgSign', 'false']);
  // Scoped to this throwaway copy: the repository's own rule against `git add -A`
  // is about the real checkout, which carries untracked working notes.
  mustGit(dest, ['add', '--force', '.']);
  mustGit(dest, ['commit', '--quiet', '--no-gpg-sign', '-m', 'copy: tracked files of the checkout under test']);
  return dest;
}

// ---------------------------------------------------------------------------
// applying one mutation
// ---------------------------------------------------------------------------

function occurrences(haystack, needle) {
  let count = 0;
  let at = haystack.indexOf(needle);
  while (at !== -1) {
    count++;
    at = haystack.indexOf(needle, at + needle.length);
  }
  return count;
}

function applyAnchor(root, anchor) {
  const target = path.join(root, anchor.file);
  if (!fs.existsSync(target)) throw new Error(`mutation target does not exist: ${anchor.file}`);
  const original = fs.readFileSync(target, 'utf8');
  const found = occurrences(original, anchor.find);
  if (found !== 1) {
    throw new Error(`anchor must match ${anchor.file} exactly once, matched ${found}: ${JSON.stringify(anchor.find.slice(0, 90))}`);
  }
  fs.writeFileSync(target, original.replace(anchor.find, anchor.replace));
}

function applyMutation(root, mutation) {
  const anchors = mutation.anchors || (mutation.anchor ? [mutation.anchor] : []);
  if (anchors.length) {
    for (const anchor of anchors) applyAnchor(root, anchor);
    return;
  }
  switch (mutation.kind) {
    case 'remove-claim': {
      const target = path.join(root, mutation.file);
      if (!fs.existsSync(target)) throw new Error(`mutation target does not exist: ${mutation.file}`);
      const shard = JSON.parse(fs.readFileSync(target, 'utf8').replace(/^﻿/, ''));
      const record = (shard.records || []).find((candidate) => candidate.id === mutation.record);
      if (!record) throw new Error(`${mutation.file} holds no record ${mutation.record}`);
      const before = (record.claims || []).length;
      record.claims = (record.claims || []).filter((claim) => claim.key !== mutation.key);
      if (record.claims.length === before) {
        throw new Error(`${mutation.record} carries no claim ${mutation.key}: nothing was mutated`);
      }
      fs.writeFileSync(target, `${JSON.stringify(shard, null, 2)}\n`);
      return;
    }
    case 'create-file': {
      const target = path.join(root, mutation.path);
      if (fs.existsSync(target)) throw new Error(`create-file target already exists: ${mutation.path}`);
      const version = JSON.parse(fs.readFileSync(path.join(root, VERSION_FILE), 'utf8')).version;
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, mutation.content.split('{{VERSION}}').join(version));
      return;
    }
    case 'delete-file': {
      const target = path.join(root, mutation.path);
      if (!fs.existsSync(target)) throw new Error(`delete-file target does not exist: ${mutation.path}`);
      fs.rmSync(target);
      return;
    }
    default:
      throw new Error(`unknown mutation kind: ${JSON.stringify(mutation.kind)}`);
  }
}

// ---------------------------------------------------------------------------
// running one test file in a copy
// ---------------------------------------------------------------------------

// Test files whose runner accepts `--only <test id>`. Everything else (registry,
// loader, lint) costs seconds and keeps running whole.
const ONLY_CAPABLE = new Set(['scripts/test-release-tooling.js']);

// The line scripts/test-release-tooling.js prints when it honours a selection.
// The harness reads it back so an ignored flag — an older copy of the file, a
// typo in the id — is a loud failure instead of a slow, silent whole-file run.
function selectionEcho(testId) {
  return `selection: --only ${testId}`;
}

function runTest(cwd, testFile, args = []) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [testFile, ...args], {
      cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, GITHUB_ACTIONS: '' },
    });
    let output = '';
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, RUN_TIMEOUT_MS);
    child.stdout.on('data', (chunk) => { output += chunk; });
    child.stderr.on('data', (chunk) => { output += chunk; });
    child.on('error', (error) => {
      clearTimeout(timer);
      resolve({ status: null, output: `${output}\nspawn error: ${error.message}`, timedOut });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ status: code, output, timedOut });
    });
  });
}

// ---------------------------------------------------------------------------
// cases
// ---------------------------------------------------------------------------

const matrix = JSON.parse(fs.readFileSync(path.join(ROOT, MATRIX), 'utf8'));
const live = matrix.entries.filter((entry) => entry.status !== 'pending');

// The rows this harness owns, and the rows it hands to v152. Skipping a row
// because it belongs to the other harness is only honest if the handover is
// counted and the other harness really carries it, so both are checked here.
const V152 = 'scripts/w1-harness/v152-prove-decision-tests-bite.js';
const mine = live.filter((entry) => entry.harness === 'v151');
const delegated = live.filter((entry) => entry.harness === 'v152');
const orphans = live.filter((entry) => entry.harness !== 'v151' && entry.harness !== 'v152');
const delegationProblems = [];
if (orphans.length) {
  delegationProblems.push(`${orphans.map((entry) => entry.test_id).join(', ')} declare no known harness: nothing proves them`);
}
if (mine.length + delegated.length !== live.length) {
  delegationProblems.push(`${live.length} live row(s) but ${mine.length} mine + ${delegated.length} delegated`);
}
if (delegated.length && !fs.existsSync(path.join(ROOT, V152))) {
  delegationProblems.push(`${delegated.length} row(s) are delegated to ${V152}, which does not exist`);
}
for (const entry of delegated) {
  const named = (entry.mutation && entry.mutation.cases) || [];
  if (!named.length) delegationProblems.push(`${entry.test_id} is delegated to v152 but names no case there`);
}
const delegatedCases = delegated.reduce((total, entry) => total + ((entry.mutation && entry.mutation.cases) || []).length, 0);

if (mine.length === 0) {
  console.error(`${MATRIX} lists no live v151 test: there is nothing to prove`);
  process.exit(1);
}

const testFiles = [...new Set(mine.map((entry) => entry.file))].sort();

const cases = [];
for (const entry of mine) {
  cases.push({
    label: `${entry.test_id} ${entry.assertion_tag}`,
    kind: 'mutation',
    entry,
  });
}
for (const file of testFiles) {
  cases.push({ label: `control ${file}`, kind: 'control', file });
}
// The slow ones first: they set the wall clock, and a pool that starts them last
// idles at the end waiting for one. Since mutations of
// scripts/test-release-tooling.js run a single test, the case that still runs
// every one of them — its unmutated control — is now the slowest of all.
const SLOW = 'scripts/test-release-tooling.js';
const fileOf = (item) => (item.kind === 'control' ? item.file : item.entry.file);
const weightOf = (item) => (fileOf(item) === SLOW ? (item.kind === 'control' ? 2 : 1) : 0);
cases.sort((a, b) => weightOf(b) - weightOf(a));

async function runCase(item, index) {
  const started = Date.now();
  const dir = `case-${String(index).padStart(2, '0')}`;
  let root = null;
  try {
    root = makeCopy(dir);
    if (item.kind === 'control') {
      const result = await runTest(root, item.file);
      const seconds = ((Date.now() - started) / 1000).toFixed(1);
      if (result.status === 0) {
        return { ok: true, line: `OK          ${item.label} passes unmutated (${seconds}s)` };
      }
      return {
        ok: false,
        line: `BROKEN      ${item.label} does not pass on an unmutated copy (exit ${result.status}, ${seconds}s)`,
        detail: tailOf(result.output),
      };
    }

    const { entry } = item;
    applyMutation(root, entry.mutation);
    const selects = ONLY_CAPABLE.has(entry.file);
    const result = await runTest(root, entry.file, selects ? ['--only', entry.test_id] : []);
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    const marker = entry.failure_marker || entry.assertion_tag;
    const failedAsRequired = result.status !== 0 && result.status !== null;
    const named = result.output.includes(marker);
    // An ignored --only would still run the right test, but it would run seven
    // others with it and quietly cost the budget this flag exists to save.
    if (selects && !result.output.includes(selectionEcho(entry.test_id))) {
      return {
        ok: false,
        line: `HARNESS     ${item.label} (${seconds}s): ${entry.file} did not echo ${JSON.stringify(selectionEcho(entry.test_id))}, so --only was not honoured`,
        detail: tailOf(result.output),
      };
    }
    if (failedAsRequired && named) {
      return { ok: true, line: `BITES       ${item.label} ${entry.mutation.description} (${seconds}s)` };
    }
    const why = [];
    if (result.timedOut) why.push(`the test timed out after ${RUN_TIMEOUT_MS}ms`);
    if (!failedAsRequired) why.push(`the test exited ${result.status} — the reverted defect went unnoticed`);
    if (!named) why.push(`the output never printed ${JSON.stringify(marker)}, so a failure would not name the finding`);
    return {
      ok: false,
      line: `DID NOT BITE ${item.label} (${seconds}s): ${why.join('; ')}`,
      detail: tailOf(result.output),
    };
  } catch (error) {
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    // An unfound anchor lands here, and it is a harness failure by design.
    return { ok: false, line: `HARNESS     ${item.label} (${seconds}s): ${error.message}` };
  } finally {
    if (root) rmrf(root);
  }
}

function tailOf(output) {
  const lines = String(output).split(/\r?\n/).filter(Boolean);
  const interesting = lines.filter((line) => /^(FAIL|ERROR|BROKEN|error:)/i.test(line));
  return (interesting.length ? interesting : lines).slice(-6).map((line) => `    ${line}`).join('\n');
}

async function main() {
  const argv = process.argv.slice(2);
  let jobs = DEFAULT_JOBS;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--jobs') jobs = Math.max(1, Number(argv[++i]) || DEFAULT_JOBS);
    else if (argv[i].startsWith('--jobs=')) jobs = Math.max(1, Number(argv[i].slice(7)) || DEFAULT_JOBS);
  }
  const narrowed = mine.filter((entry) => ONLY_CAPABLE.has(entry.file)).length;
  console.log(`v151 mutation harness: ${mine.length} mutation(s) + ${testFiles.length} control(s), jobs=${jobs}`);
  console.log(`delegated to v152: ${delegated.length} entries (${delegatedCases} case(s) in ${V152})`);
  for (const problem of delegationProblems) console.log(`DELEGATION  ${problem}`);
  console.log(`${narrowed} mutation(s) run one test via --only; every control runs its file whole`);
  console.log(`matrix: ${MATRIX}`);
  console.log(`temporary root: ${TMP_ROOT}\n`);

  const started = Date.now();
  const results = new Array(cases.length);
  let next = 0;
  async function worker() {
    for (;;) {
      const index = next++;
      if (index >= cases.length) return;
      results[index] = await runCase(cases[index], index);
      console.log(results[index].line);
      if (results[index].detail) console.log(results[index].detail);
    }
  }
  await Promise.all(Array.from({ length: Math.min(jobs, cases.length) }, () => worker()));

  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  const bit = results.filter((result) => result.ok).length;
  console.log('');
  if (delegationProblems.length) {
    console.error(`FAILED: ${delegationProblems.length} delegation problem(s); ${bit}/${cases.length} case(s) held (${seconds}s)`);
    for (const problem of delegationProblems) console.error(`    ${problem}`);
    return 1;
  }
  if (bit === cases.length) {
    console.log(`OK: ${bit}/${cases.length} review-test mutations bite, ${delegated.length} entries proven by v152 (${seconds}s)`);
    return 0;
  }
  console.error(`FAILED: ${cases.length - bit}/${cases.length} case(s) did not hold (${seconds}s)`);
  return 1;
}

main()
  .then((code) => { process.exitCode = code; })
  .catch((error) => {
    console.error(`HARNESS ${error.stack || error.message}`);
    process.exitCode = 1;
  })
  .finally(() => {
    if (!rmrf(TMP_ROOT)) console.error(`WARN: could not fully remove ${TMP_ROOT}`);
  });
