#!/usr/bin/env node
'use strict';

// Offline check of the live host-question verdicts (scripts/host-question/checks.js).
// No model calls, no network.
//   node scripts/test-host-question-checks.js
//
// [HQC-1] every fixture in tests/host-question/fixtures.json gets its labelled verdict:
//         real answers of live runs (source: live) and synthetic negatives that prove each
//         FAIL check bites. A check that misreads a real answer is red here, before a run.
// [HQC-2] docs/PROCESS.md section 7 for this stand: a list of wordings (isWordList) may
//         stand only in MEANING, once, and no regex is built at run time (RegExp()), in
//         any .js of scripts/host-question/. Before this test the stand judged the surface
//         question by a word list and failed a correct «В какой Grok пойдёт промпт?».
//         Not covered: wordings as plain strings (.includes) and a list split into
//         one-word regexes joined by || (section 7 forbids both); review catches those.
// [HQC-3] every case has at least one live fixture and at least one FAIL fixture, so
//         each check is shown on a real answer and shown to bite.
// [HQC-4] MEANING gives SIGNAL only: with every MEANING list matching everything, no
//         fixture turns into FAIL. It sees only the match->FAIL direction, and only on
//         paths some fixture takes.
// [HQC-5] the launch (scripts/host-question/stand.js, #192 P2): every run, with or without
//         the host tool, gets read_skill_reference over the references snapshot, built-in
//         tools stay off (--tools '' and no Read/Write/Edit/Bash anywhere in the args),
//         --allowedTools names only our MCP tools, and live.js launches through stand.js.
// [HQC-6] server.js reads references only: it returns a file under the snapshot for the
//         path forms a model sends, refuses .., a path outside, a symlink out and a
//         folder, logs every read ({path, file}, file null when refused), and hides the
//         question tool with HOST_QUESTION_ASK=0. Runs server.js over stdio; no model.
// [HQC-8] a needsIntent PASS without reading intent.md is SIGNAL (see the block).
// [HQC-9] live.js starts nothing unless run directly with PROMPT_MASTER_ALLOW_CLAUDE_RUNNER=1
//         (the opt-in of scripts/run-golden.js): require() returns at once, and a direct run
//         without the opt-in exits 2 before any argument parsing or temp folder. Both probes
//         run with NO_LIVE_MODEL_CALLS=1 and the test-safe.js deny guard, so a broken gate
//         fails the test instead of calling a model, and with an empty TMPDIR that must
//         stay empty. Retrospective 2026-12-13 (R4): a require() once
//         launched 5 live runs.
// [HQC-7] the case where the person asks for questions themselves (#192: «Задавай
//         вопросы») is in the set, offers the host tool, and is not «no questions».

const fs = require('fs');
const path = require('path');
const { isWordList } = require('./golden-assertions');
const os = require('os');
const { spawnSync } = require('child_process');
const { CASES, MEANING, judge } = require('./host-question/checks');
const stand = require('./host-question/stand');

const ROOT = path.resolve(__dirname, '..');
const FIXTURES = path.join(ROOT, 'tests/host-question/fixtures.json');
const DIR = 'scripts/host-question';
const SOURCES = fs.readdirSync(path.join(ROOT, DIR)).filter((n) => n.endsWith('.js')).map((n) => `${DIR}/${n}`);

let failed = 0;
const fail = (tag, msg) => { failed++; console.error(`FAIL [${tag}] ${msg}`); };
const ok = (tag, msg) => console.log(`PASS [${tag}] ${msg}`);

// [HQC-1]
// rest = text outside fences after the prompt (open points), kept from the transcript.
const textOf = (f) => `${f.head}${f.fence ? '\n```\n[prompt]\n```\n' : ''}${f.rest || ''}`;
const { fixtures } = JSON.parse(fs.readFileSync(FIXTURES, 'utf8'));
const byCase = new Map(CASES.map((c) => [c.id, c]));
for (const f of fixtures) {
  const c = byCase.get(f.case);
  if (!c) { fail('HQC-1', `${f.id}: unknown case ${f.case}`); continue; }
  const v = judge(c, textOf(f), f.calls || []);
  if (v.verdict === f.expect) ok('HQC-1', `${f.id} -> ${v.verdict}`);
  else fail('HQC-1', `${f.id}: expected ${f.expect}, got ${v.verdict}${v.why ? ` (${v.why})` : ''}`);
}

// [HQC-2]
const meaning = new Set(Object.values(MEANING).map((r) => r.source));
for (const rel of SOURCES) {
  const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  if (/\bRegExp\s*\(/.test(src)) fail('HQC-2', `${rel}: a regex built at run time cannot be checked for a word list`);
  const re = /\/((?:\\\/|\\.|\[[^\]\n]*\]|[^/\n\\[])+)\/[a-z]*(?=[.;,)\]}\s])/g;
  let m; let n = 0; const seen = new Set();
  while ((m = re.exec(src))) {
    let wordList = false;
    try { wordList = isWordList(m[1]); } catch { wordList = false; }
    if (!wordList) continue;
    n++;
    if (rel.endsWith('checks.js') && meaning.has(m[1]) && !seen.has(m[1])) { seen.add(m[1]); continue; }
    fail('HQC-2', `${rel}: a list of wordings outside MEANING judges a model answer: /${m[1].slice(0, 80)}/ (docs/PROCESS.md section 7: FAIL only on structure)`);
  }
  ok('HQC-2', `${rel}: ${n} word list(s) checked`);
}
const signalOnly = fixtures.filter((f) => f.expect === 'SIGNAL').length;
if (!signalOnly) fail('HQC-2', 'no fixture shows a MEANING list giving SIGNAL');

// [HQC-3]
for (const c of CASES) {
  const mine = fixtures.filter((f) => f.case === c.id);
  // livePending: a new case waits for its first permitted live run; it must say why.
  if (!mine.some((f) => f.source === 'live')) {
    if (typeof c.livePending === 'string' && c.livePending.trim()) console.log(`NOTE [HQC-3] ${c.id}: no live fixture yet (${c.livePending})`);
    else fail('HQC-3', `${c.id}: no live fixture`);
  } else if (c.livePending) fail('HQC-3', `${c.id}: has a live fixture, drop livePending`);
  if (!mine.some((f) => f.expect === 'FAIL')) fail('HQC-3', `${c.id}: no FAIL fixture, so the check is not shown to bite`);
}

// [HQC-4]
const saved = { ...MEANING };
for (const k of Object.keys(MEANING)) MEANING[k] = /[\s\S]/;
let turned = 0;
for (const f of fixtures) {
  const c = byCase.get(f.case);
  if (c && f.expect !== 'FAIL' && judge(c, textOf(f), f.calls || []).verdict === 'FAIL') { turned++; fail('HQC-4', `${f.id}: a MEANING match turns it into FAIL`); }
}
Object.assign(MEANING, saved);
if (!turned) ok('HQC-4', 'MEANING matching everything turns no fixture into FAIL');

// [HQC-5]
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hqc-'));
  const opts = { server: '/srv/server.js', askLog: path.join(tmp, 'a.jsonl'), readLog: path.join(tmp, 'r.jsonl'), refsDir: path.join(tmp, 'references') };
  const BUILTIN = /^(Read|Write|Edit|MultiEdit|NotebookEdit|Bash|Glob|Grep|WebFetch|WebSearch|Task|Agent)\b/;
  for (const c of CASES) {
    const cfg = stand.mcpConfig(c, opts).mcpServers;
    const skill = cfg.skill;
    if (!skill || skill.env.HOST_SKILL_REFS !== opts.refsDir || skill.env.HOST_READ_LOG !== opts.readLog || skill.env.HOST_QUESTION_ASK !== '0') fail('HQC-5', `${c.id}: no skill server reading the references snapshot (or it offers the question tool)`);
    if (Boolean(cfg.host) !== Boolean(c.tool)) fail('HQC-5', `${c.id}: host question server ${cfg.host ? 'offered' : 'missing'} but case.tool=${c.tool}`);
    if (cfg.host && (cfg.host.env.HOST_SKILL_REFS || cfg.host.env.HOST_QUESTION_ASK === '0')) fail('HQC-5', `${c.id}: host server misconfigured`);
    if (cfg.host && cfg.host.env.HOST_QUESTION_LOG !== opts.askLog) fail('HQC-5', `${c.id}: host server does not log calls to the ask log`);
    if (cfg.host && c.reply && cfg.host.env.HOST_QUESTION_REPLY !== c.reply) fail('HQC-5', `${c.id}: the scripted reply does not reach the host server`);
    const args = stand.claudeArgs(c, { skillFile: '/x/skill.md', model: 'm', mcpFile: '/x/mcp.json' });
    const at = (flag) => args.indexOf(flag);
    if (at('--tools') < 0 || args[at('--tools') + 1] !== '') fail('HQC-5', `${c.id}: built-in tools are not off (--tools '')`);
    if (at('--strict-mcp-config') < 0) fail('HQC-5', `${c.id}: --strict-mcp-config missing, user MCP servers could load`);
    if (args.some((a) => /^--(add-dir|dangerously|permission-mode)/.test(a))) fail('HQC-5', `${c.id}: a flag that widens access: ${args.join(' ')}`);
    const i = at('--allowedTools');
    const tail = i < 0 ? [] : args.slice(i + 1);
    const end = tail.findIndex((a) => a.startsWith('--'));
    const allowed = end < 0 ? tail : tail.slice(0, end);
    const want = [stand.READ_TOOL, ...(c.tool ? [stand.ASK_TOOL] : [])];
    if (allowed.join(',') !== want.join(',')) fail('HQC-5', `${c.id}: --allowedTools is [${allowed.join(', ')}], expected [${want.join(', ')}]`);
    if (allowed.some((a) => BUILTIN.test(a))) fail('HQC-5', `${c.id}: a built-in tool is allowed`);
  }
  const live = fs.readFileSync(path.join(ROOT, DIR, 'live.js'), 'utf8');
  if (!/claudeArgs\(/.test(live) || !/mcpConfig\(/.test(live) || /'--tools'/.test(live)) fail('HQC-5', 'live.js must build the launch with stand.js claudeArgs/mcpConfig, not by hand');
  if (!/const refsSrc = path\.join\(path\.dirname\(SKILL_MD\), 'references'\);/.test(live) || !/fs\.cpSync\(refsSrc, refsDir/.test(live) || !/path\.join\(OUT, 'run-references'\)/.test(live)) fail('HQC-5', 'live.js does not snapshot the references of the skill under test');
  if (!/readsOf\(readLog\)/.test(live) || !/intent\.md=/.test(live)) fail('HQC-5', 'live.js does not report which references a run read');
  fs.rmSync(tmp, { recursive: true, force: true });
  ok('HQC-5', `launch of ${CASES.length} cases: references readable, built-in tools off`);
}

// [HQC-6]
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hqc-srv-'));
  const refs = path.join(tmp, 'references');
  fs.mkdirSync(path.join(refs, 'facts'), { recursive: true });
  fs.writeFileSync(path.join(refs, 'intent.md'), 'INTENT\n');
  fs.writeFileSync(path.join(refs, 'facts', 'index.json'), '{}\n');
  fs.writeFileSync(path.join(tmp, 'secret.txt'), 'SECRET\n');
  let symlinked = true;
  try { fs.symlinkSync(path.join(tmp, 'secret.txt'), path.join(refs, 'link.md')); } catch { symlinked = false; }
  if (!symlinked) console.log('NOTE [HQC-6] no symlinks on this system: the «symlink out» read is refused as missing, not as escaping');
  const readLog = path.join(tmp, 'reads.jsonl');
  const tries = [
    ['references/intent.md', 'intent.md'], ['intent.md', 'intent.md'], ['./references/intent.md', 'intent.md'],
    ['/somewhere/skills/prompt-master/references/facts/index.json', 'facts/index.json'], [path.join(refs, 'intent.md'), 'intent.md'],
    ['../secret.txt', null], ['references/../../secret.txt', null], [path.join(tmp, 'secret.txt'), null],
    ['link.md', null], ['facts', null], ['nope.md', null], ['', null],
  ];
  const msgs = [{ jsonrpc: '2.0', id: 0, method: 'initialize', params: {} }, { jsonrpc: '2.0', id: 1, method: 'tools/list' },
    ...tries.map(([p], k) => ({ jsonrpc: '2.0', id: 10 + k, method: 'tools/call', params: { name: 'read_skill_reference', arguments: { path: p } } })),
    { jsonrpc: '2.0', id: 99, method: 'tools/call', params: { name: 'ask_user_question', arguments: { questions: [] } } }];
  const r = spawnSync(process.execPath, [path.join(ROOT, DIR, 'server.js')], { input: msgs.map((m) => JSON.stringify(m)).join('\n') + '\n', encoding: 'utf8', timeout: 20000,
    env: { ...process.env, HOST_QUESTION_ASK: '0', HOST_SKILL_REFS: refs, HOST_READ_LOG: readLog, HOST_QUESTION_LOG: '' } });
  if (r.status !== 0 || r.error) fail('HQC-6', `server.js exited ${r.status} ${r.error || ''} ${r.stderr || ''}`);
  const out = new Map(`${r.stdout || ''}`.trim().split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return {}; } }).map((m) => [m.id, m]));
  const names = ((out.get(1) || {}).result || { tools: [] }).tools.map((t) => t.name);
  if (names.join(',') !== 'read_skill_reference') fail('HQC-6', `HOST_QUESTION_ASK=0 with references: tools are [${names.join(', ')}], expected [read_skill_reference]`);
  tries.forEach(([p, want], k) => {
    const m = out.get(10 + k);
    const res = m && m.result;
    const text = res && res.content && res.content[0] && res.content[0].text;
    if (want && (!res || res.isError || !/INTENT|\{\}/.test(text))) fail('HQC-6', `read «${p}» should return references/${want}`);
    if (!want && (!res || !res.isError || /SECRET/.test(text || ''))) fail('HQC-6', `read «${p}» should be refused`);
  });
  if (!(out.get(99) || {}).error) fail('HQC-6', 'with HOST_QUESTION_ASK=0 a question call must be refused');
  const logged = stand.jsonl(readLog);
  if (logged.length !== tries.length || logged.some((l, k) => l.file !== tries[k][1])) fail('HQC-6', `read log does not match the reads: ${JSON.stringify(logged)}`);
  const reads = stand.readsOf(readLog);
  if (reads.filter((f) => f === 'intent.md').length !== 4 || reads.length !== tries.filter(([, w]) => w).length) fail('HQC-6', `readsOf: ${reads.join(',')}`);
  // Without HOST_SKILL_REFS the server is the old host: the question tool only.
  const r2 = spawnSync(process.execPath, [path.join(ROOT, DIR, 'server.js')], { input: `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' })}\n`, encoding: 'utf8', timeout: 20000, env: { ...process.env, HOST_SKILL_REFS: '', HOST_QUESTION_ASK: '' } });
  let names2 = [];
  try { names2 = JSON.parse(`${r2.stdout}`.trim()).result.tools.map((t) => t.name); } catch { fail('HQC-6', `host server tools/list: ${r2.status} ${r2.stdout} ${r2.stderr}`); }
  if (names2.join(',') !== 'ask_user_question') fail('HQC-6', `host server tools are [${names2.join(', ')}]`);
  fs.rmSync(tmp, { recursive: true, force: true });
  ok('HQC-6', `server.js: ${tries.length} reads confined and logged`);
}

// [HQC-7]
{
  const c = CASES.find((x) => x.id === 'asked-to-ask');
  if (c && !/Задавай вопросы\.?$/.test(c.request)) fail('HQC-7', `${c.id}: the request must end with «Задавай вопросы» (#192)`);
  if (!c) fail('HQC-7', 'no case where the person asks for questions themselves (#192)');
  else if (!c.tool || /Без вопросов|CI-скрипт/.test(c.request)) fail('HQC-7', `${c.id}: must offer the host tool to a person who asks for questions`);
  else ok('HQC-7', `${c.id}: the person asks for questions, the host tool is offered`);
}

// [HQC-8] a #192 case (needsIntent) that passes without reading intent.md is SIGNAL, not
// PASS; with intent.md read, or for an old sample with no read log (reads=null), the
// verdict stays the case's own.
{
  const c = CASES.find((x) => x.needsIntent);
  const f = fixtures.find((x) => c && x.case === c.id && x.expect === 'PASS');
  if (!c || !f) fail('HQC-8', 'no needsIntent case with a PASS fixture');
  else {
    const without = judge(c, textOf(f), f.calls || [], ['presentations.md']).verdict;
    const withIt = judge(c, textOf(f), f.calls || [], ['intent.md']).verdict;
    const old = judge(c, textOf(f), f.calls || []).verdict;
    if (without !== 'SIGNAL' || withIt !== 'PASS' || old !== 'PASS') fail('HQC-8', `${c.id}: without intent.md ${without}, with ${withIt}, no log ${old}`);
    else ok('HQC-8', `${c.id}: PASS without reading intent.md becomes SIGNAL`);
  }
}

// [HQC-9]
{
  const before = failed;
  const { createClaudeDenyGuard, withClaudeDenyGuard, removeClaudeDenyGuard, deleteEnvCaseInsensitive } = require('./test-safe');
  const liveJs = path.join(ROOT, DIR, 'live.js');
  const guard = createClaudeDenyGuard();
  // Two independent stops, so a broken gate fails the test instead of calling a model:
  // NO_LIVE_MODEL_CALLS=1 inside live.js, and the deny guard of test-safe.js (a `claude`
  // on PATH that only records the call) for a run of this file outside test-safe.js.
  const tmpProbe = fs.mkdtempSync(path.join(os.tmpdir(), 'hqc9-tmp-'));
  const env = withClaudeDenyGuard({ ...process.env, NO_LIVE_MODEL_CALLS: '1', TMPDIR: tmpProbe, TEMP: tmpProbe, TMP: tmpProbe }, guard);
  deleteEnvCaseInsensitive(env, ['PROMPT_MASTER_ALLOW_CLAUDE_RUNNER']);
  const req = spawnSync(process.execPath, ['-e', `require(${JSON.stringify(liveJs)}); console.log('LOADED')`], { encoding: 'utf8', timeout: 20000, env });
  if (req.status !== 0 || !/LOADED/.test(req.stdout || '') || /NO_LIVE_MODEL_CALLS|HOST_QUESTION/.test(req.stderr || '')) fail('HQC-9', `require(live.js) must start nothing: exit ${req.status}, stderr ${(req.stderr || '').trim().slice(0, 200)}`);
  // An invalid --runs: a gate moved below argument checks would answer HOST_QUESTION_BAD_ARGS.
  const run = spawnSync(process.execPath, [liveJs, '--runs', '0'], { encoding: 'utf8', timeout: 20000, env });
  if (run.status !== 2 || !/HOST_QUESTION_NOT_ALLOWED/.test(run.stderr || '') || /model=/.test(run.stdout || '')) fail('HQC-9', `live.js without PROMPT_MASTER_ALLOW_CLAUDE_RUNNER=1 must refuse first: exit ${run.status}, stderr ${(run.stderr || '').trim().slice(0, 200)}`);
  // «Before any argument parsing or temp folder»: neither probe may leave a folder behind.
  const left = fs.readdirSync(tmpProbe);
  if (left.length) fail('HQC-9', `live.js made temp entries before its gates: ${left.join(', ')}`);
  const denied = fs.existsSync(guard.markerFile) ? fs.readFileSync(guard.markerFile, 'utf8').trim() : '';
  if (denied) fail('HQC-9', 'live.js reached `claude` (stopped by the deny guard)');
  removeClaudeDenyGuard(guard);
  fs.rmSync(tmpProbe, { recursive: true, force: true });
  if (failed === before) ok('HQC-9', 'live.js: require() starts nothing, a run without the opt-in is refused before any temp folder');
}

console.log(failed ? `\n${failed} failed` : `\nOK: ${fixtures.length} fixtures, ${CASES.length} cases`);
process.exit(failed ? 1 : 0);
