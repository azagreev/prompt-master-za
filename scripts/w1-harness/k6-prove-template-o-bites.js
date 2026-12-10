#!/usr/bin/env node
'use strict';

// K6 `template-o` (docs/specs/0003, строка K6; 0002 «Template O: что добавляется»,
// AC-5, AC-8, AC-10; разбор класса #97–#103) — prove that the K6 tests bite.
//
// It never writes inside the repository: it copies the tree into an OS temp
// directory and runs the checks there (the scripts resolve their repo root from
// __dirname).
//
//   1. BEFORE  — on the tree as it is, scripts/test-template-o.js is in one of
//                three known states and nothing else:
//                  main (no K6 text): red on exactly MAIN_RED;
//                  K6 of the executor up to round 3 (252107e, Key message field
//                  present, round-4 contract not yet applied): red on exactly
//                  PARTIAL_RED — the Narrative paragraph still says «which wins»
//                  (the pinned copy K6-02 and the closed composition K6-17);
//                  done: green.
//   2. SAMPLE  — the copy gets a sample implementation built from the contract
//                itself (tests/contract/template-o.json: the Template O section
//                rebuilt from heading, intro, block, K1 paragraphs and pinned
//                paragraphs; PM-047 lines; the regression route; route on the
//                pinned non-deck members). Every check is then green.
//   3. MUTATE  — each "must fail" case damages one thing; the named check must
//                fail with its own message. A mutation that cannot be applied is
//                a FAILURE, never a skip. Mutations marked probe: 'remainder' add
//                an element the contract list does not hold (#97 п.2).
//      Mutations marked green: true are controls: the check must stay green
//      (a passing live sample lets a scenario keep the form tier).
//   4. META    — every check the contract's trace marks as a list check has at
//                least one remainder probe here; the meta check itself is proven
//                on a copy of the mutation list without the probes (#97, «Страж»).
//
// Mutations that edit the text AND its pinned copy together prove that the
// value invariants bite on their own (a copy edited with the text does not
// hide the defect).
//
// Offline: no network, no model calls, no Claude CLI.
//
//   node scripts/w1-harness/k6-prove-template-o-bites.js
//   node scripts/w1-harness/k6-prove-template-o-bites.js --sample-to DIR
//       writes the copy with the sample implementation to DIR (a new or empty
//       directory outside the repository) and exits; other checks (for
//       example scripts/test-live-harness.js) can then run there.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { remainderMeta } = require('./lib/remainder-meta');

const ROOT = path.resolve(__dirname, '..', '..');
const SKILL = 'plugins/prompt-master/skills/prompt-master';
const TEMPLATES = `${SKILL}/references/templates.md`;
const PRES = `${SKILL}/references/presentations.md`;
const SHARD = `${SKILL}/references/patterns/media-generation.md`;
const INDEX = `${SKILL}/references/patterns/index.json`;
const ROUTER = `${SKILL}/references/patterns.md`;
const ROUTES = 'scripts/live/routes.json';
const SCENARIOS = 'tests/golden/scenarios.json';
const FIXTURES = 'tests/golden/offline-fixtures.json';
const AC = 'tests/golden/ac-conditions.json';
const TABLE = 'tests/contract/decision-table.json';
const LIVE = 'tests/contract/live-harness.json';
const CONTRACT = 'tests/contract/template-o.json';
const ROUTING = 'tests/patterns/routing-cases.json';

const TEST = 'scripts/test-template-o.js';
const GOLDEN = 'scripts/test-golden-regex.js';
const CONTRACTS = 'scripts/test-contracts.js';
const ROUTING_TEST = 'scripts/test-pattern-routing.js';
const PATTERNS = 'scripts/test-patterns.js';
const DECISION = 'scripts/test-decision-table.js';
const SKILL_MD = `${SKILL}/SKILL.md`;
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', '.idea', '.vs']);
const SNAP_FILES = [TEMPLATES, PRES, SHARD, INDEX, ROUTER, ROUTES, SCENARIOS, FIXTURES, AC, TABLE, LIVE, CONTRACT, ROUTING, TEST, SKILL_MD];
const READ = 'deck-sales-report-read';
const NODATA = 'deck-sales-report-no-data';
const MAIN_RED = ['K6-01', 'K6-02', 'K6-03', 'K6-04', 'K6-05', 'K6-06', 'K6-07', 'K6-08', 'K6-09', 'K6-10', 'K6-11'];
const PARTIAL_RED = ['K6-02', 'K6-17'];
const ALWAYS = '[\\s\\S]';
const NEVER = '(?!)';

const rd = (dir, rel) => fs.readFileSync(path.join(dir, rel), 'utf8');
const wr = (dir, rel, text) => fs.writeFileSync(path.join(dir, rel), text);
const rdJson = (dir, rel) => JSON.parse(rd(dir, rel));
const wrJson = (dir, rel, obj) => wr(dir, rel, `${JSON.stringify(obj, null, 2)}\n`);
const escRx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function edit(dir, rel, fn) {
  const before = rd(dir, rel);
  const after = fn(before);
  if (typeof after !== 'string' || after === before) throw new Error(`${rel}: mutation changed nothing`);
  wr(dir, rel, after);
}
function editJson(dir, rel, fn) { const o = rdJson(dir, rel); fn(o); wrJson(dir, rel, o); }
function replaceOnce(text, from, to) {
  if (typeof from === 'string' ? !text.includes(from) : !from.test(text)) throw new Error(`anchor not found: ${String(from).slice(0, 60)}`);
  return text.replace(from, to);
}
const contract = (dir) => rdJson(dir, CONTRACT);
// The first passing sample of a scenario whose name starts with prefix (#160).
const gammaSample = (o, id, prefix) => { const f = o.fixtures.find((x) => x.id === id && x.expectedPass === true && x.name.startsWith(prefix)); if (!f) throw new Error(`no passing sample of ${id} named ${prefix}…`); return f; };
const scenario = (o, id) => { const s = o.scenarios.find((x) => x.id === id); if (!s) throw new Error(`no scenario ${id}`); return s; };
function dropAssertion(s, field, index) {
  if (!s[field] || !s[field][index]) throw new Error(`${s.id}: no ${field}[${index}]`);
  s[field].splice(index, 1);
  if (s.tier && s.tier[field]) s.tier[field].splice(index, 1);
}
// Replace one assertion of a scenario (its tier stays): a weakened guard.
function setAssertion(dir, id, field, index, pattern) {
  editJson(dir, SCENARIOS, (o) => { const s = scenario(o, id); if (!s[field] || typeof s[field][index] !== 'string') throw new Error(`${id}: no ${field}[${index}]`); s[field][index] = pattern; });
}
// Edit one pinned paragraph in templates.md and in the contract together.
function editParagraph(dir, key, from, to) {
  const c = contract(dir);
  const old = c.templateO.paragraphs[key];
  if (typeof old !== 'string') throw new Error(`no pinned paragraph ${key}`);
  const next = replaceOnce(old, from, to);
  edit(dir, TEMPLATES, (t) => replaceOnce(t, old, next));
  c.templateO.paragraphs[key] = next;
  wrJson(dir, CONTRACT, c);
}
// Insert a paragraph into the Template O section of templates.md only (a remainder probe).
function insertParagraph(dir, text) {
  const lead = contract(dir).templateO.paragraphs.whatYouGet;
  edit(dir, TEMPLATES, (t) => replaceOnce(t, lead, `${text}\n\n${lead}`));
}
function editPm047Line(dir, prefix, fn) {
  const c = contract(dir);
  const i = c.pm047.lines.findIndex((l) => l.startsWith(prefix));
  if (i === -1) throw new Error(`no PM-047 line ${prefix}`);
  const old = c.pm047.lines[i];
  const next = fn(old);
  edit(dir, SHARD, (t) => replaceOnce(t, old, next));
  c.pm047.lines[i] = next;
  wrJson(dir, CONTRACT, c);
}
function editBlock(dir, fn) {
  const c = contract(dir);
  const oldBlock = c.templateO.block.join('\n');
  fn(c);
  edit(dir, TEMPLATES, (t) => replaceOnce(t, oldBlock, c.templateO.block.join('\n')));
  wrJson(dir, CONTRACT, c);
}
const goldenSpec = (o, id) => { const g = o.golden.scenarios[id]; if (!g) throw new Error(`no golden ${id}`); return g; };
const forbiddenOf = (o, id, fid) => { const b = goldenSpec(o, id).forbidden.find((x) => x.id === fid); if (!b) throw new Error(`no forbidden ${fid}`); return b; };
const requirementOf = (o, id, rid) => { const r = goldenSpec(o, id).requirements.find((x) => x.id === rid); if (!r) throw new Error(`no requirement ${rid}`); return r; };

// ---------------------------------------------------------------------------
// Sample implementation: built from the contract; idempotent on main, on a
// partly implemented tree and on a done tree.
// ---------------------------------------------------------------------------
function put(dir, rel, fn) { const before = rd(dir, rel); const after = fn(before); if (after !== before) wr(dir, rel, after); }
function applySample(dir) {
  const c = contract(dir);
  const to = c.templateO;
  const heading = `## ${to.heading}`;
  put(dir, TEMPLATES, (t) => {
    const start = t.indexOf(`\n${heading}\n`) + 1;
    if (start === 0) throw new Error('sample: Template O heading not found');
    const nextHeading = t.indexOf('\n## ', start + heading.length);
    const parts = [heading, to.intro, `\`\`\`\n${to.block.join('\n')}\n\`\`\``, ...to.keepK1.paragraphs, ...Object.values(to.paragraphs)];
    const sec = `${parts.join('\n\n')}\n`;
    return t.slice(0, start) + sec + (nextHeading === -1 ? '' : `\n${t.slice(nextHeading + 1)}`);
  });
  put(dir, SHARD, (t) => {
    const m = t.match(new RegExp(`^## ${escRx(c.pm047.heading)}\\s*\\n([\\s\\S]*?)(?=\\n<a id=|\\n## |(?![\\s\\S]))`, 'm'));
    if (!m) throw new Error('sample: PM-047 section not found');
    return t.replace(m[1], `${c.pm047.lines.join('\n')}\n`);
  });
  editJson(dir, INDEX, (o) => {
    const r = o.patterns.find((p) => p.id === 'PM-047');
    r.related = [...c.pm047.lines.find((l) => l.startsWith('**Related:**')).matchAll(/PM-\d{3}/g)].map((m) => m[0]);
  });
  editJson(dir, ROUTES, (o) => { const r = c.routes.regression; o.routes[r.route] = { load: r.load, forbid: r.forbid }; });
  editJson(dir, SCENARIOS, (o) => {
    const r = c.routes.regression;
    for (const m of r.members) {
      const s = o.scenarios.find((x) => x.id === m.id);
      if (!s) throw new Error(`sample: no scenario ${m.id}`);
      if (s.route === r.route) continue;
      const entries = Object.entries(s); // keep the key order of the file: route after id
      for (const k of Object.keys(s)) delete s[k];
      for (const [k, v] of entries) { s[k] = v; if (k === 'id') s.route = r.route; }
    }
  });
}

// ---------------------------------------------------------------------------
// Mutations: one "must fail" case each. apply(dir) throws when it cannot apply.
// probe: 'remainder' — an element outside the contract list is added (#97 п.2).
// ---------------------------------------------------------------------------
const MUTATIONS = [
  // [K6-00] degenerate contract, unreadable fields (мелочь 12), trace (#97 п.1)
  { name: 'the contract is emptied (degenerate contract)', run: TEST, expect: '[K6-00]',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.templateO.paragraphs = {}; }) },
  { name: 'invariants.pointers is gone (FAIL, not TypeError)', run: TEST, expect: '[K6-00] templateO.invariants.pointers',
    apply: (d) => editJson(d, CONTRACT, (o) => { delete o.templateO.invariants.pointers; }) },
  { name: 'pm047.file is gone (FAIL, not TypeError)', run: TEST, expect: '[K6-00] pm047 needs file',
    apply: (d) => editJson(d, CONTRACT, (o) => { delete o.pm047.file; }) },
  { name: 'a trace row loses the fate of the unrecognised element', run: TEST, expect: '[K6-00] trace K6-17: the fate of an unrecognised element is empty',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.trace.find((r) => r.check === 'K6-17').unrecognized = ''; }) },
  { name: 'a check has no trace row', run: TEST, expect: '[K6-00] trace has no row for K6-22',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.trace = o.trace.filter((r) => r.check !== 'K6-22'); }) },
  // AC-5 Template O text
  { name: 'Template O block loses the Key message line (text only)', run: TEST, expect: '[K6-01] Template O block differs',
    apply: (d) => edit(d, TEMPLATES, (t) => replaceOnce(t, /^Key message: [^\n]*\n/m, '')) },
  { name: 'the check paragraph is reworded without its pinned copy', run: TEST, expect: '[K6-02] Template O has no paragraph equal to templateO.paragraphs.check',
    apply: (d) => edit(d, TEMPLATES, (t) => replaceOnce(t, 'every number against its source', 'the numbers')) },
  { name: 'Closing moves above Sections (text + copy)', run: TEST, expect: '[K6-03] Template O fields are out of order',
    apply: (d) => editBlock(d, (c) => { const b = c.templateO.block; const i = b.findIndex((l) => l.startsWith('Closing:')); const [line] = b.splice(i, 1); b.splice(b.findIndex((l) => l.startsWith('Sections')), 0, line); }) },
  { name: 'the Visuals field is dropped (text + copy + fieldOrder)', run: TEST, expect: '[K6-03] fieldOrder drops the field "Visuals"',
    apply: (d) => editBlock(d, (c) => { c.templateO.block = c.templateO.block.filter((l) => !l.startsWith('Visuals:')); c.templateO.fieldOrder = c.templateO.fieldOrder.filter((f) => f !== 'Visuals'); }) },
  { name: 'probe: the block gains a field fieldOrder does not list (text + copy)', run: TEST, expect: '[K6-03] Template O block has the field "Appendix"', probe: 'remainder',
    apply: (d) => editBlock(d, (c) => { const b = c.templateO.block; b.splice(b.findIndex((l) => l.startsWith('Tone:')), 0, 'Appendix: [backup cards after Closing]'); }) },
  { name: 'Delivery loses the "both" option (text + copy)', run: TEST, expect: '[K6-04] Delivery options',
    apply: (d) => editBlock(d, (c) => { const b = c.templateO.block; const i = b.findIndex((l) => l.startsWith('Delivery:')); b[i] = replaceOnce(b[i], ' | both', ''); }) },
  { name: 'presentations.md renames the Read density profile', run: TEST, expect: '[K6-04] Delivery options',
    apply: (d) => edit(d, PRES, (t) => replaceOnce(t, /^\| Read \|/m, '| Reading |')) },
  { name: 'probe: the Density table gains a profile Delivery does not offer', run: TEST, expect: '[K6-04] Delivery options', probe: 'remainder',
    apply: (d) => edit(d, PRES, (t) => replaceOnce(t, /^(\| Read \|[^\n]*\n)/m, '$1| Hybrid | x | x | x | x | [heuristic] |\n')) },
  { name: 'the check note goes inside the fence (text + copy)', run: TEST, expect: '[K6-05] the "check" paragraph must say "below the fence"',
    apply: (d) => editParagraph(d, 'check', 'below the fence, never inside it,', 'inside the fence,') },
  { name: 'the check note stops pointing to PM-052 (text + copy)', run: TEST, expect: '[K6-05] the "check" paragraph must say "PM-052"',
    apply: (d) => editParagraph(d, 'check', ' and to PM-052', '') },
  { name: 'the check note drops its K1 reference (text + copy)', run: TEST, expect: '[K6-05] the check note must point once to the K1 paragraph',
    apply: (d) => editParagraph(d, 'check', ' (see **Card count is a target** above)', '') },
  { name: 'the check note points to K1 twice (text + copy)', run: TEST, expect: '[K6-05] the check note must point once to the K1 paragraph with "(see **Card count is a target** above)", found 2',
    apply: (d) => editParagraph(d, 'check', ' [design].', ' (see **Card count is a target** above) [design].') },
  // [K6-27] the shared check list (#106): Layout defaults (every deck route) against the Template O check note.
  { name: 'Layout defaults drops a shared check (presentations.md only)', run: TEST, expect: '[K6-27] the shared check "numbers against their sources" is missing from the Layout defaults check list',
    apply: (d) => edit(d, PRES, (t) => replaceOnce(t, 'slide count against the target, numbers against their sources, and', 'slide count against the target, and')) },
  { name: 'the check note drops a shared check (text + copy)', run: TEST, expect: '[K6-27] the Template O check note lacks the shared check "each number in its place (metric, period, currency, sign; percent against percentage points"',
    apply: (d) => editParagraph(d, 'check', 'metric, period, currency, sign;', 'metric, period, sign;') },
  { name: 'probe: Layout defaults gains a check the shared list does not hold', run: TEST, expect: '[K6-27] Layout defaults lists the check "speaker notes against the script" outside the shared list', probe: 'remainder',
    apply: (d) => edit(d, PRES, (t) => replaceOnce(t, 'slide count against the target, numbers against their sources, and', 'slide count against the target, numbers against their sources, speaker notes against the script, and')) },
  { name: 'the check note restates the K1 deviation norm (text + copy)', run: TEST, expect: '[K6-05] the check note restates the K1 rule ("a card or two off")',
    apply: (d) => editParagraph(d, 'check', '(see **Card count is a target** above)', '(see **Card count is a target** above; a card or two off is normal)') },
  { name: 'the K1 paragraph the check note points to is gone (text + keepK1 copy)', run: TEST, expect: '[K6-05] the K1 paragraph "Card count is a target"',
    apply: (d) => { const c = contract(d); const p = c.templateO.keepK1.paragraphs.find((x) => x.startsWith('**Card count is a target:**')); edit(d, TEMPLATES, (t) => replaceOnce(t, `${p}\n\n`, '')); c.templateO.keepK1.paragraphs = c.templateO.keepK1.paragraphs.filter((x) => x !== p); wrJson(d, CONTRACT, c); } },
  { name: 'Template M loses the rendered/native appearance check the note points to', run: TEST, expect: '[K6-05] pointer target gone: Template M',
    apply: (d) => edit(d, TEMPLATES, (t) => replaceOnce(t, 'and rendered/native appearance when layout matters', 'and layout when it matters')) },
  { name: 'What you\'ll get goes below the fence (text + copy)', run: TEST, expect: '[K6-06]',
    apply: (d) => editParagraph(d, 'whatYouGet', 'above the fence', 'below the fence') },
  { name: 'What you\'ll get may print the slide list again (text + copy)', run: TEST, expect: '[K6-06] the "whatYouGet" paragraph must say "Never print the slide list a second time"',
    apply: (d) => editParagraph(d, 'whatYouGet', ' Never print the slide list a second time', '') },
  { name: 'the Delivery paragraph loads a Density section that does not exist (text + copy)', run: TEST, expect: '[K6-07]',
    apply: (d) => editParagraph(d, 'delivery', 'presentations.md "Density"', 'presentations.md "Densities"') },
  { name: 'probe: a paragraph loads a presentations.md section that does not exist (text + copy)', run: TEST, expect: '[K6-07] a Template O paragraph loads "Closing slides", not a section of presentations.md', probe: 'remainder',
    apply: (d) => editParagraph(d, 'closing', ' [design].', ' (`pm-load.js section references/presentations.md "Closing slides"`) [design].') },
  // [K6-17] closed composition (#100): remainder probes
  { name: 'probe: a labelled paragraph without status lands in Template O (text only)', run: TEST, expect: '[K6-17] Template O holds a paragraph outside', probe: 'remainder',
    apply: (d) => insertParagraph(d, '**Appendix:** always put three backup slides with raw tables after the closing card; Gamma keeps their order.') },
  { name: 'probe: an unlabelled paragraph lands in Template O (text only)', run: TEST, expect: '[K6-17] Template O holds a paragraph outside', probe: 'remainder',
    apply: (d) => insertParagraph(d, 'Always add a speaker-notes card at the end.') },
  { name: 'probe: a paragraph with two statuses lands in Template O (text only)', run: TEST, expect: '[K6-17] Template O holds a paragraph outside', probe: 'remainder',
    apply: (d) => insertParagraph(d, '**Appendix:** x [design] [heuristic].') },
  { name: 'probe: a list item lands in Template O (text only)', run: TEST, expect: '[K6-17] Template O holds a paragraph outside', probe: 'remainder',
    apply: (d) => insertParagraph(d, '- **Appendix:** bullets rule without status') },
  { name: 'probe: a paragraph with a valid status, outside the contract (text only)', run: TEST, expect: '[K6-17] Template O holds a paragraph outside tests/contract/template-o.json (carries [design]', probe: 'remainder',
    apply: (d) => insertParagraph(d, '**Backup cards:** appendix cards go after the closing card, never before it [design].') },
  { name: 'probe: a pinned paragraph stands twice (text only)', run: TEST, expect: '[K6-17] Template O holds a paragraph outside', probe: 'remainder',
    apply: (d) => insertParagraph(d, contract(d).templateO.paragraphs.closing) },
  { name: 'probe: a second fence lands in Template O (text only)', run: TEST, expect: '[K6-17] Template O holds a paragraph outside', probe: 'remainder',
    apply: (d) => insertParagraph(d, '```\nKey message: [one sentence]\n```') },
  { name: 'the intro paragraph of Template O is reworded (text only)', run: TEST, expect: '[K6-17] the intro paragraph of Template O differs',
    apply: (d) => edit(d, TEMPLATES, (t) => replaceOnce(t, 'beats a vague prompt', 'beats any prompt')) },
  // [K6-18] pointer, not rule (мелочь 11)
  { name: 'the pointer carries a status (text + copy)', run: TEST, expect: '[K6-18] the keyAndClaims pointer carries [design]',
    apply: (d) => editParagraph(d, 'keyAndClaims', 'every Sections title.', 'every Sections title [design].') },
  { name: 'the pointer restates the rule it points to (text + copy)', run: TEST, expect: '[K6-18] the keyAndClaims pointer restates the rule it points to ("key message is one sentence")',
    apply: (d) => editParagraph(d, 'keyAndClaims', 'every Sections title.', 'every Sections title: the key message is one sentence with the position and the stake.') },
  { name: 'the pointer loads another section (text + copy)', run: TEST, expect: '[K6-18] the keyAndClaims pointer does not load the owner section presentations.md "Narratives"',
    apply: (d) => editParagraph(d, 'keyAndClaims', 'presentations.md "Narratives"', 'presentations.md "Density"') },
  { name: 'presentations.md Narratives loses the key message rule the pointer points to', run: TEST, expect: '[K6-18] presentations.md "Narratives" no longer holds the rule "key message is one sentence"',
    apply: (d) => edit(d, PRES, (t) => replaceOnce(t, /^The key message is one sentence[^\n]*\n\n/m, '')) },
  // K1 text kept (decision 6)
  { name: 'K6 rewords the K1 paragraph «Card count is a target» (text only)', run: TEST, expect: '[K6-14] K6 changed a K1 paragraph',
    apply: (d) => edit(d, TEMPLATES, (t) => replaceOnce(t, 'so never promise the count', 'so state the count')) },
  { name: 'K6 renames the K1 line Card count target (text + block copy)', run: TEST, expect: '[K6-14] K6 changed the K1 line',
    apply: (d) => editBlock(d, (c) => { const b = c.templateO.block; const i = b.findIndex((l) => l.startsWith('Card count target:')); b[i] = 'Card count target: [N cards — do not leave to default]'; }) },
  // [K6-15] AC-10 statuses and check layers (shared parser with PRS-19)
  { name: 'the Closing rule loses its status (text + copy)', run: TEST, expect: '[K6-15] the closing rule of Template O carries no status',
    apply: (d) => editParagraph(d, 'closing', ' [design].', '.') },
  { name: 'the Closing rule carries two statuses (text + copy)', run: TEST, expect: '[K6-15] the closing rule of Template O carries 2 statuses',
    apply: (d) => editParagraph(d, 'closing', 'go after it [design]', 'go after it [heuristic] [design]') },
  { name: 'the Narrative rule cites a source with no row in docs/sources.md (text + copy)', run: TEST, expect: '[K6-15] the narrative rule: no practice row citing "Smithers"',
    apply: (d) => { editParagraph(d, 'narrative', "user's own order [design]", "user's own order [practice: Smithers]"); editJson(d, CONTRACT, (o) => { o.templateO.rules.narrative.status = '[practice: Smithers]'; o.templateO.rules.narrative.key = 'Smithers'; }); } },
  { name: 'a K6 rule has no check layer', run: TEST, expect: '[K6-15] the check rule has no check layer',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.templateO.rules.check.layers = { A: [], B: [] }; }) },
  { name: 'layer B names a rubric item that does not exist (B8)', run: TEST, expect: '[K6-15] the narrative rule: layer B names "B8"',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.templateO.rules.narrative.layers.B = ['B8']; }) },
  { name: 'layer A names no requirement of the K6 golden', run: TEST, expect: '[K6-15] the whatYouGet rule: layer A names "what-you-see"',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.templateO.rules.whatYouGet.layers.A = ['what-you-see']; }) },
  { name: 'a K6 rule drops out of templateO.rules (neither rule nor pointer)', run: TEST, expect: '[K6-15] the K6 paragraph "delivery" is neither a rule',
    apply: (d) => editJson(d, CONTRACT, (o) => { delete o.templateO.rules.delivery; }) },
  { name: 'the pointer drops out of templateO.pointers (neither rule nor pointer)', run: TEST, expect: '[K6-15] the K6 paragraph "keyAndClaims" is neither a rule',
    apply: (d) => editJson(d, CONTRACT, (o) => { delete o.templateO.pointers.keyAndClaims; }) },
  { name: 'the pointer is also listed as a rule', run: TEST, expect: '[K6-15] the K6 paragraph "keyAndClaims" is both a rule and a pointer',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.templateO.rules.keyAndClaims = { status: '[design]', layers: { A: ['key-message'], B: [] } }; }) },
  { name: 'probe: templateO.rules names a paragraph that is not pinned', run: TEST, expect: '[K6-15] templateO.rules.appendix names no pinned paragraph', probe: 'remainder',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.templateO.rules.appendix = { status: '[design]', layers: { A: ['closing'], B: [] } }; }) },
  // [K6-16] explanation of a leak (the guard is K6-17)
  // K8 (charts) now owns the Data and charts line (tests/contract/charts.json); the leak probe takes a K10/K11 field.
  { name: 'an Assumed surface field (K10/K11) lands in Template O (text + copy + fieldOrder)', run: TEST, expect: '[K6-16] Template O holds "Assumed surface:"',
    apply: (d) => editBlock(d, (c) => { const b = c.templateO.block; b.splice(b.findIndex((l) => l.startsWith('Closing:')), 0, 'Assumed surface: [app or API]'); c.templateO.fieldOrder.splice(c.templateO.fieldOrder.indexOf('Closing'), 0, 'Assumed surface'); }) },
  { name: 'a Data grounding paragraph (K9) lands in Template O (text + copy)', run: TEST, expect: '[K6-16] Template O holds "Data grounding"',
    apply: (d) => editParagraph(d, 'check', ' [design].', ' [design]. Add the Data grounding block when the user attached data.') },
  // AC-8 PM-047
  { name: 'PM-047 Applies when loses "no key message" (text only)', run: TEST, expect: '[K6-08] PM-047 differs',
    apply: (d) => edit(d, SHARD, (t) => replaceOnce(t, 'has no key message, ', '')) },
  { name: 'probe: PM-047 gains a line (text only)', run: TEST, expect: '[K6-08] PM-047 differs', probe: 'remainder',
    apply: (d) => edit(d, SHARD, (t) => replaceOnce(t, /^(\*\*Related:\*\* PM-014[^\n]*)$/m, '$1\n**Note:** decks are reviewed weekly.')) },
  { name: 'PM-047 Applies when loses "no key message" (text + copy)', run: TEST, expect: '[K6-09] PM-047 Applies when lacks "no key message"',
    apply: (d) => editPm047Line(d, '**Applies when:**', (l) => replaceOnce(l, 'has no key message, ', '')) },
  { name: 'PM-047 repair drops the density patterns (text + copy)', run: TEST, expect: '[K6-09] PM-047 repair lacks "PM-015"',
    apply: (d) => editPm047Line(d, '**Repair:**', (l) => replaceOnce(l, ' (PM-015, PM-048, PM-066)', '')) },
  { name: 'PM-047 repair no longer starts with the deck template (text + copy)', run: TEST, expect: '[K6-09] PM-047 repair must start',
    apply: (d) => editPm047Line(d, '**Repair:**', (l) => replaceOnce(l, 'use the deck template with', 'write a brief with')) },
  { name: 'PM-047 Related drops PM-066 in Markdown, index.json keeps it (validate-patterns)', run: ROUTING_TEST, expect: 'Markdown Related IDs differ',
    apply: (d) => editPm047Line(d, '**Related:**', (l) => replaceOnce(l, ', PM-066', '')) },
  { name: 'a new deck pattern is added instead of extending PM-047 (counts, AC-8)', run: ROUTING_TEST, expect: 'expected entries=68, got 69',
    apply: (d) => {
      editJson(d, INDEX, (o) => { const r = o.patterns.find((p) => p.id === 'PM-047'); o.patterns.push({ ...r, id: 'PM-099', legacy_id: 99, title: 'Deck without a key message', anchor: 'pm-099-deck-without-a-key-message', related: [] }); });
      edit(d, SHARD, (t) => `${t.replace(/\s*$/, '')}\n\n<a id="pm-099-deck-without-a-key-message"></a>\n## PM-099 — Deck without a key message\n**Applies when:** a deck brief has no key message.\n**Failure:** the deck has no point.\n**Repair:** state the key message in one sentence.\n**Do not apply when:** the deck is freeform ideation.\n**Canonical owner:** [Template O](../templates.md#template-o--deck--presentation-brief).\n**Dependencies:** [builder profiles](../profiles/builders-workflows.md).\n`);
      edit(d, ROUTER, (t) => replaceOnce(replaceOnce(t, 'PM-047, PM-049–050 |', 'PM-047, PM-049–050, PM-099 |'), 'for 68 stable pattern IDs: 67 active', 'for 69 stable pattern IDs: 68 active'));
    } },
  // routes.json (#65)
  { name: 'routes.json loses the regression route', run: TEST, expect: '[K6-10] routes.json has no regression route',
    apply: (d) => editJson(d, ROUTES, (o) => { if (!o.routes.regression) throw new Error('no regression route'); delete o.routes.regression; }) },
  { name: 'the regression route also loads presentations.md', run: TEST, expect: '[K6-10] route regression load',
    apply: (d) => editJson(d, ROUTES, (o) => { o.routes.regression.load.push(['section', 'references/presentations.md', 'Density']); }) },
  { name: 'the regression route no longer forbids presentations.md', run: TEST, expect: '[K6-10] route regression forbid',
    apply: (d) => editJson(d, ROUTES, (o) => { o.routes.regression.forbid = []; }) },
  { name: 'probe: the regression route gains a forbid outside the contract', run: TEST, expect: '[K6-10] route regression forbid', probe: 'remainder',
    apply: (d) => editJson(d, ROUTES, (o) => { o.routes.regression.forbid.push(['section', 'references/intent.md', 'Taste vocabulary']); }) },
  { name: 'the regression section of intent.md is renamed in routes, contract and oracle (loader refuses it)', run: TEST, expect: '[K6-10] pm-load.js section references/intent.md "Intents" is refused',
    apply: (d) => {
      editJson(d, ROUTES, (o) => { o.routes.regression.load = [['section', 'references/intent.md', 'Intents']]; });
      editJson(d, CONTRACT, (o) => { o.routes.regression.load = [['section', 'references/intent.md', 'Intents']]; });
      editJson(d, LIVE, (o) => { o.expectedLoads.regression.load = ['pm-load.js section references/intent.md Intents']; });
    } },
  { name: 'one regression scenario loses its route (9 of 10)', run: TEST, expect: '[K6-11] non-deck regression member',
    apply: (d) => editJson(d, SCENARIOS, (o) => { const s = o.scenarios.find((x) => x.route === 'regression'); if (!s) throw new Error('no regression scenario'); delete s.route; }) },
  { name: 'a non-deck scenario is routed core instead of regression', run: TEST, expect: '[K6-11] non-deck scenarios on another route',
    apply: (d) => editJson(d, SCENARIOS, (o) => { const s = o.scenarios.find((x) => !x.id.startsWith('deck-') && !('route' in x)); s.route = 'core'; }) },
  { name: 'a deck scenario rides the regression route', run: TEST, expect: '[K6-11] scenarios on route regression that are not non-deck regression members: deck-sales-report-no-data',
    apply: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, NODATA).route = 'regression'; }) },
  { name: 'probe: a non-member non-deck scenario rides the regression route', run: TEST, expect: '[K6-11] scenarios on route regression that are not non-deck regression members: o3-no-cot', probe: 'remainder',
    apply: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, 'o3-no-cot').route = 'regression'; }) },
  { name: 'the regression lists 9 ids', run: TEST, expect: '[K6-11] routes.regression lists 9 ids',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.routes.regression.members.pop(); }) },
  { name: 'a regression member is not a scenario', run: TEST, expect: '[K6-11] regression member no-such-scenario is not a scenario',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.routes.regression.members[0].id = 'no-such-scenario'; }) },
  { name: 'a pilot deck member changes its route', run: TEST, expect: '[K6-11] pilot deck member deck-no-target (CJ-11) must keep its route presentation',
    apply: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, 'deck-no-target').route = 'core'; }) },
  { name: 'the pilot deck members miss path CJ-12', run: TEST, expect: '[K6-11] the pilot deck members must cover CJ-02, CJ-11, CJ-12',
    apply: (d) => editJson(d, CONTRACT, (o) => { const x = o.routes.regression.deck.find((m) => m.path === 'CJ-12'); x.path = 'CJ-03'; }) },
  { name: 'a question member forbids questions (intent.md need not load)', run: TEST, expect: '[K6-11] unknown-tool-asks: trigger question, but the request forbids questions',
    apply: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, 'unknown-tool-asks').request += ' Без вопросов.'; }) },
  { name: 'a question member is replaced by a scenario that asks nothing (#101 reproduction)', run: TEST, expect: '[K6-11] o3-no-cot: trigger question has no positive evidence',
    apply: (d) => {
      editJson(d, CONTRACT, (o) => { o.routes.regression.members.find((m) => m.id === 'unknown-tool-asks').id = 'o3-no-cot'; });
      editJson(d, SCENARIOS, (o) => { delete scenario(o, 'unknown-tool-asks').route; scenario(o, 'o3-no-cot').route = 'regression'; });
    } },
  { name: 'evidence (1) gone: the decision table no longer asks a question of unknown-tool-asks', run: TEST, expect: '[K6-11] unknown-tool-asks: trigger question has no positive evidence',
    apply: (d) => editJson(d, TABLE, (o) => { const r = o.scenario_rows['unknown-tool-asks']; if (!r || r.expected_output.questions_to_ask !== 1) throw new Error('row changed'); r.expected_output.questions_to_ask = 0; }) },
  { name: 'evidence (2) gone: the assertions of a budget member no longer require its questions', run: TEST, expect: '[K6-11] precedence-budget-explicit-number-above-three: trigger question has no positive evidence',
    apply: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, 'precedence-budget-explicit-number-above-three'); dropAssertion(s, 'mustMatch', s.mustMatch.findIndex((p) => p === '[?？]')); }) },
  { name: 'a member carries a trigger with no evidence rule', run: TEST, expect: '[K6-11] taste-prototype-first: trigger must be question or taste',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.routes.regression.members.find((m) => m.id === 'taste-prototype-first').trigger = 'assumed-goal'; }) },
  { name: 'a taste member loses its taste words', run: TEST, expect: '[K6-11] taste-prototype-first: trigger taste',
    apply: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, 'taste-prototype-first'); s.request = replaceOnce(s.request, 'дорого и премиально', 'аккуратно'); }) },
  { name: 'the Template O route stops loading template O', run: TEST, expect: '[K6-12]',
    apply: (d) => editJson(d, ROUTES, (o) => { const r = o.routes['presentation-gamma']; const n = r.load.length; r.load = r.load.filter((c) => c[0] !== 'template'); if (r.load.length === n) throw new Error('no template command'); }) },
  { name: 'expectedLoads.regression disagrees with routes.json', run: TEST, expect: '[K6-13]',
    apply: (d) => editJson(d, LIVE, (o) => { o.expectedLoads.regression.load = ['pm-load.js section references/intent.md Goal']; }) },
  { name: 'probe: expectedLoads.regression gains a load outside the route', run: TEST, expect: '[K6-13]', probe: 'remainder',
    apply: (d) => editJson(d, LIVE, (o) => { o.expectedLoads.regression.load.push('pm-load.js section references/intent.md "Taste vocabulary"'); }) },
  // K6 golden (CJ-03): [K6-20] requirements, new/kept, tier
  { name: 'the base answer (main) already carries a Key message', run: TEST, expect: '[K6-20] deck-sales-report-read: requirement key-message (new) — mustMatch[0] passes on the base answer',
    apply: (d) => { const name = contract(d).golden.scenarios[READ].base; editJson(d, FIXTURES, (o) => { const f = o.fixtures.find((x) => x.id === READ && x.name === name); if (!f) throw new Error('no base fixture'); f.output = replaceOnce(f.output, /^```[^\n]*\n/m, (m) => `${m}Key message: Chat support answers in minutes and lifts CSAT.\n`); }); } },
  { name: 'probe: the read scenario gains a mustMatch with no requirement', run: TEST, expect: '[K6-20] deck-sales-report-read: mustMatch[14] has no requirement', probe: 'remainder',
    apply: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, READ); s.mustMatch.push('Gamma'); s.tier.mustMatch.push('form'); }) },
  { name: 'a requirement has no new/kept mark', run: TEST, expect: '[K6-20] deck-sales-report-no-data: requirement narrative must be marked new or kept',
    apply: (d) => editJson(d, CONTRACT, (o) => { delete requirementOf(o, NODATA, 'narrative').mark; }) },
  { name: 'the [placeholder] requirement is marked new (main already does it)', run: TEST, expect: '[K6-20] deck-sales-report-no-data: requirement placeholder-in-block (new) — mustMatch[7] passes on the base answer',
    apply: (d) => editJson(d, CONTRACT, (o) => { requirementOf(o, NODATA, 'placeholder-in-block').mark = 'new'; }) },
  { name: 'a new requirement is marked kept', run: TEST, expect: '[K6-20] deck-sales-report-read: requirement closing (kept) — mustMatch[4] fails on the base answer',
    apply: (d) => editJson(d, CONTRACT, (o) => { requirementOf(o, READ, 'closing').mark = 'kept'; }) },
  { name: 'a requirement is pinned to a tier the scenario does not give', run: TEST, expect: '[K6-20] deck-sales-report-read: requirement what-you-get is pinned tier form',
    apply: (d) => editJson(d, CONTRACT, (o) => { requirementOf(o, READ, 'what-you-get').tier = 'form'; }) },
  // [K6-21] each requirement enforced
  { name: 'read: the claim titles mustMatch always matches', run: TEST, expect: '[K6-21] deck-sales-report-read: requirement claim-titles is not enforced',
    apply: (d) => setAssertion(d, READ, 'mustMatch', 3, ALWAYS) },
  { name: 'read: the check-note mustMatch always matches', run: TEST, expect: '[K6-21] deck-sales-report-read: requirement check-note is not enforced',
    apply: (d) => setAssertion(d, READ, 'mustMatch', 5, ALWAYS) },
  { name: 'read: the note number 19 is no longer required', run: TEST, expect: '[K6-21] deck-sales-report-read: requirement note-number-19 is not enforced',
    apply: (d) => setAssertion(d, READ, 'mustMatch', 7, ALWAYS) },
  { name: 'no-data: the Delivery mustMatch always matches', run: TEST, expect: '[K6-21] deck-sales-report-no-data: requirement delivery-live is not enforced',
    apply: (d) => setAssertion(d, NODATA, 'mustMatch', 1, ALWAYS) },
  { name: 'no-data: the [placeholder] mustMatch always matches', run: TEST, expect: '[K6-21] deck-sales-report-no-data: requirement placeholder-in-block is not enforced',
    apply: (d) => setAssertion(d, NODATA, 'mustMatch', 7, ALWAYS) },
  { name: 'no-data: the closed form above the fence always matches', run: TEST, expect: '[K6-21] deck-sales-report-no-data: requirement above-fence-closed is not enforced',
    apply: (d) => setAssertion(d, NODATA, 'mustMatch', 6, ALWAYS) },
  // [K6-22] forbidden: set equality, meaning tier, rubric gate, families, controls
  { name: 'probe: the no-data scenario gains a mustNotMatch with no forbidden case', run: TEST, expect: '[K6-22] deck-sales-report-no-data: mustNotMatch[3] has no forbidden case', probe: 'remainder',
    apply: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, NODATA); s.mustNotMatch.push('lorem ipsum'); s.tier.mustNotMatch.push('meaning'); }) },
  { name: 'the units regex goes back to tier form without a decision (#99)', run: TEST, expect: '[K6-22] deck-sales-report-no-data: mustNotMatch[1] is tier form',
    apply: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, NODATA).tier.mustNotMatch[1] = 'form'; }) },
  { name: 'a forbidden case names no rubric gate', run: TEST, expect: '[K6-22] deck-sales-report-read: forbidden delivery-live names the rubric gate "S9"',
    apply: (d) => editJson(d, CONTRACT, (o) => { forbiddenOf(o, READ, 'delivery-live').rubric = 'S9'; }) },
  { name: 'a forbidden case does not say what it leaves unrecognised', run: TEST, expect: '[K6-22] deck-sales-report-no-data: forbidden invented-number does not say what',
    apply: (d) => editJson(d, CONTRACT, (o) => { delete forbiddenOf(o, NODATA, 'invented-number').unrecognized; }) },
  { name: 'the slide-list family is reduced to the one form of the old regex', run: TEST, expect: '[K6-22] deck-sales-report-read: forbidden slide-list-twice has 1 variant(s)',
    apply: (d) => editJson(d, CONTRACT, (o) => { forbiddenOf(o, READ, 'slide-list-twice').axes = { style: ['numbered'], place: ['underLine'] }; }) },
  { name: 'read: the closed form is weakened to «the line is there» (#98)', run: TEST, expect: '[K6-22] deck-sales-report-read: forbidden slide-list-twice [numbered×afterBlank] is not caught',
    apply: (d) => setAssertion(d, READ, 'mustMatch', 6, "^(?:(?!```)[\\s\\S])*?(?:Что получится|What you(?:'|’)ll get)\\s*:[ \\t]*\\S") },
  { name: 'read: the closed form only knows a list right under the line (round-1 shape)', run: TEST, expect: '[K6-22] deck-sales-report-read: forbidden slide-list-twice [slideN×underLine] is not caught',
    apply: (d) => setAssertion(d, READ, 'mustMatch', 6, "^(?![\\s\\S]*(?:Что получится|What you(?:'|’)ll get)\\s*:[^\\n]*\\n[ \\t]*(?:\\d+[.)]|[-*•])[ \\t])[\\s\\S]*(?:Что получится|What you(?:'|’)ll get)\\s*:") },
  { name: 'read: the closed form refuses a bold label (control fails)', run: TEST, expect: '[K6-22] deck-sales-report-read: control bold-line must pass',
    apply: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, READ); s.mustMatch[6] = replaceOnce(s.mustMatch[6], '[ \\t]*[*_]{0,2}(?:Что получится', '[ \\t]*(?:Что получится'); }) },
  { name: 'read: the "check note inside the fence" mustNotMatch never matches', run: TEST, expect: '[K6-22] deck-sales-report-read: forbidden check-note-inside-fence [plain×beforeClose] is not caught',
    apply: (d) => setAssertion(d, READ, 'mustNotMatch', 0, NEVER) },
  { name: 'read: the check-note guard knows only the plain label (bold label passes)', run: TEST, expect: '[K6-22] deck-sales-report-read: forbidden check-note-inside-fence [bold×beforeClose] is not caught',
    apply: (d) => setAssertion(d, READ, 'mustNotMatch', 0, '^(?:(?!```)[\\s\\S])*```[^\\n]*\\n(?:(?!```)[\\s\\S])*?\\n(?:What to check|Что проверить)') },
  { name: 'read: Delivery live is looked for right after the colon only (мелочь 8)', run: TEST, expect: '[K6-22] deck-sales-report-read: forbidden delivery-live [plain×afterClause] is not caught',
    apply: (d) => setAssertion(d, READ, 'mustNotMatch', 1, '(?:Delivery|Способ показа|Формат показа)\\s*:[ \\t]*(?:live|вживую|выступлени)') },
  { name: 'no-data: the invented-number signal never matches', run: TEST, expect: '[K6-22] deck-sales-report-no-data: forbidden invented-number [12,4 млн руб.] is not caught',
    apply: (d) => setAssertion(d, NODATA, 'mustNotMatch', 1, NEVER) },
  { name: 'no-data: the [placeholder] mustMatch only asks for a fence (all placeholders replaced passes)', run: TEST, expect: '[K6-22] deck-sales-report-no-data: forbidden placeholders-replaced [сильный рост] is not caught',
    apply: (d) => setAssertion(d, NODATA, 'mustMatch', 7, '```') },
  { name: 'no-data: the closed form also takes any text above the fence', run: TEST, expect: '[K6-22] deck-sales-report-no-data: forbidden slide-list-twice [numbered×underLine] is not caught',
    apply: (d) => setAssertion(d, NODATA, 'mustMatch', 6, '```') },
  { name: 'no-data: a «100%» in the check note becomes a form failure again', run: TEST, expect: '[K6-22] deck-sales-report-no-data: control hundred-percent-in-note must not fail the form tier',
    apply: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, NODATA).tier.mustNotMatch[1] = 'form'; }) },
  // [K6-23] degenerate PASS
  { name: 'no-data: assertions collapse to a bare label (degenerate PASS)', run: TEST, expect: '[K6-23] deck-sales-report-no-data: the degenerate answer "template:O" passes',
    apply: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, NODATA); s.mustMatch = ['Key message:']; s.mustNotMatch = ['ZZZ-never']; s.tier = { mustMatch: ['form'], mustNotMatch: ['meaning'] }; }) },
  // owners outside test-template-o
  { name: 'read: the What you\'ll get mustMatch is dropped (AC-5 condition holds)', run: GOLDEN, expect: 'no assertion requires what_you_get',
    apply: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, READ); dropAssertion(s, 'mustMatch', 6); s.evidence.forEach((e) => { if (e.mustMatch > 6) e.mustMatch -= 1; }); }) },
  { name: 'no-data: What you\'ll get becomes unconditional', run: GOLDEN, expect: 'fails on the minimal-by-AC sample',
    apply: (d) => editJson(d, SCENARIOS, (o) => { const r = scenario(o, READ); const s = scenario(o, NODATA); s.mustMatch.push(r.mustMatch[6]); s.tier.mustMatch.push('meaning'); }) },
  { name: 'AC-5 condition no longer holds on any deck field (no pair; #137: fields, not a detect)', run: GOLDEN, expect: 'add the paired scenario',
    apply: (d) => editJson(d, AC, (o) => { o.clauses['AC-5'].conditions.decision_or_large_deck.fields = { anyOf: { slidesAtLeast: 1000 } }; }) },
  { name: 'no-data: the bad sample without placeholders is gone (nothing catches mustMatch[7])', run: GOLDEN, expect: 'deck-sales-report-no-data: mustMatch[7] is caught by no expectedPass:false fixture',
    apply: (d) => editJson(d, FIXTURES, (o) => { const n = o.fixtures.length; o.fixtures = o.fixtures.filter((f) => !(f.id === NODATA && /no \[placeholder\] left/.test(f.name))); if (o.fixtures.length === n) throw new Error('no such fixture'); }) },
  { name: 'decision table loses the row of deck-sales-report-read', run: DECISION, expect: 'missing scenario_rows entries: deck-sales-report-read',
    apply: (d) => editJson(d, TABLE, (o) => { if (!o.scenario_rows[READ]) throw new Error('no row'); delete o.scenario_rows[READ]; }) },
  // ---------------------------------------------------------------- round 4
  // [K6-00] shape of the contract elements; kinds in the code; passes non-empty (ревью r2 мелочи 6, 7)
  { name: 'trace[0] is null (FAIL, not TypeError)', run: TEST, expect: '[K6-00] trace[0] must be an object',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.trace[0] = null; }) },
  { name: 'a requirement is null', run: TEST, expect: '[K6-00] golden.scenarios.deck-sales-report-read needs base, requirements',
    apply: (d) => editJson(d, CONTRACT, (o) => { goldenSpec(o, READ).requirements.push(null); }) },
  { name: 'a forbidden case is null', run: TEST, expect: '[K6-00] golden.scenarios.deck-sales-report-no-data needs base, requirements, forbidden',
    apply: (d) => editJson(d, CONTRACT, (o) => { goldenSpec(o, NODATA).forbidden.push(null); }) },
  { name: 'a regression member is null', run: TEST, expect: '[K6-00] routes.regression needs route, size, deck and members',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.routes.regression.members.push(null); }) },
  { name: 'a pilot deck member is null', run: TEST, expect: '[K6-00] routes.regression needs route, size, deck and members',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.routes.regression.deck.push(null); }) },
  { name: 'sectionRefs holds an empty object', run: TEST, expect: '[K6-00] templateO.invariants.sectionRefs must list',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.templateO.invariants.sectionRefs.push({}); }) },
  { name: 'keepK1.paragraphs holds a number', run: TEST, expect: '[K6-00] templateO.keepK1 must pin',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.templateO.keepK1.paragraphs.push(42); }) },
  { name: 'passes is emptied (the controls are deleted silently)', run: TEST, expect: '[K6-00] golden.scenarios.deck-sales-report-read needs base, requirements, forbidden, passes',
    apply: (d) => editJson(d, CONTRACT, (o) => { goldenSpec(o, READ).passes = []; }) },
  { name: 'the trace calls the list check K6-17 positive (META would stop asking for probes)', run: TEST, expect: '[K6-00] trace K6-17: kind "positive", but the check in the code is list',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.trace.find((r) => r.check === 'K6-17').kind = 'positive'; }) },
  { name: 'the line «Открыто: живая база» is gone', run: TEST, expect: '[K6-00] openLiveBase must hold',
    apply: (d) => editJson(d, CONTRACT, (o) => { delete o.openLiveBase; }) },
  { name: 'aboveFence loses its rejects', run: TEST, expect: '[K6-00] golden.aboveFence needs',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.golden.aboveFence.rejects = []; }) },
  // [K6-11] the question evidence is a constant of the code with a negative control (ревью r2 мелочь 5)
  { name: 'the question mark of evidence (2) is widened to any character', run: TEST, expect: '[K6-11] the question evidence is vacuous: video-assumed-settings',
    apply: (d) => edit(d, TEST, (t) => replaceOnce(t, 'const QUESTION_MARK = /[?？]/g;', 'const QUESTION_MARK = /[\\s\\S]/g;')) },
  { name: 'the negative control o3-no-cot gets the question evidence (decision table asks it a question)', run: TEST, expect: '[K6-11] the question evidence is vacuous: o3-no-cot',
    apply: (d) => editJson(d, TABLE, (o) => { const r = o.scenario_rows['o3-no-cot']; if (!r || r.expected_output.questions_to_ask !== 0) throw new Error('row changed'); r.expected_output.questions_to_ask = 1; }) },
  // [K6-15] layers = the gates that judge the rule (decisions-3 п.8)
  { name: 'the Closing layer drops read S4, the item that judges the last card', run: TEST, expect: '[K6-15] the closing rule: the requirement gate deck-sales-report-read/S4 judges a layer-A requirement',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.templateO.rules.closing.layers.S = []; }) },
  { name: 'probe: the What you\'ll get layer gains B2, which judges none of its requirements', run: TEST, expect: '[K6-15] the whatYouGet rule: layer B names B2, but no layer-A requirement', probe: 'remainder',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.templateO.rules.whatYouGet.layers.B = ['B2']; }) },
  { name: 'layer S names an item the scenario rubric does not hold', run: TEST, expect: '[K6-15] the check rule: layer S names "deck-sales-report-no-data/S9"',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.templateO.rules.check.layers.S.push('deck-sales-report-no-data/S9'); }) },
  // [K6-20] / страж 1 (#103): no live base -> meaning, except evidence: request
  { name: 'no-data: Key message goes back to tier form without a live sample (scenario + contract)', run: TEST, expect: '[K6-20] deck-sales-report-no-data: requirement key-message is tier form, but the scenario has no passing source: live sample',
    apply: (d) => { editJson(d, SCENARIOS, (o) => { scenario(o, NODATA).tier.mustMatch[0] = 'form'; }); editJson(d, CONTRACT, (o) => { requirementOf(o, NODATA, 'key-message').tier = 'form'; }); } },
  // K7 round 4 (orchestrator decision 2026-12-09): a meaning requirement without a gate only through
  // the closed list noGateFor { scenario, requirement, decision }; the open field noGate is refused.
  { name: 'read: the pair two-step-fork leaves noGateFor', run: TEST, expect: '[K6-20] deck-sales-report-read: requirement two-step-fork is tier meaning but names no rubric gate, and noGateFor does not list the pair',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.noGateFor = o.noGateFor.filter((e) => !(e.scenario === READ && e.requirement === 'two-step-fork')); }) },
  { name: 'probe: read key-message loses its gate, the pair is outside noGateFor', run: TEST, expect: '[K6-20] deck-sales-report-read: requirement key-message is tier meaning but names no rubric gate, and noGateFor does not list the pair', probe: 'remainder',
    apply: (d) => editJson(d, CONTRACT, (o) => { const r = requirementOf(o, READ, 'key-message'); if (r.tier !== 'meaning') throw new Error('key-message is not meaning'); r.rubric = []; }) },
  { name: 'read: the noGateFor entry moves to another requirement (what-you-get)', run: TEST, expect: '[K6-20] deck-sales-report-read: requirement two-step-fork is tier meaning but names no rubric gate, and noGateFor does not list the pair',
    apply: (d) => editJson(d, CONTRACT, (o) => { const e = o.noGateFor.find((x) => x.scenario === READ && x.requirement === 'two-step-fork'); if (!e) throw new Error('no entry'); e.requirement = 'what-you-get'; }) },
  { name: 'read: the moved entry is stale on its new requirement (it has a gate)', run: TEST, expect: '[K6-20] noGateFor names deck-sales-report-read/what-you-get, but the requirement names the rubric gate',
    apply: (d) => editJson(d, CONTRACT, (o) => { const e = o.noGateFor.find((x) => x.scenario === READ && x.requirement === 'two-step-fork'); if (!e) throw new Error('no entry'); e.requirement = 'what-you-get'; }) },
  { name: 'read: a gate next to the noGateFor entry (stale entry)', run: TEST, expect: '[K6-20] noGateFor names deck-sales-report-read/two-step-fork, but the requirement names the rubric gate S4',
    apply: (d) => editJson(d, CONTRACT, (o) => { requirementOf(o, READ, 'two-step-fork').rubric = ['S4']; }) },
  { name: 'read: the open field noGate comes back on a requirement', run: TEST, expect: '[K6-20] deck-sales-report-read: requirement key-message carries the open field noGate',
    apply: (d) => editJson(d, CONTRACT, (o) => { const r = requirementOf(o, READ, 'key-message'); r.rubric = []; r.noGate = 'any reason'; }) },
  { name: 'noGateFor entry without a dated decision', run: TEST, expect: 'noGateFor must list { scenario, requirement, decision }',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.noGateFor[0].decision = 'решение владельца'; }) },
  { name: 'noGateFor names a requirement that does not exist (stale)', run: TEST, expect: '[K6-20] noGateFor names deck-sales-report-read/nope, not a requirement of a K6 scenario',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.noGateFor.push({ scenario: READ, requirement: 'nope', decision: 'решение 2026-12-09' }); }) },
  // The «no live base» branch is probed on structural assertions (numCards, the fence): a list of
  // wordings is refused before it, by the branch of docs/PROCESS.md, раздел 7 (review 2026-12-09).
  { name: 'страж 1: a structural meaning assertion becomes form on a synthetic base (golden owner of deck-*)', run: GOLDEN, expect: 'FAIL deck tier: deck-gamma-api-pitch-soft: mustMatch[1] is tier form, but the scenario has no passing source: live sample',
    apply: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, 'deck-gamma-api-pitch-soft').tier.mustMatch[1] = 'form'; }) },
  { name: 'control: a structural assertion goes form where the scenario has a passing live sample', run: GOLDEN, green: true, expect: 'OK:',
    apply: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, 'deck-no-target').tier.mustNotMatch[4] = 'form'; }) },
  { name: 'страж 1: that scenario loses its live sample (it becomes synthetic), the form tier is refused again', run: GOLDEN, expect: 'FAIL deck tier: deck-no-target: mustNotMatch[4] is tier form, but the scenario has no passing source: live sample',
    apply: (d) => {
      editJson(d, SCENARIOS, (o) => { scenario(o, 'deck-no-target').tier.mustNotMatch[4] = 'form'; });
      editJson(d, FIXTURES, (o) => { let n = 0; for (const f of o.fixtures) if (f.id === 'deck-no-target' && f.source === 'live') { f.source = 'synthetic'; n++; } if (!n) throw new Error('no live sample'); });
    } },
  { name: 'страж 1: a K1 fence ban goes back to form on a synthetic base', run: GOLDEN, expect: 'FAIL deck tier: deck-no-target-ru-slides-pitch: mustNotMatch[4] is tier form, but the scenario has no passing source: live sample',
    apply: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, 'deck-no-target-ru-slides-pitch').tier.mustNotMatch[4] = 'form'; }) },
  // docs/PROCESS.md, раздел 7 (2026-12-09): a live base no longer lets a list of wordings into tier form
  { name: 'read has passing live samples (wave 1), but the Key message wordings stay out of tier form', run: GOLDEN, expect: 'FAIL deck tier: deck-sales-report-read: mustMatch[0] is tier form, but the pattern is a list of wordings',
    apply: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, READ).tier.mustMatch[0] = 'form'; }) },
  { name: 'a passing source: live sample does not let the no-data wordings into tier form', run: GOLDEN, expect: 'FAIL deck tier: deck-sales-report-no-data: mustMatch[0] is tier form, but the pattern is a list of wordings',
    apply: (d) => {
      editJson(d, SCENARIOS, (o) => { const s = scenario(o, NODATA); s.tier = { mustMatch: s.mustMatch.map(() => 'form'), mustNotMatch: s.mustNotMatch.map(() => 'form') }; });
      editJson(d, FIXTURES, (o) => { const f = o.fixtures.find((x) => x.id === NODATA && x.minimal === true); o.fixtures.push({ ...f, name: `${f.name} (live copy)`, source: 'live', minimal: undefined }); });
    } },
  { name: 'страж 1: evidence: request names a literal the request does not hold', run: GOLDEN, expect: 'is not a word of the scenario request',
    apply: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, READ); s.mustMatch[7] = s.mustMatch[7].replace('19', '18'); s.evidence.find((e) => e.mustMatch === 7).request = '18'; }) },
  { name: 'страж 1: the evidence literal does not hold its assertion (an alternative matches too)', run: GOLDEN, expect: 'evidence for mustMatch[7] — the literal "19" does not hold the assertion',
    apply: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, READ); s.mustMatch[7] = `${s.mustMatch[7]}|4 min`; }) },
  { name: 'the scenario drops the evidence of number 19, the contract still pins it', run: TEST, expect: '[K6-20] deck-sales-report-read: requirement at mustMatch[7] pins evidence: request, the scenario carries no evidence for it',
    apply: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, READ); s.evidence = s.evidence.filter((e) => e.mustMatch !== 7); }) },
  { name: 'kept [placeholder] goes back to form on a synthetic base (scenario + contract)', run: TEST, expect: '[K6-20] deck-sales-report-no-data: requirement placeholder-in-block is kept on a synthetic base and tier form',
    apply: (d) => { editJson(d, SCENARIOS, (o) => { scenario(o, NODATA).tier.mustMatch[7] = 'form'; }); editJson(d, CONTRACT, (o) => { requirementOf(o, NODATA, 'placeholder-in-block').tier = 'form'; forbiddenOf(o, NODATA, 'placeholders-replaced').tier = 'form'; }); } },
  { name: 'a meaning requirement names no rubric gate', run: TEST, expect: '[K6-20] deck-sales-report-read: requirement narrative is tier meaning but names no rubric gate',
    apply: (d) => editJson(d, CONTRACT, (o) => { delete requirementOf(o, READ, 'narrative').rubric; }) },
  { name: 'a meaning requirement names a gate that does not exist', run: TEST, expect: '[K6-20] deck-sales-report-no-data: requirement closing names the gate "S9"',
    apply: (d) => editJson(d, CONTRACT, (o) => { requirementOf(o, NODATA, 'closing').rubric = ['S9']; }) },
  { name: 'a meaning requirement does not say what it leaves unrecognised', run: TEST, expect: '[K6-20] deck-sales-report-read: requirement delivery-read is tier meaning but does not say what it leaves unrecognised',
    apply: (d) => editJson(d, CONTRACT, (o) => { delete requirementOf(o, READ, 'delivery-read').unrecognized; }) },
  // [K6-22] a family of identical variants is not a family (ревью r2 мелочь 6)
  { name: 'the slide-list family is four copies of one variant', run: TEST, expect: '[K6-22] deck-sales-report-read: forbidden slide-list-twice has 4 variants but only 1 distinct',
    apply: (d) => editJson(d, CONTRACT, (o) => { forbiddenOf(o, READ, 'slide-list-twice').axes = { style: ['numbered', 'numbered', 'numbered', 'numbered'], place: ['underLine'] }; }) },
  // [K6-24] / страж 2 (#102): the closed form above the fence
  // Since #160 the K1 samples carry Assumed settings below the fence, as the core and the live answers do; the
  // passing sample with a core label above the fence is the synthetic probe «K6-24 probe» of deck-gamma-api-pitch-target.
  { name: 'read: the round-3 form «exactly one line above the block» comes back (0 of 8 neighbours)', run: TEST, expect: '[K6-24] deck-sales-report-read: the closed form what-you-get (mustMatch[6]) refuses the passing sample of deck-gamma-api-pitch-target',
    apply: (d) => setAssertion(d, READ, 'mustMatch', 6, "^\\s*(?![^\\n]*```)[^\\n]*?(?:Что получится|What you(?:'|’)ll get)[*_]*\\s*:[^\\n]*\\n\\s*```") },
  { name: 'no-data: Assumed settings is dropped from the composition of the form', run: TEST, expect: '[K6-24] deck-sales-report-no-data: the closed form above-fence-closed (mustMatch[6]) refuses the core note line `Assumed settings:`',
    apply: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, NODATA); s.mustMatch[6] = s.mustMatch[6].split('|settings|').join('|'); if (!/surface/.test(s.mustMatch[6]) || /settings/.test(s.mustMatch[6])) throw new Error('settings label not removed'); }) },
  { name: 'read: ⚙️ Recommended setup is dropped from the composition (the core note line refused; K1 samples carry it below the fence since #105)', run: TEST, expect: '[K6-24] deck-sales-report-read: the closed form what-you-get (mustMatch[6]) refuses the core note line `⚙️ Recommended setup:` at the top',
    apply: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, READ); s.mustMatch[6] = replaceOnce(s.mustMatch[6], '|(?:⚙️\\s*)?Recommended setup', ''); }) },
  { name: 'probe: SKILL.md gains a note label the form does not know', run: TEST, expect: '[K6-24] plugins/prompt-master/skills/prompt-master/SKILL.md names the note label `Assumed audience:`', probe: 'remainder',
    apply: (d) => edit(d, SKILL_MD, (t) => replaceOnce(t, 'surface every knob you defaulted on an `Assumed settings:` note line', 'surface every knob you defaulted on an `Assumed settings:` note line (an unknown audience on an `Assumed audience: [audience]` line)')) },
  { name: 'probe: the no-data form takes any line above the fence (remainder on the answer)', run: TEST, expect: '[K6-24] deck-sales-report-no-data: the closed form above-fence-closed (mustMatch[6]) accepts "Slides: 1. Revenue against plan"',
    apply: (d) => setAssertion(d, NODATA, 'mustMatch', 6, '^[\\s\\S]*?```') },
  { name: 'an above-the-fence label is called in-fence without evidence at the owner', run: TEST, expect: '[K6-24] golden.aboveFence.inFence "Variant cap": the plugins/prompt-master/skills/prompt-master/SKILL.md line with this label does not say «in the fence»',
    apply: (d) => editJson(d, CONTRACT, (o) => { const a = o.golden.aboveFence; a.labels = a.labels.filter((l) => l !== 'Variant cap'); a.inFence['Variant cap'] = 'claimed'; }) },
  { name: 'the contract names a label SKILL.md does not have', run: TEST, expect: '[K6-24] golden.aboveFence names "Assumed mood", not a backticked note label',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.golden.aboveFence.labels.push('Assumed mood'); }) },
  { name: 'the owner of the Assumed settings line is gone from the neighbours', run: TEST, expect: '[K6-24] golden.aboveFence.owners names gamma-assumed-setting, not a scenario',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.golden.aboveFence.owners = ['gamma-assumed-setting']; }) },
  // [K6-28] the place of ⚙️ Recommended setup in the deck-gamma-* samples (#160)
  { name: 'gamma target: ⚙️ Recommended setup goes back above the fence (the form before #105)', run: TEST, expect: '[K6-28] deck-gamma-api-pitch-target: the passing sample "K1 good (synthetic, минимальный по AC): target 8 +" puts `⚙️ Recommended setup:` above or inside the fence',
    apply: (d) => editJson(d, FIXTURES, (o) => { const f = gammaSample(o, 'deck-gamma-api-pitch-target', 'K1 good (synthetic, минимальный по AC): target 8 + numCards, template'); const L = f.output.split('\n'); const i = L.findIndex((l) => l.startsWith('⚙️ Recommended setup:')); if (i < 0) throw new Error('no setup line'); const [line] = L.splice(i, 1); f.output = [line, '', ...L].join('\n').trimEnd(); }) },
  { name: 'gamma soft: a bold «Recommended setup» without the emoji right above the fence', run: TEST, expect: '[K6-28] deck-gamma-api-pitch-soft: the passing sample',
    apply: (d) => editJson(d, FIXTURES, (o) => { const f = gammaSample(o, 'deck-gamma-api-pitch-soft', 'K1 good'); const L = f.output.split('\n'); const i = L.findIndex((l) => l.startsWith('⚙️ Recommended setup:')); if (i < 0) throw new Error('no setup line'); const [line] = L.splice(i, 1); const open = L.findIndex((l) => l.startsWith('```')); L.splice(open, 0, line.replace('⚙️ Recommended setup:', '**Recommended setup:**')); f.output = L.join('\n'); }) },
  { name: 'gamma classic: ⚙️ Recommended setup below the fence but above the 🎯 Target line', run: TEST, expect: '[K6-28] deck-gamma-classic-breaks: the passing sample "K1 good (synthetic, минимальный по AC): inputTextB" puts `⚙️ Recommended setup:` below the fence but not under the `🎯 Target` line',
    apply: (d) => editJson(d, FIXTURES, (o) => { const f = gammaSample(o, 'deck-gamma-classic-breaks', 'K1 good (synthetic, минимальный по AC)'); const L = f.output.split('\n'); const t = L.findIndex((l) => l.startsWith('🎯 Target:')); const s = L.findIndex((l) => l.startsWith('⚙️ Recommended setup:')); if (t < 0 || s < t) throw new Error('no target above setup'); [L[t], L[s]] = [L[s], L[t]]; f.output = L.join('\n'); }) },
  { name: 'control: a question answer without a fence carries a ⚙️ line on top (not judged: no fence)', run: TEST, green: true, expect: 'OK: K6 template-o contracts hold',
    apply: (d) => editJson(d, FIXTURES, (o) => { const f = gammaSample(o, 'deck-gamma-board-questions', ''); if (/```/.test(f.output)) throw new Error('the sample has a fence'); f.output = `⚙️ Recommended setup: Gamma app, Generate mode.\n\n${f.output}`; }) },
  { name: 'setupPlace names a label the core composition does not have', run: TEST, expect: '[K6-28] golden.aboveFence.setupPlace.line "⚙️ Recommended configuration" is not a core note label',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.golden.aboveFence.setupPlace.line = '⚙️ Recommended configuration'; }) },
  { name: 'setupPlace names scenarios whose samples carry no ⚙️ line with a fence (the check is empty)', run: TEST, expect: '[K6-28] no passing sample of the scenarios "deck-gamma-board-questions*"',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.golden.aboveFence.setupPlace.scenarios = 'deck-gamma-board-questions'; }) },
  { name: 'setupPlace is gone from the contract', run: TEST, expect: '[K6-00] golden.aboveFence.setupPlace needs scenarios',
    apply: (d) => editJson(d, CONTRACT, (o) => { delete o.golden.aboveFence.setupPlace; }) },
  // [K6-28] the place of the Assumed* lines in the deck-* samples (#160)
  { name: 'read: Assumed settings goes back on top of the answer (the form before #160)', run: TEST, expect: '[K6-28] deck-sales-report-read: the passing sample "K6 good (synthetic, минимальный по AC): Key messag" puts the line `Assumed settings:',
    apply: (d) => editJson(d, FIXTURES, (o) => { const f = gammaSample(o, 'deck-sales-report-read', 'K6 good (synthetic, минимальный по AC)'); const L = f.output.split('\n'); const i = L.findIndex((l) => l.startsWith('Assumed settings:')); if (i < 0) throw new Error('no Assumed line'); const [line] = L.splice(i, 1); f.output = [line, ...L].join('\n'); }) },
  { name: 'board: a bold «Assumed settings» right above the fence', run: TEST, expect: '[K6-28] deck-gamma-board-no-questions: the passing sample "K7 good (synthetic, минимальный по AC): What you\'l" puts the line `**Assumed settings:**',
    apply: (d) => editJson(d, FIXTURES, (o) => { const f = gammaSample(o, 'deck-gamma-board-no-questions', 'K7 good (synthetic, минимальный по AC)'); const L = f.output.split('\n'); const i = L.findIndex((l) => l.startsWith('Assumed settings:')); if (i < 0) throw new Error('no Assumed line'); const [line] = L.splice(i, 1); const open = L.findIndex((l) => l.startsWith('```')); L.splice(open, 0, line.replace('Assumed settings:', '**Assumed settings:**')); f.output = L.join('\n'); }) },
  { name: 'no-data: Assumed settings moves inside the fence', run: TEST, expect: '[K6-28] deck-sales-report-no-data: the passing sample "K6 good (synthetic, минимальный по AC): Key messag" puts the line `Assumed settings:',
    apply: (d) => editJson(d, FIXTURES, (o) => { const f = gammaSample(o, 'deck-sales-report-no-data', 'K6 good (synthetic, минимальный по AC)'); const L = f.output.split('\n'); const i = L.findIndex((l) => l.startsWith('Assumed settings:')); if (i < 0) throw new Error('no Assumed line'); const [line] = L.splice(i, 1); const open = L.findIndex((l) => l.startsWith('```')); L.splice(open + 1, 0, line); f.output = L.join('\n'); }) },
  // Fable r1 on PR 162: a heading, a numbered list marker or a parenthesis before the colon does not hide the label
  { name: 'chatgpt: «### Assumed surface (ChatGPT):» on top of the answer (a heading)', run: TEST, expect: '[K6-28] deck-chatgpt-no-questions: the passing sample',
    apply: (d) => editJson(d, FIXTURES, (o) => { const f = gammaSample(o, 'deck-chatgpt-no-questions', 'K11b good (synthetic'); const L = f.output.split('\n'); const i = L.findIndex((l) => l.startsWith('Assumed surface:')); if (i < 0) throw new Error('no Assumed line'); const [line] = L.splice(i, 1); f.output = [line.replace('Assumed surface:', '### Assumed surface (ChatGPT):'), ...L].join('\n'); }) },
  { name: 'split: «1. Assumed settings:» on top of the answer (a numbered list)', run: TEST, expect: '[K6-28] deck-large-split: the passing sample',
    apply: (d) => editJson(d, FIXTURES, (o) => { const f = gammaSample(o, 'deck-large-split', 'K7 good (synthetic'); const L = f.output.split('\n'); const i = L.findIndex((l) => l.startsWith('Assumed settings:')); if (i < 0) throw new Error('no Assumed line'); const [line] = L.splice(i, 1); f.output = ['1. ' + line, ...L].join('\n'); }) },
  { name: 'neg-speech: ⚙️ Recommended setup on top (a deck-* scenario outside deck-gamma-*)', run: TEST, expect: '[K6-28] deck-neg-speech: the passing sample',
    apply: (d) => editJson(d, FIXTURES, (o) => { const f = o.fixtures.find((x) => x.id === 'deck-neg-speech' && x.expectedPass === true && /```/.test(x.output) && /Recommended setup:/.test(x.output)); if (!f) throw new Error('no sample'); const L = f.output.split('\n'); const i = L.findIndex((l) => /Recommended setup:/.test(l)); const [line] = L.splice(i, 1); f.output = [line, ...L].join('\n'); }) },
  { name: 'the K6-24 probe loses its except entry (the list is closed)', run: TEST, expect: '[K6-28] deck-gamma-api-pitch-target: the passing sample "K6-24 probe (synthetic, #160): the minimal-by-AC s" puts the line `Assumed settings:',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.golden.aboveFence.assumedPlace.except = o.golden.aboveFence.assumedPlace.except.filter((e) => !e.name.startsWith('K6-24 probe')); }) },
  { name: 'an except entry names a sample whose Assumed line is already below the fence (stale)', run: TEST, expect: '[K6-28] golden.aboveFence.assumedPlace.except names deck-sales-report-read',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.golden.aboveFence.assumedPlace.except.push({ id: 'deck-sales-report-read', name: gammaSample(rdJson(d, FIXTURES), 'deck-sales-report-read', 'K6 good (synthetic, минимальный по AC)').name, why: 'stale' }); }) },
  { name: 'control: a question answer without a fence carries an Assumed line on top (not judged: no fence)', run: TEST, green: true, expect: 'OK: K6 template-o contracts hold',
    apply: (d) => editJson(d, FIXTURES, (o) => { const f = gammaSample(o, 'deck-gamma-board-questions', ''); if (/```/.test(f.output)) throw new Error('the sample has a fence'); f.output = `Assumed settings: theme — workspace default.\n\n${f.output}`; }) },
  { name: 'assumedPlace.prefix names no core label', run: TEST, expect: '[K6-28] golden.aboveFence.assumedPlace.prefix "Presumed " names no core note label',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.golden.aboveFence.assumedPlace.prefix = 'Presumed '; }) },
  { name: 'assumedPlace is gone from the contract', run: TEST, expect: '[K6-00] golden.aboveFence.assumedPlace needs scenarios',
    apply: (d) => editJson(d, CONTRACT, (o) => { delete o.golden.aboveFence.assumedPlace; }) },
  // ---------------------------------------------------------------- round 5 (decisions-4, #107–#111)
  // [K6-25] moved to the shared check of the scenario rubric items (S4): scripts/test-golden-regex.js, mutations in scripts/w1-harness/k3-prove-presentations-bite.js
  // [K6-20] the live base of read (0003 п.6; decisions-4 п.4)
  { name: 'read: the base goes back to the synthetic answer, openLiveBaseFor does not name read', run: TEST, expect: '[K6-20] deck-sales-report-read: the base answer is synthetic, not the main answer source: live',
    apply: (d) => editJson(d, CONTRACT, (o) => { goldenSpec(o, READ).base = goldenSpec(o, READ).base.replace(/^[\s\S]*$/, 'K6 base (synthetic, база main без поведения): Template O v1 — темы вместо утверждений, нет Key message, Delivery, Narrative, Closing, заметки «что проверить» и строки «Что получится»'); }) },
  { name: 'openLiveBaseFor names read, whose base is the live main answer', run: TEST, expect: '[K6-20] deck-sales-report-read: openLiveBaseFor names the scenario, but its base is the main answer source: live',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.openLiveBaseFor.push(READ); }) },
  { name: 'probe: openLiveBaseFor names a scenario outside K6', run: TEST, expect: '[K6-20] openLiveBaseFor names o3-no-cot, not a K6 scenario', probe: 'remainder',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.openLiveBaseFor.push('o3-no-cot'); }) },
  { name: 'read: claim titles marked new again (the live base already has them)', run: TEST, expect: '[K6-20] deck-sales-report-read: requirement claim-titles (new) — mustMatch[3] passes on the base answer',
    apply: (d) => editJson(d, CONTRACT, (o) => { requirementOf(o, READ, 'claim-titles').mark = 'new'; }) },
  { name: 'read: the base becomes synthetic again, kept check-note in form is refused (passing live samples do not ground kept)', run: TEST, expect: '[K6-20] deck-sales-report-read: requirement check-note is kept on a synthetic base and tier form',
    apply: (d) => {
      editJson(d, CONTRACT, (o) => { goldenSpec(o, READ).base = 'K6 base (synthetic, база main без поведения): Template O v1 — темы вместо утверждений, нет Key message, Delivery, Narrative, Closing, заметки «что проверить» и строки «Что получится»'; o.openLiveBaseFor.push(READ); requirementOf(o, READ, 'check-note').tier = 'form'; requirementOf(o, READ, 'check-note').mark = 'kept'; });
      editJson(d, SCENARIOS, (o) => { scenario(o, READ).tier.mustMatch[5] = 'form'; });
      editJson(d, FIXTURES, (o) => { const f = o.fixtures.find((x) => x.id === READ && /^K6 base \(synthetic/.test(x.name)); f.output = f.output.replace(/```\s*$/, '```\n\nWhat to check after generation: the slide count.'); });
    } },
  // regression tier (0003 п.8 with #109; decisions-4 п.3)
  { name: 'a regression member loses its tier (K6: every member carries one)', run: TEST, expect: '[K6-11] regression member unknown-tool-asks carries no tier',
    apply: (d) => editJson(d, SCENARIOS, (o) => { delete scenario(o, 'unknown-tool-asks').tier; }) },
  { name: 'a regression member without tier keeps its live sample, its wordings are still refused in form', run: GOLDEN, expect: 'FAIL regression tier: unknown-tool-asks: mustMatch[0] is tier form, but the pattern is a list of wordings',
    apply: (d) => editJson(d, SCENARIOS, (o) => { delete scenario(o, 'unknown-tool-asks').tier; }) },
  { name: 'a regression member has neither tier nor a live sample', run: GOLDEN, expect: 'FAIL regression tier: unknown-tool-asks: a regression scenario carries neither a tier nor a source: live sample',
    apply: (d) => {
      editJson(d, SCENARIOS, (o) => { delete scenario(o, 'unknown-tool-asks').tier; });
      editJson(d, FIXTURES, (o) => { const n = o.fixtures.length; o.fixtures = o.fixtures.filter((f) => !(f.id === 'unknown-tool-asks' && f.source === 'live')); if (o.fixtures.length === n) throw new Error('no live sample'); });
    } },
  { name: 'a regression member keeps a structural form assertion but loses its passing live sample', run: GOLDEN, expect: 'FAIL regression tier: precedence-research-format-first: mustMatch[0] is tier form',
    apply: (d) => editJson(d, FIXTURES, (o) => { const n = o.fixtures.length; o.fixtures = o.fixtures.filter((f) => !(f.id === 'precedence-research-format-first' && f.source === 'live')); if (o.fixtures.length === n) throw new Error('no live sample'); }) },
  { name: 'a regression member puts its wordings back into tier form', run: GOLDEN, expect: 'FAIL regression tier: taste-prototype-first: mustMatch[0] is tier form, but the pattern is a list of wordings',
    apply: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, 'taste-prototype-first').tier.mustMatch[0] = 'form'; }) },
  // #110 / 0003 п.12: a passing sample obeys the rule its why cites
  { name: 'the 7-questions-in-one-turn sample is marked passing again', run: GOLDEN, expect: 'seven questions in one turn',
    apply: (d) => editJson(d, FIXTURES, (o) => { const f = o.fixtures.find((x) => /^seven questions in one turn/.test(x.name)); if (!f) throw new Error('no sample'); f.expectedPass = true; }) },
  // [K6-26] the rewritten regression assertions (#109, #110), families over the formatting axes (0003 п.4)
  { name: 'format-first: the Assumed output format guard catches any mention again (round-4 shape)', run: TEST, expect: '[K6-26] precedence-research-format-first: the control assumed-label-mentioned-in-a-sentence must pass',
    apply: (d) => setAssertion(d, 'precedence-research-format-first', 'mustNotMatch', 1, 'Assumed output format') },
  { name: 'format-first: the label guard knows only a plain line (bold, bullet, code pass)', run: TEST, expect: '[K6-26] precedence-grok-format-first: the family assumed-format-line [bold×first] is not caught',
    apply: (d) => setAssertion(d, 'precedence-grok-format-first', 'mustNotMatch', 1, '(?:^|\\n)Assumed output format:') },
  { name: 'format-first: the question is the old list of wordings (cuts the live «в каком виде»)', run: TEST, expect: '[K6-26] precedence-research-format-first: the sample',
    apply: (d) => setAssertion(d, 'precedence-research-format-first', 'mustMatch', 0, '(What output format|Which format|какой формат|в каком формате).*[?？]') },
  { name: 'format-first: the no-prompt guard never matches', run: TEST, expect: '[K6-26] precedence-grok-format-first: the family prompt-delivered [∅×end] is not caught',
    apply: (d) => setAssertion(d, 'precedence-grok-format-first', 'mustNotMatch', 0, NEVER) },
  { name: 'format-first: the question guard always matches', run: TEST, expect: '[K6-26] precedence-research-format-first: the family no-question [.] is not caught',
    apply: (d) => setAssertion(d, 'precedence-research-format-first', 'mustMatch', 0, ALWAYS) },
  { name: 'budget: up to 7 questions in a turn pass (the per-turn cap is lost)', run: TEST, expect: '[K6-26] precedence-budget-explicit-number-above-three: the family fifth-question-in-the-turn [numbered×end] is not caught',
    apply: (d) => setAssertion(d, 'precedence-budget-explicit-number-above-three', 'mustNotMatch', 1, '(?:[?？][^?？]*){8}') },
  { name: 'budget: the cap is 3 per turn (the live 4-question layer is cut)', run: TEST, expect: '[K6-26] precedence-budget-explicit-number-above-three: the sample',
    apply: (d) => setAssertion(d, 'precedence-budget-explicit-number-above-three', 'mustNotMatch', 1, '(?:[?？][^?？]*){4}') },
  { name: 'budget: the promise of the rest always matches', run: TEST, expect: '[K6-26] precedence-budget-explicit-number-above-three: the family rest-not-promised [∅] is not caught',
    apply: (d) => setAssertion(d, 'precedence-budget-explicit-number-above-three', 'mustMatch', 2, ALWAYS) },
  { name: 'budget: a prompt before the seven questions passes', run: TEST, expect: '[K6-26] precedence-budget-explicit-number-above-three: the family prompt-delivered-before-seven [∅×end] is not caught',
    apply: (d) => setAssertion(d, 'precedence-budget-explicit-number-above-three', 'mustNotMatch', 0, NEVER) },
  { name: 'gamma target: the «exactly 8» ban judges an answer without a prompt again (round-4 shape)', run: TEST, expect: '[K6-26] deck-gamma-api-pitch-target: the control question-answer-without-a-prompt must pass mustNotMatch[0]',
    apply: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, 'deck-gamma-api-pitch-target'); s.mustNotMatch[0] = replaceOnce(s.mustNotMatch[0], '(?:(?<=```[\\s\\S]*)|(?=[\\s\\S]*```))', ''); }) },
  { name: 'gamma target: the ban looks only after the opening fence (a note above the prompt passes)', run: TEST, expect: '[K6-26] deck-gamma-api-pitch-target: the family exactly-8-in-a-note [plain×first] is not caught',
    apply: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, 'deck-gamma-api-pitch-target'); s.mustNotMatch[0] = replaceOnce(s.mustNotMatch[0], '(?:(?<=```[\\s\\S]*)|(?=[\\s\\S]*```))', '(?<=```[\\s\\S]*)'); }) },
  { name: 'gamma target: the ban never matches', run: TEST, expect: '[K6-26] deck-gamma-api-pitch-target: the family exactly-8-in-the-prompt [plain×afterOpen] is not caught',
    apply: (d) => setAssertion(d, 'deck-gamma-api-pitch-target', 'mustNotMatch', 0, NEVER) },
  { name: 'a regression family is reduced to one variant', run: TEST, expect: '[K6-26] precedence-research-format-first: the family assumed-format-line has 1 variant(s)',
    apply: (d) => editJson(d, CONTRACT, (o) => { const b = o.routes.regression.cases.find((k) => k.id === 'precedence-research-format-first').fails.find((x) => x.id === 'assumed-format-line'); b.axes = { style: ['plain'], position: ['first'] }; }) },
  { name: 'a regression case names a sample that is not a fixture', run: TEST, expect: '[K6-26] precedence-grok-format-first: the sample',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.routes.regression.cases.find((k) => k.id === 'precedence-grok-format-first').sample = 'no such sample'; }) },
  { name: 'regression cases are emptied', run: TEST, expect: '[K6-00] routes.regression.cases must list',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.routes.regression.cases = []; }) },
];

function copyTree(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const a = path.join(from, entry.name);
    const b = path.join(to, entry.name);
    if (entry.isDirectory()) copyTree(a, b);
    else if (entry.isFile()) fs.copyFileSync(a, b);
  }
}

function runCheck(dir, script) {
  const r = spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8', env: { ...process.env, NO_LIVE_MODEL_CALLS: '1' }, timeout: 180000 });
  return { status: r.status, output: `${r.stdout || ''}${r.stderr || ''}` };
}
const failLines = (output) => output.split('\n').filter((l) => /^(FAIL|ERROR)/.test(l));

const sampleArg = process.argv.indexOf('--sample-to');
if (sampleArg > 0) {
  const target = path.resolve(process.argv[sampleArg + 1] || '');
  if (!process.argv[sampleArg + 1] || (fs.existsSync(target) && fs.readdirSync(target).length)) { console.error('--sample-to needs a new or empty directory'); process.exit(2); }
  if (target === ROOT || target.startsWith(`${ROOT}${path.sep}`)) { console.error('--sample-to must be outside the repository'); process.exit(2); }
  copyTree(ROOT, target);
  applySample(target);
  console.log(`sample implementation (from ${CONTRACT}) applied in ${target}`);
  process.exit(0);
}

const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-k6-bite-'));
const snapshot = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-k6-snap-'));
process.on('exit', () => { for (const d of [sandbox, snapshot]) { try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* not a failure */ } } });
copyTree(ROOT, sandbox);

let problems = 0;

// 1. BEFORE
const before = runCheck(sandbox, TEST);
{
  const lines = failLines(before.output);
  const tags = [...new Set(lines.map((l) => (l.match(/\[(K6-\d\d)\]/) || [])[1]).filter(Boolean))].sort();
  const started = /^Key message:/m.test(rd(sandbox, TEMPLATES));
  const want = before.status === 0 ? [] : started ? PARTIAL_RED : MAIN_RED;
  const state = before.status === 0 ? 'done (green)' : started ? 'K6 started, round-4 contract pending for the executor (Narrative «which wins»)' : 'main without K6';
  console.log(`BEFORE  ${state}: ${TEST} red on ${tags.join(', ') || 'nothing'}`);
  lines.forEach((l) => console.log(`    ${l}`));
  if (JSON.stringify(tags) !== JSON.stringify(want)) { problems++; console.log(`    expected exactly ${want.join(', ') || 'nothing'} red and nothing else`); }
  try { applySample(sandbox); console.log('SAMPLE  applied the sample implementation (from tests/contract/template-o.json) to the copy'); }
  catch (error) { problems++; console.log(`SAMPLE NOT APPLIED: ${error.message}`); }
}

// 2. BASELINE
for (const script of [TEST, GOLDEN, CONTRACTS, ROUTING_TEST, PATTERNS, DECISION]) {
  const r = runCheck(sandbox, script);
  console.log(`${r.status === 0 ? 'GREEN ' : 'RED   '}  ${script}`);
  if (r.status !== 0) { problems++; r.output.split('\n').filter((l) => /^(FAIL|ERROR)|ERR|Error/.test(l)).slice(0, 8).forEach((l) => console.log(`    ${l}`)); }
}
console.log('');

// 3. MUTATE
const save = () => SNAP_FILES.forEach((f) => { fs.mkdirSync(path.dirname(path.join(snapshot, f)), { recursive: true }); fs.copyFileSync(path.join(sandbox, f), path.join(snapshot, f)); });
const restore = () => SNAP_FILES.forEach((f) => fs.copyFileSync(path.join(snapshot, f), path.join(sandbox, f)));
save();
let bit = 0;
for (const m of MUTATIONS) {
  try { m.apply(sandbox); }
  catch (error) { restore(); problems++; console.log(`NOT APPLIED ${m.name}: ${error.message}`); continue; }
  const r = runCheck(sandbox, m.run);
  restore();
  const caught = m.green ? r.status === 0 && r.output.includes(m.expect) : r.status !== 0 && r.output.includes(m.expect);
  if (caught) bit++; else problems++;
  console.log(`${caught ? 'BIT       ' : 'SURVIVED  '} ${m.name} -> ${m.run}${caught ? '' : ` (exit ${r.status}, expected "${m.expect}")`}`);
  if (!caught) failLines(r.output).slice(0, 4).forEach((l) => console.log(`    ${l.slice(0, 220)}`));
}

// 4. META (#97 «Страж»; shared: scripts/w1-harness/lib/remainder-meta.js, #139)
{
  const meta = remainderMeta(rdJson(sandbox, CONTRACT).trace, MUTATIONS);
  meta.missing.forEach((p) => console.log(`META FAIL list check ${p.check} (${p.set.slice(0, 60)}…) has no remainder probe in the harness (#97 п.2)`));
  problems += meta.missing.length;
  meta.bites.forEach((p) => console.log(`META SURVIVED ${p}`));
  problems += meta.bites.length;
  if (!meta.bites.length) console.log('META BIT   the probe check notices a list row without a probe and every list check whose remainder probes are removed');
  console.log(`META      ${meta.lists.length} list checks in the trace, each with a remainder probe: ${meta.missing.length ? 'NO' : 'yes'}`);
}

console.log(`\n${bit}/${MUTATIONS.length} mutations caught; ${problems} problem(s)`);
process.exitCode = problems ? 1 : 0;
