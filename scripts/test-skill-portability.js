#!/usr/bin/env node
// Portability checks (scripts/lib/skill-portability.js): the real skill passes,
// and each check catches its own mutation. Local files only.

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  BODY_MAX_LINES, FILE_MAX_BYTES, NAME_MAX_CHARS, SKILL_MAX_BYTES, SKILL_MAX_FILES,
  validateSkillFile, validateSkillPackage,
} = require('./lib/skill-portability');

const repoRoot = path.join(__dirname, '..');
let failures = 0;
function check(label, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${ok || !detail ? '' : `\n  ${detail}`}`);
  if (!ok) failures++;
}

// 1. The real skill passes every check.
const runtime = JSON.parse(fs.readFileSync(path.join(repoRoot, 'plugins/prompt-master/runtime-manifest.json'), 'utf8'));
for (const file of [path.join(repoRoot, runtime.root, 'SKILL.md'), path.join(repoRoot, '.agents/skills/prompt-master/SKILL.md')]) {
  const errors = validateSkillFile(file);
  check(`real ${path.relative(repoRoot, file)} passes`, errors.length === 0, errors.join('\n  '));
}
const real = validateSkillPackage(path.join(repoRoot, runtime.root), runtime.files);
check('real packaged skill passes', real.errors.length === 0, real.errors.join('\n  '));

// 2. Each SKILL.md check bites its own mutation.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-portability-'));
const GOOD = '---\nname: my-skill\ndescription: v1.0.0. Does one thing. Use when asked.\n---\n\n# Body\n';
function skillErrors(folder, content) {
  const dir = path.join(tmp, folder);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'SKILL.md');
  fs.writeFileSync(file, content);
  return validateSkillFile(file);
}
check('good fixture passes', skillErrors('my-skill', GOOD).length === 0);
check(`body of exactly ${BODY_MAX_LINES} lines passes`, skillErrors('my-skill', `${GOOD.split('---\n\n')[0]}---\n${'x\n'.repeat(BODY_MAX_LINES)}`).length === 0);
const fileMutations = [
  ['uppercase name', 'my-skill', GOOD.replace('name: my-skill', 'name: My-Skill'), /must match/],
  ['double hyphen in name', 'my--skill', GOOD.replace('name: my-skill', 'name: my--skill'), /must match/],
  [`name over ${NAME_MAX_CHARS} chars`, 'a'.repeat(65), GOOD.replace('name: my-skill', `name: ${'a'.repeat(65)}`), /max 64/],
  ['name differs from folder', 'other-skill', GOOD, /must equal its folder/],
  ['reserved word claude in name', 'claude-helper', GOOD.replace('name: my-skill', 'name: claude-helper'), /reserved word "claude"/],
  ['reserved word anthropic in name', 'anthropic-helper', GOOD.replace('name: my-skill', 'name: anthropic-helper'), /reserved word "anthropic"/],
  ['second name key', 'my-skill', GOOD.replace('name: my-skill', 'name: my-skill\nname: my-skill'), /exactly one name/],
  ['empty quoted description', 'my-skill', GOOD.replace(/description: .*/, 'description: ""'), /one-line/],
  ['CRLF line endings', 'my-skill', GOOD.replace(/\n/g, '\r\n'), /CRLF/],
  ['folded description', 'my-skill', GOOD.replace(/description: .*/, 'description: >\n  Does one thing.'), /one-line/],
  ['description continued on next line', 'my-skill', GOOD.replace(/description: (.*)/, 'description: $1\n  more text'), /one-line/],
  ['angle brackets in description', 'my-skill', GOOD.replace('one thing', 'one <thing>'), /< or >/],
  ['BOM before frontmatter', 'my-skill', `\uFEFF${GOOD}`, /BOM/],
  ['blank line before frontmatter', 'my-skill', `\n${GOOD}`, /line 1/],
  [`body of ${BODY_MAX_LINES + 1} lines`, 'my-skill', `${GOOD.split('---\n\n')[0]}---\n${'x\n'.repeat(BODY_MAX_LINES + 1)}`, /501 lines \(max/],
];
for (const [label, folder, content, expected] of fileMutations) {
  const errors = skillErrors(folder, content);
  check(`mutation caught: ${label}`, errors.some((error) => expected.test(error)), errors.join('\n  ') || '(no errors)');
}

// 3. Each package check bites its own mutation.
function packageErrors(name, files) {
  const dir = path.join(tmp, 'pkg', name);
  for (const [relative, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, relative)), { recursive: true });
    fs.writeFileSync(path.join(dir, relative), content);
  }
  return validateSkillPackage(dir, Object.keys(files)).errors;
}
check('good package passes', packageErrors('good', { 'SKILL.md': GOOD, 'references/a.md': 'text\n' }).length === 0);
const big = 'x'.repeat(FILE_MAX_BYTES + 1);
const many = Object.fromEntries(Array.from({ length: SKILL_MAX_FILES + 1 }, (_, i) => [`r/${i}.md`, 'x']));
const heavy = Object.fromEntries(Array.from({ length: Math.ceil(SKILL_MAX_BYTES / 90000) + 1 }, (_, i) => [`r/${i}.md`, 'x'.repeat(90000)]));
const packageMutations = [
  [`file over ${FILE_MAX_BYTES} bytes`, { 'SKILL.md': GOOD, 'r/big.md': big }, /a file\)/],
  [`skill over ${SKILL_MAX_BYTES} bytes`, heavy, /bytes \(max 1000000\)/],
  [`more than ${SKILL_MAX_FILES} files`, many, /files \(max/],
  ['hidden file', { 'SKILL.md': GOOD, 'r/.hidden': 'x' }, /hidden entries/],
  ['__MACOSX folder', { 'SKILL.md': GOOD, '__MACOSX/a.md': 'x' }, /hidden entries/],
  ['invalid UTF-8', { 'SKILL.md': GOOD, 'r/a.bin': Buffer.from([0xff, 0xfe]) }, /UTF-8 text/],
  ['NUL byte in UTF-8', { 'SKILL.md': GOOD, 'r/a.bin': Buffer.from([0x61, 0x00]) }, /UTF-8 text/],
];
for (const [label, files, expected] of packageMutations) {
  const errors = packageErrors(label.replace(/\W+/g, '-'), files);
  check(`mutation caught: ${label}`, errors.some((error) => expected.test(error)), errors.join('\n  ') || '(no errors)');
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log(failures ? `\n${failures} failure(s)` : '\nAll portability checks bite.');
process.exit(failures ? 1 : 0);
