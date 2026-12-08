#!/usr/bin/env node
'use strict';

// K5 `rubric-judge` CLI (contract: tests/contract/rubric-judge.json). Never
// calls a model: the judge is a subagent of the orchestrator that reads only
// the packet JDIR and writes <key>/verdict.json.
//
//   node scripts/live/judge-run.js --prepare --set SET --judge JDIR
//        prepares the blind packet JDIR (outside SET) and SET/judge-meta.json
//   node scripts/live/judge-run.js --verdict --set SET --pieces K1,K3,...
//        checks the verdicts and appends the rubric lines to SET/results.jsonl;
//        the gate is the items owned by --pieces (this piece and the merged
//        ones, #107 D18-D19), a «нет» of any other item is an observation
//
// Errors: exit code 1, "JUDGE_*: message" on stderr ("LIVE_*: ..." for an
// error of the K4 lib, such as a bad scenario file).

const path = require('path');
const { LiveError } = require('./lib');
const judge = require('./judge');

const MODES = ['--prepare', '--verdict'];
const VALUES = ['--set', '--judge', '--pieces'];

function fail(code, message) { throw new LiveError(code, message); }

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (!MODES.includes(flag) && !VALUES.includes(flag)) fail('JUDGE_BAD_ARGS', `unknown argument ${JSON.stringify(flag)}`);
    if (Object.prototype.hasOwnProperty.call(opts, flag)) fail('JUDGE_BAD_ARGS', `${flag} given twice`);
    if (MODES.includes(flag)) { opts[flag] = true; continue; }
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) fail('JUDGE_BAD_ARGS', `${flag} needs a value`);
    opts[flag] = value;
    i++;
  }
  return opts;
}

function main(argv) {
  const opts = parseArgs(argv);
  if (Boolean(opts['--prepare']) === Boolean(opts['--verdict'])) fail('JUDGE_BAD_ARGS', 'give exactly one of --prepare, --verdict');
  if (!opts['--set']) fail('JUDGE_BAD_ARGS', '--set SET is required');
  const set = path.resolve(opts['--set']);
  if (opts['--prepare']) {
    if (!opts['--judge']) fail('JUDGE_BAD_ARGS', '--prepare needs --judge JDIR');
    // The judge grades every item; the gate set stays out of the packet (D18).
    if (opts['--pieces'] !== undefined) fail('JUDGE_BAD_ARGS', '--prepare takes no --pieces (the judge grades every item)');
    const jmeta = judge.prepareJudge({ set, judge: path.resolve(opts['--judge']) });
    console.log(`judge packet: ${jmeta.judge} (${jmeta.tasks.length} tasks, repeats ${jmeta.repeats})`);
    console.log(`  judge instructions: ${path.join(jmeta.judge, 'judge-task.md')}; one judge call per key, it writes <key>/verdict.json`);
    console.log(`  key map: ${path.join(set, 'judge-meta.json')} (not for the judge)`);
    return 0;
  }
  if (opts['--judge'] !== undefined) fail('JUDGE_BAD_ARGS', '--verdict takes only --set and --pieces (JDIR is in judge-meta.json)');
  if (opts['--pieces'] === undefined) fail('JUDGE_BAD_ARGS', '--verdict needs --pieces K…[,K…] (this piece and the merged ones)');
  const records = judge.judgeVerdict({ set, pieces: opts['--pieces'].split(',') });
  for (const r of records) {
    if (r.rubric) {
      console.log(`${r.rubric.verdict.padEnd(5)} ${r.id} r${r.rep}${r.rubric.failed.length ? ` failed: ${r.rubric.failed.join(', ')}` : ''}`);
      for (const o of r.rubric.observations) console.log(`  наблюдение: ${o.id}, ${o.owner}`);
    } else console.log(`${r.rubric_repeats.verdict.padEnd(5)} ${r.id} (${r.rubric_repeats.passes}/${r.rubric_repeats.of} answers)`);
  }
  console.log(`results: ${path.join(set, 'results.jsonl')}`);
  return 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  const message = error && error.message ? error.message : String(error);
  console.error(error instanceof LiveError ? message : `JUDGE_ERROR: ${message}`);
  process.exitCode = 1;
}
