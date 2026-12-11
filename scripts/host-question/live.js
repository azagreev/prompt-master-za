#!/usr/bin/env node
'use strict';

// Live check of #176 / [INT-49]: does the skill ask its forks through the host's
// question tool when the host offers one, and only then?
//
// The host is played by scripts/host-question/server.js, a stdio MCP server
// with one tool, ask_user_question (the grok.com shape). Claude Code runs in print
// mode with SKILL.md appended to the system prompt (as scripts/run-golden.js does),
// no built-in tools, and only that MCP server. The server logs every call.
//
// LIVE: every run is one model call. Do not run it without the owner's permission
// for the named number of calls (AGENTS.md; docs/PROCESS.md). 7 cases x --runs.
//   node scripts/host-question/live.js [--runs 3] [--only <id>] [--out <dir>] [--skill <SKILL.md>]
// Pass criterion, fixed before the run: no FAIL, no ERROR, at least one judged run.
// Verdicts come from ./checks.js; SIGNAL (meaning) goes to a person, NOISE (a tool call
// printed as text where the case has no tool) is not counted; ERROR is the stand failing.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const DEFAULT_SKILL = path.join(ROOT, 'plugins/prompt-master/skills/prompt-master/SKILL.md');
const SERVER = path.join(__dirname, 'server.js');
const TOOL = 'mcp__host__ask_user_question';

const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const RUNS = Number(arg('--runs') || 3);
const ONLY = arg('--only');
const OUT = arg('--out') ? path.resolve(arg('--out')) : fs.mkdtempSync(path.join(os.tmpdir(), 'host-question-live-'));
fs.mkdirSync(OUT, { recursive: true });
const MODEL = process.env.GOLDEN_MODEL || 'sonnet';
const SKILL_MD = path.resolve(arg('--skill') || DEFAULT_SKILL); // --skill: a base to compare with

if (process.env.NO_LIVE_MODEL_CALLS === '1') {
  console.error('NO_LIVE_MODEL_CALLS=1: this script makes live model calls; refusing.');
  process.exit(2);
}

const { CASES, judge } = require('./checks');

const ids = CASES.map((c) => c.id);
if (!Number.isInteger(RUNS) || RUNS < 1 || (ONLY && !ids.includes(ONLY))) {
  console.error(`HOST_QUESTION_BAD_ARGS: --runs must be a whole number >= 1, --only one of ${ids.join(', ')}`);
  process.exit(2);
}
console.log(`model=${MODEL} skill=${SKILL_MD} runs=${RUNS}`);

const skillFile = path.join(OUT, 'skill.md');
fs.writeFileSync(skillFile, fs.readFileSync(SKILL_MD, 'utf8'));
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'host-question-cwd-'));

const tally = { PASS: 0, FAIL: 0, SIGNAL: 0, NOISE: 0, ERROR: 0 };
for (const c of CASES.filter((x) => !ONLY || x.id === ONLY)) {
  for (let r = 1; r <= RUNS; r++) {
    const log = path.join(OUT, `${c.id}-r${r}.calls.jsonl`);
    const mcp = path.join(OUT, `${c.id}-r${r}.mcp.json`);
    fs.rmSync(log, { force: true }); // a reused --out must not count old calls
    fs.writeFileSync(mcp, JSON.stringify({ mcpServers: c.tool ? { host: { command: process.execPath, args: [SERVER], env: { HOST_QUESTION_LOG: log, ...(c.reply ? { HOST_QUESTION_REPLY: c.reply } : {}) } } } : {} }));
    const args = ['-p', c.request, '--append-system-prompt-file', skillFile, '--model', MODEL,
      '--tools', '', '--strict-mcp-config', '--mcp-config', mcp, '--no-session-persistence'];
    if (c.tool) args.push('--allowedTools', TOOL);
    const res = spawnSync('claude', args, { cwd: work, encoding: 'utf8', timeout: 300000, maxBuffer: 10 * 1024 * 1024 });
    const text = `${res.stdout || ''}`;
    fs.writeFileSync(path.join(OUT, `${c.id}-r${r}.txt`), `${text}\n--- stderr ---\n${res.stderr || ''}`);
    const calls = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
    const v = res.status !== 0 ? { verdict: 'ERROR', why: `claude exited ${res.status} (the stand, not the answer)` } : judge(c, text, calls);
    tally[v.verdict]++;
    console.log(`${v.verdict} ${c.id} r${r} calls=${calls.length}${v.why ? `: ${v.why}` : ''}`);
  }
}
fs.rmSync(work, { recursive: true, force: true });
// NOISE (the stand's own) is outside the count; SIGNAL is not a failure but goes to a person.
const judged = tally.PASS + tally.FAIL + tally.SIGNAL;
console.log(`\n${tally.PASS + tally.SIGNAL}/${judged} passed (SIGNAL ${tally.SIGNAL}, NOISE ${tally.NOISE} and ERROR ${tally.ERROR} not counted); transcripts in ${OUT}`);
// A run with nothing judged, or a broken stand, proves nothing: that is not a pass.
process.exit(tally.FAIL === 0 && tally.ERROR === 0 && judged > 0 ? 0 : 1);
