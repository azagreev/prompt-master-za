# Coding-agent profiles

Load this bundle only when [tool-profiles.md](../tool-profiles.md) selects it.
It is self-contained: every coding-agent prompt states starting state, target
state, file scope, allowed and forbidden actions, approval boundaries, stop
conditions, runnable verification, and required evidence. Apply the shared
execution controls in [agentic.md](../agentic.md) and use
[templates.md](../templates.md) Template H or M when their structure fits.

## Registry boundary

Resolve the route alias in [facts/index.json](../facts/index.json) and read only
the referenced provider shard. The registry alone owns underlying model IDs,
defaults, release channels, availability, context limits, and version-tied
commands or parameters. Apply `prompting_constraints` from the selected record;
do not enumerate model membership here. If facts or a routed profile are
missing, use [decompiler-fallback.md](decompiler-fallback.md).

## Shared coding-agent contract

- Anchor every instruction to named files/directories, functions, or artifacts;
  never issue an unbounded repository-wide edit.
- Define “done” with a command, expected exit/result, and evidence to return.
  Use exactly 3 total execution attempts: Attempt 1 is the initial execution,
  Attempt 2 is Retry 1, and Attempt 3 is Retry 2. After the third failure,
  stop/escalate with evidence from every attempt and an honest blocked report;
  never start a third retry (Retry 3).
- Stop before deleting files, installing dependencies, changing schemas,
  credentials, infrastructure, or external state unless explicitly authorized.
- Attach files, directories, logs, errors, screenshots, and MCP resources instead
  of paraphrasing them. Name an exemplar implementation when one exists.
- One scoped change gets one focused pass. Large independent work packages may
  use an orchestrator; the coordinator retains integration and verification.
- For taste-based work, request a prototype-first pass with exactly 3 divergent
  directions labelled `Fit`, `Risk / tradeoff`, and `When to use`. For an
  unfamiliar domain or codebase, request a blindspot inventory and decision
  forks without forcing a prototype or 3 variants.
- For long runs, log deviations under `## Deviations` and continue only when the
  choice is reversible, in scope, and below authority, cost, risk,
  policy/security, and external-impact thresholds. Stop for approval when any
  threshold or boundary expands.
- For internal CLIs, scripts, or house tools, do not paste help text or docs into
  the prompt; tell the agent to discover usage itself (`--help`, and reading
  `git log`/commit history), and prefer pointers (`file:line`) over pasted copies
  (pattern PM-062).
- For a capable agent, state the goal and its boundaries instead of scripting the
  tool-call order ("use Read, then Edit, then Bash…"); compound idioms like
  "commit, push, PR" are interpreted without step-by-step narration. This never
  relaxes the anchor rule above — file, scope, and authority boundaries stay
  mandatory; a boundary is not a step order (pattern PM-063).

## Agent memory files

This covers authoring or improving an agent memory/context file — Claude Code
`CLAUDE.md`, Codex `AGENTS.md`, Cursor `CURSOR.md`/`.cursor/rules`, and
`.claude/rules/*.md`. The deliverable form (file content versus a meta-prompt) is
fixed by the SKILL.md Primacy Zone hard rule; this section carries the evergreen
mechanics of the file itself. Keep volatile specifics out of prose: resolve the
current status of individual features from the selected Claude Code route registry
record (see Registry boundary) and mark anything unresolved `[unverified]`.

- **Hierarchy (broad to narrow):** enterprise/managed policy, then user scope
  (`~/.claude/CLAUDE.md`), then project scope (`CLAUDE.md` at the repo root), then
  a project-local git-ignored override (`CLAUDE.local.md`), then nested
  per-directory files loaded lazily when the agent reaches that subtree. Narrower
  scope wins on conflict.
- **Composition:** pull shared fragments in with `@path` imports instead of copying
  them, and scope conditional rules with `.claude/rules/*.md` files whose `paths:`
  frontmatter limits when each rule applies. Progressive disclosure: keep the root
  file thin and point to `agent_docs/*.md` (or similar) for detail the agent reads
  on demand rather than inlining everything.
- **Length and applicability:** keep the file short — the official norm is under
  ~200 lines — and include only universally-applicable instructions. WHY: the
  harness injects each memory file behind a "this may or may not be relevant"
  system-reminder, so narrow or task-specific lines are routinely ignored and only
  dilute the universal ones. If a rule does not apply almost everywhere, it belongs
  in the one-shot prompt or a scoped `.claude/rules/` file, not here.
- **Not a linter:** do not encode formatting or style enforcement in the memory
  file; route deterministic style to formatters, linters, and hooks. Reserve the
  file for judgement the agent cannot derive mechanically.
- **Skeleton (specificity-first, headers + bullets):** WHAT — a short map of the
  codebase (key directories, entry points, where things live); WHY — the purpose
  and the constraints that explain non-obvious choices; HOW — build/test/run
  commands and how to verify the work. Apply the "would removing this line cause a
  mistake?" test to every line, and reuse the Claude Code note below on converting
  recurring corrections into a concise project rule rather than accreting one-off
  fixes.
- **Optional behavioral block (not default):** only when the user wants it, offer a
  short principles section (for example Think Before Coding / Simplicity First /
  Surgical Changes / Goal-Driven Execution) as an add-on, held to the same
  removing-this-causes-mistakes bar.
- **Recommended setup (skeleton is primary):** deliver a hand-crafted skeleton as
  the primary artifact. `/init` may appear only as an optional recon step to draft
  a first pass, always followed by mandatory manual curation — never shipped as-is;
  do not present `/init` or any auto-generator as a substitute for the curated
  file.

## Codex

- Route code, repository, command, test, review, and developer-tool work here,
  including work reached through a ChatGPT client. Do not use the non-code
  ChatGPT Chat/Work profile.
- Keep model and execution controls in `Recommended setup:` and resolve them only
  from the selected Codex route record. Do not put UI labels, config keys, or API
  request fields in the fenced task prompt unless Codex configuration is the
  requested artifact.
- Use subagents only for independent bounded packages. Give each scope, allowed
  resources, result/evidence schema, and stop condition; the coordinator owns
  dependency order, integration, conflict resolution, and final verification.
- Prefer a deeper single-agent choice for a hard sequential change. Never
  simulate multi-agent work with role-play personas or force fan-out by file.
- Challenge expensive configurations with a dated workload-relevant comparison:
  test smaller-tier/higher-effort and deeper-single-agent alternatives, measure
  completed-task quality/cost/latency, and discard dominated options. Do not turn
  a community benchmark snapshot into a universal ranking.
- Promise exact worker count, nesting, or per-agent model selection only when the
  selected surface verifies it. Custom agent files are a separate explicit
  configuration request, not ordinary prompt content.

## Claude Code

- Front-load intent, exact scope, constraints, acceptance criteria, relevant
  artifacts, and session strategy. Explicitly request tool reads when needed.
- Prevent over-engineering: “Only make requested changes; no extra files,
  abstractions, refactors, or features.”
- For multi-file or unfamiliar work, explore, plan, review the plan, implement,
  and verify; skip plan overhead when the entire diff is one obvious edit.
- Escalate verification by stakes: prompt check, then a recurring goal/stop gate.
  When the selected record carries `self_verifying`, stop there — the agent
  already checks its own work, so do not append a routine reviewer pass over it.
  Keep an independent correctness-only reviewer only at a consequence boundary:
  irreversible, externally visible, or security-relevant change. Reviewers flag
  correctness and evidence gaps, not style preferences.
- Delegation ceiling: give a subagent only large, genuinely independent,
  parallelizable work such as a wide multi-file investigation. Do not delegate
  what the agent can finish in a handful of tool calls, and never spawn one to
  re-check the agent's own output. When a single subagent can do the job, ask
  for one instead of several and state the ceiling in the prompt.
- Narration cadence: one sentence before the first tool call, an update only on
  a real finding or a change of direction, and a closing message that opens with
  the outcome and puts supporting detail after it.
- Written-artifact length: when the run writes files — reports, notes,
  summaries — require their length to match what the task needs, with no filler
  sections, repeated summaries, or boilerplate. This is a separate control from
  the depth setting, which governs work done rather than words produced.
- Keep unrelated tasks in new sessions. After repeated failed corrections,
  restart with a clean prompt containing what was learned; rewind before
  accumulating contradictory corrections and compact before context pressure.
- Convert recurring corrections into a concise project rule, pruning any line
  whose removal would not cause mistakes.
- Batch/headless prompts must be self-contained and machine-checkable, constrain
  allowed tools, and specify what to do with results because questions may be
  impossible. Use a fresh writer/reviewer split for consequential work.
- Scope code review to a target diff/file/branch and apply the review-request
  controls from [templates.md](../templates.md).
- Context placement: for a Claude Code prompt, keep persistent,
  universally-applicable context (stack, conventions, commands) in `CLAUDE.md` and
  the task-specific detail in the one-shot prompt. The emit rule for the
  `Recommended setup:` split lives in the SKILL.md Memory Block; apply it here with
  the recurring-corrections rule above and the `Agent memory files` mechanics,
  without restating them.
- Model versus effort (dated 2026-07-21; source: Habr №1057268, translating Lydia
  Hallie): treat the model and the reasoning-effort control as two independent
  levers — the model is what the agent KNOWS (capability); effort is how much WORK
  it does (files read, tests run, verification depth). When a result is wrong,
  first check the context and `CLAUDE.md`; then decide whether it lacked knowledge
  (escalate the model) or did not work hard enough (raise the effort). This
  decision rule is evergreen and names no tier or level.
- The `Recommended setup:` note MAY carry a one/two-line model/effort hint
  (baseline plus one escalation condition), placed below the finished prompt and
  never inside the fenced body. Resolve every volatile specific — which model
  tiers exist, tier names, the effort ladder, any default — only from the selected
  Claude Code route registry record; never hardcode them here. If no verified
  record backs the hint, omit the model/effort line (fail closed), as the Codex
  route does.

## Cortex Code

- Treat it as an agent that can edit files, run commands/SQL, and affect hosted
  objects. Apply the shared anti-overengineering and human-review gates.
- Reference installed skills rather than copying their instructions into every
  task.
- Prefer verified platform-native SQL and in-platform application connections;
  retrieve exact tool names from the registry/current local help.
- Break long work into tracked tasks and steps; unstructured long prompts lose
  coherence.
- For headless use, request structured events and machine-checkable completion;
  verify the current command and output format before use.

## Antigravity

- Describe one outcome-focused deliverable per session.
- Ask for a reviewable artifact such as a task list or implementation plan before
  execution when the work is broad.
- Include browser-based UI verification at the user-required viewports and ask
  for evidence.
- Set the autonomy and destructive-command approval boundary explicitly.

## Cursor / Windsurf

- Give file path, function/symbol, current behavior, desired behavior,
  do-not-touch list, language/runtime constraints, and “Done when”.
- Never give a global edit without a path anchor.
- Split complex dependent work into sequential prompts with verification between
  them.

## Cline (formerly Claude Dev)

- State starting state, target state, file scope, stop conditions, and approval
  gates. Name files to edit and files to leave untouched.
- Require approval before terminal commands or dependency installation when the
  user has not already authorized them.
- Use verified file search, codebase reading, and browser capabilities for
  context; never assume the underlying provider or its prompting behavior.
- Break multi-step work into checkpoints and review the agent's task list before
  execution.

## GitHub Copilot

- Put the exact function signature, docstring, or implementation comment directly
  before the requested completion.
- Describe input and return types, edge cases, invariants, and prohibited
  behavior; predictive completion needs ambiguity removed.
- Keep the request local to one completion and provide nearby examples/tests.

## GLM Coding Plan / ZCode

- Reasoning is always on and cannot be switched off. On the pay-as-you-go
  surface a disabled toggle is rejected outright; the plan documents converting
  it to the lightest effort instead, but that mapping was published for one
  model and has not been restated for the others, so treat the outcome of
  disabling as unspecified rather than safe. Either way the reasoning still
  happens: never present disabling as a cost control, and never let a prompt
  assume the reasoning was skipped.
- The plan bills in credits, not tokens, and its members differ several-fold in
  credit cost for the same work. When the task does not need the most capable
  member, name the cheaper one explicitly instead of leaving the choice to a
  harness default, and check the off-peak rate before proposing to split a long
  run to save quota.
- Set the effort level from the selected record's verified values; the plan's own
  default is its deepest level. For long-horizon work raise the effort rather
  than splitting the task into shallower runs.
- Address the plan's coding endpoint and its quota, never the general
  pay-as-you-go endpoint. They are separate products, and crossing them changes
  both billing and which models answer.
- Preserve reasoning state across a multi-step tool loop: return the provider's
  reasoning field unmodified and in its original order, and concatenate streamed
  tool-call argument deltas by their index.
- Model resolution belongs to the registry. The set of models a plan actually
  serves changes independently of the model name a request asks for, so never
  promise a specific version from the request string.

## Kimi Code / Kimi Code CLI

- Keep thinking on. Turning it off is not a cheaper setting here — it routes the
  request to a different, older model than the one that was asked for, and the
  reply arrives with no sign that the substitution happened.
- Use the plan's own model identifiers from the selected record, never the
  human-readable model name; a version-style name is rejected. The identifiers on
  this subscription differ from the ones the pay-as-you-go platform accepts.
- Address the subscription's base URL, not the general platform's. They are
  separate products with separate keys, and a key from one is refused by the
  other.
- Set the effort level once, at the start. Changing effort or model mid-session
  invalidates the accumulated context cache and forces a re-prefill, so a new
  session is cheaper than a switch. An effort value outside the record's list is
  a request error, not a silent downgrade.
- Model access is tiered by subscription: exceeding the plan's entitlement fails
  the request rather than degrading it, so treat the tier as a prerequisite to
  verify and never promise a context window the plan may not include.

## Devin / SWE-agent

- State the repository starting state and concrete target state.
- Give a strict filesystem scope and name config, infrastructure, CI, and other
  areas that must remain untouched.
- Supply forbidden actions, approval gates, verification commands, and a final
  evidence schema; autonomous browsing and terminal access do not remove these
  boundaries.
