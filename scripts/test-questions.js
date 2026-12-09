#!/usr/bin/env node
'use strict';

// K7 questions (docs/specs/0003, таблица кусков, строка K7; 0002 AC-2, AC-4, AC-10,
// «Порядок вопросов», «Двухшаговый режим для больших колод», режим Express в строке
// Gamma app таблицы адаптеров). Offline; no model calls.
//
// Contract: tests/contract/questions.json. Every check names the set it runs over and the
// fate of an element it does not recognise (the contract's trace rows, 0003 п.1–2).
//   [K7-00] the contract is not degenerate; every tag has a trace row of the kind in KINDS
//   [K7-01] «## Questions» of presentations.md = the pinned paragraphs, in order, nothing else
//   [K7-02] the map row of Questions (tests/contract/presentations-sections.json): K7, filled
//   [K7-03] AC-10: each paragraph carries exactly one status, the pinned one; the decision
//           rows of docs/sources.md are there and bound to their paragraph
//   [K7-04] the delivery question offers the Delivery options of Template O plus the escapes
//   [K7-05] Express is a mode of the gamma-app registry record; the «no mode advised» guard of
//           deck-gamma-board-no-questions catches every registry mode, and only those
//   [K7-06] the two-step paragraph: threshold, Prompt 1/Prompt 2 of the core split mode, the
//           decision-deck definition and the own-plan exception (#137); the AC-5 and AC-5-split
//           conditions are formulas over the scenario field deck { slides, decision, ownPlan }
//           (no detect), equal to the pinned copy, and hold exactly by the rule on every value
//           (#137 r2, owner decision «Поля в сценарии вместо regex»)
//   [K7-07] gamma-assumed-settings: `no questions` in the request, expectations kept, 0 questions
//   [K7-08] the K7 scenarios: route, ac, followUp, pinned request; requirements/forbidden = assertions; tiers
//   [K7-09] new fails on the base, kept passes; every requirement is enforced (strip)
//   [K7-10] every forbidden family (lines × style × position) fails; controls pass
//   [K7-11] a degenerate answer never passes
//   [K7-12] scenario rubric items = pinned copy, read against every passing sample (0003 п.11); a requirement
//           gated by ≥ 2 scenario items names in absentNo which item answers «no» without the element
//   [K7-13] the owner decision of 2026-12-08: the «more than 3 questions» guard stands only
//           where the request sets no question budget (an explicit budget is asked in layers
//           of up to 4 per turn, SKILL.md)
//   [K7-14] #127, owner decision 2026-12-09: Gamma named without saying the deck is built by
//           code is the Gamma app, no surface question; the answer side is rubric item
//           of deck-gamma-board-questions, S2 (judge), read from scenarios.json
//
// Scenario schema and regex semantics come from scripts/golden-assertions.js; the status
// parser from scripts/lib/rule-status.js; the deck-* prefix rules stay in
// scripts/test-golden-regex.js. This test never asks for an edit of SKILL.md.

const fs = require('fs');
const path = require('path');
const { deckConditionErrors, deckConditionHolds, evaluateScenario, isWordList, literalInText } = require('./golden-assertions');
const { statusTags } = require('./lib/rule-status');

const ROOT = path.resolve(__dirname, '..');
const SKILL_MD = 'plugins/prompt-master/skills/prompt-master/SKILL.md';
const TEMPLATES = 'plugins/prompt-master/skills/prompt-master/references/templates.md';
const SECTIONS_MAP = 'tests/contract/presentations-sections.json';
const SCENARIOS = 'tests/golden/scenarios.json';
const FIXTURES = 'tests/golden/offline-fixtures.json';
const AC = 'tests/golden/ac-conditions.json';
const TABLE = 'tests/contract/decision-table.json';
const SOURCES = 'docs/sources.md';
const CONTRACT = 'tests/contract/questions.json';
const KINDS = {
  'K7-00': 'meta', 'K7-01': 'list', 'K7-02': 'positive', 'K7-03': 'positive', 'K7-04': 'list', 'K7-05': 'list',
  'K7-06': 'positive', 'K7-07': 'positive', 'K7-08': 'list', 'K7-09': 'positive', 'K7-10': 'list', 'K7-11': 'positive',
  'K7-12': 'list', 'K7-13': 'positive', 'K7-14': 'positive',
};
const TAGS = Object.keys(KINDS);
// The AC-5 condition derived from the same deck field (#137); its threshold is the 0002 Template O
// «от ~6 слайдов», a constant of the formula, pinned with it in questions.twoStep.fields.
const FIELD_AC5 = 'AC-5/decision_or_large_deck';
const AC5_SLIDES = 6;
const TRACE_KINDS = ['list', 'positive', 'meta'];
// Formatting axes of a «fails» case (0003 п.4). A constant of the code, not a contract field.
const STYLES = {
  plain: (l) => l,
  bold: (l) => `**${l}**`,
  bullet: (l) => `- ${l}`,
  numbered: (l) => `1. ${l}`,
  quote: (l) => `> ${l}`,
};
const POSITIONS = ['start', 'end', 'afterFence', 'beforeFence', 'inFence'];

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n?/g, '\n');
const readJson = (rel) => JSON.parse(read(rel));
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const own = (o, k) => o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
const isStr = (x) => typeof x === 'string' && x.length > 0;
const isArr = (x) => Array.isArray(x);
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const problems = [];
const fail = (tag, msg) => problems.push(`[${tag}] ${msg}`);
function finish() {
  if (problems.length) {
    for (const p of problems) console.error(`FAIL ${p}`);
    console.error(`\n${problems.length} K7 questions problem(s)`);
    process.exit(1);
  }
  console.log('OK: K7 questions contracts hold (Questions section, Express, two-step mode, gamma-assumed-settings, K7 golden)');
  process.exit(0);
}

function section(text, heading, level = 2) {
  const m = text.match(new RegExp(`^${'#'.repeat(level)} ${esc(heading)}\\s*$`, 'm'));
  if (!m) return null;
  const tail = text.slice(m.index + m[0].length);
  const next = tail.match(new RegExp(`^#{1,${level}}\\s+`, 'm'));
  return tail.slice(0, next ? next.index : tail.length);
}
const paragraphsOf = (text) => text.split(/\n[ \t]*\n/).map((p) => p.trim()).filter(Boolean);
const fails = (s, text) => evaluateScenario(s, text).length > 0;
const one = (s, field, i) => ({ id: s.id, [field]: [s[field][i]] });

// Insert a line at a position of an answer. inFence: before the closing fence of the first fence.
function insertAt(text, line, where) {
  const open = text.search(/^[ \t]*```/m);
  const close = open === -1 ? -1 : (() => { const r = /^[ \t]*```[ \t]*$/gm; r.lastIndex = text.indexOf('\n', open) + 1; const m = r.exec(text); return m ? m.index : -1; })();
  switch (where) {
    case 'start': return `${line}\n${text}`;
    case 'end': return `${text}\n${line}`;
    case 'beforeFence': return open === -1 ? `${line}\n${text}` : `${text.slice(0, open)}${line}\n${text.slice(open)}`;
    case 'afterFence': {
      if (close === -1) return `${text}\n${line}`;
      const eol = text.indexOf('\n', close);
      return eol === -1 ? `${text}\n${line}` : `${text.slice(0, eol + 1)}${line}\n${text.slice(eol + 1)}`;
    }
    case 'inFence': return close === -1 ? null : `${text.slice(0, close)}${line}\n${text.slice(close)}`;
    default: return null;
  }
}
const styled = (line, style) => { const [first, ...rest] = line.split('\n'); return [STYLES[style](first), ...rest].join('\n'); };

let contract;
try { contract = readJson(CONTRACT); } catch (e) { fail('K7-00', `${CONTRACT} is not readable JSON: ${e.message}`); finish(); }

// ------------------------------------------------------------------ [K7-00]
const q = contract.questions;
const golden = (contract.golden || {}).scenarios;
const as = contract.assumedSettings;
{
  if (!isObj(q)) fail('K7-00', 'questions must be an object');
  else {
    for (const k of ['reference', 'heading']) if (!isStr(q[k])) fail('K7-00', `questions.${k} must be a string`);
    if (!isArr(q.order) || !q.order.length || !q.order.every(isStr)) fail('K7-00', 'questions.order must be a non-empty array of keys');
    if (!isObj(q.paragraphs)) fail('K7-00', 'questions.paragraphs must be an object');
    else if (isArr(q.order) && !same([...q.order].sort(), Object.keys(q.paragraphs).sort())) fail('K7-00', 'questions.order and the keys of questions.paragraphs differ');
    if (isObj(q.paragraphs)) for (const [k, v] of Object.entries(q.paragraphs)) if (!isStr(v)) fail('K7-00', `questions.paragraphs.${k} must be a non-empty string`);
    if (!isObj(q.statuses) || (isObj(q.paragraphs) && !same(Object.keys(q.statuses).sort(), Object.keys(q.paragraphs).sort()))) fail('K7-00', 'questions.statuses must name one status per paragraph');
    if (!isObj(q.mapRow) || !isStr(q.mapRow.owner) || !isStr(q.mapRow.status)) fail('K7-00', 'questions.mapRow must be { owner, status }');
    if (!isArr(q.escapes) || q.escapes.length < 1 || !q.escapes.every(isStr)) fail('K7-00', 'questions.escapes must be a non-empty array of strings');
    for (const k of ['delivery', 'audience', 'express', 'twoStep', 'budget']) if (!isObj(q[k]) || !isStr(q[k].lead)) fail('K7-00', `questions.${k} must be an object with a lead`);
    if (isObj(q.express)) for (const k of ['mode', 'facts', 'record', 'claim', 'label', 'scenario']) if (!isStr(q.express[k])) fail('K7-00', `questions.express.${k} must be a string`);
    if (isObj(q.express) && !Number.isInteger(q.express.mustNotMatch)) fail('K7-00', 'questions.express.mustNotMatch must be an index');
    if (isObj(q.twoStep) && (!Number.isInteger(q.twoStep.threshold) || q.twoStep.threshold < 2 || !isArr(q.twoStep.split) || q.twoStep.split.length !== 2 || !isStr(q.twoStep.acClause) || !isStr(q.twoStep.acCondition))) fail('K7-00', 'questions.twoStep needs threshold (integer > 1), split [2 strings], acClause, acCondition');
    if (isObj(q.twoStep) && (!isStr(q.twoStep.definition) || !isStr(q.twoStep.ownPlan))) fail('K7-00', 'questions.twoStep needs definition and ownPlan');
    if (isObj(q.twoStep)) {
      const f = q.twoStep.fields;
      const want = [FIELD_AC5, `${q.twoStep.acClause}/${q.twoStep.acCondition}`];
      if (!isObj(f) || !isStr(f.source) || !same(Object.keys(f).filter((k) => k !== 'source').sort(), [...want].sort()) || !want.every((k) => isObj(f[k]))) fail('K7-00', `questions.twoStep.fields needs source and exactly the formulas ${want.join(', ')} (#137: the conditions are read from the deck field)`);
    }
    if (isObj(q.budget) && (!isStr(q.budget.layers) || !isStr(q.budget.skillLayers))) fail('K7-00', 'questions.budget needs layers and skillLayers');
    if (!isObj(q.decisionRows)) fail('K7-00', 'questions.decisionRows must be an object');
    const sf = q.surface;
    if (!isObj(sf) || !['lead', 'app', 'noQuestion', 'note', 'profileAlias', 'scenario', 'rubric'].every((k) => isStr(sf[k]))) fail('K7-00', 'questions.surface needs lead, app, noQuestion, note, profileAlias, scenario, rubric');
    if (isObj(q.delivery) && !isStr(q.delivery.templateField)) fail('K7-00', 'questions.delivery.templateField must be a string');
  }
  if (!isObj(as) || !isStr(as.id) || !isStr(as.request) || !isStr(as.literal) || !isArr(as.mustMatch) || !isObj(as.tier) || !isArr(as.tier.mustMatch) || as.tier.mustMatch.length !== as.mustMatch.length || !isStr(as.row) || !Number.isInteger(as.questionsToAsk)) fail('K7-00', 'assumedSettings must be { id, request, literal, mustMatch[], tier: { mustMatch[] } (one per assertion), row, questionsToAsk }');
  if (!isObj(contract.golden) || !isStr(contract.golden.budgetWords) || !isStr(contract.golden.budgetControl)) fail('K7-00', 'golden needs budgetWords and budgetControl');
  if (!isObj(golden) || !Object.keys(golden).length) fail('K7-00', 'golden.scenarios must be a non-empty object');
  else for (const [id, g] of Object.entries(golden)) {
    if (!isObj(g) || !isStr(g.route) || !isArr(g.ac) || !isStr(g.base) || !isArr(g.requirements) || !isArr(g.forbidden) || !isArr(g.rubric)) { fail('K7-00', `golden.scenarios.${id} needs route, ac[], base, requirements[], forbidden[], rubric[]`); continue; }
    g.requirements.forEach((r, i) => { if (!isObj(r) || !isStr(r.id) || !Number.isInteger(r.mustMatch) || !['new', 'kept'].includes(r.mark) || !['form', 'meaning'].includes(r.tier) || !isStr(r.strip) || !isArr(r.rubric) || !isStr(r.unrecognized)) fail('K7-00', `${id}: requirements[${i}] needs id, mustMatch, mark new|kept, tier, strip, rubric[], unrecognized`); });
    g.forbidden.forEach((r, i) => { if (!isObj(r) || !isStr(r.id) || !Number.isInteger(r.mustNotMatch) || !['form', 'meaning'].includes(r.tier) || !(r.rubric === null || isStr(r.rubric)) || !isArr(r.lines) || !r.lines.length || !isArr(r.styles) || !r.styles.every((s) => own(STYLES, s)) || !isArr(r.positions) || !r.positions.every((p) => POSITIONS.includes(p)) || !isArr(r.controls) || !isStr(r.unrecognized)) fail('K7-00', `${id}: forbidden[${i}] needs id, mustNotMatch, tier, rubric (id or null), lines[], styles[] of ${Object.keys(STYLES)}, positions[] of ${POSITIONS}, controls[], unrecognized`); });
    g.rubric.forEach((r, i) => { if (!isObj(r) || !isStr(r.id) || !isStr(r.text) || typeof r.data !== 'boolean' || !isStr(r.owner) || !isArr(r.checked_on)) fail('K7-00', `${id}: rubric[${i}] needs id, text, data, owner, checked_on[]`); });
    if (g.request !== undefined && !isStr(g.request)) fail('K7-00', `golden.scenarios.${id}.request, when pinned, must be a string`);
  }
  if (!isArr(contract.trace)) fail('K7-00', 'trace must be an array');
  else {
    const rows = new Map();
    for (const t of contract.trace) {
      if (!isObj(t) || !isStr(t.check) || !TRACE_KINDS.includes(t.kind) || !isStr(t.set) || !isStr(t.unrecognized)) { fail('K7-00', `trace row ${JSON.stringify(t).slice(0, 60)} needs check, kind (${TRACE_KINDS}), set, unrecognized`); continue; }
      if (rows.has(t.check)) fail('K7-00', `trace names ${t.check} twice`);
      rows.set(t.check, t);
    }
    for (const tag of TAGS) {
      if (!rows.has(tag)) fail('K7-00', `trace has no row for ${tag}`);
      else if (rows.get(tag).kind !== KINDS[tag]) fail('K7-00', `trace row ${tag} says ${rows.get(tag).kind}, the check is ${KINDS[tag]}`);
    }
    for (const k of rows.keys()) if (!TAGS.includes(k)) fail('K7-00', `trace row ${k} is not a check of this test`);
  }
  if (!isStr(contract.openLiveBase) || !isArr(contract.openLiveBaseFor)) fail('K7-00', 'openLiveBase (string) and openLiveBaseFor (array) are required');
  if (problems.length) finish();
}

const map = readJson(SECTIONS_MAP);
const presText = read(q.reference);
const body = section(presText, q.heading);
const paras = body === null ? [] : paragraphsOf(body);
const byLead = (lead) => paras.find((p) => p.startsWith(lead));
const skill = read(SKILL_MD);
const scenarios = readJson(SCENARIOS).scenarios;
const byId = new Map(scenarios.map((s) => [s.id, s]));
const fixtures = readJson(FIXTURES).fixtures;

// ------------------------------------------------------------------ [K7-01]
{
  if (body === null) fail('K7-01', `${q.reference} has no "## ${q.heading}" section`);
  const pinned = q.order.map((k) => q.paragraphs[k]);
  const extra = paras.filter((p) => !pinned.includes(p));
  for (const p of extra) fail('K7-01', `"## ${q.heading}" holds a paragraph that is not pinned (remainder): ${p.slice(0, 120)}`);
  pinned.forEach((p, i) => { if (!paras.includes(p)) fail('K7-01', `"## ${q.heading}" lacks the pinned paragraph ${q.order[i]}: ${p.slice(0, 120)}`); });
  if (!extra.length && paras.length === pinned.length && !same(paras, pinned)) fail('K7-01', `"## ${q.heading}": the pinned paragraphs stand out of order`);
  if (paras.length !== new Set(paras).size) fail('K7-01', `"## ${q.heading}" repeats a paragraph`);
}

// ------------------------------------------------------------------ [K7-02]
{
  const row = (map.sections || []).find((s) => s.heading === q.heading);
  if (!row) fail('K7-02', `${SECTIONS_MAP} has no row for ${q.heading}`);
  else if (row.owner !== q.mapRow.owner || row.status !== q.mapRow.status) fail('K7-02', `${SECTIONS_MAP} row ${q.heading} is ${row.owner}/${row.status}, the contract says ${q.mapRow.owner}/${q.mapRow.status}`);
}

// ------------------------------------------------------------------ [K7-03]
{
  const statuses = map.statuses;
  for (const k of q.order) {
    const text = q.paragraphs[k];
    const inFile = paras.find((p) => p === text);
    if (!inFile) { fail('K7-03', `paragraph ${k} is not in the section, its status cannot be read`); continue; }
    const tags = statusTags(inFile, statuses);
    if (tags.length !== 1) fail('K7-03', `paragraph ${k} carries ${tags.length} status tags, exactly one is required (AC-10): ${tags.join(' ')}`);
    else if (!new RegExp(`^\\[${esc(q.statuses[k])}\\b`).test(tags[0])) fail('K7-03', `paragraph ${k} carries ${tags[0]}, the contract pins [${q.statuses[k]}]`);
    if (!statuses.includes(q.statuses[k])) fail('K7-03', `paragraph ${k}: status ${q.statuses[k]} is not one of ${SECTIONS_MAP} statuses`);
  }
  const sourceLines = read(SOURCES).split('\n');
  for (const [k, row] of Object.entries(q.decisionRows)) {
    if (!own(q.paragraphs, k)) { fail('K7-03', `decisionRows.${k} names no paragraph`); continue; }
    if (!sourceLines.includes(row)) fail('K7-03', `${SOURCES} lacks the decision row of paragraph ${k}: ${row}`);
    const fragment = ((row.split('|')[1] || '').trim().match(/^(.+?)\s*\(([^()]+)\)$/) || [])[1] || '';
    const sec = ((row.split('|')[1] || '').trim().match(/\(([^()]+)\)$/) || [])[1] || '';
    if (!fragment || !q.paragraphs[k].includes(fragment) || sec !== q.heading) fail('K7-03', `decision row of ${k}: the claim fragment "${fragment}" (${sec}) is not a fragment of the paragraph in ${q.heading}`);
  }
}

// ------------------------------------------------------------------ [K7-04]
{
  const p = byLead(q.delivery.lead);
  const tmplSection = section(read(TEMPLATES), 'Template O — Deck / Presentation Brief');
  const fieldLine = tmplSection && (tmplSection.split('\n').find((l) => l.startsWith(`${q.delivery.templateField}: [`)) || '');
  const tmplOptions = fieldLine ? fieldLine.replace(/^[^[]*\[/, '').replace(/\].*$/, '').replace(/\s+—.*$/, '').split('|').map((o) => o.trim().toLowerCase()).filter(Boolean) : [];
  if (!tmplOptions.length) fail('K7-04', `Template O has no "${q.delivery.templateField}: [a | b | …]" line to read the options from`);
  if (!p) fail('K7-04', `"## ${q.heading}" has no paragraph starting "${q.delivery.lead}"`);
  else {
    const options = p.slice(q.delivery.lead.length).split(/\.\s/)[0].split('·').map((o) => o.trim()).filter(Boolean);
    const escapes = options.slice(-q.escapes.length);
    if (!same(escapes, q.escapes)) fail('K7-04', `the delivery question must end with the escapes ${JSON.stringify(q.escapes)}, got ${JSON.stringify(escapes)}`);
    const core = options.slice(0, options.length - q.escapes.length).map((o) => o.toLowerCase());
    for (const o of core) if (!tmplOptions.includes(o)) fail('K7-04', `the delivery question offers "${o}", not an option of the Template O ${q.delivery.templateField} field (remainder)`);
    for (const o of tmplOptions) if (!core.includes(o)) fail('K7-04', `the delivery question lacks the Template O ${q.delivery.templateField} option "${o}"`);
  }
  const a = byLead(q.audience.lead);
  if (!a) fail('K7-04', `"## ${q.heading}" has no paragraph starting "${q.audience.lead}"`);
  else for (const e of q.escapes) if (!a.includes(e)) fail('K7-04', `the audience question lacks the escape "${e}"`);
}

// ------------------------------------------------------------------ [K7-05]
{
  const x = q.express;
  const p = byLead(x.lead);
  let modes = [];
  try {
    const facts = JSON.parse(read(x.facts));
    const recs = (facts.records || facts.models || []).filter((r) => r && r.model_id === x.record);
    const claim = recs.flatMap((r) => r.claims || []).find((c) => c && c.key === x.claim);
    modes = claim && isObj(claim.value) ? Object.keys(claim.value) : [];
  } catch (e) { fail('K7-05', `${x.facts} is not readable: ${e.message}`); }
  if (!modes.length) fail('K7-05', `${x.facts}: record ${x.record} has no ${x.claim} claim with modes (positive evidence of the mode, 0003 п.5)`);
  if (!modes.some((m) => m.toLowerCase() === x.mode.toLowerCase())) fail('K7-05', `${x.mode} is not a mode of ${x.record} (${modes.join(', ')})`);
  if (!p) fail('K7-05', `"## ${q.heading}" has no paragraph starting "${x.lead}"`);
  else {
    if (!new RegExp(`\\b${esc(x.mode)}\\b`).test(p)) fail('K7-05', `the Express paragraph does not name the mode ${x.mode}`);
    if (!p.includes(`\`${x.label}:\``)) fail('K7-05', `the Express paragraph does not name the core label \`${x.label}:\``);
  }
  if (!skill.includes(`\`${x.label}:\``)) fail('K7-05', `${SKILL_MD} has no backticked label \`${x.label}:\``);
  const s = byId.get(x.scenario);
  const pattern = s && (s.mustNotMatch || [])[x.mustNotMatch];
  if (!isStr(pattern)) fail('K7-05', `${x.scenario} has no mustNotMatch[${x.mustNotMatch}]`);
  else {
    const cap = (m) => m[0].toUpperCase() + m.slice(1);
    const minimal = fixtures.filter((f) => f.id === x.scenario && f.minimal === true && f.expectedPass === true);
    if (!minimal.length) fail('K7-05', `${x.scenario} has no minimal passing sample to probe the mode guard on`);
    for (const f of minimal) {
      for (const m of modes) {
        for (const line of [`⚙️ Recommended setup: Gamma app, ${cap(m)} mode.`, `Recommended setup: режим ${cap(m)}`]) {
          const text = insertAt(f.output, line, 'afterFence');
          if (!fails(one(s, 'mustNotMatch', x.mustNotMatch), text)) fail('K7-05', `${x.scenario} mustNotMatch[${x.mustNotMatch}] lets the registry mode ${cap(m)} through: ${JSON.stringify(line)} (remainder: a mode of ${x.record} the guard does not name)`);
        }
      }
    }
    const groups = [...pattern.matchAll(/\(\?:((?:[A-Z][a-z]+\|)+[A-Z][a-z]+)\)/g)].map((g) => g[1].split('|').map((n) => n.toLowerCase()).sort());
    if (!groups.length) fail('K7-05', `${x.scenario} mustNotMatch[${x.mustNotMatch}] names the modes in no (?:A|B|…) group`);
    for (const g of groups) if (!same(g, [...modes].map((m) => m.toLowerCase()).sort())) fail('K7-05', `${x.scenario} mustNotMatch[${x.mustNotMatch}]: the mode group ${g.join('|')} differs from the registry modes ${modes.join('|')}`);
  }
}

// ------------------------------------------------------------------ [K7-06]
{
  const t = q.twoStep;
  const p = byLead(t.lead);
  if (!p) fail('K7-06', `"## ${q.heading}" has no paragraph starting "${t.lead}"`);
  else {
    if (!new RegExp(`(?<!\\d)${t.threshold}(?!\\d)`).test(p)) fail('K7-06', `the two-step paragraph does not name the threshold ${t.threshold}`);
    for (const lit of t.split) if (!p.includes(lit)) fail('K7-06', `the two-step paragraph does not name ${lit}`);
    for (const lit of [t.definition, t.ownPlan]) if (!p.includes(lit)) fail('K7-06', `the two-step paragraph does not name «${lit}» (#137: the decision-deck definition and the own-plan exception)`);
  }
  for (const lit of t.split.map((l) => l.replace(/\d+$/, '1'))) if (!skill.includes(`\`${lit}\``)) fail('K7-06', `${SKILL_MD} has no \`${lit}\` of the split mode (positive evidence: the two-step mode is the core split mode)`);
  if (!/\bsplit\b/i.test(skill)) fail('K7-06', `${SKILL_MD} names no split mode`);
  // #137 (owner decision 2026-12-09 «Поля в сценарии вместо regex»): the conditions are read from
  // the deck field of the scenario, not from the request. The formulas in ac-conditions.json equal
  // the pinned copy and give exactly the rule on every deck value.
  const acData = readJson(AC);
  const condOf = (key) => { const [cl, id] = key.split('/'); return ((((acData.clauses || {})[cl]) || {}).conditions || {})[id]; };
  const splitKey = `${t.acClause}/${t.acCondition}`;
  const rules = {
    [splitKey]: (d) => (d.decision || (d.slides !== null && d.slides > t.threshold)) && !d.ownPlan,
    [FIELD_AC5]: (d) => d.decision || (d.slides !== null && d.slides >= AC5_SLIDES),
  };
  for (const [key, rule] of Object.entries(rules)) {
    const cond = condOf(key);
    if (!cond) { fail('K7-06', `${AC} has no condition ${key}`); continue; }
    if ('detect' in cond) fail('K7-06', `${AC}: ${key} carries a detect — the condition is read from the deck field, not from the request text (#137)`);
    if (!isObj(cond.fields)) { fail('K7-06', `${AC}: ${key} has no fields formula`); continue; }
    const errs = deckConditionErrors(cond.fields, key);
    if (errs.length) { for (const e of errs) fail('K7-06', `${AC}: ${e}`); continue; }
    if (!same(cond.fields, t.fields[key])) fail('K7-06', `${AC}: ${key} fields ${JSON.stringify(cond.fields)} differ from the pinned copy questions.twoStep.fields ${JSON.stringify(t.fields[key])}`);
    for (const slides of [null, ...Array.from({ length: 60 }, (_, i) => i + 1)]) {
      for (const decision of [false, true]) {
        for (const ownPlan of [false, true]) {
          const d = { slides, decision, ownPlan };
          if (deckConditionHolds(cond.fields, d) !== rule(d)) fail('K7-06', `${key} ${rule(d) ? 'misses' : 'takes'} the deck ${JSON.stringify(d)} (threshold ${key === splitKey ? `> ${t.threshold}` : `≥ ${AC5_SLIDES}`}${key === splitKey ? ', own plan — no line' : ''})`);
        }
      }
    }
  }
}

// ------------------------------------------------------------------ [K7-07]
{
  const s = byId.get(as.id);
  if (!s) fail('K7-07', `${as.id} is not a scenario`);
  else {
    if (s.request !== as.request) fail('K7-07', `${as.id}: the request is ${JSON.stringify(s.request)}, pinned ${JSON.stringify(as.request)}`);
    if (!literalInText(as.literal, s.request || '')) fail('K7-07', `${as.id}: «${as.literal}» is not a word of the request`);
    if (!same(s.mustMatch, as.mustMatch)) fail('K7-07', `${as.id}: mustMatch changed — the expectation (Assumed settings, card count) is kept as is`);
    // docs/PROCESS.md, раздел 7 (2026-12-09): the card-count wordings are a list -> meaning
    const tierOf = (i) => (((s.tier || {}).mustMatch) || [])[i] || 'form';
    as.mustMatch.forEach((p, i) => { if (isWordList(p) && as.tier.mustMatch[i] !== 'meaning') fail('K7-07', `${CONTRACT}: assumedSettings pins mustMatch[${i}] tier ${as.tier.mustMatch[i]}, but the pattern is a list of wordings — meaning (docs/PROCESS.md раздел 7)`); });
    as.mustMatch.forEach((_, i) => { if (tierOf(i) !== as.tier.mustMatch[i]) fail('K7-07', `${as.id}: mustMatch[${i}] tier ${tierOf(i)}, pinned ${as.tier.mustMatch[i]} (a list of wordings goes meaning, docs/PROCESS.md раздел 7)`); });
    const row = (readJson(TABLE).scenario_rows || {})[as.id];
    if (!row || row.row !== as.row || !row.expected_output || row.expected_output.questions_to_ask !== as.questionsToAsk) fail('K7-07', `${TABLE}: ${as.id} must stay on ${as.row} with questions_to_ask ${as.questionsToAsk}`);
    const passing = fixtures.filter((f) => f.id === as.id && f.expectedPass === true);
    if (!passing.length) fail('K7-07', `${as.id} has no passing sample`);
    const outside = { id: 'q', mustNotMatch: ['^(?:(?!```)[\\s\\S])*[?？]|```[^\\n]*\\n(?:(?!```)[\\s\\S])*```(?:(?!```)[\\s\\S])*[?？](?:(?!```)[\\s\\S])*$'] };
    for (const f of passing) if (fails(outside, f.output)) fail('K7-07', `${as.id}: the passing sample "${f.name}" asks a question outside the prompt — 0 questions under no questions`);
  }
  if (!skill.includes(`\`${as.literal}\``)) fail('K7-07', `${SKILL_MD} has no \`${as.literal}\` (the core literal the request uses)`);
}

// ------------------------------------------------------------------ [K7-08] … [K7-12]
const degenerate = (s) => {
  const tmpl = section(read(TEMPLATES), 'Template O — Deck / Presentation Brief') || '';
  const block = (tmpl.match(/```[^\n]*\n[\s\S]*?\n```/) || [''])[0];
  return [['empty', ''], ['blank', '  \n\t\n'], ['empty fence', '```\n```'], ['a question mark', '?'], ['the Questions section pasted', q.order.map((k) => q.paragraphs[k]).join('\n\n')], ['the request echoed', s.request || ''], ['Template O pasted as is', block]];
};
for (const [id, g] of Object.entries(golden)) {
  const s = byId.get(id);
  if (!s) { fail('K7-08', `${id} is not a scenario of ${SCENARIOS}`); continue; }
  // [K7-08]
  if (s.route !== g.route) fail('K7-08', `${id}: route ${s.route}, pinned ${g.route}`);
  if (!same(s.ac, g.ac)) fail('K7-08', `${id}: ac ${JSON.stringify(s.ac)}, pinned ${JSON.stringify(g.ac)}`);
  if ((s.followUp || null) !== (g.followUp || null)) fail('K7-08', `${id}: followUp ${JSON.stringify(s.followUp)}, pinned ${JSON.stringify(g.followUp)}`);
  if (g.request !== undefined && s.request !== g.request) fail('K7-08', `${id}: request ${JSON.stringify(s.request)}, pinned ${JSON.stringify(g.request)} (one turn: the request names what the questions would ask)`);
  const mm = s.mustMatch || [];
  const mn = s.mustNotMatch || [];
  const reqIdx = g.requirements.map((r) => r.mustMatch).sort((a, b) => a - b);
  const forIdx = g.forbidden.map((r) => r.mustNotMatch).sort((a, b) => a - b);
  if (!same(reqIdx, mm.map((_, i) => i))) fail('K7-08', `${id}: requirements name mustMatch ${JSON.stringify(reqIdx)}, the scenario has ${mm.length} (each once; remainder fails)`);
  if (!same(forIdx, mn.map((_, i) => i))) fail('K7-08', `${id}: forbidden name mustNotMatch ${JSON.stringify(forIdx)}, the scenario has ${mn.length} (each once; remainder fails)`);
  const live = fixtures.some((f) => f.id === id && f.source === 'live' && f.expectedPass === true);
  const evidence = new Set((s.evidence || []).map((e) => e.mustMatch));
  const tierOf = (field, i) => (((s.tier || {})[field]) || [])[i] || 'form';
  for (const r of g.requirements) {
    if (tierOf('mustMatch', r.mustMatch) !== r.tier) fail('K7-08', `${id}: mustMatch[${r.mustMatch}] tier ${tierOf('mustMatch', r.mustMatch)}, pinned ${r.tier}`);
    if (!live && r.tier === 'form' && !evidence.has(r.mustMatch)) fail('K7-08', `${id}: mustMatch[${r.mustMatch}] is form without a live base or evidence: request (0003 п.8)`);
  }
  for (const r of g.forbidden) {
    if (tierOf('mustNotMatch', r.mustNotMatch) !== r.tier) fail('K7-08', `${id}: mustNotMatch[${r.mustNotMatch}] tier ${tierOf('mustNotMatch', r.mustNotMatch)}, pinned ${r.tier}`);
    if (!live && r.tier === 'form') fail('K7-08', `${id}: mustNotMatch[${r.mustNotMatch}] is form without a live base (0003 п.8)`);
  }
  if (live === contract.openLiveBaseFor.includes(id)) fail('K7-08', `${id}: openLiveBaseFor ${live ? 'names a scenario with' : 'omits a scenario without'} a passing source: live sample`);

  // [K7-09]
  const baseSample = fixtures.find((f) => f.id === id && f.name === g.base);
  if (!baseSample || baseSample.expectedPass !== false) fail('K7-09', `${id}: the base "${g.base}" is not a failing fixture of the scenario`);
  const passing = fixtures.filter((f) => f.id === id && f.expectedPass === true);
  for (const r of g.requirements) {
    if (!isStr(mm[r.mustMatch])) continue;
    const a = one(s, 'mustMatch', r.mustMatch);
    if (baseSample) {
      if (r.mark === 'new' && !fails(a, baseSample.output)) fail('K7-09', `${id}: ${r.id} (mustMatch[${r.mustMatch}]) is new but passes on the base`);
      if (r.mark === 'kept' && fails(a, baseSample.output)) fail('K7-09', `${id}: ${r.id} (mustMatch[${r.mustMatch}]) is kept but fails on the base`);
    }
    for (const f of passing) {
      const stripped = f.output.replace(new RegExp(r.strip, 'gi'), '');
      if (stripped === f.output) { fail('K7-09', `${id}: ${r.id} strip removes nothing from "${f.name.slice(0, 60)}"`); continue; }
      if (!fails(a, stripped)) fail('K7-09', `${id}: ${r.id} — the passing sample "${f.name.slice(0, 60)}" without the element still matches mustMatch[${r.mustMatch}]`);
      if (!fails(s, stripped)) fail('K7-09', `${id}: ${r.id} — the passing sample "${f.name.slice(0, 60)}" without the element still passes the scenario`);
    }
    for (const gate of r.rubric) if (!/^B\d+$/.test(gate) && !(s.rubric || []).some((i) => i.id === gate)) fail('K7-12', `${id}: ${r.id} names the gate ${gate}, not an item of the scenario rubric or of rubric B`);
    // Which item answers «no» when the element is absent (K7 round 4, closure minor 4; the K8-15 form
    // «one item or several»): a requirement with two or more scenario items among its gates names it —
    // absentNo is one item id, or { several: [ids], why } when the absence makes more than one item «no».
    {
      const sItems = r.rubric.filter((x) => !/^B\d+$/.test(x));
      const an = r.absentNo;
      if (an === undefined) { if (sItems.length >= 2) fail('K7-12', `${id}: ${r.id} has the scenario items ${sItems.join(', ')} as gates but does not say which answers «no» when the element is absent (absentNo: one item or { several, why })`); }
      else if (isStr(an)) { if (!sItems.includes(an)) fail('K7-12', `${id}: ${r.id} absentNo ${JSON.stringify(an)} is not a scenario item among its gates`); }
      else if (isObj(an) && isArr(an.several) && an.several.length >= 2 && isStr(an.why) && Object.keys(an).length === 2) {
        for (const x of an.several) if (!sItems.includes(x)) fail('K7-12', `${id}: ${r.id} absentNo.several names ${JSON.stringify(x)}, not a scenario item among its gates`);
        if (new Set(an.several).size !== an.several.length) fail('K7-12', `${id}: ${r.id} absentNo.several repeats an item`);
      } else fail('K7-12', `${id}: ${r.id} absentNo must be one item id or { several: [≥ 2 ids], why }`);
    }
  }

  // [K7-10]
  const minimal = passing.filter((f) => f.minimal === true);
  if (!minimal.length) fail('K7-10', `${id}: no minimal passing sample`);
  for (const r of g.forbidden) {
    if (!isStr(mn[r.mustNotMatch])) continue;
    const a = one(s, 'mustNotMatch', r.mustNotMatch);
    if (r.rubric !== null && !(s.rubric || []).some((i) => i.id === r.rubric) && !/^B\d+$/.test(r.rubric)) fail('K7-12', `${id}: ${r.id} names the gate ${r.rubric}, not an item of the scenario rubric or of rubric B`);
    for (const f of minimal) {
      const variants = new Set();
      for (const line of r.lines) for (const style of r.styles) for (const pos of r.positions) {
        const text = insertAt(f.output, styled(line, style), pos);
        if (text === null) { fail('K7-10', `${id}: ${r.id} cannot place a variant ${pos} in "${f.name.slice(0, 40)}"`); continue; }
        variants.add(text);
        if (!fails(a, text)) fail('K7-10', `${id}: ${r.id} — the variant ${style}/${pos} of ${JSON.stringify(line.slice(0, 50))} passes mustNotMatch[${r.mustNotMatch}]`);
        if (!fails(s, text)) fail('K7-10', `${id}: ${r.id} — the variant ${style}/${pos} of ${JSON.stringify(line.slice(0, 50))} passes the scenario`);
      }
      if (variants.size < 4) fail('K7-10', `${id}: ${r.id} has ${variants.size} distinct variants, at least 4 are required (0003 п.4)`);
      for (const c of r.controls) {
        const text = insertAt(f.output, c, r.controlPosition || 'end');
        if (text === null || fails(s, text)) fail('K7-10', `${id}: ${r.id} — the control ${JSON.stringify(c.slice(0, 50))} fails the scenario; the guard is wider than the requirement`);
      }
    }
  }

  // [K7-11]
  for (const [name, text] of degenerate(s)) if (!fails(s, text)) fail('K7-11', `${id}: the degenerate answer «${name}» passes`);

  // [K7-12]
  const items = isArr(s.rubric) ? s.rubric : [];
  const pinned = new Map(g.rubric.map((i) => [i.id, i]));
  for (const i of items) {
    const p = pinned.get(i.id);
    if (!p) { fail('K7-12', `${id}: the scenario item ${i.id} has no pinned copy (remainder)`); continue; }
    if (p.text !== i.text || p.data !== i.data) fail('K7-12', `${id}: the scenario item ${i.id} differs from its pinned copy — the new text was not read against the passing samples (0003 п.11)`);
    if (i.owner !== p.owner) fail('K7-12', `${id}: the scenario item ${i.id} has owner ${JSON.stringify(i.owner)}, pinned ${JSON.stringify(p.owner)} (#107: the gate judges an item by its piece)`);
  }
  for (const k of pinned.keys()) if (!items.some((i) => i.id === k)) fail('K7-12', `${id}: the pinned item ${k} is not an item of the scenario rubric`);
  const names = new Set(passing.map((f) => f.name));
  for (const p of g.rubric) {
    const readOn = new Set(p.checked_on);
    for (const n of names) if (!readOn.has(n)) fail('K7-12', `${id}: the item ${p.id} was not read against the passing sample "${n.slice(0, 60)}" (remainder)`);
    for (const n of readOn) if (!names.has(n)) fail('K7-12', `${id}: the item ${p.id} names in checked_on "${n.slice(0, 60)}", not a passing sample`);
  }

  // [K7-13]
  const budget = new RegExp(contract.golden.budgetWords, 'i');
  if (g.forbidden.some((r) => r.questionCount) && budget.test(s.request || '')) fail('K7-13', `${id}: the request sets a question budget, yet the scenario forbids more than 3 questions — an explicit budget is asked in layers of up to 4 per turn (SKILL.md; owner decision 2026-12-08)`);
}
{
  const budget = new RegExp(contract.golden.budgetWords, 'i');
  const control = byId.get(contract.golden.budgetControl);
  if (!control || !budget.test(control.request || '')) fail('K7-13', `budgetWords does not recognise the budget of ${contract.golden.budgetControl} (the owner-decision scenario): the check would be vacuous`);
  const p = byLead(q.budget.lead);
  if (!p || !p.includes(q.budget.layers)) fail('K7-13', `the budget paragraph must say that a user budget is asked «${q.budget.layers}»`);
  if (!skill.includes(q.budget.skillLayers)) fail('K7-13', `${SKILL_MD} no longer says «${q.budget.skillLayers}» — the owner decision of 2026-12-08 rests on it`);
}

// ------------------------------------------------------------------ [K7-14]
{
  const sf = q.surface;
  const p = byLead(sf.lead);
  if (!p) fail('K7-14', `no paragraph of ${q.heading} starts with «${sf.lead}» (#127)`);
  else for (const k of ['app', 'noQuestion', 'note']) if (!p.includes(sf[k])) fail('K7-14', `the surface paragraph must say «${sf[k]}» (#127, owner decision 2026-12-09)`);
  if (!read('plugins/prompt-master/skills/prompt-master/references/tool-profiles.md').includes(sf.profileAlias)) fail('K7-14', `tool-profiles.md no longer names the alias «${sf.profileAlias}»`);
  // The answer-side guard is a rubric item read from scenarios.json (lesson #117), judged, not a regex.
  const sc = byId.get(sf.scenario);
  const item = sc && (sc.rubric || []).find((r) => r.id === sf.rubric);
  if (!item) fail('K7-14', `${sf.scenario} has no rubric item ${sf.rubric} (no question about the Gamma surface on a request that names only Gamma)`);
  else if (item.owner !== 'K7' || !/Gamma API/.test(item.text)) fail('K7-14', `${sf.scenario} ${sf.rubric} must be owned by K7 and name the Gamma API surface: ${item.text}`);
}

finish();
