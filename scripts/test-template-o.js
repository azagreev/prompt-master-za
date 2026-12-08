#!/usr/bin/env node
'use strict';

// K6 template-o (docs/specs/0003, таблица «Нарезка», строка K6; 0002 «Template O:
// что добавляется», AC-5, AC-8, AC-10). Offline; no model calls.
//
// Contract: tests/contract/template-o.json. Every failure carries its tag:
//   [K6-00] the contract itself is not degenerate (a check over nothing passes nothing)
//   [K6-01] Template O fenced block = the pinned block, line for line
//   [K6-02] every pinned K6 paragraph stands as a paragraph of Template O
//   [K6-03] field order and the existing fields kept (0002: «существующие поля сохраняются»)
//   [K6-04] Delivery options = the Density profiles of references/presentations.md
//   [K6-05] the check note: below the fence, never inside, points to Template M and PM-052 (targets exist)
//   [K6-06] the What you'll get line: above the fence, a pointer to Sections, no second slide list
//   [K6-07] the presentations.md sections the Delivery and Narrative paragraphs name exist
//   [K6-08] PM-047 section = the pinned lines (AC-8)
//   [K6-09] PM-047 invariants: symptoms in Applies when, repair starts with the deck template and refers to PM-015/PM-048/PM-066
//   [K6-10] routes.json: the regression route («SKILL.md + intent.md»), shape via scripts/live/lib.js loadRoutes,
//           its intent.md section opens with the skill's loader
//   [K6-11] the regression of the wave = the 10 pinned ids: 3 pilot deck scenarios (CJ-02, CJ-11, CJ-12) on
//           their own routes, 7 non-deck scenarios on route regression whose request must load intent.md
//           (SKILL.md:120); only those 7 carry route regression; no other non-deck route
//   [K6-12] the Template O route loads template O
//   [K6-13] expectedLoads.regression of tests/contract/live-harness.json = routes.json regression (labels),
//           and every non-deck member builds (scripts/live/lib.js buildTask) with exactly that row
//   [K6-14] K6 leaves the K1 text of Template O as it is (Card count target line, Surface setup, Card count is a target)
//   [K6-15] AC-10: every K6 rule of Template O carries exactly one status (pinned) and a check layer that exists
//   [K6-16] nothing of K7–K11 leaks into Template O (Questions, message → chart, Data grounding, adapters)
//   [K6-20] every mustMatch of a K6 scenario fails on its base sample (answer of main, без поведения)
//   [K6-21] each requirement is enforced: the minimal sample without it fails
//   [K6-22] each forbidden shape is caught: the spoiled minimal sample fails
//   [K6-23] a degenerate answer never passes (empty, empty fence, Template O pasted as is)
//
// Scenario schema, regex semantics and route shape are not restated here: they
// come from scripts/golden-assertions.js (validateScenarios, evaluateScenario)
// and scripts/live/lib.js (loadRoutes). Rules by the deck- prefix (tier, route,
// AC pairs, minimal samples) stay in scripts/test-golden-regex.js.

const fs = require('fs');
const path = require('path');
const { evaluateScenario, validateScenarios } = require('./golden-assertions');
const { loadRoutes, buildTask } = require('./live/lib');

const ROOT = path.resolve(__dirname, '..');
const SKILL = 'plugins/prompt-master/skills/prompt-master';
const TEMPLATES = `${SKILL}/references/templates.md`;
const PRESENTATIONS = `${SKILL}/references/presentations.md`;
const PATTERN_INDEX = `${SKILL}/references/patterns/index.json`;
const INTENT = `${SKILL}/references/intent.md`;
const SECTIONS_MAP = 'tests/contract/presentations-sections.json';
const RUBRIC = 'tests/skill-evals/review-rubric.json';
const SOURCES = 'docs/sources.md';
const CONTRACT = 'tests/contract/template-o.json';

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n?/g, '\n');
const readJson = (rel) => JSON.parse(read(rel));
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const problems = [];
const fail = (tag, msg) => problems.push(`[${tag}] ${msg}`);

function section(text, heading, level = 2) {
  const m = text.match(new RegExp(`^${'#'.repeat(level)} ${esc(heading)}\\s*$`, 'm'));
  if (!m) return null;
  const tail = text.slice(m.index + m[0].length);
  const next = tail.match(new RegExp(`^#{1,${level}}\\s+`, 'm'));
  return text.slice(m.index, m.index + m[0].length + (next ? next.index : tail.length));
}

function firstFence(sectionText) {
  const m = sectionText.match(/^```[^\n]*\n([\s\S]*?)\n```\s*$/m);
  return m ? m[1].split('\n') : null;
}

const paragraphsOf = (text) => text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
const loadLabel = (cmd) => ['pm-load.js', ...cmd.map((a) => (/[\s"]/.test(a) ? JSON.stringify(a) : a))].join(' ');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

let contract;
try { contract = readJson(CONTRACT); } catch (e) { fail('K6-00', `${CONTRACT} is not readable JSON: ${e.message}`); }

if (contract) {
  const to = contract.templateO || {};
  const pm = contract.pm047 || {};
  const rt = (contract.routes || {}).regression || {};
  const golden = ((contract.golden || {}).scenarios) || {};

  // [K6-00] degenerate contract: nothing to compare must not read as green.
  if (!Array.isArray(to.block) || to.block.length < 10) fail('K6-00', 'templateO.block must list the pinned Template O block lines');
  const paras = to.paragraphs || {};
  const rules = to.rules || {};
  const ruleKeys = Object.keys(rules).filter((k) => !k.startsWith('_'));
  if (Object.keys(paras).length < 7) fail('K6-00', 'templateO.paragraphs must hold the pinned K6 rules (Key message, Delivery, Narrative, claim titles, Closing, check note, What you\'ll get)');
  for (const key of Object.keys(paras)) if (typeof paras[key] !== 'string' || paras[key].length < 40) fail('K6-00', `templateO.paragraphs.${key} must hold the pinned paragraph`);
  if (!ruleKeys.length) fail('K6-00', 'templateO.rules must give every K6 rule its status and check layer (AC-10)');
  const keep = to.keepK1 || {};
  if (typeof keep.line !== 'string' || !Array.isArray(keep.paragraphs) || !keep.paragraphs.length) fail('K6-00', 'templateO.keepK1 must pin the K1 line and paragraphs');
  if (!Array.isArray((to.noLeak || {}).fragments) || !to.noLeak.fragments.length) fail('K6-00', 'templateO.noLeak must list the K7–K11 fragments');
  if (!Array.isArray(to.fieldOrder) || to.fieldOrder.length < 10) fail('K6-00', 'templateO.fieldOrder must list the fields');
  if (!Array.isArray(pm.lines) || pm.lines.length < 5) fail('K6-00', 'pm047.lines must list the pinned PM-047 lines');
  if (!rt.route || !Number.isInteger(rt.size) || !Array.isArray(rt.members) || !Array.isArray(rt.deck)) fail('K6-00', 'routes.regression needs route, size, deck and members');
  else if (rt.members.length + rt.deck.length !== rt.size) fail('K6-11', `routes.regression lists ${rt.members.length + rt.deck.length} ids (deck ${rt.deck.length} + non-deck ${rt.members.length}), the regression of the wave is ${rt.size} (0003)`);
  if (Object.keys(golden).length < 2) fail('K6-00', 'golden.scenarios must list the K6 scenarios (CJ-03: read and no-data)');

  // ---------------------------------------------------------- Template O text
  const templates = read(TEMPLATES);
  const tO = section(templates, to.heading || 'Template O — Deck / Presentation Brief');
  if (!tO) fail('K6-01', `templates.md has no section "## ${to.heading}"`);
  else {
    const block = firstFence(tO);
    if (!block) fail('K6-01', 'Template O has no fenced block');
    else if (Array.isArray(to.block) && !same(block, to.block)) {
      const i = to.block.findIndex((l, k) => block[k] !== l);
      const at = i === -1 ? to.block.length : i;
      fail('K6-01', `Template O block differs from ${CONTRACT} at line ${at + 1}: got ${JSON.stringify(block[at])}, pinned ${JSON.stringify(to.block[at])}`);
    }
    const own = paragraphsOf(tO);
    for (const [key, text] of Object.entries(paras)) {
      if (typeof text === 'string' && !own.includes(text.trim())) fail('K6-02', `Template O has no paragraph equal to templateO.paragraphs.${key}: ${JSON.stringify(text.slice(0, 70))}…`);
    }

    // [K6-03] order and presence of fields in the block as it stands in templates.md.
    if (block && Array.isArray(to.fieldOrder)) {
      const pos = to.fieldOrder.map((f) => block.findIndex((l) => l.startsWith(`${f}:`) || l.startsWith(`${f} (`)));
      to.fieldOrder.forEach((f, i) => { if (pos[i] === -1) fail('K6-03', `Template O block has no field "${f}"`); });
      for (const f of ['Role', 'Audience', 'Goal / outcome', 'Sections', 'Tone', 'Text density', 'Visuals', 'Exclusions', 'Language', 'Data', 'Key message', 'Delivery', 'Narrative', 'Closing']) {
        if (!to.fieldOrder.includes(f)) fail('K6-03', `fieldOrder drops the field "${f}" (0002: existing fields stay; K6 adds Key message, Delivery, Narrative, Closing)`);
      }
      const present = pos.filter((p) => p !== -1);
      if (present.some((p, i) => i && p < present[i - 1])) fail('K6-03', `Template O fields are out of order: ${to.fieldOrder.join(' < ')}`);
    }

    // [K6-04] Delivery options = Density profiles.
    const inv = to.invariants || {};
    const pres = read(PRESENTATIONS);
    const density = section(pres, inv.densitySection || 'Density');
    const deliveryLine = (block || []).find((l) => l.startsWith(`${inv.deliveryField || 'Delivery'}:`));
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
      return own.find((p) => lead.length > 3 && p.startsWith(lead)) || null;
    };
    for (const [tag, spec] of [['K6-05', inv.check], ['K6-06', inv.whatYouGet]]) {
      if (!spec) { fail(tag, 'invariant missing in the contract'); continue; }
      const p = paraIn(spec.paragraph);
      if (!p) { fail(tag, `Template O has no "${spec.paragraph}" paragraph`); continue; }
      for (const must of spec.must || []) if (!p.includes(must)) fail(tag, `the "${spec.paragraph}" paragraph must say "${must}"`);
    }
    {
      const p = paraIn('check') || '';
      if (/\binside (?:the )?(?:fence|prompt)\b/i.test(p.replace(/never inside it|puts these checks inside the prompt/g, ''))) fail('K6-05', 'the check note is sent inside the fence');
      const tm = section(templates, (inv.pointers || {}).templateM ? inv.pointers.templateM.heading : 'Template M — Agentic Task Brief');
      if (!tm || !tm.includes(inv.pointers.templateM.must)) fail('K6-05', `pointer target gone: Template M must hold "${inv.pointers.templateM.must}"`);
      const idx = readJson(PATTERN_INDEX).patterns.find((r) => r.id === inv.pointers.pattern);
      if (!idx || idx.status !== 'active') fail('K6-05', `pointer target gone: ${inv.pointers.pattern} is not an active pattern`);
    }
    {
      const p = paraIn('whatYouGet') || '';
      if (/below the fence/i.test(p)) fail('K6-06', 'the What you\'ll get line is sent below the fence');
    }
    // [K6-07] sections named by the Delivery and Narrative paragraphs exist in presentations.md.
    for (const ref of inv.sectionRefs || []) {
      const p = paraIn(ref.paragraph) || '';
      if (!section(pres, ref.heading)) fail('K6-07', `presentations.md has no "## ${ref.heading}" section`);
      if (!p.includes(`"${ref.heading}"`)) fail('K6-07', `the ${ref.paragraph} paragraph does not name the "${ref.heading}" section`);
    }
    for (const key of Object.keys(paras)) {
      for (const m of (paraIn(key) || '').matchAll(/presentations\.md \\?"([^"\\]+)\\?"/g)) if (!section(pres, m[1])) fail('K6-07', `the ${key} paragraph loads "${m[1]}", not a section of presentations.md`);
    }

    // [K6-14] the K1 text stays as it is.
    if (typeof keep.line === 'string' && block && !block.includes(keep.line)) fail('K6-14', `K6 changed the K1 line of the Template O block: ${JSON.stringify(keep.line)} is gone`);
    for (const p of keep.paragraphs || []) if (!own.includes(p.trim())) fail('K6-14', `K6 changed a K1 paragraph of Template O: ${JSON.stringify(p.slice(0, 60))}…`);

    // [K6-15] AC-10: one status per K6 rule, a check layer that exists.
    {
      const map = readJson(SECTIONS_MAP);
      const statusTag = new RegExp(`\\[(${map.statuses.join('|')})\\b[^\\]]*\\]`, 'g');
      const rubricIds = new Set((readJson(RUBRIC).rubric_items || []).map((i) => i.item_id));
      const goldenReqs = new Set(Object.values(golden).flatMap((g) => (g.requirements || []).map((r) => r.id)));
      const sourceRows = (() => {
        const lines = read(SOURCES).split('\n');
        const at = lines.findIndex((l) => /^\|\s*Rule \(section\)\s*\|\s*Status\s*\|\s*Layer\s*\|\s*Source\s*\|/.test(l));
        const rows = [];
        for (let i = at + 2; at >= 0 && i < lines.length && /^\|/.test(lines[i]); i++) rows.push({ line: lines[i], status: ((lines[i].split('|')[2] || '').trim().match(/^[a-z]+/) || [''])[0] });
        return rows;
      })();
      for (const key of Object.keys(paras)) if (!ruleKeys.includes(key)) fail('K6-15', `the K6 rule "${key}" has no status and check layer in templateO.rules (AC-10)`);
      for (const key of ruleKeys) {
        const r = rules[key] || {};
        if (!Object.prototype.hasOwnProperty.call(paras, key)) { fail('K6-15', `templateO.rules.${key} names no pinned paragraph`); continue; }
        const p = paraIn(key);
        if (p) {
          const tags = [...p.matchAll(statusTag)].map((m) => m[0]);
          if (!tags.length) fail('K6-15', `the ${key} rule of Template O carries no status [${map.statuses.join('|')}] (AC-10)`);
          else if (tags.length > 1) fail('K6-15', `the ${key} rule of Template O carries ${tags.length} statuses, exactly one is allowed (AC-10): ${tags.join(' ')}`);
          else if (tags[0] !== r.status) fail('K6-15', `the ${key} rule carries ${tags[0]}, pinned ${r.status}`);
        }
        const kind = (String(r.status).match(/^\[([a-z]+)/) || [])[1];
        if (!map.statuses.includes(kind)) fail('K6-15', `templateO.rules.${key}.status ${JSON.stringify(r.status)} is not one of ${map.statuses.join(', ')}`);
        if (['research', 'practice', 'heuristic'].includes(kind)) {
          if (!r.key || !String(r.status).includes(r.key)) fail('K6-15', `templateO.rules.${key}: a ${kind} status needs key, the source named in the tag`);
          else if (!sourceRows.some((row) => row.status === kind && row.line.includes(r.key))) fail('K6-15', `the ${key} rule: no ${kind} row citing "${r.key}" in the method rules table of ${SOURCES} (AC-10)`);
        }
        const A = ((r.layers || {}).A) || [];
        const B = ((r.layers || {}).B) || [];
        if (!A.length && !B.length) fail('K6-15', `the ${key} rule has no check layer (A or B, AC-10)`);
        for (const id of A) if (!goldenReqs.has(id)) fail('K6-15', `the ${key} rule: layer A names "${id}", not a requirement of the K6 golden (golden.scenarios.*.requirements)`);
        for (const id of B) if (!rubricIds.has(id)) fail('K6-15', `the ${key} rule: layer B names "${id}", not an item of ${RUBRIC}`);
      }
    }

    // [K6-16] nothing of K7–K11 in Template O.
    for (const frag of ((to.noLeak || {}).fragments) || []) if (tO.includes(frag)) fail('K6-16', `Template O holds "${frag}" — a later piece's text (K7–K11) leaked into K6`);
  }

  // ---------------------------------------------------------------- PM-047
  {
    const shard = read(pm.file);
    const m = shard.match(new RegExp(`^## ${esc(pm.heading)}\\s*$([\\s\\S]*?)(?=^##\\s|^<a id=|(?![\\s\\S]))`, 'm'));
    if (!m) fail('K6-08', `${pm.file} has no "## ${pm.heading}"`);
    else {
      const lines = m[1].split('\n').map((l) => l.trim()).filter(Boolean);
      if (Array.isArray(pm.lines) && !same(lines, pm.lines)) {
        const i = pm.lines.findIndex((l, k) => lines[k] !== l);
        const at = i === -1 ? pm.lines.length : i;
        fail('K6-08', `PM-047 differs from ${CONTRACT} at line ${at + 1}: got ${JSON.stringify((lines[at] || '').slice(0, 90))}`);
      }
      const inv = pm.invariants || {};
      const applies = (lines.find((l) => l.startsWith('**Applies when:**')) || '');
      const repair = (lines.find((l) => l.startsWith('**Repair:**')) || '');
      for (const s of inv.appliesWhen || []) if (!applies.includes(s)) fail('K6-09', `PM-047 Applies when lacks "${s}"`);
      if (!repair.replace('**Repair:**', '').trim().startsWith(inv.repairStarts)) fail('K6-09', `PM-047 repair must start with "${inv.repairStarts}"`);
      for (const s of [...(inv.repairRefs || []), ...(inv.repairMust || [])]) if (!repair.includes(s)) fail('K6-09', `PM-047 repair lacks "${s}"`);
    }
  }

  // ---------------------------------------------------------------- routes
  const scenarios = readJson('tests/golden/scenarios.json').scenarios;
  const defErrors = validateScenarios(scenarios);
  if (defErrors.length) fail('K6-11', `scenarios.json is not valid for scripts/golden-assertions.js: ${defErrors.slice(0, 3).join('; ')}`);
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const byId = new Map(scenarios.filter(Boolean).map((s) => [s.id, s]));
  const members = Array.isArray(rt.members) ? rt.members : [];
  const deckMembers = Array.isArray(rt.deck) ? rt.deck : [];
  let routes = null;
  try { routes = loadRoutes(path.join(ROOT, 'scripts/live/routes.json')); } catch (e) { fail('K6-10', `scripts/live/routes.json: ${e.code || ''} ${e.message}`); }
  if (routes) {
    if (!own(routes, rt.route)) fail('K6-10', `routes.json has no regression route "${rt.route}" («SKILL.md + intent.md», 0003 K6)`);
    else {
      const r = routes[rt.route];
      if (!same(r.load, rt.load)) fail('K6-10', `route ${rt.route} load ${JSON.stringify(r.load)}, expected ${JSON.stringify(rt.load)}`);
      const forbid = r.forbid || [];
      for (const c of rt.forbid || []) if (!forbid.some((f) => same(f, c))) fail('K6-10', `route ${rt.route} must forbid ${JSON.stringify(c)}`);
      if (r.load.some((c) => c[0] === 'section' && /presentations\.md$/.test(c[1]))) fail('K6-10', `route ${rt.route} loads presentations.md`);
    }
    // The pinned section of intent.md opens with the skill's own loader (decision 2: exact heading).
    for (const c of rt.load || []) {
      if (c[0] !== 'section') continue;
      try {
        const loader = require(path.join(ROOT, SKILL, 'references/scripts/pm-load.js'));
        const got = loader.section(c[1], c[2]);
        if (!got || got.heading !== c[2]) fail('K6-10', `pm-load.js section ${c[1]} "${c[2]}" opened ${JSON.stringify(got && got.heading)}`);
      } catch (e) { fail('K6-10', `pm-load.js section ${c[1]} "${c[2]}" is refused: ${e.message}`); }
    }
    const t = (contract.routes || {}).templateO || {};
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
    // [K6-11] the regression of the wave (decision 1): exactly the pinned ids.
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
    const noQuestions = new RegExp(rt.noQuestions || '(?!)', 'i');
    for (const m of members) {
      const s = byId.get(m.id);
      if (String(m.id).startsWith('deck-')) fail('K6-11', `regression member ${m.id} is a deck-* scenario: pilot deck members go to routes.regression.deck`);
      if (!s) continue;
      if (s.route !== rt.route) fail('K6-11', `non-deck regression member ${m.id} must carry route ${rt.route}, got ${JSON.stringify(s.route)}`);
      const req = String(s.request || '').toLowerCase();
      if (m.trigger === 'question') { if (noQuestions.test(req)) fail('K6-11', `${m.id}: trigger question, but the request forbids questions — intent.md need not load (SKILL.md:120)`); }
      else if (m.trigger === 'taste') { if (!tasteWords.some((w) => req.includes(w))) fail('K6-11', `${m.id}: trigger taste, but the request holds no word of the Taste vocabulary of intent.md (SKILL.md:120)`); }
      else fail('K6-11', `${m.id}: trigger must be question or taste (the SKILL.md:120 condition that loads intent.md), got ${JSON.stringify(m.trigger)}`);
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
  const fixtures = readJson('tests/golden/offline-fixtures.json').fixtures;
  const blockO = tO ? (firstFence(tO) || []).join('\n') : '';
  for (const [id, spec] of Object.entries(golden)) {
    const s = scenarios.find((x) => x.id === id);
    if (!s) { fail('K6-20', `scenario ${id} is missing from tests/golden/scenarios.json`); continue; }
    if (!Array.isArray(s.ac) || !s.ac.includes('AC-5')) fail('K6-20', `${id} must name AC-5 in "ac"`);
    const base = fixtures.find((f) => f.id === id && f.name === spec.base);
    if (!base) fail('K6-20', `${id}: base fixture "${String(spec.base).slice(0, 40)}…" not found`);
    else {
      if (base.expectedPass !== false) fail('K6-20', `${id}: the base fixture must be expectedPass:false`);
      (s.mustMatch || []).forEach((p, i) => {
        if (!evaluateScenario({ id, mustMatch: [p] }, base.output).length) fail('K6-20', `${id}: mustMatch[${i}] passes on the base answer (main) — it does not detect the new behaviour`);
      });
    }
    const minimal = fixtures.filter((f) => f.id === id && f.minimal === true && f.expectedPass === true);
    if (!minimal.length) { fail('K6-21', `${id}: no minimal-by-AC sample`); continue; }
    for (const f of minimal) {
      if (evaluateScenario(s, f.output).length) { fail('K6-21', `${id}: the minimal sample "${f.name.slice(0, 40)}…" fails the scenario`); continue; }
      for (const r of spec.requirements || []) {
        const rx = new RegExp(r.strip, 'gi');
        if (!rx.test(f.output)) { fail('K6-21', `${id}: requirement ${r.id} is absent from the minimal sample`); continue; }
        if (!evaluateScenario(s, f.output.replace(new RegExp(r.strip, 'gi'), '')).length) fail('K6-21', `${id}: requirement ${r.id} is not enforced — the minimal sample without it still passes`);
      }
      for (const b of spec.forbidden || []) {
        let spoiled;
        if (b.kind === 'copyIntoFence') {
          const rx = new RegExp(b.line, 'i');
          const m = f.output.match(rx);
          const open = f.output.indexOf('```');
          const close = open === -1 ? -1 : f.output.indexOf('\n```', f.output.indexOf('\n', open));
          if (!m || close === -1 || m.index < close) { fail('K6-22', `${id}: forbidden ${b.id} cannot be built from the minimal sample`); continue; }
          spoiled = `${f.output.slice(0, close)}\n${m[0]}${f.output.slice(close)}`;
        } else {
          const rx = new RegExp(b.from, 'i');
          if (!rx.test(f.output)) { fail('K6-22', `${id}: forbidden ${b.id} anchor not in the minimal sample`); continue; }
          spoiled = f.output.replace(rx, b.to);
        }
        if (spoiled === f.output) { fail('K6-22', `${id}: forbidden ${b.id} changed nothing`); continue; }
        if (!evaluateScenario(s, spoiled).length) fail('K6-22', `${id}: forbidden ${b.id} is not caught — the spoiled sample passes`);
      }
    }
    for (const d of spec.degenerate || []) {
      const text = d === 'template:O' ? `\`\`\`\n${blockO}\n\`\`\`` : d;
      if (!evaluateScenario(s, text).length) fail('K6-23', `${id}: the degenerate answer ${JSON.stringify(d.slice(0, 20))} passes`);
    }
  }
}

if (problems.length) {
  for (const p of problems) console.error(`FAIL ${p}`);
  console.error(`\n${problems.length} K6 template-o problem(s)`);
  process.exit(1);
}
console.log('OK: K6 template-o contracts hold (Template O text, PM-047, regression route, K6 golden)');
