#!/usr/bin/env node
// Golden scenarios -> `claude plugin eval` cases (docs/PROCESS.md, pilot of step 7;
// format: https://code.claude.com/docs/en/plugin-evals.md, «Eval suite reference»).
//
// Offline: writes case files, runs nothing. The run itself is a live model call
// on the owner's account and needs a separate approval with a number (AGENTS.md).
//
//   node scripts/plugin-eval-cases.js --prefix glm --limit 15 [--out DIR]
//   node scripts/plugin-eval-cases.js --ids a,b,c [--out DIR]
//   node scripts/plugin-eval-cases.js --compare evals/results/<ts>/aggregate-result.json
//
// Mapping, one case per scenario:
//   request              -> prompt.md body (exactly as golden sends it with -p)
//   mustMatch[i]         -> graders/{form|meaning}-match-NN.md   regex, flags i
//   mustNotMatch[i]      -> graders/{form|meaning}-absent-NN.md  regex, not_contains, flags i
//   (always)             -> graders/skill-fired.md  tool_used Skill prompt-master
// The tier of an assertion (scripts/golden-assertions.js) becomes the grader
// name prefix, so --compare can give the golden verdict (PASS / SIGNAL /
// ASSERT_FAIL) of every run next to the eval score.
//
// A case reproduces both sides golden assumes (#113 review):
//   - the evaluator: golden matches the reply after normalizeOutput (CRLF and
//     lone CR -> LF, U+00A0/U+2007/U+202F -> space); an eval regex sees the raw
//     reply, so every pattern is rewritten by evalPattern() to match the raw
//     reply exactly when the original matches the normalized one;
//   - the skill: it loads references through `node references/scripts/pm-load.js`
//     (SKILL.md, Routing), so the run grants node under the eval sandbox
//     (RUN_ALLOW_TOOLS); without it the skill takes its degraded manual path.
//
// Not expressible as an eval regex, so refused rather than approximated:
//   - a reasoning-leak mustNotMatch: golden allows it under a local negation
//     ("do not think step by step"), a not_contains regex cannot;
//   - a `route`: the load check of scripts/live/ has no eval grader yet.

const fs = require('fs');
const path = require('path');
const { SCENARIO_SCHEMA, isReasoningLeakPattern, tierOf } = require('./golden-assertions');

const ROOT = path.resolve(__dirname, '..');
const PLUGIN_DIR = path.join(ROOT, 'plugins', 'prompt-master');
const DEFAULT_OUT = path.join(PLUGIN_DIR, 'evals');
const SKILL_INPUT_MATCH = '"skill"\\s*:\\s*"(?:[\\w-]+:)?prompt-master"';

// Shell grant for the skill's loader. A shell grant runs every command in
// Claude Code's sandbox: Linux needs bubblewrap and socat, native Windows has
// no backend (use WSL2) — https://code.claude.com/docs/en/plugin-evals.md#grant-tools
const RUN_ALLOW_TOOLS = ['Bash(node *)'];

class CaseError extends Error {}

const SPACE_CHARS = ' \\u00A0\\u2007\\u202F';

// Golden pattern -> eval pattern over the raw reply (see the header). Only the
// two things normalizeOutput changes are rewritten: a space (literal, outside
// or inside a class) also takes the three no-break spaces, and \n also takes
// CRLF and a lone CR. A pattern that names those characters itself cannot be
// carried over (golden never sees them) and is refused.
function evalPattern(pattern) {
  if (/\\r|\\u00a0|\\u2007|\\u202f|\\x20|\\u0020|\\x0d|\\u000d|[\u00A0\u2007\u202F\r]/i.test(pattern)) {
    throw new CaseError(`pattern /${pattern}/ names a character golden normalizes away`);
  }
  let out = '';
  let inClass = false;
  let classStart = -1; // where the extra spaces go: right after [ or [^, so no range is cut
  let classHasSpace = false;
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '\\') {
      const next = pattern[i + 1];
      if (next === undefined) throw new CaseError(`pattern /${pattern}/ ends with a backslash`);
      i++;
      if (next === 'n') out += inClass ? '\\n\\r' : '(?:\\r\\n?|\\n)';
      else out += `\\${next}`;
      continue;
    }
    if (!inClass && c === '[') {
      inClass = true;
      classHasSpace = false;
      out += c;
      if (pattern[i + 1] === '^') { out += '^'; i++; }
      classStart = out.length;
      if (pattern[i + 1] === ']') { out += '\\]'; i++; }
      continue;
    }
    if (inClass && c === ']') {
      if (classHasSpace) {
        // A leading - is a literal; the extras go after it so they never become a range end.
        const at = out[classStart] === '-' ? classStart + 1 : classStart;
        out = out.slice(0, at) + SPACE_CHARS.slice(1) + out.slice(at);
      }
      inClass = false;
      out += c;
      continue;
    }
    if (c === ' ') {
      if (inClass) { classHasSpace = true; out += ' '; } else out += `[${SPACE_CHARS}]`;
      continue;
    }
    out += c;
  }
  if (inClass) throw new CaseError(`pattern /${pattern}/ has an unclosed class`);
  new RegExp(out, 'i');
  return out;
}

function parseArgs(argv) {
  const opts = { ids: null, prefix: null, limit: null, out: DEFAULT_OUT, compare: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => { if (i + 1 >= argv.length) throw new CaseError(`${a} needs a value`); return argv[++i]; };
    if (a === '--ids') opts.ids = val().split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--prefix') opts.prefix = val();
    else if (a === '--limit') { opts.limit = Number(val()); if (!Number.isInteger(opts.limit) || opts.limit < 1) throw new CaseError('--limit must be a positive integer'); }
    else if (a === '--out') opts.out = path.resolve(val());
    else if (a === '--compare') opts.compare = path.resolve(val());
    else throw new CaseError(`unknown argument ${a}`);
  }
  if (!opts.compare && !opts.ids && !opts.prefix) throw new CaseError('give --ids, --prefix, or --compare');
  if (opts.ids && opts.prefix) throw new CaseError('--ids and --prefix are exclusive');
  return opts;
}

// Why a scenario cannot become an eval case, or null.
function unsupported(scenario) {
  if (scenario.route !== undefined) return 'has a route (load check has no eval grader)';
  const leak = (scenario.mustNotMatch || []).find(isReasoningLeakPattern);
  if (leak) return `mustNotMatch /${leak}/ is allowed by golden under a local negation, which a not_contains regex cannot express`;
  for (const key of Object.keys(scenario)) if (!(key in SCENARIO_SCHEMA)) return `unknown field ${key}`;
  for (const p of [...(scenario.mustMatch || []), ...(scenario.mustNotMatch || [])]) {
    try { evalPattern(p); } catch (error) { if (error instanceof CaseError) return error.message; throw error; }
  }
  return null;
}

function select(scenarios, { ids, prefix, limit }) {
  if (ids) {
    const byId = new Map(scenarios.map((s) => [s.id, s]));
    const missing = ids.filter((id) => !byId.has(id));
    if (missing.length) throw new CaseError(`no scenario ${missing.join(', ')}`);
    const picked = ids.map((id) => byId.get(id));
    const bad = picked.map((s) => [s.id, unsupported(s)]).filter(([, why]) => why);
    if (bad.length) throw new CaseError(bad.map(([id, why]) => `${id}: ${why}`).join('; '));
    return { picked, skipped: [] };
  }
  const family = scenarios.filter((s) => s.id === prefix || s.id.startsWith(`${prefix}-`));
  if (!family.length) throw new CaseError(`no scenario with prefix ${prefix}`);
  const skipped = [];
  const picked = [];
  for (const s of family) {
    const why = unsupported(s);
    if (why) skipped.push({ id: s.id, why });
    else if (limit === null || picked.length < limit) picked.push(s);
  }
  if (limit !== null && picked.length < limit) throw new CaseError(`only ${picked.length} supported scenario(s) with prefix ${prefix}, asked for ${limit}`);
  return { picked, skipped };
}

// YAML frontmatter values: JSON strings are valid YAML double-quoted scalars.
const q = (s) => JSON.stringify(String(s));

function graderFiles(scenario) {
  const files = {
    'skill-fired.md': ['---', 'type: tool_used', 'tool: Skill', `input_match: ${q(SKILL_INPUT_MATCH)}`, '---', ''].join('\n'),
  };
  const pad = (i) => String(i + 1).padStart(2, '0');
  (scenario.mustMatch || []).forEach((pattern, i) => {
    files[`${tierOf(scenario, 'mustMatch', i)}-match-${pad(i)}.md`] = ['---', 'type: regex', `pattern: ${q(evalPattern(pattern))}`, 'flags: i', 'target: last_message', '---', ''].join('\n');
  });
  (scenario.mustNotMatch || []).forEach((pattern, i) => {
    files[`${tierOf(scenario, 'mustNotMatch', i)}-absent-${pad(i)}.md`] = ['---', 'type: regex', `pattern: ${q(evalPattern(pattern))}`, 'flags: i', 'match: not_contains', 'target: last_message', '---', ''].join('\n');
  });
  return files;
}

function promptFile(scenario) {
  const family = scenario.id.split('-')[0];
  return [
    '---',
    `description: ${q(`golden ${scenario.id}: ${scenario.why}`)}`,
    `tags: [golden, ${q(family)}]`,
    'max_turns: 10',
    'allowed_tools: [Read, Glob, Grep, Skill]',
    '---',
    '',
    scenario.request,
    '',
  ].join('\n');
}

function writeCases(picked, out) {
  const suite = path.join(out, 'golden');
  if (fs.existsSync(suite)) throw new CaseError(`${suite} exists; remove it first (generated, never edited by hand)`);
  for (const s of picked) {
    const dir = path.join(suite, s.id);
    fs.mkdirSync(path.join(dir, 'graders'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'prompt.md'), promptFile(s));
    for (const [name, text] of Object.entries(graderFiles(s))) fs.writeFileSync(path.join(dir, 'graders', name), text);
  }
  return suite;
}

// --- compare: eval score next to the golden verdict of the same run --------

function graderResults(run) {
  const list = Array.isArray(run.graders) ? run.graders
    : Array.isArray(run.graderResults) ? run.graderResults
      : run.graders && typeof run.graders === 'object' ? Object.entries(run.graders).map(([name, g]) => ({ name, ...g }))
        : null;
  if (!list) throw new CaseError(`run has no grader results (keys: ${Object.keys(run).join(', ')})`);
  return list.map((g) => ({ name: String(g.name), passed: g.passed === true }));
}

function goldenVerdictOfRun(run) {
  const results = graderResults(run);
  const failed = (tier) => results.some((g) => g.name.startsWith(`${tier}-`) && !g.passed);
  return failed('form') ? 'ASSERT_FAIL' : failed('meaning') ? 'SIGNAL' : 'PASS';
}

function compare(doc) {
  if (doc.schemaVersion !== 1) throw new CaseError(`schemaVersion ${doc.schemaVersion}, expected 1`);
  const rows = [];
  for (const c of doc.cases || []) {
    const arms = c.arms || {};
    const row = { name: c.name, with: c.aggregates?.score ?? null, delta: c.aggregates?.delta ?? null };
    for (const arm of ['with', 'without']) {
      const runs = arms[arm] || [];
      const verdicts = runs.map((r) => (r.error && /api error/i.test(r.error) ? 'ERROR' : goldenVerdictOfRun(r)));
      row[arm] = arm === 'with' ? row.with : null;
      row[`${arm}Golden`] = verdicts.join(' ');
      row[`${arm}Pass`] = `${verdicts.filter((v) => v === 'PASS').length}/${runs.length}`;
    }
    rows.push(row);
  }
  return { rows, partial: Boolean(doc.partial), costUsd: doc.costUsd ?? null, durationSeconds: doc.durationSeconds ?? null, claudeVersion: doc.claudeVersion ?? null };
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.compare) {
    const r = compare(JSON.parse(fs.readFileSync(opts.compare, 'utf8')));
    console.log('case\twith\tΔ\tgolden PASS (with)\tgolden PASS (without)\twith runs\twithout runs');
    for (const row of r.rows) console.log([row.name, row.with, row.delta, row.withPass, row.withoutPass, row.withGolden, row.withoutGolden].join('\t'));
    console.log(`cost $${r.costUsd}, ${r.durationSeconds}s, claude ${r.claudeVersion}${r.partial ? ', PARTIAL' : ''}`);
    return;
  }
  const { scenarios } = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/golden/scenarios.json'), 'utf8'));
  const { picked, skipped } = select(scenarios, opts);
  const suite = writeCases(picked, opts.out);
  for (const s of skipped) console.log(`SKIP ${s.id}: ${s.why}`);
  console.log(`OK: ${picked.length} case(s) in ${suite}`);
  const evalDir = path.relative(PLUGIN_DIR, opts.out).split(path.sep).join('/');
  // --eval-dir takes plain directory names inside the plugin (no .., not absolute).
  if (!evalDir || evalDir.startsWith('..') || path.isAbsolute(evalDir)) { console.log('Not inside plugins/prompt-master: claude plugin eval cannot read this directory as --eval-dir.'); return; }
  console.log(`Live run (approval with a number first): claude plugin eval plugins/prompt-master --eval-dir ${evalDir} --tag golden --runs 3 --ablation with-without --trust-plugin --no-publish --max-cost-usd 5 --json pilot.json --allow-tools ${RUN_ALLOW_TOOLS.map((t) => `"${t}"`).join(' ')}`);
  console.log('The node grant needs the eval sandbox: Linux with bubblewrap and socat, or WSL2 on Windows.');
}

if (require.main === module) {
  try { main(); } catch (error) {
    if (error instanceof CaseError) { console.error(`plugin-eval-cases: ${error.message}`); process.exit(2); }
    throw error;
  }
}

module.exports = { evalPattern, RUN_ALLOW_TOOLS, parseArgs, unsupported, select, graderFiles, promptFile, writeCases, compare, goldenVerdictOfRun, CaseError, SKILL_INPUT_MATCH };
