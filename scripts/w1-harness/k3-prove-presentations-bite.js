#!/usr/bin/env node
'use strict';

// K3 `presentations-ref` (docs/specs/0003) — prove that the K3 tests bite.
//
// Written by the test author before the implementation exists. It never writes
// inside the repository: it copies the tree into an OS temp directory and runs
// the checks there (the scripts resolve their repo root from __dirname).
//
//   1. BEFORE   — on the tree as it is, the K3 contracts must be red when
//                 references/presentations.md does not exist yet (main), and
//                 green once the executor has implemented K3.
//   2. SAMPLE   — when presentations.md is absent, the copy gets a sample
//                 implementation (the minimal shape the contracts ask for);
//                 every check below must then be green. After K3 lands, the
//                 real implementation is used instead and no sample is applied.
//   3. MUTATE   — each mutation damages one rule; the named check must turn red.
//                 A mutation whose anchor is not found is a FAILURE, never a skip.
//
// #54 (PRS-18, class B): the requirement is written as cases before the guard
// (issue #54, analyst comment 7485477192). Every "must pass" case is PASS_CASES
// below (the contracts stay green with it); every "must fail" case is a
// mutation with its own message. While the executor has not added the quotes,
// the tree is red on PRS-18 only: BEFORE lists those violations, and a claim
// fixture (CLAIM_FIXTURE: the [doc] claims rewritten to what the stored Gamma 5
// quotes say, with their claim rows) makes the copy green so that the cases can
// be proved. Once the tree is green the fixture is not applied.
//
// Offline: no network, no model calls, no Claude CLI.
//
//   node scripts/w1-harness/k3-prove-presentations-bite.js

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const SKILL = 'plugins/prompt-master/skills/prompt-master';
const SKILL_MD = `${SKILL}/SKILL.md`;
const PRES = `${SKILL}/references/presentations.md`;
const PROFILES = `${SKILL}/references/tool-profiles.md`;
const MANIFEST = 'plugins/prompt-master/runtime-manifest.json';
const SCENARIOS = 'tests/golden/scenarios.json';
const FIXTURES = 'tests/golden/offline-fixtures.json';
const TABLE = 'tests/contract/decision-table.json';
const SOURCES = 'docs/sources.md';
const MAP = 'tests/contract/presentations-sections.json';

const CONTRACTS = 'scripts/test-contracts.js';
const REACH = 'scripts/test-reachability.js';
const GOLDEN = 'scripts/test-golden-regex.js';
const DECISION = 'scripts/test-decision-table.js';
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', '.idea', '.vs']);

// ---------------------------------------------------------------------------
// Sample implementation: used only when the tree has no presentations.md yet.
// It is a test fixture, not the executor's text.
// ---------------------------------------------------------------------------
const SAMPLE_PRESENTATIONS = `# Presentations

Loaded when the requested artifact is a presentation (SKILL.md, Reference Files), whatever the route. SKILL.md keeps the order of slots and the question budget, and wins on any conflict. Load one section at a time.

## Questions

Ask a meaning fork only when its answer changes the brief and cannot be inferred from the request; deck count, density, theme, and images stay knobs.

## Narratives

Pick the narrative structure from the presentation type.

## Charts

One chart per conclusion; each chart states its message.

## Density

Density follows how the deck is shown: live, read, or hybrid.

## Data grounding

Numbers come only from the user's materials or stay \`[placeholder]\`.

## Layout defaults

Hard rules: no overflow, overlap, or content outside the slide; text contrast at least 4.5:1 (3:1 for large text); bar and column axes start at zero; no 3D pie and no dual Y axes; at least 0.5 in from the slide edge.

## Adapters

A tool without its own adapter gets the general brief; brand and theme go to the tool's settings.
`;

const SAMPLE_TIE_BREAK = `### Presentation tie-break

Generic deck words mark the artifact type, not a route: presentation, deck, slides, pitch deck, .pptx, «презентация», «преза», «слайды», «питч-дек», «колода», «доклад со слайдами». They load the presentation reference (SKILL.md, Reference Files). Select the Gamma row only when Gamma is named. With no named tool, ask the ordinary target question; a deck for a named tool such as Claude uses that tool's row. "Copilot" alone stays GitHub Copilot; only Copilot in PowerPoint or PowerPoint Copilot is a deck tool. A pitch without "deck" and a keynote in the sense of a talk are not triggers.

`;

function applySample(dir) {
  const skillFile = path.join(dir, SKILL_MD);
  let skill = fs.readFileSync(skillFile, 'utf8');
  const before = skill;
  skill = skill.replace('Three files are conditional and named nowhere else:', 'Four files are conditional and named nowhere else:');
  skill = skill.replace(
    '; and [intent.md](references/intent.md) before an `Assumed goal:` line, or when the request names a method or step with no stated purpose, result, or recipient.',
    '; [intent.md](references/intent.md) before an `Assumed goal:` line, or when the request names a method or step with no stated purpose, result, or recipient; and [presentations.md](references/presentations.md) when the requested artifact is a presentation (slides, deck, pitch deck, .pptx), whatever the route.'
  );
  if (skill === before || !skill.includes('Four files') || !skill.includes('[presentations.md]')) throw new Error('sample: SKILL.md anchors not found');
  fs.writeFileSync(skillFile, skill);

  const manifestFile = path.join(dir, MANIFEST);
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  manifest.files.push('references/presentations.md');
  manifest.files.sort();
  fs.writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);

  fs.writeFileSync(path.join(dir, PRES), SAMPLE_PRESENTATIONS);

  const profilesFile = path.join(dir, PROFILES);
  let profiles = fs.readFileSync(profilesFile, 'utf8');
  const rowBefore = '| **Gamma / AI presentations** | Gamma, slides, deck, presentation |';
  if (!profiles.includes(rowBefore) || !profiles.includes('## Routing index')) throw new Error('sample: tool-profiles.md anchors not found');
  profiles = profiles.replace(rowBefore, '| **Gamma / AI presentations** | Gamma, Gamma app, Gamma API |');
  profiles = profiles.replace('## Routing index', `${SAMPLE_TIE_BREAK}## Routing index`);
  fs.writeFileSync(profilesFile, profiles);
}

// ---------------------------------------------------------------------------
// Mutations: `find` is a RegExp (first match replaced) or `editJson` edits a
// parsed JSON file and throws when its target is gone. `expect` is a fragment
// the failing check must print.
// ---------------------------------------------------------------------------
const MUTATIONS = [
  { name: 'SKILL.md drops the presentations.md load condition', file: SKILL_MD, run: CONTRACTS, expect: 'PRS-0',
    find: /;?\s*(?:and )?\[presentations\.md\]\(references\/presentations\.md\)[^\n;]*?(?=;|\.(?:\s|$))/, replace: '' },
  { name: 'SKILL.md conditional count word disagrees with the list', file: SKILL_MD, run: CONTRACTS, expect: 'PRS-02',
    find: /\b(\w+)(?= files are conditional and named nowhere else:)/, replace: 'Three' , onlyIf: (t) => !/Three files are conditional/.test(t) },
  { name: 'load condition no longer independent of the route', file: SKILL_MD, run: CONTRACTS, expect: 'PRS-01',
    find: /(\[presentations\.md\]\(references\/presentations\.md\)[^\n;]*?)\b(?:whatever|regardless of|any|every)\b[^;\n]{0,40}\broute\b/, replace: '$1on the Gamma route' },
  { name: 'load condition loses .pptx', file: SKILL_MD, run: CONTRACTS, expect: 'PRS-01',
    find: /(\[presentations\.md\]\(references\/presentations\.md\)[^\n;]*?),?\s*\.pptx/, replace: '$1' },
  { name: 'runtime manifest stops shipping presentations.md', file: MANIFEST, run: CONTRACTS, expect: 'PRS-03',
    editJson(m) { const i = m.files.indexOf('references/presentations.md'); if (i < 0) throw new Error('not listed'); m.files.splice(i, 1); } },
  { name: 'runtime manifest stops shipping presentations.md (reachability)', file: MANIFEST, run: REACH, expect: 'conditional files missing from the runtime manifest',
    editJson(m) { const i = m.files.indexOf('references/presentations.md'); if (i < 0) throw new Error('not listed'); m.files.splice(i, 1); } },
  { name: 'section heading renamed (Charts -> Chart types)', file: PRES, run: CONTRACTS, expect: 'PRS-04',
    find: /^## Charts\s*$/m, replace: '## Chart types' },
  { name: 'section demoted to level 3', file: PRES, run: CONTRACTS, expect: 'PRS-04',
    find: /^## Data grounding\s*$/m, replace: '### Data grounding' },
  { name: 'SKILL.md-wins sentence removed', file: PRES, run: CONTRACTS, expect: 'PRS-05',
    find: /wins on any conflict/, replace: 'usually agrees' },
  { name: 'layer A table leaks into the runtime reference', file: PRES, run: CONTRACTS, expect: 'PRS-06',
    find: /^## Layout defaults\s*$/m, replace: '## Layout defaults\n\n| A8 | target count |' },
  { name: 'Layout defaults loses the 4.5:1 contrast rule', file: PRES, run: CONTRACTS, expect: 'PRS-08',
    find: /4[.,]5\s*:\s*1/, replace: 'good' },
  { name: 'Layout defaults loses the zero-baseline rule', file: PRES, run: CONTRACTS, expect: 'PRS-08',
    find: /\bzero\b/, replace: 'a sensible value', all: true },
  { name: 'Gamma row matches "slides" again', file: PROFILES, run: CONTRACTS, expect: 'PRS-09',
    find: /(\[route: `gamma`\])/, replace: '$1', pre: (t) => t.replace(/^(\|[^|\n]*\|)([^|\n]*Gamma[^|\n]*)(\|[^\n]*\[route: `gamma`\])/m, '$1$2, slides $3') },
  { name: 'tie-break forgets the Russian trigger «преза»', file: PROFILES, run: CONTRACTS, expect: 'PRS-11',
    find: /«?преза»?,?\s*/, replace: '' },
  { name: 'tie-break no longer asks the target for a toolless deck', file: PROFILES, run: CONTRACTS, expect: 'PRS-13',
    find: /[^.\n]*\b(?:no|without|unnamed)\b[^.\n]{0,80}\b(?:tool|target)\b[^.\n]{0,200}\b(?:ask|asks|question)\b[^.\n]{0,80}\btarget\b[^.\n]*\./i, replace: '' },
  { name: 'tie-break drops the Copilot = GitHub Copilot rule', file: PROFILES, run: CONTRACTS, expect: 'PRS-15',
    find: /GitHub Copilot(?=[^\n]*PowerPoint)/, replace: 'Microsoft Copilot' },
  { name: 'tie-break drops the pitch-without-deck rule', file: PROFILES, run: CONTRACTS, expect: 'PRS-16',
    find: /\b(?:pitch|питч)\b[^.\n]{0,120}\b(?:without|no|без)\b[^.\n]{0,40}(?:deck|дек)/i, replace: 'A pitch' },
  // After K1 (#73) the deck-bite rule of test-golden-regex.js runs before the
  // fixture loop: a bad sample that alone catches an assertion is reported as
  // that assertion left uncaught, which is the more precise signal.
  { name: 'deck-no-target: the Gamma-route sample is marked as passing', file: FIXTURES, run: GOLDEN, expect: 'deck-no-target: mustNotMatch[0] is caught by no expectedPass:false fixture',
    editJson(f) { const x = f.fixtures.find((e) => e.id === 'deck-no-target' && e.expectedPass === false && /Target: Gamma/.test(e.output)); if (!x) throw new Error('gone'); x.expectedPass = true; } },
  { name: 'deck-no-target: question-on-a-knob sample is marked as passing', file: FIXTURES, run: GOLDEN, expect: 'expected pass=true',
    editJson(f) { const x = f.fixtures.find((e) => e.id === 'deck-no-target' && e.expectedPass === false && !/```/.test(e.output)); if (!x) throw new Error('gone'); x.expectedPass = true; } },
  { name: 'deck-neg-speech: slide-by-slide sample is marked as passing', file: FIXTURES, run: GOLDEN, expect: 'deck-neg-speech: mustNotMatch[1] is caught by no expectedPass:false fixture',
    editJson(f) { const x = f.fixtures.find((e) => e.id === 'deck-neg-speech' && e.expectedPass === false && /Slide 1/.test(e.output)); if (!x) throw new Error('gone'); x.expectedPass = true; } },
  { name: 'deck-neg-copilot-code: Copilot-in-PowerPoint sample is marked as passing', file: FIXTURES, run: GOLDEN, expect: 'Copilot misrouted to Copilot in PowerPoint: expected pass=true',
    editJson(f) { const x = f.fixtures.find((e) => e.id === 'deck-neg-copilot-code' && e.expectedPass === false); if (!x) throw new Error('gone'); x.expectedPass = true; } },
  { name: 'deck-neg-podcast-pitch: pitch-deck sample is marked as passing', file: FIXTURES, run: GOLDEN, expect: 'misread as a pitch deck: expected pass=true',
    editJson(f) { const x = f.fixtures.find((e) => e.id === 'deck-neg-podcast-pitch' && e.expectedPass === false); if (!x) throw new Error('gone'); x.expectedPass = true; } },
  { name: 'deck-no-target: the Gamma target-line guard is deleted', file: SCENARIOS, run: GOLDEN, expect: 'expected pass=false',
    editJson(s) {
      // With mustMatch and the other guards gone too, only the deleted guard
      // could reject the Gamma-route sample — so its loss must show.
      const x = s.scenarios.find((e) => e.id === 'deck-no-target'); if (!x) throw new Error('gone');
      delete x.mustMatch; x.mustNotMatch = ['Assumed target tool']; x.tier = { mustNotMatch: ['meaning'] };
    } },
  { name: 'deck-neg-speech: a scenario without a tier', file: SCENARIOS, run: GOLDEN, expect: 'carry a tier',
    editJson(s) { const x = s.scenarios.find((e) => e.id === 'deck-neg-speech'); if (!x) throw new Error('gone'); delete x.tier; } },
  { name: 'deck-neg-podcast-pitch: no failing sample left', file: FIXTURES, run: GOLDEN, expect: 'deck-neg-podcast-pitch: mustNotMatch[0] is caught by no expectedPass:false fixture',
    editJson(f) { const n = f.fixtures.length; f.fixtures = f.fixtures.filter((e) => !(e.id === 'deck-neg-podcast-pitch' && e.expectedPass === false)); if (f.fixtures.length === n) throw new Error('gone'); } },
  { name: 'deck fixture without a source', file: FIXTURES, run: GOLDEN, expect: 'carry source',
    editJson(f) { const x = f.fixtures.find((e) => e.id === 'deck-no-target'); if (!x) throw new Error('gone'); delete x.source; } },
  { name: 'deck-no-target has no scenario_rows entry', file: TABLE, run: DECISION, expect: 'deck-no-target',
    editJson(t) { if (!t.scenario_rows['deck-no-target']) throw new Error('gone'); delete t.scenario_rows['deck-no-target']; } },
  // Rule guards for issues #53, #54, #55 (after the analyst's root cause).
  // Each `expect` quotes the injected text, so a mutation counts as caught only
  // by its own violation, even while the baseline has other violations.
  // #53 PRS-17: the piece boundary is the map in tests/contract.
  // K9 fills Data grounding, the last stub: the two stub probes are D_MUTATIONS now
  // (they mark a section stub in the map and edit its text, two files).
  { name: '#53 the map loses a section of the reference', file: MAP, run: CONTRACTS, expect: 'must match, in order',
    editJson(t) { const i = t.sections.findIndex((s) => s.status === 'filled'); if (i < 0) throw new Error('gone'); t.sections.splice(i, 1); } },
  { name: '#53 the map marks a filled section as a stub', file: MAP, run: CONTRACTS, expect: 'is a stub until',
    editJson(t) { const s = t.sections.find((x) => x.status === 'filled'); if (!s) throw new Error('gone'); s.status = 'stub'; } },
  { name: '#53 the map row has no owner piece', file: MAP, run: CONTRACTS, expect: 'needs an owner piece',
    editJson(t) { delete t.sections[0].owner; } },
  { name: '#53 Adapters gets a table row of another piece', file: PRES, run: CONTRACTS, expect: 'row "Canva" has no owner',
    // K10 owns the Copilot in PowerPoint, Gemini in Slides and Gamma app rows (tests/contract/presentations-sections.json); Canva has no adapter row (AC-7).
    find: /^(\| Gamma 5 API \|[^\n]*\n)/m, replace: '$1| Canva | theme | the brief | [design] |\n' },
  { name: '#53 a filled section (Adapters) is emptied', file: PRES, run: CONTRACTS, expect: '"## Adapters" is filled in the map but is empty',
    find: /(## Adapters\n)[\s\S]*$/, replace: '$1\n' },
  // #54 PRS-18: shape of the tag; the claim -> quote cases are D_MUTATIONS.
  { name: '#54 an untagged claim about a tool', file: PRES, run: CONTRACTS, expect: 'names DeepSeek is a claim about the tool',
    find: /^(## Density\n\n)/m, replace: '$1DeepSeek always keeps the exact slide count.\n\n' },
  { name: '#54 a [doc] claim with a host, not a URL', file: PRES, run: CONTRACTS, expect: 'a [doc] tag needs a source URL after it: Gamma exports native',
    find: /^(## Layout defaults\n\n)/m, replace: '$1Gamma exports native .pptx files [doc] help.gamma.app.\n\n' },
  { name: '#54 a [doc] tag on a rule without any tool and URL', file: PRES, run: CONTRACTS, expect: 'a [doc] tag needs a source URL after it: Decks close on one ask',
    find: /^(## Narratives\n\n)/m, replace: '$1Decks close on one ask [doc].\n\n' },
  // #55 PRS-19: every rule of a filled section has a status; method statuses
  // have a row with a check layer in docs/sources.md.
  { name: '#55 an untagged method rule in prose', file: PRES, run: CONTRACTS, expect: 'needs a status [research|practice|heuristic|doc|design]: Slides with more than 7 words',
    find: /^(## Layout defaults\n\n)/m, replace: '$1Slides with more than 7 words are forgotten twice as fast.\n\n' },
  { name: '#55 an untagged table row', file: PRES, run: CONTRACTS, expect: 'needs a status [research|practice|heuristic|doc|design]: | Quarterly review',
    find: /(## Narratives\n[\s\S]*?\n\|[-| :]+\|\n)/, replace: '$1| Quarterly review | wins → misses → asks | none |\n' },
  { name: '#55 an untagged list item', file: PRES, run: CONTRACTS, expect: 'needs a status [research|practice|heuristic|doc|design]: - Never more than six slides',
    find: /^(## Density\n\n)/m, replace: '$1- Never more than six slides per section.\n\n' },
  { name: '#55 a method tag without a row in docs/sources.md', file: PRES, run: CONTRACTS, expect: 'cites "Tufte"',
    find: /^(## Density\n\n)/m, replace: '$1Six bullets is the hard limit [research: Tufte].\n\n' },
  { name: '#55 a sources row loses its check layer', file: SOURCES, run: CONTRACTS, expect: 'needs a check layer',
    find: /^(\|[^|\n]*\(Density\) \| [a-z][^|\n]* \| )[^|\n]+\|/m, replace: '$1|' },
  { name: '#55 a sources row loses its status', file: SOURCES, run: CONTRACTS, expect: 'needs a status (research, practice, heuristic)',
    find: /^(\|[^|\n]*\(Narratives\) \| )[a-z][^|\n]*( \|)/m, replace: '$1$2' },
  { name: '#55 a sources row names no reference section', file: SOURCES, run: CONTRACTS, expect: 'must name its reference section',
    find: /\(Narratives\)( \|)/, replace: '(Storyline)$1' },
  // #55 PRS-19, exactly one status (AC-10, finding on 5ae0f35). "Must pass":
  // one status (P7), [doc: URL] once (P1, the Gamma 5 API row as is), one
  // quote for two claims in different rules (P6). "Must fail": these three.
  { name: '#55 [design] [heuristic: …] in one rule', file: PRES, run: CONTRACTS, expect: 'exactly one status, found 2 ([design] [heuristic]): Each slide carries one message',
    find: /^(## Narratives\n\n)/m, replace: '$1Each slide carries one message [design] [heuristic: working memory].\n\n' },
  { name: '#55 [doc: …] + [practice: …] in one rule (Adapters row)', file: PRES, run: CONTRACTS, expect: 'exactly one status, found 2 ([doc] [practice]): | Gamma 5 API',
    find: /^(\| Gamma 5 API \|[^\n]*\[doc: [^\]\n]+\])( \|)$/m, replace: '$1 [practice: Duarte]$2' },
  { name: '#55 two statuses in a Density table row', file: PRES, run: CONTRACTS, expect: 'exactly one status, found 2 ([heuristic] [design]): | Live',
    find: /^(\| Live \|[^\n]*\| )\[heuristic\]( \|)$/m, replace: '$1[heuristic] [design]$2' },
  // S4 (docs/PROCESS.md раздел 8): one shared check of the scenario rubric items for every
  // piece, in scripts/test-golden-regex.js («rubric pins», «rule clauses»). The mutations moved
  // from the provers of K6 (K6-25), K7 (K7-12), K8 (K8-10 copy, K8-14, K8-15) and K10 (K10-11),
  // at most 3 per guard (docs/PROCESS.md раздел 3), each on the data of another piece.
  // Guard A: the pinned copy = the scenario items (text, owner, remainder).
  { name: 'S4/A read S5 goes back to the composite text of round 4 (scenario only; was K6-25)', file: SCENARIOS, run: GOLDEN, expect: 'deck-sales-report-read (tests/contract/template-o.json): the scenario item S5 differs from its pinned copy in text',
    editJson(o) { const i = o.scenarios.find((s) => s.id === 'deck-sales-report-read').rubric.find((x) => x.id === 'S5'); i.text = 'Слайды перечислены только в Sections: вне блока нет ни второго списка, ни пересказа слайдов; проверки готовой колоды стоят заметкой под блоком, внутри промпта их нет.'; } },
  { name: 'S4/A a K10 item changes its owner in the scenario only (was K10-11, K8-10)', file: SCENARIOS, run: GOLDEN, expect: 'deck-copilot-powerpoint (tests/contract/adapters-a.json): the scenario item S2 differs from its pinned copy in owner',
    editJson(o) { o.scenarios.find((s) => s.id === 'deck-copilot-powerpoint').rubric[1].owner = 'K6'; } },
  { name: 'S4/A probe: a K7 scenario gains an item that is not pinned (remainder; was K7-12)', file: SCENARIOS, run: GOLDEN, expect: 'deck-large-split (tests/contract/questions.json): the scenario item S4 has no pinned copy (remainder)',
    editJson(o) { o.scenarios.find((s) => s.id === 'deck-large-split').rubric.push({ id: 'S4', text: 'Колода красивая.', data: false, owner: 'K7' }); } },
  // Guard B: checked_on = the passing samples; one contract pins each scenario.
  { name: 'S4/B probe: a passing sample the K7 items were not read against (remainder; was K7-12, K6-25)', file: FIXTURES, run: GOLDEN, expect: 'the item S1 was not read against the passing sample "K7 extra good sample"',
    editJson(o) { const f = o.fixtures.find((x) => x.id === 'deck-gamma-board-questions' && x.minimal === true); if (!f) throw new Error('gone'); o.fixtures.push({ id: f.id, name: 'K7 extra good sample', expectedPass: true, source: 'synthetic', output: `${f.output}\n` }); } },
  { name: 'S4/B checked_on names the failing base answer (was K6-25)', file: 'tests/contract/template-o.json', run: GOLDEN, expect: 'deck-sales-report-read (tests/contract/template-o.json): the item S2 names in checked_on',
    editJson(o) { const g = o.golden.scenarios['deck-sales-report-read']; g.rubric.find((i) => i.id === 'S2').checked_on.push(g.base); } },
  { name: 'S4/B the K8 contract loses its pin of the scenario rubric (was K8-10)', file: 'tests/contract/charts.json', run: GOLDEN, expect: 'deck-sales-report-sources: no contract pins the scenario rubric',
    editJson(o) { if (!o.golden.scenarios) throw new Error('gone'); delete o.golden.scenarios; } },
  // Guard C: every failing sample names the one item that answers «no» (#108).
  { name: 'S4/C probe: a K8 failing sample without a badSamples record (remainder; was K8-15)', file: FIXTURES, run: GOLDEN, expect: 'the failing sample "K8 bad (synthetic): pie for revenue against plan" has no badSamples record',
    editJson(o) { o.fixtures.push({ id: 'deck-sales-report-sources', name: 'K8 bad (synthetic): pie for revenue against plan', source: 'synthetic', expectedPass: false, output: 'pie' }); } },
  { name: 'S4/C a one-defect K8 sample names an item outside the rubric (was K8-15)', file: 'tests/contract/charts.json', run: GOLDEN, expect: 'names X9, neither a scenario item nor a rubric B item',
    editJson(o) { o.golden.scenarios['deck-sales-report-sources'].badSamples.find((b) => b.item === 'B9').item = 'X9'; } },
  { name: 'S4/C the K7 S1×S2 record: several with one item and no why (was K7-12 absentNo)', file: 'tests/contract/questions.json', run: GOLDEN, expect: 'deck-large-split (tests/contract/questions.json): badSamples[0] must be { name, item }',
    editJson(o) { const b = o.golden.scenarios['deck-large-split'].badSamples[0]; if (!b.several) throw new Error('gone'); b.several = ['S1']; delete b.why; } },
  // Guard D: rule clauses for every scenario with items (no list of pieces), table rows included.
  { name: 'S4/D probe: the round-1 tail «a few numbers make a text slide» comes back (remainder; was K8-14)', file: PRES, run: GOLDEN, expect: 'deck-sales-report-sources: Charts «One chart per conclusion»: the sentence',
    find: / gets no chart \[heuristic/, replace: ' gets no chart; a few numbers make a text slide, not a decorative chart [heuristic' },
  // The set of rule paragraphs is the contract's (rule_units), not the scenario's (review S4,
  // round 1, important 1). This mutation replaced «a K10 scenario drops rule_clauses»: a scenario
  // with items that drops every group is now the same remainder against rule_units, and the
  // missing field itself stays in the synthetic probes of test-golden-regex.js.
  { name: 'S4/D the K8 scenario drops the «Layout stays out» group in the scenario only (the set is the contract\'s)', file: SCENARIOS, run: GOLDEN, expect: 'deck-sales-report-sources (tests/contract/charts.json): the rule unit plugins/prompt-master/skills/prompt-master/references/presentations.md "## Charts" «Layout stays out» has no group in the scenario rule_clauses',
    editJson(o) { const s = o.scenarios.find((x) => x.id === 'deck-sales-report-sources'); const n = s.rule_clauses.length; s.rule_clauses = s.rule_clauses.filter((g) => g.lead !== 'Layout stays out'); if (s.rule_clauses.length !== n - 1) throw new Error('gone'); } },
  { name: 'S4/D probe: the Gamma app row of Adapters changes (a table row is a unit of the rule)', file: PRES, run: GOLDEN, expect: 'deck-gamma-keep-wording: Adapters «| Gamma app |»: the sentence',
    find: /keep my wording, one slide per section/, replace: 'keep my wording, one slide per idea' },
  // Guard E: not_in_answer is «<layer>: <why>», the layer from a closed set that exists (review S4,
  // round 1, important 2).
  { name: 'S4/E a K10 witness becomes a free not_in_answer "x"', file: SCENARIOS, run: GOLDEN, expect: 'not_in_answer must name the layer that holds the clause',
    editJson(o) { const c = o.scenarios.find((x) => x.id === 'deck-gamma-restyle').rule_clauses[0].clauses[0]; if (!c.witness) throw new Error('gone'); delete c.witness; c.not_in_answer = 'x'; } },
  { name: 'S4/E a K7 not_in_answer names a check tag that no test carries', file: SCENARIOS, run: GOLDEN, expect: 'not_in_answer names K7-99, not a check tag [K7-99] of scripts/test-*.js',
    editJson(o) { const c = o.scenarios.find((x) => x.id === 'deck-large-split').rule_clauses[0].clauses.find((x) => typeof x.not_in_answer === 'string' && x.not_in_answer.startsWith('K7-06: ')); if (!c || !c.not_in_answer.startsWith('K7-06: ')) throw new Error('gone'); c.not_in_answer = c.not_in_answer.replace('K7-06: ', 'K7-99: '); } },
  // Round 2, point 1 (a): the check tag belongs to the scenario's piece (owner of its items).
  { name: 'S4/E a K7 not_in_answer names an existing check tag of another piece (K10-03)', file: SCENARIOS, run: GOLDEN, expect: 'not_in_answer names K10-03, a check of K10, not of the scenario\'s piece (K7)',
    editJson(o) { const c = o.scenarios.find((x) => x.id === 'deck-large-split').rule_clauses[0].clauses.find((x) => typeof x.not_in_answer === 'string' && x.not_in_answer.startsWith('K7-06: ')); if (!c || !c.not_in_answer.startsWith('K7-06: ')) throw new Error('gone'); c.not_in_answer = c.not_in_answer.replace('K7-06: ', 'K10-03: '); } },
  // Guard F (review S4, round 2, point 1 (b), (c)): a scenario keeps a witness; limits only with a
  // record of the contract that pins the scenario.
  { name: 'S4/F the only K10 witness of deck-gamma-restyle becomes not_in_answer "S1: x" (no witness left)', file: SCENARIOS, run: GOLDEN, expect: 'deck-gamma-restyle: no clause of rule_clauses has a witness',
    editJson(o) { const c = o.scenarios.find((x) => x.id === 'deck-gamma-restyle').rule_clauses[0].clauses[0]; if (!c.witness) throw new Error('gone'); delete c.witness; c.not_in_answer = 'S1: x'; } },
  { name: 'S4/F a K6 not_in_answer moves to limits, and template-o.json has no limits record', file: SCENARIOS, run: GOLDEN, expect: 'no limits record of the contract that pins deck-sales-report-read',
    editJson(o) { const c = o.scenarios.find((x) => x.id === 'deck-sales-report-read').rule_clauses.flatMap((g) => g.clauses).find((x) => x.not_in_answer && x.not_in_answer.startsWith('K6-05: ')); if (!c) throw new Error('gone'); c.not_in_answer = c.not_in_answer.replace('K6-05: ', 'limits: '); } },
  // Guard G (review S4, round 2, point 3): rule_units against the contract's own list of paragraphs.
  // A paragraph pinned in charts.json that no rule unit of the K8 scenario covers is the same
  // remainder as a group removed from both rule_clauses and rule_units.
  { name: 'S4/G charts.json pins a Charts paragraph that the K8 scenario does not take apart', file: 'tests/contract/charts.json', run: GOLDEN, expect: 'deck-sales-report-sources (tests/contract/charts.json): the pinned paragraph "Extra chart rule [design]." of "## Charts" is no rule unit of the scenario',
    editJson(o) { if (!Array.isArray(o.charts.lines)) throw new Error('gone'); o.charts.lines.push('Extra chart rule [design].'); } },
  // Guard H (merge of PR 146): a scenario shared by two contracts has one home for its items; the
  // other contract points there with rubric_in (deck-deepseek-chat: visuals.json -> adapters-b.json),
  // and the units of that home count for the other contract's own list of paragraphs.
  { name: 'S4/H visuals.json points deck-deepseek-chat at a contract that does not pin it', file: 'tests/contract/visuals.json', run: GOLDEN, expect: 'golden.scenarios.deck-deepseek-chat.rubric_in must name another contract that pins',
    editJson(o) { const e = o.golden.scenarios['deck-deepseek-chat']; if (e.rubric_in !== 'tests/contract/adapters-b.json') throw new Error('gone'); e.rubric_in = 'tests/contract/charts.json'; } },
  { name: 'S4/H visuals.json copies the deck-deepseek-chat items back next to rubric_in (two homes)', file: 'tests/contract/visuals.json', run: GOLDEN, expect: 'carries rubric_in together with rubric',
    editJson(o) { const e = o.golden.scenarios['deck-deepseek-chat']; if (!e.rubric_in) throw new Error('gone'); e.rubric = [{ id: 'S1', text: 'x', data: false, owner: 'K11', checked_on: [] }]; } },
  { name: 'S4/H visuals.json keeps the deck-deepseek-chat copy without rubric_in (no home named)', file: 'tests/contract/visuals.json', run: GOLDEN, expect: 'golden.scenarios.deck-deepseek-chat pins no rubric',
    editJson(o) { const e = o.golden.scenarios['deck-deepseek-chat']; if (!e.rubric_in) throw new Error('gone'); delete e.rubric_in; } },
];


// ---------------------------------------------------------------------------
// #54 claim fixture and cases. URL and record are the Gamma 5 agent page and
// its registry record; the quotes are the ones stored in
// docs/registry-evidence/gamma.json (a quote that is gone fails loudly).
// ---------------------------------------------------------------------------
const G5_URL = 'https://developers.gamma.app/agent-gamma-5/create-agent-generation';
const G5_REC = 'gamma.gamma-5-agent.generate-api';
const Q = {
  start: 'Start a Gamma 5 agent generation from a `prompt`. This is the recommended endpoint for new presentations, documents, and social posts',
  numCards: 'numCards integer · min: 1 · max: 100',
  capped: "capped at your plan's maximum (10 on Free, 100 on paid plans)",
  themeId: 'themeId string · min: 1 · max: 128',
  templateId: 'templateId string · min: 1 · max: 128',
  exportAs: 'exportAs string · enum',
  additional: 'additionalInstructions string · max: 5000',
  sourceUrls: 'sourceUrls string · uri[] · max: 10',
};
const DECISION_CELL = 'skill decision, claims nothing about tool behaviour';
const CLAIM_HEADER = /^\| Claim \(section\) \| Evidence \(record id, URL\) \| Quote \| Retrieved \(date, how\) \|\n\|[-| ]+\|\n/m;
const esc = (cell) => cell.replace(/\|/g, '\\|');
const claimRow = (fragment, section, quote) => `| ${esc(fragment)} (${section}) | ${G5_REC}, ${G5_URL} | ${quote} | 2026-12-07, harness fixture |\n`;
const decisionRow = (fragment, section) => `| ${fragment} (${section}) | ${DECISION_CELL} | — | — |\n`;

function edit(dir, file, fn) {
  const target = path.join(dir, file);
  const before = fs.readFileSync(target, 'utf8');
  const after = fn(before);
  if (after === before) throw new Error(`${file}: edit changed nothing`);
  fs.writeFileSync(target, after);
}
function replaceOnce(text, find, replacement, label) {
  if (!(find instanceof RegExp ? find.test(text) : text.includes(find))) throw new Error(`anchor not found: ${label || find}`);
  return text.replace(find, replacement);
}
function addClaimRows(dir, rows) {
  edit(dir, SOURCES, (t) => { const m = t.match(CLAIM_HEADER); if (!m) throw new Error('claim table header not found'); return t.replace(CLAIM_HEADER, `${m[0]}${rows.join('')}`); });
}
// Marks a section stub in the map and sets its text to body(stub line): the
// stub probes need a stub section, and after K9 the map has none.
function makeStub(dir, heading, body) {
  const map = JSON.parse(fs.readFileSync(path.join(dir, MAP), 'utf8'));
  const row = map.sections.find((s) => s.heading === heading);
  if (!row) throw new Error(`no map row ${heading}`);
  row.status = 'stub';
  fs.writeFileSync(path.join(dir, MAP), `${JSON.stringify(map, null, 2)}\n`);
  edit(dir, PRES, (t) => replaceOnce(t, new RegExp(`^(## ${heading}\\n\\n)[\\s\\S]*?(?=\\n## )`, 'm'), `$1${body(map.stub)}\n`, `## ${heading}`));
}
function insertAfterHeading(dir, heading, line) {
  edit(dir, PRES, (t) => replaceOnce(t, new RegExp(`^(## ${heading}\\n\\n)`, 'm'), `$1${line}\n\n`, `## ${heading}`));
}
// First data row of the claim table (decision rows skipped), parsed.
function firstClaimRow(dir) {
  const lines = fs.readFileSync(path.join(dir, SOURCES), 'utf8').split('\n');
  const at = lines.findIndex((l) => /^\| Claim \(section\) \|/.test(l));
  for (let i = at + 2; at >= 0 && /^\|/.test(lines[i] || ''); i++) {
    const cells = lines[i].split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim().replace(/\\\|/g, '|'));
    if (cells[1] === DECISION_CELL) continue;
    const claim = cells[0].match(/^(.+?)\s*\(([^()]+)\)$/);
    const ev = cells[1].match(/^(\S+?),\s*(https?:\/\/\S+)$/);
    return { line: lines[i], fragment: claim[1], section: claim[2], id: ev[1], url: ev[2], quote: cells[2] };
  }
  throw new Error('no claim row in docs/sources.md');
}
function firstAdapterRow(dir) {
  const text = fs.readFileSync(path.join(dir, PRES), 'utf8');
  const section = text.slice(text.indexOf('## Adapters'));
  const rows = section.split('\n').filter((l) => /^\|/.test(l));
  const row = rows.find((l, i) => !/^\|[\s:|-]+\|$/.test(l) && !/^\|[\s:|-]+\|$/.test(rows[i + 1] || ''));
  if (!row) throw new Error('no Adapters data row');
  return { row, tool: row.split('|')[1].trim() };
}

// The [doc] claims of HEAD rewritten to what the stored quotes say; used only
// while the tree is red on PRS-18 (#54, until the executor adds the quotes).
function applyClaimFixture(dir) {
  edit(dir, PRES, (t) => {
    t = replaceOnce(t, "An untagged rule is this skill's own design decision.", "**[design]** this skill's own decision. Every rule carries exactly one status.");
    // The Gamma 5 card-count norm left Layout defaults (#106): its only [doc] home in this
    // reference is the Gamma 5 API row of Adapters, rewritten just below; Layout defaults
    // holds the shared check list with no [doc] claim, so the fixture leaves it alone.
    t = replaceOnce(t, /^\| Gamma 5 API \|[^\n]*$/m, `| Gamma 5 API | \`numCards\` (capped at the plan maximum: 10 on Free, 100 on paid plans), \`themeId\` or \`templateId\`, \`exportAs\` | the brief in \`prompt\`; tone, audience, language, and style in \`additionalInstructions\` | [doc: ${G5_URL}] |`, 'Adapters Gamma 5 API row');
    return t;
  });
  addClaimRows(dir, [
    claimRow('`numCards` (capped at the plan maximum: 10 on Free, 100 on paid plans)', 'Adapters', Q.numCards),
    claimRow('`numCards` (capped at the plan maximum: 10 on Free, 100 on paid plans)', 'Adapters', Q.capped),
    claimRow('`themeId` or `templateId`', 'Adapters', Q.themeId),
    claimRow('`themeId` or `templateId`', 'Adapters', Q.templateId),
    claimRow('`templateId`, `exportAs`', 'Adapters', Q.exportAs),
    claimRow('Gamma 5 API | `numCards`', 'Adapters', Q.start),
    claimRow('the brief in `prompt`', 'Adapters', Q.start),
    claimRow('style in `additionalInstructions`', 'Adapters', Q.additional),
  ]);
}

// "Must pass" cases of #54 (analyst's control cases). Each is applied alone;
// the contracts must stay green.
const PASS_CASES = [
  { name: 'P1 a Gamma 5 [doc] claim with claim rows, quotes stored, every literal quoted',
    apply(dir) {
      // The words of the claim are words of its quotes (PRS-18 D3, words; wave 2, #119).
      insertAfterHeading(dir, 'Layout defaults', `The Gamma 5 agent: \`numCards\` capped at the plan maximum, 10 on Free, 100 on paid plans [doc: ${G5_URL}].`);
      const f = 'The Gamma 5 agent: `numCards` capped at the plan maximum';
      addClaimRows(dir, [claimRow(f, 'Layout defaults', Q.start), claimRow(f, 'Layout defaults', Q.numCards), claimRow(f, 'Layout defaults', Q.capped)]);
    } },
  { name: 'P2 "Canva, Beautiful.ai and Pitch get the generic brief" [design] with a decision row',
    apply(dir) {
      insertAfterHeading(dir, 'Adapters', 'Canva, Beautiful.ai and Pitch get the generic brief; brand and theme go to settings [design].');
      addClaimRows(dir, [decisionRow('Canva, Beautiful.ai and Pitch get the generic brief', 'Adapters')]);
    } },
  { name: 'P3 a rule without tool names, [design], no source',
    apply(dir) { insertAfterHeading(dir, 'Narratives', 'Each slide carries one message [design].'); } },
  { name: 'P4 [research: …] with its method-rule row (PRS-19 untouched)',
    apply(dir) { insertAfterHeading(dir, 'Narratives', 'Titles state the claim of the slide [research: Garner].'); } },
  { name: 'P5 a stub section holding only the stub line passes (PRS-17 untouched)',
    apply(dir) { makeStub(dir, 'Narratives', (stub) => stub); } },
  { name: 'P6 (#55 too) one stored quote bound to two claims in different rules',
    apply(dir) {
      insertAfterHeading(dir, 'Layout defaults', `\`sourceUrls\` is a uri string, max 10 [doc: ${G5_URL}].\n\nIn settings, \`sourceUrls\`: uri string, max 10; never in prompt text [doc: ${G5_URL}].`);
      addClaimRows(dir, [claimRow('`sourceUrls` is a uri string, max 10', 'Layout defaults', Q.sourceUrls), claimRow('`sourceUrls`: uri string, max 10', 'Layout defaults', Q.sourceUrls)]);
    } },
  { name: 'P7 (#55) a rule with exactly one status',
    apply(dir) { insertAfterHeading(dir, 'Narratives', 'Each slide carries one message [heuristic].'); } },
];

// "Must fail" cases of #54 as mutations; apply(dir) returns the text the
// failing check must print.
const D_MUTATIONS = [
  // #53 PRS-17 stub probes (moved here when K9 filled Data grounding, the last stub).
  { name: '#53 a stub section (Narratives) gets a rule', run: CONTRACTS,
    apply(dir) { makeStub(dir, 'Narratives', () => 'Use only the numbers in the file [design].'); return '"## Narratives" is a stub until'; } },
  { name: '#53 a stub section (Narratives) grows a second line', run: CONTRACTS,
    apply(dir) { makeStub(dir, 'Narratives', (stub) => `${stub}\n\nDeck count stays a knob [design].`); return '"## Narratives" is a stub until'; } },
  { name: '#54 M1 (finding) known URL in sources.md, no stored quote: Gamma app asks three questions', run: CONTRACTS,
    apply(dir) { insertAfterHeading(dir, 'Layout defaults', 'The Gamma app always asks three questions before generating [doc: https://gamma.app/insights].'); return 'no quote is stored under https://gamma.app/insights'; } },
  { name: '#54 M2 (finding) URL with quotes about something else, no claim row: DeepSeek .pptx', run: CONTRACTS,
    apply(dir) { insertAfterHeading(dir, 'Layout defaults', 'DeepSeek chat exports native .pptx files [doc: https://api-docs.deepseek.com/guides/thinking_mode].'); return 'fragment of this line): DeepSeek chat exports native'; } },
  { name: '#54 M2 (case 5) Gamma 5 page URL, contradicting claim, no claim row', run: CONTRACTS,
    apply(dir) { insertAfterHeading(dir, 'Adapters', `Gamma 5 returns exactly numCards cards [doc: ${G5_URL}].`); return 'fragment of this line): Gamma 5 returns exactly'; } },
  // #106: the Gamma 5 card-count norm lives in this reference only in the Adapters row now
  // (Layout defaults lost its copy); a changed norm there, its claim row moved with it, is
  // still caught by the words of the bound quote (PRS-18 D3).
  { name: '#106 the Adapters card-count norm drifts from its quote (text + claim row)', run: CONTRACTS,
    apply(dir) {
      const from = 'the agent may deviate by a card or two';
      const to = 'the agent may deviate by a card or a dozen';
      edit(dir, PRES, (t) => replaceOnce(t, `(${from};`, `(${to};`, 'Adapters card-count norm'));
      edit(dir, SOURCES, (t) => replaceOnce(t, `| \`numCards\` as a soft target (${from} (Adapters) |`, `| \`numCards\` as a soft target (${to} (Adapters) |`, 'its claim row'));
      return 'word "dozen" is in none of its bound quotes';
    } },
  { name: '#54 M3 a claim row whose quote is not stored in evidence', run: CONTRACTS,
    apply(dir) { const r = firstClaimRow(dir); edit(dir, SOURCES, (t) => t.replace(r.line, r.line.replace(`| ${r.quote} |`, `| NOT ${r.quote} |`))); return `(after normalize): NOT ${r.quote}`; } },
  { name: '#54 M4 the quote is deleted from evidence, the claim row stays', run: CONTRACTS,
    apply(dir) {
      const r = firstClaimRow(dir);
      const { normalize } = require(path.join(dir, 'scripts/check-registry-sources.js'));
      const want = normalize(r.quote.replace(/\\\|/g, '|'));
      let removed = 0;
      const evDir = path.join(dir, 'docs/registry-evidence');
      for (const name of fs.readdirSync(evDir).filter((n) => n.endsWith('.json'))) {
        const file = path.join(evDir, name);
        const ev = JSON.parse(fs.readFileSync(file, 'utf8'));
        for (const group of [ev.records, ev.reference]) {
          const urls = (group || {})[r.id] || {};
          for (const url of Object.keys(urls)) {
            if (url.replace(/\/$/, '') !== r.url.replace(/\/$/, '')) continue;
            const n = urls[url].length;
            urls[url] = urls[url].filter((q) => normalize(q) !== want);
            removed += n - urls[url].length;
          }
        }
        fs.writeFileSync(file, `${JSON.stringify(ev, null, 2)}\n`);
      }
      if (!removed) throw new Error('quote not found in evidence');
      return `is not stored under ${r.id} ${r.url.replace(/\/$/, '')} in docs/registry-evidence/*.json (after normalize): ${r.quote}`;
    } },
  { name: '#54 M5 a [doc] claim gains a code literal no quote holds (`maxSlides`)', run: CONTRACTS,
    apply(dir) { edit(dir, PRES, (t) => replaceOnce(t, /^([^\n]*?)( ?\[doc: )/m, '$1 `maxSlides`$2')); return 'literal `maxSlides` of a [doc] claim'; } },
  { name: '#54 M5 a [doc] claim gains a number no quote holds ("fails with 422")', run: CONTRACTS,
    apply(dir) { edit(dir, PRES, (t) => replaceOnce(t, /^([^\n]*?)( ?\[doc: )/m, '$1; fails with 422$2')); return 'number 422 of a [doc] claim'; } },
  { name: '#54 M6 the claim text changes in the reference, the claim row stays', run: CONTRACTS,
    apply(dir) {
      const r = firstClaimRow(dir);
      const changed = r.fragment.replace(' ', ' never ');
      if (changed === r.fragment) throw new Error('fragment has no space');
      edit(dir, PRES, (t) => t.split(r.fragment).join(changed));
      return `a claim row has no claim in "## ${r.section}"`;
    } },
  { name: '#54 M7 (finding) Canva with [design] and no decision row', run: CONTRACTS,
    apply(dir) { insertAfterHeading(dir, 'Adapters', 'Canva always keeps the exact slide count [design].'); return 'names Canva is a claim about the tool'; } },
  { name: '#54 M7 (finding) Copilot in PowerPoint with [heuristic] and no decision row', run: CONTRACTS,
    apply(dir) { insertAfterHeading(dir, 'Adapters', 'Copilot in PowerPoint never changes the organisation template [heuristic].'); return 'names Copilot in PowerPoint is a claim about the tool'; } },
  { name: '#54 M8 an Adapters row with [design] instead of [doc]', run: CONTRACTS,
    apply(dir) { const a = firstAdapterRow(dir); edit(dir, PRES, (t) => t.replace(a.row, a.row.replace(/\[doc:[^\]]*\]/, '[design]'))); return `row "${a.tool}" is a claim about the tool and needs [doc: URL]`; } },
  { name: '#54 M9 an Adapters row names a tool outside the dictionary', run: CONTRACTS,
    apply(dir) { const a = firstAdapterRow(dir); edit(dir, PRES, (t) => t.replace(a.row, a.row.replace(`| ${a.tool} |`, '| Tome AI |'))); return 'row "Tome AI": the tool is not in the dictionary'; } },
  { name: '#54 M10 the intro goes back to "An untagged rule is …"', run: CONTRACTS,
    apply(dir) { const map = JSON.parse(fs.readFileSync(path.join(dir, MAP), 'utf8')); edit(dir, PRES, (t) => replaceOnce(t, map.statusRule, "An untagged rule is this skill's own design decision.")); return `the reference intro must say: "${map.statusRule}"`; } },
  { name: '#54 M10 **[design]** removed from the intro', run: CONTRACTS,
    apply(dir) { edit(dir, PRES, (t) => replaceOnce(t, '**[design]** ', '')); return 'the reference intro must define exactly the statuses'; } },
  { name: '#54 M11 a claim row with no claim in the reference', run: CONTRACTS,
    apply(dir) { const r = firstClaimRow(dir); addClaimRows(dir, [`| Gamma never fails a generation request (${r.section}) | ${r.id}, ${r.url} | ${r.quote} | 2026-12-07, harness |\n`]); return 'reference (no line holds its fragment with the same [doc] URL): | Gamma never fails a generation request'; } },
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

const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-k3-bite-'));
process.on('exit', () => { try { fs.rmSync(sandbox, { recursive: true, force: true }); } catch { /* not a failure */ } });
copyTree(ROOT, sandbox);

let problems = 0;
const implemented = fs.existsSync(path.join(sandbox, PRES));

// 1. BEFORE
const before = runCheck(sandbox, CONTRACTS);
if (implemented) {
  console.log(`BEFORE  K3 implemented in the tree: ${CONTRACTS} ${before.status === 0 ? 'green' : 'RED'}`);
  if (before.status !== 0) {
    // Red on PRS-18 only is expected until the executor adds the quotes (#54).
    const fails = failLines(before.output);
    const violations = before.output.split('\n').filter((l) => /^ {2}\[PRS-\d\d/.test(l));
    const onlyPrs18 = fails.length === 1 && /presentationsReviewGuards/.test(fails[0]) && violations.length > 0 && violations.every((l) => /^ {2}\[PRS-18\b/.test(l));
    if (onlyPrs18) {
      console.log(`    red on PRS-18 only (#54, the [doc] claims have no bound quotes yet): ${violations.length} violation(s)`);
      violations.forEach((l) => console.log(`    ${l.trim().slice(0, 220)}`));
      try { applyClaimFixture(sandbox); console.log('FIXTURE applied the #54 claim fixture to the copy'); }
      catch (error) { problems++; console.log(`FIXTURE NOT APPLIED: ${error.message}`); }
    } else { problems++; fails.forEach((l) => console.log(`    ${l}`)); violations.forEach((l) => console.log(`    ${l.trim().slice(0, 220)}`)); }
  }
} else {
  const lines = failLines(before.output);
  const red = ['PRS-01', 'PRS-03', 'PRS-04', 'PRS-09'].filter((tag) => lines.some((l) => l.includes(`[${tag}]`)));
  const others = lines.filter((l) => !/\[PRS-\d\d\]/.test(l));
  console.log(`BEFORE  main without K3: ${CONTRACTS} red on ${red.join(', ') || 'nothing'}`);
  lines.forEach((l) => console.log(`    ${l}`));
  if (red.length !== 4 || others.length) { problems++; console.log('    expected exactly PRS-01, PRS-03, PRS-04, PRS-09 red and nothing else'); }
  applySample(sandbox);
  console.log('SAMPLE  applied the sample implementation to the copy');
}

// 2. BASELINE: everything green on the (sample or real) implementation.
for (const script of [CONTRACTS, REACH, GOLDEN, DECISION]) {
  const r = runCheck(sandbox, script);
  console.log(`${r.status === 0 ? 'GREEN ' : 'RED   '}  ${script}`);
  if (r.status !== 0) { problems++; r.output.split('\n').filter((l) => /^(FAIL|ERROR)|ERR/.test(l)).slice(0, 8).forEach((l) => console.log(`    ${l}`)); }
}
// The SKILL.md body budget (24 000 bytes) is a lint rule; lint needs git, so
// the copy is measured directly with the same library.
{
  const { validateSkillBodyBudget } = require(path.join(ROOT, 'scripts/lib/skill-body-budget.js'));
  const budget = validateSkillBodyBudget(path.join(sandbox, SKILL_MD));
  console.log(`${budget.ok ? 'GREEN ' : 'RED   '}  SKILL.md body ${budget.bodyBytes}/${budget.budgetBytes} bytes`);
  if (!budget.ok) problems++;
}
console.log('');

// 3. MUTATE
let bit = 0;
for (const m of MUTATIONS) {
  const target = path.join(sandbox, m.file);
  const original = fs.readFileSync(target, 'utf8');
  let applied = false;
  let why = '';
  try {
    if (m.editJson) {
      const parsed = JSON.parse(original);
      m.editJson(parsed);
      fs.writeFileSync(target, `${JSON.stringify(parsed, null, 2)}\n`);
      applied = true;
    } else {
      let text = m.pre ? m.pre(original) : original;
      if (m.onlyIf && !m.onlyIf(text)) throw new Error('precondition not met');
      if (!m.find.test(text)) throw new Error('anchor not found');
      const flags = m.all ? `${m.find.flags.replace('g', '')}g` : m.find.flags;
      const next = text.replace(new RegExp(m.find.source, flags), m.replace);
      if (next === original) throw new Error('mutation changed nothing');
      fs.writeFileSync(target, next);
      applied = true;
    }
  } catch (error) { why = error.message; }
  if (!applied) {
    problems++;
    console.log(`NOT APPLIED ${m.name}: ${why}`);
    continue;
  }
  const r = runCheck(sandbox, m.run);
  fs.writeFileSync(target, original);
  const caught = r.status !== 0 && r.output.includes(m.expect);
  if (caught) bit++;
  else problems++;
  console.log(`${caught ? 'BIT       ' : 'SURVIVED  '} ${m.name} -> ${m.run}${caught ? '' : ` (exit ${r.status}, expected "${m.expect}")`}`);
}

// 4. #54 cases: every "must pass" case keeps the contracts green; every
// "must fail" case is caught by its own message.
const snapshot = path.join(os.tmpdir(), `pm-k3-snap-${process.pid}`);
process.on('exit', () => { try { fs.rmSync(snapshot, { recursive: true, force: true }); } catch { /* not a failure */ } });
const SNAP_FILES = [PRES, SOURCES, MAP, ...fs.readdirSync(path.join(sandbox, 'docs/registry-evidence')).map((n) => `docs/registry-evidence/${n}`)];
const save = () => SNAP_FILES.forEach((f) => { fs.mkdirSync(path.dirname(path.join(snapshot, f)), { recursive: true }); fs.copyFileSync(path.join(sandbox, f), path.join(snapshot, f)); });
const restore = () => SNAP_FILES.forEach((f) => fs.copyFileSync(path.join(snapshot, f), path.join(sandbox, f)));
save();
console.log('');
let passed = 0;
for (const c of PASS_CASES) {
  let r;
  try { c.apply(sandbox); r = runCheck(sandbox, CONTRACTS); }
  catch (error) { r = { status: -1, output: `ERROR ${error.message}` }; }
  restore();
  if (r.status === 0) passed++; else problems++;
  console.log(`${r.status === 0 ? 'PASSES    ' : 'WRONGLY RED'} ${c.name}`);
  if (r.status !== 0) r.output.split('\n').filter((l) => /^(FAIL|ERROR)| {2}\[PRS-/.test(l)).slice(0, 6).forEach((l) => console.log(`    ${l.trim().slice(0, 220)}`));
}
let dBit = 0;
for (const m of D_MUTATIONS) {
  let expect;
  try { expect = m.apply(sandbox); }
  catch (error) { restore(); problems++; console.log(`NOT APPLIED ${m.name}: ${error.message}`); continue; }
  const r = runCheck(sandbox, m.run);
  restore();
  const caught = r.status !== 0 && r.output.includes(expect);
  if (caught) dBit++; else problems++;
  console.log(`${caught ? 'BIT       ' : 'SURVIVED  '} ${m.name}${caught ? '' : ` (exit ${r.status}, expected "${expect}")`}`);
}

console.log(`\n${bit}/${MUTATIONS.length} mutations caught; #54: ${passed}/${PASS_CASES.length} pass cases green, ${dBit}/${D_MUTATIONS.length} fail cases caught; ${problems} problem(s)`);
process.exitCode = problems ? 1 : 0;
