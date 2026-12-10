'use strict';
// One copy of a tree for a whole mutation loop (2026-12-10, pipeline report 3.6).
//
// The piece provers K7, K9, K10 and K11b copied the repository (416 files, 11 MB)
// once per mutation, about 380 copies per fast run; K1, K3, K6 and K8 already copy
// once and restore. This is the shared form of the second scheme, so that a prover
// does not keep its own list of files to restore (SNAP_FILES in K3/K6): restore()
// brings back every file whose size or mtime moved, deletes every file or directory
// the mutation added, and re-creates every file it removed, all from `src`. Then
// verify() walks the tree again and throws if anything still differs from the
// manifest, so a mutation that escaped the restore stops the prover instead of
// leaking into the next mutation.
//
// `src` must not change while the sandbox lives: it is the source of truth.
// Owner (docs/PROCESS.md section 8): the author of the PR that changes this file.

const fs = require('fs');
const os = require('os');
const path = require('path');

const DEFAULT_SKIP = new Set(['.git', 'node_modules', 'dist', '.idea', '.vs']);
// Every file in the sandbox gets this mtime (whole seconds, so utimes sets it
// exactly). A write by a mutation stamps the current time, so it shows up as a
// changed mtime even when the size stays the same and the write lands within the
// file system's timestamp tick after the copy.
const STAMP = new Date('2000-01-01T00:00:00Z');

function copyTree(src, dst, skip) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (skip.has(e.name)) continue;
    const a = path.join(src, e.name);
    const b = path.join(dst, e.name);
    if (e.isDirectory()) copyTree(a, b, skip);
    else if (e.isFile()) { fs.copyFileSync(a, b); fs.utimesSync(b, STAMP, STAMP); }
  }
}

// rel path -> { dir: true } | { size, mtimeMs }
function scan(root) {
  const out = new Map();
  (function walk(rel) {
    for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { out.set(r, { dir: true }); walk(r); }
      else {
        const st = fs.statSync(path.join(root, r));
        out.set(r, { size: st.size, mtimeMs: st.mtimeMs });
      }
    }
  })('');
  return out;
}

function same(a, b) {
  if (!a || !b) return false;
  if (a.dir || b.dir) return Boolean(a.dir && b.dir);
  return a.size === b.size && a.mtimeMs === b.mtimeMs;
}

function createSandbox(src, { prefix = 'pm-sandbox-', skip = DEFAULT_SKIP } = {}) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const dir = path.join(work, 'tree');
  copyTree(src, dir, skip);
  const manifest = scan(dir);

  function putBack(rel) {
    const to = path.join(dir, rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(src, rel), to);
    fs.utimesSync(to, STAMP, STAMP);
  }

  function restore() {
    const now = scan(dir);
    // Extra entries, deepest first so a directory is empty when it goes.
    const extra = [...now.keys()].filter((r) => !manifest.has(r) || (manifest.get(r).dir !== now.get(r).dir));
    extra.sort((a, b) => b.length - a.length);
    for (const r of extra) fs.rmSync(path.join(dir, r), { recursive: true, force: true });
    for (const [r, m] of manifest) {
      if (m.dir) { fs.mkdirSync(path.join(dir, r), { recursive: true }); continue; }
      const cur = now.get(r);
      if (!same(cur, m) || extra.includes(r)) putBack(r);
    }
    return verify();
  }

  function diff() {
    const now = scan(dir);
    const out = [];
    for (const [r, m] of manifest) if (!same(now.get(r), m)) out.push(now.has(r) ? `changed ${r}` : `missing ${r}`);
    for (const r of now.keys()) if (!manifest.has(r)) out.push(`extra ${r}`);
    return out;
  }

  function verify() {
    const d = diff();
    if (d.length) throw new Error(`sandbox not restored: ${d.slice(0, 5).join('; ')}${d.length > 5 ? ` (+${d.length - 5})` : ''}`);
    return true;
  }

  function dispose() { fs.rmSync(work, { recursive: true, force: true }); }

  return { dir, restore, verify, diff, dispose };
}

module.exports = { createSandbox, DEFAULT_SKIP };
