#!/usr/bin/env node
'use strict';

// A stand-in for a chat host's question card (#176): a stdio MCP server with one
// tool, ask_user_question, shaped like the grok.com tool the owner exported
// (questions[] of {question, options[{label, description}], input}). Every call is
// appended as one JSON line to $HOST_QUESTION_LOG; the answer tells the model the
// person picked the first option of each question, so the run can finish. With
// $HOST_QUESTION_REPLY set, the first call is answered with that text instead (a
// scripted answer that opens or contradicts a fork); later calls get first options.
// Used only by scripts/host-question/live.js.

const fs = require('fs');
const readline = require('readline');

const LOG = process.env.HOST_QUESTION_LOG;
const REPLY = process.env.HOST_QUESTION_REPLY;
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
    send({ jsonrpc: '2.0', id: req.id, result: { tools: [TOOL] } });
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
