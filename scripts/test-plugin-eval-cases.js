#!/usr/bin/env node
// Offline tests of scripts/plugin-eval-cases.js. No model call, no claude CLI.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const G = require('./plugin-eval-cases');
const { scenarios } = require('../tests/golden/scenarios.json');

// Frontmatter value written by the generator: a JSON string (valid YAML scalar).
function frontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n/);
  assert(m, 'no frontmatter');
  const out = {};
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(': ');
    const key = line.slice(0, i);
    const raw = line.slice(i + 2);
    out[key] = raw.startsWith('"') ? JSON.parse(raw) : raw;
  }
  return { fields: out, body: text.slice(m[0].length) };
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-eval-cases-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));

const { fixtures } = require('../tests/golden/offline-fixtures.json');
const { normalizeOutput, isReasoningLeakPattern } = require('./golden-assertions');

// Raw replies that normalize to the same text as `text`: what a model may send
// where golden sees `text` (no-break spaces, CRLF, lone CR).
function rawVariants(text) {
  const kinds = ['\u00A0', '\u2007', '\u202F'];
  let k = 0;
  return [
    text,
    text.replace(/ /g, '\u00A0'),
    text.replace(/ /g, () => kinds[k++ % 3]),
    text.replace(/\n/g, '\r\n'),
    text.replace(/\n/g, '\r'),
    text.replace(/ /g, '\u202F').replace(/\n/g, '\r\n'),
  ];
}

const CASES = {
  'evalPattern on the raw reply = golden pattern on the normalized reply (every scenario pattern x 311 fixtures x 6 variants)'() {
    const patterns = [...new Set(scenarios.flatMap((s) => [...(s.mustMatch || []), ...(s.mustNotMatch || [])]))]
      .filter((p) => !isReasoningLeakPattern(p));
    const texts = fixtures.map((f) => normalizeOutput(f.output));
    // Probes that put a space or a line break exactly where patterns look.
    texts.push('Web Search citation retrieved', 'reasoning_effort: medium\nnext', 'a\n\nb', 'step by step', 'one\ntwo three');
    let checked = 0;
    const bad = [];
    for (const p of patterns) {
      const golden = new RegExp(p, 'i');
      const evalRe = new RegExp(G.evalPattern(p), 'i');
      for (const t of texts) for (const raw of rawVariants(t)) {
        checked++;
        if (golden.test(normalizeOutput(raw)) !== evalRe.test(raw)) bad.push(`/${p}/ on ${JSON.stringify(raw.slice(0, 60))}`);
      }
    }
    assert(checked > 100000, `only ${checked} checks`);
    assert(!bad.length, `${bad.length} disagreement(s): ${bad.slice(0, 5).join('; ')}`);
  },
  'evalPattern: a no-break space in the reply still matches a spaced pattern (#113 review)'() {
    const s = scenarios.find((x) => x.id === 'glm-web-search-citations');
    const p = s.mustMatch.find((m) => /Web Search/.test(m));
    assert(p, 'glm-web-search-citations has no Web Search pattern');
    assert(new RegExp(G.evalPattern(p), 'i').test('Web\u00A0Search citation retrieved'));
    assert(!new RegExp(p, 'i').test('Web\u00A0Search citation retrieved'), 'the raw golden pattern was expected to miss');
  },
  'evalPattern: ranges keep their ends, patterns naming normalized characters are refused'() {
    assert.strictEqual(new RegExp(G.evalPattern('[ -z]')).test('m'), true);
    assert.strictEqual(new RegExp(G.evalPattern('[^ ]x')).test('\u00A0x'), false);
    for (const p of ['a\\u00A0b', 'a\\rb', 'a\u00A0b', 'a\\x20b']) assert.throws(() => G.evalPattern(p), G.CaseError, p);
  },
  'the run grants node for pm-load.js, the skill loader'() {
    assert.deepStrictEqual(G.RUN_ALLOW_TOOLS, ['Bash(node *)']);
  },
  'pilot set: 15 glm cases, refused ones named'() {
    const { picked, skipped } = G.select(scenarios, { prefix: 'glm', limit: 15 });
    assert.strictEqual(picked.length, 15);
    assert(skipped.length > 0 && skipped.every((s) => /local negation/.test(s.why)), JSON.stringify(skipped));
    for (const s of picked) assert.strictEqual(G.unsupported(s), null, s.id);
  },
  'prompt.md body is the request verbatim'() {
    const s = scenarios.find((x) => x.id === 'glm-5-3-api-effort-enum');
    const { fields, body } = frontmatter(G.promptFile(s));
    assert.strictEqual(body.trim(), s.request);
    assert.strictEqual(fields.allowed_tools, '[Read, Glob, Grep, Skill]');
  },
  'every assertion becomes one regex grader with its tier, same pattern'() {
    for (const s of G.select(scenarios, { prefix: 'glm', limit: 15 }).picked) {
      const files = G.graderFiles(s);
      const match = Object.keys(files).filter((n) => /-match-/.test(n));
      const absent = Object.keys(files).filter((n) => /-absent-/.test(n));
      assert.strictEqual(match.length, (s.mustMatch || []).length, s.id);
      assert.strictEqual(absent.length, (s.mustNotMatch || []).length, s.id);
      (s.mustMatch || []).forEach((p, i) => {
        const name = match.find((n) => n.endsWith(`-match-${String(i + 1).padStart(2, '0')}.md`));
        const { fields } = frontmatter(files[name]);
        assert.strictEqual(fields.pattern, G.evalPattern(p));
        assert.strictEqual(fields.flags, 'i');
        assert(!('match' in fields), `${s.id} ${name}: mustMatch must not be not_contains`);
      });
      (s.mustNotMatch || []).forEach((p, i) => {
        const name = absent.find((n) => n.endsWith(`-absent-${String(i + 1).padStart(2, '0')}.md`));
        const { fields } = frontmatter(files[name]);
        assert.strictEqual(fields.pattern, G.evalPattern(p));
        assert.strictEqual(fields.match, 'not_contains');
      });
      assert(files['skill-fired.md'], `${s.id}: no skill-fired grader`);
    }
  },
  'meaning tier keeps its name prefix'() {
    const s = { id: 't-x', request: 'r', why: 'w', mustMatch: ['a', 'b'], tier: { mustMatch: ['form', 'meaning'] } };
    const names = Object.keys(G.graderFiles(s));
    assert(names.includes('form-match-01.md') && names.includes('meaning-match-02.md'), names.join(','));
  },
  'skill-fired matches plain and namespaced skill input only'() {
    const re = new RegExp(G.SKILL_INPUT_MATCH);
    assert(re.test('{"skill":"prompt-master"}'));
    assert(re.test('{"skill": "prompt-master:prompt-master"}'));
    assert(!re.test('{"skill":"other-skill"}'));
  },
  'refused: reasoning-leak mustNotMatch, route, by id'() {
    const leak = scenarios.find((s) => s.id === 'o3-no-cot');
    assert(/local negation/.test(G.unsupported(leak)));
    const routed = scenarios.find((s) => s.route !== undefined);
    assert(/route/.test(G.unsupported(routed)));
    assert.throws(() => G.select(scenarios, { ids: ['o3-no-cot'] }), G.CaseError);
    assert.throws(() => G.select(scenarios, { ids: ['no-such-id'] }), /no scenario/);
    assert.throws(() => G.select(scenarios, { prefix: 'glm', limit: 99 }), /only \d+ supported/);
  },
  'args: exclusive and required'() {
    assert.throws(() => G.parseArgs([]), G.CaseError);
    assert.throws(() => G.parseArgs(['--ids', 'a', '--prefix', 'b']), G.CaseError);
    assert.throws(() => G.parseArgs(['--bogus']), G.CaseError);
    assert.throws(() => G.parseArgs(['--prefix', 'glm', '--limit', '0']), G.CaseError);
  },
  'writeCases: one dir per case, refuses an existing suite'() {
    const picked = G.select(scenarios, { prefix: 'glm', limit: 3 }).picked;
    const suite = G.writeCases(picked, tmp);
    assert.deepStrictEqual(fs.readdirSync(suite).sort(), picked.map((s) => s.id).sort());
    for (const s of picked) assert(fs.existsSync(path.join(suite, s.id, 'prompt.md')));
    assert.throws(() => G.writeCases(picked, tmp), /exists/);
  },
  'compare: golden verdict per run from grader names'() {
    const run = (fails) => ({ error: null, graders: ['skill-fired', 'form-match-01', 'meaning-match-02'].map((name) => ({ name, passed: !fails.includes(name) })) });
    const doc = { schemaVersion: 1, costUsd: 1.2, durationSeconds: 60, claudeVersion: 'x', cases: [
      { name: 'c1', aggregates: { score: 0.8, delta: 0.3 }, arms: { with: [run([]), run(['meaning-match-02']), run(['form-match-01'])], without: [run(['skill-fired', 'form-match-01'])] } },
    ] };
    const r = G.compare(doc);
    assert.strictEqual(r.rows[0].withGolden, 'PASS SIGNAL ASSERT_FAIL');
    assert.strictEqual(r.rows[0].withPass, '1/3');
    assert.strictEqual(r.rows[0].withoutGolden, 'ASSERT_FAIL');
    assert.throws(() => G.compare({ schemaVersion: 2 }), /schemaVersion/);
    assert.throws(() => G.goldenVerdictOfRun({ score: 1 }), /no grader results/);
  },
};

let failed = 0;
for (const [name, fn] of Object.entries(CASES)) {
  try { fn(); } catch (error) { failed++; console.log(`FAIL ${name}: ${error.message}`); }
}
const total = Object.keys(CASES).length;
if (failed) { console.log(`FAILED: ${failed}/${total} plugin eval case tests failed`); process.exit(1); }
console.log(`OK: ${total}/${total} plugin eval case tests passed`);
