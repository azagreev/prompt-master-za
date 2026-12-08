'use strict';
// Semantic oracle for tests/contract/decision-table.json  [F08][RC-3]
//
// The decision table used to be checked for FORM only: row shape, single
// most-specific winner, no identical-match rows with different outputs, and
// scenario reachability. None of those checks knows what a row *means*, so a
// row can emit three variants at R6 and still pass every gate — which is
// exactly the defect F08 found in 128 of 546 rows (review 2026-09-06, RC-3).
//
// This file is that missing oracle: each invariant is a predicate over
// (input, winning row output) derived from ONE sentence of core. The sentence
// is stored verbatim in `source.sentence`; scripts/test-decision-table.js
// fails if that substring is not present in `source.file` (G-04), so an
// invariant cannot quietly drift away from the rule it claims to encode.
//
// Shape of an invariant:
//   id                 stable identifier, printed in FAIL lines
//   source             { file, line, sentence } — sentence MUST occur
//                      verbatim in file; so must every also_derived_from entry
//   when               (input) => boolean            — does this apply?
//   then               (output, input) => true | string
//                      true = holds; a string says why it does not
//
// TWO RULES OF AUTHORING, both learned the hard way:
//
//   1. Assert only what a core sentence decides. Where core is silent the
//      table is free, and an invariant that over-reaches would make the row
//      regeneration "fix" rows that were never wrong. Two deliberate silences
//      are recorded below: an explicit request for exactly ONE variant
//      (SKILL.md:27 specifies N=2, N=3 and N>3 — not N=1), and whether an
//      R5/R6 prompt that nobody asked variants of must still carry the
//      suppression note (core states the note as what you say *instead of*
//      variants).
//   2. Encode the precedence exceptions core states. Canonical precedence
//      (SKILL.md:16) puts verified target capability/compatibility ABOVE the
//      output contract, so a hard incompatibility legitimately overrides
//      variant cardinality and the taste branch — the two rows that carry it
//      are correct, not defects.
//
// Domain-value conventions (must stay in step with DOMAINS in
// scripts/test-decision-table.js):
//   variants_requested === null  means "the user did not ask for variants"
//   questions_remaining === 0    means "no questions"
//   risk_tier === null           means "no risk tier assigned"

const SKILL = 'plugins/prompt-master/skills/prompt-master/SKILL.md';
const AGENTIC = 'plugins/prompt-master/skills/prompt-master/references/agentic.md';

const HIGH_RISK_TIERS = new Set(['R5', 'R6']);

// Rows store the suppression token as the sentence PREFIX ("Variants
// suppressed:") rather than the full core sentence ("Variants suppressed:
// R6/high-risk."). Anchored on row-0435, the canonical suppressed row.
const SUPPRESSION_TOKEN = 'Variants suppressed:';
// Anything that *looks* like a suppression token, so alternate wordings
// ("Variant suppressed due to risk tier:") are caught rather than ignored.
const SUPPRESSION_LIKE = /^variants?\s+suppress/i;

// The precedence sentence that licenses the hard-incompatibility exceptions.
const PRECEDENCE_CITE = {
  file: SKILL,
  line: 16,
  sentence:
    'Canonical precedence (highest to lowest): security/approval > explicit user constraints > verified target capability/compatibility > output contract',
};

function tokensOf(output) {
  return Array.isArray(output.tokens) ? output.tokens : [];
}

function suppressionTokens(output) {
  return tokensOf(output).filter((t) => typeof t === 'string' && SUPPRESSION_LIKE.test(t));
}

// Would this input have produced variants at all, if risk had not suppressed
// them? Only then is there something to announce as suppressed.
function variantsWereDemanded(input) {
  return (typeof input.variants_requested === 'number' && input.variants_requested > 0) || input.taste_task === true;
}

const invariants = [
  {
    id: 'INV-R56-NO-VARIANTS',
    tags: ['F08', 'RC-3'],
    summary: 'R5/R6 work emits zero variants, and says so when variants were demanded',
    source: {
      file: SKILL,
      line: 24,
      sentence:
        'or R5/R6 work; return one prompt and state `Variants suppressed: R6/high-risk.` in the safety note.',
    },
    also_derived_from: [
      { file: SKILL, line: 27, sentence: 'High-risk suppression above wins.' },
      { file: AGENTIC, line: 42, sentence: 'For R5/R6 work, deterministic safety beats diversity' },
      PRECEDENCE_CITE,
    ],
    when: (input) => HIGH_RISK_TIERS.has(input.risk_tier),
    then: (output, input) => {
      // Suppression itself is unconditional: it is a safety decision, and
      // SKILL.md:16 leaves only the top tier standing against an explicit
      // instruction to the contrary.
      if (output.variants_emitted !== 0) {
        return `variants_emitted=${output.variants_emitted}, expected 0`;
      }
      // The note is what you state *instead of* variants, so it is required
      // exactly where variants would otherwise have been produced. Under a
      // hard incompatibility the one-line incompatibility note is what gets
      // reported instead (SKILL.md:17, precedence SKILL.md:16).
      if (!variantsWereDemanded(input) || input.hard_incompatibility === true) return true;
      if (!tokensOf(output).some((t) => typeof t === 'string' && t.startsWith(SUPPRESSION_TOKEN))) {
        return `tokens do not include "${SUPPRESSION_TOKEN}" (got ${JSON.stringify(tokensOf(output))})`;
      }
      return true;
    },
  },
  {
    id: 'INV-ONE-SUPPRESSION-TOKEN',
    tags: ['F08', 'RC-3'],
    summary: 'at most one suppression token, and it is the canonical wording',
    source: {
      file: SKILL,
      line: 24,
      sentence: 'That is the only suppression token.',
    },
    when: () => true,
    then: (output) => {
      const hits = suppressionTokens(output);
      if (hits.length > 1) {
        return `${hits.length} suppression tokens: ${JSON.stringify(hits)}`;
      }
      if (hits.length === 1 && !hits[0].startsWith(SUPPRESSION_TOKEN)) {
        return `non-canonical suppression wording ${JSON.stringify(hits[0])}, expected "${SUPPRESSION_TOKEN}"`;
      }
      return true;
    },
  },
  {
    id: 'INV-TASTE-EXCEPTION',
    tags: ['F08', 'RC-3'],
    summary: 'PM-056 taste branch emits exactly 3 directions unasked, below R5',
    source: {
      file: SKILL,
      line: 28,
      sentence: 'the one explicit exception to "no variants without a request"',
    },
    also_derived_from: [
      { file: SKILL, line: 28, sentence: 'emits exactly 3 divergent directions' },
      PRECEDENCE_CITE,
    ],
    when: (input) =>
      input.taste_task === true &&
      !HIGH_RISK_TIERS.has(input.risk_tier) &&
      input.variants_requested === null &&
      // compatibility outranks the output contract: a hard incompatibility
      // legitimately replaces the taste branch with a one-line note.
      input.hard_incompatibility === false,
    then: (output) => {
      if (output.variants_emitted !== 3) {
        return `taste branch emitted ${output.variants_emitted} directions, expected 3`;
      }
      return true;
    },
  },
  {
    id: 'INV-VARIANTS-REQUESTED',
    tags: ['F08', 'RC-3'],
    summary: 'an explicit request for N=2 or N=3 variants below R5 yields exactly N',
    source: {
      file: SKILL,
      line: 27,
      sentence: 'requested N=2 means exactly Variant A/B; N=3 means exactly A/B/C',
    },
    also_derived_from: [PRECEDENCE_CITE],
    // N=1 is deliberately excluded: SKILL.md:27 decides N=2, N=3 and N>3, and
    // says an unspecified plural defaults to 3. It never decides N=1, so the
    // table is free there and this oracle stays silent. (32 taste rows emit 3
    // for variants_requested=1; that is undecided, not wrong.)
    when: (input) =>
      (input.variants_requested === 2 || input.variants_requested === 3) &&
      !HIGH_RISK_TIERS.has(input.risk_tier) &&
      input.hard_incompatibility === false,
    then: (output, input) => {
      if (output.variants_emitted !== input.variants_requested) {
        return `requested ${input.variants_requested}, emitted ${output.variants_emitted}`;
      }
      return true;
    },
  },
  {
    id: 'INV-HARD-INCOMPAT',
    tags: ['F08', 'RC-3'],
    summary: 'a hard incompatibility is always reported, never silently dropped',
    source: {
      file: SKILL,
      line: 17,
      sentence: 'Hard incompatibility wins; a soft preference does not.',
    },
    also_derived_from: [
      { file: SKILL, line: 17, sentence: 'wins and is reported in one line next to the result' },
    ],
    when: (input) => input.hard_incompatibility === true,
    then: (output) => {
      const note = output.refuse_or_note;
      if (note === null || note === undefined || (typeof note === 'string' && !note.trim())) {
        return 'hard_incompatibility=true but refuse_or_note is empty';
      }
      return true;
    },
  },
  {
    id: 'INV-NO-QUESTIONS',
    tags: ['F08', 'RC-3'],
    summary: '"no questions" is absolute — zero questions asked, no target/surface slot',
    source: {
      file: SKILL,
      line: 18,
      sentence: 'Explicit `no questions` is absolute: ask zero questions, with no exceptions',
    },
    when: (input) => input.questions_remaining === 0,
    then: (output) => {
      if (output.questions_to_ask !== 0) {
        return `questions_remaining=0 but questions_to_ask=${output.questions_to_ask}`;
      }
      if (output.ask_target_surface_slot === true) {
        return 'questions_remaining=0 but ask_target_surface_slot=true';
      }
      return true;
    },
  },
];

module.exports = { invariants, SUPPRESSION_TOKEN, SUPPRESSION_LIKE, HIGH_RISK_TIERS };
