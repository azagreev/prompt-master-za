'use strict';
// One copy of a tree for a whole mutation loop (2026-12-10, pipeline report 3.6).
//
// The piece provers K7, K9, K10 and K11b copied the repository (416 files, 11 MB)
// once per mutation, about 380 copies per fast run; K1, K3, K6 and K8 already copy
// once and restore. This is the shared form of the second scheme, so that a prover
// does not keep its own list of files to restore (SNAP_FILES in K3/K6): restore()
// brings back every file whose size, mtime or mode moved or whose type changed, deletes every file or directory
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
// Every file in the sandbox gets its own mtime: whole seconds from this base, one
// second per file (utimes sets whole seconds exactly). A write by a mutation
// stamps the current time, so it shows up even when the size stays the same and
// the write lands within the file system's timestamp tick after the copy; a
// rename or a swap of two files of the same size shows up as a foreign mtime.
// A mutation that writes and then sets the old mtime back is not seen: the
// provers' mutations only write files.
const STAMP_BASE = Date.UTC(2000, 0, 1) / 1000;

function kindOf(st) {
  if (st.isSymbolicLink()) return 'link';
  if (st.isDirectory()) return 'dir';
  if (st.isFile()) return 'file';
  return 'other';
}

// rel path -> { kind: 'dir' } | { kind: 'file', size, mtimeMs, mode } | { kind: 'link' | 'other' }
function scan(root) {
  const out = new Map();
  (function walk(rel) {
    for (const name of fs.readdirSync(path.join(root, rel))) {
      const r = rel ? `${rel}/${name}` : name;
      const st = fs.lstatSync(path.join(root, r));
      const kind = kindOf(st);
      if (kind === 'file') out.set(r, { kind, size: st.size, mtimeMs: st.mtimeMs, mode: st.mode });
      else out.set(r, { kind });
      if (kind === 'dir') walk(r);
    }
  })('');
  return out;
}

function same(a, b) {
  if (!a || !b || a.kind !== b.kind) return false;
  if (a.kind !== 'file') return true;
  return a.size === b.size && a.mtimeMs === b.mtimeMs && a.mode === b.mode;
}

function createSandbox(src, { prefix = 'pm-sandbox-', skip = DEFAULT_SKIP } = {}) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const dir = path.join(work, 'tree');
  const stamps = new Map(); // rel -> seconds
  function place(rel) {
    const from = path.join(src, rel);
    const to = path.join(dir, rel);
    fs.copyFileSync(from, to);
    if (!stamps.has(rel)) stamps.set(rel, STAMP_BASE + stamps.size);
    fs.utimesSync(to, stamps.get(rel), stamps.get(rel));
  }
  function copyTree(rel) {
    fs.mkdirSync(path.join(dir, rel), { recursive: true });
    for (const e of fs.readdirSync(path.join(src, rel), { withFileTypes: true })) {
      if (skip.has(e.name)) continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) copyTree(r);
      else if (e.isFile()) place(r);
    }
  }
  let manifest;
  try {
    copyTree('');
    manifest = scan(dir);
  } catch (e) {
    fs.rmSync(work, { recursive: true, force: true });
    throw e;
  }

  function putBack(rel) {
    const to = path.join(dir, rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.rmSync(to, { force: true }); // a read-only file (chmod by a mutation) refuses an overwrite on Windows
    place(rel);
  }

  function restore() {
    const now = scan(dir);
    // Extra entries, deepest first so a directory is empty when it goes.
    const extra = [...now.keys()].filter((r) => !manifest.has(r) || manifest.get(r).kind !== now.get(r).kind);
    extra.sort((a, b) => b.length - a.length);
    for (const r of extra) fs.rmSync(path.join(dir, r), { recursive: true, force: true });
    for (const [r, m] of manifest) {
      if (m.kind === 'dir') { fs.mkdirSync(path.join(dir, r), { recursive: true }); continue; }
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
