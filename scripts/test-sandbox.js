#!/usr/bin/env node
'use strict';

// The shared sandbox of the piece provers (scripts/w1-harness/lib/sandbox.js;
// docs/PROCESS.md section 8, owner there). The provers K7, K9, K10 and K11b run
// every mutation in one copy of a tree and call restore() after it, so the next
// mutation must start from the same bytes. Each case below makes one kind of
// change a mutation makes and checks that restore() undoes it:
//
//   [SB-EDIT]     an edited file, also with the same size right after the copy;
//   [SB-ADD]      an added file and an added directory with files in it;
//   [SB-DEL]      a deleted file and a deleted directory;
//   [SB-TYPE]     a file replaced by a directory or by a symlink of the same name,
//                 and a broken symlink added by a mutation;
//   [SB-RENAME]   a file renamed over another of the same size, and a swap of two;
//   [SB-MODE]     a file made read-only;
//   [SB-VERIFY]   verify() reports a change that was not restored, and restore()
//                 fails when it cannot bring the tree back;
//   [SB-SRC]      src is not touched, dispose() removes the sandbox, a failed copy
//                 leaves nothing behind.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { createSandbox } = require('./w1-harness/lib/sandbox');

let failed = 0;
function check(tag, cond, msg) {
  if (cond) console.log(`PASS [${tag}] ${msg}`);
  else { failed++; console.log(`FAIL [${tag}] ${msg}`); }
}

function snapshot(root) {
  const out = {};
  (function walk(rel) {
    for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { out[`${r}/`] = ''; walk(r); }
      else out[r] = `${(fs.statSync(path.join(root, r)).mode & 0o777).toString(8)} ${fs.readFileSync(path.join(root, r), 'utf8')}`;
    }
  })('');
  return JSON.stringify(out, Object.keys(out).sort());
}

const src = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-sandbox-test-src-'));
fs.mkdirSync(path.join(src, 'a/b'), { recursive: true });
fs.writeFileSync(path.join(src, 'top.md'), 'alpha\n');
fs.writeFileSync(path.join(src, 'a/one.json'), '{"x":1}\n');
fs.writeFileSync(path.join(src, 'a/b/two.txt'), 'two\n');
fs.writeFileSync(path.join(src, 'a/b/six.txt'), 'six\n');
fs.mkdirSync(path.join(src, 'empty'));
fs.mkdirSync(path.join(src, '.git'));
fs.writeFileSync(path.join(src, '.git/HEAD'), 'ref\n');
const want = snapshot(src);

const sb = createSandbox(src, { prefix: 'pm-sandbox-test-' });
try {
const d = sb.dir;
const fresh = snapshot(d);
const srcNoGit = JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(want)).filter(([k]) => !k.startsWith('.git'))));
check('SB-SRC', fresh === srcNoGit, 'the copy equals src without .git');

function round(tag, msg, mutate) {
  mutate();
  let err = null;
  try { sb.restore(); } catch (e) { err = e; }
  check(tag, !err && snapshot(d) === fresh, `${msg}${err ? ` (${err.message})` : ''}`);
}

round('SB-EDIT', 'an edit with a new size is undone', () => fs.appendFileSync(path.join(d, 'top.md'), 'more\n'));
round('SB-EDIT', 'a same-size edit right after the copy is undone', () => fs.writeFileSync(path.join(d, 'a/one.json'), '{"x":2}\n'));
round('SB-ADD', 'an added file is removed', () => fs.writeFileSync(path.join(d, 'new.md'), 'x'));
round('SB-ADD', 'an added directory with files is removed', () => { fs.mkdirSync(path.join(d, 'n/m'), { recursive: true }); fs.writeFileSync(path.join(d, 'n/m/f'), 'x'); });
round('SB-DEL', 'a deleted file comes back', () => fs.rmSync(path.join(d, 'a/b/two.txt')));
round('SB-DEL', 'a deleted directory comes back', () => fs.rmSync(path.join(d, 'a'), { recursive: true }));
round('SB-TYPE', 'a file replaced by a directory comes back', () => { fs.rmSync(path.join(d, 'top.md')); fs.mkdirSync(path.join(d, 'top.md')); fs.writeFileSync(path.join(d, 'top.md/x'), 'x'); });
round('SB-DEL', 'a deleted empty directory comes back', () => fs.rmdirSync(path.join(d, 'empty')));
// Windows without Developer Mode refuses symlinks (EPERM): there a mutation cannot make one either.
let canLink = true;
try { fs.symlinkSync(path.join(src, 'top.md'), path.join(os.tmpdir(), `pm-sandbox-link-${process.pid}`)); fs.rmSync(path.join(os.tmpdir(), `pm-sandbox-link-${process.pid}`)); } catch { canLink = false; }
if (canLink) round('SB-TYPE', 'a file replaced by a symlink to a same-size file comes back', () => { fs.rmSync(path.join(d, 'a/b/two.txt')); fs.symlinkSync(path.join(d, 'a/b/six.txt'), path.join(d, 'a/b/two.txt')); });
if (canLink) round('SB-TYPE', 'a broken symlink added by a mutation is removed', () => fs.symlinkSync(path.join(d, 'nowhere'), path.join(d, 'a/dangling')));
else console.log('SKIP [SB-TYPE] symlinks are not allowed here');
round('SB-RENAME', 'a file renamed over another of the same size comes back', () => fs.renameSync(path.join(d, 'a/b/six.txt'), path.join(d, 'a/b/two.txt')));
round('SB-RENAME', 'a swap of two files of the same size is undone', () => { fs.renameSync(path.join(d, 'a/b/six.txt'), path.join(d, 'tmp')); fs.renameSync(path.join(d, 'a/b/two.txt'), path.join(d, 'a/b/six.txt')); fs.renameSync(path.join(d, 'tmp'), path.join(d, 'a/b/two.txt')); });
round('SB-MODE', 'a read-only file is made writable again', () => fs.chmodSync(path.join(d, 'top.md'), 0o444));
round('SB-EDIT', 'many rounds in a row stay clean', () => { for (let i = 0; i < 5; i++) { fs.writeFileSync(path.join(d, 'top.md'), `beta${i}\n`); sb.restore(); } fs.writeFileSync(path.join(d, 'top.md'), 'gamma\n'); });

fs.writeFileSync(path.join(d, 'top.md'), 'omega\n');
let threw = false;
try { sb.verify(); } catch (e) { threw = /changed top\.md/.test(e.message); }
check('SB-VERIFY', threw, 'verify() reports an edit that was not restored');
check('SB-VERIFY', sb.diff().includes('changed top.md'), 'diff() names the changed file');
sb.restore();
check('SB-SRC', snapshot(src) === want, 'src is not touched by mutations or restore');

// restore() must fail when it cannot bring the tree back: here src itself moved.
fs.writeFileSync(path.join(src, 'top.md'), 'alpha, longer now\n');
fs.writeFileSync(path.join(d, 'top.md'), 'x');
let failedLoud = false;
try { sb.restore(); } catch (e) { failedLoud = /changed top\.md/.test(e.message); }
check('SB-VERIFY', failedLoud, 'restore() throws when the tree differs after it');
} finally {
  sb.dispose();
  check('SB-SRC', !fs.existsSync(sb.dir), 'dispose() removes the sandbox');
  fs.rmSync(src, { recursive: true, force: true });
}

// A copy that fails leaves no work directory behind.
const failPrefix = `pm-sandbox-fail-${process.pid}-`;
let copyThrew = false;
try { createSandbox(path.join(os.tmpdir(), `pm-sandbox-no-such-${process.pid}`), { prefix: failPrefix }); } catch { copyThrew = true; }
check('SB-SRC', copyThrew && !fs.readdirSync(os.tmpdir()).some((n) => n.startsWith(failPrefix)), 'a failed copy throws and removes its work directory');

if (failed) { console.log(`FAIL: ${failed} sandbox check(s) failed`); process.exit(1); }
console.log('OK: sandbox restores every kind of change');
