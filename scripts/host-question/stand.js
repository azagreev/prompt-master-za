'use strict';

// How scripts/host-question/live.js starts one run, as pure functions so the offline
// test (scripts/test-host-question-checks.js) can check the launch without a model call.
//
// P2 of the pipeline review (#192): the stand used to give the model SKILL.md only, with
// no tool to open references/*.md. The core loads references/intent.md before any
// clarifying question, and #192 (questions as text on grok.com) came from a sentence in
// intent.md, so the stand could not catch it. Now every run, with or without the host's
// question tool, gets one more MCP server, `skill`, from the same server.js: one tool,
// read_skill_reference, that reads only files under a snapshot of the skill's
// references/ and logs each read. Built-in tools stay off (--tools ''), so there is
// still no Read, Write, Edit or Bash. Why an MCP tool and not the built-in Read:
// confinement and the read log are our own code, checked offline here, and do not
// depend on how a Claude Code version scopes Read permissions.

const fs = require('fs');
const path = require('path');

const ASK_TOOL = 'mcp__host__ask_user_question';
const READ_TOOL = 'mcp__skill__read_skill_reference';

// The path a model asks for, mapped into refsDir, or null. Accepts «references/x.md»,
// «x.md», «./references/x.md», and an absolute path, read by its part after the last
// /references/ (the model does not know where the snapshot lives). Anything that then
// leaves refsDir (.., a symlink out) or is not a file is null.
function resolveRef(refsDir, requested) {
  if (typeof requested !== 'string' || !requested.trim()) return null;
  let root;
  try { root = fs.realpathSync(refsDir); } catch { return null; }
  let p = requested.trim().replace(/\\/g, '/');
  if (path.isAbsolute(p)) {
    const abs = path.resolve(p);
    if (abs !== root && !abs.startsWith(root + path.sep)) {
      // An absolute path into some other copy of the skill: keep only the part after references/.
      const i = p.lastIndexOf('/references/');
      if (i < 0) return null;
      p = p.slice(i + '/references/'.length);
    } else {
      p = path.relative(root, abs);
    }
  }
  p = p.replace(/^(\.\/)+/, '').replace(/^references\//, '');
  const abs = path.resolve(root, p);
  if (abs !== root && !abs.startsWith(root + path.sep)) return null;
  let real;
  try { real = fs.realpathSync(abs); } catch { return null; }
  if (!real.startsWith(root + path.sep)) return null;
  if (!fs.statSync(real).isFile()) return null;
  return real;
}

// The --mcp-config of one run: `skill` (read references) always, `host` (the question
// card) only when the case offers it.
function mcpConfig(c, { server, askLog, readLog, refsDir }) {
  const servers = {
    skill: { command: process.execPath, args: [server], env: { HOST_QUESTION_ASK: '0', HOST_SKILL_REFS: refsDir, HOST_READ_LOG: readLog } },
  };
  if (c.tool) servers.host = { command: process.execPath, args: [server], env: { HOST_QUESTION_LOG: askLog, ...(c.reply ? { HOST_QUESTION_REPLY: c.reply } : {}) } };
  return { mcpServers: servers };
}

function claudeArgs(c, { skillFile, model, mcpFile }) {
  const args = ['-p', c.request, '--append-system-prompt-file', skillFile, '--model', model,
    '--tools', '', '--strict-mcp-config', '--mcp-config', mcpFile, '--no-session-persistence',
    '--allowedTools', READ_TOOL];
  if (c.tool) args.push(ASK_TOOL);
  return args;
}

// A stand killed mid-write leaves a partial last line: skip what does not parse, so a
// paid run is not lost to a log line.
const parseLine = (l) => { try { return JSON.parse(l); } catch { return null; } };
const jsonl = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map(parseLine).filter((x) => x !== null) : []);
// The references a run opened, in order, as paths under references/ (refused reads left out).
const readsOf = (readLog) => jsonl(readLog).filter((r) => r && r.file).map((r) => r.file);

module.exports = { ASK_TOOL, READ_TOOL, resolveRef, mcpConfig, claudeArgs, jsonl, readsOf };
