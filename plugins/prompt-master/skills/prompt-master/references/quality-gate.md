# Quality Gate — Conditional Depth

Load this file only for agentic, research, composite, or high-risk prompts.
`node references/scripts/pm-load.js section references/quality-gate.md "<heading>"`
prints one section. SKILL.md keeps the trigger and the canonical one-line rule;
this file keeps the repair detail, the per-dimension critique, the technique
wordings, and the agentic notice.

## Scope and Agentic Repairs

The repairs for the scope and agentic triggers listed in the SKILL.md Diagnostic
Checklist. The trigger is enough to decide the route; this is what to write once
the route is agentic.

**Scope**
- No file or function boundaries for IDE AI → explicit scope lock.
- No stop conditions for agents → completion and stop triggers, with human
  review only at the R4-R6 boundary.
- Entire codebase pasted as context → scope to the relevant file and function.
- Security-sensitive refactor/migration (auth, crypto, payments) → add a hard
  security-equivalence invariant: do not weaken the signing algorithm, hash cost,
  constant-time comparison, or token/secret format.
- Behavior-preserving refactor/migration assuming tests exist → confirm or
  establish characterization tests first ("0 failed" with 0 tests is false
  confidence); on a migration behavioral assertions stay green but test plumbing
  (mocks, imports) may change — never write "tests pass unchanged" next to a
  migration.

**Agentic**
- No starting state → add the current project state; no target state → add the
  specific deliverable.
- Silent long-running agent → report only meaningful milestones, state
  transitions, blockers, approvals, and final evidence, with no ceremonial
  progress after every step.
- Unattended run and the selected record carries `early_stop_guard` (Fable 5.2:
  only at `low`/`medium` effort or after seen early stops) →
  `pm-load.js section references/templates.md "Finish the whole task"`.
- Unattended run with no dedicated place for problems the agent cannot fix (a
  "skipped: reason" line does not count) → add a final-report section "Problems
  with the task or environment" for what is still broken after the agent has
  worked through it within the attempt limit: a missing or unreadable file, a
  credential or access that does not work, a tool that fails or returns nothing
  without an error, instructions that contradict each other or the repository.
  Each entry names what was tried and the evidence; in an unattended run the
  honest blocked report goes here.
- Unrestricted filesystem → scope lock on which files and directories are
  touchable.
- No human review trigger → add "Stop and ask before: [irreversible action or any
  authority/scope/cost/risk/policy/security/external-impact expansion]" at the
  R4-R6 boundary.
- No runnable self-check → a pass/fail check with exactly 3 total attempt slots,
  `Attempt 1` initial execution, `Attempt 2` Retry 1, `Attempt 3` Retry 2; after
  the third failure stop/escalate with the evidence from all attempts and never
  start Retry 3 (PM-052).
- No plan-deviation rule for a long run → `pm-load.js pattern PM-057`; log the
  deviation under `## Deviations`.
- Taste-based or new-domain ask → the drainability check in the SKILL.md Intent
  Extraction section (PM-056).
- Delegation split per file → one package/one job packets.
- Chat request mixed with multi-agent mechanics, or no execution mode where the
  runtime needs one → resolve the mode, move mechanism fields out of the body.
- "Multi-agent" without at least two independently executable work packages → do
  not simulate personas, offer a sequential specialist chain, or force fan-out;
  ask for or derive bounded independent workstreams, or recommend a deeper
  single-agent mode when the task is sequential.

## Extended Self-Critique

This expands the [SKILL.md RECENCY pass](../SKILL.md#recency-zone--self-critique-and-success-lock),
dimension by dimension. Apply its internal single-pass controls and the
[readiness evidence gate](../SKILL.md#intent-extraction); this section adds detail,
not another pass or a separate verdict.

1. **Clarity & Scope** — one unambiguous operation; scope bounded; no
   two-tasks-in-one; the most critical constraints sit in the first 30%;
   each rule says plainly when it applies and why; no emphasis words
   (IMPORTANT, CRITICAL, all caps) as an effort signal, since effort settings
   control depth; write NEVER only where no exception is intended, otherwise
   name the condition ("ask before deleting files", not "never delete files").
2. **Output Contract & Parseability** — format and length are explicit; if the
   output is structured (JSON, code, table), its shape is unambiguous and
   parseable.
3. **Token & Cost Efficiency** — every sentence is load-bearing; no vague
   adjectives, padding, or restated instructions. Use the minimum sufficient
   scope, retrieval breadth, regeneration, review, and agent/model effort;
   exhaustive scans, fan-out, or heavier resources require task-specific
   justification. Apply the post-prompt note rule in
   [SKILL.md](../SKILL.md#recency-zone--self-critique-and-success-lock).
4. **Model-Aware Fit** — matches the selected profile and fact-record
   constraints; no fabricated capability, stale route, incompatible technique,
   visible reasoning when forbidden, or CoT when `no_cot` applies.
5. **Completeness & Context Health** — nothing missing that would force a
   re-prompt; carried decisions and artifact references are current. Re-anchor
   compactly when the task changes, corrections conflict, or obsolete artifacts
   dominate; never add a periodic turn-count ritual.

## Higher-Risk Techniques

These carry higher fabrication risk inside a single prompt. Apply one only when
the user explicitly requests it and the selected target record supports it;
otherwise prefer the simpler techniques below.

- **Mixture of Experts** — simulated multi-persona routing in a single forward pass
- **Tree of Thought** — simulated branching without real parallel execution
- **Graph of Thought** — requires an external graph engine not present in most tools
- **Universal Self-Consistency** — requires independent sampling passes
- **Prompt chaining as a layered technique** — compounds fabrication risk across longer chains

## Safe Techniques

Apply only when genuinely needed; the trigger for each is already in SKILL.md
(Hard rules or the Diagnostic Checklist). This section supplies the wording.

**Role assignment** — add a specific expert identity only when expertise,
audience, authority boundary, or voice materially changes the result; complexity
alone is not a reason.
- Weak: "You are a helpful assistant"
- Strong: "You are a senior backend engineer specializing in distributed systems who prioritizes correctness over cleverness"

**Few-shot examples** — when format is easier to show than describe, provide 2 to
5 examples. Apply when the user has re-prompted for the same formatting issue
more than once.

**Grounding anchors** — for any factual or citation task:
"Trace each factual claim to supplied or retrieved evidence. Separate source facts from explicit inference, note conflicts and freshness, and mark unsupported claims [uncertain]. Do not fabricate citations or statistics."

**Research grounding** — for deep-research / multi-source report tasks (Template
N): retain the closing **Data gaps & confidence** label for compatibility, but
define confidence as evidence-backed authority, quality, agreement/conflict,
coverage, and freshness — never model self-confidence. Prefer primary sources
only when they are authoritative and domain-appropriate; otherwise use the best
available source hierarchy. Cap lists (top-N, not "all"). Stronger than a bare
[uncertain] tag.

**Source citations** — for factual / research / report prompts targeting
retrieval, use provider-supported attribution. For non-Sonar tools that support
prompt-controlled citations, add: "Cite each non-obvious factual claim inline
with a link to the source you actually opened; end with a sources list; never
fabricate a citation or URL; if a claim can't be sourced, mark it [uncertain]."
For Sonar API, apply R-014 (`pm-load.js pattern PM-045`). Apply citation
instructions only when the tool supports them and the task is factual.

**Chain of Thought** — for logic, math, and debugging only when the selected
registry record does not carry `no_cot`, `adaptive_thinking`, `outcome_first`, or
`no_visible_reasoning`.
"Use private scratch work before answering; output only the final answer."
Exact constraint membership comes only from the selected fact record; never
maintain a model list here.

## Agentic Output Warning

For prompts targeting agentic tools (Claude Code, Devin, Grok Build / Cursor, Devin Desktop / Windsurf, Cline,
Bolt, SWE-agent, Manus, or anything that executes commands or edits files —
mandatory for Templates G, H, M and any prompt referencing filesystem, terminal,
dependency, or database operations), append this notice below the fenced prompt:

"This prompt is for an agentic tool with real system access. Review the scope locks, forbidden actions, and stop conditions before pasting. Confirm file paths, directories, and permissions match the actual project."
