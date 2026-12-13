#!/usr/bin/env node
'use strict';

// A stand-in for a chat host's question card (#176): a stdio MCP server with one
// tool, ask_user_question, shaped like the grok.com tool the owner exported
// (questions[] of {question, options[{label, description}], input}). Every call is
// appended as one JSON line to $HOST_QUESTION_LOG; the answer tells the model the
// person picked the first option of each question, so the run can finish. With
// $HOST_QUESTION_REPLY set, the first call is answered with that text instead (a
// scripted answer that opens or contradicts a fork); later calls get first options.
// With $HOST_QUESTION_ASK=0 the question tool is not offered.
// With $HOST_SKILL_REFS set (a snapshot of the skill's references/), the server also
// offers read_skill_reference: it returns one file under that folder and nothing outside
// it, and appends {path, file} to $HOST_READ_LOG (file is null for a refused read). See
// ./stand.js for why the stand reads references through this tool (#192, P2).
// Used only by scripts/host-question/live.js (and replayed by its offline test).

const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { resolveRef } = require('./stand');

const LOG = process.env.HOST_QUESTION_LOG;
const REPLY = process.env.HOST_QUESTION_REPLY;
const ASK = process.env.HOST_QUESTION_ASK !== '0';
const REFS = process.env.HOST_SKILL_REFS;
const READ_LOG = process.env.HOST_READ_LOG;
let callsSeen = 0;
const TOOL = {
  name: 'ask_user_question',
  description: 'Ask the user one or more multiple-choice questions shown as a card in the chat. Each question has 2-4 options and an optional free-text input. Returns the user\'s choices.',
  inputSchema: {
    type: 'object',
    properties: {
      questions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            question: { type: 'string' },
            options: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, description: { type: 'string' } }, required: ['label'] } },
            input: { type: 'object', properties: { placeholder: { type: 'string' } } },
          },
          required: ['question', 'options'],
        },
      },
    },
    required: ['questions'],
  },
};

const READ = {
  name: 'read_skill_reference',
  description: 'Read one file of this skill\'s references folder, e.g. references/intent.md. Returns the file\'s text. Only files under references/ can be read.',
  inputSchema: { type: 'object', properties: { path: { type: 'string', description: 'Path of a file under references/, e.g. references/intent.md' } }, required: ['path'] },
};
const TOOLS = [...(ASK ? [TOOL] : []), ...(REFS ? [READ] : [])];

// The log records a file only for a read that was delivered: a refused or failed read
// logs file null, and an error (a race, a permission) is a tool error, not a dead server.
function readRef(args) {
  const requested = args && args.path;
  let real = null;
  let text = null;
  try {
    real = resolveRef(REFS, requested);
    if (real) text = fs.readFileSync(real, 'utf8');
  } catch { real = null; }
  const file = real && text !== null ? path.relative(fs.realpathSync(REFS), real).split(path.sep).join('/') : null;
  if (READ_LOG) fs.appendFileSync(READ_LOG, `${JSON.stringify({ path: requested === undefined ? null : requested, file })}\n`);
  if (!file) return { content: [{ type: 'text', text: `No such file under references/: ${requested}` }], isError: true };
  return { content: [{ type: 'text', text }] };
}

const send = (msg) => process.stdout.write(`${JSON.stringify(msg)}\n`);

readline.createInterface({ input: process.stdin }).on('line', (line) => {
  let req;
  try { req = JSON.parse(line); } catch { return; }
  if (req.id === undefined) return; // a notification
  if (req.method === 'initialize') {
    send({ jsonrpc: '2.0', id: req.id, result: { protocolVersion: req.params && req.params.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'host', version: '1.0.0' } } });
  } else if (req.method === 'ping') {
    send({ jsonrpc: '2.0', id: req.id, result: {} });
  } else if (req.method === 'tools/list') {
    send({ jsonrpc: '2.0', id: req.id, result: { tools: TOOLS } });
  } else if (req.method === 'tools/call' && REFS && req.params && req.params.name === READ.name) {
    send({ jsonrpc: '2.0', id: req.id, result: readRef(req.params.arguments || {}) });
  } else if (req.method === 'tools/call' && (!ASK || !req.params || req.params.name !== TOOL.name)) {
    // Only the question tool reaches the log the checks judge; any other name is refused.
    send({ jsonrpc: '2.0', id: req.id, error: { code: -32602, message: `unknown tool ${req.params && req.params.name}` } });
  } else if (req.method === 'tools/call') {
    const args = (req.params && req.params.arguments) || {};
    if (LOG) fs.appendFileSync(LOG, `${JSON.stringify(args)}\n`);
    const qs = Array.isArray(args.questions) ? args.questions.filter((q) => q && typeof q === 'object') : [];
    const picks = qs.map((q, i) => `${i + 1}. ${q.question} -> ${(Array.isArray(q.options) && q.options[0] && q.options[0].label) || 'use your judgment'}`);
    const text = REPLY && callsSeen === 0 ? `The user answered:\n${REPLY}` : `The user answered:\n${picks.join('\n')}`;
    callsSeen++;
    send({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text }] } });
  } else {
    send({ jsonrpc: '2.0', id: req.id, error: { code: -32601, message: `unknown method ${req.method}` } });
  }
});
