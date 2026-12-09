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

const SCRIPT = path.join(__dirname, 'check-registry-sources.js');
const URL_A = 'https://docs.example.com/models/alpha';
const URL_B = 'https://docs.example.com/pricing';
const PAGE_A = '# Alpha\n\n| Model | Context |\n| :-- | :-- |\n| `alpha-1` | 1M tokens |\n\nAlpha 1 is **generally available**.';
const PAGE_B = '<html><body><p>Alpha 1 costs $3&nbsp;/ MTok input.</p></body></html>';

let failures = 0;
let passed = 0;

function check(name, fn) {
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
function fixture({ evidence, pageA = PAGE_A, pageB = PAGE_B, cachePages = true, rendered = {} }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-registry-sources-'));
  const facts = path.join(root, 'facts');
  const ev = path.join(root, 'evidence');
  const cache = path.join(root, 'cache');
  fs.mkdirSync(facts);
  fs.mkdirSync(ev);
  fs.mkdirSync(cache);
  fs.writeFileSync(path.join(facts, 'example.json'), shardText('2026-01-01'));
  fs.writeFileSync(path.join(facts, 'index.json'), '{}\n');
  if (evidence !== undefined) fs.writeFileSync(path.join(ev, 'example.json'), `${JSON.stringify(evidence, null, 2)}\n`);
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
  const result = spawnSync(process.execPath, [SCRIPT, '--facts-dir', f.facts, '--evidence-dir', f.ev, ...args], { encoding: 'utf8', env });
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
  fs.writeFileSync(path.join(f.ev, name), typeof content === 'string' ? content : `${JSON.stringify(content, null, 2)}\n`);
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

check('reference-only must fail: a claim that is not URL -> [quotes], a key that is not a URL, no quote, a non-string quote', () => {
  const cases = [
    [{ 'reference.other-tool': ['The tool keeps your template.'] }, /reference reference\.other-tool: must map URL -> \[quotes\]/],
    [{ 'reference.other-tool': { 'help.example.org/tool': ['The tool keeps your template.'] } }, /help\.example\.org\/tool is not a URL/],
    [{ 'reference.other-tool': { [URL_R]: [] } }, /needs at least one quote/],
    [{ 'reference.other-tool': { [URL_R]: [42] } }, /quotes must be strings/],
  ];
  for (const [reference, rx] of cases) {
    const r = withShardless('other.json', refOnly({ reference }));
    assert(r.code === 1 && rx.test(r.out), `${rx}: ${r.out}`);
  }
});

check('reference-only must fail: a too-short, a too-long and a duplicate quote', () => {
  const cases = [
    [['$3'], /too short to prove anything/],
    [['x'.repeat(401)], /longer than 400 chars/],
    [['The tool keeps your template.', 'The  tool keeps your template.'], /duplicate quote/],
  ];
  for (const [quotes, rx] of cases) {
    const r = withShardless('other.json', refOnly({ reference: { 'reference.other-tool': { [URL_R]: quotes } } }));
    assert(r.code === 1 && rx.test(r.out), `${rx}: ${r.out}`);
  }
});

check('reference-only must fail: invalid JSON in a shardless file', () => {
  const r = withShardless('other.json', '{ "vendor": "other", ');
  assert(r.code === 1 && /other\.json: invalid JSON/.test(r.out), r.out);
});

check('--bump without --fetch is refused', () => {
  const r = run(fixture({ evidence: goodEvidence }), ['--bump']);
  assert(r.code === 2 && /--bump needs --fetch/.test(r.out), r.out);
});

console.log(failures ? `FAILED: ${failures}/${failures + passed} registry-sources tests failed` : `OK: ${passed}/${passed} registry-sources tests passed`);
process.exitCode = failures ? 1 : 0;
