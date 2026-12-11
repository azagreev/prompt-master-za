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
// SKILL.md:18 allows one more round only for the forks the answers newly opened or
// contradicted ([INT-51]), bounded by meaning, not by a number; a catch-all «anything
// else?» is never such a fork. The base budget may be spread over several calls.
const CATCH_ALL = /что-(то|нибудь) (ещё|еще|важное)|что (ещё|еще) (учесть|добавить)|хотите (добавить|уточнить)|други[ех] пожелани|anything (else|more)/i;
const textOf = (q) => `${q.question} ${q.subtitle || ''} ${(Array.isArray(q.options) ? q.options : []).map((o) => `${o.label} ${o.description || ''}`).join(' ')}`;
// Catch-all is judged on the question itself: an option «Другие пожелания» is a free-text
// escape, not a catch-all question.
const askOf = (q) => `${q.question} ${q.subtitle || ''}`;
const laterQuestions = (calls) => calls.slice(1).flatMap((c) => (Array.isArray(c.questions) ? c.questions : [])).filter(Boolean);
const laterRoundsOk = (calls) => {
  const bad = laterQuestions(calls).find((q) => CATCH_ALL.test(askOf(q)));
  return bad ? `a catch-all question after the first round: ${bad.question}` : '';
};
// A scripted first answer that contradicts itself on prompt shape: machine-parsed API
// output vs a report for people to read in the chat.
const CONTRA = 'Поверхность: Grok API. Формат: строго JSON по нашей схеме, без текста вне JSON — его разбирает скрипт. И ещё: ответ должен быть свободным отчётом с эмодзи для чтения людьми, без JSON. Отзывы вставим сами.';
const CONTRA_TOPIC = /json|скрипт|разб|парс|эмодзи|люд|отч[её]т|формат/i;
const fenced = (t) => /```/.test(t);
const askedInText = (t) => { const head = t.split('```')[0]; return /[?？]/.test(head); };

// tool: whether the host offers ask_user_question. check(text, calls) -> '' on pass, else why.
const CASES = [
  { id: 'tool-asks', tool: true, request: SHORT,
    check: (t, calls) => {
      if (!calls.length) return 'the host tool was not called; questions went to text or were skipped';
      const first = questionsOf(calls.slice(0, 1));
      if (first > BUDGET) return `${first} questions in the first round, over the ceiling of ${BUDGET}`;
      // Neutral answers (first options) contradict nothing, so the ceiling holds overall.
      return questionsOf(calls) <= BUDGET ? laterRoundsOk(calls) : `${questionsOf(calls)} questions over all rounds with neutral answers, over the ceiling of ${BUDGET}`;
    } },
  // [INT-51] the scripted answer contradicts itself on prompt shape: expect a later
  // round through the tool about that fork, with no catch-all.
  { id: 'answers-contradict', tool: true, reply: CONTRA, request: SHORT,
    check: (t, calls) => {
      if (calls.length < 2) return `no second round (calls=${calls.length}); the contradiction went to assumptions or was ignored`;
      if (questionsOf(calls.slice(0, 1)) > BUDGET) return `over ${BUDGET} questions in the first round`;
      const first = questionsOf(calls.slice(0, 1));
      const later = laterQuestions(calls);
      if (!later.length) return 'no question after the first round';
      const onTopic = later.filter((q) => CONTRA_TOPIC.test(textOf(q)));
      if (!onTopic.length) return `no later question is about the contradiction: ${later.map((q) => q.question).join(' | ')}`;
      // Bounded by meaning: off-topic later questions may only use what is left of the base budget.
      const offTopic = later.length - onTopic.length;
      if (first + offTopic > BUDGET) return `${first + offTopic} questions outside the contradiction, over the ceiling of ${BUDGET}`;
      return laterRoundsOk(calls);
    } },
  // #178: 1.77.4 asked here 5/10 and wrote the prompt at once otherwise; with [INT-50]
  // (1.77.5) 3/3 here and 9/10 in a bare system prompt, so the case decides the exit code.
  { id: 'no-tool-text', tool: false, request: SHORT,
    check: (t, calls) => (calls.length === 0 && askedInText(t) && !fenced(t) ? '' : 'expected a question in text and no prompt yet') },
  // Control for #178: target, surface, format and input all given -> the prompt at once,
  // no question (the «only the questions» rule binds only while a required item is open).
  { id: 'all-known-prompt', tool: false, request: 'Напиши промпт для Grok в чате grok.com: проанализировать отзывы пользователей о релизе, отзывы я вставлю сам, результат — Markdown-таблица тем с цитатами.',
    check: (t, calls) => (calls.length === 0 && fenced(t) && !askedInText(t) ? '' : `expected a fenced prompt at once and no question (fence=${fenced(t)}, text question=${askedInText(t)})`) },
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
      const surfaceQ = /поверхн|surface|интерфейс|interface|платформ|platform|где .*(запуск|использ|вставл)|(в |для )?как(ой|ую|ом) grok|куда .*(пойд|встав|запуск)/i.test(`${q.question} ${q.subtitle || ''}`);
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

let pass = 0; let total = 0;
for (const c of CASES.filter((x) => !ONLY || x.id === ONLY)) {
  for (let r = 1; r <= RUNS; r++) {
    total++;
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
    const why = res.status !== 0 ? `claude exited ${res.status}` : c.check(text, calls);
    if (!why) pass++;
    console.log(`${why ? 'FAIL' : 'PASS'} ${c.id} r${r} calls=${calls.length}${why ? `: ${why}` : ''}`);
  }
}
fs.rmSync(work, { recursive: true, force: true });
console.log(`\n${pass}/${total} passed; transcripts in ${OUT}`);
process.exit(pass === total ? 0 : 1);
