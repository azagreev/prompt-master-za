#!/usr/bin/env node
'use strict';

// K8 `charts` (docs/specs/0003, строка K8; AC-5, AC-10; путь CJ-03) — prove
// that the K8 tests bite. Form after scripts/w1-harness/k6-prove-template-o-bites.js.
//
// It never writes inside the repository: it copies the tree into an OS temp
// directory and runs the checks there.
//
//   1. BEFORE — scripts/test-charts.js on the tree as it is is in one of three
//               known states: no K8 text yet (red on exactly MAIN_RED), the
//               round-2 text before the round-3 fixes (red on exactly R3_RED:
//               the tail of onePerConclusion and «4–5 lines» under lieflat-charts
//               are still in presentations.md and docs/sources.md) or done
//               (green). Anything else is a problem.
//   2. SAMPLE — the copy gets a sample implementation built from the contract
//               itself (tests/contract/charts.json: the Charts section from
//               charts.lines, the method rows of docs/sources.md from
//               sources.rows; the Template O block from the K6 contract block,
//               which carries the K8 lines). Then test-charts, test-template-o,
//               test-contracts and test-golden-regex must all be green.
//   3. MUTATE — each case damages one thing; the named check must fail with its
//               own message. A mutation that cannot be applied is a FAILURE,
//               never a skip. probe: 'remainder' adds an element the contract
//               list does not hold (0003 п.2).
//   4. META   — every list check of the trace has a remainder probe here.
//
// Offline: no network, no model calls, no Claude CLI.
//   node scripts/w1-harness/k8-prove-charts-bites.js

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const SKILL = 'plugins/prompt-master/skills/prompt-master';
const TEMPLATES = `${SKILL}/references/templates.md`;
const PRES = `${SKILL}/references/presentations.md`;
const SOURCES = 'docs/sources.md';
const SCENARIOS = 'tests/golden/scenarios.json';
const FIXTURES = 'tests/golden/offline-fixtures.json';
const AC = 'tests/golden/ac-conditions.json';
const MAP = 'tests/contract/presentations-sections.json';
const K6 = 'tests/contract/template-o.json';
const CONTRACT = 'tests/contract/charts.json';
const GATE = 'tests/contract/gate-pieces.json';

const TEST = 'scripts/test-charts.js';
const BASELINE = [TEST, 'scripts/test-template-o.js', 'scripts/test-contracts.js', 'scripts/test-golden-regex.js'];
const SNAP = [TEMPLATES, PRES, SOURCES, SCENARIOS, FIXTURES, AC, MAP, K6, CONTRACT, GATE, 'tests/contract/rubric-b-text.json'];
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', '.idea', '.vs']);
const MAIN_RED = ['K8-01', 'K8-03', 'K8-04', 'K8-05', 'K8-06'];
const R3_RED = ['K8-01', 'K8-04', 'K8-05'];
const ID = 'deck-sales-report-sources';

const rd = (d, f) => fs.readFileSync(path.join(d, f), 'utf8');
const wr = (d, f, s) => fs.writeFileSync(path.join(d, f), s);
const rdJson = (d, f) => JSON.parse(rd(d, f));
function editJson(d, f, fn) { const o = rdJson(d, f); fn(o); wr(d, f, `${JSON.stringify(o, null, 2)}\n`); }
function editText(d, f, find, replace) {
  const s = rd(d, f);
  const out = s.replace(find, replace);
  if (out === s) throw new Error(`anchor ${find} not found in ${f}`);
  wr(d, f, out);
}
const scenario = (o, id) => { const s = o.scenarios.find((x) => x.id === id); if (!s) throw new Error(`no scenario ${id}`); return s; };
const NEVER = '(?!)';
const ALWAYS = '[\\s\\S]*';

function chartsBody(d) {
  const text = rd(d, PRES);
  const m = text.match(/^## Charts\s*$\n([\s\S]*?)(?=^## )/m);
  if (!m) throw new Error('no ## Charts section');
  return m;
}
function setChartsLines(d, lines) {
  const text = rd(d, PRES);
  const m = chartsBody(d);
  wr(d, PRES, text.slice(0, m.index) + `## Charts\n\n${lines.join('\n')}\n\n` + text.slice(m.index + m[0].length));
}

function applySample(d) {
  const c = rdJson(d, CONTRACT);
  const charts = c.charts.lines.join('\n');
  if (!rd(d, PRES).includes(charts)) {
    // Keep table rows together, other lines as paragraphs.
    const out = [];
    for (const l of c.charts.lines) { if (out.length && !(l.startsWith('|') && out[out.length - 1].startsWith('|'))) out.push(''); out.push(l); }
    setChartsLines(d, out);
  }
  // Charts rows that the contract no longer holds go (round 3: the capacity row is split).
  const kept = rd(d, SOURCES).split('\n').filter((l) => !(/^\|[^|]*\(Charts\)\s*\|/.test(l) && !c.sources.rows.includes(l))).join('\n');
  wr(d, SOURCES, kept);
  const src = rd(d, SOURCES);
  const missing = c.sources.rows.filter((r) => !src.includes(r));
  if (missing.length) {
    const lines = src.split('\n');
    const head = lines.findIndex((l) => /^\|\s*Rule \(section\)\s*\|/.test(l));
    if (head < 0) throw new Error('no method rules table');
    let end = head + 2; while (end < lines.length && lines[end].startsWith('|')) end++;
    lines.splice(end, 0, ...missing);
    wr(d, SOURCES, lines.join('\n'));
  }
  const block = rdJson(d, K6).templateO.block.join('\n');
  if (!rd(d, TEMPLATES).includes(block)) editText(d, TEMPLATES, /(## Template O — Deck \/ Presentation Brief[\s\S]*?```\n)[\s\S]*?(\n```)/, (_, a, b) => `${a}${block}${b}`);
}

const editC = (fn) => (d) => editJson(d, CONTRACT, fn);
const editS = (fn) => (d) => editJson(d, SCENARIOS, (o) => fn(scenario(o, ID)));
const editLine = (find, to) => (d) => { const c = rdJson(d, CONTRACT); const i = c.charts.lines.findIndex((l) => l.includes(find)); if (i < 0) throw new Error(`no line ${find}`); const lines = c.charts.lines.slice(); lines[i] = to(lines[i]); const out = []; for (const l of lines) { if (out.length && !(l.startsWith('|') && out[out.length - 1].startsWith('|'))) out.push(''); out.push(l); } setChartsLines(d, out); c.charts.lines = lines; wr(d, CONTRACT, `${JSON.stringify(c, null, 2)}\n`); };

const MUTATIONS = [
  // K8-01 pinned copy
  { name: 'a Charts line is reworded in the text only', expect: '[K8-01]', apply: (d) => editText(d, PRES, 'One chart per conclusion:', 'One chart per slide:') },
  { name: 'probe: the Charts section gains a line the copy does not hold', probe: 'remainder', expect: '[K8-01] "## Charts" differs', apply: (d) => editText(d, PRES, /(^## Charts\s*\n\n)/m, '$1Use colour for emphasis [heuristic].\n\n') },
  // K8-02 map
  { name: 'the map keeps Charts a stub', expect: '[K8-02] tests/contract/presentations-sections.json: "Charts" is stub', apply: (d) => editJson(d, MAP, (o) => { o.sections.find((s) => s.heading === 'Charts').status = 'stub'; }) },
  { name: 'the map gives Charts to K3', expect: '[K8-02] tests/contract/presentations-sections.json: "Charts" owner is K3', apply: (d) => editJson(d, MAP, (o) => { o.sections.find((s) => s.heading === 'Charts').owner = 'K3'; }) },
  // K8-03 table
  { name: 'a table row is dropped with its copy', expect: '[K8-03] the chart table has no row for the relation "Spatial"', apply: (d) => { const c = rdJson(d, CONTRACT); c.charts.lines = c.charts.lines.filter((l) => !l.includes('| Spatial |')); wr(d, CONTRACT, `${JSON.stringify(c, null, 2)}\n`); applySampleForce(d); } },
  { name: 'probe: a table row with a relation outside the list', probe: 'remainder', expect: '[K8-03] the chart table has the relation "Hierarchy"', apply: editLine('| Spatial |', (l) => `${l}\n| What sits under what | Hierarchy | tree | [practice: FT Visual Vocabulary] |`) },
  { name: 'B3 bad example: change over time gets pie (text and copy)', expect: '[K8-03] rubric B3 says pie is wrong for "Change over time"', apply: editLine('| Change over time |', (l) => l.replace('line; columns', 'line, pie; columns')) },
  { name: 'B3 good example: part-to-whole loses stacked bar (text and copy)', expect: '[K8-03] rubric B3 says stacked bar is right for "Part-to-whole"', apply: editLine('| Part-to-whole |', (l) => l.replace('stacked bar, waterfall', 'treemap, waterfall')) },
  { name: 'a table row carries another status (text and copy)', expect: '[K8-03] the chart table row "Ranking" carries [heuristic]', apply: editLine('| Ranking |', (l) => l.replace('[practice: FT Visual Vocabulary]', '[heuristic]')) },
  // K8-04 rules
  { name: 'a rule changes status (text and copy)', expect: '[K8-04] the layoutApart rule carries [design]', apply: editLine('Layout stays out', (l) => l.replace('[practice: presenton]', '[design]')) },
  { name: 'a rule line carries two statuses (text and copy)', expect: '[K8-04] the oneStoryline rule carries [research: UniPPTBench] [design]', apply: editLine('Several sources make one storyline', (l) => `${l} [design]`) },
  { name: 'probe: a rule line outside charts.rules (text and copy)', probe: 'remainder', expect: '[K8-04] "## Charts" holds a rule line outside charts.rules', apply: editLine('Layout stays out', (l) => `${l}\nUse at most one accent colour per chart [heuristic].`) },
  { name: 'the B6 rule is dropped (text and copy)', expect: '[K8-04] B6 is a rubric item of K8', apply: (d) => { editC((c) => { delete c.charts.rules.oneStoryline; })(d); editLine('Several sources make one storyline', () => 'Sources are cited [design].')(d); } },
  { name: 'probe: ownedRubric gains B10 (K9)', probe: 'remainder', expect: '[K8-04] B10 is a rubric item of K8 (ownedRubric), but no Charts rule', apply: editC((c) => { c.charts.ownedRubric.push('B10'); }) },
  { name: 'a rule names a layer that is not a rubric item', expect: '[K8-04] the claimTie rule names the layer B8', apply: editC((c) => { c.charts.rules.claimTie.layers.B = ['B8']; }) },
  // K8-05 sources
  { name: 'a Charts row is gone from docs/sources.md', expect: '[K8-05] docs/sources.md lacks the Charts method row: | Several sources', apply: (d) => editText(d, SOURCES, /^\| Several sources make one storyline \(Charts\)[^\n]*\n/m, '') },
  { name: 'probe: docs/sources.md gains a Charts row outside the copy', probe: 'remainder', expect: '[K8-05] docs/sources.md has a Charts method row outside sources.rows', apply: (d) => editText(d, SOURCES, /^(\| Several sources make one storyline \(Charts\)[^\n]*\n)/m, '$1| Accent colour (Charts) | heuristic | B (B3) | this skill\'s working default |\n') },
  { name: 'a sources row names a layer of another piece (text and copy)', expect: '[K8-05] the sources row names the layer B5', apply: (d) => { editText(d, SOURCES, '| Several sources make one storyline (Charts) | research | B (B6)', '| Several sources make one storyline (Charts) | research | B (B5)'); editC((c) => { c.sources.rows = c.sources.rows.map((r) => r.replace('(Charts) | research | B (B6)', '(Charts) | research | B (B5)')); })(d); } },
  // K8-06 Template O
  { name: 'Template O loses the Data and charts line', expect: '[K8-06] plugins/prompt-master/skills/prompt-master/references/templates.md: Template O block has 0 "Data and charts:"', apply: (d) => editText(d, TEMPLATES, /^Data and charts: [^\n]*\n/m, '') },
  { name: 'probe: Template O gains a second Data and charts line', probe: 'remainder', expect: '[K8-06] plugins/prompt-master/skills/prompt-master/references/templates.md: Template O block has 2 "Data and charts:"', apply: (d) => editText(d, TEMPLATES, /^(Data and charts: [^\n]*\n)/m, '$1Data and charts: [one per card]\n') },
  { name: 'the Data and charts line moves after Closing', expect: '[K8-06] plugins/prompt-master/skills/prompt-master/references/templates.md: the Data and charts line must follow', apply: (d) => editText(d, TEMPLATES, /^(Data and charts: [^\n]*\n)(Closing: [^\n]*\n)/m, '$2$1') },
  { name: 'the Data line drops one storyline', expect: '[K8-06] plugins/prompt-master/skills/prompt-master/references/templates.md: the Data line must be', apply: (d) => editText(d, TEMPLATES, '; several sources → one storyline, each source cited under the claim it supports]', ']') },
  { name: 'the K6 contract block lacks the K8 line', expect: '[K8-06] tests/contract/template-o.json templateO.block: Template O block has 0', apply: (d) => editJson(d, K6, (o) => { o.templateO.block = o.templateO.block.filter((l) => !l.startsWith('Data and charts:')); }) },
  { name: 'fieldOrder puts Data and charts after Closing', expect: '[K8-06] tests/contract/template-o.json fieldOrder must hold "Data and charts" right after "Sections"', apply: (d) => editJson(d, K6, (o) => { const f = o.templateO.fieldOrder.filter((x) => x !== 'Data and charts'); f.splice(f.indexOf('Closing') + 1, 0, 'Data and charts'); o.templateO.fieldOrder = f; }) },
  { name: 'K6 noLeak lists a K8 fragment again', expect: '[K8-06] tests/contract/template-o.json noLeak still lists the K8 fragments "chart type"', apply: (d) => editJson(d, K6, (o) => { o.templateO.noLeak.fragments.push('chart type'); }) },
  // K8-07 golden requirements
  { name: 'probe: the scenario gains a mustMatch with no requirement', probe: 'remainder', expect: `[K8-07] ${ID}: mustMatch[6] has no requirement`, apply: editS((s) => { s.mustMatch.push('Key message'); s.tier.mustMatch.push('meaning'); }) },
  { name: 'the base answer already has Data and charts (new passes on base)', expect: `[K8-07] ${ID}: requirement data-and-charts (new) — mustMatch[0] passes on the base answer`, apply: (d) => editJson(d, FIXTURES, (o) => { const f = o.fixtures.find((x) => x.id === ID && x.name.startsWith('K8 base')); f.output = f.output.replace('Visuals: a chart on every card', 'Data and charts: card 1 plan and actual\nVisuals: a chart on every card'); }) },
  { name: 'a meaning requirement goes form without evidence', expect: `[K8-07] ${ID}: requirement one-storyline is pinned tier form`, apply: editC((c) => { c.golden.requirements.find((r) => r.id === 'one-storyline').tier = 'form'; }) },
  { name: 'a meaning requirement goes form in scenario and contract', expect: `[K8-07] ${ID}: requirement one-storyline is tier form without a passing source: live sample`, apply: (d) => { editC((c) => { c.golden.requirements.find((r) => r.id === 'one-storyline').tier = 'form'; })(d); editS((s) => { s.tier.mustMatch[2] = 'form'; })(d); } },
  { name: 'a word-list requirement goes form with a passing live sample', expect: `[K8-07] ${ID}: requirement one-storyline is tier form, but its pattern is a list of wordings`, apply: (d) => { editC((c) => { c.golden.requirements.find((r) => r.id === 'one-storyline').tier = 'form'; })(d); editS((s) => { s.tier.mustMatch[2] = 'form'; })(d); editJson(d, FIXTURES, (o) => { const f = o.fixtures.find((x) => x.id === ID && x.expectedPass === true); o.fixtures.push({ ...f, name: `${f.name} (live copy)`, source: 'live' }); }); } },
  { name: 'a word-list requirement unpins wordList', expect: `[K8-07] ${ID}: requirement message-chart pins wordList false, the pattern of mustMatch[1] is a list of wordings`, apply: editC((c) => { c.golden.requirements.find((r) => r.id === 'message-chart').wordList = false; }) },
  { name: 'the contract loses wordList on a requirement', expect: '[K8-00] golden.requirements: every requirement needs id, mustMatch (index), mark, tier, strip and wordList', apply: editC((c) => { delete c.golden.requirements[3].wordList; }) },
  { name: 'a meaning requirement loses its gate', expect: `[K8-07] ${ID}: requirement message-chart is tier meaning but names no rubric gate`, apply: editC((c) => { c.golden.requirements.find((r) => r.id === 'message-chart').rubric = []; }) },
  { name: 'a requirement is gated by B5 (K6 item)', expect: `[K8-07] ${ID}: requirement message-chart names the gate B5`, apply: editC((c) => { c.golden.requirements.find((r) => r.id === 'message-chart').rubric = ['B5']; }) },
  { name: 'the scenario drops one evidence entry', expect: `[K8-07] ${ID}: the requirement at mustMatch[5] pins evidence: request, the scenario carries no evidence`, apply: editS((s) => { s.evidence = s.evidence.filter((e) => e.mustMatch !== 5); }) },
  { name: 'the scenario changes its route', expect: `[K8-07] ${ID}: route "core"`, apply: editS((s) => { s.route = 'core'; }) },
  // K8-08 enforced
  { name: 'Data and charts mustMatch always matches', expect: `[K8-08] ${ID}: requirement data-and-charts is not enforced`, apply: editS((s) => { s.mustMatch[0] = ALWAYS; }) },
  { name: 'message → chart mustMatch accepts any arrow', expect: `[K8-08] ${ID}: requirement message-chart is not enforced`, apply: editS((s) => { s.mustMatch[1] = `${s.mustMatch[1]}|three sources`; }) },
  { name: 'one-storyline mustMatch matches the request words', expect: `[K8-08] ${ID}: requirement one-storyline is not enforced`, apply: editS((s) => { s.mustMatch[2] = `${s.mustMatch[2]}|three sources`; }) },
  { name: 'a mustNotMatch bans an allowed control (Visuals with chart style)', expect: `[K8-08] ${ID}: the control "Visuals names the chart style`, apply: editS((s) => { s.mustNotMatch[1] = 'labelled axes'; }) },
  { name: 'message → chart mustMatch is not bound to the chart field (round-1 regex)', expect: `[K8-08] ${ID}: the must-fail edit`, apply: editS((s) => { s.mustMatch[1] = "^(?:(?!```)[\\s\\S])*```[^\\n]*\\n(?:(?!```)[\\s\\S])*?(?:→|->)[^\\n]{0,60}?(?:\\bbars?\\b|\\bcolumns?\\b|\\bline\\b|stacked|waterfall|diverging|scatter|histogram|slope|столбц|столбик|линейн|водопад|гистограмм)"; }) },
  { name: 'the per-source ban catches a source list in Data (round-1 regex)', expect: `[K8-08] ${ID}: the control "Data lists the sources`, apply: editS((s) => { s.mustNotMatch[0] = "(?:^|\\n)[ \\t]*(?:[-*][ \\t]+|\\d+[.)][ \\t]*)?(?:[*_#]+[ \\t]*)?(?:Source|Report|Источник|Отч[её]т|Файл|Документ)[ \\t]*(?:№[ \\t]*|#[ \\t]*)?(?:1|one|первый)(?![0-9A-Za-zА-Яа-яЁё])"; }) },
  { name: 'a must-fail edit names no requirement', expect: `[K8-08] ${ID}: the must-fail edit "message → chart only outside`, apply: editC((c) => { c.golden.mustFail[0].requirement = 'no-such'; }) },
  // K8-09 forbidden
  { name: 'the per-source ban never matches', expect: `[K8-09] ${ID}: the family per-source-blocks`, apply: editS((s) => { s.mustNotMatch[0] = NEVER; }) },
  { name: 'the per-source ban misses the bold label', expect: `[K8-09] ${ID}: the family per-source-blocks [bold`, apply: editS((s) => { s.mustNotMatch[0] = s.mustNotMatch[0].replace('(?:[*_#]+[ \\t]*)?', '(?:[_#]+[ \\t]*)?'); }) },
  { name: 'the layout ban misses Russian orders', expect: `[K8-09] ${ID}: the family layout-in-sections [plain×график — линия`, apply: editS((s) => { s.mustNotMatch[1] = s.mustNotMatch[1].replace('|диаграмм|график|столбц|столбик|(?<![А-Яа-яЁё])(?:ось|оси)(?![А-Яа-яЁё])|раскладк|вёрстк|верстк', ''); }) },
  { name: 'probe: the scenario gains a mustNotMatch with no forbidden entry', probe: 'remainder', expect: `[K8-09] ${ID}: mustNotMatch[2] has no forbidden entry`, apply: editS((s) => { s.mustNotMatch.push('lorem ipsum'); s.tier.mustNotMatch.push('meaning'); }) },
  { name: 'a family is reduced to fewer than 4 variants', expect: `[K8-09] ${ID}: the family per-source-blocks has 2 variant(s)`, apply: editC((c) => { c.golden.forbidden[0].family.axes = { label: ['Source 1', 'Report 1'], style: ['plain'], separator: [':'] }; c.golden.forbidden[0].family.itemIndex = [0]; }) },
  { name: 'the per-source family loses its position axis', expect: `[K8-09] ${ID}: the family per-source-blocks has no position axis`, apply: editC((c) => { c.golden.forbidden[0].family.itemIndex = [0]; }) },
  { name: 'the per-source ban catches only the first Sections item', expect: `×item1] is not caught`, apply: editS((s) => { s.mustNotMatch[0] = s.mustNotMatch[0].replace('(?:[ \\t]+[^\\n]*\\n)*?', ''); }) },
  { name: 'a forbidden entry goes form', expect: `[K8-09] ${ID}: forbidden layout-in-sections must be tier meaning`, apply: editS((s) => { s.tier.mustNotMatch[1] = 'form'; }) },
  // K8-10 rubric
  { name: 'a rubric item is reworded in the scenario only', expect: `[K8-10] ${ID}: rubric item S4 differs from its pinned copy`, apply: editS((s) => { s.rubric[3].text = 'Вёрстка отдельно.'; }) },
  { name: 'probe: the scenario rubric gains an item that is not pinned', probe: 'remainder', expect: `[K8-10] ${ID}: rubric item S5 differs from its pinned copy or is not pinned`, apply: editS((s) => { s.rubric[4] = { id: 'S5', text: 'Графики красивые.', data: false, owner: 'K8' }; }) },
  { name: 'a rubric item changes its owner in the scenario only', expect: `[K8-10] ${ID}: rubric item S2 differs from its pinned copy`, apply: editS((s) => { s.rubric[1].owner = 'K6'; }) },
  { name: 'a forbidden entry is gated by a missing item', expect: `[K8-10] ${ID}: layout-in-sections is gated by S9`, apply: editC((c) => { c.golden.forbidden[1].rubric = ['B9', 'S9']; }) },
  // K8-11 degenerate
  { name: 'every assertion matches anything (Template O as is passes)', expect: `[K8-11] ${ID}: the degenerate answer "template:O" passes`, apply: editS((s) => { s.mustMatch = s.mustMatch.map(() => ALWAYS); }) },
  // K8-12 ac-condition
  { name: 'the AC-5 condition detects nothing', expect: '[K8-12] tests/golden/ac-conditions.json: AC-5/several_sources detect differs', apply: (d) => editJson(d, AC, (o) => { o.clauses['AC-5'].conditions.several_sources.detect = 'zzz'; }) },
  { name: 'the AC-5 condition holds for a one-source scenario too (text and copy)', expect: '[K8-12] AC-5/several_sources must not hold for deck-sales-report-read', apply: (d) => { const det = 'источник|заметк'; editJson(d, AC, (o) => { o.clauses['AC-5'].conditions.several_sources.detect = det; }); editC((c) => { c.golden.acCondition.detect = det; })(d); } },
  { name: 'the AC-5 element drifts from the one-storyline mustMatch', expect: '[K8-12] tests/golden/ac-conditions.json: AC-5/several_sources must have one element', apply: (d) => editJson(d, AC, (o) => { o.clauses['AC-5'].conditions.several_sources.elements.one_storyline = 'storyline'; }) },
  // K8-13 owner (Q1 decision: K8 items only in the K8 scenario; registry of the tree, built explicitly here, #117)
  { name: 'probe: a K6 scenario item is given to K8', probe: 'remainder', expect: '[K8-13] deck-sales-report-read/S3 is owned by K8 outside the K8 scenario', apply: (d) => editJson(d, SCENARIOS, (o) => { scenario(o, 'deck-sales-report-read').rubric[2].owner = 'K8'; }) },
  { name: 'a K8 scenario item is owned by another piece (scenario and copy)', expect: `[K8-13] ${ID}/S4 is owned by "K6", not K8`, apply: (d) => { editS((s) => { s.rubric[3].owner = 'K6'; })(d); editC((c) => { c.golden.rubric[3].owner = 'K6'; })(d); } },
  { name: 'the gate registry of the copy lacks K8', expect: '[K8-13] tests/contract/gate-pieces.json does not list K8', apply: (d) => wr(d, GATE, `${JSON.stringify({ pieces: ['K1', 'K2', 'K3', 'K4', 'K5', 'K6'] })}\n`) },
  { name: 'owner.scenario points at a K6 scenario', expect: '[K8-13] owner.scenario is deck-sales-report-read', apply: editC((c) => { c.owner.scenario = 'deck-sales-report-read'; }) },
  // K8-14 rule clauses (class B; control case of the class analysis: the tail of onePerConclusion)
  { name: 'probe: the round-1 tail «a few numbers make a text slide» comes back (text and copy)', probe: 'remainder', expect: '[K8-14] the clause of onePerConclusion has no rule_clauses record: "a few numbers make a text slide', apply: editLine('One chart per conclusion', (l) => l.replace(' gets no chart [heuristic', ' gets no chart; a few numbers make a text slide, not a decorative chart [heuristic')) },
  { name: 'rule_clauses holds a clause no rule line has', expect: '[K8-14] rule_clauses holds a clause that no Charts rule line has: diagram', apply: editC((c) => { c.golden.rule_clauses.push({ rule: 'diagram', clause: 'Use a funnel for sales stages', not_in_answer: { layer: 'B3', why: 'x' } }); }) },
  { name: 'a passing sample breaks a clause (no «без графика» on the Russian sample)', expect: '[K8-14] onePerConclusion: the witness does not hold on the passing sample', apply: (d) => editJson(d, FIXTURES, (o) => { const f = o.fixtures.find((x) => x.id === ID && x.expectedPass && x.output.includes('карточки 4 и 5 без графика')); if (!f) throw new Error('no Russian sample'); f.output = f.output.replace('; карточки 4 и 5 без графика', ''); }) },
  { name: 'a witness that holds everywhere (empty)', expect: '[K8-14] claimTie: the witness holds on every failing sample', apply: editC((c) => { c.golden.rule_clauses.find((r) => r.rule === 'claimTie').witness = { match: '[\\s\\S]' }; }) },
  { name: 'not_in_answer names a layer of another piece', expect: '[K8-14] capacity: not_in_answer names the layer B5', apply: editC((c) => { c.golden.rule_clauses.find((r) => r.rule === 'capacity').not_in_answer.layer = 'B5'; }) },
  { name: 'a witness names a mustMatch the scenario lacks', expect: '[K8-14] messageFirst: the witness names an assertion the scenario does not have', apply: editC((c) => { c.golden.rule_clauses.find((r) => r.rule === 'messageFirst').witness = { mustMatch: 9 }; }) },
  // K8-15 bad samples (class D)
  { name: 'probe: a failing sample without a badSamples record', probe: 'remainder', expect: '[K8-15] the failing sample "K8 bad (synthetic): pie for revenue', apply: (d) => editJson(d, FIXTURES, (o) => { const at = o.fixtures.findIndex((x) => x.id === ID && x.expectedPass === false); o.fixtures.splice(at, 0, { id: ID, name: 'K8 bad (synthetic): pie for revenue against plan', source: 'synthetic', expectedPass: false, output: 'pie' }); }) },
  { name: 'a one-defect sample names an item outside the rubric', expect: '[K8-15] the badSamples record "K8 bad (synthetic): a production order" names X9', apply: editC((c) => { c.golden.badSamples.find((b) => b.item === 'B9').item = 'X9'; }) },
  { name: 'a badSamples record covers several samples', expect: '[K8-15] the badSamples record "K8 bad (synthetic)" names 3 failing samples', apply: editC((c) => { c.golden.badSamples.push({ name: 'K8 bad (synthetic)', item: 'B6' }); }) },
  // K8-00 meta
  { name: 'a trace row is gone', expect: '[K8-00] trace has no row for K8-09', apply: editC((c) => { c.trace = c.trace.filter((r) => r.check !== 'K8-09'); }) },
  { name: 'a trace row has the wrong kind', expect: '[K8-00] trace row K8-05 is kind positive', apply: editC((c) => { c.trace.find((r) => r.check === 'K8-05').kind = 'positive'; }) },
  { name: 'the contract loses golden.rubric', expect: '[K8-00] golden.rubric must be the pinned items', apply: editC((c) => { c.golden.rubric = null; }) },
  { name: 'the pinned rubric loses its owner', expect: '[K8-00] golden.rubric must be the pinned items { id, text, data, owner }', apply: editC((c) => { delete c.golden.rubric[0].owner; }) },
  { name: 'the contract loses limits', expect: '[K8-00] limits must list', apply: editC((c) => { delete c.limits; }) },
  { name: 'a rule clause has both witness and not_in_answer', expect: '[K8-00] golden.rule_clauses: every record needs', apply: editC((c) => { c.golden.rule_clauses[0].not_in_answer = { layer: 'B3', why: 'x' }; }) },
  { name: 'the contract loses owner', expect: '[K8-00] owner needs piece, scenario and registry', apply: editC((c) => { delete c.owner; }) },
];

// Rebuild the Charts section from the (edited) contract copy.
function applySampleForce(d) {
  const c = rdJson(d, CONTRACT);
  const out = [];
  for (const l of c.charts.lines) { if (out.length && !(l.startsWith('|') && out[out.length - 1].startsWith('|'))) out.push(''); out.push(l); }
  setChartsLines(d, out);
}

function probeProblems(mutations, trace) {
  const out = [];
  for (const row of trace.filter((r) => r.kind === 'list')) {
    if (!mutations.some((m) => m.probe === 'remainder' && m.expect.includes(`[${row.check}]`))) out.push(`list check ${row.check} has no remainder probe in the harness (0003 п.2)`);
  }
  return out;
}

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

const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-k8-bite-'));
const snapshot = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-k8-snap-'));
process.on('exit', () => { for (const d of [sandbox, snapshot]) { try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* not a failure */ } } });
copyTree(ROOT, sandbox);
let problems = 0;

// 1. BEFORE
{
  const before = runCheck(sandbox, TEST);
  const lines = failLines(before.output);
  const tags = [...new Set(lines.map((l) => (l.match(/\[(K8-\d\d)\]/) || [])[1]).filter(Boolean))].sort();
  const states = before.status === 0 ? [[]] : [MAIN_RED, R3_RED];
  const state = before.status === 0 ? 'done (green)' : JSON.stringify(tags) === JSON.stringify(R3_RED) ? 'round-3 fixes not in the text yet' : 'K8 not implemented';
  console.log(`BEFORE  ${state}: ${TEST} red on ${tags.join(', ') || 'nothing'}`);
  if (!states.some((w) => JSON.stringify(tags) === JSON.stringify(w))) { problems++; console.log(`    expected exactly ${states.map((w) => w.join(', ') || 'nothing').join(' or ')} red and nothing else`); lines.slice(0, 10).forEach((l) => console.log(`    ${l.slice(0, 200)}`)); }
  try { applySample(sandbox); console.log(`SAMPLE  applied the sample implementation (from ${CONTRACT}) to the copy`); }
  catch (error) { problems++; console.log(`SAMPLE NOT APPLIED: ${error.message}`); }
}

// 2. BASELINE
for (const script of BASELINE) {
  const r = runCheck(sandbox, script);
  console.log(`${r.status === 0 ? 'GREEN ' : 'RED   '}  ${script}`);
  if (r.status !== 0) { problems++; failLines(r.output).slice(0, 8).forEach((l) => console.log(`    ${l.slice(0, 200)}`)); }
}
console.log('');

// 3. MUTATE
const save = () => SNAP.forEach((f) => { fs.mkdirSync(path.dirname(path.join(snapshot, f)), { recursive: true }); fs.copyFileSync(path.join(sandbox, f), path.join(snapshot, f)); });
const restore = () => SNAP.forEach((f) => fs.copyFileSync(path.join(snapshot, f), path.join(sandbox, f)));
save();
let bit = 0;
for (const m of MUTATIONS) {
  try { m.apply(sandbox); }
  catch (error) { restore(); problems++; console.log(`NOT APPLIED ${m.name}: ${error.message}`); continue; }
  const r = runCheck(sandbox, m.run || TEST);
  restore();
  const caught = r.status !== 0 && r.output.includes(m.expect);
  if (caught) bit++; else problems++;
  console.log(`${caught ? 'BIT       ' : 'SURVIVED  '} ${m.name}${caught ? '' : ` (exit ${r.status}, expected "${m.expect}")`}`);
  if (!caught) failLines(r.output).slice(0, 4).forEach((l) => console.log(`    ${l.slice(0, 220)}`));
}

// 4. META
{
  const trace = rdJson(sandbox, CONTRACT).trace || [];
  const real = probeProblems(MUTATIONS, trace);
  real.forEach((p) => console.log(`META FAIL ${p}`));
  problems += real.length;
  const stripped = probeProblems(MUTATIONS.filter((m) => !(m.probe === 'remainder' && m.expect.includes('[K8-01]'))), trace);
  const ok = stripped.some((p) => p.includes('K8-01'));
  console.log(`${ok ? 'META BIT  ' : 'META SURVIVED'} the probe check notices a list check whose remainder probes are removed (K8-01)`);
  if (!ok) problems++;
}

console.log(`\n${bit}/${MUTATIONS.length} mutations caught; ${problems} problem(s)`);
process.exitCode = problems ? 1 : 0;
