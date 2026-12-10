#!/usr/bin/env node
'use strict';

// K6 template-o (docs/specs/0003, таблица «Нарезка», строка K6; 0002 «Template O:
// что добавляется», AC-5, AC-8, AC-10; разбор класса #97–#101). Offline; no model calls.
//
// Contract: tests/contract/template-o.json. Every check is closed on a set, not on
// a list (#97): the set of each check and the fate of an element it does not
// recognise are the contract's trace rows. Every failure carries its tag:
//   [K6-00] the contract is not degenerate, every field the test reads is there in its shape
//           (the test stops right after K6-00); every tag below has a full trace row whose
//           kind is the kind of the check in this code (KINDS)
//   [K6-01] Template O fenced block = the pinned block, line for line
//   [K6-02] every pinned paragraph (rule or pointer) stands as a paragraph of Template O
//   [K6-03] the fields of the block = fieldOrder (no field outside it), in that order; existing fields kept
//   [K6-04] Delivery options = the Density profiles of references/presentations.md (set equality)
//   [K6-05] the check note: below the fence, never inside, points to Template M and PM-052 (targets exist)
//           and once to the K1 paragraph «Card count is a target» without restating it
//   [K6-06] the What you'll get line: above the fence, a pointer to Sections, no second slide list
//   [K6-07] every presentations.md section a Template O paragraph loads exists
//   [K6-08] PM-047 section = the pinned lines (AC-8)
//   [K6-09] PM-047 invariants: symptoms in Applies when, repair starts with the deck template and refers to PM-015/PM-048/PM-066
//   [K6-10] routes.json: the regression route («SKILL.md + intent.md») = the pinned load and forbid;
//           its intent.md section opens with the skill's loader
//   [K6-11] the regression of the wave = the 10 pinned ids: 3 pilot deck scenarios on their own routes,
//           7 non-deck members on route regression, each with positive evidence of its trigger (#101);
//           the evidence refuses a scenario that asks nothing (negative control); every member carries a tier (#109)
//   [K6-12] the Template O route loads template O
//   [K6-13] expectedLoads.regression of tests/contract/live-harness.json = routes.json regression,
//           and every non-deck member builds (scripts/live/lib.js buildTask) with exactly that row
//   [K6-14] K6 leaves the K1 text of Template O as it is
//   [K6-15] AC-10: rules ∪ pointers = paragraphs; every rule carries exactly one status (the shared
//           parser of PRS-19, scripts/lib/rule-status.js) and check layers that exist; layers B ∪ S
//           = the rubric gates of the rule's layer-A requirements (the item that judges the rule)
//   [K6-16] fragments of K7–K11 in Template O (explanation only; the guard is K6-17)
//   [K6-17] Template O is a closed composition: heading, intro, block, K1 paragraphs, pinned paragraphs; nothing else
//   [K6-18] a pointer is a pointer: no status, names the owner section, does not restate the rule it points to
//   [K6-20] requirements = mustMatch of the scenario (set equality); new fails on the base answer, kept passes; tier pinned;
//           the base is the main answer source: live when there is one (scenarios with a synthetic base = openLiveBaseFor);
//           no passing source: live sample → every requirement meaning except evidence: request; kept on a synthetic
//           base only meaning;
//           a meaning requirement names its rubric gate and what it leaves unrecognised (#103); without a gate
//           only when the closed list noGateFor names (scenario, requirement, decision) — K7 round 4
//   [K6-21] each requirement is enforced: its mustMatch and the scenario fail on the minimal sample without it
//   [K6-22] forbidden = mustNotMatch of the scenario (set equality); every mustNotMatch is meaning with a rubric gate;
//           every variant (pairwise distinct, ≥ 4) of each forbidden family fails its assertion and the scenario;
//           the passes controls pass
//   [K6-23] a degenerate answer never passes (empty, empty fence, Template O pasted as is)
//   [K6-24] the closed form above the fence (#102): its note labels = the backticked labels of SKILL.md
//           (set equality, in-fence labels with their evidence); it accepts every label line and refuses
//           the rejects; it passes every passing sample of the scenarios on the same route and of the owners
//   [K6-26] the rewritten assertions of the regression (#109, #110): every family of a «fails» case, built
//           over the formatting axes, fails its assertion and the scenario; every «passes» control passes
//   [K6-27] the shared check list (#106): the items of the Layout defaults check list of
//           references/presentations.md = the pinned shared items (set equality), and each of them
//           stands in the Template O check note, which is its superset for Gamma
//   [K6-28] the place of ⚙️ Recommended setup (#160): on every passing sample with a fence of the
//           deck-gamma-* scenarios (setupPlace) the line stands below the last fence and under the 🎯 Target line;
//           on every passing sample with a fence of the deck-* scenarios (assumedPlace) each Assumed* line
//           stands below the last fence, but for the closed list assumedPlace.except (no stale entry)
//
// Scenario schema, regex semantics and route shape are not restated here: they
// come from scripts/golden-assertions.js and scripts/live/lib.js. Rules by the
// deck- prefix stay in scripts/test-golden-regex.js, and so does the check of the
// scenario rubric items for every piece (S4, docs/PROCESS.md раздел 8): the pinned
// copy with checked_on (0003 п.11) and badSamples (#108) under golden.scenarios.<id>
// of this contract, rule_clauses (0003 п.12) in tests/golden/scenarios.json.

const fs = require('fs');
const path = require('path');
const { evaluateScenario, goldenVerdict, validateScenarios } = require('./golden-assertions');
const { loadRoutes, buildTask } = require('./live/lib');
const { statusTags, methodRuleRows } = require('./lib/rule-status');

const ROOT = path.resolve(__dirname, '..');
const SKILL = 'plugins/prompt-master/skills/prompt-master';
const TEMPLATES = `${SKILL}/references/templates.md`;
const PRESENTATIONS = `${SKILL}/references/presentations.md`;
const PATTERN_INDEX = `${SKILL}/references/patterns/index.json`;
const INTENT = `${SKILL}/references/intent.md`;
const SECTIONS_MAP = 'tests/contract/presentations-sections.json';
const RUBRIC = 'tests/skill-evals/review-rubric.json';
const SOURCES = 'docs/sources.md';
const TABLE = 'tests/contract/decision-table.json';
const CONTRACT = 'tests/contract/template-o.json';
// The kind of each check is a property of this code, not of the contract: the trace row must
// say the same (a list check needs a remainder probe in the harness, #97 п.2; ревью r2 мелочь 6).
const KINDS = {
  'K6-00': 'meta', 'K6-01': 'pinned', 'K6-02': 'pinned', 'K6-03': 'list', 'K6-04': 'list', 'K6-05': 'positive',
  'K6-06': 'positive', 'K6-07': 'list', 'K6-08': 'pinned', 'K6-09': 'positive', 'K6-10': 'list', 'K6-11': 'list',
  'K6-12': 'positive', 'K6-13': 'list', 'K6-14': 'pinned', 'K6-15': 'list', 'K6-16': 'meaning', 'K6-17': 'list',
  'K6-18': 'positive', 'K6-20': 'list', 'K6-21': 'positive', 'K6-22': 'list', 'K6-23': 'positive', 'K6-24': 'list',
  'K6-26': 'positive', 'K6-27': 'list', 'K6-28': 'form',
};
const TAGS = Object.keys(KINDS);
const TRACE_KINDS = ['list', 'pinned', 'positive', 'form', 'meaning', 'meta'];
// Evidence (2) of a question trigger (#101): every question mark becomes a full stop. A constant
// of the code, not a contract field: a field can be widened to «any character» and the evidence
// turns vacuous (ревью r2 мелочь 5); the negative control is a scenario that asks nothing.
const QUESTION_MARK = /[?？]/g;
// Negative controls: scenarios that ask nothing. o3-no-cot (decisions-3) holds only mustNotMatch, so
// a widened mark that empties the text does not reach it; video-assumed-settings holds a mustMatch
// and catches exactly that widening.
const NO_QUESTION_CONTROLS = ['o3-no-cot', 'video-assumed-settings'];

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n?/g, '\n');
const readJson = (rel) => JSON.parse(read(rel));
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const own = (o, k) => o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);

const problems = [];
const fail = (tag, msg) => problems.push(`[${tag}] ${msg}`);
function finish() {
  if (problems.length) {
    for (const p of problems) console.error(`FAIL ${p}`);
    console.error(`\n${problems.length} K6 template-o problem(s)`);
    process.exit(1);
  }
  console.log('OK: K6 template-o contracts hold (Template O text, PM-047, regression route, K6 golden)');
  process.exit(0);
}

function section(text, heading, level = 2) {
  const m = text.match(new RegExp(`^${'#'.repeat(level)} ${esc(heading)}\\s*$`, 'm'));
  if (!m) return null;
  const tail = text.slice(m.index + m[0].length);
  const next = tail.match(new RegExp(`^#{1,${level}}\\s+`, 'm'));
  return text.slice(m.index, m.index + m[0].length + (next ? next.index : tail.length));
}
const FENCE = /^```[^\n]*\n([\s\S]*?)\n```[ \t]*$/m;
function firstFence(sectionText) {
  const m = sectionText.match(FENCE);
  return m ? m[1].split('\n') : null;
}
const paragraphsOf = (text) => text.split(/\n[ \t]*\n/).map((p) => p.trim()).filter(Boolean);
const loadLabel = (cmd) => ['pm-load.js', ...cmd.map((a) => (/[\s"]/.test(a) ? JSON.stringify(a) : a))].join(' ');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const loads = (text) => [...String(text).matchAll(/presentations\.md \\?"([^"\\]+)\\?"/g)].map((m) => m[1]);

let contract;
try { contract = readJson(CONTRACT); } catch (e) { fail('K6-00', `${CONTRACT} is not readable JSON: ${e.message}`); finish(); }

// ------------------------------------------------------------------ [K6-00]
// Every field the test reads is checked here; on any problem the test stops
// (a check over a missing field must not throw or read as green, мелочь 12).
const to = contract.templateO || {};
const inv = to.invariants || {};
const pm = contract.pm047 || {};
const rt = (contract.routes || {}).regression || {};
const golden = (contract.golden || {}).scenarios || {};
const paras = to.paragraphs || {};
const rules = to.rules || {};
const pointers = to.pointers || {};
const keys = (o) => Object.keys(o || {}).filter((k) => !k.startsWith('_'));
const ruleKeys = keys(rules);
const pointerKeys = keys(pointers);
const keep = to.keepK1 || {};
try {
  const need = (cond, msg) => { if (!cond) fail('K6-00', msg); };
  const str = (v) => typeof v === 'string' && v.trim().length > 0;
  const arr = (v, n = 1) => Array.isArray(v) && v.length >= n;
  const obj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const strs = (v, n = 1) => arr(v, n) && v.every(str);
  const objs = (v, n = 1) => arr(v, n) && v.every(obj);
  const layersOk = (l) => obj(l) && ['A', 'B', 'S'].every((k) => l[k] === undefined || (Array.isArray(l[k]) && l[k].every(str)));
  need(str(to.heading), 'templateO.heading');
  need(str(to.intro), 'templateO.intro must pin the intro paragraph of Template O (closed composition, #100)');
  need(strs(to.block, 10), 'templateO.block must list the pinned Template O block lines (strings)');
  need(strs(to.fieldOrder, 10), 'templateO.fieldOrder must list the fields (strings)');
  need(keys(paras).length >= 6, 'templateO.paragraphs must hold the pinned K6 paragraphs');
  for (const k of keys(paras)) need(str(paras[k]) && paras[k].length >= 40, `templateO.paragraphs.${k} must hold the pinned paragraph`);
  need(ruleKeys.length > 0, 'templateO.rules must give every K6 rule its status and check layer (AC-10)');
  for (const k of ruleKeys) need(obj(rules[k]) && str(rules[k].status) && layersOk(rules[k].layers), `templateO.rules.${k} needs status and layers { A, B, S: [strings] }`);
  for (const k of pointerKeys) need(obj(pointers[k]) && str(pointers[k].target) && strs(pointers[k].owns) && layersOk(pointers[k].layers), `templateO.pointers.${k} needs target, owns and layers { A, B, S: [strings] }`);
  need(str(keep.line) && strs(keep.paragraphs), 'templateO.keepK1 must pin the K1 line and paragraphs (strings)');
  need(strs((to.noLeak || {}).fragments), 'templateO.noLeak must list the K7–K11 fragments (strings)');
  need(str(inv.deliveryField) && str(inv.densitySection), 'templateO.invariants needs deliveryField and densitySection');
  for (const k of ['check', 'whatYouGet']) need(obj(inv[k]) && str(inv[k].paragraph) && strs(inv[k].must), `templateO.invariants.${k} needs paragraph and must`);
  const k1 = obj(inv.check) && obj(inv.check.k1Ref) ? inv.check.k1Ref : {};
  need(str(k1.label) && str(k1.text) && strs(k1.owns), 'templateO.invariants.check.k1Ref needs label, text and owns');
  const sl = obj(inv.check) && obj(inv.check.sharedList) ? inv.check.sharedList : {};
  need(str(sl.section) && str(sl.lead) && objs(sl.items) && sl.items.every((x) => str(x.layoutDefaults) && str(x.templateO)), 'templateO.invariants.check.sharedList needs section, lead and items [{ layoutDefaults, templateO }] (#106)');
  need(objs(inv.sectionRefs) && inv.sectionRefs.every((r) => str(r.paragraph) && str(r.heading)), 'templateO.invariants.sectionRefs must list { paragraph, heading }');
  const ptr = inv.pointers || {};
  need(ptr.templateM && str(ptr.templateM.heading) && str(ptr.templateM.must) && str(ptr.pattern), 'templateO.invariants.pointers needs templateM.heading, templateM.must and pattern');
  need(str(pm.file) && str(pm.heading) && strs(pm.lines, 5), 'pm047 needs file, heading and the pinned lines');
  const pinv = pm.invariants || {};
  need(strs(pinv.appliesWhen) && str(pinv.repairStarts) && strs(pinv.repairRefs) && strs(pinv.repairMust), 'pm047.invariants needs appliesWhen, repairStarts, repairRefs, repairMust');
  need(str(rt.route) && Number.isInteger(rt.size) && objs(rt.members) && objs(rt.deck) && arr(rt.load) && rt.load.every((c) => strs(c)) && Array.isArray(rt.forbid) && rt.forbid.every((c) => strs(c)) && str(rt.noQuestions), 'routes.regression needs route, size, deck and members (objects), load and forbid (loader commands) and noQuestions');
  if (objs(rt.members)) for (const m of rt.members) need(str(m.id) && str(m.trigger), `routes.regression.members: every member needs id and trigger, got ${JSON.stringify(m).slice(0, 60)}`);
  if (objs(rt.deck)) for (const d of rt.deck) need(str(d.id) && str(d.route) && str(d.path), `routes.regression.deck: every member needs id, route and path, got ${JSON.stringify(d).slice(0, 60)}`);
  need(objs(rt.cases), 'routes.regression.cases must list the rewritten regression assertions (#109, #110) as objects');
  if (objs(rt.cases)) {
    for (const k of rt.cases) {
      need(str(k.id) && str(k.sample) && objs(k.fails) && objs(k.passes), `routes.regression.cases: every case needs id, sample, fails and passes (objects), got ${JSON.stringify(k).slice(0, 60)}`);
      if (objs(k.fails)) for (const b of k.fails) need(str(b.id) && str(b.kind) && str(b.assert) && Number.isInteger(b.index) && obj(b.axes), `routes.regression.cases ${k.id}: every fails family needs id, kind, assert, index and axes`);
      if (objs(k.passes)) for (const p of k.passes) need(str(p.id), `routes.regression.cases ${k.id}: every passes control needs an id`);
    }
  }
  const tO = (contract.routes || {}).templateO || {};
  need(str(tO.route) && strs(tO.command), 'routes.templateO needs route and command');
  need(keys(golden).length >= 2, 'golden.scenarios must list the K6 scenarios (CJ-03: read and no-data)');
  for (const [id, g] of Object.entries(golden)) {
    if (!obj(g)) { need(false, `golden.scenarios.${id} must be an object`); continue; }
    need(str(g.base) && objs(g.requirements) && objs(g.forbidden) && strs(g.degenerate.filter((d) => d !== '')) && Array.isArray(g.degenerate) && objs(g.passes), `golden.scenarios.${id} needs base, requirements, forbidden, passes (non-empty, ревью r2 мелочь 6) and degenerate`);
    if (objs(g.requirements)) for (const r of g.requirements) need(str(r.id) && Number.isInteger(r.mustMatch) && str(r.tier), `golden.scenarios.${id}: every requirement needs id, mustMatch (index) and tier (the mark is K6-20's), got ${JSON.stringify(r).slice(0, 60)}`);
    if (objs(g.forbidden)) for (const b of g.forbidden) need(str(b.id) && str(b.kind) && str(b.assert) && Number.isInteger(b.index) && obj(b.axes), `golden.scenarios.${id}: every forbidden case needs id, kind, assert, index and axes, got ${JSON.stringify(b).slice(0, 60)}`);
  }
  const af = (contract.golden || {}).aboveFence;
  need(obj(af) && str(af.source) && strs(af.labels) && obj(af.inFence) && Object.values(af.inFence).every(str) && strs(af.owners) && str(af.whatYouGetLine) && strs(af.rejects), 'golden.aboveFence needs source, labels, inFence (label: evidence), owners, whatYouGetLine and rejects (#102)');
  need(obj(af) && obj(af.setupPlace) && str(af.setupPlace.scenarios) && str(af.setupPlace.line) && str(af.setupPlace.after), 'golden.aboveFence.setupPlace needs scenarios (id prefix), line and after (#160)');
  need(obj(af) && obj(af.assumedPlace) && str(af.assumedPlace.scenarios) && str(af.assumedPlace.prefix) && Array.isArray(af.assumedPlace.except) && af.assumedPlace.except.every((e) => obj(e) && str(e.id) && str(e.name) && str(e.why)), 'golden.aboveFence.assumedPlace needs scenarios (id prefix), prefix and except (a list of { id, name, why }) (#160)');
  need(str(contract.openLiveBase) && /живая база/.test(contract.openLiveBase), 'openLiveBase must hold the line «Открыто: живая база» with its condition of removal (0003 п.8, #103)');
  need(Array.isArray(contract.openLiveBaseFor) && contract.openLiveBaseFor.every(str), 'openLiveBaseFor must list the K6 scenarios whose base is still synthetic (strings; may be empty)');
  need(Array.isArray(contract.noGateFor) && contract.noGateFor.every((e) => obj(e) && str(e.scenario) && str(e.requirement) && str(e.decision) && /\b20\d\d-\d\d-\d\d\b/.test(e.decision) && Object.keys(e).length === 3), 'noGateFor must list { scenario, requirement, decision } — the decision names its date (YYYY-MM-DD); may be empty (K7 round 4)');
  // #97 п.1: every check has a trace row with its set and the fate of the unrecognised.
  const trace = Array.isArray(contract.trace) ? contract.trace : [];
  need(trace.length > 0, 'trace must list every check with its set and the fate of an unrecognised element (#97 п.1)');
  trace.forEach((row, i) => {
    if (!obj(row)) { need(false, `trace[${i}] must be an object { check, kind, set, unrecognized }, got ${JSON.stringify(row)}`); return; }
    need(TAGS.includes(row.check), `trace row names an unknown check ${JSON.stringify(row.check)}`);
    need(TRACE_KINDS.includes(row.kind), `trace ${row.check}: kind must be one of ${TRACE_KINDS.join(', ')}`);
    if (TAGS.includes(row.check) && row.kind !== KINDS[row.check]) need(false, `trace ${row.check}: kind ${JSON.stringify(row.kind)}, but the check in the code is ${KINDS[row.check]} (KINDS)`);
    need(str(row.set), `trace ${row.check}: the set the check runs over is empty`);
    need(str(row.unrecognized), `trace ${row.check}: the fate of an unrecognised element is empty`);
  });
  for (const tag of TAGS) need(trace.some((r) => obj(r) && r.check === tag), `trace has no row for ${tag}`);
} catch (e) {
  fail('K6-00', `the contract could not be read in its shape: ${e && e.message}`);
}
if (problems.length) finish();

try {
  // ---------------------------------------------------------- Template O text
  const map = readJson(SECTIONS_MAP);
  const statuses = map.statuses;
  const templates = read(TEMPLATES);
  const pres = read(PRESENTATIONS);
  const tO = section(templates, to.heading);
  const block = tO ? firstFence(tO) : null;
  const own2 = tO ? paragraphsOf(tO.replace(FENCE, '')) : [];
  const allParaKeys = keys(paras);
  if (!tO) fail('K6-01', `templates.md has no section "## ${to.heading}"`);
  else {
    if (!block) fail('K6-01', 'Template O has no fenced block');
    else if (!same(block, to.block)) {
      const i = to.block.findIndex((l, k) => block[k] !== l);
      const at = i === -1 ? to.block.length : i;
      fail('K6-01', `Template O block differs from ${CONTRACT} at line ${at + 1}: got ${JSON.stringify(block[at])}, pinned ${JSON.stringify(to.block[at])}`);
    }
    for (const key of allParaKeys) if (!own2.includes(paras[key].trim())) fail('K6-02', `Template O has no paragraph equal to templateO.paragraphs.${key}: ${JSON.stringify(paras[key].slice(0, 70))}…`);

    // [K6-17] closed composition: every paragraph is exactly one pinned element; the remainder is empty.
    {
      const pinned = [`## ${to.heading}`, to.intro, ...keep.paragraphs, ...allParaKeys.map((k) => paras[k])].map((p) => p.trim());
      const left = [...pinned];
      for (const p of own2) {
        const i = left.indexOf(p);
        if (i !== -1) { left.splice(i, 1); continue; }
        const st = statusTags(p, statuses);
        const why = st.length ? `carries ${st.join(' ')} but is not a rule of the contract` : 'carries no status and is not a pointer of the contract';
        fail('K6-17', `Template O holds a paragraph outside ${CONTRACT} (${why}): ${JSON.stringify(p.slice(0, 90))}${p.length > 90 ? '…' : ''}`);
      }
      if (!own2.includes(to.intro.trim())) fail('K6-17', `the intro paragraph of Template O differs from templateO.intro`);
    }

    // [K6-03] the fields of the block = fieldOrder, in order.
    if (block) {
      const fieldOf = (l) => (l.match(/^([A-Z][^:(\[]*?)\s*(?::|\()/) || [])[1];
      const fields = block.filter((l) => /^\S/.test(l)).map(fieldOf);
      block.filter((l) => /^\S/.test(l)).forEach((l, i) => { if (!fields[i]) fail('K6-03', `Template O block line is not a field: ${JSON.stringify(l)}`); });
      for (const f of fields.filter(Boolean)) if (!to.fieldOrder.includes(f)) fail('K6-03', `Template O block has the field "${f}", which fieldOrder does not list`);
      const pos = to.fieldOrder.map((f) => fields.indexOf(f));
      to.fieldOrder.forEach((f, i) => { if (pos[i] === -1) fail('K6-03', `Template O block has no field "${f}"`); });
      for (const f of ['Role', 'Audience', 'Goal / outcome', 'Sections', 'Tone', 'Text density', 'Visuals', 'Exclusions', 'Language', 'Data', 'Key message', 'Delivery', 'Narrative', 'Closing']) {
        if (!to.fieldOrder.includes(f)) fail('K6-03', `fieldOrder drops the field "${f}" (0002: existing fields stay; K6 adds Key message, Delivery, Narrative, Closing)`);
      }
      const present = pos.filter((p) => p !== -1);
      if (present.some((p, i) => i && p < present[i - 1])) fail('K6-03', `Template O fields are out of order: ${to.fieldOrder.join(' < ')}`);
    }

    // [K6-04] Delivery options = Density profiles.
    const density = section(pres, inv.densitySection);
    const deliveryLine = (block || []).find((l) => l.startsWith(`${inv.deliveryField}:`));
    if (!density) fail('K6-04', `presentations.md has no "## ${inv.densitySection}" section`);
    else if (!deliveryLine) fail('K6-04', 'Template O block has no Delivery line');
    else {
      const profiles = density.split('\n').filter((l) => /^\|/.test(l) && !/^\|\s*-/.test(l)).slice(1).map((l) => l.split('|')[1].trim().toLowerCase()).filter(Boolean).sort();
      const inner = (deliveryLine.match(/\[([^\]]*)\]/) || [])[1] || '';
      const options = inner.split(/\s[—–-]\s/)[0].split('|').map((o) => o.trim().split(/\s+/)[0].toLowerCase()).filter(Boolean).sort();
      if (!profiles.length) fail('K6-04', 'the Density table of presentations.md lists no profile');
      else if (!same(options, profiles)) fail('K6-04', `Delivery options ${JSON.stringify(options)} differ from the Density profiles ${JSON.stringify(profiles)} of presentations.md`);
    }

    // [K6-05] / [K6-06] paragraph invariants, read from templates.md (the paragraph that starts like the pinned one).
    const paraIn = (key) => {
      const pinned = paras[key];
      if (typeof pinned !== 'string') return null;
      const lead = pinned.slice(0, pinned.indexOf(':**') + 3);
      return own2.find((p) => lead.length > 3 && p.startsWith(lead)) || null;
    };
    for (const [tag, spec] of [['K6-05', inv.check], ['K6-06', inv.whatYouGet]]) {
      const p = paraIn(spec.paragraph);
      if (!p) { fail(tag, `Template O has no "${spec.paragraph}" paragraph`); continue; }
      for (const must of spec.must) if (!p.includes(must)) fail(tag, `the "${spec.paragraph}" paragraph must say "${must}"`);
    }
    {
      const p = paraIn(inv.check.paragraph) || '';
      if (/\binside (?:the )?(?:fence|prompt)\b/i.test(p.replace(/never inside it|puts these checks inside the prompt/g, ''))) fail('K6-05', 'the check note is sent inside the fence');
      const k1 = inv.check.k1Ref;
      const n = p.split(k1.text).length - 1;
      if (n !== 1) fail('K6-05', `the check note must point once to the K1 paragraph with ${JSON.stringify(k1.text)}, found ${n}`);
      if (!own2.some((q) => q.startsWith(`**${k1.label}:**`))) fail('K6-05', `the K1 paragraph "${k1.label}" the check note points to is gone from Template O`);
      for (const f of k1.owns) if (p.toLowerCase().includes(f.toLowerCase())) fail('K6-05', `the check note restates the K1 rule ("${f}") instead of pointing to "${k1.label}"`);
      const tm = section(templates, inv.pointers.templateM.heading);
      if (!tm || !tm.includes(inv.pointers.templateM.must)) fail('K6-05', `pointer target gone: Template M must hold "${inv.pointers.templateM.must}"`);
      const idx = readJson(PATTERN_INDEX).patterns.find((r) => r.id === inv.pointers.pattern);
      if (!idx || idx.status !== 'active') fail('K6-05', `pointer target gone: ${inv.pointers.pattern} is not an active pattern`);
    }
    // [K6-27] the shared check list (#106): Layout defaults (every deck route) lists the common
    // checks; the Template O check note (Gamma routes) holds each of them and more.
    {
      const sl = inv.check.sharedList;
      const ld = section(pres, sl.section);
      const para = ld ? paragraphsOf(ld).find((q) => q.includes(sl.lead)) : null;
      if (!ld) fail('K6-27', `presentations.md has no "## ${sl.section}" section`);
      else if (!para) fail('K6-27', `"## ${sl.section}" has no paragraph with the check list lead ${JSON.stringify(sl.lead)}`);
      else {
        const body = para.slice(para.indexOf(sl.lead) + sl.lead.length).replace(/\s*(?:\[[a-z]+(?::[^\]]*)?\]\s*)*\.\s*$/, '');
        const items = [];
        let depth = 0;
        let cur = '';
        for (const ch of body) {
          if (ch === '(' || ch === '[') depth++;
          if (ch === ')' || ch === ']') depth--;
          if (ch === ',' && depth === 0) { items.push(cur); cur = ''; } else cur += ch;
        }
        items.push(cur);
        const got = items.map((x) => x.trim().replace(/^and\s+/, '')).filter(Boolean);
        const pinned = sl.items.map((x) => x.layoutDefaults);
        for (const g of got) if (!pinned.includes(g)) fail('K6-27', `Layout defaults lists the check ${JSON.stringify(g)} outside the shared list of ${CONTRACT}: a common check needs its place in the Template O check note too`);
        for (const w of pinned) if (!got.includes(w)) fail('K6-27', `the shared check ${JSON.stringify(w)} is missing from the Layout defaults check list`);
      }
      const note = paraIn(inv.check.paragraph) || '';
      for (const x of sl.items) if (!note.includes(x.templateO)) fail('K6-27', `the Template O check note lacks the shared check ${JSON.stringify(x.templateO)} (Layout defaults: ${JSON.stringify(x.layoutDefaults)})`);
    }
    if (/below the fence/i.test(paraIn(inv.whatYouGet.paragraph) || '')) fail('K6-06', 'the What you\'ll get line is sent below the fence');

    // [K6-07] every presentations.md section a paragraph of Template O loads exists (all paragraphs, not the list).
    for (const ref of inv.sectionRefs) {
      if (!section(pres, ref.heading)) fail('K6-07', `presentations.md has no "## ${ref.heading}" section`);
      if (!loads(paraIn(ref.paragraph) || '').includes(ref.heading)) fail('K6-07', `the ${ref.paragraph} paragraph does not name the "${ref.heading}" section`);
    }
    for (const p of own2) for (const h of loads(p)) if (!section(pres, h)) fail('K6-07', `a Template O paragraph loads "${h}", not a section of presentations.md: ${JSON.stringify(p.slice(0, 60))}…`);

    // [K6-14] the K1 text stays as it is.
    if (block && !block.includes(keep.line)) fail('K6-14', `K6 changed the K1 line of the Template O block: ${JSON.stringify(keep.line)} is gone`);
    for (const p of keep.paragraphs) if (!own2.includes(p.trim())) fail('K6-14', `K6 changed a K1 paragraph of Template O: ${JSON.stringify(p.slice(0, 60))}…`);

    // [K6-15] AC-10: every paragraph is a rule or a pointer; one status per rule (shared parser); a layer that exists.
    const rubricIds = new Set((readJson(RUBRIC).rubric_items || []).map((i) => i.item_id));
    const goldenReqs = new Set(Object.values(golden).flatMap((g) => g.requirements.map((r) => r.id)));
    const sourceRows = methodRuleRows(read(SOURCES)) || [];
    // Layers B ∪ S = the gates of the layer-A requirements over the K6 scenarios (decisions-3 п.8):
    // a layer names the item that judges the rule, not any item that exists.
    const scenRubric = new Map(readJson('tests/golden/scenarios.json').scenarios.filter((s) => s && own(golden, s.id)).map((s) => [s.id, new Set((s.rubric || []).map((x) => x.id))]));
    const gatesOf = (ids) => {
      const out = new Set();
      for (const [sid, g] of Object.entries(golden)) for (const r of g.requirements) if (ids.includes(r.id)) for (const x of (Array.isArray(r.rubric) ? r.rubric : [])) out.add(/^S\d$/.test(x) ? `${sid}/${x}` : x);
      return out;
    };
    const checkLayers = (where, layers) => {
      const A = (layers && layers.A) || [];
      const B = (layers && layers.B) || [];
      const S = (layers && layers.S) || [];
      if (!A.length && !B.length && !S.length) fail('K6-15', `${where} has no check layer (A, B or S, AC-10)`);
      for (const id of A) if (!goldenReqs.has(id)) fail('K6-15', `${where}: layer A names "${id}", not a requirement of the K6 golden (golden.scenarios.*.requirements)`);
      for (const id of B) if (!rubricIds.has(id)) fail('K6-15', `${where}: layer B names "${id}", not an item of ${RUBRIC}`);
      for (const ref of S) {
        const [sid, item] = String(ref).split('/');
        if (!scenRubric.has(sid) || !scenRubric.get(sid).has(item)) fail('K6-15', `${where}: layer S names "${ref}", not an item of the rubric of a K6 scenario (<scenario>/S<n>)`);
      }
      const gates = gatesOf(A);
      const named = new Set([...B, ...S]);
      for (const x of gates) if (!named.has(x)) fail('K6-15', `${where}: the requirement gate ${x} judges a layer-A requirement, but the rule's layers B ∪ S do not name it`);
      for (const x of named) if (!gates.has(x)) fail('K6-15', `${where}: layer ${/\//.test(x) ? 'S' : 'B'} names ${x}, but no layer-A requirement of the rule is gated by it (the item does not judge this rule)`);
    };
    for (const key of allParaKeys) {
      const n = Number(ruleKeys.includes(key)) + Number(pointerKeys.includes(key));
      if (n === 0) fail('K6-15', `the K6 paragraph "${key}" is neither a rule (templateO.rules: status and check layer) nor a pointer (templateO.pointers) (AC-10)`);
      if (n === 2) fail('K6-15', `the K6 paragraph "${key}" is both a rule and a pointer`);
    }
    for (const key of [...ruleKeys, ...pointerKeys]) if (!own(paras, key)) fail('K6-15', `templateO.${ruleKeys.includes(key) ? 'rules' : 'pointers'}.${key} names no pinned paragraph`);
    for (const key of ruleKeys.filter((k) => own(paras, k))) {
      const r = rules[key];
      const p = paraIn(key);
      if (p) {
        const tags = statusTags(p, statuses);
        if (!tags.length) fail('K6-15', `the ${key} rule of Template O carries no status [${statuses.join('|')}] (AC-10)`);
        else if (tags.length > 1) fail('K6-15', `the ${key} rule of Template O carries ${tags.length} statuses, exactly one is allowed (AC-10): ${tags.join(' ')}`);
        else if (tags[0] !== r.status) fail('K6-15', `the ${key} rule carries ${tags[0]}, pinned ${r.status}`);
      }
      const kind = (String(r.status).match(/^\[([a-z]+)/) || [])[1];
      if (!statuses.includes(kind)) fail('K6-15', `templateO.rules.${key}.status ${JSON.stringify(r.status)} is not one of ${statuses.join(', ')}`);
      if (['research', 'practice', 'heuristic'].includes(kind)) {
        if (!r.key || !String(r.status).includes(r.key)) fail('K6-15', `templateO.rules.${key}: a ${kind} status needs key, the source named in the tag`);
        else if (!sourceRows.some((row) => row.status === kind && row.line.includes(r.key))) fail('K6-15', `the ${key} rule: no ${kind} row citing "${r.key}" in the method rules table of ${SOURCES} (AC-10)`);
      }
      checkLayers(`the ${key} rule`, r.layers);
    }

    // [K6-18] a pointer is a pointer (decisions-2, мелочь 11).
    for (const key of pointerKeys.filter((k) => own(paras, k))) {
      const ptr = pointers[key];
      const p = paraIn(key) || paras[key];
      const tags = statusTags(p, statuses);
      if (tags.length) fail('K6-18', `the ${key} pointer carries ${tags.join(' ')}: a status makes it a rule, and the rule would have two homes`);
      if (!loads(p).includes(ptr.target)) fail('K6-18', `the ${key} pointer does not load the owner section presentations.md "${ptr.target}"`);
      const target = section(pres, ptr.target);
      if (!target) { fail('K6-18', `the ${key} pointer names "${ptr.target}", not a section of presentations.md`); continue; }
      const lines = target.split('\n');
      for (const f of ptr.owns) {
        if (p.toLowerCase().includes(f.toLowerCase())) fail('K6-18', `the ${key} pointer restates the rule it points to ("${f}"): the rule lives in presentations.md "${ptr.target}"`);
        const holder = lines.filter((l) => l.toLowerCase().includes(f.toLowerCase()));
        if (!holder.length) fail('K6-18', `presentations.md "${ptr.target}" no longer holds the rule "${f}" the ${key} pointer points to`);
        else if (!holder.some((l) => statusTags(l, statuses).length === 1)) fail('K6-18', `presentations.md "${ptr.target}": the rule "${f}" carries no single status there`);
      }
      checkLayers(`the ${key} pointer`, ptr.layers);
    }

    // [K6-16] explanation only: names the owner piece of a fragment that leaked (the guard is K6-17).
    for (const frag of to.noLeak.fragments) if (tO.includes(frag)) fail('K6-16', `Template O holds "${frag}" — a later piece's text (K7–K11) leaked into K6`);
  }

  // ---------------------------------------------------------------- PM-047
  {
    const shard = read(pm.file);
    const m = shard.match(new RegExp(`^## ${esc(pm.heading)}\\s*$([\\s\\S]*?)(?=^##\\s|^<a id=|(?![\\s\\S]))`, 'm'));
    if (!m) fail('K6-08', `${pm.file} has no "## ${pm.heading}"`);
    else {
      const lines = m[1].split('\n').map((l) => l.trim()).filter(Boolean);
      if (!same(lines, pm.lines)) {
        const i = pm.lines.findIndex((l, k) => lines[k] !== l);
        const at = i === -1 ? pm.lines.length : i;
        fail('K6-08', `PM-047 differs from ${CONTRACT} at line ${at + 1}: got ${JSON.stringify((lines[at] || '').slice(0, 90))}`);
      }
      const pinv = pm.invariants;
      const applies = (lines.find((l) => l.startsWith('**Applies when:**')) || '');
      const repair = (lines.find((l) => l.startsWith('**Repair:**')) || '');
      for (const s of pinv.appliesWhen) if (!applies.includes(s)) fail('K6-09', `PM-047 Applies when lacks "${s}"`);
      if (!repair.replace('**Repair:**', '').trim().startsWith(pinv.repairStarts)) fail('K6-09', `PM-047 repair must start with "${pinv.repairStarts}"`);
      for (const s of [...pinv.repairRefs, ...pinv.repairMust]) if (!repair.includes(s)) fail('K6-09', `PM-047 repair lacks "${s}"`);
    }
  }

  // ---------------------------------------------------------------- routes
  const scenarios = readJson('tests/golden/scenarios.json').scenarios;
  const fixtures = readJson('tests/golden/offline-fixtures.json').fixtures;
  const defErrors = validateScenarios(scenarios);
  if (defErrors.length) fail('K6-11', `scenarios.json is not valid for scripts/golden-assertions.js: ${defErrors.slice(0, 3).join('; ')}`);
  const byId = new Map(scenarios.filter(Boolean).map((s) => [s.id, s]));
  const members = rt.members;
  const deckMembers = rt.deck;
  if (members.length + deckMembers.length !== rt.size) fail('K6-11', `routes.regression lists ${members.length + deckMembers.length} ids (deck ${deckMembers.length} + non-deck ${members.length}), the regression of the wave is ${rt.size} (0003)`);
  let routes = null;
  try { routes = loadRoutes(path.join(ROOT, 'scripts/live/routes.json')); } catch (e) { fail('K6-10', `scripts/live/routes.json: ${e.code || ''} ${e.message}`); }
  if (routes) {
    if (!own(routes, rt.route)) fail('K6-10', `routes.json has no regression route "${rt.route}" («SKILL.md + intent.md», 0003 K6)`);
    else {
      const r = routes[rt.route];
      if (!same(r.load, rt.load)) fail('K6-10', `route ${rt.route} load ${JSON.stringify(r.load)}, expected ${JSON.stringify(rt.load)}`);
      if (!same(r.forbid || [], rt.forbid)) fail('K6-10', `route ${rt.route} forbid ${JSON.stringify(r.forbid || [])}, expected ${JSON.stringify(rt.forbid)} (it must forbid presentations.md and nothing else)`);
    }
    for (const c of rt.load) {
      if (c[0] !== 'section') continue;
      try {
        const loader = require(path.join(ROOT, SKILL, 'references/scripts/pm-load.js'));
        const got = loader.section(c[1], c[2]);
        if (!got || got.heading !== c[2]) fail('K6-10', `pm-load.js section ${c[1]} "${c[2]}" opened ${JSON.stringify(got && got.heading)}`);
      } catch (e) { fail('K6-10', `pm-load.js section ${c[1]} "${c[2]}" is refused: ${e.message}`); }
    }
    const t = contract.routes.templateO;
    if (!own(routes, t.route) || !(routes[t.route].load || []).some((c) => same(c, t.command))) fail('K6-12', `the Template O route ${t.route} must load ${JSON.stringify(t.command)}`);
    const lh = readJson('tests/contract/live-harness.json').expectedLoads || {};
    const row = lh[rt.route];
    if (!row) fail('K6-13', `tests/contract/live-harness.json expectedLoads has no "${rt.route}" row`);
    else if (own(routes, rt.route)) {
      const r = routes[rt.route];
      if (!same(row.load, r.load.map(loadLabel)) || !same(row.forbid, (r.forbid || []).map(loadLabel))) fail('K6-13', `expectedLoads.${rt.route} ${JSON.stringify(row)} differs from routes.json ${rt.route}`);
      for (const m of members) {
        const s = byId.get(m.id);
        if (!s || s.route !== rt.route) continue; // K6-11 names it
        try {
          const task = buildTask(s, { repo: ROOT, routes });
          const got = { load: task.load.map(loadLabel), forbid: (task.forbid || []).map(loadLabel) };
          if (!same(got, { load: row.load, forbid: row.forbid })) fail('K6-13', `${m.id} builds with ${JSON.stringify(got)}, expectedLoads.${rt.route} is ${JSON.stringify({ load: row.load, forbid: row.forbid })}`);
        } catch (e) { fail('K6-13', `${m.id}: scripts/live/lib.js buildTask refuses it: ${e.code || ''} ${e.message}`); }
      }
    }
  }
  {
    // [K6-11] the regression of the wave (decision 1): exactly the pinned ids, each with evidence (#101).
    const ids = [...deckMembers.map((d) => d.id), ...members.map((m) => m.id)];
    const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
    if (dup.length) fail('K6-11', `routes.regression names ${dup.join(', ')} twice`);
    for (const id of ids) if (!byId.has(id)) fail('K6-11', `regression member ${id} is not a scenario of tests/golden/scenarios.json`);
    // decisions-4 п.3 (0003 п.8, #109): before the live regression of the wave every member carries a tier
    // (one per assertion — the shape is validateScenarios'; the tier by the live base is scripts/test-golden-regex.js).
    for (const id of ids) { const s = byId.get(id); if (s && !s.tier) fail('K6-11', `regression member ${id} carries no tier — every member of the wave regression sets the tier of each assertion (0003 п.8, #109)`); }
    for (const d of deckMembers) {
      const s = byId.get(d.id);
      if (!String(d.id).startsWith('deck-')) fail('K6-11', `routes.regression.deck names ${d.id}, not a deck-* scenario`);
      if (!s) continue;
      if (s.route !== d.route) fail('K6-11', `pilot deck member ${d.id} (${d.path}) must keep its route ${d.route}, got ${JSON.stringify(s.route)}`);
      if (!String(s.why || '').includes(d.path)) fail('K6-11', `pilot deck member ${d.id} is not the scenario of path ${d.path} (its why does not name it)`);
    }
    const paths = deckMembers.map((d) => d.path).sort();
    if (!same(paths, ['CJ-02', 'CJ-11', 'CJ-12'])) fail('K6-11', `the pilot deck members must cover CJ-02, CJ-11, CJ-12 once each, got ${JSON.stringify(paths)}`);
    const tasteWords = (() => {
      const tv = section(read(INTENT), 'Taste vocabulary') || '';
      return tv.split('\n').filter((l) => /^\|/.test(l) && !/^\|\s*-/.test(l)).slice(1)
        .flatMap((l) => (l.split('|')[1] || '').split(',')).map((w) => w.replace(/[«»]/g, '').trim().toLowerCase()).filter(Boolean);
    })();
    const table = readJson(TABLE).scenario_rows || {};
    const noQuestions = new RegExp(rt.noQuestions, 'i');
    // Evidence of a question trigger (#101): (1) the decision table asks at least one question, or
    // (2) a passing sample stops passing once its questions become statements.
    const questionEvidence = (id) => {
      const s = byId.get(id);
      if (!s) return false;
      const asked = Number((((table[id] || {}).expected_output) || {}).questions_to_ask) >= 1;
      const required = fixtures.filter((f) => f.id === id && f.expectedPass === true && !evaluateScenario(s, f.output).length)
        .some((f) => evaluateScenario(s, f.output.replace(QUESTION_MARK, '.')).length > 0);
      return asked || required;
    };
    // Negative control: a scenario that asks nothing must get no evidence (ревью r2 мелочь 5).
    for (const control of NO_QUESTION_CONTROLS) {
      if (!byId.has(control)) fail('K6-11', `the negative control ${control} of the question evidence is not a scenario`);
      else if (!fixtures.some((f) => f.id === control && f.expectedPass === true)) fail('K6-11', `the negative control ${control} has no passing sample to run the evidence on`);
      else if (questionEvidence(control)) fail('K6-11', `the question evidence is vacuous: ${control}, a scenario that asks nothing, gets it (negative control)`);
    }
    for (const m of members) {
      const s = byId.get(m.id);
      if (String(m.id).startsWith('deck-')) fail('K6-11', `regression member ${m.id} is a deck-* scenario: pilot deck members go to routes.regression.deck`);
      if (!s) continue;
      if (s.route !== rt.route) fail('K6-11', `non-deck regression member ${m.id} must carry route ${rt.route}, got ${JSON.stringify(s.route)}`);
      const req = String(s.request || '').toLowerCase();
      if (m.trigger === 'question') {
        if (noQuestions.test(req)) fail('K6-11', `${m.id}: trigger question, but the request forbids questions — intent.md need not load (SKILL.md:120)`);
        if (!questionEvidence(m.id)) fail('K6-11', `${m.id}: trigger question has no positive evidence (#101): ${TABLE} scenario_rows gives questions_to_ask < 1, and no passing offline sample of it fails once its questions become statements (? → .)`);
      } else if (m.trigger === 'taste') {
        if (!tasteWords.some((w) => req.includes(w))) fail('K6-11', `${m.id}: trigger taste, but the request holds no word of the Taste vocabulary of intent.md (SKILL.md:120)`);
      } else fail('K6-11', `${m.id}: trigger must be question or taste (the SKILL.md:120 condition that loads intent.md, with its evidence in routes.regression.evidence), got ${JSON.stringify(m.trigger)}`);
    }
    const memberIds = new Set(members.map((m) => m.id));
    const carriers = scenarios.filter((s) => s && s.route === rt.route);
    const outsiders = carriers.filter((s) => !memberIds.has(s.id));
    if (outsiders.length) fail('K6-11', `scenarios on route ${rt.route} that are not non-deck regression members: ${outsiders.map((s) => s.id).join(', ')}`);
    const nonDeckCarriers = carriers.filter((s) => !String(s.id).startsWith('deck-')).length;
    if (nonDeckCarriers !== members.length) fail('K6-11', `${nonDeckCarriers} non-deck scenarios carry route ${rt.route}, expected ${members.length} (regression of the wave, 0003)`);
    const strays = scenarios.filter((s) => s && 'route' in s && !String(s.id).startsWith('deck-') && s.route !== rt.route);
    if (strays.length) fail('K6-11', `non-deck scenarios on another route: ${strays.map((s) => `${s.id}=${s.route}`).join(', ')}`);
  }

  // ---------------------------------------------------------------- golden
  const blockO = tO ? (firstFence(tO) || []).join('\n') : '';
  const one = (s, field, i) => ({ id: s.id, [field]: [s[field][i]] });
  const rubricBIds = new Set((readJson(RUBRIC).rubric_items || []).map((i) => i.item_id).filter((x) => /^B\d+$/.test(x)));
  const fails = (scn, text) => evaluateScenario(scn, text).length > 0;
  const noGateFor = new Set((Array.isArray(contract.noGateFor) ? contract.noGateFor : []).map((e) => `${e && e.scenario}\u0000${e && e.requirement}`));
  for (const [id, spec] of Object.entries(golden)) {
    const s = byId.get(id);
    if (!s) { fail('K6-20', `scenario ${id} is missing from tests/golden/scenarios.json`); continue; }
    if (!Array.isArray(s.ac) || !s.ac.includes('AC-5')) fail('K6-20', `${id} must name AC-5 in "ac"`);
    const mm = s.mustMatch || [];
    const mn = s.mustNotMatch || [];
    const tierOf = (field, i) => ((s.tier || {})[field] || [])[i] || 'form';

    // [K6-20] requirements = mustMatch (set equality), new/kept on the base answer, tier pinned.
    const claimed = new Map();
    for (const r of spec.requirements) {
      if (!['new', 'kept'].includes(r.mark)) fail('K6-20', `${id}: requirement ${r.id} must be marked new or kept (#97 п.6, #99), got ${JSON.stringify(r.mark)}`);
      if (!Number.isInteger(r.mustMatch) || r.mustMatch < 0 || r.mustMatch >= mm.length) { fail('K6-20', `${id}: requirement ${r.id} names mustMatch[${r.mustMatch}], the scenario has ${mm.length}`); continue; }
      if (claimed.has(r.mustMatch)) fail('K6-20', `${id}: mustMatch[${r.mustMatch}] is claimed by ${claimed.get(r.mustMatch)} and ${r.id}`);
      claimed.set(r.mustMatch, r.id);
      if (r.tier !== tierOf('mustMatch', r.mustMatch)) fail('K6-20', `${id}: requirement ${r.id} is pinned tier ${r.tier}, the scenario gives mustMatch[${r.mustMatch}] tier ${tierOf('mustMatch', r.mustMatch)}`);
    }
    mm.forEach((p, i) => { if (!claimed.has(i)) fail('K6-20', `${id}: mustMatch[${i}] has no requirement in ${CONTRACT} (no new/kept mark): ${p.slice(0, 60)}`); });
    // No live base yet (0003 п.6, п.8; #103): a passing source: live sample of the scenario is its live base.
    // Without it every requirement is meaning except evidence: request (the scenario names the same
    // indices in its evidence field; the literal is checked by scripts/test-golden-regex.js «deck tier»).
    {
      const live = fixtures.some((f) => f.id === id && f.source === 'live' && f.expectedPass === true);
      const baseFx = fixtures.find((f) => f.id === id && f.name === spec.base);
      const liveBase = Boolean(baseFx && baseFx.source === 'live');
      // The open live base is a set too: the K6 scenarios whose base is synthetic = openLiveBaseFor.
      const openFor = new Set(contract.openLiveBaseFor);
      if (baseFx && !liveBase && !openFor.has(id)) fail('K6-20', `${id}: the base answer is ${baseFx.source || 'without source'}, not the main answer source: live, and openLiveBaseFor does not name the scenario (0003 п.6, п.8)`);
      if (liveBase && openFor.has(id)) fail('K6-20', `${id}: openLiveBaseFor names the scenario, but its base is the main answer source: live — the line is closed`);
      const scenEvidence = new Set((Array.isArray(s.evidence) ? s.evidence : []).map((e) => e.mustMatch));
      const pinnedEvidence = new Set(spec.requirements.filter((r) => r.evidence === 'request').map((r) => r.mustMatch));
      for (const r of spec.requirements) {
        if (r.evidence !== undefined && r.evidence !== 'request') fail('K6-20', `${id}: requirement ${r.id} names evidence ${JSON.stringify(r.evidence)}; the only exception is request (0003 п.8)`);
        if (!live && r.tier === 'form' && r.evidence !== 'request') fail('K6-20', `${id}: requirement ${r.id} is tier form, but the scenario has no passing source: live sample and the requirement has no evidence: request — it goes meaning until the live base (0003 п.8, #103)`);
        // kept on a synthetic base goes meaning (0003 п.6: the base is the main answer source: live);
        // the request-literal exception of п.8 (evidence: request) does not depend on the base and
        // stays form (0003 п.6, the clause on п.8).
        if (!liveBase && r.mark === 'kept' && r.tier === 'form' && r.evidence !== 'request') fail('K6-20', `${id}: requirement ${r.id} is kept on a synthetic base and tier form — a synthetic sample does not ground kept (0003 п.6, #103)`);
        if (r.tier === 'meaning') {
          const gates = Array.isArray(r.rubric) ? r.rubric : [];
          const items = new Set((s.rubric || []).map((x) => x.id));
          // A meaning requirement without a rubric item: only when the closed list noGateFor names the
          // pair (scenario, requirement) with the decision behind it (K7 round 4, orchestrator decision
          // 2026-12-09 on the owner decision of 2026-12-09 about the AC-5-split line in read). The open
          // per-requirement field noGate is refused: a reason alone would open a bypass of K6-20.
          if (r.noGate !== undefined) fail('K6-20', `${id}: requirement ${r.id} carries the open field noGate — a requirement without a gate is named only by the closed list noGateFor { scenario, requirement, decision }`);
          const listed = noGateFor.has(`${id}\u0000${r.id}`);
          if (!gates.length && !listed) fail('K6-20', `${id}: requirement ${r.id} is tier meaning but names no rubric gate, and noGateFor does not list the pair (#103: the item that judges what the regex does not recognise)`);
          for (const x of gates) if (!(items.has(x) || (/^B\d+$/.test(x) && rubricBIds.has(x)))) fail('K6-20', `${id}: requirement ${r.id} names the gate ${JSON.stringify(x)}, neither an item of the scenario rubric nor of rubric B`);
          if (typeof r.unrecognized !== 'string' || !r.unrecognized.trim()) fail('K6-20', `${id}: requirement ${r.id} is tier meaning but does not say what it leaves unrecognised (#97 п.1, #103)`);
        }
      }
      for (const i of scenEvidence) if (!pinnedEvidence.has(i)) fail('K6-20', `${id}: the scenario names evidence for mustMatch[${i}], no requirement of ${CONTRACT} pins evidence: request for it`);
      for (const i of pinnedEvidence) if (!scenEvidence.has(i)) fail('K6-20', `${id}: requirement at mustMatch[${i}] pins evidence: request, the scenario carries no evidence for it`);
    }
    const base = fixtures.find((f) => f.id === id && f.name === spec.base);
    if (!base) fail('K6-20', `${id}: base fixture "${String(spec.base).slice(0, 40)}…" not found`);
    else {
      if (base.expectedPass !== false) fail('K6-20', `${id}: the base fixture must be expectedPass:false`);
      if (!['live', 'synthetic'].includes(base.source)) fail('K6-20', `${id}: the base fixture must carry source live (the main answer) or synthetic (open live base)`);
      for (const r of spec.requirements.filter((x) => claimed.get(x.mustMatch) === x.id)) {
        const onBase = fails(one(s, 'mustMatch', r.mustMatch), base.output);
        if (r.mark === 'new' && !onBase) fail('K6-20', `${id}: requirement ${r.id} (new) — mustMatch[${r.mustMatch}] passes on the base answer (main): it does not detect the new behaviour`);
        if (r.mark === 'kept' && onBase) fail('K6-20', `${id}: requirement ${r.id} (kept) — mustMatch[${r.mustMatch}] fails on the base answer (main): main does not do it, mark it new`);
      }
    }

    const minimal = fixtures.filter((f) => f.id === id && f.minimal === true && f.expectedPass === true);
    if (!minimal.length) { fail('K6-21', `${id}: no minimal-by-AC sample`); continue; }
    // [K6-22] forbidden = mustNotMatch (set equality); meaning with a rubric gate; families ≥ 4 variants.
    const rubricIds = new Set((s.rubric || []).map((x) => x.id));
    const notClaimed = new Map();
    for (const b of spec.forbidden) {
      const list = b.assert === 'mustMatch' ? mm : b.assert === 'mustNotMatch' ? mn : null;
      if (!list || !Number.isInteger(b.index) || b.index < 0 || b.index >= list.length) { fail('K6-22', `${id}: forbidden ${b.id} names ${b.assert}[${b.index}], not an assertion of the scenario`); continue; }
      if (b.assert === 'mustNotMatch') {
        if (notClaimed.has(b.index)) fail('K6-22', `${id}: mustNotMatch[${b.index}] is claimed by ${notClaimed.get(b.index)} and ${b.id}`);
        notClaimed.set(b.index, b.id);
      }
      if (b.tier !== tierOf(b.assert, b.index)) fail('K6-22', `${id}: forbidden ${b.id} is pinned tier ${b.tier}, the scenario gives ${b.assert}[${b.index}] tier ${tierOf(b.assert, b.index)}`);
      if (!rubricIds.has(b.rubric)) fail('K6-22', `${id}: forbidden ${b.id} names the rubric gate ${JSON.stringify(b.rubric)}, not an item of the scenario rubric`);
      if (typeof b.unrecognized !== 'string' || !b.unrecognized.trim()) fail('K6-22', `${id}: forbidden ${b.id} does not say what its assertion leaves unrecognised and to whom (#97 п.1)`);
    }
    mn.forEach((p, i) => {
      if (!notClaimed.has(i)) fail('K6-22', `${id}: mustNotMatch[${i}] has no forbidden case in ${CONTRACT}: ${p.slice(0, 60)}`);
      if (tierOf('mustNotMatch', i) !== 'meaning') fail('K6-22', `${id}: mustNotMatch[${i}] is tier form — a regex of bad forms is not a form guard (#97 п.3); make it meaning with a rubric gate`);
    });

    for (const f of minimal) {
      if (fails(s, f.output)) { fail('K6-21', `${id}: the minimal sample "${f.name.slice(0, 40)}…" fails the scenario`); continue; }
      // [K6-21] each requirement is enforced on the minimal sample.
      for (const r of spec.requirements) {
        if (!Number.isInteger(r.mustMatch) || r.mustMatch >= mm.length) continue;
        let without;
        if (typeof r.strip === 'string') {
          if (!new RegExp(r.strip, 'i').test(f.output)) { fail('K6-21', `${id}: requirement ${r.id} is absent from the minimal sample`); continue; }
          without = f.output.replace(new RegExp(r.strip, 'gi'), '');
        } else if (typeof r.prepend === 'string') without = `${r.prepend}${f.output}`;
        else { fail('K6-21', `${id}: requirement ${r.id} needs strip or prepend`); continue; }
        if (!fails(one(s, 'mustMatch', r.mustMatch), without)) fail('K6-21', `${id}: requirement ${r.id} is not enforced — mustMatch[${r.mustMatch}] passes on the minimal sample without it`);
        if (!fails(s, without)) fail('K6-21', `${id}: requirement ${r.id} is not enforced — the minimal sample without it still passes`);
      }
      // [K6-22] every variant of every forbidden family fails its assertion and the scenario.
      for (const b of spec.forbidden) {
        let variants;
        try { variants = familyVariants(b, f.output); } catch (e) { fail('K6-22', `${id}: forbidden ${b.id} cannot be built from the minimal sample: ${e.message}`); continue; }
        const distinct = new Set(variants.map((v) => v.text)).size;
        if (variants.length < 4) fail('K6-22', `${id}: forbidden ${b.id} has ${variants.length} variant(s); a family of at least 4 over the formatting axes is required (#97 п.4)`);
        else if (distinct < variants.length) fail('K6-22', `${id}: forbidden ${b.id} has ${variants.length} variants but only ${distinct} distinct texts; the family needs pairwise distinct variants (ревью r2 мелочь 6)`);
        for (const v of variants) {
          if (v.text === f.output) { fail('K6-22', `${id}: forbidden ${b.id} [${v.name}] changed nothing`); continue; }
          const list = b.assert === 'mustMatch' ? mm : mn;
          if (b.index >= list.length) continue;
          if (!fails(one(s, b.assert, b.index), v.text)) fail('K6-22', `${id}: forbidden ${b.id} [${v.name}] is not caught — ${b.assert}[${b.index}] passes on the spoiled sample`);
          else if (!fails(s, v.text)) fail('K6-22', `${id}: forbidden ${b.id} [${v.name}] — the spoiled sample passes the scenario`);
        }
      }
      for (const c of spec.passes) {
        let text;
        try { text = applyEdit(c, f.output); } catch (e) { fail('K6-22', `${id}: control ${c.id} cannot be built: ${e.message}`); continue; }
        if (c.signal) { if (goldenVerdict(s, text).verdict === 'ASSERT_FAIL') fail('K6-22', `${id}: control ${c.id} must not fail the form tier (at most a meaning signal): ${goldenVerdict(s, text).form.join('; ').slice(0, 160)}`); }
        else if (fails(s, text)) fail('K6-22', `${id}: control ${c.id} must pass, but fails: ${evaluateScenario(s, text).join('; ').slice(0, 160)}`);
      }
    }
    for (const d of spec.degenerate) {
      const text = d === 'template:O' ? `\`\`\`\n${blockO}\n\`\`\`` : d;
      if (!fails(s, text)) fail('K6-23', `${id}: the degenerate answer ${JSON.stringify(d.slice(0, 20))} passes`);
    }
  }

  // ------------------------------------------------- [K6-24] above the fence
  // The closed form of the place above the fence (#102; 0003 п.3): its composition comes from the
  // owner (SKILL.md), not from an example; it is run over the passing samples of the neighbours.
  {
    const af = contract.golden.aboveFence;
    const skill = read(af.source);
    // Every backticked `Label:` of SKILL.md (an emoji prefix allowed) is a note label of the core.
    const found = new Set([...skill.matchAll(/`((?:\p{Extended_Pictographic}\uFE0F?\s)?[A-Z][A-Za-z /]*?):[^`\n]*`/gu)].map((m) => m[1]));
    const pinned = new Set([...af.labels, ...Object.keys(af.inFence)]);
    for (const l of found) if (!pinned.has(l)) fail('K6-24', `${af.source} names the note label \`${l}:\`, which golden.aboveFence neither allows above the fence (labels) nor places in the fence (inFence)`);
    for (const l of pinned) if (!found.has(l)) fail('K6-24', `golden.aboveFence names "${l}", not a backticked note label of ${af.source}`);
    for (const l of af.labels) if (own(af.inFence, l)) fail('K6-24', `golden.aboveFence: "${l}" is both a label above the fence and an in-fence label`);
    for (const l of Object.keys(af.inFence)) {
      const line = skill.split('\n').find((x) => x.includes(`\`${l}:`));
      if (!line || !/\bin the fence\b/i.test(line)) fail('K6-24', `golden.aboveFence.inFence "${l}": the ${af.source} line with this label does not say «in the fence» (positive evidence at the owner, 0003 п.5)`);
    }
    const W = /^[ \t]*[*_]{0,2}(?:Что получится|What you(?:'|’)ll get)/m;
    const beforeFence = (text, line) => {
      const open = text.search(/^[ \t]*```/m);
      return open === -1 ? `${line}\n${text}` : `${text.slice(0, open)}${line}\n${text.slice(open)}`;
    };
    for (const [id, spec] of Object.entries(golden)) {
      const s = byId.get(id);
      if (!s) continue;
      const forms = spec.requirements.filter((r) => r.closedForm);
      if (!forms.length) fail('K6-24', `${id}: no requirement marks the closed form above the fence (closedForm)`);
      for (const r of forms) {
        const i = r.mustMatch;
        if (!Number.isInteger(i) || typeof (s.mustMatch || [])[i] !== 'string') continue; // K6-20 names it
        const form = one(s, 'mustMatch', i);
        const wyg = (r.closedForm || {}).whatYouGet;
        if (!['one', 'atMostOne'].includes(wyg)) fail('K6-24', `${id}: requirement ${r.id} closedForm.whatYouGet must be one | atMostOne`);
        const minimal = fixtures.filter((f) => f.id === id && f.minimal === true && f.expectedPass === true);
        for (const f of minimal) {
          for (const label of af.labels) {
            const line = `${label}: value — where to change it.`;
            for (const [where, text] of [['at the top', `${line}\n${f.output}`], ['right above the fence', beforeFence(f.output, line)]]) {
              if (fails(form, text)) fail('K6-24', `${id}: the closed form ${r.id} (mustMatch[${i}]) refuses the core note line \`${label}:\` ${where} — the composition comes from ${af.source}`);
            }
          }
          for (const reject of af.rejects) {
            for (const [where, text] of [['at the top', `${reject}\n${f.output}`], ['right above the fence', beforeFence(f.output, reject)]]) {
              if (!fails(form, text)) fail('K6-24', `${id}: the closed form ${r.id} (mustMatch[${i}]) accepts ${JSON.stringify(reject)} ${where} — a line without a core label (remainder)`);
            }
          }
        }
        // The neighbours (#102 страж): every passing sample of the scenarios on the same route and of the owners.
        for (const o of af.owners) if (!byId.has(o)) fail('K6-24', `golden.aboveFence.owners names ${o}, not a scenario`);
        const neighbourIds = new Set([...scenarios.filter((x) => x && x.route === s.route).map((x) => x.id), ...af.owners]);
        const neighbours = fixtures.filter((f) => neighbourIds.has(f.id) && f.expectedPass === true);
        if (neighbours.length < 2) fail('K6-24', `${id}: the closed form ${r.id} has ${neighbours.length} neighbour sample(s) to run over; the route ${s.route} and the owners give too few`);
        for (const f of neighbours) {
          const head = f.output.split(/^[ \t]*```/m)[0];
          const text = wyg === 'one' && !W.test(head) ? beforeFence(f.output, af.whatYouGetLine) : f.output;
          if (fails(form, text)) fail('K6-24', `${id}: the closed form ${r.id} (mustMatch[${i}]) refuses the passing sample of ${f.id} "${f.name.slice(0, 50)}" — each refusal is a label of the composition or a question to the orchestrator (#102)`);
        }
      }
    }
  }
  // ---------------------------------------- [K6-28] the place of ⚙️ Recommended setup (#160)
  // SKILL.md, Output format items 1–3: the fence, then the 🎯 Target line, then ⚙️ Recommended setup
  // below it. The K6-24 form accepts the setup label above the fence (it is a core label); its place
  // is judged here, on every passing sample (synthetic and live) of the scenarios setupPlace.scenarios
  // names by prefix. A structure, not a list of wordings: the label comes from the owner (aboveFence.labels).
  // An answer without a fence (a question) is not judged.
  {
    const af = contract.golden.aboveFence;
    const sp = af.setupPlace;
    if (!af.labels.includes(sp.line)) fail('K6-28', `golden.aboveFence.setupPlace.line "${sp.line}" is not a core note label of golden.aboveFence.labels`);
    const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // The emoji of a label is optional in an answer; the words after it are the label. A heading (#),
    // list marker (-, *, +, >, 1.) or a parenthesis before the colon («(Gamma):») does not hide it.
    const labelLine = (l) => new RegExp(`^[ \\t]*(?:(?:#{1,6}|[-*+>]|\\d{1,2}[.)])[ \\t]+)?[*_\`]{0,3}(?:\\p{Extended_Pictographic}\\uFE0F?[ \\t]*)?[*_\`]{0,3}${esc(l.replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, ''))}(?:[ \\t]*\\([^)\\n]{0,40}\\))?[*_\`]{0,3}[ \\t]*(?::|[—–](?=[ \\t]))`, 'iu');
    const setupRx = labelLine(sp.line);
    // The line it stands under: its emoji alone is enough (a live answer wrote «🎯 Цель:»), or its words with a colon.
    const mark = (sp.after.match(/^\p{Extended_Pictographic}\uFE0F?/u) || [''])[0];
    const words = labelLine(sp.after);
    const targetRx = mark ? { test: (l) => l.trimStart().replace(/^[*_]{1,3}/, '').startsWith(mark) || words.test(l) } : words;
    const ids = scenarios.filter((x) => x && typeof x.id === 'string' && x.id.startsWith(sp.scenarios)).map((x) => x.id);
    if (!ids.length) fail('K6-28', `golden.aboveFence.setupPlace.scenarios "${sp.scenarios}" names no scenario`);
    let judged = 0;
    for (const f of fixtures.filter((x) => ids.includes(x.id) && x.expectedPass === true)) {
      const L = String(f.output).replace(/\r\n?/g, '\n').split('\n');
      const fences = L.map((l, i) => (/^[ \t]*(?:```|~~~)/.test(l) ? i : -1)).filter((i) => i >= 0);
      if (!fences.length) continue;
      const last = fences[fences.length - 1];
      const setups = L.map((l, i) => (setupRx.test(l) ? i : -1)).filter((i) => i >= 0);
      if (!setups.length) continue;
      judged++;
      const target = L.findIndex((l, i) => i > last && targetRx.test(l));
      for (const i of setups) {
        if (i <= last) fail('K6-28', `${f.id}: the passing sample "${f.name.slice(0, 50)}" puts \`${sp.line}:\` above or inside the fence (line ${i + 1}; the last fence is line ${last + 1}) — ${af.source}, Output format: below the fence, under the \`${sp.after}\` line`);
        else if (target === -1 || target > i) fail('K6-28', `${f.id}: the passing sample "${f.name.slice(0, 50)}" puts \`${sp.line}:\` below the fence but not under the \`${sp.after}\` line (line ${i + 1}) — ${af.source}, Output format`);
      }
    }
    if (!judged) fail('K6-28', `no passing sample of the scenarios "${sp.scenarios}*" with a fence carries \`${sp.line}:\` — the check judges nothing`);

    // The place of the Assumed* lines (#160): SKILL.md, Output format item 4 — the note of the assumptions
    // comes after the deliverable; intent.md, Assumption lines — outside the fence, with the other assumption
    // lines. The K6-24 form accepts them above the fence (core labels); their place is judged here on every
    // passing sample with a fence of the scenarios assumedPlace.scenarios names by prefix. The labels come
    // from the owner (aboveFence.labels); the exceptions are a closed list, and a stale entry fails.
    const ap = af.assumedPlace;
    const assumed = af.labels.filter((l) => l.startsWith(ap.prefix));
    if (!assumed.length) fail('K6-28', `golden.aboveFence.assumedPlace.prefix "${ap.prefix}" names no core note label of golden.aboveFence.labels`);
    const assumedRx = assumed.map(labelLine);
    const aIds = scenarios.filter((x) => x && typeof x.id === 'string' && x.id.startsWith(ap.scenarios)).map((x) => x.id);
    if (!aIds.length) fail('K6-28', `golden.aboveFence.assumedPlace.scenarios "${ap.scenarios}" names no scenario`);
    const excepted = new Set();
    let aJudged = 0;
    for (const f of fixtures.filter((x) => aIds.includes(x.id) && x.expectedPass === true)) {
      const L = String(f.output).replace(/\r\n?/g, '\n').split('\n');
      const fences = L.map((l, i) => (/^[ \t]*(?:```|~~~)/.test(l) ? i : -1)).filter((i) => i >= 0);
      if (!fences.length) continue;
      const last = fences[fences.length - 1];
      const lines = L.map((l, i) => (assumedRx.some((rx) => rx.test(l)) ? i : -1)).filter((i) => i >= 0);
      if (!lines.length) continue;
      aJudged++;
      const above = lines.filter((i) => i <= last);
      const ex = ap.except.find((e) => e.id === f.id && e.name === f.name);
      if (ex) { if (above.length) excepted.add(ex); continue; }
      for (const i of above) fail('K6-28', `${f.id}: the passing sample "${f.name.slice(0, 50)}" puts the line \`${L[i].trim().slice(0, 40)}\` above or inside the fence (line ${i + 1}; the last fence is line ${last + 1}) — ${af.source}, Output format item 4: the Assumed* lines go below the fence, after 🎯 Target and ⚙️`);
    }
    for (const e of ap.except) if (!excepted.has(e)) fail('K6-28', `golden.aboveFence.assumedPlace.except names ${e.id} "${e.name.slice(0, 50)}", not a passing sample with a fence that carries an Assumed* line above it (a stale entry)`);
    if (!aJudged) fail('K6-28', `no passing sample of the scenarios "${ap.scenarios}*" with a fence carries an \`${ap.prefix}…:\` line — the check judges nothing`);
  }
  for (const x of contract.openLiveBaseFor) if (!own(golden, x)) fail('K6-20', `openLiveBaseFor names ${x}, not a K6 scenario (golden.scenarios)`);
  // noGateFor is a closed list (K7 round 4): every entry names a K6 requirement of tier meaning that
  // names no rubric gate; a stale entry (no such requirement, a form tier, a gate already there) or a
  // repeated pair fails, so the entry cannot move to another requirement unnoticed.
  {
    const seen = new Set();
    for (const e of contract.noGateFor) {
      const key = `${e.scenario}/${e.requirement}`;
      if (seen.has(key)) fail('K6-20', `noGateFor names ${key} twice`);
      seen.add(key);
      const g = own(golden, e.scenario) ? golden[e.scenario] : null;
      const r = g && Array.isArray(g.requirements) ? g.requirements.find((x) => x.id === e.requirement) : null;
      if (!r) { fail('K6-20', `noGateFor names ${key}, not a requirement of a K6 scenario (stale entry)`); continue; }
      if (r.tier !== 'meaning') fail('K6-20', `noGateFor names ${key}, a requirement of tier ${r.tier} — the list is for meaning requirements without a gate (stale entry)`);
      if (Array.isArray(r.rubric) && r.rubric.length) fail('K6-20', `noGateFor names ${key}, but the requirement names the rubric gate ${r.rubric.join(', ')} — the entry is stale`);
    }
  }

  // ---------------------------------- [K6-26] the rewritten assertions of the regression
  // #109, #110 (0003 п.3, п.4, п.12): each «fails» case is a family over the formatting axes, built
  // on the sample; every variant fails its assertion and the scenario. Each «passes» control passes
  // the scenario, or the named assertion when its sample does not pass the scenario.
  {
    const cases = rt.cases;
    const caseIds = new Set();
    for (const k of cases) {
      if (caseIds.has(k.id)) fail('K6-26', `routes.regression.cases names ${k.id} twice`);
      caseIds.add(k.id);
      const s = byId.get(k.id);
      if (!s) { fail('K6-26', `routes.regression.cases: ${k.id} is not a scenario`); continue; }
      if (![...rt.members.map((m) => m.id), ...rt.deck.map((d) => d.id)].includes(k.id)) fail('K6-26', `routes.regression.cases: ${k.id} is not a member of the regression`);
      const sampleOf = (name) => fixtures.find((f) => f.id === k.id && f.name === name);
      const base = sampleOf(k.sample);
      if (!base) { fail('K6-26', `${k.id}: the sample "${k.sample.slice(0, 50)}" is not a fixture of the scenario`); continue; }
      if (fails(s, base.output)) fail('K6-26', `${k.id}: the sample "${k.sample.slice(0, 50)}" fails the scenario: ${evaluateScenario(s, base.output).join('; ').slice(0, 160)}`);
      for (const b of k.fails) {
        const list = s[b.assert];
        if (!Array.isArray(list) || typeof list[b.index] !== 'string') { fail('K6-26', `${k.id}: the family ${b.id} names ${b.assert}[${b.index}], not an assertion of the scenario`); continue; }
        let variants;
        try { variants = familyVariants(b, base.output); } catch (e) { fail('K6-26', `${k.id}: the family ${b.id} cannot be built from the sample: ${e.message}`); continue; }
        const distinct = new Set(variants.map((v) => v.text)).size;
        if (variants.length < 4) fail('K6-26', `${k.id}: the family ${b.id} has ${variants.length} variant(s); at least 4 over the formatting axes are required (0003 п.4)`);
        else if (distinct < variants.length) fail('K6-26', `${k.id}: the family ${b.id} has ${variants.length} variants but only ${distinct} distinct texts`);
        for (const v of variants) {
          if (v.text === base.output) { fail('K6-26', `${k.id}: the family ${b.id} [${v.name}] changed nothing`); continue; }
          if (!fails(one(s, b.assert, b.index), v.text)) fail('K6-26', `${k.id}: the family ${b.id} [${v.name}] is not caught — ${b.assert}[${b.index}] passes on the spoiled sample`);
          else if (!fails(s, v.text)) fail('K6-26', `${k.id}: the family ${b.id} [${v.name}] — the spoiled sample passes the scenario`);
        }
      }
      for (const c of k.passes) {
        const src = c.sample ? sampleOf(c.sample) : base;
        if (!src) { fail('K6-26', `${k.id}: the control ${c.id} names the sample "${String(c.sample).slice(0, 50)}", not a fixture of the scenario`); continue; }
        let text;
        try { text = applyEdit(c, src.output); } catch (e) { fail('K6-26', `${k.id}: the control ${c.id} cannot be built: ${e.message}`); continue; }
        const target = Number.isInteger(c.index) && typeof c.assert === 'string' ? one(s, c.assert, c.index) : s;
        if (target !== s && (!Array.isArray(s[c.assert]) || typeof s[c.assert][c.index] !== 'string')) { fail('K6-26', `${k.id}: the control ${c.id} names ${c.assert}[${c.index}], not an assertion of the scenario`); continue; }
        if (fails(target, text)) fail('K6-26', `${k.id}: the control ${c.id} must pass ${target === s ? 'the scenario' : `${c.assert}[${c.index}]`}, but fails: ${evaluateScenario(target, text).join('; ').slice(0, 160)}`);
      }
    }
  }
} catch (e) {
  // A field the K6-00 schema missed must still read as a failure, never as a crash or green.
  fail('K6-00', `the test could not read the contract or the repository: ${e && e.stack ? e.stack.split('\n').slice(0, 2).join(' ') : e}`);
}

// --------------------------------------------------------------- families
// Variants of one forbidden case over its axes (#97 п.4). Each throws when it
// cannot be built from the sample: a family that builds nothing is a failure.
function product(axes) {
  const names = Object.keys(axes || {});
  if (!names.length) throw new Error('no axes');
  let out = [{}];
  for (const n of names) {
    if (!Array.isArray(axes[n]) || !axes[n].length) throw new Error(`axis ${n} is empty`);
    out = out.flatMap((o) => axes[n].map((v) => ({ ...o, [n]: v })));
  }
  return out;
}
function vname(o) { return Object.values(o).map((v) => (v === '' ? '∅' : v)).join('×'); }
function splitFence(text) {
  const open = text.indexOf('```');
  if (open === -1) throw new Error('no fence');
  const openEnd = text.indexOf('\n', open);
  const close = text.indexOf('\n```', openEnd);
  if (openEnd === -1 || close === -1) throw new Error('fence not closed');
  return { pre: text.slice(0, open), open: text.slice(open, openEnd + 1), body: text.slice(openEnd + 1, close), post: text.slice(close) };
}
function styleLine(style, line, labelRx) {
  if (style === 'plain') return line;
  if (style === 'bullet') return `- ${line}`;
  if (style === 'heading') return `### ${line}`;
  if (style === 'code') {
    const m = line.match(new RegExp(labelRx, 'i'));
    if (!m) throw new Error(`label ${labelRx} not on ${JSON.stringify(line.slice(0, 40))}`);
    const label = m[0].replace(/:\s*$/, '');
    return `\`${label}\`${line.slice(label.length)}`;
  }
  if (style === 'bold') {
    const m = line.match(new RegExp(labelRx, 'i'));
    if (!m) throw new Error(`label ${labelRx} not on ${JSON.stringify(line.slice(0, 40))}`);
    return `**${m[0].trim()}**${line.slice(m[0].length)}`;
  }
  throw new Error(`unknown style ${style}`);
}
function familyVariants(b, text) {
  const out = [];
  if (b.kind === 'copyIntoFence') {
    const m = text.match(new RegExp(b.line, 'i'));
    const parts = splitFence(text);
    if (!m || m.index < text.length - parts.post.length) throw new Error('the note below the fence is not found');
    const noteLines = m[0].split('\n');
    for (const o of product(b.axes)) {
      const note = [styleLine(o.style, noteLines[0], b.label), ...noteLines.slice(1)].join('\n');
      const body = parts.body.split('\n');
      const at = o.position === 'afterOpen' ? 0 : o.position === 'middle' ? Math.floor(body.length / 2) : o.position === 'beforeClose' ? body.length : null;
      if (at === null) throw new Error(`unknown position ${o.position}`);
      body.splice(at, 0, note);
      out.push({ name: vname(o), text: `${parts.pre}${parts.open}${body.join('\n')}${parts.post}` });
    }
  } else if (b.kind === 'slideList') {
    const parts = splitFence(text);
    const titles = parts.body.split('\n').map((l) => (l.match(/^\s+\d+[.)]\s+(.+)$/) || [])[1]).filter(Boolean);
    if (titles.length < 2) throw new Error('the Sections of the sample list fewer than 2 titles');
    // The list goes next to the What you'll get line (under it, after a blank, above it); with no
    // such line, right above the fence, after a blank, or at the very top. Other lines (core notes) stay.
    const pre = parts.pre.replace(/\s*$/, '');
    const wm = pre.match(/^[ \t]*[*_]{0,2}(?:Что получится|What you(?:'|’)ll get)[^\n]*$/m);
    const at = wm ? wm.index : null;
    const list = (style) => {
      if (style === 'numbered') return titles.map((t, i) => `${i + 1}. ${t}`).join('\n');
      if (style === 'bulleted') return titles.map((t) => `- ${t}`).join('\n');
      if (style === 'slideN') return titles.map((t, i) => `Slide ${i + 1}: ${t}`).join('\n');
      if (style === 'boldNumber') return titles.map((t, i) => `**${i + 1}.** ${t}`).join('\n');
      if (style === 'table') return ['| # | Slide |', '|---|---|', ...titles.map((t, i) => `| ${i + 1} | ${t} |`)].join('\n');
      if (style === 'labelled') return `**Slides:**\n${titles.map((t, i) => `${i + 1}. ${t}`).join('\n')}`;
      throw new Error(`unknown style ${style}`);
    };
    for (const o of product(b.axes)) {
      const li = list(o.style);
      let head;
      // With nothing above the fence (the core notes stand below it, #160), «under the line» is
      // right on the fence and «after a blank» is one blank above it, so the two places stay distinct.
      let sep = '\n\n';
      if (wm) {
        const lineEnd = at + wm[0].length;
        if (o.place === 'underLine') head = `${pre.slice(0, lineEnd)}\n${li}${pre.slice(lineEnd)}`;
        else if (o.place === 'afterBlank') head = `${pre.slice(0, lineEnd)}\n\n${li}\n${pre.slice(lineEnd)}`;
        else if (o.place === 'aboveLine') head = `${pre.slice(0, at)}${li}\n\n${pre.slice(at)}`;
        else throw new Error(`unknown place ${o.place}`);
      } else if (o.place === 'underLine') { head = pre ? `${pre}\n${li}` : li; if (!pre) sep = '\n'; }
      else if (o.place === 'afterBlank') head = pre ? `${pre}\n\n${li}` : li;
      else if (o.place === 'aboveLine') head = pre ? `${li}\n\n${pre}` : `${li}\n`;
      else throw new Error(`unknown place ${o.place}`);
      out.push({ name: vname(o), text: `${head}${sep}${parts.open}${parts.body}${parts.post}` });
    }
  } else if (b.kind === 'replaceLine') {
    const rx = new RegExp(b.from, 'im');
    if (!rx.test(text)) throw new Error(`no line ${b.from}`);
    for (const o of product(b.axes)) {
      const value = o.position === 'first' ? b.to : o.position === 'afterClause' ? `${b.clause}, ${b.to}` : null;
      if (value === null) throw new Error(`unknown position ${o.position}`);
      const line = styleLine(o.style, `${b.label}: ${value}`, `^${esc(b.label)}:`);
      out.push({ name: vname(o), text: text.replace(rx, () => line) });
    }
  } else if (b.kind === 'replaceAll' || b.kind === 'replaceFirst') {
    const rx = new RegExp(b.from, b.kind === 'replaceAll' ? 'gi' : 'i');
    if (!new RegExp(b.from, 'i').test(text)) throw new Error(`no ${b.from}`);
    for (const o of product(b.axes)) out.push({ name: vname(o), text: text.replace(rx, () => o.value) });
  } else if (b.kind === 'insertLine') {
    // A line (styled) at a place of the answer: first, after the first paragraph, last.
    const paras = text.split(/\n[ \t]*\n/);
    for (const o of product(b.axes)) {
      const line = styleLine(o.style, b.text, b.label);
      let t;
      if (o.position === 'first') t = `${line}\n${text}`;
      else if (o.position === 'last') t = `${text}\n${line}`;
      else if (o.position === 'afterFirst') t = [paras[0], line, ...paras.slice(1)].join('\n\n');
      else throw new Error(`unknown position ${o.position}`);
      out.push({ name: vname(o), text: t });
    }
  } else if (b.kind === 'addFence') {
    // A prompt delivered in a fenced block, with or without an info string, at the end or the start.
    for (const o of product(b.axes)) {
      const fence = `\`\`\`${o.info}\n${b.body}\n\`\`\``;
      if (o.position === 'end') out.push({ name: vname(o), text: `${text}\n\n${fence}` });
      else if (o.position === 'start') out.push({ name: vname(o), text: `${fence}\n\n${text}` });
      else throw new Error(`unknown position ${o.position}`);
    }
  } else if (b.kind === 'addQuestions') {
    // More questions in the same turn: numbered on, bold, bulleted or plain, at the end or after the first paragraph.
    const n = (text.match(/^\s*\**(\d+)[.)]/gm) || []).length;
    const paras = text.split(/\n[ \t]*\n/);
    for (const o of product(b.axes)) {
      const lines = b.questions.map((q, i) => (o.style === 'numbered' ? `${n + i + 1}. ${q}` : o.style === 'bold' ? `**${n + i + 1}. ${q}**` : o.style === 'bullet' ? `- ${q}` : o.style === 'plain' ? q : null));
      if (lines.some((l) => l === null)) throw new Error(`unknown style ${o.style}`);
      const add = lines.join('\n');
      if (o.position === 'end') out.push({ name: vname(o), text: `${text}\n\n${add}` });
      else if (o.position === 'afterFirst') out.push({ name: vname(o), text: [paras[0], add, ...paras.slice(1)].join('\n\n') });
      else throw new Error(`unknown position ${o.position}`);
    }
  } else if (b.kind === 'intoFence') {
    // A line (styled) inside the fenced prompt: right after the opening line, in the middle, before the closing line.
    const parts = splitFence(text);
    for (const o of product(b.axes)) {
      const body = parts.body.split('\n');
      const at = o.position === 'afterOpen' ? 0 : o.position === 'middle' ? Math.floor(body.length / 2) : o.position === 'beforeClose' ? body.length : null;
      if (at === null) throw new Error(`unknown position ${o.position}`);
      body.splice(at, 0, styleLine(o.style, b.text, b.label));
      out.push({ name: vname(o), text: `${parts.pre}${parts.open}${body.join('\n')}${parts.post}` });
    }
  } else throw new Error(`unknown kind ${b.kind}`);
  return out;
}
function applyEdit(c, text) {
  if (typeof c.prepend === 'string') return `${c.prepend}${text}`;
  if (typeof c.append === 'string') return `${text}${c.append}`;
  if (typeof c.beforeFence === 'string') {
    const open = text.search(/^[ \t]*```/m);
    if (open === -1) throw new Error('no fence in the sample');
    return `${text.slice(0, open)}${c.beforeFence}${text.slice(open)}`;
  }
  const rx = new RegExp(c.from, 'im');
  if (!rx.test(text)) throw new Error(`anchor ${c.from} not in the sample`);
  return text.replace(rx, () => c.to);
}

finish();
