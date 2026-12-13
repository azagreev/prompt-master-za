#!/usr/bin/env node
'use strict';

// Cases for scripts/lib/pr-body.js and its CI wiring (docs/PROCESS.md section 1).
// Offline; one subprocess per CLI case (node scripts/check-pr-body.js with files).

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { prBodyProblems } = require('./lib/pr-body');

const ROOT = path.resolve(__dirname, '..');
const SKILL = ['plugins/prompt-master/skills/prompt-master/SKILL.md'];
const FULL = 'Уровень: R1\n\n## Чем проверено\nfast 59/59\n\n## Что не проверено\ngrok.com\n\n## Документация\nне нужно: README не описывает загрузчик\n\n## Ревью\nFable р.1';
let failed = 0;
const check = (name, ok, why = '') => { if (ok) console.log(`PASS ${name}`); else { failed++; console.error(`FAIL ${name}${why ? `: ${why}` : ''}`); } };
const run = (o) => prBodyProblems({ changedFiles: SKILL, ...o });

// Scope.
check('PB-01 docs-only PR is skipped', run({ body: '', changedFiles: ['docs/PROCESS.md', 'scripts/lint.js'] }).skip !== null);
check('PB-02 a fact-registry-only PR is skipped', run({ body: '', changedFiles: ['plugins/prompt-master/skills/prompt-master/references/facts/openai.json'] }).skip !== null);
check('PB-03 a bot author does not skip a skill change', run({ body: '', author: 'github-actions[bot]' }).problems.length > 0);
check('PB-04 a registry/* branch does not skip a skill change', run({ body: '', headRef: 'registry/auto-refresh' }).problems.length > 0);
check('PB-05 a hook change is in scope', run({ body: '', changedFiles: ['plugins/prompt-master/hooks/multi-agent-detect.js'] }).problems.length > 0);

// Level.
check('PB-10 no level line fails (PR 177 shape)', run({ body: 'Closes #176. Проверено владельцем в grok.com: 3 из 3.' }).problems.some((p) => /Уровень/.test(p)));
check('PB-11 the unfilled template fails («R?»)', run({ body: fs.readFileSync(path.join(ROOT, '.github/pull_request_template.md'), 'utf8') }).problems.some((p) => /Уровень/.test(p)));
check('PB-12 R0 with the level line only passes', run({ body: 'Уровень: R0' }).problems.length === 0);
check('PB-13 «Уровень: R2 (поднят ревьюером…)» reads R2', run({ body: 'Уровень: R2 (поднят ревьюером в раунде 1 с заявленного R1)' }).level === 2);
check('PB-14 two level lines: the higher one counts', run({ body: 'Уровень: R1\nУровень: R2' }).level === 2);
check('PB-15 a level inside a sentence does not count', run({ body: 'Автор писал Уровень: R1 в чате' }).level === null);
check('PB-16 a level inside an HTML comment does not count', run({ body: 'Уровень: R0\n<!--\nУровень: R3 пример\n-->' }).level === 0 && run({ body: '<!-- Уровень: R0 -->' }).level === null);
for (const line of ['**Уровень:** R1', '- Уровень: `R1`', 'уровень: р1', '## Уровень: R1', 'Уровень: **R1**']) {
  check(`PB-17 «${line}» reads R1`, run({ body: line }).level === 1, String(run({ body: line }).level));
}
check('PB-18 a range «R1–R2» reads its upper end', run({ body: 'Уровень: R1–R2' }).level === 2);
check('PB-19 «Уровень: R0 (не R1)» reads R0', run({ body: 'Уровень: R0 (не R1)' }).level === 0);

// Sections for R1 and above.
check('PB-20 R1 with all sections passes', run({ body: FULL }).problems.length === 0);
for (const [id, name] of [['PB-21', 'Чем проверено'], ['PB-22', 'Что не проверено'], ['PB-23', 'Ревью'], ['PB-23b', 'Документация']]) {
  const body = FULL.replace(new RegExp(`## ${name}\\n[^\\n]*`), '');
  check(`${id} R1 without «${name}» fails`, run({ body }).problems.length === 1, JSON.stringify(run({ body }).problems));
}
check('PB-24 «Ревью:» as a line counts', run({ body: 'Уровень: R1\nЧем проверено: fast\nНе проверено: grok.com\nДокументация: не нужно\nРевью: Fable р.1' }).problems.length === 0);
check('PB-27 a list item «- **Не проверено:** …» counts', run({ body: 'Уровень: R1\n## Чем проверено\nfast\n- **Не проверено:** grok.com\n- **Документация:** README обновлён\n## Ревью\nFable' }).problems.length === 0);
check('PB-28 the template with R1 and empty sections fails', run({ body: fs.readFileSync(path.join(ROOT, '.github/pull_request_template.md'), 'utf8').replace('Уровень: R?', 'Уровень: R1') }).problems.length === 4);
check('PB-29 «## 1. **Ревью**» is a heading', run({ body: FULL.replace('## Ревью', '## 1. **Ревью**') }).problems.length === 0);
check('PB-27b an empty «- **Чем проверено:**» does not borrow the next item', run({ body: 'Уровень: R1\n- **Чем проверено:**\n- **Не проверено:** grok.com\n- **Документация:** не нужно\n- **Ревью:** Fable' }).problems.length === 1);
check('PB-27c «**Ревью:**» owns the list below it', run({ body: 'Уровень: R1\nЧем проверено: fast\nНе проверено: grok.com\nДокументация: не нужно\n**Ревью:**\n- Fable р.1: 2 важных\n- ocr: 1' }).problems.length === 0);
check('PB-27d «Ревью:» owns a paragraph after a blank line', run({ body: 'Уровень: R1\nЧем проверено: fast\nНе проверено: grok.com\nДокументация: не нужно\nРевью:\n\nFable р.1, замечаний нет' }).problems.length === 0);
check('PB-26b «Документация не нужна: причина» counts', run({ body: FULL.replace('## Документация\nне нужно: README не описывает загрузчик', 'Документация не нужна: README не описывает загрузчик') }).problems.length === 0);
check('PB-26c «Документация не нужна, …» inside a sentence is not a section', run({ body: FULL.replace('## Документация\nне нужно: README не описывает загрузчик', 'Документация не нужна, README не описывает загрузчик') }).problems.length === 1);
check('PB-25 CRLF bodies pass', run({ body: FULL.replace(/\n/g, '\r\n') }).problems.length === 0);
check('PB-26 the word inside a sentence is not a section', run({ body: 'Уровень: R1\nРевью Fable прошло, чем проверено — fast, не проверено ничего, документация не нужна' }).problems.length === 4);

// CLI.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pr-body-'));
try {
  const bodyFile = path.join(dir, 'body.md');
  const filesFile = path.join(dir, 'files.txt');
  fs.writeFileSync(filesFile, `${SKILL[0]}\n`);
  fs.writeFileSync(bodyFile, 'нет уровня');
  let r = spawnSync(process.execPath, ['scripts/check-pr-body.js', '--body-file', bodyFile, '--files-file', filesFile], { cwd: ROOT, encoding: 'utf8' });
  check('PB-30 CLI exits 1 and names the problem', r.status === 1 && /Уровень/.test(r.stderr), `${r.status} ${r.stderr}`);
  fs.writeFileSync(bodyFile, FULL);
  r = spawnSync(process.execPath, ['scripts/check-pr-body.js', '--body-file', bodyFile, '--files-file', filesFile], { cwd: ROOT, encoding: 'utf8' });
  check('PB-31 CLI exits 0 on a full body', r.status === 0, `${r.status} ${r.stderr}`);
  r = spawnSync(process.execPath, ['scripts/check-pr-body.js', '--body-file', bodyFile], { cwd: ROOT, encoding: 'utf8' });
  check('PB-33 --body-file without --files-file is a usage error', r.status === 2 && /--files-file/.test(r.stderr), `${r.status} ${r.stderr}`);
  // Event mode: git diff --no-renames -z over a real range. HEAD~1..HEAD of this repo is
  // whatever the last commit is, so only the wiring is asserted: exit 0 or 1, never 2.
  // test-safe.js replaces PATH with a guard directory and passes git as PROMPT_MASTER_SAFE_GIT.
  const git = process.env.PROMPT_MASTER_SAFE_GIT || 'git';
  const head = (spawnSync(git, ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).stdout || '').trim();
  const base = (spawnSync(git, ['rev-parse', 'HEAD~1'], { cwd: ROOT, encoding: 'utf8' }).stdout || '').trim();
  if (head && base) {
    const ev = path.join(dir, 'event.json');
    fs.writeFileSync(ev, JSON.stringify({ pull_request: { body: FULL, base: { sha: base }, head: { sha: head } } }));
    r = spawnSync(process.execPath, ['scripts/check-pr-body.js'], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, GITHUB_EVENT_PATH: ev } });
    check('PB-32 event mode reads the diff and decides', r.status === 0 && /check-pr-body: (OK|skipped)/.test(r.stdout), `${r.status} ${r.stdout}${r.stderr}`);
  } else console.log('SKIP PB-32 no git history (shallow clone without a parent)');

  // PB-34: a move out of plugins/ of a file with a Cyrillic path, in a throwaway repo.
  // Default git diff would list only docs/… (rename) and quote the old path (quotePath).
  const repo = path.join(dir, 'repo');
  const g = (...a) => spawnSync(git, a, { cwd: repo, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });
  fs.mkdirSync(path.join(repo, 'plugins', 'правила'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'plugins', 'правила', 'вопрос.md'), 'одно правило\n'.repeat(20));
  const ok = g('init', '-q').status === 0 && g('add', '.').status === 0 && g('commit', '-qm', 'a').status === 0;
  fs.mkdirSync(path.join(repo, 'docs'));
  const moved = ok && g('mv', 'plugins/правила/вопрос.md', 'docs/вопрос.md').status === 0 && g('commit', '-qm', 'b').status === 0;
  if (moved) {
    const ev2 = path.join(dir, 'event2.json');
    fs.writeFileSync(ev2, JSON.stringify({ pull_request: { body: 'нет уровня', base: { sha: g('rev-parse', 'HEAD~1').stdout.trim() }, head: { sha: g('rev-parse', 'HEAD').stdout.trim() } } }));
    r = spawnSync(process.execPath, [path.join(ROOT, 'scripts/check-pr-body.js')], { cwd: repo, encoding: 'utf8', env: { ...process.env, GITHUB_EVENT_PATH: ev2 } });
    check('PB-34 a move of a Cyrillic path out of plugins/ is in scope', r.status === 1 && /Уровень/.test(r.stderr), `${r.status} ${r.stdout}${r.stderr}`);
  } else check('PB-34 throwaway git repo', false, 'git init/commit failed');
} finally { fs.rmSync(dir, { recursive: true, force: true }); }

// Wiring.
const wf = fs.readFileSync(path.join(ROOT, '.github/workflows/pr-body.yml'), 'utf8');
check('PB-40 the workflow runs on description edits', /types:\s*\[[^\]]*\bedited\b[^\]]*\]/.test(wf));
check('PB-41 the workflow runs the checker from the base commit', /git worktree add --detach "\$RUNNER_TEMP\/base" "\$BASE_SHA"/.test(wf) && /node "\$RUNNER_TEMP\/base\/scripts\/check-pr-body\.js"/.test(wf));
check('PB-43 the base sha reaches the shell through env, not inline', /BASE_SHA: \$\{\{ github\.event\.pull_request\.base\.sha \}\}/.test(wf) && !/run:[^\n]*\$\{\{/.test(wf));
check('PB-42 the workflow fetches full history (base...head diff)', /fetch-depth: 0/.test(wf));

console.log(`\n${failed ? 'FAILED' : 'OK'}: test-pr-body ${failed} failed`);
process.exit(failed ? 1 : 0);
