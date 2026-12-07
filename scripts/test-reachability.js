#!/usr/bin/env node
// Offline reachability test for the prompt-master skill's reference graph.
//
// Two failures motivate this file. The first: a file is added to the skill tree
// and every checker keyed to a literal list keeps passing, because none of them
// knows the file exists. The second: a file ships in the runtime manifest but
// nothing in SKILL.md, the profiles, the patterns, or the indexes ever points at
// it, so the runtime can never load it - it is dead weight that still passes a
// manifest/tree comparison.
//
// So the node set here is the runtime manifest, never a literal list, and the
// question asked of it is "can SKILL.md get here", not "is the file present".
//
// Edges:
//   markdown link          ](references/... ) and any relative .md/.json/.js link
//   loader command         pm-load.js section <file> | template <X> | pattern PM-NNN
//   profile bundle row     references/tool-profiles.md rows -> profiles/*.md
//   facts index            references/facts/index.json  -> shards + schema
//   patterns index         references/patterns/index.json -> shards + schema
//   bare path mention      a backticked or plain `references/policy.json`-style path
//
// Reads local files only; no subprocesses, network, or model execution.

'use strict';

const fs = require('fs');
const path = require('path');

const repoRoot = path.join(__dirname, '..');
const manifestFile = path.join(repoRoot, 'plugins/prompt-master/runtime-manifest.json');
const ROOT_NODE = 'SKILL.md';
const TEMPLATES = 'references/templates.md';
const FACTS_INDEX = 'references/facts/index.json';
const PATTERN_INDEX = 'references/patterns/index.json';
const TOOL_PROFILES = 'references/tool-profiles.md';

// Templates that no profile, pattern, or SKILL.md sentence routes to today.
// The list is empty: every `## Template <X>` heading in references/templates.md
// is reachable by letter or by a `template <X>` loader command. It stays here so
// that a template added without a route fails this test instead of being
// absorbed silently - which is the whole point. Do not add an entry to make a
// failure go away; route the template, or delete it.
const KNOWN_UNROUTED = [];

let passed = 0;
let failed = 0;

function check(name, body) {
  try {
    body();
    passed++;
  } catch (error) {
    failed++;
    console.error(`FAIL ${name}: ${error.message}`);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function readUtf8(file) {
  return fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
}

const manifest = JSON.parse(readUtf8(manifestFile));
const skillRoot = path.resolve(repoRoot, manifest.root);
const nodes = manifest.files.map((file) => file.replace(/\\/g, '/'));
const nodeSet = new Set(nodes);
const read = (relative) => readUtf8(path.join(skillRoot, ...relative.split('/')));
const exists = (relative) => fs.existsSync(path.join(skillRoot, ...relative.split('/')));

// A target string is written from the point of view of the file that mentions
// it, but the skill also writes shorthand - `patterns/prompt-design.md` from
// SKILL.md, `facts/index.json` from a profile. Try the three framings the skill
// actually uses and take the first that names a shipped file.
function resolveTarget(from, target) {
  const clean = target.split('#')[0].trim();
  if (!clean || /:\/\//.test(clean) || clean.startsWith('mailto:')) return null;
  if (/[<>*]/.test(clean)) return null; // `<file>`, `patterns/<family>.md`, globs
  const candidates = [
    path.posix.normalize(path.posix.join(path.posix.dirname(from), clean)),
    path.posix.normalize(clean),
    path.posix.normalize(`references/${clean}`),
  ];
  for (const candidate of candidates) if (nodeSet.has(candidate)) return { to: candidate, shipped: true };
  for (const candidate of candidates) {
    if (candidate.startsWith('..')) continue;
    if (exists(candidate)) return { to: candidate, shipped: false, onDisk: true };
  }
  return { to: candidates[0], shipped: false, onDisk: false };
}

const edges = new Map(nodes.map((node) => [node, new Set()]));
const dangling = [];

function addEdge(from, target, kind, { strict }) {
  const resolved = resolveTarget(from, target);
  if (!resolved) return;
  if (resolved.shipped) {
    edges.get(from).add(resolved.to);
    return;
  }
  // A file that exists in the tree but not in the manifest is the "added file
  // nobody checks" defect, and is always reported. A target that exists nowhere
  // is reported only for explicit links and commands; loose prose is not a graph.
  if (resolved.onDisk) dangling.push(`${from} -> ${resolved.to} (${kind}: in the tree, not in the runtime manifest)`);
  else if (strict) dangling.push(`${from} -> ${target} (${kind}: no such file)`);
}

const patternIndex = JSON.parse(read(PATTERN_INDEX));
const factsIndex = JSON.parse(read(FACTS_INDEX));
const patternById = new Map(patternIndex.patterns.map((entry) => [entry.id.toUpperCase(), entry]));

// A manifest entry with no file behind it cannot be read for edges, and would
// otherwise take this test down with a stack trace instead of a verdict.
const missingNodes = nodes.filter((node) => !exists(node));
// Only readable markdown is scanned; a manifest entry with no file is reported
// by its own check above rather than crashing every later one.
const markdownNodes = nodes.filter((node) => node.endsWith('.md') && !missingNodes.includes(node));

for (const node of nodes) {
  if (!/\.(md|json|js)$/.test(node) || missingNodes.includes(node)) continue;
  const body = read(node);

  if (node.endsWith('.md')) {
    for (const match of body.matchAll(/\]\(([^)\s]+)\)/g)) addEdge(node, match[1], 'link', { strict: true });

    // pm-load.js section <file> "<heading>"
    for (const match of body.matchAll(/pm-load\.js\s+section\s+(\S+)/g)) {
      addEdge(node, match[1], 'loader section', { strict: true });
    }
    // pm-load.js template <letter|name>
    if (/pm-load\.js\s+template\b|`template <X>`|\btemplate <X>\b/.test(body)) {
      addEdge(node, TEMPLATES, 'loader template', { strict: true });
    }
    // pm-load.js pattern PM-NNN - resolved through the pattern index
    for (const match of body.matchAll(/pm-load\.js\s+pattern\s+(PM-\d{3})/gi)) {
      const entry = patternById.get(match[1].toUpperCase());
      if (entry) addEdge(node, `references/patterns/${entry.file}`, 'loader pattern', { strict: true });
    }
  }

  // Bare or backticked paths: `references/policy.json`, patterns/prompt-design.md.
  for (const match of body.matchAll(/(?:^|[\s`("'|,])((?:\.\.\/)*[A-Za-z0-9_][A-Za-z0-9_.\/-]*\.(?:md|json|js))/gm)) {
    addEdge(node, match[1], 'path mention', { strict: false });
  }
}

// The two machine indexes are the skill's own edge lists; read them as such.
for (const shard of factsIndex.shards) addEdge(FACTS_INDEX, shard.path, 'facts index', { strict: true });
if (typeof factsIndex.$schema === 'string') addEdge(FACTS_INDEX, factsIndex.$schema, 'facts index schema', { strict: true });
for (const entry of patternIndex.patterns) addEdge(PATTERN_INDEX, entry.file, 'pattern index', { strict: true });
if (typeof patternIndex.$schema === 'string') addEdge(PATTERN_INDEX, patternIndex.$schema, 'pattern index schema', { strict: true });

// Profile bundle rows in the routing table.
const profileRowTargets = new Set();
for (const line of read(TOOL_PROFILES).split(/\r?\n/)) {
  if (!line.trimStart().startsWith('|')) continue;
  for (const match of line.matchAll(/\]\((profiles\/[^)#\s]+)\)/g)) {
    profileRowTargets.add(path.posix.normalize(`references/${match[1]}`));
    addEdge(TOOL_PROFILES, match[1], 'profile row', { strict: true });
  }
}

function reachableFrom(start) {
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length) {
    for (const next of edges.get(queue.shift()) || []) {
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return seen;
}

const reached = reachableFrom(ROOT_NODE);

// Gate data: a runtime file that no prose names but a gate script reads
// (references/rules/index.json is read by validate-rules.js; policy.json by
// validate-registry.js). Derived from the scripts' own path literals, never
// from a list here — a list would excuse exactly the file it forgot.
const GATE_SCRIPTS_DIR = path.join(repoRoot, 'scripts');
const gateData = new Set();
for (const file of fs.readdirSync(GATE_SCRIPTS_DIR)) {
  if (!file.endsWith('.js') || file === path.basename(__filename)) continue;
  const body = fs.readFileSync(path.join(GATE_SCRIPTS_DIR, file), 'utf8');
  for (const node of nodes) {
    if (node.endsWith('.md')) continue; // prose must be reached from SKILL.md, not from a checker
    if (body.includes(node)) gateData.add(node);
  }
}
for (const node of gateData) reached.add(node);

// ---- (a) the graph covers the shipped tree ---------------------------------

check('SKILL.md is the manifest root node', () => {
  assert(nodeSet.has(ROOT_NODE), `${ROOT_NODE} must be in the runtime manifest`);
  assert(nodes.length > 0, 'the runtime manifest must list files');
});

check('every manifest node has a file behind it', () => {
  assert(missingNodes.length === 0, `manifest entries with no file: ${missingNodes.join(', ')}`);
});

check('every runtime file is reachable from SKILL.md', () => {
  const unreachable = nodes.filter((node) => !reached.has(node));
  assert(unreachable.length === 0,
    `${unreachable.length} runtime file(s) nothing points at: ${unreachable.join(', ')}`);
});

check('no reference points outside the runtime manifest', () => {
  const unique = [...new Set(dangling)].sort();
  assert(unique.length === 0, `${unique.length} dangling target(s):\n  ${unique.join('\n  ')}`);
});

// Conditional references (quality-gate, context-memory, intent, presentations
// after K3) are loaded on a condition SKILL.md states, so SKILL.md must link
// each one directly and the manifest must ship it. The list is read from
// SKILL.md's own sentence, never written here.
check('every conditional reference SKILL.md lists is a direct, shipped edge', () => {
  const sentence = read(ROOT_NODE).match(/files are conditional and named nowhere else:([^\n]*)/);
  assert(sentence, 'SKILL.md must keep the "<N> files are conditional" sentence');
  const listed = [...sentence[1].matchAll(/\]\((references\/[^)\s]+\.md)\)/g)].map((m) => m[1]);
  assert(listed.length > 0, 'the conditional sentence must link its files');
  const notShipped = listed.filter((file) => !nodeSet.has(file));
  const notDirect = listed.filter((file) => !edges.get(ROOT_NODE).has(file));
  assert(notShipped.length === 0, `conditional files missing from the runtime manifest: ${notShipped.join(', ')}`);
  assert(notDirect.length === 0, `conditional files SKILL.md does not link directly: ${notDirect.join(', ')}`);
});

check('every profile bundle is routed from tool-profiles.md', () => {
  const profiles = nodes.filter((node) => node.startsWith('references/profiles/') && node.endsWith('.md'));
  const missing = profiles.filter((node) => !profileRowTargets.has(node) && !reached.has(node));
  assert(profiles.length > 0, 'the manifest must ship profile bundles');
  assert(missing.length === 0, `profiles no routing row reaches: ${missing.join(', ')}`);
});

check('every shipped facts shard is listed in the facts index', () => {
  const listed = new Set(factsIndex.shards.map((shard) => `references/facts/${shard.path}`));
  const shipped = nodes.filter((node) => node.startsWith('references/facts/')
    && node.endsWith('.json')
    && node !== FACTS_INDEX
    && !node.endsWith('/schema.json'));
  const missing = shipped.filter((node) => !listed.has(node));
  assert(missing.length === 0, `facts shards the index does not list: ${missing.join(', ')}`);
});

// ---- (b) templates are routed ----------------------------------------------

const templateHeadings = [...read(TEMPLATES).matchAll(/^##\s+Template\s+([A-Z])\s+—\s+(.+)$/gm)]
  .map((match) => ({ letter: match[1], title: match[2].trim() }));

// A template counts as routed when a profile, a pattern shard, the pattern
// router, or SKILL.md names it - by letter, or through a loader command.
const routingSources = markdownNodes.filter((node) => node !== TEMPLATES);
const routedLetters = new Set();
for (const relative of routingSources) {
  const body = read(relative);
  for (const match of body.matchAll(/\btemplate\s+([A-Z])\b/gi)) routedLetters.add(match[1].toUpperCase());
  for (const match of body.matchAll(/pm-load\.js\s+template\s+([A-Za-z])\b/g)) routedLetters.add(match[1].toUpperCase());
}

check('templates.md exposes lettered template headings', () => {
  assert(templateHeadings.length >= 9, `expected the lettered template library, found ${templateHeadings.length} headings`);
});

check('every template heading is routed by a profile, pattern, or SKILL.md', () => {
  const unrouted = templateHeadings.filter((heading) => !routedLetters.has(heading.letter)).map((heading) => heading.letter);
  const unexpected = unrouted.filter((letter) => !KNOWN_UNROUTED.includes(letter));
  if (unrouted.length) console.error(`  unrouted templates: ${unrouted.join(', ')}`);
  assert(unexpected.length === 0,
    `template(s) nothing routes to: ${unexpected.join(', ')} (add a route, do not extend KNOWN_UNROUTED)`);
});

check('KNOWN_UNROUTED does not outlive its templates', () => {
  const letters = new Set(templateHeadings.map((heading) => heading.letter));
  const stale = KNOWN_UNROUTED.filter((letter) => !letters.has(letter) || routedLetters.has(letter));
  assert(stale.length === 0, `KNOWN_UNROUTED entries that are routed or gone: ${stale.join(', ')}`);
});

// ---- (c) patterns are reachable by id --------------------------------------

// The router writes ranges (`PM-007–010`); expand them before asking whether an
// id is mentioned, or the router would look like it routes nothing.
function mentionedIds(text) {
  const ids = new Set();
  for (const match of text.matchAll(/PM-(\d{3})\s*[–—-]\s*(?:PM-)?(\d{3})/g)) {
    for (let value = Number(match[1]); value <= Number(match[2]); value++) {
      ids.add(`PM-${String(value).padStart(3, '0')}`);
    }
  }
  for (const match of text.matchAll(/PM-\d{3}/g)) ids.add(match[0]);
  return ids;
}

// The pattern's own definition does not count as a mention of itself.
function ownSection(entry) {
  const relative = `references/patterns/${entry.file}`;
  const body = read(relative);
  let start = body.indexOf(`<a id="${entry.anchor}">`);
  if (start < 0) start = body.indexOf(`## ${entry.id}`);
  if (start < 0) return { relative, slice: '' };
  let end = body.indexOf('<a id="', start + 8);
  if (end < 0) end = body.length;
  return { relative, slice: body.slice(start, end) };
}

check('every pattern id is mentioned outside its own definition', () => {
  const orphans = [];
  for (const entry of patternIndex.patterns) {
    const own = ownSection(entry);
    let found = false;
    for (const relative of markdownNodes) {
      let body = read(relative);
      if (relative === own.relative && own.slice) body = body.split(own.slice).join(' ');
      if (mentionedIds(body).has(entry.id)) {
        found = true;
        break;
      }
    }
    if (!found) orphans.push(`${entry.id} (${entry.file})`);
  }
  assert(orphans.length === 0, `pattern id(s) nothing routes to: ${orphans.join(', ')}`);
});

check('every pattern shard the index names is shipped', () => {
  const missing = [...new Set(patternIndex.patterns.map((entry) => `references/patterns/${entry.file}`))]
    .filter((relative) => !nodeSet.has(relative));
  assert(missing.length === 0, `pattern shards the index names but the manifest omits: ${missing.join(', ')}`);
});

if (failed) {
  console.error(`\n${failed}/${passed + failed} reachability tests failed`);
  process.exitCode = 1;
} else {
  console.log(`OK: ${passed}/${passed} reachability tests passed (${nodes.length} runtime files, ${reached.size} reachable from ${ROOT_NODE})`);
}
