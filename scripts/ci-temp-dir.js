#!/usr/bin/env node
'use strict';

// CI only. On GitHub-hosted windows runners the checkout is on D: while the
// temporary directory (os.tmpdir()) is on C:, which is several times slower for
// small-file I/O. The mutation provers copy the tree and build git repositories
// under os.tmpdir(), so their time is mostly spent on that disk.
// This step points TEMP and TMP of the following steps at the workspace drive.
// It changes nothing on other systems, or when the workspace is already on the
// drive of the temporary directory. It is a speed setting, never a gate: any
// problem leaves the default in place and says so.

const fs = require('fs');
const os = require('os');

function plan({ platform = process.platform, workspace = process.env.GITHUB_WORKSPACE || '', tmp = os.tmpdir() } = {}) {
  if (platform !== 'win32') return { change: false, why: `platform ${platform}` };
  const drive = (p) => (/^[A-Za-z]:/.test(p) ? p.slice(0, 2).toUpperCase() : '');
  const ws = drive(workspace);
  if (!ws) return { change: false, why: 'GITHUB_WORKSPACE has no drive letter' };
  if (ws === drive(tmp)) return { change: false, why: `workspace and temporary directory share ${ws}` };
  return { change: true, dir: `${ws}\\Temp` };
}

function main() {
  const p = plan();
  if (!p.change) { console.log(`temporary directory unchanged (${p.why}): ${os.tmpdir()}`); return; }
  try {
    fs.mkdirSync(p.dir, { recursive: true });
    if (!process.env.GITHUB_ENV) { console.log(`GITHUB_ENV is not set; would use ${p.dir}`); return; }
    fs.appendFileSync(process.env.GITHUB_ENV, `TEMP=${p.dir}${os.EOL}TMP=${p.dir}${os.EOL}`);
    console.log(`temporary directory: ${os.tmpdir()} -> ${p.dir}`);
  } catch (error) {
    console.log(`temporary directory unchanged (${error.message}): ${os.tmpdir()}`);
  }
}

if (require.main === module) main();
module.exports = { plan };
