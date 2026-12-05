#!/usr/bin/env node
// Prints the CHANGELOG section of one version, without its heading, for the
// GitHub Release body. Refuses when the section is missing or empty, so a
// release can never go out with blank or wrong notes.

'use strict';

const fs = require('fs');
const path = require('path');

const SEMVER_RX = /^\d+\.\d+\.\d+$/;

function sectionOf(changelog, version) {
  if (!SEMVER_RX.test(version)) throw new Error(`version must be X.Y.Z, got: ${version}`);
  const lines = changelog.replace(/^﻿/, '').split(/\r?\n/);
  const heading = new RegExp(`^##\\s*\\[${version.replace(/\./g, '\\.')}\\](\\s|$)`);
  const start = lines.findIndex((line) => heading.test(line));
  if (start < 0) throw new Error(`CHANGELOG.md has no "## [${version}]" section`);
  let end = lines.findIndex((line, index) => index > start && /^##\s*\[/.test(line));
  if (end < 0) end = lines.length;
  // Link reference definitions at the end of the file are not release notes.
  const body = lines.slice(start + 1, end).filter((line) => !/^\[[^\]]+\]:\s*https?:\/\//.test(line)).join('\n').trim();
  if (!body) throw new Error(`CHANGELOG.md section ${version} is empty`);
  return `${body}\n`;
}

function main(argv = process.argv.slice(2)) {
  const [version, ...rest] = argv;
  let out = null;
  let root = path.join(__dirname, '..');
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '--out' && rest[i + 1]) out = rest[++i];
    else if (rest[i] === '--root' && rest[i + 1]) root = rest[++i];
    else { console.error(`usage: release-notes.js X.Y.Z [--out FILE] [--root DIR]`); return 2; }
  }
  try {
    const notes = sectionOf(fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8'), version || '');
    if (out) fs.writeFileSync(out, notes); else process.stdout.write(notes);
    return 0;
  } catch (error) {
    console.error(error.message);
    return 1;
  }
}

if (require.main === module) process.exitCode = main();

module.exports = { main, sectionOf };
