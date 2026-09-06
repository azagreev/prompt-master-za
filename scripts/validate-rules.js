#!/usr/bin/env node
// One owner per rule. Reads local files only; no subprocesses, network, or model.
//
// Why this exists: rules restated in several files drift apart silently. Nothing
// in the gate noticed when a sentence in SKILL.md and its copy in a profile
// stopped agreeing, because no checker knew the two were meant to be the same
// sentence. references/rules/index.json names the owner of each rule; this
// script enforces that the owner still carries it and that nobody else restates
// it behind the owner's back.
//
// A deliberate restatement is still possible, but it has to declare itself:
//
//   <!-- rule:R-007 -->The registry is the only exact no-CoT membership source.<!-- /rule -->
//
// The text between the markers must equal the registry text byte for byte, so a
// marked copy cannot drift away from the owner without failing this check.
//
// The file list comes from plugins/prompt-master/runtime-manifest.json, never
// from a literal list in this file: a markdown file added to the skill is
// scanned the moment it is shipped.

'use strict';

const fs = require('fs');
const path = require('path');

const repoRoot = path.join(__dirname, '..');
const defaultManifest = path.join(repoRoot, 'plugins/prompt-master/runtime-manifest.json');
const REGISTRY_RELATIVE = 'references/rules/index.json';
const ID_PATTERN = /^R-\d{3}$/;
// Opening marker, its rule id, the copied body, closing marker.
const TRANSCLUSION = /<!--\s*rule:(R-\d{3})\s*-->([\s\S]*?)<!--\s*\/rule\s*-->/g;

function normalizeSlashes(value) {
  return value.replace(/\\/g, '/');
}

// Whitespace-collapsed comparison: a sentence wrapped across source lines in one
// file and written on a single line in another is the same sentence, and has to
// be caught as the same sentence.
function collapse(value) {
  return value.replace(/\s+/g, ' ').trim();
}

function readUtf8(file) {
  return fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
}

function countOccurrences(haystack, needle) {
  if (!needle) return 0;
  let count = 0;
  let at = 0;
  while ((at = haystack.indexOf(needle, at)) >= 0) {
    count++;
    at += needle.length;
  }
  return count;
}

function allMarkedRegions(rawBody) {
  const regions = [];
  TRANSCLUSION.lastIndex = 0;
  let match;
  while ((match = TRANSCLUSION.exec(rawBody)) !== null) regions.push({ id: match[1], body: match[2] });
  return regions;
}

function markedCopies(rawBody, id) {
  return allMarkedRegions(rawBody).filter((region) => region.id === id).map((region) => region.body);
}

// Twelve consecutive identical words is the near-copy threshold: long enough
// that ordinary English does not collide by accident, short enough to catch a
// decision restated behind a different opening clause.
const NEAR_COPY_WORDS = 12;
const MODAL = /\b(?:never|always|must|do not|only)\b/;
const NEAR_COPY_KINDS = new Set(['boilerplate', 'open_decision_restatement']);

function nearCopyWords(value) {
  return value.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

// Declared copies and comments are not runtime prose. Markdown emphasis and
// code ticks need no stripping: tokenisation drops them with the punctuation.
function nearCopyText(raw) {
  return collapse(raw.replace(TRANSCLUSION, ' ').replace(/<!--[\s\S]*?-->/g, ' '));
}

function nearCopySentences(raw) {
  return nearCopyText(raw)
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => MODAL.test(sentence.toLowerCase()));
}

function eachShingle(words, onKey) {
  for (let start = 0; start + NEAR_COPY_WORDS <= words.length; start += 1) {
    onKey(words.slice(start, start + NEAR_COPY_WORDS).join(' '), start);
  }
}

function shingleSet(value) {
  const keys = new Set();
  eachShingle(nearCopyWords(value), (key) => keys.add(key));
  return keys;
}

// Contiguous offending shingles are one near-copy, not twelve of them.
function mergeRuns(words, starts) {
  const runs = [];
  for (const start of [...starts].sort((a, b) => a - b)) {
    const last = runs[runs.length - 1];
    if (last && start <= last.end - NEAR_COPY_WORDS + 1) last.end = start + NEAR_COPY_WORDS;
    else runs.push({ start, end: start + NEAR_COPY_WORDS });
  }
  return runs.map((run) => words.slice(run.start, run.end).join(' '));
}

function findNearCopies(bodies, rules, allowlist) {
  // Pass 1: which 12-word shingles of a modal sentence occur in two or more files.
  const sentences = []; // { file, words }
  const index = new Map(); // shingle -> Set(file)
  for (const [relative, body] of bodies) {
    for (const sentence of nearCopySentences(body.raw)) {
      const words = nearCopyWords(sentence);
      sentences.push({ file: relative, words });
      eachShingle(words, (key) => {
        if (!index.has(key)) index.set(key, new Set());
        index.get(key).add(relative);
      });
    }
  }

  const owned = new Set();
  for (const rule of rules) {
    if (typeof rule?.text === 'string') for (const key of shingleSet(rule.text)) owned.add(key);
  }

  const exempt = new Map(); // shingle -> allowlist position
  allowlist.forEach((entry, position) => {
    if (!entry || typeof entry.text !== 'string') return;
    for (const key of shingleSet(entry.text)) if (!exempt.has(key)) exempt.set(key, position);
  });

  const allowlistHits = new Set();
  const offending = new Set();
  for (const [key, files] of index) {
    if (files.size < 2) continue;
    if (owned.has(key)) continue; // checks (a)/(b) above own registered text
    if (exempt.has(key)) { allowlistHits.add(exempt.get(key)); continue; }
    offending.add(key);
  }

  // Pass 2: merge the offending shingles back into whole runs, then union the
  // runs that share a shingle so one restated decision is one finding.
  const parent = new Map();
  const find = (key) => {
    let root = key;
    while (parent.get(root) !== root) root = parent.get(root);
    while (parent.get(key) !== root) { const next = parent.get(key); parent.set(key, root); key = next; }
    return root;
  };
  const union = (a, b) => { const ra = find(a); const rb = find(b); if (ra !== rb) parent.set(ra < rb ? rb : ra, ra < rb ? ra : rb); };
  for (const key of offending) parent.set(key, key);

  const runs = [];
  for (const sentence of sentences) {
    const starts = [];
    eachShingle(sentence.words, (key, start) => { if (offending.has(key)) starts.push(start); });
    if (!starts.length) continue;
    for (const text of mergeRuns(sentence.words, starts)) {
      const keys = [...shingleSet(text)].filter((key) => offending.has(key));
      for (let i = 1; i < keys.length; i += 1) union(keys[0], keys[i]);
      runs.push({ file: sentence.file, text, seed: keys[0] });
    }
  }

  const groups = new Map();
  for (const run of runs) {
    const root = find(run.seed);
    if (!groups.has(root)) groups.set(root, { files: new Set(), text: '' });
    const group = groups.get(root);
    group.files.add(run.file);
    if (run.text.length > group.text.length) group.text = run.text;
  }

  const findings = [...groups.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([, group]) => ({ files: [...group.files].sort(), text: group.text }))
    .filter((finding) => finding.files.length >= 2);

  return { findings, allowlistHits };
}

function loadManifest(manifestFile) {
  const manifest = JSON.parse(readUtf8(manifestFile));
  if (!manifest || typeof manifest !== 'object' || !Array.isArray(manifest.files)) {
    throw new Error('expected an object with a files array');
  }
  if (typeof manifest.root !== 'string' || !manifest.root) throw new Error('expected a root string');
  return manifest;
}

function validateRules(options = {}) {
  const manifestFile = path.resolve(options.manifestFile || defaultManifest);
  const errors = [];

  let manifest;
  try { manifest = loadManifest(manifestFile); }
  catch (error) { return { ok: false, errors: [`ERROR: rules registry - runtime manifest: ${error.message}`], rules: [] }; }

  const skillRoot = options.skillRoot ? path.resolve(options.skillRoot) : path.resolve(repoRoot, manifest.root);
  const manifestFiles = new Set(manifest.files.map(normalizeSlashes));
  // The scan set is derived, not enumerated: whatever markdown the manifest
  // ships today is what gets searched for stray copies.
  const markdownFiles = manifest.files.map(normalizeSlashes).filter((file) => file.endsWith('.md'));

  const registryFile = path.join(skillRoot, ...REGISTRY_RELATIVE.split('/'));
  let registry;
  try { registry = JSON.parse(readUtf8(registryFile)); }
  catch (error) { return { ok: false, errors: [`ERROR: rules registry - ${REGISTRY_RELATIVE}: ${error.message}`], rules: [] }; }

  if (registry.document_type !== 'rules_registry') {
    errors.push(`ERROR: rules registry - document_type must be "rules_registry", found ${JSON.stringify(registry.document_type)}`);
  }
  const rules = Array.isArray(registry.rules) ? registry.rules : [];
  if (!rules.length) errors.push('ERROR: rules registry - rules must be a non-empty array');

  // Read every runtime markdown file once, in raw and collapsed form.
  const bodies = new Map();
  for (const relative of markdownFiles) {
    const absolute = path.join(skillRoot, ...relative.split('/'));
    if (!fs.existsSync(absolute)) {
      errors.push(`ERROR: rules registry - manifest lists a missing markdown file: ${relative}`);
      continue;
    }
    const raw = readUtf8(absolute);
    bodies.set(relative, { raw, collapsed: collapse(raw) });
  }

  const seenIds = new Set();
  for (const rule of rules) {
    const id = typeof rule?.id === 'string' ? rule.id : '(no id)';

    // ---- (c) shape: unique ids, owner paths that resolve inside the root ----
    if (!ID_PATTERN.test(id)) {
      errors.push(`ERROR: ${id} id must match R-NNN`);
      continue;
    }
    if (seenIds.has(id)) errors.push(`ERROR: ${id} duplicate rule id`);
    seenIds.add(id);
    for (const field of ['name', 'owner', 'text']) {
      if (typeof rule[field] !== 'string' || !rule[field].trim()) {
        errors.push(`ERROR: ${id} ${field} must be a non-empty string`);
      }
    }
    if (rule.pointers_allowed !== true && rule.pointers_allowed !== false) {
      errors.push(`ERROR: ${id} pointers_allowed must be a boolean`);
    }
    if (typeof rule.owner !== 'string' || typeof rule.text !== 'string') continue;

    const owner = normalizeSlashes(rule.owner);
    const ownerAbsolute = path.resolve(skillRoot, owner);
    const inside = normalizeSlashes(path.relative(skillRoot, ownerAbsolute));
    if (path.isAbsolute(owner) || inside.startsWith('..') || path.isAbsolute(inside) || inside === '') {
      errors.push(`ERROR: ${id} owner must resolve to a path inside the skill root, found ${rule.owner}`);
      continue;
    }

    // ---- (a) the owner exists, ships, and carries the sentence exactly once ----
    if (!fs.existsSync(ownerAbsolute)) {
      errors.push(`ERROR: ${id} owner file does not exist: ${owner}`);
      continue;
    }
    if (!manifestFiles.has(owner)) {
      errors.push(`ERROR: ${id} owner is not in the runtime manifest: ${owner}`);
      continue;
    }
    const wanted = collapse(rule.text);
    if (wanted !== rule.text) {
      errors.push(`ERROR: ${id} text must already be whitespace-collapsed in the registry`);
    }
    const ownerBody = bodies.get(owner)
      || { raw: readUtf8(ownerAbsolute), collapsed: collapse(readUtf8(ownerAbsolute)) };
    const ownerHits = countOccurrences(ownerBody.collapsed, wanted);
    if (ownerHits === 0) {
      errors.push(`ERROR: ${id} owner ${owner} no longer contains the rule text verbatim`);
      continue;
    }
    if (ownerHits > 1) {
      errors.push(`ERROR: ${id} owner ${owner} states the rule ${ownerHits} times; an owner states its rule once`);
    }
    if (markedCopies(ownerBody.raw, id).length) {
      errors.push(`ERROR: ${id} owner ${owner} wraps its own rule in a transclusion marker; markers mark copies, not the original`);
    }

    // ---- (b) nobody else restates it, unless the copy declares itself ----
    for (const [relative, body] of bodies) {
      if (relative === owner) continue;
      // Marked regions are inspected even when the sentence no longer matches:
      // a copy that has drifted stops looking like the rule, and that silence is
      // the failure this check exists for.
      const copies = markedCopies(body.raw, id);
      const hits = countOccurrences(body.collapsed, wanted);
      if (!hits && !copies.length) continue;
      let identical = 0;
      for (const copy of copies) {
        if (copy.trim() === rule.text) identical++;
        else errors.push(`ERROR: ${id} ${relative} marks a copy whose body is not byte-identical to the owner text`);
      }
      if (identical < hits) {
        errors.push(`ERROR: ${id} ${relative} restates the rule owned by ${owner}; wrap the copy in <!-- rule:${id} --> ... <!-- /rule --> or replace it with a pointer`);
      }
    }
  }

  // A marker naming an id the registry does not define is a copy nobody is
  // watching - exactly the state this registry exists to prevent.
  const known = new Set(rules.map((rule) => rule?.id).filter((value) => typeof value === 'string'));
  for (const [relative, body] of bodies) {
    for (const region of allMarkedRegions(body.raw)) {
      if (!known.has(region.id)) {
        errors.push(`ERROR: ${region.id} ${relative} transcludes a rule id that is not in ${REGISTRY_RELATIVE}`);
      }
    }
  }

  // -------------------------------------------------------------------------
  // G-03 [F03/F04/F05][RC-2]: unregistered near-copies
  // -------------------------------------------------------------------------
  // Everything above polices text somebody thought to register. A decision
  // restated in a second file in slightly different words was invisible to it:
  // that is exactly how the reviewer boundary (R-021) and the re-review
  // convergence line (R-022) each drifted across three files, and why the
  // 2026-09-06 review had to find them by hand.
  //
  // So the scan runs the other way round too. Normalise every runtime markdown
  // file (drop declared copies and comments, collapse whitespace), keep the
  // sentences carrying a modal - never / always / must / do not / only, the
  // shape a decision takes - and look for a run of NEAR_COPY_WORDS identical
  // consecutive words present in two or more files. Such a run is either
  //
  //   * inside a registered rule's text, where the owner/marker machinery
  //     above already governs it,
  //   * listed in rules/index.json as
  //     `known_shared_phrases: [{ text, kind, reason }]`, or
  //   * an unregistered near-copy nobody has looked at, and it fails here.
  //
  // The allowlist has two kinds and they are not the same claim.
  // `boilerplate` says the phrase is not a decision at all (bundle headers,
  // loader instructions) and the finding is closed. `open_decision_restatement`
  // says the opposite - this IS a decision restated without an owner, it is
  // owed a rule, and it prints on every run until somebody registers it. An
  // exemption that silences a real restatement is the defect this check
  // exists to find, so the second kind never goes quiet.
  //
  // An allowlist entry that matches nothing is an error either way: a stale
  // exemption is a checker that has quietly stopped checking.

  // Every G-03 error carries the review tag so a failing gate names the finding
  // (F03/F04/F05 are one root cause, RC-2: a decision restated without an owner).
  const G03_TAG = '[F03][RC-2]';
  const warnings = [];
  const allowlist = Array.isArray(registry.known_shared_phrases) ? registry.known_shared_phrases : [];
  if (registry.known_shared_phrases !== undefined && !Array.isArray(registry.known_shared_phrases)) {
    errors.push(`ERROR: G-03 ${G03_TAG} known_shared_phrases must be an array of { text, kind, reason }`);
  }
  allowlist.forEach((entry, position) => {
    const at = `known_shared_phrases[${position}]`;
    if (!entry || typeof entry.text !== 'string' || !entry.text.trim()) {
      errors.push(`ERROR: G-03 ${G03_TAG} ${at} text must be a non-empty string`);
      return;
    }
    if (!NEAR_COPY_KINDS.has(entry.kind)) {
      errors.push(`ERROR: G-03 ${G03_TAG} ${at} kind must be one of ${[...NEAR_COPY_KINDS].join(' | ')}, found ${JSON.stringify(entry.kind)}`);
    }
    if (typeof entry.reason !== 'string' || !entry.reason.trim()) {
      errors.push(`ERROR: G-03 ${G03_TAG} ${at} reason must be a non-empty string; an exemption without a reason is not reviewable`);
    }
    if (nearCopyWords(entry.text).length < NEAR_COPY_WORDS) {
      errors.push(`ERROR: G-03 ${G03_TAG} ${at} text is shorter than ${NEAR_COPY_WORDS} words and can never match`);
    }
  });

  const nearCopies = findNearCopies(bodies, rules, allowlist);
  for (const finding of nearCopies.findings) {
    errors.push(
      `ERROR: G-03 ${G03_TAG} unregistered near-copy in ${finding.files.join(' and ')}: "${finding.text}"`
      + ' - register it in references/rules/index.json with an owner (and mark the copies),'
      + ' replace the copy with a pointer, or list it in known_shared_phrases with a kind and a reason'
    );
  }
  allowlist.forEach((entry, position) => {
    if (!entry || typeof entry.text !== 'string') return;
    const at = `known_shared_phrases[${position}]`;
    if (!nearCopies.allowlistHits.has(position)) {
      errors.push(`ERROR: G-03 ${G03_TAG} ${at} matches no shared phrase any more; remove the stale exemption`);
      return;
    }
    if (entry.kind === 'open_decision_restatement') {
      warnings.push(`WARN: G-03 open decision restatement, owed a rule owner: "${collapse(entry.text)}" - ${entry.reason}`);
    }
  });

  const openNearCopies = warnings.length;

  return { ok: errors.length === 0, errors, warnings, openNearCopies, rules, registryFile, skillRoot, markdownCount: bodies.size };
}

function printTable(rules) {
  const columns = [
    ['id', (rule) => String(rule.id || '')],
    ['owner', (rule) => String(rule.owner || '')],
    ['ptr', (rule) => (rule.pointers_allowed ? 'yes' : 'no')],
    ['name', (rule) => String(rule.name || '')],
  ];
  const widths = columns.map(([header, pick]) => Math.max(header.length, ...rules.map((rule) => pick(rule).length)));
  const line = (cells) => cells.map((cell, index) => cell.padEnd(widths[index])).join('  ').trimEnd();
  console.log(line(columns.map(([header]) => header)));
  console.log(line(widths.map((width) => '-'.repeat(width))));
  for (const rule of rules) console.log(line(columns.map(([, pick]) => pick(rule))));
  console.log(`\n${rules.length} rules`);
}

function main(argv = process.argv.slice(2)) {
  const result = validateRules();
  if (argv.includes('--list')) printTable(result.rules);
  for (const warning of result.warnings || []) console.error(warning);
  for (const error of result.errors) console.error(error);
  if (!result.ok) {
    console.error(`\n${result.errors.length} rule registry violation(s)`);
    return 1;
  }
  if (!argv.includes('--list')) {
    const open = result.openNearCopies
      ? `, ${result.openNearCopies} open near-copy finding(s) reported above`
      : ', no unregistered near-copies';
    console.log(`OK: ${result.rules.length}/${result.rules.length} rules have exactly one owner (${result.markdownCount} runtime markdown files scanned${open})`);
  }
  return 0;
}

if (require.main === module) process.exitCode = main();

module.exports = { NEAR_COPY_KINDS, NEAR_COPY_WORDS, REGISTRY_RELATIVE, collapse, findNearCopies, main, validateRules };
