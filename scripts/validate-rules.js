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

  return { ok: errors.length === 0, errors, rules, registryFile, skillRoot, markdownCount: bodies.size };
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
  for (const error of result.errors) console.error(error);
  if (!result.ok) {
    console.error(`\n${result.errors.length} rule registry violation(s)`);
    return 1;
  }
  if (!argv.includes('--list')) {
    console.log(`OK: ${result.rules.length}/${result.rules.length} rules have exactly one owner (${result.markdownCount} runtime markdown files scanned)`);
  }
  return 0;
}

if (require.main === module) process.exitCode = main();

module.exports = { REGISTRY_RELATIVE, collapse, main, validateRules };
