#!/usr/bin/env node
// Golden-сценарии поведения prompt-master.
//
// Прогоняет запросы из tests/golden/scenarios.json через headless Claude
// (`claude -p`) с SKILL.md, поданным как дополнительный системный промпт, и
// проверяет инварианты ответа (mustMatch / mustNotMatch, regex с флагом i).
//
// Это приближение: из references/ раннер подаёт только intent.md (если он
// есть); остальные файлы модель прочитает, только если сама решит и сможет,
// поэтому прочие инварианты опираются на правила, живущие в SKILL.md.
// Вердикт по ярусам — ниже.
//
// Ярусы (план 2026-12): у сценария может быть поле tier — ярус каждого
// утверждения. Провал утверждения яруса form — ASSERT_FAIL (считается в
// failed и в коде выхода); провал только утверждений яруса meaning — SIGNAL:
// печатается для ручного разбора, в failed не входит. Сценарии без tier —
// всё form, как раньше. Сводка: строка SUMMARY и строка TIERS.
//
// Использование:
//   PROMPT_MASTER_ALLOW_CLAUDE_RUNNER=1 node scripts/run-golden.js --only id
//   PROMPT_MASTER_ALLOW_CLAUDE_RUNNER=1 node scripts/run-golden.js --max-scenarios 3
//   PROMPT_MASTER_ALLOW_CLAUDE_RUNNER=1 PROMPT_MASTER_ALLOW_FULL_GOLDEN=1 node scripts/run-golden.js
//
// ВНИМАНИЕ: каждый сценарий = реальный вызов модели (расходует API/подписку).
// Не гоняется в CI. Запуск требует явного opt-in через переменную окружения.

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { goldenVerdict } = require('./golden-assertions');

const repoRoot = path.join(__dirname, '..');
const skillPath = path.join(
  repoRoot,
  'plugins/prompt-master/skills/prompt-master/SKILL.md'
);
// references/intent.md (план 2026-12): если файл есть, он подаётся модели вместе
// с SKILL.md. В живой сессии скилл открывает его сам по условию загрузки; здесь
// он подаётся всегда, поэтому прогон проверяет, работают ли правила, когда их
// прочитали, а не решит ли модель их прочитать.
const intentPath = path.join(
  repoRoot,
  'plugins/prompt-master/skills/prompt-master/references/intent.md'
);
const scenariosPath = path.join(repoRoot, 'tests/golden/scenarios.json');

function argValue(name) {
  const idx = process.argv.indexOf(name);
  return idx !== -1 ? process.argv[idx + 1] : null;
}

function positiveInt(value, label) {
  if (value == null) return null;
  if (!/^\d+$/.test(String(value)) || Number(value) < 1) {
    console.error(`${label} must be a positive integer`);
    process.exit(2);
  }
  return Number(value);
}

function resolveClaudeInvocation(env = process.env) {
  const testScript = env.PROMPT_MASTER_TEST_CLAUDE_SCRIPT;
  if (!testScript) {
    const command = env.PROMPT_MASTER_CLAUDE_BIN || 'claude';
    return { command, prefixArgs: [], label: command, testAdapter: false };
  }
  if (env.PROMPT_MASTER_CLAUDE_BIN) {
    throw new Error('PROMPT_MASTER_TEST_CLAUDE_SCRIPT cannot be combined with PROMPT_MASTER_CLAUDE_BIN');
  }
  if (!path.isAbsolute(testScript)) {
    throw new Error('PROMPT_MASTER_TEST_CLAUDE_SCRIPT must be an absolute path');
  }
  let stat;
  try { stat = fs.statSync(testScript); }
  catch (error) { throw new Error(`PROMPT_MASTER_TEST_CLAUDE_SCRIPT is unavailable: ${error.code || error.message}`); }
  if (!stat.isFile()) throw new Error('PROMPT_MASTER_TEST_CLAUDE_SCRIPT must point to a file');
  return {
    command: process.execPath,
    prefixArgs: [testScript],
    label: `${process.execPath} ${testScript}`,
    testAdapter: true,
  };
}

// Windows caps a process command line at 32767 chars (CreateProcess), and other
// OSes have their own limits. Keep a conservative margin so neither a single
// argument nor the whole argv can approach it. SKILL.md is handed to claude by
// file path (--append-system-prompt-file), so this guard must never fire in
// normal operation; if it does, a caller reverted to inlining a large value and
// would otherwise crash with a cryptic ENAMETOOLONG.
const SAFE_ARG_BYTES = 30000;

function assertArgvWithinArgLimit(argv) {
  let total = 0;
  for (const arg of argv) {
    const bytes = Buffer.byteLength(String(arg), 'utf8');
    total += bytes + 1;
    if (bytes > SAFE_ARG_BYTES) {
      throw new Error(
        `A single command-line argument is ${bytes} bytes, over the safe limit of ${SAFE_ARG_BYTES}. ` +
        'Large content (for example SKILL.md) must be passed by file path via --append-system-prompt-file, ' +
        'never inlined on the command line, or the OS rejects the spawn with ENAMETOOLONG ' +
        '(Windows CreateProcess caps the command line at 32767 chars).'
      );
    }
  }
  if (total > SAFE_ARG_BYTES) {
    throw new Error(
      `The assembled command line is ${total} bytes, over the safe limit of ${SAFE_ARG_BYTES}. ` +
      'Pass large inputs by file path instead of inlining them.'
    );
  }
}

const only = argValue('--only');
const maxScenarios = positiveInt(argValue('--max-scenarios'), '--max-scenarios');
const model = process.env.GOLDEN_MODEL || 'sonnet';
const perScenarioTimeoutMs =
  positiveInt(process.env.PROMPT_MASTER_SCENARIO_TIMEOUT_MS, 'PROMPT_MASTER_SCENARIO_TIMEOUT_MS') || 300000;
const suiteTimeoutMs =
  positiveInt(process.env.PROMPT_MASTER_SUITE_TIMEOUT_MS, 'PROMPT_MASTER_SUITE_TIMEOUT_MS') || 600000;
const maxLiveCalls = positiveInt(process.env.PROMPT_MASTER_MAX_LIVE_CALLS, 'PROMPT_MASTER_MAX_LIVE_CALLS');

if (process.env.NO_LIVE_MODEL_CALLS === '1') {
  console.error(
    [
      'Refusing to run Claude golden scenarios.',
      '',
      'NO_LIVE_MODEL_CALLS=1 is set for safe verification environments.',
      'Unset it only for an explicitly authorized live eval.',
    ].join('\n')
  );
  process.exit(2);
}

if (process.env.PROMPT_MASTER_ALLOW_CLAUDE_RUNNER !== '1') {
  console.error(
    [
      'Refusing to run Claude golden scenarios.',
      '',
      'This script calls `claude -p` once per scenario and can trigger account,',
      'quota, billing, or abuse-detection side effects. It is disabled by default.',
      '',
      'To run it anyway, explicitly set:',
      '  PROMPT_MASTER_ALLOW_CLAUDE_RUNNER=1 node scripts/run-golden.js --only <id>',
    ].join('\n')
  );
  process.exit(2);
}

if (!only && !maxScenarios && process.env.PROMPT_MASTER_ALLOW_FULL_GOLDEN !== '1') {
  console.error(
    [
      'Refusing to run the full live golden suite.',
      '',
      'Use --only <id> or --max-scenarios <n> for bounded live evals.',
      'To run every scenario anyway, set PROMPT_MASTER_ALLOW_FULL_GOLDEN=1 as a second explicit opt-in.',
    ].join('\n')
  );
  process.exit(2);
}

const skillOnly = fs.readFileSync(skillPath, 'utf8');
const intentText = fs.existsSync(intentPath) ? fs.readFileSync(intentPath, 'utf8') : null;
const skill = intentText == null
  ? skillOnly
  : `${skillOnly}\n\n<!-- references/intent.md, staged by scripts/run-golden.js -->\n${intentText}`;
const stagedParts = intentText == null ? 'SKILL.md' : 'SKILL.md + references/intent.md';
const { scenarios } = JSON.parse(fs.readFileSync(scenariosPath, 'utf8'));

let toRun = only ? scenarios.filter((s) => s.id === only) : scenarios;
if (maxScenarios) toRun = toRun.slice(0, maxScenarios);
if (!toRun.length) {
  console.error(`No scenario matches --only ${only}`);
  process.exit(2);
}
if (maxLiveCalls && toRun.length > maxLiveCalls) {
  console.error(`Refusing ${toRun.length} live call(s); PROMPT_MASTER_MAX_LIVE_CALLS=${maxLiveCalls}`);
  process.exit(2);
}

let claudeInvocation;
try { claudeInvocation = resolveClaudeInvocation(); }
catch (error) {
  console.error(`Invalid Claude runner configuration: ${error.message}`);
  process.exit(2);
}

console.log(
  `Running ${toRun.length} ${claudeInvocation.testAdapter ? 'fake ' : 'live '}golden scenario(s), ` +
  `model=${model}, claude=${claudeInvocation.label}\n`
);

let executed = 0;
let passed = 0;
let failed = 0;
let signals = 0;
const tierFailures = { form: 0, meaning: 0 };
const suiteStarted = Date.now();

// Stage SKILL.md as a file so its full content never lands on the command line
// (see assertArgvWithinArgLimit / the Windows 32767-char cap). claude reads it
// via --append-system-prompt-file, preserving the same append semantics as the
// previous inline --append-system-prompt while removing the OS arg-length risk.
const skillBytes = Buffer.byteLength(skill, 'utf8');
const promptDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prompt-master-skill-'));
const skillPromptFile = path.join(promptDir, 'append-system-prompt.md');
fs.writeFileSync(skillPromptFile, skill, 'utf8');
// Clean up on every exit path, including the deny-guard throw in safe tests.
process.on('exit', () => {
  try { fs.rmSync(promptDir, { recursive: true, force: true }); } catch { /* best effort */ }
});
console.log(`System prompt: ${skillBytes} B (${stagedParts}) staged to a temp file, passed via --append-system-prompt-file (arg-limit safe).`);

for (const s of toRun) {
  if (Date.now() - suiteStarted > suiteTimeoutMs) {
    console.log(`SUITE_TIMEOUT after ${Date.now() - suiteStarted}ms; remaining=${toRun.length - executed}`);
    break;
  }
  executed++;
  const started = Date.now();
  process.stdout.write(`— ${s.id} (${model}) … `);
  const args = [...claudeInvocation.prefixArgs, '-p', s.request, '--append-system-prompt-file', skillPromptFile, '--model', model];
  assertArgvWithinArgLimit(args);
  const res = spawnSync(
    claudeInvocation.command,
    args,
    { encoding: 'utf8', timeout: perScenarioTimeoutMs, maxBuffer: 10 * 1024 * 1024 }
  );
  const elapsed = Date.now() - started;
  if (res.error || res.status !== 0) {
    const stderr = res.stderr || '';
    let kind = 'MODEL_ERROR';
    if (res.error?.code === 'ETIMEDOUT') kind = 'TIMEOUT';
    else if (res.error?.code === 'ENOENT' || res.error?.code === 'EPERM' || /not logged in/i.test(stderr)) {
      kind = 'ENV_ERROR';
    }
    console.log(`${kind} after ${elapsed}ms (claude exit ${res.status}): ${res.error || stderr}`);
    failed++;
    continue;
  }
  const out = res.stdout || '';
  const v = goldenVerdict(s, out);
  if (v.form.length) tierFailures.form++;
  if (v.meaning.length) tierFailures.meaning++;
  if (v.verdict !== 'PASS') {
    if (v.verdict === 'ASSERT_FAIL') failed++;
    else { passed++; signals++; }
    console.log(v.verdict === 'ASSERT_FAIL' ? `ASSERT_FAIL after ${elapsed}ms` : `SIGNAL after ${elapsed}ms (meaning tier only; review by hand, not a failure)`);
    console.log(`    id: ${s.id}`);
    console.log(`    model: ${model}`);
    console.log(`    why: ${s.why}`);
    for (const p of v.form) console.log(`    [form] ${p}`);
    for (const p of v.meaning) console.log(`    [meaning] ${p}`);
    console.log(`    --- output (first 500 chars) ---`);
    console.log(
      out
        .slice(0, 500)
        .split('\n')
        .map((l) => `    | ${l}`)
        .join('\n')
    );
  } else {
    passed++;
    console.log(`PASS (${elapsed}ms)`);
  }
}

const notRun = toRun.length - executed;
console.log(`\nSUMMARY planned=${toRun.length} executed=${executed} passed=${passed} failed=${failed} not_run=${notRun} signals=${signals}`);
console.log(`TIERS form: ${tierFailures.form} scenario(s) failed (criterion); meaning: ${tierFailures.meaning} scenario(s) with a signal (review by hand)`);
process.exit(failed || notRun ? 1 : 0);
