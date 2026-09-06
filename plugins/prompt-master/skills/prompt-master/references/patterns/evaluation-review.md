# Evaluation-and-review patterns

Load this shard when a result lacks acceptance evidence, validation, a runnable
self-check, or a bounded review contract.

<a id="pm-003-no-success-criteria"></a>
## PM-003 — No success criteria
**Applies when:** multiple outcomes could be called complete or better.
**Failure:** completion becomes a subjective assertion rather than an observable result.
**Repair:** define task-relevant pass/fail observations without inventing unavailable tests or authority.
**Do not apply when:** the task is deliberately exploratory and produces options rather than a final result.
**Canonical owner:** patterns.
**Related:** PM-001, PM-032, PM-052.

<a id="pm-042-unhandled-output-validation"></a>
## PM-042 — Unhandled output validation
**Applies when:** an output can be syntactically plausible while semantically or structurally wrong.
**Failure:** the workflow accepts the artifact without checking its required schema, invariants, or behavior.
**Repair:** add the cheapest available validation at the appropriate output boundary and require its observed result.
**Do not apply when:** the output is a non-final draft or no meaningful validation is available.
**Canonical owner:** patterns.
**Related:** PM-003, PM-037, PM-052.

<a id="pm-052-no-runnable-self-check"></a>
## PM-052 — No runnable self-check
**Applies when:** an agent can execute a runnable check or inspect an observable artifact (screenshot, rendered output, simulator/browser state) that meaningfully tests its change.
**Failure:** looks done or the agent's assertion becomes the completion signal and the user inherits the verification loop.
**Repair:** require pass/fail evidence from a runnable check (exit code, test suite, linter) or an observable feedback loop (screenshot diff, rendered output, simulator/browser state) — both are equal-standing evidence — with exactly three total attempt slots; after the third failure stop and report all attempt evidence.
**Do not apply when:** the task is brainstorming or draft-only, or neither an authorized runnable check nor an inspectable observable artifact exists; then require the strongest available non-execution evidence. A redundant standalone re-check over a `self_verifying` record is PM-064 territory — apply that pattern there instead of weakening this one; the runnable or observable evidence requirement above still stands.
**Canonical owner:** [SKILL.md](../../SKILL.md).
**Related:** PM-003, PM-022, PM-032, PM-042, PM-055, PM-064.

<a id="pm-055-unbounded-review-request"></a>
## PM-055 — Unbounded review request
**Applies when:** a reviewer is asked to find all issues without severity, evidence, scope, or convergence rules.
**Failure:** review expands indefinitely, rewards speculative nits, and triggers costly re-review loops.
**Repair:** bound scope and convergence, require the reviewer to report every finding it observes, then filter that full report in a separate pass against a stated materiality threshold; require artifact evidence for behavior claims and narrow re-review to unresolved material findings. Do not cap the review with instructions such as report only high-severity issues or be conservative: they are executed literally and suppress findings the filtering pass would have kept. On re-review, report every remaining Important finding and any new Important regression, and no new nits; a full pass happens only when explicitly requested.
**Do not apply when:** exhaustive compliance review is explicitly required and its authority, corpus, and budget are defined.
**Canonical owner:** patterns.
**Related:** PM-015, PM-041, PM-043, PM-052, PM-060, PM-064.

<a id="pm-064-redundant-verification-or-re-check-instruction"></a>
## PM-064 — Redundant verification or re-check instruction
**Applies when:** a prompt or an inherited harness scaffold adds a standalone re-check — double-check the answer, re-verify before responding, a final verification step, or a subagent that reviews the same work.
**Failure:** the instruction compounds with the self-checking the target already performs, so the run pays extra tokens and latency for a pass that repeats work already done.
**Repair:** delete the standalone re-check and keep one evidence requirement — the runnable or observable check that already governs acceptance — stated as the observation that must hold.
**Do not apply when:** the selected fact record does not carry `self_verifying`, or an independent check at that boundary is required by policy rather than by habit.
**Canonical owner:** patterns.
**Related:** PM-041, PM-052, PM-055, PM-061.
