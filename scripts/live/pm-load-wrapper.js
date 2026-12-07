#!/usr/bin/env node
'use strict';

// K4 loader wrapper (#75, round 7; contract tests/contract/live-harness.json,
// api.wrapper). prepareSet copies this file byte for byte into the SET as
// bin/pm-load.js; the harness itself never runs or loads it. It is the
// subagent's only way to the skill's loader:
//
//   node <SET>/bin/pm-load.js ID REP <loader command...>
//
// SET is the directory above this file; meta.json is read on every call. The
// wrapper runs the loader of the snapshot <SET>/snapshot/skills/prompt-master/
// references/scripts/pm-load.js (never the repository's) from the snapshot's
// skill directory, with PM_LOAD_TODAY pinned to meta.pm_load_today (the run
// date: the loader output does not depend on the day or the environment),
// prints its stdout unchanged, exits with its code and appends one line
// { argv, exit, stdout_sha256, ok } to <SET>/<ID>.r<REP>.loads.jsonl.
// A bad ID, REP, command or meta.json: exit 2, the reason on stderr, nothing
// on stdout, the loader not started, no journal written.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const SET = path.resolve(__dirname, '..');
const SKILL = path.join(SET, 'snapshot', 'skills', 'prompt-master');

function refuse(message) {
  process.stderr.write(`pm-load wrapper: ${message}\n`);
  process.exit(2);
}

let meta = null;
try { meta = JSON.parse(fs.readFileSync(path.join(SET, 'meta.json'), 'utf8')); } catch { meta = null; }
if (meta === null || typeof meta !== 'object' || !Array.isArray(meta.tasks) || !Number.isInteger(meta.repeats)) refuse(`${path.join(SET, 'meta.json')} is not the meta.json of a prepared SET`);
const [id, rep, ...args] = process.argv.slice(2);
if (!meta.tasks.some((t) => t && t.id === id)) refuse(`ID ${JSON.stringify(id)} is not a task of this SET`);
if (!/^[1-9][0-9]*$/.test(String(rep)) || Number(rep) > meta.repeats) refuse(`REP ${JSON.stringify(rep)} must be a whole number 1..${meta.repeats}`);
if (!args.length) refuse('no loader command (usage: node bin/pm-load.js ID REP <command...>)');
const today = meta.pm_load_today;
if (typeof today !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(today) || Number.isNaN(Date.parse(`${today}T00:00:00Z`))) refuse(`meta.pm_load_today ${JSON.stringify(today)} is not a date YYYY-MM-DD`);

const loader = path.join(SKILL, 'references', 'scripts', 'pm-load.js');
const run = spawnSync(process.execPath, [loader, ...args], { cwd: SKILL, env: { ...process.env, PM_LOAD_TODAY: today }, encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
const out = run.stdout || '';
let ok = false;
try {
  const json = JSON.parse(out);
  ok = run.status === 0 && json !== null && typeof json === 'object' && !Array.isArray(json) && json.status !== 'error';
} catch { ok = false; }
const entry = { argv: args, exit: run.status, stdout_sha256: crypto.createHash('sha256').update(out).digest('hex'), ok };
fs.appendFileSync(path.join(SET, `${id}.r${rep}.loads.jsonl`), `${JSON.stringify(entry)}\n`);
process.stdout.write(out);
if (run.stderr) process.stderr.write(run.stderr);
if (run.error) process.stderr.write(`pm-load wrapper: ${run.error.message}\n`);
process.exitCode = run.status === null ? 1 : run.status;
