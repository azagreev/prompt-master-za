#!/usr/bin/env node
// Prompt Master context loader: route | section | template | pattern.
//
// Read-only, offline, zero dependencies. It opens only files the runtime
// manifest lists, under the skill root, and prints JSON on stdout. It never
// exits non-zero: a caller that cannot parse a crash is worse off than one that
// reads the "fallback" line and opens the file by hand. See --help for usage.

'use strict';

const fs = require('fs');
const path = require('path');

const SKILL_ROOT = path.resolve(__dirname, '..', '..');
const DAY_MS = 24 * 60 * 60 * 1000;
const BOM = /^﻿/;
const FACTS_DIR = 'references/facts';
const FACTS_INDEX = `${FACTS_DIR}/index.json`;
const PATTERN_INDEX = 'references/patterns/index.json';
const TEMPLATES_FILE = 'references/templates.md';
const POLICY_FILE = 'references/policy.json';
const PROFILES_DIR = 'references/profiles';
const TOOL_PROFILES = 'references/tool-profiles.md';
const FACTS_FALLBACK = 'read references/facts/index.json, then the shard listed there';
// tool-profiles.md rows point at facts like: [route: `claude-code`](facts/index.json)
const ROUTE_LINK = /\[route:\s*`([^`]+)`\]\([^)]*facts\/index\.json[^)]*\)/g;

class LoadError extends Error {
  constructor(reason, fallback) { super(reason); this.reason = reason; this.fallback = fallback; }
}

let manifestCache = null;

// The allowlist is the tracked runtime manifest. It sits beside the skill in a
// plugin checkout and may also be vendored into references/ by a packager.
function manifestAllowlist() {
  if (manifestCache) return manifestCache;
  const places = [
    path.join(SKILL_ROOT, 'references', 'runtime-manifest.json'),
    path.resolve(SKILL_ROOT, '..', '..', 'runtime-manifest.json'),
  ];
  for (const file of places) {
    let parsed;
    try { parsed = JSON.parse(fs.readFileSync(file, 'utf8').replace(BOM, '')); }
    catch (error) { continue; }
    if (parsed && Array.isArray(parsed.files)) return (manifestCache = new Set(parsed.files));
  }
  throw new LoadError('runtime manifest not found or unreadable', 'read the skill files under references/ directly');
}

function resolveRuntimeFile(input) {
  if (typeof input !== 'string' || input.trim() === '') throw new LoadError('missing file argument', 'run pm-load.js --help');
  const value = input.replace(/\\/g, '/').trim();
  const fallback = `read ${value} directly`;
  if (value.startsWith('/') || /^[A-Za-z]:/.test(value)) throw new LoadError(`absolute paths are not allowed: ${input}`, fallback);
  const parts = value.split('/');
  if (parts.some((part) => part === '' || part === '.' || part === '..')) throw new LoadError(`path must stay inside the skill root: ${input}`, fallback);
  if (!manifestAllowlist().has(value)) throw new LoadError(`file is not listed in the runtime manifest: ${value}`, 'read runtime-manifest.json for the files this loader may open');
  const absolute = path.join(SKILL_ROOT, ...parts);
  const prefix = SKILL_ROOT.endsWith(path.sep) ? SKILL_ROOT : SKILL_ROOT + path.sep;
  if (!absolute.startsWith(prefix)) throw new LoadError(`path resolves outside the skill root: ${input}`, fallback);
  return { relative: value, absolute };
}

function readRuntimeText(relative) {
  const file = resolveRuntimeFile(relative);
  try { return fs.readFileSync(file.absolute, 'utf8').replace(BOM, ''); }
  catch (error) { throw new LoadError(`cannot read ${file.relative}`, `read ${file.relative} directly`); }
}

function readRuntimeJson(relative) {
  const text = readRuntimeText(relative);
  try { return JSON.parse(text); }
  catch (error) { throw new LoadError(`${relative} is not valid JSON: ${error.message}`, `read ${relative} directly`); }
}

// Headings inside a fenced block are content, not structure. Template M in
// templates.md is a fenced brief whose body is all "## " lines; a naive split
// returns its first 239 bytes instead of the whole template.
function scanMarkdown(text) {
  const lines = text.split('\n');
  const headings = [];
  let fence = null;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const opener = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (opener) {
      const marker = opener[1][0];
      const width = opener[1].length;
      if (!fence) fence = { marker, width };
      else if (marker === fence.marker && width >= fence.width && line.slice(opener[0].length).trim() === '') fence = null;
      continue;
    }
    if (fence) continue;
    const heading = /^(#{1,6})\s+(.*?)\s*$/.exec(line);
    if (heading) headings.push({ level: heading[1].length, text: heading[2], line: index });
  }
  return { lines, headings };
}

// A section runs from its heading line to the next heading of the same or
// higher level (lower number), or to the end of the file.
function sliceSection(scan, heading) {
  let end = scan.lines.length;
  for (const other of scan.headings) {
    if (other.line > heading.line && other.level <= heading.level) { end = other.line; break; }
  }
  return scan.lines.slice(heading.line, end).join('\n');
}

function pickHeading(scan, query, file) {
  const wanted = String(query == null ? '' : query).trim();
  if (!wanted) throw new LoadError('missing heading argument', `read ${file} directly`);
  const lower = wanted.toLowerCase();
  let hits = scan.headings.filter((heading) => heading.text === wanted);
  if (!hits.length) hits = scan.headings.filter((heading) => heading.text.toLowerCase() === lower);
  if (!hits.length) hits = scan.headings.filter((heading) => heading.text.toLowerCase().startsWith(lower));
  if (!hits.length) throw new LoadError(`no heading in ${file} matches: ${wanted}`, `read ${file} directly`);
  if (hits.length > 1) throw new LoadError(`ambiguous heading in ${file}: ${wanted} matches ${hits.map((hit) => hit.text).join(' | ')}`, `read ${file} directly`);
  return hits[0];
}

function sectionResult(relative, heading, scan) {
  const text = sliceSection(scan, heading);
  return { file: relative, heading: heading.text, level: heading.level, bytes: Buffer.byteLength(text, 'utf8'), text };
}

function parseIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = Date.parse(`${value}T00:00:00Z`);
  return Number.isNaN(parsed) ? null : parsed;
}

function todayMs() {
  const override = process.env.PM_LOAD_TODAY;
  if (override) {
    const parsed = parseIsoDate(override.trim());
    if (parsed === null) throw new LoadError(`PM_LOAD_TODAY must be YYYY-MM-DD, got: ${override}`, FACTS_FALLBACK);
    return parsed;
  }
  const now = new Date();
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
}

// Mirrors the routing-staleness rule in scripts/validate-registry.js. The
// windows live in references/policy.json so the gate and the loader cannot
// drift apart. unbounded_channels documents the "no window" branch below.
function staleness(record, policy, today) {
  const rules = (policy && policy.staleness) || {};
  const channel = record.channel || null;
  const status = record.availability ? record.availability.status || null : null;
  const short = (rules.short_window_channels || []).includes(channel)
    || (rules.short_window_statuses || []).includes(status);
  let windowDays = null;
  if (short) windowDays = rules.short_window_days;
  else if (channel === 'production') windowDays = rules.production_window_days;
  if (windowDays === undefined) windowDays = null;
  const verified = parseIsoDate(record.last_verified);
  const ageDays = verified === null ? null : Math.floor((today - verified) / DAY_MS);
  let verdict = 'unbounded';
  if (windowDays !== null && ageDays !== null) verdict = ageDays > windowDays ? 'stale' : 'fresh';
  return { last_verified: record.last_verified || null, age_days: ageDays, window_days: windowDays, verdict };
}

function shardFor(index, recordId) {
  const family = String(recordId).split('.')[0];
  const shard = (index.shards || []).find((entry) => entry.provider_family === family);
  if (!shard) throw new LoadError(`no shard in the index owns record family: ${family}`, FACTS_FALLBACK);
  return `${FACTS_DIR}/${shard.path}`;
}

// Only the fields a prompt actually routes on. Sources, vendor and last_verified
// stay in the shard; the loader exists to keep them out of context.
//
// Q2 (RC-6): availability is passed through whole -- status, scope, regions and
// sunset_on -- rather than status + sunset_on alone. The three stripped fields
// were dropped by an ad hoc whitelist, but scope and regions are the CONDITION
// on the status: a gated status without its condition is unusable, because
// "limited" or "public" on its own cannot say that the record is app-only or
// reachable only from us-organizations. Without them the skill has to ask the
// user a question the registry already answers. The cost is a few dozen bytes;
// the heavy fields (source, last_verified, vendor) stay stripped.
function runtimeRecord(record) {
  const availability = record.availability || {};
  return {
    id: record.id,
    model_id: record.model_id || null,
    surface: record.surface || null,
    channel: record.channel || null,
    availability: {
      status: availability.status || null,
      scope: availability.scope || [],
      regions: availability.regions || [],
      sunset_on: availability.sunset_on === undefined ? null : availability.sunset_on,
    },
    prompting_constraints: record.prompting_constraints || [],
    recommended_for: record.recommended_for || [],
    claims: record.claims || [],
  };
}

// tool-profiles.md and the profiles/*.md bundles the runtime manifest lists.
function profileFiles() {
  const allow = manifestAllowlist();
  const files = [];
  if (allow.has(TOOL_PROFILES)) files.push(TOOL_PROFILES);
  const dir = path.join(SKILL_ROOT, ...PROFILES_DIR.split('/'));
  let entries = [];
  try { entries = fs.readdirSync(dir); } catch (error) { entries = []; }
  for (const name of entries.filter((entry) => entry.endsWith('.md')).sort()) {
    const relative = `${PROFILES_DIR}/${name}`;
    if (allow.has(relative)) files.push(relative);
  }
  return files;
}

// Every "## " section of tool-profiles.md / profiles/*.md whose text points at
// this alias through a fact-lookup link.
function profilesNaming(alias) {
  const files = profileFiles();
  const wanted = alias.toLowerCase();
  const found = [];
  for (const relative of files) {
    const scan = scanMarkdown(readRuntimeText(relative));
    for (const heading of scan.headings) {
      if (heading.level !== 2) continue;
      const text = sliceSection(scan, heading);
      ROUTE_LINK.lastIndex = 0;
      const named = [...text.matchAll(ROUTE_LINK)].map((match) => match[1].trim().toLowerCase());
      if (named.includes(wanted)) found.push({ file: relative, heading: heading.text });
    }
  }
  return found;
}

// Route aliases that tool-profiles.md / profiles/*.md name in a Fact lookup
// link: the aliases a caller is told to pass.
function profileRouteAliases() {
  // Same reading as profilesNaming: links in "## " sections, fences skipped.
  const aliases = new Set();
  for (const relative of profileFiles()) {
    const scan = scanMarkdown(readRuntimeText(relative));
    for (const heading of scan.headings.filter((entry) => entry.level === 2)) {
      ROUTE_LINK.lastIndex = 0;
      for (const match of sliceSection(scan, heading).matchAll(ROUTE_LINK)) aliases.add(match[1].trim().toLowerCase());
    }
  }
  return aliases;
}

// An unknown alias is most often the model the user named ("Claude Opus 5.5",
// claude-opus-5-5) instead of a route alias. When the string names a registry
// record, say which record it is and which rows reach it, so the caller retries
// once with route <alias> --record <id> instead of reading the whole index. It
// never picks the row: one model spans several surfaces. A bare word ("flash",
// "pro", "slides") names no record: a suffix match needs a letter, a digit and
// at least two parts, so a fragment such as "4b" or "8k" names nothing.
// The hint is best effort: any failure while building it, or a shard that cannot
// be read, leaves the plain unknown-alias error.
// A product name with its research mode ("ChatGPT deep research", "Claude
// Research", "deep research в ChatGPT") is no alias either: it is a research
// task on that product's row. When the string minus the mode words is the Fact
// lookup alias of a row that names research-browser in tool-profiles.md
// (or a surface alias of that product named by research_alias), say so: the
// route to retry (the row's research_alias in index.json when it has one, as
// ChatGPT deep research runs in Work), research-browser as the add-on, and
// Template N. Rows without research-browser never get the hint. A
// string that names a registry record ("kimi-researcher") keeps the record hint
// below.
const RESEARCH_MODE_WORDS = /(?<![\p{L}\p{N}])(?:deep[\s_-]*research(?:er)?|deep[\s_-]*search|research(?:er)?|дип[\s_-]*р[еи]с[её]рч\p{L}*|глубок\p{L}*\s+(?:исследовани\p{L}*|поиск\p{L}*|р[еи]с[её]рч\p{L}*)|исследовани\p{L}*|р[еи]с[её]рч\p{L}*)(?![\p{L}\p{N}])/gu;
const RESEARCH_MODE_FILLER = new Set(['in', 'on', 'via', 'with', 'for', 'the', 'a', 'mode',
  'в', 'во', 'на', 'через', 'с', 'для', 'режим', 'режиме', 'режима']);
const RESEARCH_ADD_ON = 'references/profiles/research-browser.md';

// Fact lookup aliases of the routing table whose row names research-browser,
// as its primary profile or in its add-on column.
function researchRowAliases() {
  const text = new Set();
  for (const line of readRuntimeText(TOOL_PROFILES).split('\n')) {
    if (!line.startsWith('| **')) continue;
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
    if (cells.length < 5) continue;
    const alias = (cells[3].match(/`([^`]+)`/) || [])[1];
    if (!alias || !/profiles\/research-browser\.md/.test(`${cells[2]} ${cells[4]}`)) continue;
    text.add(alias.trim().toLowerCase());
  }
  return { text };
}

function researchModeRoute(index, raw) {
  const stripped = raw.replace(RESEARCH_MODE_WORDS, ' ');
  if (stripped === raw) return null;
  // Dots and hyphens stay inside a word (z.ai, gpt-6.2-astra); at its edges they are punctuation.
  const rest = stripped.split(/[^\p{L}\p{N}._+/-]+/u).map((word) => word.replace(/^[._+/-]+|[._+/-]+$/g, ''))
    .filter((word) => word && !RESEARCH_MODE_FILLER.has(word)).join(' ');
  if (!rest) return null;
  const routing = Array.isArray(index.routing) ? index.routing : [];
  const row = routing.find((entry) => entry && String(entry.alias).toLowerCase() === rest);
  if (!row) return null;
  const { text } = researchRowAliases();
  // A row's own Fact lookup alias, a surface alias that carries research_alias
  // (chatgpt chat), or the research alias itself (chatgpt work).
  const surface = typeof row.research_alias === 'string'
    || routing.some((entry) => entry && text.has(String(entry.alias).toLowerCase()) && entry.research_alias === row.alias);
  if (!text.has(rest) && !surface) return null;
  const target = typeof row.research_alias === 'string' ? row.research_alias : String(row.alias);
  return routing.some((entry) => entry && entry.alias === target) ? target : null;
}

function unknownAliasError(index, alias) {
  const shown = alias.trim();
  const plain = () => new LoadError(`unknown route alias: ${alias}`, FACTS_FALLBACK);
  try {
    const raw = shown.toLowerCase();
    const slug = raw.replace(/[\s._-]+/g, '-').replace(/^-+|-+$/g, '');
    const versioned = /[a-z]/.test(slug) && /[0-9]/.test(slug) && slug.split('-').filter(Boolean).length > 1;
    const named = (record) => {
      if (!record || typeof record !== 'object') return false;
      const id = String(record.id || '').toLowerCase();
      const model = String(record.model_id || '').toLowerCase().replace(/[\s._]+/g, '-');
      if (id && id === raw) return true;
      if (!model) return false;
      return model === slug || (versioned && model.endsWith(`-${slug}`));
    };
    let listed = new Set();
    try { listed = profileRouteAliases(); } catch (error) { listed = new Set(); }
    const routing = Array.isArray(index.routing) ? index.routing : [];
    const matches = [];
    for (const shard of Array.isArray(index.shards) ? index.shards : []) {
      let records = [];
      try { records = readRuntimeJson(`${FACTS_DIR}/${shard.path}`).records; } catch (error) { continue; }
      for (const record of (Array.isArray(records) ? records : []).filter(named)) {
        const reaching = routing.filter((row) => row && ((row.candidate_record_ids || []).includes(record.id)
          || (row.capability_record_ids || []).includes(record.id)));
        const preferred = reaching.filter((row) => listed.has(String(row.alias).toLowerCase()));
        const routes = (preferred.length ? preferred : reaching).map((row) => row.alias);
        if (routes.length) matches.push({ record: record.id, routes });
      }
    }
    if (!matches.length) {
      const research = researchModeRoute(index, shown.toLowerCase());
      if (research) {
        const fallback = `${shown} names a research request on a product, not a route alias: run route "${research}" `
          + `(references/tool-profiles.md, Research-mode tie-break), load ${RESEARCH_ADD_ON} as the row's one add-on `
          + `(on a research-browser row it is already the primary), and use template N.`;
        const error = new LoadError(`unknown route alias: ${alias}`, fallback);
        error.researchMode = { route: research, add_on: RESEARCH_ADD_ON, template: 'N' };
        return error;
      }
      return plain();
    }
    const listing = matches.map((match) => `${match.record} (routes: ${match.routes.join(', ')})`).join('; ');
    const fallback = `${shown} names a registry record, not a route alias: run route <alias> --record <id> with one of its `
      + `routes as <alias>, chosen by the target surface (references/tool-profiles.md). Matching records: ${listing}`;
    const error = new LoadError(`unknown route alias: ${alias}`, fallback);
    error.matches = matches;
    return error;
  } catch (error) {
    return plain();
  }
}

function route(alias, recordId) {
  if (typeof alias !== 'string' || alias.trim() === '') throw new LoadError('missing alias argument', FACTS_FALLBACK);
  const index = readRuntimeJson(FACTS_INDEX);
  const wanted = alias.trim().toLowerCase();
  const row = (index.routing || []).find((entry) => String(entry.alias).toLowerCase() === wanted);
  if (!row) throw unknownAliasError(index, alias);
  const candidates = row.candidate_record_ids || [];
  const capabilities = row.capability_record_ids || [];
  // Never invent a default: an index row without one selects nothing.
  const declaredDefault = row.default_record_id || null;
  let selectedId = declaredDefault;
  if (recordId) {
    if (!candidates.includes(recordId) && !capabilities.includes(recordId)) {
      throw new LoadError(`record ${recordId} is not a candidate or capability of alias ${row.alias}`, FACTS_FALLBACK);
    }
    selectedId = recordId;
  }
  let selected = null;
  let age = null;
  let shard = null;
  if (selectedId) {
    shard = shardFor(index, selectedId);
    const records = readRuntimeJson(shard).records || [];
    const record = records.find((entry) => entry.id === selectedId);
    if (!record) throw new LoadError(`record ${selectedId} is not in ${shard}`, `read ${shard} directly`);
    selected = runtimeRecord(record);
    age = staleness(record, readRuntimeJson(POLICY_FILE), todayMs());
  }
  return {
    alias: row.alias,
    default: declaredDefault,
    candidates,
    capabilities,
    selected,
    staleness: age,
    shard,
    profiles: profilesNaming(row.alias),
  };
}

function section(file, heading) {
  const resolved = resolveRuntimeFile(file);
  const scan = scanMarkdown(readRuntimeText(resolved.relative));
  return sectionResult(resolved.relative, pickHeading(scan, heading, resolved.relative), scan);
}

function template(name) {
  const wanted = String(name == null ? '' : name).trim().toLowerCase();
  if (!wanted) throw new LoadError('missing template argument', `read ${TEMPLATES_FILE} directly`);
  const scan = scanMarkdown(readRuntimeText(TEMPLATES_FILE));
  const hits = scan.headings.filter((heading) => {
    if (heading.level !== 2) return false;
    const parsed = /^Template\s+(\S+)\s*[—–-]?\s*(.*)$/.exec(heading.text);
    if (!parsed) return false;
    // A single character is a template letter, never a substring of a title:
    // "M" must not also match Template J's "Reference Image Editing".
    if (parsed[1].toLowerCase() === wanted) return true;
    return wanted.length > 1 && parsed[2].toLowerCase().includes(wanted);
  });
  if (!hits.length) throw new LoadError(`no template matches: ${name}`, `read ${TEMPLATES_FILE} directly`);
  if (hits.length > 1) throw new LoadError(`ambiguous template: ${name} matches ${hits.map((hit) => hit.text).join(' | ')}`, `read ${TEMPLATES_FILE} directly`);
  return sectionResult(TEMPLATES_FILE, hits[0], scan);
}

function pattern(id) {
  const wanted = String(id == null ? '' : id).trim().toLowerCase();
  if (!wanted) throw new LoadError('missing pattern id', `read ${PATTERN_INDEX} directly`);
  const index = readRuntimeJson(PATTERN_INDEX);
  const entry = (index.patterns || []).find((row) => String(row.id).toLowerCase() === wanted);
  if (!entry) throw new LoadError(`unknown pattern id: ${id}`, `read ${PATTERN_INDEX} directly`);
  const relative = `references/patterns/${entry.file}`;
  const scan = scanMarkdown(readRuntimeText(relative));
  const prefix = String(entry.id).toLowerCase();
  const hits = scan.headings.filter((heading) => heading.text.toLowerCase().startsWith(prefix));
  if (!hits.length) throw new LoadError(`pattern ${entry.id} has no heading in ${relative}`, `read ${relative} directly`);
  if (hits.length > 1) throw new LoadError(`pattern ${entry.id} matches ${hits.length} headings in ${relative}`, `read ${relative} directly`);
  return sectionResult(relative, hits[0], scan);
}

const USAGE = [
  'pm-load.js - Prompt Master context loader (read-only, offline)',
  '',
  '  route <alias> [--record <id>]   routing row, selected record, staleness;',
  '                                  words of a multi-word alias may come unquoted',
  '  section <file> "<heading>"      one markdown section, fence-aware',
  '  template <letter|name>          a Template section of references/templates.md',
  '  pattern PM-NNN                  a pattern section, resolved through the index',
  '',
  'Files resolve under the skill root and must be listed in runtime-manifest.json.',
  'Set PM_LOAD_TODAY=YYYY-MM-DD to pin the staleness clock.',
  'Errors print {"status":"error","reason","fallback"} and still exit 0; an unknown',
  'alias that names a registry record also prints "matches": [{record, routes}];',
  'one that is a route alias plus research-mode words ("ChatGPT deep research")',
  'prints "research_mode": {route, add_on, template}.',
].join('\n');

function main(argv) {
  const args = argv.slice();
  if (!args.length || args[0] === '--help' || args[0] === '-h' || args[0] === 'help') {
    process.stdout.write(`${USAGE}\n`);
    return 0;
  }
  const command = args.shift();
  try {
    let result;
    if (command === 'route') {
      // A shell splits an unquoted multi-word alias (route chatgpt work), so the
      // words left after --record <id> are joined back into one alias. No alias
      // starts with --, so any other option is a typo, not a word of the alias.
      const words = [];
      let record = null;
      for (let index = 0; index < args.length; index++) {
        if (args[index] === '--record') {
          record = args[++index];
          if (!record) throw new LoadError('--record needs a record id', FACTS_FALLBACK);
        } else if (args[index].startsWith('--')) throw new LoadError(`unknown option: ${args[index]}`, FACTS_FALLBACK);
        else words.push(args[index]);
      }
      // One word goes to route() as typed (its error echoes the query); several
      // are trimmed, empty ones dropped, and joined by one space.
      const parts = words.length > 1 ? words.map((word) => word.trim()).filter(Boolean) : words;
      result = route(parts.length ? parts.join(' ') : null, record);
    } else if (command === 'section') result = section(args[0], args[1]);
    else if (command === 'template') result = template(args[0]);
    else if (command === 'pattern') result = pattern(args[0]);
    else throw new LoadError(`unknown command: ${command}`, 'run pm-load.js --help');
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } catch (error) {
    const reason = error instanceof LoadError ? error.reason : `${error.message}`;
    const fallback = error instanceof LoadError && error.fallback ? error.fallback : FACTS_FALLBACK;
    const payload = { status: 'error', reason, fallback };
    if (error instanceof LoadError && error.matches) payload.matches = error.matches;
    if (error instanceof LoadError && error.researchMode) payload.research_mode = error.researchMode;
    process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  }
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { SKILL_ROOT, main, pattern, route, scanMarkdown, section, sliceSection, staleness, template };
