#!/usr/bin/env node
'use strict';

// K4 `live-harness` CLI: prepares a live-run SET for subagents; never calls a
// model and never starts the claude CLI (contract: tests/contract/live-harness.json).
//
//   node scripts/live/live-run.js --prepare --set DIR --model M [--only id,id]
//        [--scenarios FILE] [--routes FILE] [--repeats N]
//
// Defaults: scenarios = tests/golden/scenarios.json, routes = scripts/live/routes.json.
// There is no default model. Any run without --prepare is refused (the harness
// only prepares packets; the orchestrator runs the subagents by agent-task.md),
// before reading any input, so a refused run writes nothing.
// Errors: exit code 1 (2 for the refused live mode), "LIVE_*: message" on stderr.

const fs = require('fs');
const path = require('path');
const lib = require('./lib');

const ROOT = path.resolve(__dirname, '..', '..');
const VALUE_FLAGS = new Set(['--set', '--model', '--only', '--scenarios', '--routes', '--repeats']);
const BOOL_FLAGS = new Set(['--prepare']);

function usageError(message) { throw new lib.LiveError('LIVE_BAD_ARGS', message); }

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (BOOL_FLAGS.has(flag)) { opts[flag] = true; continue; }
    if (!VALUE_FLAGS.has(flag)) usageError(`unknown argument ${JSON.stringify(flag)}`);
    if (Object.prototype.hasOwnProperty.call(opts, flag)) usageError(`${flag} given twice`);
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) usageError(`${flag} needs a value`);
    opts[flag] = value;
    i++;
  }
  return opts;
}

function readScenarios(file) {
  let json;
  try { json = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (error) { throw new lib.LiveError('LIVE_BAD_SCENARIO', `cannot read scenarios ${file}: ${error.message}`); }
  if (!json || !Array.isArray(json.scenarios)) throw new lib.LiveError('LIVE_BAD_SCENARIO', `${file} has no "scenarios" array`);
  return json.scenarios;
}

function main(argv) {
  if (!argv.includes('--prepare')) {
    const why = process.env.NO_LIVE_MODEL_CALLS === '1' ? 'NO_LIVE_MODEL_CALLS=1 forbids model calls' : 'the harness never calls a model (NO_LIVE_MODEL_CALLS policy: run subagents by the prepared agent-task.md)';
    console.error(`LIVE_PREPARE_ONLY: refusing a live run: ${why}. Use --prepare.`);
    return 2;
  }
  const opts = parseArgs(argv);
  if (!opts['--set']) usageError('--set DIR is required');
  let repeats = 3;
  if (opts['--repeats'] !== undefined) {
    if (!/^[1-9]\d*$/.test(opts['--repeats'])) usageError(`--repeats must be a positive integer, got ${opts['--repeats']}`);
    repeats = Number(opts['--repeats']);
  }
  let only;
  if (opts['--only'] !== undefined) {
    only = opts['--only'].split(',').map((s) => s.trim());
    if (only.some((id) => !id)) usageError('--only has an empty id');
  }
  const scenarios = readScenarios(path.resolve(opts['--scenarios'] || path.join(ROOT, 'tests/golden/scenarios.json')));
  const routes = lib.loadRoutes(path.resolve(opts['--routes'] || path.join(__dirname, 'routes.json')));
  const set = path.resolve(opts['--set']);
  const meta = lib.prepareSet({ repo: ROOT, routes, scenarios, set, model: opts['--model'], only, repeats });
  console.log(`SET ready: ${set}`);
  console.log(`  model ${meta.model}, commit ${meta.commit}${meta.dirty ? ' (dirty)' : ''}, repeats ${meta.repeats}`);
  for (const t of meta.tasks) console.log(`  ${t.id}: ${t.parts.join(' + ')}; turns ${t.turns}; attachments ${t.attachments.join(', ') || '-'}`);
  console.log(`  subagent instructions: ${path.join(set, 'agent-task.md')}`);
  return 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  const message = error && error.message ? error.message : String(error);
  console.error(error instanceof lib.LiveError ? message : `LIVE_ERROR: ${error && error.code ? `${error.code}: ` : ''}${message}`);
  process.exitCode = 1;
}
