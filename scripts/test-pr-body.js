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
const FULL = 'Уровень: R1\n\n## Чем проверено\nfast 59/59\n\n## Что не проверено\ngrok.com\n\n## Ревью\nFable р.1';
let failed = 0;
const check = (name, ok, why = '') => { if (ok) console.log(`PASS ${name}`); else { failed++; console.error(`FAIL ${name}${why ? `: ${why}` : ''}`); } };
const run = (o) => prBodyProblems({ changedFiles: SKILL, ...o });

// Scope.
check('PB-01 docs-only PR is skipped', run({ body: '', changedFiles: ['docs/PROCESS.md', 'scripts/lint.js'] }).skip !== null);
check('PB-02 a fact-registry-only PR is skipped', run({ body: '', changedFiles: ['plugins/prompt-master/skills/prompt-master/references/facts/openai.json'] }).skip !== null);
check('PB-03 a bot author is skipped', run({ body: '', author: 'github-actions[bot]' }).skip !== null);
check('PB-04 a registry/* branch is skipped', run({ body: '', headRef: 'registry/auto-refresh' }).skip !== null);
check('PB-05 a hook change is in scope', run({ body: '', changedFiles: ['plugins/prompt-master/hooks/multi-agent-detect.js'] }).problems.length > 0);

// Level.
check('PB-10 no level line fails (PR 177 shape)', run({ body: 'Closes #176. Проверено владельцем в grok.com: 3 из 3.' }).problems.some((p) => /Уровень/.test(p)));
check('PB-11 the unfilled template fails («R?»)', run({ body: fs.readFileSync(path.join(ROOT, '.github/pull_request_template.md'), 'utf8') }).problems.some((p) => /Уровень/.test(p)));
check('PB-12 R0 with the level line only passes', run({ body: 'Уровень: R0' }).problems.length === 0);
check('PB-13 «Уровень: R2 (поднят ревьюером…)» reads R2', run({ body: 'Уровень: R2 (поднят ревьюером в раунде 1 с заявленного R1)' }).level === 2);
check('PB-14 two level lines: the higher one counts', run({ body: 'Уровень: R1\nУровень: R2' }).level === 2);
check('PB-15 a level inside a sentence does not count', run({ body: 'Автор писал Уровень: R1 в чате' }).level === null);

// Sections for R1 and above.
check('PB-20 R1 with all sections passes', run({ body: FULL }).problems.length === 0);
for (const [id, name] of [['PB-21', 'Чем проверено'], ['PB-22', 'Что не проверено'], ['PB-23', 'Ревью']]) {
  const body = FULL.replace(new RegExp(`## ${name}\\n[^\\n]*`), '');
  check(`${id} R1 without «${name}» fails`, run({ body }).problems.length === 1, JSON.stringify(run({ body }).problems));
}
check('PB-24 «Ревью:» as a line counts', run({ body: 'Уровень: R1\nЧем проверено: fast\nНе проверено: grok.com\nРевью: Fable р.1' }).problems.length === 0);
check('PB-27 a list item «- **Не проверено:** …» counts', run({ body: 'Уровень: R1\n## Чем проверено\nfast\n- **Не проверено:** grok.com\n## Ревью\nFable' }).problems.length === 0);
check('PB-25 CRLF bodies pass', run({ body: FULL.replace(/\n/g, '\r\n') }).problems.length === 0);
check('PB-26 the word inside a sentence is not a section', run({ body: 'Уровень: R1\nРевью Fable прошло, чем проверено — fast, не проверено ничего' }).problems.length === 3);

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
} finally { fs.rmSync(dir, { recursive: true, force: true }); }

// Wiring.
const wf = fs.readFileSync(path.join(ROOT, '.github/workflows/pr-body.yml'), 'utf8');
check('PB-40 the workflow runs on description edits', /types:\s*\[[^\]]*\bedited\b[^\]]*\]/.test(wf));
check('PB-41 the workflow runs the checker', /run: node scripts\/check-pr-body\.js\s*$/m.test(wf));
check('PB-42 the workflow fetches full history (base...head diff)', /fetch-depth: 0/.test(wf));

console.log(`\n${failed ? 'FAILED' : 'OK'}: test-pr-body ${failed} failed`);
process.exit(failed ? 1 : 0);
