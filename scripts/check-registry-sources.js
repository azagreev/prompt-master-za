#!/usr/bin/env node
// Quote-anchored re-verification of the facts registry.
//
// Every registry record cites official pages in source[]. Until v1.54.0 the
// only memory of *what* those pages said was the record itself, so every
// refresh re-read ~140 pages from scratch and the freshness gate stayed red for
// a month between refreshes. This script keeps the evidence instead: for each
// record and each cited URL, docs/registry-evidence/<vendor>.json stores the
// verbatim fragments that confirm the fields in source[].supports.
//
// Modes
//   --offline (default)  structural check only, no network. Evidence must point
//                        at existing records and at URLs those records cite.
//                        Safe for test-safe / CI.
//   --fetch              download every cited page and look for every quote by
//                        literal substring search after normalisation. A record
//                        is "confirmed" when each of its sources has at least one
//                        quote and every quote is still on its page.
//   --bump               with --fetch: set last_verified to today on confirmed
//                        records. The shard is edited as text, one line per
//                        record, never re-serialised (REFRESH_CHECKLIST lesson).
//                        Also moves verified_on of every confirmed quote source
//                        (records and reference); evidence files are canonical
//                        JSON (2-space), so they are re-serialised.
//
// The `reference` group. Besides `records`, an evidence file may hold
// `reference`: claim id -> URL -> [verbatim quotes] for [doc] claims of a
// reference file (docs/sources.md, Tool behaviour — claim → quote), including
// tools with no registry record (a file with only `reference` and no shard).
// --offline checks its structure by the same rules as `records` (in a file
// with a shard and in one without); --fetch looks for every reference quote on
// its page too. A missing reference quote fails the run: it has no record and
// no last_verified that would ever show it. --bump moves its verified_on (S5),
// never a record. The fetch
// summary counts every stored quote: "quotes in files: N, checked: M".
//
// Quote dates (S5, issue #122). Freshness is counted per quote, not per record
// entry: `verified_on` in the same evidence file mirrors the groups, group ->
// id -> URL -> YYYY-MM-DD, the day every quote stored under that URL was last
// found on its page (they are looked for together, in one read of the page).
// The window of a quote is the one references/policy.json gives its kind: for
// `records` the kind is the record's channel and status (stalenessWindow, the
// rule the registry validator uses), for `reference`, which has no record,
// `window_kind` names it per claim (a channel or a short-window status with a
// window in policy.json). One walk, quoteSources(), reads both groups for the
// date check, the window check and --bump. --offline fails on a quote source
// with no date, on a date older than its window (or in the future) and on a
// date or kind that holds no quote. --bump with --fetch moves the date of every
// source whose quotes were all found, in either group, and still sets
// last_verified on confirmed records as before.
//
// A quote that disappears is not an error to be silenced: it is the short list
// of records a person must re-read. Nothing here decides what a changed page
// means.

'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { FROZEN_CHANNELS, loadStalenessPolicy, parseIsoDate, stalenessWindow } = require('./validate-registry');

const REPO_ROOT = path.join(__dirname, '..');
const FACTS_DIR = path.join(REPO_ROOT, 'plugins/prompt-master/skills/prompt-master/references/facts');
const EVIDENCE_DIR = path.join(REPO_ROOT, 'docs/registry-evidence');
const MAX_QUOTE_CHARS = 400;
const MIN_QUOTE_CHARS = 8;
const QUOTE_GROUPS = ['records', 'reference'];
const DAY_MS = 24 * 60 * 60 * 1000;

// Hosts that publish a raw markdown twin of every page. The twin is what gets
// quoted: rendered HTML loses tables and invites paraphrase.
const MARKDOWN_TWIN_HOSTS = new Set([
  'platform.claude.com', 'code.claude.com', 'docs.z.ai',
  'developers.openai.com', 'learn.chatgpt.com', 'docs.grok.com',
]);

function usage() {
  return [
    'Usage: node scripts/check-registry-sources.js [--offline | --fetch [--bump]] [options]',
    '',
    '  --offline              structural check of docs/registry-evidence (default; no network)',
    '  --fetch                fetch cited pages and look for every stored quote',
    '  --bump                 with --fetch: set last_verified=today on confirmed records',
    '  --vendor <name>        limit to one shard (repeatable)',
    '  --page-cache <dir>     reuse/store fetched page text in <dir> (<key>.txt raw, <key>.rendered.txt rendered)',
    '  --browser <path>       headless Chrome/Chromium for pages whose quotes are not in the raw HTML',
    '                         (default: $REGISTRY_BROWSER). Without one such quotes are "unrendered", not "missing"',
    '  --report <file>        write the JSON report to <file>',
    '  --today YYYY-MM-DD     pin the date used by --bump and by the offline quote-window check',
    '  --no-calendar          offline: check quote dates for structure only, not against the calendar',
    '  --policy <file>        staleness policy (default: $PM_POLICY_PATH, else references/policy.json)',
    '  --strict-coverage      offline: error (not warn) when a cited source has no quotes',
    '  --verbose              list every uncovered source instead of a count',
    '  --facts-dir <dir>      registry shards (default: the shipped references/facts)',
    '  --evidence-dir <dir>   evidence files (default: docs/registry-evidence)',
  ].join('\n');
}

function parseArgs(argv) {
  const options = {
    mode: 'offline', bump: false, vendors: [], pageCache: null, report: null, today: null, noCalendar: false, strictCoverage: false,
    browser: process.env.REGISTRY_BROWSER || null, policyFile: null,
    factsDir: FACTS_DIR, evidenceDir: EVIDENCE_DIR,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--offline') options.mode = 'offline';
    else if (arg === '--fetch') options.mode = 'fetch';
    else if (arg === '--bump') options.bump = true;
    else if (arg === '--strict-coverage') options.strictCoverage = true;
    else if (arg === '--verbose') options.verbose = true;
    else if (arg === '--vendor' && argv[i + 1]) options.vendors.push(argv[++i]);
    else if (arg === '--page-cache' && argv[i + 1]) options.pageCache = argv[++i];
    else if (arg === '--report' && argv[i + 1]) options.report = argv[++i];
    else if (arg === '--browser' && argv[i + 1]) options.browser = argv[++i];
    else if (arg === '--today' && argv[i + 1]) options.today = argv[++i];
    else if (arg === '--no-calendar') options.noCalendar = true;
    else if (arg === '--policy' && argv[i + 1]) options.policyFile = path.resolve(argv[++i]);
    else if (arg === '--facts-dir' && argv[i + 1]) options.factsDir = path.resolve(argv[++i]);
    else if (arg === '--evidence-dir' && argv[i + 1]) options.evidenceDir = path.resolve(argv[++i]);
    else if (arg === '--help' || arg === '-h') { console.log(usage()); process.exit(0); }
    else throw new Error(`unknown argument: ${arg}\n${usage()}`);
  }
  if (options.bump && options.mode !== 'fetch') throw new Error('--bump needs --fetch');
  if (options.today && !/^\d{4}-\d{2}-\d{2}$/.test(options.today)) throw new Error('--today expects YYYY-MM-DD');
  return options;
}

// Both the page and the quote go through the same normalisation, so a quote
// can be copied from either the markdown twin or the rendered page.
function normalize(text) {
  return String(text)
    .normalize('NFKC')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1') // markdown links -> link text
    .replace(/[‘’‚′]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/[‐-―−]/g, '-')
    .replace(/ /g, ' ')
    .replace(/[*`\\[\]]/g, '') // emphasis, code ticks, escapes (budget\_tokens) vanish in rendering
    .replace(/\|/g, ' ') // table cell borders become word breaks
    .replace(/\s+/g, ' ')
    .trim();
}

// Text as a reader sees it (issue #93). Block elements start and end lines;
// inline tags (code, a, strong, span) and comments vanish without a space,
// as they do on screen: "<code>x</code>." reads "x.", not "x .". Whitespace
// that is in the source stays, so words never merge across it.
const BLOCK_TAGS = 'address|article|aside|blockquote|br|caption|dd|details|dialog|div|dl|dt|fieldset|figcaption|figure|footer|form|h[1-6]|header|hr|li|main|nav|ol|option|p|pre|section|summary|table|tbody|td|tfoot|th|thead|tr|ul';
const BLOCK_TAG_RE = new RegExp(`<\\/?(?:${BLOCK_TAGS})\\b[^>]*>`, 'gi');

function htmlToText(html) {
  return html
    .replace(/<(script|style|noscript|svg|template)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(BLOCK_TAG_RE, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
}

function fetchUrl(url) {
  const host = new URL(url).host;
  const target = MARKDOWN_TWIN_HOSTS.has(host) && !/\.(md|txt|json)$/.test(url) ? `${url}.md` : url;
  const result = spawnSync('curl', [
    '-sS', '-L', '--max-time', '40', '--retry', '2',
    '-A', 'Mozilla/5.0 (compatible; prompt-master-registry-check)',
    '-w', '\n__HTTP_STATUS__%{http_code}', target,
  ], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.error) return { ok: false, error: result.error.message };
  const out = result.stdout || '';
  const marker = out.lastIndexOf('\n__HTTP_STATUS__');
  const status = marker >= 0 ? Number(out.slice(marker + 16)) : 0;
  const body = marker >= 0 ? out.slice(0, marker) : out;
  if (status !== 200) return { ok: false, error: `HTTP ${status || 'n/a'}${result.stderr ? `: ${result.stderr.trim()}` : ''}` };
  const text = /^\s*(<!doctype|<html)/i.test(body.slice(0, 500)) ? htmlToText(body) : body;
  return { ok: true, text };
}

// Many vendor docs are single-page apps: the raw HTML is a shell and the text
// arrives with JavaScript. curl cannot tell "the quote left the page" from "I
// never saw the page", so a quote absent from the raw HTML is looked for again
// in the DOM a headless browser built. Only a quote absent from the rendered
// page is reported as missing (issue #39).
function renderUrl(url, browser) {
  const result = spawnSync(browser, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run', '--hide-scrollbars',
    '--virtual-time-budget=15000', '--dump-dom', url,
  ], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 90000 });
  if (result.error) return { ok: false, error: `render: ${result.error.message}` };
  if (result.status !== 0) return { ok: false, error: `render: browser exit ${result.status}${result.stderr ? `: ${result.stderr.trim().split('\n').pop()}` : ''}` };
  const html = result.stdout || '';
  if (!html.trim()) return { ok: false, error: 'render: empty DOM' };
  return { ok: true, text: htmlToText(html) };
}

function cacheKey(url) {
  return crypto.createHash('sha1').update(url).digest('hex').slice(0, 12);
}

// kind 'raw' (curl) or 'rendered' (browser). The cache lets tests feed both
// without a network or a browser.
function cachedPage(kind, url, options, memo) {
  const memoKey = `${kind} ${url}`;
  if (memo.has(memoKey)) return memo.get(memoKey);
  let page = null;
  const cacheDir = options.pageCache;
  const cacheFile = cacheDir ? path.join(cacheDir, `${cacheKey(url)}${kind === 'raw' ? '' : '.rendered'}.txt`) : null;
  if (cacheFile && fs.existsSync(cacheFile)) page = { ok: true, text: fs.readFileSync(cacheFile, 'utf8') };
  else if (kind === 'raw') page = fetchUrl(url);
  else if (!options.browser) page = { ok: false, error: 'no browser to render the page (--browser or REGISTRY_BROWSER)' };
  else page = renderUrl(url, options.browser);
  if (page.ok && cacheFile && !fs.existsSync(cacheFile)) {
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(cacheFile, page.text);
  }
  if (page.ok) page.normalized = matchKey(page.text);
  memo.set(memoKey, page);
  return page;
}

// Where whitespace falls depends on how the text was extracted, not on what
// the page says: "<code>x</code>." reads "x ." or "x."; a card title and its
// caption are two lines on screen but adjacent spans in the DOM. Every stored
// quote was taken by some extractor (Firecrawl, curl, a browser), so a match
// ignores whitespace altogether (issue #93). Quotes are 8+ characters of
// prose, so dropping spaces does not make unrelated text equal.
function matchKey(text) {
  return normalize(text).replace(/\s+/g, '');
}

function missingOn(page, quotes) {
  return quotes.filter((quote) => !page.normalized.includes(matchKey(quote)));
}

function loadShards(factsDir, vendors) {
  const shards = [];
  for (const name of fs.readdirSync(factsDir).sort()) {
    if (!name.endsWith('.json') || name === 'index.json' || name === 'schema.json') continue;
    const vendor = name.replace(/\.json$/, '');
    if (vendors.length && !vendors.includes(vendor)) continue;
    const file = path.join(factsDir, name);
    shards.push({ vendor, file, data: JSON.parse(fs.readFileSync(file, 'utf8')) });
  }
  return shards;
}

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

// Parse one evidence file. Returns null (and records the error) when the file
// is not JSON or not a JSON object, so no caller ever reads a field of null.
function readEvidenceFile(file, errors) {
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (error) {
    errors.push(`${rel(file)}: invalid JSON (${error.message})`);
    return null;
  }
  if (!isObject(data)) { errors.push(`${rel(file)}: must be a JSON object`); return null; }
  return data;
}

function loadEvidence(evidenceDir, vendor, errors) {
  const file = path.join(evidenceDir, `${vendor}.json`);
  if (!fs.existsSync(file)) return { file, data: null, records: {}, reference: null };
  const data = readEvidenceFile(file, errors);
  if (!data) return { file, data: null, records: {}, reference: null };
  if (data.vendor !== vendor) errors.push(`${rel(file)}: vendor must be "${vendor}"`);
  // `reference` is optional next to `records`; when present it follows the
  // same rules as in a file without a shard.
  let reference = null;
  if (data.reference !== undefined) {
    if (!isObject(data.reference)) errors.push(`${rel(file)}: reference must be an object keyed by claim id`);
    else { checkReference(file, data.reference, errors); reference = data.reference; }
  }
  if (!data.records || typeof data.records !== 'object' || Array.isArray(data.records)) {
    errors.push(`${rel(file)}: records must be an object keyed by record id`);
    return { file, data, records: {}, reference };
  }
  return { file, data, records: data.records, reference };
}

function rel(file) {
  return path.relative(REPO_ROOT, file).replace(/\\/g, '/');
}

// Structural rules. They hold offline so a typo in an evidence file fails the
// safe gate instead of surfacing as a "quote missing" months later.
function checkStructure(shard, evidence, options, errors, warnings) {
  const byId = new Map(shard.data.records.map((record) => [record.id, record]));
  for (const [id, sources] of Object.entries(evidence.records)) {
    const where = `${rel(evidence.file)}: ${id}`;
    const record = byId.get(id);
    if (!record) { errors.push(`${where}: no such record in facts/${shard.vendor}.json`); continue; }
    if (!sources || typeof sources !== 'object' || Array.isArray(sources)) { errors.push(`${where}: must map URL -> [quotes]`); continue; }
    const cited = new Set((record.source || []).map((source) => source.url));
    for (const [url, quotes] of Object.entries(sources)) {
      if (!cited.has(url)) errors.push(`${where}: ${url} is not cited in the record's source[]`);
      if (!Array.isArray(quotes) || quotes.length === 0) { errors.push(`${where}: ${url} needs at least one quote`); continue; }
      const seen = new Set();
      for (const quote of quotes) {
        if (typeof quote !== 'string') { errors.push(`${where}: ${url}: quotes must be strings`); continue; }
        const n = normalize(quote);
        if (n.length < MIN_QUOTE_CHARS) errors.push(`${where}: ${url}: quote too short to prove anything: "${quote}"`);
        if (quote.length > MAX_QUOTE_CHARS) errors.push(`${where}: ${url}: quote longer than ${MAX_QUOTE_CHARS} chars; quote the sentence, not the page`);
        if (seen.has(n)) errors.push(`${where}: ${url}: duplicate quote "${quote}"`);
        seen.add(n);
      }
    }
  }
  for (const record of shard.data.records) {
    const sources = evidence.records[record.id] || {};
    for (const source of record.source || []) {
      if (!sources[source.url]) {
        const message = `facts/${shard.vendor}.json: ${record.id}: no stored quote for ${source.url}`;
        (options.strictCoverage ? errors : warnings).push(message);
      }
    }
  }
}

// Look for the quotes of one URL: raw page first, then the rendered one.
function checkSource(url, quotes, memo, options) {
  const entry = { url, status: 'confirmed', missing: [], quotes: quotes.length };
  if (!quotes.length) { entry.status = 'no_evidence'; return entry; }
  const raw = cachedPage('raw', url, options, memo);
  const rawMissing = raw.ok ? missingOn(raw, quotes) : quotes;
  if (rawMissing.length) {
    const rendered = cachedPage('rendered', url, options, memo);
    if (rendered.ok) {
      entry.seen_by = 'rendered';
      entry.missing = missingOn(rendered, rawMissing);
      if (entry.missing.length) entry.status = 'quote_missing';
    } else if (!raw.ok) {
      entry.status = 'fetch_failed';
      entry.error = `${raw.error}; ${rendered.error}`;
    } else {
      // The page was read, the quote is not in its raw HTML, and nothing
      // rendered it: unknown, not missing.
      entry.status = 'unrendered';
      entry.error = rendered.error;
      entry.missing = rawMissing;
    }
  } else entry.seen_by = 'raw';
  return entry;
}

const STATUS_ORDER = ['quote_missing', 'fetch_failed', 'unrendered', 'no_evidence'];
function worstStatus(sources) {
  if (!sources.length) return 'no_evidence';
  return STATUS_ORDER.find((status) => sources.some((source) => source.status === status)) || 'confirmed';
}

function checkQuotes(shard, evidence, memo, options) {
  const results = [];
  for (const record of shard.data.records) {
    const stored = evidence.records[record.id] || {};
    const result = { id: record.id, vendor: shard.vendor, last_verified: record.last_verified, status: 'confirmed', sources: [] };
    // One check per URL: a record may list the same URL twice, splitting its
    // supports (openai gpt-6-* .app/.codex), and its quotes are stored once
    // under that URL, so they are looked for and counted once (#153).
    for (const url of new Set((record.source || []).map((source) => source.url))) result.sources.push(checkSource(url, stored[url] || [], memo, options));
    result.status = worstStatus(result.sources);
    results.push(result);
  }
  return results;
}

// --fetch over the `reference` groups of every evidence file: each claim id is
// one result with the same statuses as a record.
function checkReferenceQuotes(references, memo, options) {
  const results = [];
  for (const group of references) {
    for (const [id, sources] of Object.entries(group.reference)) {
      const result = { id, vendor: group.vendor, status: 'confirmed', sources: [] };
      for (const [url, quotes] of Object.entries(sources)) result.sources.push(checkSource(url, quotes, memo, options));
      result.status = worstStatus(result.sources);
      results.push(result);
    }
  }
  return results;
}

// Text edit of exactly one line per record: the "last_verified" line that
// follows the record's "id" line. Re-serialising the shard would reformat it.
function bumpShard(shard, ids, today) {
  if (!ids.length) return 0;
  const lines = fs.readFileSync(shard.file, 'utf8').split('\n');
  let current = null;
  let bumped = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const idMatch = lines[i].match(/^\s*"id":\s*"([^"]+)"/);
    if (idMatch) current = idMatch[1];
    const lvMatch = lines[i].match(/^(\s*"last_verified":\s*")(\d{4}-\d{2}-\d{2})(".*)$/);
    if (lvMatch && current && ids.includes(current)) {
      if (lvMatch[2] !== today) { lines[i] = `${lvMatch[1]}${today}${lvMatch[3]}`; bumped += 1; }
      current = null;
    }
  }
  fs.writeFileSync(shard.file, lines.join('\n'));
  JSON.parse(fs.readFileSync(shard.file, 'utf8'));
  return bumped;
}

// Structure of a `reference` group (claim id -> URL -> [verbatim quotes]), the
// same rules in a file with a facts shard and in one without.
function checkReference(file, reference, errors) {
  for (const [id, sources] of Object.entries(reference)) {
    const where = `${rel(file)}: reference ${id}`;
    if (!isObject(sources)) { errors.push(`${where}: must map URL -> [quotes]`); continue; }
    for (const [url, quotes] of Object.entries(sources)) {
      if (!/^https?:\/\//.test(url)) errors.push(`${where}: ${url} is not a URL`);
      if (!Array.isArray(quotes) || quotes.length === 0) { errors.push(`${where}: ${url} needs at least one quote`); continue; }
      const seen = new Set();
      for (const quote of quotes) {
        if (typeof quote !== 'string') { errors.push(`${where}: ${url}: quotes must be strings`); continue; }
        const n = normalize(quote);
        if (n.length < MIN_QUOTE_CHARS) errors.push(`${where}: ${url}: quote too short to prove anything: "${quote}"`);
        if (quote.length > MAX_QUOTE_CHARS) errors.push(`${where}: ${url}: quote longer than ${MAX_QUOTE_CHARS} chars; quote the sentence, not the page`);
        if (seen.has(n)) errors.push(`${where}: ${url}: duplicate quote "${quote}"`);
        seen.add(n);
      }
    }
  }
}

// An evidence file without a facts shard is allowed only when it has no
// `records` and a `reference` group. Returns false when the file is not of
// that shape (the caller reports the missing shard); structural faults of the
// group itself are errors here. An accepted group goes to `references` for --fetch.
function checkReferenceOnly(file, errors, references = []) {
  const data = readEvidenceFile(file, errors);
  if (!data) return true;
  if (data.records !== undefined && !(isObject(data.records) && Object.keys(data.records).length === 0)) return false;
  if (!isObject(data.reference) || !Object.keys(data.reference).length) return false;
  const vendor = path.basename(file, '.json');
  if (data.vendor !== vendor) errors.push(`${rel(file)}: vendor must be "${vendor}"`);
  checkReference(file, data.reference, errors);
  references.push({ file, vendor, data, reference: data.reference });
  return true;
}

// The one walk over stored quotes (S5): every (group, id, URL) that holds
// quotes, in every group of an evidence file. The date check, the window check
// and --bump all read quotes through it, so a new group is either here or
// nowhere.
function quoteSources(data, groups = QUOTE_GROUPS) {
  const out = [];
  for (const group of groups) {
    if (!isObject(data?.[group])) continue;
    for (const [id, sources] of Object.entries(data[group])) {
      if (!isObject(sources)) continue;
      for (const [url, quotes] of Object.entries(sources)) {
        if (Array.isArray(quotes) && quotes.length) out.push({ group, id, url, quotes });
      }
    }
  }
  return out;
}

// The window policy.json gives a quote source: the record's own for `records`,
// the claim's window_kind for `reference`. { days } (null = unbounded) or { error }.
function quoteWindow(staleness, data, entry, recordsById) {
  if (entry.group === 'records') {
    const record = recordsById && recordsById.get(entry.id);
    if (!record) return { skip: true }; // reported by the structure check
    const status = record.availability?.status;
    const kind = staleness.short_window_statuses.includes(status) ? `${record.channel}, ${status}` : record.channel;
    return { days: stalenessWindow(staleness, record), kind };
  }
  const kind = isObject(data.window_kind) ? data.window_kind[entry.id] : undefined;
  const kinds = [...FROZEN_CHANNELS, ...staleness.short_window_statuses]
    .filter((k) => stalenessWindow(staleness, staleness.short_window_statuses.includes(k) ? { availability: { status: k } } : { channel: k }) !== null);
  if (typeof kind !== 'string') return { error: `no window_kind (one of ${kinds.join(' | ')})` };
  if (!kinds.includes(kind)) return { error: `window_kind "${kind}" has no window in policy.json (one of ${kinds.join(' | ')})` };
  const asRecord = staleness.short_window_statuses.includes(kind) ? { availability: { status: kind } } : { channel: kind };
  return { days: stalenessWindow(staleness, asRecord), kind };
}

// Dates and windows of every quote source. files: [{ file, data, groups,
// recordsById }]. Structure (a date for every source, a real date, no date or
// kind without quotes) always; with `today` also the calendar: a date in the
// future or older than its window is an error. Returns the nearest window end.
function checkQuoteDates(files, staleness, today, errors) {
  let dated = 0;
  let nearest = null;
  const todayMs = today ? parseIsoDate(today) : null;
  for (const { file, data, groups, recordsById } of files) {
    if (!data) continue;
    const verified = data.verified_on === undefined ? {} : data.verified_on;
    if (!isObject(verified)) { errors.push(`${rel(file)}: verified_on must be an object keyed by group`); continue; }
    const held = new Set();
    for (const entry of quoteSources(data, groups)) {
      const where = `${rel(file)}: ${entry.group} ${entry.id}: ${entry.url}`;
      held.add(JSON.stringify([entry.group, entry.id, entry.url]));
      const date = verified[entry.group]?.[entry.id]?.[entry.url];
      if (date === undefined) { errors.push(`${where}: no verified_on date for its quotes`); continue; }
      const dateMs = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? parseIsoDate(date) : null;
      if (dateMs === null) { errors.push(`${where}: verified_on is not a real YYYY-MM-DD date: ${JSON.stringify(date)}`); continue; }
      dated += 1;
      if (!staleness) continue;
      const window = quoteWindow(staleness, data, entry, recordsById);
      if (window.skip) continue;
      if (window.error) { errors.push(`${rel(file)}: reference ${entry.id}: ${window.error}`); continue; }
      if (todayMs === null) continue;
      const age = Math.floor((todayMs - dateMs) / DAY_MS);
      if (age < 0) { errors.push(`${where}: verified_on ${date} is in the future`); continue; }
      if (window.days === null) continue;
      if (age > window.days) errors.push(`${where}: quote verified_on ${date} is stale (${age} days; maximum ${window.days} for ${window.kind})`);
      const ends = new Date(dateMs + window.days * DAY_MS).toISOString().slice(0, 10);
      if (!nearest || ends < nearest.date) nearest = { date: ends, where: `${rel(file)}: ${entry.group} ${entry.id}` };
    }
    // A date (or a kind) that no quote holds is a leftover, never a fact.
    for (const [group, ids] of Object.entries(verified)) {
      if (!QUOTE_GROUPS.includes(group) || !isObject(ids)) { errors.push(`${rel(file)}: verified_on.${group} is not a quote group (${QUOTE_GROUPS.join(' | ')})`); continue; }
      if (!groups.includes(group)) continue;
      for (const [id, urls] of Object.entries(ids)) {
        for (const url of Object.keys(isObject(urls) ? urls : { '': 0 })) {
          if (!held.has(JSON.stringify([group, id, url]))) errors.push(`${rel(file)}: verified_on ${group} ${id} ${url || '(not URL -> date)'} holds no quotes`);
        }
      }
    }
    if (data.window_kind !== undefined) {
      if (!isObject(data.window_kind)) errors.push(`${rel(file)}: window_kind must be an object keyed by reference claim id`);
      else for (const id of Object.keys(data.window_kind)) if (!isObject(data.reference?.[id])) errors.push(`${rel(file)}: window_kind ${id} names no reference claim`);
    }
  }
  return { dated, nearest };
}

// --bump for quote dates: every source of `sources` ({ group, id, url }) gets
// verified_on = today. Only dates that exist move (a missing one is a structure
// error that stops --fetch before this). Returns how many dates moved.
function bumpQuoteDates(file, sources, today) {
  if (!sources.length) return 0;
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  let moved = 0;
  for (const { group, id, url } of sources) {
    const dates = data.verified_on?.[group]?.[id];
    if (!isObject(dates) || typeof dates[url] !== 'string' || dates[url] === today) continue;
    dates[url] = today;
    moved += 1;
  }
  if (moved) fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
  return moved;
}

const countQuotes = (groups) => groups.reduce((n, sources) => n + Object.values(sources || {}).reduce((m, quotes) => m + (Array.isArray(quotes) ? quotes.length : 0), 0), 0);

function main(argv) {
  const options = parseArgs(argv);
  const errors = [];
  const warnings = [];
  const shards = loadShards(options.factsDir, options.vendors);
  const evidence = new Map();
  // The `reference` groups of every evidence file (selected shards, shards left
  // out by --vendor, files without a shard): --fetch reads them all.
  const references = [];
  // Every evidence file with the groups whose quote dates are checked here: both
  // groups for a selected shard, `reference` alone for the rest.
  const dated = [];
  for (const shard of shards) {
    const ev = loadEvidence(options.evidenceDir, shard.vendor, errors);
    evidence.set(shard.vendor, ev);
    checkStructure(shard, ev, options, errors, warnings);
    if (ev.reference) references.push({ file: ev.file, vendor: shard.vendor, data: ev.data, reference: ev.reference });
    dated.push({ file: ev.file, data: ev.data, groups: QUOTE_GROUPS, recordsById: new Map(shard.data.records.map((record) => [record.id, record])) });
  }
  if (fs.existsSync(options.evidenceDir)) {
    const known = new Set(fs.readdirSync(options.factsDir).map((name) => name.replace(/\.json$/, '')));
    const loaded = new Set(shards.map((shard) => shard.vendor));
    for (const name of fs.readdirSync(options.evidenceDir).sort()) {
      if (!name.endsWith('.json')) continue;
      const vendor = name.replace(/\.json$/, '');
      const file = path.join(options.evidenceDir, name);
      if (known.has(vendor)) {
        if (loaded.has(vendor)) continue;
        // A shard left out by --vendor: its records are not checked against the
        // shard, its reference is read (and checked) all the same.
        const ev = loadEvidence(options.evidenceDir, vendor, errors);
        if (ev.reference) references.push({ file, vendor, data: ev.data, reference: ev.reference });
        dated.push({ file, data: ev.data, groups: ['reference'], recordsById: null });
        continue;
      }
      // A vendor with no registry record (a tool that is `none (evergreen-only)`)
      // may still back [doc] claims of a reference: its file holds only the
      // `reference` group (docs/sources.md, Tool behaviour — claim → quote).
      const before = references.length;
      if (!checkReferenceOnly(file, errors, references)) errors.push(`docs/registry-evidence/${name}: no matching facts shard`);
      else if (references.length > before) dated.push({ file, data: references[before].data, groups: ['reference'], recordsById: null });
    }
  }
  // Quote dates and windows (S5): structure in every mode, the calendar only
  // offline (--fetch is the run that refreshes the dates).
  const staleness = loadStalenessPolicy({ policyFile: options.policyFile }, errors);
  // --no-calendar: the required fast group checks structure only; the calendar
  // lives in the registry-freshness job, as for validate-registry (review S5,
  // finding 2: strict-safe and the release must not turn red by date).
  const windowToday = options.mode === 'offline' && !options.noCalendar ? (options.today || new Date().toISOString().slice(0, 10)) : null;
  const quoteDates = checkQuoteDates(dated, staleness, windowToday, errors);

  let report = { mode: options.mode, errors, warnings, records: [] };
  if (options.mode === 'fetch' && !errors.length) {
    const memo = new Map();
    for (const shard of shards) report.records.push(...checkQuotes(shard, evidence.get(shard.vendor), memo, options));
    report.reference = checkReferenceQuotes(references, memo, options);
    for (const claim of report.reference) {
      if (claim.status === 'quote_missing') errors.push(`reference quote missing: ${rel(references.find((group) => group.vendor === claim.vendor).file)}: reference ${claim.id}`);
    }
    // Every stored quote is looked for: the quotes in the files (records of the
    // selected shards, reference of every file) against those given a status.
    const inFiles = shards.reduce((n, shard) => n + countQuotes(Object.values(evidence.get(shard.vendor).records)), 0) + countQuotes(references.flatMap((group) => Object.values(group.reference)));
    const checked = [...report.records, ...report.reference].reduce((n, result) => n + result.sources.reduce((m, source) => m + (source.status === 'no_evidence' ? 0 : source.quotes), 0), 0);
    report.quotes = { in_files: inFiles, checked };
    if (inFiles !== checked) errors.push(`quotes in files: ${inFiles}, checked: ${checked}`);
    if (options.bump) {
      const today = options.today || new Date().toISOString().slice(0, 10);
      report.bumped = 0;
      for (const shard of shards) {
        const ids = report.records.filter((r) => r.vendor === shard.vendor && r.status === 'confirmed').map((r) => r.id);
        report.bumped += bumpShard(shard, ids, today);
      }
      // Quote dates: every confirmed source of either group, record confirmed or not.
      report.quote_dates_moved = 0;
      const confirmedOf = (results, group) => results.flatMap((r) => r.sources.filter((s) => s.status === 'confirmed').map((s) => ({ vendor: r.vendor, group, id: r.id, url: s.url })));
      const confirmed = [...confirmedOf(report.records, 'records'), ...confirmedOf(report.reference, 'reference')];
      const byFile = new Map();
      for (const source of confirmed) {
        const file = source.group === 'records' ? evidence.get(source.vendor).file : references.find((g) => g.vendor === source.vendor).file;
        if (!byFile.has(file)) byFile.set(file, []);
        byFile.get(file).push(source);
      }
      for (const [file, sources] of byFile) report.quote_dates_moved += bumpQuoteDates(file, sources, today);
    }
  }

  if (options.verbose || options.mode === 'fetch') for (const warning of warnings) console.log(`WARN: ${warning}`);
  else if (warnings.length) console.log(`${warnings.length} cited source(s) have no stored quote (legacy/retired records mostly; --verbose lists them)`);
  for (const error of errors) console.log(`ERROR: ${error}`);
  if (options.mode === 'fetch') {
    const counts = {};
    for (const record of report.records) {
      counts[record.status] = (counts[record.status] || 0) + 1;
      if (record.status === 'quote_missing' || record.status === 'fetch_failed' || record.status === 'unrendered') {
        console.log(`${record.status.toUpperCase()}: ${record.id}`);
        for (const source of record.sources) {
          if (source.status === 'fetch_failed' || source.status === 'unrendered') console.log(`  ${source.url}: ${source.error}`);
          for (const quote of source.missing) console.log(`  ${source.url}: missing "${quote}"`);
        }
      }
    }
    const refCounts = {};
    for (const claim of report.reference || []) {
      refCounts[claim.status] = (refCounts[claim.status] || 0) + 1;
      if (claim.status === 'quote_missing' || claim.status === 'fetch_failed' || claim.status === 'unrendered') {
        console.log(`${claim.status.toUpperCase()}: reference ${claim.id}`);
        for (const source of claim.sources) {
          if (source.status === 'fetch_failed' || source.status === 'unrendered') console.log(`  ${source.url}: ${source.error}`);
          for (const quote of source.missing) console.log(`  ${source.url}: missing "${quote}"`);
        }
      }
    }
    const viaRender = report.records.flatMap((record) => record.sources).filter((source) => source.status === 'confirmed' && source.seen_by === 'rendered').length;
    report.confirmed_only_rendered = viaRender;
    // The evidence for #39: pages whose quotes curl could not see.
    for (const url of new Set([...report.records, ...(report.reference || [])].flatMap((result) => result.sources).filter((source) => source.status === 'confirmed' && source.seen_by === 'rendered').map((source) => source.url))) console.log(`RENDERED: ${url}`);
    console.log(`records: ${JSON.stringify(counts)}${report.bumped !== undefined ? `; bumped ${report.bumped}; quote dates moved ${report.quote_dates_moved}` : ''}; sources confirmed only after rendering: ${viaRender}`);
    console.log(`reference: ${JSON.stringify(refCounts)}`);
    if (report.quotes) console.log(`quotes in files: ${report.quotes.in_files}, checked: ${report.quotes.checked}`);
  } else {
    const total = shards.reduce((n, shard) => n + shard.data.records.length, 0);
    const covered = shards.reduce((n, shard) => n + shard.data.records.filter((record) => {
      const stored = evidence.get(shard.vendor).records[record.id] || {};
      return (record.source || []).length && record.source.every((source) => stored[source.url]);
    }).length, 0);
    console.log(`evidence coverage: ${covered}/${total} records have a quote for every cited source`);
    console.log(`quote dates: ${quoteDates.dated} dated source(s)${quoteDates.nearest ? `; nearest window ends ${quoteDates.nearest.date} (${quoteDates.nearest.where})` : ''}`);
  }
  if (options.report) fs.writeFileSync(options.report, `${JSON.stringify(report, null, 2)}\n`);
  if (errors.length) { console.log(`FAILED registry evidence: ${errors.length} error(s)`); return 1; }
  return 0;
}

if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 2; }
}

module.exports = { normalize, htmlToText, matchKey, main, parseArgs, cacheKey, renderUrl, quoteSources, checkQuoteDates, bumpQuoteDates };
