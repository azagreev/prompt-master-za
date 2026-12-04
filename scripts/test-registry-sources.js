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
const { normalize, htmlToText } = require('./check-registry-sources');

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

function fixture({ evidence, pageA = PAGE_A, pageB = PAGE_B, cachePages = true }) {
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
  return { root, facts, ev, cache };
}

function run(f, args) {
  const result = spawnSync(process.execPath, [SCRIPT, '--facts-dir', f.facts, '--evidence-dir', f.ev, ...args], { encoding: 'utf8' });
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

check('fetch+bump: a vanished quote -> quote_missing, named, and nothing is bumped', () => {
  const f = fixture({ evidence: goodEvidence, pageA: PAGE_A.replace('1M tokens', '2M tokens') });
  const r = run(f, ['--fetch', '--bump', '--page-cache', f.cache, '--today', '2026-12-04']);
  assert(r.code === 0 && /QUOTE_MISSING: example\.alpha-1\.api/.test(r.out) && /missing "\| alpha-1 \| 1M tokens \|"/.test(r.out), r.out);
  assert(/bumped 0/.test(r.out), r.out);
  assert(fs.readFileSync(path.join(f.facts, 'example.json'), 'utf8').includes('"last_verified": "2026-01-01"'), 'a record with a missing quote must keep its date');
});

check('fetch+bump: a record without evidence is never bumped', () => {
  const f = fixture({ evidence: { vendor: 'example', records: {} } });
  const r = run(f, ['--fetch', '--bump', '--page-cache', f.cache, '--today', '2026-12-04']);
  assert(/"no_evidence":1/.test(r.out) && /bumped 0/.test(r.out), r.out);
});

check('--bump without --fetch is refused', () => {
  const r = run(fixture({ evidence: goodEvidence }), ['--bump']);
  assert(r.code === 2 && /--bump needs --fetch/.test(r.out), r.out);
});

console.log(failures ? `FAILED: ${failures}/${failures + passed} registry-sources tests failed` : `OK: ${passed}/${passed} registry-sources tests passed`);
process.exitCode = failures ? 1 : 0;
