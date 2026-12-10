#!/usr/bin/env node
// Offline tests for scripts/check-registry-sources.js. Every case builds its own
// fixture tree under os.tmpdir() and feeds pages through --page-cache, so no
// network is touched and the repository stays read-only.

'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { normalize, htmlToText, matchKey, renderUrl } = require('./check-registry-sources');

// Quote dates (S5, #122). Every case runs on a pinned day, and every fixture
// gets a verified_on date for each quote source (and window_kind for each
// reference claim) unless the case says otherwise, so the older cases test what
// they always tested. TODAY - FIX_DATE = 3 days, inside every window.
const TODAY = '2026-12-04';
const FIX_DATE = '2026-12-01';
const FIX_KIND = 'production';
function dated(evidence) {
  if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence)) return evidence;
  const out = JSON.parse(JSON.stringify(evidence));
  for (const group of ['records', 'reference']) {
    const ids = out[group];
    if (!ids || typeof ids !== 'object' || Array.isArray(ids)) continue;
    for (const [id, sources] of Object.entries(ids)) {
      if (!sources || typeof sources !== 'object' || Array.isArray(sources)) continue;
      for (const [url, quotes] of Object.entries(sources)) {
        if (!Array.isArray(quotes) || !quotes.length) continue;
        out.verified_on = out.verified_on || {};
        out.verified_on[group] = out.verified_on[group] || {};
        out.verified_on[group][id] = out.verified_on[group][id] || {};
        if (out.verified_on[group][id][url] === undefined) out.verified_on[group][id][url] = FIX_DATE;
      }
      if (group === 'reference' && !(out.window_kind && id in out.window_kind)) out.window_kind = { ...(out.window_kind || {}), [id]: FIX_KIND };
    }
  }
  return out;
}

const SCRIPT = path.join(__dirname, 'check-registry-sources.js');
const URL_A = 'https://docs.example.com/models/alpha';
const URL_B = 'https://docs.example.com/pricing';
const PAGE_A = '# Alpha\n\n| Model | Context |\n| :-- | :-- |\n| `alpha-1` | 1M tokens |\n\nAlpha 1 is **generally available**.';
const PAGE_B = '<html><body><p>Alpha 1 costs $3&nbsp;/ MTok input.</p></body></html>';

let failures = 0;
let passed = 0;
let skipped = 0;

// --only <regex> (repeatable): run only the cases whose name matches one of them.
// The mutation provers (s5, K10) run one case per mutation instead of all of them;
// each case still builds its own fixture, so a case does not depend on another.
// A filter that matches no case is a failure, so a stale filter cannot pass empty.
// Each filter must match at least one case on its own; the report names a filter by its
// number, not its text, so a FAIL line never echoes a mutation's expected pattern.
const ONLY = [];
for (let i = 2; i < process.argv.length; i++) {
  if (process.argv[i] === '--only' && i + 1 < process.argv.length) {
    try { ONLY.push({ rx: new RegExp(process.argv[++i]), hits: 0 }); } catch (e) { console.log(`FAIL arguments: --only ${ONLY.length + 1} is not a regular expression (${e.message})`); process.exitCode = 2; return; }
  } else { console.log(`FAIL arguments: unknown ${process.argv[i]} (only --only <regex>)`); process.exitCode = 2; return; }
}

function check(name, fn) {
  if (ONLY.length) {
    const hit = ONLY.filter((f) => f.rx.test(name));
    if (!hit.length) { skipped += 1; return; }
    for (const f of hit) f.hits += 1;
  }
  try {
    fn();
    passed += 1;
    console.log(`PASS ${name}`);
  } catch (error) {
    failures += 1;
    console.log(`FAIL ${name}: ${error.message}`);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function key(url) {
  return crypto.createHash('sha1').update(url).digest('hex').slice(0, 12);
}

function shardText(lastVerified) {
  // Hand-formatted on purpose: --bump must edit one line, not re-serialise.
  return [
    '{',
    '  "document_type": "provider_shard",',
    '  "provider_family": "example",',
    '  "records": [',
    '    {',
    '      "id": "example.alpha-1.api",',
    '      "vendor": "example",',
    '      "model_id": "alpha-1",',
    '      "channel": "production",',
    `      "last_verified": "${lastVerified}",`,
    '      "source": [',
    `        { "url": "${URL_A}", "kind": "official_docs", "supports": ["model_id", "channel"] },`,
    `        { "url": "${URL_B}", "kind": "official_docs", "supports": ["claims.pricing_snapshot"] }`,
    '      ]',
    '    }',
    '  ]',
    '}',
    '',
  ].join('\n');
}

// rendered: { [url]: text } is what a headless browser would have built (<key>.rendered.txt).
function fixture({ evidence, pageA = PAGE_A, pageB = PAGE_B, cachePages = true, rendered = {}, raw = false }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-registry-sources-'));
  const facts = path.join(root, 'facts');
  const ev = path.join(root, 'evidence');
  const cache = path.join(root, 'cache');
  fs.mkdirSync(facts);
  fs.mkdirSync(ev);
  fs.mkdirSync(cache);
  fs.writeFileSync(path.join(facts, 'example.json'), shardText('2026-01-01'));
  fs.writeFileSync(path.join(facts, 'index.json'), '{}\n');
  if (evidence !== undefined) fs.writeFileSync(path.join(ev, 'example.json'), `${JSON.stringify(raw ? evidence : dated(evidence), null, 2)}\n`);
  if (cachePages) {
    fs.writeFileSync(path.join(cache, `${key(URL_A)}.txt`), pageA);
    fs.writeFileSync(path.join(cache, `${key(URL_B)}.txt`), htmlToText(pageB));
  }
  for (const [url, text] of Object.entries(rendered)) fs.writeFileSync(path.join(cache, `${key(url)}.rendered.txt`), text);
  return { root, facts, ev, cache };
}

function run(f, args) {
  // No browser unless a case feeds rendered pages through the cache: the
  // offline suite must not depend on what the machine has installed.
  const env = { ...process.env };
  delete env.REGISTRY_BROWSER;
  delete env.PM_POLICY_PATH;
  const pinned = args.includes('--today') ? [] : ['--today', TODAY];
  const result = spawnSync(process.execPath, [SCRIPT, '--facts-dir', f.facts, '--evidence-dir', f.ev, ...pinned, ...args], { encoding: 'utf8', env });
  return { code: result.status, out: `${result.stdout}${result.stderr}` };
}

const goodEvidence = {
  vendor: 'example',
  records: {
    'example.alpha-1.api': {
      [URL_A]: ['| alpha-1 | 1M tokens |', 'Alpha 1 is generally available.'],
      [URL_B]: ['Alpha 1 costs $3 / MTok input.'],
    },
  },
};

// Issue #93: the DOM text must read like the page. Inline tags and React's
// <!-- --> markers add no space; block elements still separate their text.
check('htmlToText: inline tags add no space before punctuation (#93)', () => {
  const cases = [
    ['<p>Not supported on Gemini 4 models or <code>gemini-3.8-flash</code>.</p>', 'Not supported on Gemini 4 models or gemini-3.8-flash.'],
    ['<p>Required range: <!-- --><code>1 &lt;= x &lt;= 10</code></p>', 'Required range: 1 <= x <= 10'],
    ['<p><code>temperature</code>, <code>presence_penalty</code>, and <strong>n</strong> are fixed.</p>', 'temperature, presence_penalty, and n are fixed.'],
    ['<p>Weights are on <a href="https://hf.co">Hugging Face</a>.</p>', 'Weights are on Hugging Face.'],
  ];
  for (const [html, quote] of cases) {
    const text = normalize(htmlToText(html));
    assert(text.includes(normalize(quote)), `"${quote}" not found in "${text}"`);
  }
});

check('matchKey: whitespace does not decide a match, in either direction (#93)', () => {
  const pairs = [
    ['Deprecated: Gemini 3.7 Flash ( gemini-3.7-flash ) is deprecated.', 'Deprecated: Gemini 3.7 Flash (gemini-3.7-flash) is deprecated.'],
    ['enhance , anime , photographic', 'enhance, anime, photographic'],
    ['Required range : 1 <= x <= 10', 'Required range: 1 <= x <= 10'],
    ["Claude Code Anthropic's command-line coding assistant", "Claude CodeAnthropic's command-line coding assistant"],
  ];
  for (const [a, b] of pairs) assert(matchKey(a) === matchKey(b), `${matchKey(a)} != ${matchKey(b)}`);
  assert(!matchKey('Alpha 1 is in preview').includes(matchKey('Alpha 1 is generally available')), 'different words must still differ');
});

check('htmlToText: block elements still separate their text (#93)', () => {
  const text = normalize(htmlToText('<table><tr><td>alpha</td><td>beta</td></tr></table><p>one</p><p>two</p><ul><li>x</li><li>y</li></ul><h2>Title</h2><div>body</div>a<br>b'));
  for (const glued of ['alphabeta', 'onetwo', 'xy', 'Titlebody', 'ab']) assert(!text.includes(glued), `"${glued}" glued in "${text}"`);
  assert(text.includes('alpha beta') && text.includes('one two'), text);
});

check('normalize folds markdown, curly quotes, dashes and whitespace', () => {
  assert(normalize('**Alpha** `1` — “GA”\n\n[docs](https://x)') === 'Alpha 1 - "GA" docs', normalize('**Alpha** `1` — “GA”\n\n[docs](https://x)'));
});

check('offline: valid evidence passes with full coverage', () => {
  const r = run(fixture({ evidence: goodEvidence }), []);
  assert(r.code === 0, r.out);
  assert(/coverage: 1\/1/.test(r.out), r.out);
});

check('offline: a quote for a URL the record does not cite is an error', () => {
  const evidence = JSON.parse(JSON.stringify(goodEvidence));
  evidence.records['example.alpha-1.api']['https://elsewhere.example.com/'] = ['some quote text'];
  const r = run(fixture({ evidence }), []);
  assert(r.code === 1 && /not cited in the record's source/.test(r.out), r.out);
});

check('offline: evidence for an unknown record is an error', () => {
  const evidence = JSON.parse(JSON.stringify(goodEvidence));
  evidence.records['example.beta-2.api'] = { [URL_A]: ['some quote text'] };
  const r = run(fixture({ evidence }), []);
  assert(r.code === 1 && /no such record/.test(r.out), r.out);
});

check('offline: a too-short quote proves nothing and is an error', () => {
  const evidence = JSON.parse(JSON.stringify(goodEvidence));
  evidence.records['example.alpha-1.api'][URL_B] = ['$3'];
  const r = run(fixture({ evidence }), []);
  assert(r.code === 1 && /too short/.test(r.out), r.out);
});

check('offline: a missing source is a warning, an error only with --strict-coverage', () => {
  const evidence = JSON.parse(JSON.stringify(goodEvidence));
  delete evidence.records['example.alpha-1.api'][URL_B];
  const f = fixture({ evidence });
  const loose = run(f, []);
  assert(loose.code === 0 && /1 cited source\(s\) have no stored quote/.test(loose.out), loose.out);
  const strict = run(f, ['--strict-coverage']);
  assert(strict.code === 1 && /no stored quote/.test(strict.out), strict.out);
});

check('fetch+bump: every quote found -> confirmed and last_verified moves, one line only', () => {
  const f = fixture({ evidence: goodEvidence });
  const before = fs.readFileSync(path.join(f.facts, 'example.json'), 'utf8');
  const r = run(f, ['--fetch', '--bump', '--page-cache', f.cache, '--today', '2026-12-04']);
  assert(r.code === 0 && /"confirmed":1/.test(r.out) && /bumped 1/.test(r.out), r.out);
  const after = fs.readFileSync(path.join(f.facts, 'example.json'), 'utf8');
  assert(after === before.replace('"last_verified": "2026-01-01"', '"last_verified": "2026-12-04"'), 'bump must change exactly the last_verified line');
});

check('fetch+bump: a vanished quote (absent from the rendered page too) -> quote_missing, named, nothing bumped', () => {
  const changed = PAGE_A.replace('1M tokens', '2M tokens');
  const f = fixture({ evidence: goodEvidence, pageA: changed, rendered: { [URL_A]: changed } });
  const r = run(f, ['--fetch', '--bump', '--page-cache', f.cache, '--today', '2026-12-04']);
  assert(r.code === 0 && /QUOTE_MISSING: example\.alpha-1\.api/.test(r.out) && /missing "\| alpha-1 \| 1M tokens \|"/.test(r.out), r.out);
  assert(/bumped 0/.test(r.out), r.out);
  assert(fs.readFileSync(path.join(f.facts, 'example.json'), 'utf8').includes('"last_verified": "2026-01-01"'), 'a record with a missing quote must keep its date');
});

// Issue #39: single-page-app docs. The raw HTML is a shell; the text exists
// only in the DOM a browser builds.
const SHELL = 'Skip to main content Get API key Loading';

check('#39 must pass: quote absent from the raw shell but present on the rendered page -> confirmed and bumped', () => {
  const f = fixture({ evidence: goodEvidence, pageA: SHELL, rendered: { [URL_A]: PAGE_A } });
  const report = path.join(f.root, 'report.json');
  const r = run(f, ['--fetch', '--bump', '--page-cache', f.cache, '--today', '2026-12-04', '--report', report]);
  assert(r.code === 0 && /"confirmed":1/.test(r.out) && /bumped 1/.test(r.out), r.out);
  assert(/confirmed only after rendering: 1/.test(r.out), r.out);
  const sources = JSON.parse(fs.readFileSync(report, 'utf8')).records[0].sources;
  assert(sources.find((s) => s.url === URL_A).seen_by === 'rendered' && sources.find((s) => s.url === URL_B).seen_by === 'raw', JSON.stringify(sources));
});

check('#39 must pass: a quote found in the raw page never needs a browser', () => {
  const f = fixture({ evidence: goodEvidence });
  const r = run(f, ['--fetch', '--page-cache', f.cache]);
  assert(r.code === 0 && /"confirmed":1/.test(r.out) && /confirmed only after rendering: 0/.test(r.out), r.out);
});

check('#39 must fail: quote absent from the raw shell and no browser -> unrendered (unknown), never quote_missing, never bumped', () => {
  const f = fixture({ evidence: goodEvidence, pageA: SHELL });
  const r = run(f, ['--fetch', '--bump', '--page-cache', f.cache, '--today', '2026-12-04']);
  assert(r.code === 0 && /UNRENDERED: example\.alpha-1\.api/.test(r.out) && !/QUOTE_MISSING/.test(r.out), r.out);
  assert(/no browser to render/.test(r.out) && /bumped 0/.test(r.out), r.out);
});

check('#39 must fail: rendered page still lacks one of two quotes -> quote_missing names only that quote', () => {
  const f = fixture({ evidence: goodEvidence, pageA: SHELL, rendered: { [URL_A]: PAGE_A.replace('generally available', 'in preview') } });
  const r = run(f, ['--fetch', '--bump', '--page-cache', f.cache, '--today', '2026-12-04']);
  assert(/QUOTE_MISSING/.test(r.out) && /missing "Alpha 1 is generally available\."/.test(r.out) && !/missing "\| alpha-1/.test(r.out), r.out);
  assert(/bumped 0/.test(r.out), r.out);
});

// The real browser path. Needs a Chrome/Chromium: CI's registry-sources job
// sets REGISTRY_BROWSER; elsewhere this case is skipped and says so.
if (process.env.REGISTRY_BROWSER) {
  check('render: a headless browser sees text that only JavaScript writes', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-render-'));
    const file = path.join(dir, 'spa.html');
    fs.writeFileSync(file, '<html><body><div id="app">Loading</div><script>document.getElementById("app").textContent = "Alpha 1 is " + "generally available.";</script></body></html>');
    const url = `file://${file.replace(/\\/g, '/')}`;
    const raw = normalize(htmlToText(fs.readFileSync(file, 'utf8')));
    assert(!raw.includes('Alpha 1 is generally available.'), 'precondition: the quote is not in the raw HTML');
    const page = renderUrl(url, process.env.REGISTRY_BROWSER);
    assert(page.ok, page.error);
    assert(normalize(page.text).includes('Alpha 1 is generally available.'), page.text.slice(0, 300));
  });
} else console.log('note: the real-browser case did not run here (REGISTRY_BROWSER is not set); the registry-sources job runs the browser path against the live pages');

check('fetch+bump: a record without evidence is never bumped', () => {
  const f = fixture({ evidence: { vendor: 'example', records: {} } });
  const r = run(f, ['--fetch', '--bump', '--page-cache', f.cache, '--today', '2026-12-04']);
  assert(/"no_evidence":1/.test(r.out) && /bumped 0/.test(r.out), r.out);
});

// A vendor with no registry record (spec 0002 AC-7: `none (evergreen-only)`, e.g.
// Copilot in PowerPoint) may still back [doc] claims of a reference: its evidence
// file has no facts shard and holds only the `reference` group (claim id -> URL ->
// [quotes]). Any other file without a shard stays an error. Mutation proof:
// scripts/w1-harness/k10-prove-adapters-a-bites.js (K10, the shardless branch).
const URL_R = 'https://help.example.org/tool/article';
const refOnly = (over = {}) => ({ vendor: 'other', reference: { 'reference.other-tool': { [URL_R]: ['The tool keeps your template when you open it first.'] } }, ...over });
function withShardless(name, content) {
  const f = fixture({ evidence: goodEvidence });
  fs.writeFileSync(path.join(f.ev, name), typeof content === 'string' ? content : `${JSON.stringify(dated(content), null, 2)}\n`);
  return run(f, []);
}

check('reference-only must pass: a file without a facts shard that holds only `reference`', () => {
  const r = withShardless('other.json', refOnly());
  assert(r.code === 0 && !/other\.json/.test(r.out), r.out);
});

check('reference-only must pass: `records` present but empty', () => {
  const r = withShardless('other.json', refOnly({ records: {} }));
  assert(r.code === 0 && !/other\.json/.test(r.out), r.out);
});

check('reference-only must fail: a shardless file with `records` keeps "no matching facts shard"', () => {
  const r = withShardless('other.json', refOnly({ records: { 'other.tool.app': { [URL_R]: ['The tool keeps your template when you open it first.'] } } }));
  assert(r.code === 1 && /other\.json: no matching facts shard/.test(r.out), r.out);
});

check('reference-only must fail: a shardless file without `reference` (or an empty one) keeps "no matching facts shard"', () => {
  for (const content of [{ vendor: 'other' }, { vendor: 'other', reference: {} }, { vendor: 'other', reference: [] }]) {
    const r = withShardless('other.json', content);
    assert(r.code === 1 && /other\.json: no matching facts shard/.test(r.out), `${JSON.stringify(content)}: ${r.out}`);
  }
});

check('reference-only must fail: vendor differs from the file name', () => {
  const r = withShardless('other.json', refOnly({ vendor: 'another' }));
  assert(r.code === 1 && /other\.json: vendor must be "other"/.test(r.out), r.out);
});

// The structure of `reference` is the same rule in a file without a shard
// (other.json) and in a file with one (example.json): each branch is checked in
// both (review K10 r1: a shard file's `reference` was never read).
const URL_R2 = 'https://help.example.org/tool/other';
const REF_QUOTE = 'The tool keeps your template when you open it first.';
function withReference(kind, reference) {
  if (kind === 'shardless') return withShardless('other.json', refOnly({ reference }));
  const f = fixture({ evidence: { ...goodEvidence, reference } });
  return run(f, []);
}
const FILE_OF = { shardless: /other\.json/, shard: /example\.json/ };
const rxEsc = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

check('reference in a shard file must pass: a valid group next to `records`', () => {
  const r = withReference('shard', { 'reference.other-tool': { [URL_R2]: [REF_QUOTE] } });
  assert(r.code === 0 && !/ERROR/.test(r.out), r.out);
});

check('reference must fail (shard file, reviewer probe): a key that is not a URL and a non-string quote', () => {
  const r = withReference('shard', { 'reference.x': { 'not-a-url': ['x', 5] } });
  assert(r.code === 1 && /example\.json: reference reference\.x: not-a-url is not a URL/.test(r.out) && /example\.json: reference reference\.x: not-a-url: quotes must be strings/.test(r.out), r.out);
});

for (const kind of ['shardless', 'shard']) {
  check(`reference must fail (${kind} file): a claim that is not URL -> [quotes]`, () => {
    const r = withReference(kind, { 'reference.other-tool': [REF_QUOTE] });
    assert(r.code === 1 && FILE_OF[kind].test(r.out) && /reference reference\.other-tool: must map URL -> \[quotes\]/.test(r.out), r.out);
  });
  check(`reference must fail (${kind} file): a key that is not a URL`, () => {
    const r = withReference(kind, { 'reference.other-tool': { 'help.example.org/tool': [REF_QUOTE] } });
    assert(r.code === 1 && FILE_OF[kind].test(r.out) && /help\.example\.org\/tool is not a URL/.test(r.out), r.out);
  });
  check(`reference must fail (${kind} file): an empty quote list`, () => {
    const r = withReference(kind, { 'reference.other-tool': { [URL_R2]: [] } });
    assert(r.code === 1 && /reference reference\.other-tool: \S+ needs at least one quote/.test(r.out), r.out);
  });
  check(`reference must fail (${kind} file): a quote that is not a string`, () => {
    const r = withReference(kind, { 'reference.other-tool': { [URL_R2]: [42] } });
    assert(r.code === 1 && /reference reference\.other-tool: \S+: quotes must be strings/.test(r.out), r.out);
  });
  check(`reference must fail (${kind} file): a too-short quote`, () => {
    const r = withReference(kind, { 'reference.other-tool': { [URL_R2]: ['$3'] } });
    assert(r.code === 1 && /reference reference\.other-tool: \S+: quote too short to prove anything/.test(r.out), r.out);
  });
  check(`reference must fail (${kind} file): a too-long quote`, () => {
    const r = withReference(kind, { 'reference.other-tool': { [URL_R2]: ['x'.repeat(401)] } });
    assert(r.code === 1 && /reference reference\.other-tool: \S+: quote longer than 400 chars/.test(r.out), r.out);
  });
  check(`reference must fail (${kind} file): a duplicate quote (after normalisation)`, () => {
    const r = withReference(kind, { 'reference.other-tool': { [URL_R2]: [REF_QUOTE, REF_QUOTE.replace('tool', 'tool ')] } });
    assert(r.code === 1 && /reference reference\.other-tool: \S+: duplicate quote/.test(r.out), r.out);
  });
}

check('reference-only must fail: invalid JSON in a shardless file', () => {
  const r = withShardless('other.json', '{ "vendor": "other", ');
  assert(r.code === 1 && /other\.json: invalid JSON/.test(r.out), r.out);
});

check('evidence must fail: invalid JSON in a shard file', () => {
  const f = fixture({ evidence: goodEvidence });
  fs.writeFileSync(path.join(f.ev, 'example.json'), '{ "vendor": "example", ');
  const r = run(f, []);
  assert(r.code === 1 && /example\.json: invalid JSON/.test(r.out), r.out);
});

check('evidence must fail: a file that is not a JSON object (null, array, number) is an ERROR line, never a crash', () => {
  for (const [name, content] of [['other.json', 'null\n'], ['other.json', '[]\n'], ['example.json', 'null\n'], ['example.json', '7\n']]) {
    const f = fixture({ evidence: goodEvidence });
    fs.writeFileSync(path.join(f.ev, name), content);
    const r = run(f, []);
    assert(r.code === 1 && new RegExp(`ERROR: [^\\n]*${rxEsc(name)}: must be a JSON object`).test(r.out) && !/TypeError|Cannot read/.test(r.out), `${name} = ${content.trim()}: ${r.out}`);
  }
});

// --fetch reads `reference` too (review K10 r1, important 3; class C of wave 2,
// issue #121): every stored quote is looked for, whichever group holds it, and
// the summary counts them: "quotes in files: N, checked: M"; N != M is an error.
// A reference quote has no record and no last_verified, so a missing one fails the
// run (nothing else would ever show it); fetch_failed / unrendered stay unknown.
function fetchFixture({ page = 'Help. The tool keeps your template when you open it first. More.', rendered = {} } = {}) {
  const f = fixture({ evidence: { ...goodEvidence, reference: { 'reference.example-tool': { [URL_R2]: [REF_QUOTE] } } }, rendered });
  fs.writeFileSync(path.join(f.ev, 'other.json'), `${JSON.stringify(dated(refOnly()), null, 2)}\n`);
  fs.writeFileSync(path.join(f.cache, `${key(URL_R)}.txt`), page);
  fs.writeFileSync(path.join(f.cache, `${key(URL_R2)}.txt`), `Other tool: ${REF_QUOTE}`);
  return f;
}

check('fetch reference must pass: quotes of `reference` in a shardless and in a shard file are confirmed and counted', () => {
  const f = fetchFixture();
  const report = path.join(f.root, 'report.json');
  const r = run(f, ['--fetch', '--page-cache', f.cache, '--report', report]);
  assert(r.code === 0 && /quotes in files: 5, checked: 5/.test(r.out) && !/QUOTE_MISSING/.test(r.out), r.out);
  const ref = JSON.parse(fs.readFileSync(report, 'utf8')).reference || [];
  const ids = ref.map((x) => `${x.id}:${x.status}`).sort();
  assert(JSON.stringify(ids) === JSON.stringify(['reference.example-tool:confirmed', 'reference.other-tool:confirmed']), JSON.stringify(ref));
});

check('fetch reference must fail: a reference quote gone from its page (rendered too) -> QUOTE_MISSING, named, exit 1', () => {
  const gone = 'Help. The tool now ignores your template. More.';
  const f = fetchFixture({ page: gone, rendered: { [URL_R]: gone } });
  const r = run(f, ['--fetch', '--page-cache', f.cache]);
  assert(r.code === 1 && /QUOTE_MISSING: reference reference\.other-tool/.test(r.out) && new RegExp(`${rxEsc(URL_R)}: missing "The tool keeps your template`).test(r.out), r.out);
  assert(/quotes in files: 5, checked: 5/.test(r.out) && !/QUOTE_MISSING: reference reference\.example-tool/.test(r.out), r.out);
});

// #153: a record that lists one URL twice (supports split across two entries,
// as the openai gpt-6-* .app/.codex records do) has its quotes stored once; the
// summary must count them once, not once per entry ("checked" > "in files").
check('fetch must pass: a URL listed twice in one record is checked and counted once', () => {
  const f = fixture({ evidence: goodEvidence });
  const file = path.join(f.facts, 'example.json');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(
    `{ "url": "${URL_A}", "kind": "official_docs", "supports": ["model_id", "channel"] },`,
    `{ "url": "${URL_A}", "kind": "official_docs", "supports": ["model_id"] },\n        { "url": "${URL_A}", "kind": "official_docs", "supports": ["channel"] },`,
  ));
  assert((fs.readFileSync(file, 'utf8').match(new RegExp(rxEsc(URL_A), 'g')) || []).length === 2, 'fixture must list URL_A twice');
  const r = run(f, ['--fetch', '--page-cache', f.cache]);
  assert(r.code === 0 && /quotes in files: 3, checked: 3/.test(r.out) && !/ERROR/.test(r.out), r.out);
});

check('fetch reference must fail (unknown, not missing): a reference quote absent from a raw shell with no browser -> UNRENDERED, exit 0', () => {
  const f = fetchFixture({ page: SHELL });
  const r = run(f, ['--fetch', '--page-cache', f.cache]);
  assert(r.code === 0 && /UNRENDERED: reference reference\.other-tool/.test(r.out) && !/QUOTE_MISSING/.test(r.out), r.out);
});

// S5 (#122): freshness is counted per quote. verified_on mirrors the groups
// (group -> id -> URL -> date); the window is the one references/policy.json
// gives the kind: the record's channel/status for `records`, window_kind for a
// `reference` claim. Mutation proof: scripts/w1-harness/s5-prove-quote-dates-bites.js.
const POLICY = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'plugins/prompt-master/skills/prompt-master/references/policy.json'), 'utf8')).staleness;
const daysBefore = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) - n * 86400000).toISOString().slice(0, 10);
const refEvidence = (date, kind) => {
  const ev = dated({ ...goodEvidence, reference: { 'reference.example-tool': { [URL_R2]: [REF_QUOTE] } } });
  if (date === null) delete ev.verified_on.reference;
  else ev.verified_on.reference['reference.example-tool'][URL_R2] = date;
  if (kind === null) delete ev.window_kind;
  else ev.window_kind['reference.example-tool'] = kind;
  return ev;
};
const SHORT = POLICY.short_window_days;
const LONG = POLICY.production_window_days;

check('quote dates must pass: a reference quote dated inside the window of its kind (preview, last day; production)', () => {
  for (const [date, kind] of [[daysBefore(TODAY, SHORT), 'preview'], [daysBefore(TODAY, SHORT + 1), 'production'], [daysBefore(TODAY, LONG), 'production']]) {
    const r = run(fixture({ evidence: refEvidence(date, kind), raw: true }), []);
    assert(r.code === 0 && !/ERROR/.test(r.out), `${date} ${kind}: ${r.out}`);
    assert(/quote dates: 3 dated source\(s\)/.test(r.out), r.out);
  }
});

check('quote dates must pass: a shardless reference-only file dated inside its window', () => {
  const r = withShardless('other.json', { ...dated(refOnly()), window_kind: { 'reference.other-tool': 'beta' } });
  assert(r.code === 0 && !/ERROR/.test(r.out), r.out);
});

check('quote dates must fail: a reference quote without a date', () => {
  const r = run(fixture({ evidence: refEvidence(null, 'production'), raw: true }), []);
  assert(r.code === 1 && new RegExp(`example\\.json: reference reference\\.example-tool: ${rxEsc(URL_R2)}: no verified_on date`).test(r.out), r.out);
});

check('quote dates must fail: a record quote without a date', () => {
  const ev = dated(goodEvidence);
  delete ev.verified_on.records['example.alpha-1.api'][URL_B];
  const r = run(fixture({ evidence: ev, raw: true }), []);
  assert(r.code === 1 && new RegExp(`records example\\.alpha-1\\.api: ${rxEsc(URL_B)}: no verified_on date`).test(r.out), r.out);
});

check('quote dates must fail: a reference date older than the window of its kind (preview), the same date passes as production', () => {
  const old = daysBefore(TODAY, SHORT + 1);
  const r = run(fixture({ evidence: refEvidence(old, 'preview'), raw: true }), []);
  assert(r.code === 1 && new RegExp(`reference reference\\.example-tool: ${rxEsc(URL_R2)}: quote verified_on ${old} is stale \\(${SHORT + 1} days; maximum ${SHORT} for preview\\)`).test(r.out), r.out);
  const ok = run(fixture({ evidence: refEvidence(old, 'production'), raw: true }), []);
  assert(ok.code === 0, ok.out);
});

check('quote dates, --no-calendar: a stale date passes, a missing date still fails (structure only)', () => {
  const old = daysBefore(TODAY, LONG + 1);
  const ok = run(fixture({ evidence: refEvidence(old, 'production'), raw: true }), ['--no-calendar']);
  assert(ok.code === 0, ok.out);
  const ev = dated(goodEvidence);
  delete ev.verified_on.records['example.alpha-1.api'][URL_B];
  const r = run(fixture({ evidence: ev, raw: true }), ['--no-calendar']);
  assert(r.code === 1 && /no verified_on date/.test(r.out), r.out);
});

check('quote dates must fail: a reference date older than the production window', () => {
  const old = daysBefore(TODAY, LONG + 1);
  const r = run(fixture({ evidence: refEvidence(old, 'production'), raw: true }), []);
  assert(r.code === 1 && new RegExp(`quote verified_on ${old} is stale \\(${LONG + 1} days; maximum ${LONG} for production\\)`).test(r.out), r.out);
});

check('quote dates must fail: a record quote older than the window of its record (the record\'s channel is the kind)', () => {
  const old = daysBefore(TODAY, LONG + 1);
  const ev = dated(goodEvidence);
  ev.verified_on.records['example.alpha-1.api'][URL_A] = old;
  const r = run(fixture({ evidence: ev, raw: true }), []);
  assert(r.code === 1 && new RegExp(`records example\\.alpha-1\\.api: ${rxEsc(URL_A)}: quote verified_on ${old} is stale \\(${LONG + 1} days; maximum ${LONG} for production\\)`).test(r.out), r.out);
});

check('quote dates must fail: a reference claim without window_kind, or with a kind policy.json gives no window', () => {
  const none = run(fixture({ evidence: refEvidence(FIX_DATE, null), raw: true }), []);
  assert(none.code === 1 && /reference reference\.example-tool: no window_kind/.test(none.out), none.out);
  for (const kind of ['retired', 'evergreen']) {
    const r = run(fixture({ evidence: refEvidence(FIX_DATE, kind), raw: true }), []);
    assert(r.code === 1 && new RegExp(`window_kind "${kind}" has no window in policy\\.json`).test(r.out), `${kind}: ${r.out}`);
  }
});

check('quote dates must fail: not a real date, a date in the future, a date that holds no quote', () => {
  const bad = run(fixture({ evidence: refEvidence('2026-02-30', 'production'), raw: true }), []);
  assert(bad.code === 1 && /verified_on is not a real YYYY-MM-DD date/.test(bad.out), bad.out);
  const future = run(fixture({ evidence: refEvidence('2026-12-05', 'production'), raw: true }), []);
  assert(future.code === 1 && /verified_on 2026-12-05 is in the future/.test(future.out), future.out);
  const ev = refEvidence(FIX_DATE, 'production');
  ev.verified_on.reference['reference.example-tool']['https://help.example.org/gone'] = FIX_DATE;
  const orphan = run(fixture({ evidence: ev, raw: true }), []);
  assert(orphan.code === 1 && /verified_on reference reference\.example-tool https:\/\/help\.example\.org\/gone holds no quotes/.test(orphan.out), orphan.out);
});

check('quote dates: --fetch refreshes, so an old date does not stop it (calendar is offline only)', () => {
  const f = fixture({ evidence: refEvidence(daysBefore(TODAY, LONG + 1), 'production'), raw: true });
  fs.writeFileSync(path.join(f.cache, `${key(URL_R2)}.txt`), `Other tool: ${REF_QUOTE}`);
  const r = run(f, ['--fetch', '--page-cache', f.cache]);
  assert(r.code === 0 && /quotes in files: 4, checked: 4/.test(r.out), r.out);
});

check('quote dates must fail: --bump moves verified_on of a confirmed reference quote (and of confirmed record quotes), never of an unconfirmed one', () => {
  const ev = refEvidence('2026-11-01', 'preview');
  ev.verified_on.records['example.alpha-1.api'][URL_A] = '2026-11-01';
  const changed = PAGE_A.replace('1M tokens', '2M tokens');
  const f = fixture({ evidence: ev, raw: true, pageA: changed, rendered: { [URL_A]: changed } });
  fs.writeFileSync(path.join(f.cache, `${key(URL_R2)}.txt`), `Other tool: ${REF_QUOTE}`);
  const r = run(f, ['--fetch', '--bump', '--page-cache', f.cache, '--today', '2026-12-08']);
  assert(r.code === 0 && /bumped 0; quote dates moved 2/.test(r.out), r.out);
  const after = JSON.parse(fs.readFileSync(path.join(f.ev, 'example.json'), 'utf8')).verified_on;
  assert(after.reference['reference.example-tool'][URL_R2] === '2026-12-08', `reference date not moved: ${JSON.stringify(after.reference)}`);
  assert(after.records['example.alpha-1.api'][URL_B] === '2026-12-08', `confirmed record source not moved: ${JSON.stringify(after.records)}`);
  assert(after.records['example.alpha-1.api'][URL_A] === '2026-11-01', `a source with a missing quote moved: ${JSON.stringify(after.records)}`);
  assert(fs.readFileSync(path.join(f.facts, 'example.json'), 'utf8').includes('"last_verified": "2026-01-01"'), 'the record with a missing quote keeps last_verified');
  const back = run(f, ['--today', '2026-12-20']);
  assert(back.code === 0, `the moved reference date is inside the preview window again: ${back.out}`);
});

check('quote dates: --bump on a shardless reference-only file moves its date too', () => {
  const f = fetchFixture();
  const r = run(f, ['--fetch', '--bump', '--page-cache', f.cache, '--today', '2026-12-08']);
  assert(r.code === 0 && /quote dates moved 4/.test(r.out), r.out);
  const other = JSON.parse(fs.readFileSync(path.join(f.ev, 'other.json'), 'utf8'));
  assert(other.verified_on.reference['reference.other-tool'][URL_R] === '2026-12-08', JSON.stringify(other.verified_on));
});

check('header: the script says what it does with the `reference` group', () => {
  const src = fs.readFileSync(SCRIPT, 'utf8');
  const header = src.slice(0, src.indexOf("'use strict'"));
  assert(/\breference\b/.test(header), header.slice(0, 300));
});

check('--bump without --fetch is refused', () => {
  const r = run(fixture({ evidence: goodEvidence }), ['--bump']);
  assert(r.code === 2 && /--bump needs --fetch/.test(r.out), r.out);
});

check('--only runs just the matching cases, and each filter that matches none fails', () => {
  const self = (args) => spawnSync(process.execPath, [__filename, ...args], { encoding: 'utf8', env: { ...process.env, REGISTRY_BROWSER: '' }, timeout: 120000 });
  const one = self(['--only', '^--bump without --fetch']);
  assert(one.status === 0 && /^PASS --bump without --fetch is refused$/m.test(one.stdout) && (one.stdout.match(/^PASS /gm) || []).length === 1 && /OK: 1\/1 .*skipped by --only/.test(one.stdout), one.stdout);
  const none = self(['--only', 'no case has this name']);
  assert(none.status === 1 && /FAIL --only: filter 1 of 1 matches no case/.test(none.stdout) && !/no case has this name/.test(none.stdout), none.stdout);
  const stale = self(['--only', '^--bump without --fetch', '--only', 'no case has this name']);
  assert(stale.status === 1 && /FAIL --only: filter 2 of 2 matches no case/.test(stale.stdout), stale.stdout);
  const badRx = self(['--only', '(']);
  assert(badRx.status === 2 && /is not a regular expression/.test(badRx.stdout), badRx.stdout);
  const bad = self(['--bogus']);
  assert(bad.status === 2, bad.stdout);
});

ONLY.forEach((f, i) => {
  if (f.hits) return;
  failures += 1;
  console.log(`FAIL --only: filter ${i + 1} of ${ONLY.length} matches no case`);
});
const tail = skipped ? ` (${skipped} skipped by --only)` : '';
console.log(failures ? `FAILED: ${failures}/${failures + passed} registry-sources tests failed${tail}` : `OK: ${passed}/${passed} registry-sources tests passed${tail}`);
process.exitCode = failures ? 1 : 0;
