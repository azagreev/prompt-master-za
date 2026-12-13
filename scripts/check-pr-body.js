#!/usr/bin/env node
'use strict';

// CI entry for scripts/lib/pr-body.js (.github/workflows/pr-body.yml). Reads the pull
// request from GITHUB_EVENT_PATH and the changed files from git (base...head, full
// history checked out). Offline; git only.
//   node scripts/check-pr-body.js                      (in Actions)
//   node scripts/check-pr-body.js --body-file F --files-file G [--author A] [--head-ref R]

const fs = require('fs');
const { execFileSync } = require('child_process');
const { prBodyProblems } = require('./lib/pr-body');

function arg(name) {
  const i = process.argv.indexOf(name);
  return i === -1 ? null : process.argv[i + 1];
}

let input;
if (arg('--body-file')) {
  input = {
    body: fs.readFileSync(arg('--body-file'), 'utf8'),
    changedFiles: fs.readFileSync(arg('--files-file'), 'utf8').split('\n').map((l) => l.trim()).filter(Boolean),
    author: arg('--author') || '',
    headRef: arg('--head-ref') || '',
  };
} else {
  const eventPath = process.env.GITHUB_EVENT_PATH;
  if (!eventPath) { console.error('check-pr-body: no GITHUB_EVENT_PATH and no --body-file'); process.exit(2); }
  const pr = JSON.parse(fs.readFileSync(eventPath, 'utf8')).pull_request;
  if (!pr) { console.error('check-pr-body: the event has no pull_request'); process.exit(2); }
  const out = execFileSync('git', ['diff', '--name-only', `${pr.base.sha}...${pr.head.sha}`], { encoding: 'utf8' });
  input = { body: pr.body || '', changedFiles: out.split('\n').filter(Boolean), author: pr.user.login, headRef: pr.head.ref };
}

const r = prBodyProblems(input);
if (r.skip) { console.log(`check-pr-body: skipped, ${r.skip}`); process.exit(0); }
if (r.problems.length) {
  for (const p of r.problems) console.error(`FAIL ${p}`);
  console.error('Fill the description from .github/pull_request_template.md; the check reruns when the description is edited.');
  process.exit(1);
}
console.log(`check-pr-body: OK, level R${r.level}`);
