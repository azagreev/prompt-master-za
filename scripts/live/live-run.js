#!/usr/bin/env node
'use strict';

// K4 `live-harness` CLI: prepares a live-run SET for subagents and judges the
// answers offline; never calls a model and never starts the claude CLI
// (contract: tests/contract/live-harness.json).
//
//   node scripts/live/live-run.js --prepare --gate --set DIR
//        the live gate (#116): every input that sets the composition or the
//        strictness of the gate comes from the repository — the scenarios
//        file tests/golden/scenarios.json, every scenario of it with a rubric
//        item owned by a piece of tests/contract/gate-pieces.json, the routes
//        file scripts/live/routes.json and its norm "gate" (repeats, model, effort).
//        Any other flag with --gate is a usage error (LIVE_BAD_ARGS).
//   node scripts/live/live-run.js --prepare --set DIR --model M [--effort E]
//        [--only id,id] [--scenarios FILE] [--routes FILE] [--repeats N]
//        a reconnaissance run: never a gate, whatever the flags.
//   node scripts/live/live-run.js --verdict --set DIR
//        the first line says whether the SET is a gate («гейт формы: …») or
//        «разведка, не гейт: <what differs from the repository>» (lib.gateCheck).
//
// Defaults: scenarios = tests/golden/scenarios.json, routes = scripts/live/routes.json.
// There is no default model outside the gate mode. --effort is optional there:
// without it meta.effort is null (the harness sets no level; the environment decides). Any run without --prepare and --verdict is
// refused (the harness only prepares packets and judges answers; the
// orchestrator runs the subagents by agent-task.md), before parsing the other
// flags and reading any input, so a refused run writes nothing.
// Errors: exit code 1 (2 for the refused live mode), "LIVE_*: message" on stderr.

const fs = require('fs');
const path = require('path');
const lib = require('./lib');

const ROOT = path.resolve(__dirname, '..', '..');
const VALUE_FLAGS = new Set(['--set', '--model', '--effort', '--only', '--scenarios', '--routes', '--repeats']);
const BOOL_FLAGS = new Set(['--prepare', '--verdict', '--gate']);
// The only flags of the gate mode: the rest of its input is the repository.
const GATE_FLAGS = new Set(['--prepare', '--gate', '--set']);

function usageError(message) { throw new lib.LiveError('LIVE_BAD_ARGS', message); }

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (!VALUE_FLAGS.has(flag) && !BOOL_FLAGS.has(flag)) usageError(`unknown argument ${JSON.stringify(flag)}`);
    if (Object.prototype.hasOwnProperty.call(opts, flag)) usageError(`${flag} given twice`);
    if (BOOL_FLAGS.has(flag)) { opts[flag] = true; continue; }
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) usageError(`${flag} needs a value`);
    opts[flag] = value;
    i++;
  }
  return opts;
}

function verdict(opts) {
  const extra = Object.keys(opts).filter((k) => k !== '--verdict' && k !== '--set');
  if (extra.length) usageError(`--verdict takes only --set, got ${extra.join(' ')}`);
  const set = path.resolve(opts['--set']);
  const records = lib.verdictSet({ set });
  const meta = JSON.parse(fs.readFileSync(path.join(set, 'meta.json'), 'utf8'));
  const check = lib.gateCheck({ meta, repo: ROOT });
  console.log(check.gate ? `гейт формы: сценарии ${meta.tasks.length}, повторы ${meta.repeats}, модель ${meta.model}, effort ${meta.effort}` : `разведка, не гейт: ${check.reasons.join('; ')}`);
  for (const r of records) console.log(`${r.verdict.padEnd(11)} ${r.id} r${r.rep}`);
  console.log(`results: ${path.join(set, 'results.jsonl')}`);
  return 0;
}

function prepareGate(opts) {
  const extra = Object.keys(opts).filter((k) => !GATE_FLAGS.has(k));
  if (extra.length) usageError(`--gate takes only --set: the scenarios, routes, model, effort and repeats of the gate come from the repository, got ${extra.join(' ')}`);
  const set = path.resolve(opts['--set']);
  return report(set, lib.prepareSet({ repo: ROOT, set, gate: true }));
}

function prepare(opts) {
  if (opts['--gate']) return prepareGate(opts);
  let repeats = 3;
  if (opts['--repeats'] !== undefined) {
    if (!/^[1-9]\d*$/.test(opts['--repeats'])) usageError(`--repeats must be a positive integer, got ${opts['--repeats']}`);
    repeats = Number(opts['--repeats']);
  }
  let only;
  if (opts['--only'] !== undefined) {
    only = opts['--only'].split(',').map((s) => s.trim());
    if (only.some((id) => !id) || new Set(only).size !== only.length) usageError('--only has an empty or repeated id');
  }
  const set = path.resolve(opts['--set']);
  const meta = lib.prepareSet({
    repo: ROOT,
    scenariosFile: path.resolve(opts['--scenarios'] || path.join(ROOT, 'tests/golden/scenarios.json')),
    routesFile: path.resolve(opts['--routes'] || path.join(__dirname, 'routes.json')),
    set,
    model: opts['--model'],
    effort: opts['--effort'],
    only,
    repeats,
  });
  return report(set, meta);
}

function report(set, meta) {
  console.log(`SET ready: ${set}`);
  console.log(meta.gate ? '  mode: gate (inputs from the repository)' : '  mode: reconnaissance, not a gate (no --gate)');
  console.log(`  model ${meta.model}, effort ${meta.effort === null ? 'not set' : meta.effort}, commit ${meta.commit}${meta.dirty ? ' (dirty)' : ''}, repeats ${meta.repeats}, planned calls ${meta.planned_calls}`);
  for (const t of meta.tasks) console.log(`  ${t.id}: route ${t.route} (load ${t.load.length}, forbid ${t.forbid.length}); turns ${t.turns}; attachments ${t.attachments.join(', ') || '-'}`);
  console.log(`  skill snapshot: ${path.join(set, meta.snapshot.skill)} (${meta.snapshot.files} files, tree ${meta.snapshot.tree_sha256}); loader wrapper: ${path.join(set, meta.wrapper.path)}`);
  console.log(`  subagent instructions: ${path.join(set, 'agent-task.md')}`);
  console.log(meta.effort === null
    ? `  run every subagent with model ${meta.model}; effort not set by the harness: the environment decides (say the actual level in the report)`
    : `  run every subagent with model ${meta.model} and effort ${meta.effort}`);
  console.log('  collect the env-problem lines of the subagents\' replies into the report (agent-task.md, section «Ответ оркестратору»)');
  return 0;
}

function main(argv) {
  if (!argv.includes('--prepare') && !argv.includes('--verdict')) {
    throw new lib.LiveError('LIVE_PREPARE_ONLY', 'refusing a live run: the harness never calls a model (any NO_LIVE_MODEL_CALLS); use --prepare, run the subagents by agent-task.md, then --verdict', 2);
  }
  const opts = parseArgs(argv);
  if (!opts['--set']) usageError('--set DIR is required');
  return opts['--verdict'] ? verdict(opts) : prepare(opts);
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  const message = error && error.message ? error.message : String(error);
  console.error(error instanceof lib.LiveError ? message : `LIVE_ERROR: ${error && error.code ? `${error.code}: ` : ''}${message}`);
  process.exitCode = error instanceof lib.LiveError ? error.exitCode : 1;
}
