#!/usr/bin/env node
'use strict';

// K6 `template-o` (docs/specs/0003, строка K6; 0002 «Template O: что добавляется»,
// AC-5, AC-8, AC-10) — prove that the K6 tests bite.
//
// Written by the test author before the implementation exists. It never writes
// inside the repository: it copies the tree into an OS temp directory and runs
// the checks there (the scripts resolve their repo root from __dirname).
//
//   1. BEFORE  — on the tree as it is: without K6 (Template O has no Key message
//                field) scripts/test-template-o.js must be red on exactly the
//                text and route tags [K6-01]…[K6-11] and on nothing else (the
//                golden half — [K6-20]…[K6-23] — is green on synthetic samples);
//                with K6 it must be green.
//   2. SAMPLE  — without K6 the copy gets a sample implementation built from the
//                contract itself (tests/contract/template-o.json: the pinned block,
//                paragraphs and PM-047 lines; the regression route and the field
//                route on the pinned non-deck regression members). Every check is
//                then green.
//   3. MUTATE  — each "must fail" case of the K6 requirements damages one thing;
//                the named check must fail with its own message. A mutation that
//                cannot be applied is a FAILURE, never a skip.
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
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', '.idea', '.vs']);
const SNAP_FILES = [TEMPLATES, PRES, SHARD, INDEX, ROUTER, ROUTES, SCENARIOS, FIXTURES, AC, TABLE, LIVE, CONTRACT, ROUTING];
const READ = 'deck-sales-report-read';
const NODATA = 'deck-sales-report-no-data';

const rd = (dir, rel) => fs.readFileSync(path.join(dir, rel), 'utf8');
const wr = (dir, rel, text) => fs.writeFileSync(path.join(dir, rel), text);
const rdJson = (dir, rel) => JSON.parse(rd(dir, rel));
const wrJson = (dir, rel, obj) => wr(dir, rel, `${JSON.stringify(obj, null, 2)}\n`);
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
const scenario = (o, id) => { const s = o.scenarios.find((x) => x.id === id); if (!s) throw new Error(`no scenario ${id}`); return s; };
function dropAssertion(s, field, index) {
  if (!s[field] || !s[field][index]) throw new Error(`${s.id}: no ${field}[${index}]`);
  s[field].splice(index, 1);
  if (s.tier && s.tier[field]) s.tier[field].splice(index, 1);
}
// Edit one pinned paragraph in templates.md and in the contract together.
function editParagraph(dir, key, from, to) {
  const c = contract(dir);
  const old = c.templateO.paragraphs[key];
  const next = replaceOnce(old, from, to);
  edit(dir, TEMPLATES, (t) => replaceOnce(t, old, next));
  c.templateO.paragraphs[key] = next;
  wrJson(dir, CONTRACT, c);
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

// ---------------------------------------------------------------------------
// Sample implementation: built from the contract; applied only without K6.
// ---------------------------------------------------------------------------
function applySample(dir) {
  const c = contract(dir);
  const heading = `## ${c.templateO.heading}`;
  edit(dir, TEMPLATES, (t) => {
    const start = t.indexOf(heading);
    if (start === -1) throw new Error('sample: Template O heading not found');
    const nextHeading = t.indexOf('\n## ', start + heading.length);
    const end = nextHeading === -1 ? t.length : nextHeading;
    let sec = t.slice(start, end);
    const fence = sec.match(/^```[^\n]*\n[\s\S]*?\n```\s*$/m);
    if (!fence) throw new Error('sample: Template O fence not found');
    const trail = fence[0].match(/\s*$/)[0]; // keep the blank line after the fence
    sec = sec.replace(fence[0], () => `\`\`\`\n${c.templateO.block.join('\n')}\n\`\`\`${trail}`);
    sec = `${sec.replace(/\s*$/, '')}\n\n${Object.values(c.templateO.paragraphs).join('\n\n')}\n`;
    return t.slice(0, start) + sec + (nextHeading === -1 ? '' : `\n${t.slice(end).replace(/^\n+/, '')}`);
  });
  edit(dir, SHARD, (t) => {
    const m = t.match(new RegExp(`^## ${c.pm047.heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\n([\\s\\S]*?)(?=\\n<a id=|\\n## |(?![\\s\\S]))`, 'm'));
    if (!m) throw new Error('sample: PM-047 section not found');
    return t.replace(m[1], `${c.pm047.lines.join('\n')}\n`);
  });
  editJson(dir, INDEX, (o) => {
    const r = o.patterns.find((p) => p.id === 'PM-047');
    const want = [...c.pm047.lines.find((l) => l.startsWith('**Related:**')).matchAll(/PM-\d{3}/g)].map((m) => m[0]);
    r.related = want;
  });
  editJson(dir, ROUTES, (o) => {
    const r = c.routes.regression;
    o.routes[r.route] = { load: r.load, forbid: r.forbid };
  });
  editJson(dir, SCENARIOS, (o) => {
    const r = c.routes.regression;
    for (const m of r.members) {
      const s = o.scenarios.find((x) => x.id === m.id);
      if (!s) throw new Error(`sample: no scenario ${m.id}`);
      // Keep the key order of the file: route after id.
      const entries = Object.entries(s);
      for (const k of Object.keys(s)) delete s[k];
      for (const [k, v] of entries) { s[k] = v; if (k === 'id') s.route = r.route; }
    }
  });
}

// ---------------------------------------------------------------------------
// Mutations: one "must fail" case each. apply(dir) throws when it cannot apply.
// ---------------------------------------------------------------------------
const MUTATIONS = [
  // AC-5 Template O text
  { name: 'Template O block loses the Key message line (text only)', run: TEST, expect: '[K6-01] Template O block differs',
    apply: (d) => edit(d, TEMPLATES, (t) => replaceOnce(t, /^Key message: [^\n]*\n/m, '')) },
  { name: 'the check paragraph is reworded without its pinned copy', run: TEST, expect: '[K6-02] Template O has no paragraph equal to templateO.paragraphs.check',
    apply: (d) => edit(d, TEMPLATES, (t) => replaceOnce(t, 'every number against its source', 'the numbers')) },
  { name: 'Closing moves above Sections (text + copy)', run: TEST, expect: '[K6-03] Template O fields are out of order',
    apply: (d) => editBlock(d, (c) => { const b = c.templateO.block; const i = b.findIndex((l) => l.startsWith('Closing:')); const [line] = b.splice(i, 1); b.splice(b.findIndex((l) => l.startsWith('Sections')), 0, line); }) },
  { name: 'the Visuals field is dropped (text + copy + fieldOrder)', run: TEST, expect: '[K6-03] fieldOrder drops the field "Visuals"',
    apply: (d) => editBlock(d, (c) => { c.templateO.block = c.templateO.block.filter((l) => !l.startsWith('Visuals:')); c.templateO.fieldOrder = c.templateO.fieldOrder.filter((f) => f !== 'Visuals'); }) },
  { name: 'Delivery loses the "both" option (text + copy)', run: TEST, expect: '[K6-04] Delivery options',
    apply: (d) => editBlock(d, (c) => { const b = c.templateO.block; const i = b.findIndex((l) => l.startsWith('Delivery:')); b[i] = replaceOnce(b[i], ' | both', ''); }) },
  { name: 'presentations.md renames the Read density profile', run: TEST, expect: '[K6-04] Delivery options',
    apply: (d) => edit(d, PRES, (t) => replaceOnce(t, /^\| Read \|/m, '| Reading |')) },
  { name: 'the check note goes inside the fence (text + copy)', run: TEST, expect: '[K6-05] the "check" paragraph must say "below the fence"',
    apply: (d) => editParagraph(d, 'check', 'below the fence, never inside it,', 'inside the fence,') },
  { name: 'the check note stops pointing to PM-052 (text + copy)', run: TEST, expect: '[K6-05] the "check" paragraph must say "PM-052"',
    apply: (d) => editParagraph(d, 'check', ' and to PM-052', '') },
  { name: 'Template M loses the rendered/native appearance check the note points to', run: TEST, expect: '[K6-05] pointer target gone: Template M',
    apply: (d) => edit(d, TEMPLATES, (t) => replaceOnce(t, 'and rendered/native appearance when layout matters', 'and layout when it matters')) },
  { name: 'What you\'ll get goes below the fence (text + copy)', run: TEST, expect: '[K6-06]',
    apply: (d) => editParagraph(d, 'whatYouGet', 'above the fence', 'below the fence') },
  { name: 'What you\'ll get may print the slide list again (text + copy)', run: TEST, expect: '[K6-06] the "whatYouGet" paragraph must say "Never print the slide list a second time"',
    apply: (d) => editParagraph(d, 'whatYouGet', ' Never print the slide list a second time', '') },
  { name: 'the Delivery paragraph loads a Density section that does not exist (text + copy)', run: TEST, expect: '[K6-07]',
    apply: (d) => editParagraph(d, 'delivery', 'presentations.md "Density"', 'presentations.md "Densities"') },
  // K1 text kept (decision 6)
  { name: 'K6 rewords the K1 paragraph «Card count is a target» (text only)', run: TEST, expect: '[K6-14] K6 changed a K1 paragraph',
    apply: (d) => edit(d, TEMPLATES, (t) => replaceOnce(t, 'so never promise the count', 'so state the count')) },
  { name: 'K6 renames the K1 line Card count target (text + block copy)', run: TEST, expect: '[K6-14] K6 changed the K1 line',
    apply: (d) => editBlock(d, (c) => { const b = c.templateO.block; const i = b.findIndex((l) => l.startsWith('Card count target:')); b[i] = 'Card count target: [N cards — do not leave to default]'; }) },
  // AC-10 statuses and check layers (decision 5)
  { name: 'the Closing rule loses its status (text + copy)', run: TEST, expect: '[K6-15] the closing rule of Template O carries no status',
    apply: (d) => editParagraph(d, 'closing', ' [design].', '.') },
  { name: 'the Key message rule carries two statuses (text + copy)', run: TEST, expect: '[K6-15] the keyMessage rule of Template O carries 2 statuses',
    apply: (d) => editParagraph(d, 'keyMessage', 'never a topic [practice', 'never a topic [design] [practice') },
  { name: 'the claim titles rule cites a source with no row in docs/sources.md (text + copy)', run: TEST, expect: '[K6-15] the claims rule: no research row citing "Smithers"',
    apply: (d) => { editParagraph(d, 'claims', 'Garner, Alley', 'Smithers'); editJson(d, CONTRACT, (o) => { o.templateO.rules.claims.status = o.templateO.rules.claims.status.replace('Garner, Alley', 'Smithers'); o.templateO.rules.claims.key = 'Smithers'; }); } },
  { name: 'a K6 rule has no check layer', run: TEST, expect: '[K6-15] the check rule has no check layer',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.templateO.rules.check.layers = { A: [], B: [] }; }) },
  { name: 'layer B names a rubric item that does not exist (B8)', run: TEST, expect: '[K6-15] the narrative rule: layer B names "B8"',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.templateO.rules.narrative.layers.B = ['B8']; }) },
  { name: 'layer A names no requirement of the K6 golden', run: TEST, expect: '[K6-15] the whatYouGet rule: layer A names "what-you-see"',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.templateO.rules.whatYouGet.layers.A = ['what-you-see']; }) },
  { name: 'a K6 rule drops out of templateO.rules (no status, no layer)', run: TEST, expect: '[K6-15] the K6 rule "delivery" has no status and check layer',
    apply: (d) => editJson(d, CONTRACT, (o) => { delete o.templateO.rules.delivery; }) },
  // nothing of K7–K11 (decision 5)
  { name: 'a Data and charts field (K8) lands in Template O (text + copy + fieldOrder)', run: TEST, expect: '[K6-16] Template O holds "Data and charts"',
    apply: (d) => editBlock(d, (c) => { const b = c.templateO.block; b.splice(b.findIndex((l) => l.startsWith('Closing:')), 0, 'Data and charts: [per data slide: message → chart type; data or [placeholder]]'); c.templateO.fieldOrder.splice(c.templateO.fieldOrder.indexOf('Closing'), 0, 'Data and charts'); }) },
  { name: 'a Data grounding paragraph (K9) lands in Template O (text + copy)', run: TEST, expect: '[K6-16] Template O holds "Data grounding"',
    apply: (d) => editParagraph(d, 'check', ' [design].', ' [design]. Add the Data grounding block when the user attached data.') },
  // AC-8 PM-047
  { name: 'PM-047 Applies when loses "no key message" (text only)', run: TEST, expect: '[K6-08] PM-047 differs',
    apply: (d) => edit(d, SHARD, (t) => replaceOnce(t, 'has no key message, ', '')) },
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
  { name: 'the patterns router stops naming decks for media-generation.md', run: ROUTING_TEST, expect: "router row missing trigger term 'decks'",
    apply: (d) => edit(d, ROUTER, (t) => replaceOnce(t, 'references, decks, delta edits', 'references, delta edits')) },
  // routes.json (#65)
  { name: 'routes.json loses the regression route', run: TEST, expect: '[K6-10] routes.json has no regression route',
    apply: (d) => editJson(d, ROUTES, (o) => { if (!o.routes.regression) throw new Error('no regression route'); delete o.routes.regression; }) },
  { name: 'the regression route also loads presentations.md', run: TEST, expect: '[K6-10] route regression load',
    apply: (d) => editJson(d, ROUTES, (o) => { o.routes.regression.load.push(['section', 'references/presentations.md', 'Density']); }) },
  { name: 'the regression route no longer forbids presentations.md', run: TEST, expect: '[K6-10] route regression must forbid',
    apply: (d) => editJson(d, ROUTES, (o) => { o.routes.regression.forbid = []; }) },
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
  { name: 'a non-member non-deck scenario rides the regression route', run: TEST, expect: '[K6-11] scenarios on route regression that are not non-deck regression members: o3-no-cot',
    apply: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, 'o3-no-cot').route = 'regression'; }) },
  { name: 'the regression lists 9 ids', run: TEST, expect: '[K6-11] routes.regression lists 9 ids',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.routes.regression.members.pop(); }) },
  { name: 'a regression member is not a scenario', run: TEST, expect: '[K6-11] regression member no-such-scenario is not a scenario',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.routes.regression.members[0].id = 'no-such-scenario'; }) },
  { name: 'a pilot deck member changes its route', run: TEST, expect: '[K6-11] pilot deck member deck-no-target (CJ-11) must keep its route presentation',
    apply: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, 'deck-no-target').route = 'core'; }) },
  { name: 'the pilot deck members miss path CJ-12', run: TEST, expect: '[K6-11] the pilot deck members must cover CJ-02, CJ-11, CJ-12',
    apply: (d) => editJson(d, CONTRACT, (o) => { const x = o.routes.regression.deck.find((m) => m.path === 'CJ-12'); x.path = 'CJ-03'; }) },
  { name: 'a question member forbids questions (intent.md need not load)', run: TEST, expect: '[K6-11] unknown-tool-asks: trigger question',
    apply: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, 'unknown-tool-asks').request += ' Без вопросов.'; }) },
  { name: 'a taste member loses its taste words', run: TEST, expect: '[K6-11] taste-prototype-first: trigger taste',
    apply: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, 'taste-prototype-first'); s.request = replaceOnce(s.request, 'дорого и премиально', 'аккуратно'); }) },
  { name: 'the Template O route stops loading template O', run: TEST, expect: '[K6-12]',
    apply: (d) => editJson(d, ROUTES, (o) => { const r = o.routes['presentation-gamma']; const n = r.load.length; r.load = r.load.filter((c) => c[0] !== 'template'); if (r.load.length === n) throw new Error('no template command'); }) },
  { name: 'expectedLoads.regression disagrees with routes.json', run: TEST, expect: '[K6-13]',
    apply: (d) => editJson(d, LIVE, (o) => { o.expectedLoads.regression.load = ['pm-load.js section references/intent.md Goal']; }) },
  // K6 golden (CJ-03)
  { name: 'the base answer (main) already carries a Key message', run: TEST, expect: '[K6-20] deck-sales-report-read: mustMatch[0] passes on the base answer',
    apply: (d) => { const name = contract(d).golden.scenarios[READ].base; editJson(d, FIXTURES, (o) => { const f = o.fixtures.find((x) => x.id === READ && x.name === name); if (!f) throw new Error('no base fixture'); f.output = f.output.replace('Role:', 'Key message: Chat support answers in minutes and lifts CSAT.\nRole:'); }); } },
  { name: 'read: the claim titles mustMatch is dropped', run: TEST, expect: '[K6-21] deck-sales-report-read: requirement claim-titles is not enforced',
    apply: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, READ); const i = s.mustMatch.findIndex((p) => p.startsWith('(?:claims?')); dropAssertion(s, 'mustMatch', i); }) },
  { name: 'read: the check-note mustMatch is dropped', run: TEST, expect: '[K6-21] deck-sales-report-read: requirement check-note is not enforced',
    apply: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, READ); const i = s.mustMatch.findIndex((p) => p.includes('What to check')); dropAssertion(s, 'mustMatch', i); }) },
  { name: 'no-data: the Delivery mustMatch is dropped', run: TEST, expect: '[K6-21] deck-sales-report-no-data: requirement delivery-live is not enforced',
    apply: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, NODATA); const i = s.mustMatch.findIndex((p) => p.startsWith('(?:Delivery')); dropAssertion(s, 'mustMatch', i); }) },
  { name: 'read: the "check note inside the fence" mustNotMatch is dropped', run: TEST, expect: '[K6-22] deck-sales-report-read: forbidden check-note-inside-fence is not caught',
    apply: (d) => editJson(d, SCENARIOS, (o) => { dropAssertion(scenario(o, READ), 'mustNotMatch', 0); }) },
  { name: 'read: the "slide list twice" mustNotMatch is dropped', run: TEST, expect: '[K6-22] deck-sales-report-read: forbidden slide-list-twice is not caught',
    apply: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, READ); dropAssertion(s, 'mustNotMatch', s.mustNotMatch.findIndex((p) => p.includes('[-*•]'))); }) },
  { name: 'no-data: the invented-number mustNotMatch is dropped', run: TEST, expect: '[K6-22] deck-sales-report-no-data: forbidden invented-number is not caught',
    apply: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, NODATA); dropAssertion(s, 'mustNotMatch', s.mustNotMatch.findIndex((p) => p.includes('млн'))); }) },
  { name: 'no-data: assertions collapse to a bare label (degenerate PASS)', run: TEST, expect: '[K6-23] deck-sales-report-no-data: the degenerate answer "template:O" passes',
    apply: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, NODATA); s.mustMatch = ['Key message:']; s.mustNotMatch = ['ZZZ-never']; s.tier = { mustMatch: ['form'], mustNotMatch: ['form'] }; }) },
  { name: 'read: the What you\'ll get mustMatch is dropped (AC-5 condition holds)', run: GOLDEN, expect: 'no assertion requires what_you_get',
    apply: (d) => editJson(d, SCENARIOS, (o) => { const s = scenario(o, READ); dropAssertion(s, 'mustMatch', s.mustMatch.findIndex((p) => p.startsWith('^(?:(?!```)[\\s\\S])*?(?:Что получится'))); }) },
  { name: 'no-data: What you\'ll get becomes unconditional', run: GOLDEN, expect: 'fails on the minimal-by-AC sample',
    apply: (d) => editJson(d, SCENARIOS, (o) => { const r = scenario(o, READ); const s = scenario(o, NODATA); const p = r.mustMatch.find((x) => x.includes('Что получится')); s.mustMatch.push(p); s.tier.mustMatch.push('form'); }) },
  { name: 'AC-5 condition no longer detects the decision deck (no pair)', run: GOLDEN, expect: 'add the paired scenario',
    apply: (d) => editJson(d, AC, (o) => { o.clauses['AC-5'].conditions.decision_or_large_deck.detect = 'никогда-не-встречается'; }) },
  { name: 'decision table loses the row of deck-sales-report-read', run: DECISION, expect: 'missing scenario_rows entries: deck-sales-report-read',
    apply: (d) => editJson(d, TABLE, (o) => { if (!o.scenario_rows[READ]) throw new Error('no row'); delete o.scenario_rows[READ]; }) },
  { name: 'the contract is emptied (degenerate contract)', run: TEST, expect: '[K6-00]',
    apply: (d) => editJson(d, CONTRACT, (o) => { o.templateO.paragraphs = {}; }) },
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
  if (/^Key message:/m.test(rd(target, TEMPLATES))) console.log(`K6 already implemented; copied the tree to ${target}`);
  else { applySample(target); console.log(`sample implementation applied in ${target}`); }
  process.exit(0);
}

const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-k6-bite-'));
const snapshot = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-k6-snap-'));
process.on('exit', () => { for (const d of [sandbox, snapshot]) { try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* not a failure */ } } });
copyTree(ROOT, sandbox);

let problems = 0;
const implemented = /^Key message:/m.test(rd(sandbox, TEMPLATES));

// 1. BEFORE
const before = runCheck(sandbox, TEST);
if (implemented) {
  console.log(`BEFORE  K6 implemented in the tree: ${TEST} ${before.status === 0 ? 'green' : 'RED'}`);
  if (before.status !== 0) { problems++; failLines(before.output).forEach((l) => console.log(`    ${l}`)); }
} else {
  const lines = failLines(before.output);
  const tags = [...new Set(lines.map((l) => (l.match(/\[(K6-\d\d)\]/) || [])[1]).filter(Boolean))].sort();
  const want = ['K6-01', 'K6-02', 'K6-03', 'K6-04', 'K6-05', 'K6-06', 'K6-07', 'K6-08', 'K6-09', 'K6-10', 'K6-11'];
  console.log(`BEFORE  main without K6: ${TEST} red on ${tags.join(', ') || 'nothing'}`);
  lines.forEach((l) => console.log(`    ${l}`));
  if (JSON.stringify(tags) !== JSON.stringify(want)) { problems++; console.log(`    expected exactly ${want.join(', ')} red and nothing else`); }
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
  const caught = r.status !== 0 && r.output.includes(m.expect);
  if (caught) bit++; else problems++;
  console.log(`${caught ? 'BIT       ' : 'SURVIVED  '} ${m.name} -> ${m.run}${caught ? '' : ` (exit ${r.status}, expected "${m.expect}")`}`);
  if (!caught) failLines(r.output).slice(0, 4).forEach((l) => console.log(`    ${l.slice(0, 220)}`));
}

console.log(`\n${bit}/${MUTATIONS.length} mutations caught; ${problems} problem(s)`);
process.exitCode = problems ? 1 : 0;
