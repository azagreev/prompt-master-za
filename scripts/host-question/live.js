#!/usr/bin/env node
'use strict';

// Live check of #176 / [INT-49]: does the skill ask its forks through the host's
// question tool when the host offers one, and only then?
//
// The host is played by scripts/host-question/server.js, a stdio MCP server
// with one tool, ask_user_question (the grok.com shape). Claude Code runs in print
// mode with SKILL.md appended to the system prompt (as scripts/run-golden.js does),
// no built-in tools, and only our MCP servers. The server logs every call.
// Every run also gets read_skill_reference over a snapshot of the skill's references/
// (./stand.js, #192 P2): the core loads references/intent.md before a question, and a
// stand without it tested a skill no host runs. Each run prints the references it read.
//
// LIVE: every run is one model call. Do not run it without the owner's permission
// for the named number of calls (AGENTS.md; docs/PROCESS.md). 8 cases x --runs.
//   PROMPT_MASTER_ALLOW_CLAUDE_RUNNER=1 node scripts/host-question/live.js [--runs 3] [--only <id>] [--out <dir>] [--skill <SKILL.md>]
// The opt-in is the one scripts/run-golden.js asks for. Without it, or when the file is
// require()d rather than run, nothing starts: a require() to "check that it loads" once
// launched 5 live runs (PR 201, retrospective 2026-12-13, R4). Syntax: node --check.
// Pass criterion, fixed before the run: no FAIL, no ERROR, at least one judged run.
// Verdicts come from ./checks.js; SIGNAL (meaning) goes to a person, NOISE (a tool call
// printed as text where the case has no tool) is not counted; ERROR is the stand failing.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

// Loaded, not run: export nothing and start nothing (top-level return ends a CommonJS module).
if (require.main !== module) return;
if (process.env.PROMPT_MASTER_ALLOW_CLAUDE_RUNNER !== '1') {
  console.error('HOST_QUESTION_NOT_ALLOWED: this script makes live model calls. With the owner\'s permission for the number of calls, run:');
  console.error('  PROMPT_MASTER_ALLOW_CLAUDE_RUNNER=1 node scripts/host-question/live.js --runs <n>');
  process.exit(2);
}

const ROOT = path.resolve(__dirname, '..', '..');
const DEFAULT_SKILL = path.join(ROOT, 'plugins/prompt-master/skills/prompt-master/SKILL.md');
const SERVER = path.join(__dirname, 'server.js');
const { mcpConfig, claudeArgs, jsonl, readsOf } = require('./stand');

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
// The references of the same skill (--skill's own folder), snapshotted next to skill.md.
// A subfolder of its own, so --out pointing at a skill folder never deletes its references/.
const refsDir = path.join(OUT, 'run-references');
fs.rmSync(refsDir, { recursive: true, force: true });
const refsSrc = path.join(path.dirname(SKILL_MD), 'references');
if (path.resolve(refsSrc) === path.resolve(refsDir)) { console.error('HOST_QUESTION_BAD_ARGS: --out must not be the skill folder'); process.exit(2); }
// A base skill with no references/ (a lone SKILL.md to compare with) still runs: the
// snapshot is empty, every read is refused, and needsIntent cases come out SIGNAL.
if (fs.existsSync(refsSrc)) fs.cpSync(refsSrc, refsDir, { recursive: true });
else fs.mkdirSync(refsDir, { recursive: true });
console.log(`refs=${fs.existsSync(refsSrc) ? refsSrc : `none (${refsSrc} missing, every read refused)`}`);
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'host-question-cwd-'));

const tally = { PASS: 0, FAIL: 0, SIGNAL: 0, NOISE: 0, ERROR: 0 };
let runs = 0; // runs that reached a verdict other than ERROR
let intentRead = 0;
let intentCases = 0; // runs of needsIntent cases
let intentCasesRead = 0;
for (const c of CASES.filter((x) => !ONLY || x.id === ONLY)) {
  for (let r = 1; r <= RUNS; r++) {
    const log = path.join(OUT, `${c.id}-r${r}.calls.jsonl`);
    const readLog = path.join(OUT, `${c.id}-r${r}.reads.jsonl`);
    const mcp = path.join(OUT, `${c.id}-r${r}.mcp.json`);
    fs.rmSync(log, { force: true }); // a reused --out must not count old calls
    fs.rmSync(readLog, { force: true });
    fs.writeFileSync(mcp, JSON.stringify(mcpConfig(c, { server: SERVER, askLog: log, readLog, refsDir })));
    const args = claudeArgs(c, { skillFile, model: MODEL, mcpFile: mcp });
    const res = spawnSync('claude', args, { cwd: work, encoding: 'utf8', timeout: 300000, maxBuffer: 10 * 1024 * 1024 });
    const text = `${res.stdout || ''}`;
    fs.writeFileSync(path.join(OUT, `${c.id}-r${r}.txt`), `${text}\n--- stderr ---\n${res.stderr || ''}`);
    const calls = jsonl(log);
    const reads = readsOf(readLog);
    const v = res.status !== 0 ? { verdict: 'ERROR', why: `claude exited ${res.status} (the stand, not the answer)` } : judge(c, text, calls, reads);
    tally[v.verdict]++;
    if (v.verdict !== 'ERROR') {
      runs++;
      if (reads.includes('intent.md')) intentRead++;
      if (c.needsIntent) { intentCases++; if (reads.includes('intent.md')) intentCasesRead++; }
    }
    // reads=: the references this run opened; intent.md is the one #192 lived in.
    console.log(`${v.verdict} ${c.id} r${r} calls=${calls.length} intent.md=${reads.includes('intent.md') ? 'read' : 'not read'} reads=${reads.join(',') || '-'}${v.why ? `: ${v.why}` : ''}`);
  }
}
fs.rmSync(work, { recursive: true, force: true });
// NOISE (the stand's own) is outside the count; SIGNAL is not a failure but goes to a person.
const judged = tally.PASS + tally.FAIL + tally.SIGNAL;
console.log(`\n${tally.PASS + tally.SIGNAL}/${judged} passed (SIGNAL ${tally.SIGNAL}, NOISE ${tally.NOISE} and ERROR ${tally.ERROR} not counted); intent.md read in ${intentRead}/${runs} runs without ERROR; transcripts in ${OUT}`);
// A run with nothing judged, or a broken stand, proves nothing: that is not a pass.
// A #192 case that never read intent.md in any run did not test #192 at all: not a pass.
const intentMissed = intentCases > 0 && intentCasesRead === 0;
if (intentMissed) console.log(`no run of a needsIntent case read intent.md (0/${intentCases}): #192 was not exercised`);
process.exit(tally.FAIL === 0 && tally.ERROR === 0 && judged > 0 && !intentMissed ? 0 : 1);
