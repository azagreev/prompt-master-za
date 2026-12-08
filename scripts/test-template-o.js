#!/usr/bin/env node
'use strict';

// K6 template-o (docs/specs/0003, таблица «Нарезка», строка K6; 0002 «Template O:
// что добавляется», AC-5, AC-8, AC-10; разбор класса #97–#101). Offline; no model calls.
//
// Contract: tests/contract/template-o.json. Every check is closed on a set, not on
// a list (#97): the set of each check and the fate of an element it does not
// recognise are the contract's trace rows. Every failure carries its tag:
//   [K6-00] the contract is not degenerate and every field the test reads is there
//           (the test stops right after K6-00); every tag below has a full trace row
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
//           7 non-deck members on route regression, each with positive evidence of its trigger (#101)
//   [K6-12] the Template O route loads template O
//   [K6-13] expectedLoads.regression of tests/contract/live-harness.json = routes.json regression,
//           and every non-deck member builds (scripts/live/lib.js buildTask) with exactly that row
//   [K6-14] K6 leaves the K1 text of Template O as it is
//   [K6-15] AC-10: rules ∪ pointers = paragraphs; every rule carries exactly one status (the shared
//           parser of PRS-19, scripts/lib/rule-status.js) and a check layer that exists
//   [K6-16] fragments of K7–K11 in Template O (explanation only; the guard is K6-17)
//   [K6-17] Template O is a closed composition: heading, intro, block, K1 paragraphs, pinned paragraphs; nothing else
//   [K6-18] a pointer is a pointer: no status, names the owner section, does not restate the rule it points to
//   [K6-20] requirements = mustMatch of the scenario (set equality); new fails on the base answer, kept passes; tier pinned
//   [K6-21] each requirement is enforced: its mustMatch and the scenario fail on the minimal sample without it
//   [K6-22] forbidden = mustNotMatch of the scenario (set equality); every mustNotMatch is meaning with a rubric gate;
//           every variant of each forbidden family fails its assertion and the scenario; the passes controls pass
//   [K6-23] a degenerate answer never passes (empty, empty fence, Template O pasted as is)
//
// Scenario schema, regex semantics and route shape are not restated here: they
// come from scripts/golden-assertions.js and scripts/live/lib.js. Rules by the
// deck- prefix stay in scripts/test-golden-regex.js.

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
const TAGS = ['K6-00', 'K6-01', 'K6-02', 'K6-03', 'K6-04', 'K6-05', 'K6-06', 'K6-07', 'K6-08', 'K6-09', 'K6-10', 'K6-11', 'K6-12', 'K6-13', 'K6-14', 'K6-15', 'K6-16', 'K6-17', 'K6-18', 'K6-20', 'K6-21', 'K6-22', 'K6-23'];
const TRACE_KINDS = ['list', 'pinned', 'positive', 'form', 'meaning', 'meta'];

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
{
  const need = (cond, msg) => { if (!cond) fail('K6-00', msg); };
  const str = (v) => typeof v === 'string' && v.trim().length > 0;
  const arr = (v, n = 1) => Array.isArray(v) && v.length >= n;
  need(str(to.heading), 'templateO.heading');
  need(str(to.intro), 'templateO.intro must pin the intro paragraph of Template O (closed composition, #100)');
  need(arr(to.block, 10), 'templateO.block must list the pinned Template O block lines');
  need(arr(to.fieldOrder, 10), 'templateO.fieldOrder must list the fields');
  need(keys(paras).length >= 6, 'templateO.paragraphs must hold the pinned K6 paragraphs');
  for (const k of keys(paras)) need(str(paras[k]) && paras[k].length >= 40, `templateO.paragraphs.${k} must hold the pinned paragraph`);
  need(ruleKeys.length > 0, 'templateO.rules must give every K6 rule its status and check layer (AC-10)');
  for (const k of ruleKeys) need(str((rules[k] || {}).status) && own(rules[k], 'layers'), `templateO.rules.${k} needs status and layers`);
  for (const k of pointerKeys) need(str((pointers[k] || {}).target) && arr((pointers[k] || {}).owns) && own(pointers[k], 'layers'), `templateO.pointers.${k} needs target, owns and layers`);
  need(str(keep.line) && arr(keep.paragraphs), 'templateO.keepK1 must pin the K1 line and paragraphs');
  need(arr((to.noLeak || {}).fragments), 'templateO.noLeak must list the K7–K11 fragments');
  need(str(inv.deliveryField) && str(inv.densitySection), 'templateO.invariants needs deliveryField and densitySection');
  for (const k of ['check', 'whatYouGet']) need(inv[k] && str(inv[k].paragraph) && arr(inv[k].must), `templateO.invariants.${k} needs paragraph and must`);
  const k1 = (inv.check || {}).k1Ref || {};
  need(str(k1.label) && str(k1.text) && arr(k1.owns), 'templateO.invariants.check.k1Ref needs label, text and owns');
  need(arr(inv.sectionRefs), 'templateO.invariants.sectionRefs');
  const ptr = inv.pointers || {};
  need(ptr.templateM && str(ptr.templateM.heading) && str(ptr.templateM.must) && str(ptr.pattern), 'templateO.invariants.pointers needs templateM.heading, templateM.must and pattern');
  need(str(pm.file) && str(pm.heading) && arr(pm.lines, 5), 'pm047 needs file, heading and the pinned lines');
  const pinv = pm.invariants || {};
  need(arr(pinv.appliesWhen) && str(pinv.repairStarts) && arr(pinv.repairRefs) && arr(pinv.repairMust), 'pm047.invariants needs appliesWhen, repairStarts, repairRefs, repairMust');
  need(str(rt.route) && Number.isInteger(rt.size) && arr(rt.members) && arr(rt.deck) && arr(rt.load) && Array.isArray(rt.forbid) && str(rt.noQuestions), 'routes.regression needs route, size, deck, members, load, forbid and noQuestions');
  need(rt.evidence && str(rt.evidence.questionMark), 'routes.regression.evidence.questionMark (#101)');
  const tO = (contract.routes || {}).templateO || {};
  need(str(tO.route) && arr(tO.command), 'routes.templateO needs route and command');
  need(keys(golden).length >= 2, 'golden.scenarios must list the K6 scenarios (CJ-03: read and no-data)');
  for (const [id, g] of Object.entries(golden)) {
    need(str(g.base) && arr(g.requirements) && arr(g.forbidden) && arr(g.degenerate) && Array.isArray(g.passes), `golden.scenarios.${id} needs base, requirements, forbidden, passes and degenerate`);
  }
  // #97 п.1: every check has a trace row with its set and the fate of the unrecognised.
  const trace = Array.isArray(contract.trace) ? contract.trace : [];
  need(trace.length > 0, 'trace must list every check with its set and the fate of an unrecognised element (#97 п.1)');
  for (const row of trace) {
    need(TAGS.includes(row.check), `trace row names an unknown check ${JSON.stringify(row.check)}`);
    need(TRACE_KINDS.includes(row.kind), `trace ${row.check}: kind must be one of ${TRACE_KINDS.join(', ')}`);
    need(str(row.set), `trace ${row.check}: the set the check runs over is empty`);
    need(str(row.unrecognized), `trace ${row.check}: the fate of an unrecognised element is empty`);
  }
  for (const tag of TAGS) need(trace.some((r) => r.check === tag), `trace has no row for ${tag}`);
  if (problems.length) finish();
}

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
    const checkLayers = (where, layers) => {
      const A = (layers && layers.A) || [];
      const B = (layers && layers.B) || [];
      if (!A.length && !B.length) fail('K6-15', `${where} has no check layer (A or B, AC-10)`);
      for (const id of A) if (!goldenReqs.has(id)) fail('K6-15', `${where}: layer A names "${id}", not a requirement of the K6 golden (golden.scenarios.*.requirements)`);
      for (const id of B) if (!rubricIds.has(id)) fail('K6-15', `${where}: layer B names "${id}", not an item of ${RUBRIC}`);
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
    const qMark = new RegExp(rt.evidence.questionMark, 'g');
    const noQuestions = new RegExp(rt.noQuestions, 'i');
    for (const m of members) {
      const s = byId.get(m.id);
      if (String(m.id).startsWith('deck-')) fail('K6-11', `regression member ${m.id} is a deck-* scenario: pilot deck members go to routes.regression.deck`);
      if (!s) continue;
      if (s.route !== rt.route) fail('K6-11', `non-deck regression member ${m.id} must carry route ${rt.route}, got ${JSON.stringify(s.route)}`);
      const req = String(s.request || '').toLowerCase();
      if (m.trigger === 'question') {
        if (noQuestions.test(req)) fail('K6-11', `${m.id}: trigger question, but the request forbids questions — intent.md need not load (SKILL.md:120)`);
        const asked = Number((((table[m.id] || {}).expected_output) || {}).questions_to_ask) >= 1;
        const required = fixtures.filter((f) => f.id === m.id && f.expectedPass === true && !evaluateScenario(s, f.output).length)
          .some((f) => evaluateScenario(s, f.output.replace(qMark, '.')).length > 0);
        if (!asked && !required) fail('K6-11', `${m.id}: trigger question has no positive evidence (#101): ${TABLE} scenario_rows gives questions_to_ask < 1, and no passing offline sample of it fails once its questions become statements (? → .)`);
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
  const fails = (scn, text) => evaluateScenario(scn, text).length > 0;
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
    const base = fixtures.find((f) => f.id === id && f.name === spec.base);
    if (!base) fail('K6-20', `${id}: base fixture "${String(spec.base).slice(0, 40)}…" not found`);
    else {
      if (base.expectedPass !== false) fail('K6-20', `${id}: the base fixture must be expectedPass:false`);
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
        if (variants.length < 4) fail('K6-22', `${id}: forbidden ${b.id} has ${variants.length} variant(s); a family of at least 4 over the formatting axes is required (#97 п.4)`);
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
    const preLines = parts.pre.split('\n').filter((l) => l.trim());
    if (preLines.length > 1) throw new Error('the sample holds more than one line above the fence');
    const L = preLines[0] || null;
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
      let pre;
      if (o.place === 'underLine') pre = L ? `${L}\n${li}\n\n` : `${li}\n`;
      else if (o.place === 'afterBlank') pre = L ? `${L}\n\n${li}\n\n` : `${li}\n\n`;
      else if (o.place === 'aboveLine') pre = L ? `${li}\n\n${L}\n\n` : `${li}\n\n\n`;
      else throw new Error(`unknown place ${o.place}`);
      out.push({ name: vname(o), text: `${pre}${parts.open}${parts.body}${parts.post}` });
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
  } else throw new Error(`unknown kind ${b.kind}`);
  return out;
}
function applyEdit(c, text) {
  if (typeof c.prepend === 'string') return `${c.prepend}${text}`;
  if (typeof c.append === 'string') return `${text}${c.append}`;
  const rx = new RegExp(c.from, 'im');
  if (!rx.test(text)) throw new Error(`anchor ${c.from} not in the sample`);
  return text.replace(rx, () => c.to);
}

finish();
