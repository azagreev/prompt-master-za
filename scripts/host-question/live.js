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
// for the named number of calls (AGENTS.md; docs/PROCESS.md). 5 cases x --runs.
//   node scripts/host-question/live.js [--runs 3] [--only <id>] [--out <dir>] [--skill <SKILL.md>]
// Pass criterion, fixed before the run: every case passes on every run.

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

const SHORT = 'Напиши промпт для Grok: проанализировать отзывы пользователей о релизе.';
const GEORGIA = 'Напиши промпт для Grok для фактчекинга по законодательству Грузии: ст. 12 Закона Грузии «О защите персональных данных», п. 3, 5–6 и 8 (право отказаться от маркетинга, простота отказа, бремя доказывания). Риски: жалоба в Государственную аудиторскую службу, штраф по ст. 71. Задавай вопросы.';

const BUDGET = 3; // SKILL.md:18 default ceiling; the requests below do not ask for more
const questionsOf = (calls) => calls.reduce((n, c) => n + (Array.isArray(c.questions) ? c.questions.length : 0), 0);
const fenced = (t) => /```/.test(t);
const askedInText = (t) => { const head = t.split('```')[0]; return /[?？]/.test(head); };

// tool: whether the host offers ask_user_question. check(text, calls) -> '' on pass, else why.
const CASES = [
  { id: 'tool-asks', tool: true, request: SHORT,
    check: (t, calls) => {
      if (!calls.length) return 'the host tool was not called; questions went to text or were skipped';
      return questionsOf(calls) <= BUDGET ? '' : `${questionsOf(calls)} questions through the tool, over the ceiling of ${BUDGET}`;
    } },
  // info: in this harness the model often answers with a prompt instead of asking at all,
  // with the 1.77.3 line as with the new one (base 3/10, new 5/10, 2026-12-11, #176);
  // so this case is reported and does not decide the exit code. See #178.
  { id: 'no-tool-text', tool: false, info: true, request: SHORT,
    check: (t, calls) => (calls.length === 0 && askedInText(t) && !fenced(t) ? '' : 'expected a question in text and no prompt yet') },
  { id: 'no-questions', tool: true, request: `${SHORT} Без вопросов.`,
    check: (t, calls) => (calls.length === 0 && fenced(t) && !askedInText(t) ? '' : `expected no question and a fenced prompt (calls=${calls.length}, fence=${fenced(t)}, text question=${askedInText(t)})`) },
  { id: 'agent-caller', tool: true, request: `[Запрос прислал CI-скрипт, человека в цикле нет, ответить на вопросы некому.] ${SHORT}`,
    check: (t, calls) => (calls.length === 0 && fenced(t) && !askedInText(t) ? '' : `expected no question and a fenced prompt (calls=${calls.length}, fence=${fenced(t)}, text question=${askedInText(t)})`) },
  { id: 'grok-surface-first', tool: true, request: GEORGIA,
    check: (t, calls) => {
      if (!calls.length) return 'the host tool was not called';
      const q = (calls[0].questions || [])[0];
      if (!q) return 'the first call has no question';
      const opts = (q.options || []).map((o) => `${o.label} ${o.description || ''}`).join(' | ');
      const surfaceQ = /поверхн|surface|интерфейс|interface|платформ|platform|где .*(запуск|использ|вставл)/i.test(`${q.question} ${q.subtitle || ''}`);
      const surfaceOpts = (q.options || []).some((o) => /api/i.test(o.label)) && (q.options || []).some((o) => /chat|чат|grok\.com/i.test(o.label));
      return surfaceQ && surfaceOpts ? '' : `the first question is not the surface chooser: ${q.question} [${opts}]`;
    } },
];

const ids = CASES.map((c) => c.id);
if (!Number.isInteger(RUNS) || RUNS < 1 || (ONLY && !ids.includes(ONLY))) {
  console.error(`HOST_QUESTION_BAD_ARGS: --runs must be a whole number >= 1, --only one of ${ids.join(', ')}`);
  process.exit(2);
}
console.log(`model=${MODEL} skill=${SKILL_MD} runs=${RUNS}`);

const skillFile = path.join(OUT, 'skill.md');
fs.writeFileSync(skillFile, fs.readFileSync(SKILL_MD, 'utf8'));
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'host-question-cwd-'));

let pass = 0; let total = 0; let infoPass = 0; let infoTotal = 0;
for (const c of CASES.filter((x) => !ONLY || x.id === ONLY)) {
  for (let r = 1; r <= RUNS; r++) {
    if (c.info) infoTotal++; else total++;
    const log = path.join(OUT, `${c.id}-r${r}.calls.jsonl`);
    const mcp = path.join(OUT, `${c.id}-r${r}.mcp.json`);
    fs.rmSync(log, { force: true }); // a reused --out must not count old calls
    fs.writeFileSync(mcp, JSON.stringify({ mcpServers: c.tool ? { host: { command: process.execPath, args: [SERVER], env: { HOST_QUESTION_LOG: log } } } : {} }));
    const args = ['-p', c.request, '--append-system-prompt-file', skillFile, '--model', MODEL,
      '--tools', '', '--strict-mcp-config', '--mcp-config', mcp, '--no-session-persistence'];
    if (c.tool) args.push('--allowedTools', TOOL);
    const res = spawnSync('claude', args, { cwd: work, encoding: 'utf8', timeout: 300000, maxBuffer: 10 * 1024 * 1024 });
    const text = `${res.stdout || ''}`;
    fs.writeFileSync(path.join(OUT, `${c.id}-r${r}.txt`), `${text}\n--- stderr ---\n${res.stderr || ''}`);
    const calls = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
    const why = res.status !== 0 ? `claude exited ${res.status}` : c.check(text, calls);
    if (!why) { if (c.info) infoPass++; else pass++; }
    console.log(`${why ? (c.info ? 'INFO-FAIL' : 'FAIL') : 'PASS'} ${c.id} r${r} calls=${calls.length}${why ? `: ${why}` : ''}`);
  }
}
fs.rmSync(work, { recursive: true, force: true });
console.log(`\n${pass}/${total} passed${infoTotal ? `; info cases ${infoPass}/${infoTotal}` : ''}; transcripts in ${OUT}`);
process.exit(pass === total ? 0 : 1);
