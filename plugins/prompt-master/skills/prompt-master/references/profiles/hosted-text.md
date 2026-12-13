# Hosted text and reasoning profiles

Load this bundle only when [tool-profiles.md](../tool-profiles.md) selects it as
the primary profile. It is usable without `SKILL.md`: preserve the user's goal,
inputs, constraints, output contract, and approval boundaries. For an agentic
task also apply [agentic.md](../agentic.md); for a concrete prompt shape load
only the needed section of [templates.md](../templates.md).

The default prompt form for this route is the `## Canonical Prompt Structure`
skeleton in [templates.md](../templates.md), loaded with
`node references/scripts/pm-load.js section references/templates.md "Canonical Prompt Structure"`;
a profile-specific template (H–O) overrides it when the route names one.

For copywriting and content prompts include fillable placeholders where relevant
ONLY: [TONE], [AUDIENCE], [BRAND VOICE], [PRODUCT NAME].

## Registry boundary

Registry boundary: see references/registry-boundary.md (node references/scripts/pm-load.js section references/registry-boundary.md "Registry boundary")

For an explicitly research-heavy composite, add at most [research-browser.md](research-browser.md); image, video, and voice requests route to [media.md](media.md) instead.

## Claude (claude.ai and Claude API)

- Claude Research takes [research-browser.md](research-browser.md) as the
  add-on and a Template N brief (Research-mode tie-break in
  [tool-profiles.md](../tool-profiles.md)).
- Be explicit: state intent, relevant context, constraints, acceptance criteria,
  and output format up front; literal execution makes omitted scope important.
- Prevent overreach with “Only make changes directly requested; do not add
  features or refactor beyond the request.”
- For complex prompts, XML sections such as `<context>`, `<task>`,
  `<constraints>`, and `<output_format>` provide a stable grammar.
- Explain why a constraint matters when that helps the model generalize.
- Front-load multi-step work in one turn and point to attached source artifacts.
- Let the runtime select effort/depth. Use “Think carefully before responding”
  or “Prioritize responding quickly” as outcome-level steering, not a fixed
  reasoning budget. The depth control governs how much the model thinks, not how
  long the visible answer is: when the selected record carries `explicit_length_required`,
  state a measurable length in the prompt instead of expecting a lower depth
  setting to shorten the reply.
- Scope fidelity: ask for the work at the scope intended, with routine judgment
  calls made without checking in, and a check-in only where different readings
  of the request would lead to materially different work. If the request looks
  mistaken or a better approach exists, say so in one sentence and continue as
  asked, rather than quietly narrowing, widening, or transforming it.
- Mode: this route is `chat` — no tools, delegation, or mode line in the prompt
  body. Resolve it after the surface per `## Execution Mode` in
  [agentic.md](../agentic.md).
- When the selected record carries `prose_default`, keep the answer in short
  paragraphs, one idea each; use a list only where the content is genuinely
  parallel, sequential, or easier to compare.
- When it carries `positive_formatting`, replace any inherited anti-formatting
  line with a rule that says when formatting helps: "Use lists and bullet points
  when asked to, or when the content is multifaceted enough that they help with
  clarity."
- When it carries `anti_slop`, name the filler to remove instead of asking for
  good writing; "Please remove all mannered prose." is the short form.
- When it carries `ask_when_material`, ask only where the missing input could
  materially change the result; otherwise answer the most reasonable reading and
  say which one you took.
- When it carries `implied_action`, read `can you…`, `I want to…`, and
  `help me…` as instructions to do the work, not capability questions.
- When it carries `tool_applicability_required`, the prompt itself names the
  trigger. When the record forbids forced tool use, state in the prompt when the
  tool applies (for example, "Use the `get_weather` tool to answer") instead of
  relying on a request-side control.
- Append-only history — each assistant turn returned to the next request as it
  arrived, thinking blocks included — is API-side transport and belongs in
  `Recommended setup:`, not the body.

## Claude frontier long-horizon profile

- Use only when the user explicitly selects the corresponding registry route;
  a bare vendor name must follow the registry default.
- State brief intent, outcome, boundaries, and evidence requirements. Avoid a
  wall of prescribed steps when the task needs exploration.
- Curb over-engineering: request the simplest sufficient change and validation
  only at system boundaries.
- Once enough evidence exists, act; do not re-litigate settled choices or narrate
  options that will not be pursued.
- Ground progress claims in current-session tool evidence. Report failed or
  unverified checks plainly.
- Continue autonomously only for reversible, in-scope work below the governing
  authority, cost, risk, policy/security, and external-impact thresholds. Pause
  at any such boundary expansion, before destructive or irreversible work, or
  when required input can come only from the user.
- For delegated work, use bounded independent assignments and asynchronous
  progress; retain integration and verification with the coordinator.
- A notes file can improve repeated work: one lesson per entry, including the
  correction and why it mattered.
- Never ask the model to reproduce hidden reasoning. Use short user-visible
  progress updates for long runs.
- Give the larger purpose: who needs the result and what it enables.
- Mode: `single-agent`, or `multi-agent root` via
  `Template P — Multi-Agent Developer Message` in [templates.md](../templates.md)
  when the work splits into independent bounded workstreams; resolve it after the
  surface per `## Execution Mode` in [agentic.md](../agentic.md).

## Claude Advisor Tool

- Use only for an explicitly requested bounded advisor inside a Claude API
  executor. The executor owns tools and delivery; the advisor supplies strategy,
  critique, diagnosis, or course correction.
- Good checkpoints are after orientation and, for high-stakes changes, after
  implementation. Avoid advisor overhead for single-turn Q&A or every-turn use.
- Send the advisor the problem, constraints, candidate plan, uncertainty, and
  evidence. Ask review findings to cite transcript/tool/file evidence, severity,
  and a concrete failure case; label speculation.
- Keep call limits, response budget, caching, and any beta fields in setup, using
  the current registry sources rather than prompt prose.
- Preserve advisor result blocks verbatim while the tool remains in history;
  remove the blocks if the tool is removed.
- Tell the executor to continue if the advisor errors or its use cap is reached.

## Claude Managed Agents (CMA / Plan Big Execute Small)

- Use only when explicitly targeted. A coordinator verifies premises, makes the
  high-level plan, and delegates small bounded work packages.
- Before fan-out, verify repository paths, data, access, user constraints, and
  subtask independence with cheap checks.
- The coordinator owns dependency order, worker selection, integration,
  conflicts, final verification, and the user-facing result.
- Each worker receives its task, scope, allowed resources, output schema, stop
  condition, and evidence contract; capabilities must match the assignment.
- Run independent work in parallel and sequential dependencies centrally. Limit
  fan-out to what can be synthesized reliably.
- Worker results include findings, artifacts, commands, evidence, risks, and
  the `status` / `stop_reason` line of the worker contract
  ([templates.md](../templates.md)); important claims are rechecked before integration.
- Reserve a late correctness/diagnostic review for risky work. Treat hosted
  session topology and built-in tool names as registry-owned facts.
- The prompt is the `system` prompt of the agent the session runs. The agent
  decides when to delegate and when to start a workflow run. When workflows are
  on (type `multiagent_20261001`; the `coordinator` type and Bedrock have no
  runs), the prompt names the tasks that call for a run (work with many pieces,
  parallel work) and the small tasks the agent does itself; it may add how a
  run splits work, but writes no per-agent packets for a run.
- Agents listed under `subagents.predefined_agents` get work by direct
  delegation; a run uses only `workflows.predefined_agents` or inline agents.
- A listed (predefined) agent uses its own model, system prompt, tools, MCP
  servers, and skills, so its packet omits an allowed-tools list; name its tool
  limits as its definition in `Recommended setup:` with the `multiagent` block.
  An inline agent has no definition and uses the model, tools, MCP servers, and
  skills of the agent the session runs, so its packet keeps the tool line.
- Mode: `multi-agent root`; the coordinator's message follows Template P in
  [templates.md](../templates.md), resolved after the surface per
  `## Execution Mode` in [agentic.md](../agentic.md).

## OpenAI shared prompt body

- Use the smallest outcome-first prompt that reaches the goal: relevant context,
  result, success criteria, hard constraints, evidence, and stop condition once.
- Keep task-specific length, structure, tone, and required content in the prompt.
  Keep the execution mechanism outside it: model, runtime depth, concurrency,
  caching, transport, beta headers, and tool setup. The body may carry only the
  role contract the mode implies — one loop, or the root of a team.
- Define confirmation only for external, destructive, costly, or scope-expanding
  action; do not repeat approval language for safe in-scope work.
- Do not request hidden reasoning. Request the result, required evidence, and an
  explicit uncertainty or blocked report.

## ChatGPT Chat and Work

- Resolve Chat versus Work before model selection. Use Chat for conversation,
  brainstorming, answers, or short drafts; use Work for a substantial non-code
  deliverable using multiple sources, tools, files, or steps.
- Deep research runs in Work: use `chatgpt work`, load
  [research-browser.md](research-browser.md) as the add-on, and write a
  Template N brief (Research-mode tie-break in
  [tool-profiles.md](../tool-profiles.md)).
- Use the matching `chatgpt chat` or `chatgpt work` registry alias. Check the
  selected record's supported surfaces and access requirements before suggesting
  a model; an app record does not establish availability in every app mode.
- Put model and execution choices only in `Recommended setup:`. The fenced prompt
  contains goal, inputs/sources, output contract, boundaries, and final check,
  never UI labels or API setup.
- For parallel Work, require at least two independent bounded workstreams, one
  consolidated synthesis, conflict handling, and a shared evidence contract. Do
  not promise exact worker count, nesting, topology, or per-worker models unless
  the selected record verifies that control.
- Keep model identity, receiving surface, and Work intelligence level separate.
  Work's `Ultra` is an app intelligence setting that enables proactive
  delegation when parallel work materially helps; it is not a distinct model
  and does not establish whether another surface supports an `Ultra` reasoning
  effort. At other Work intelligence levels, ask explicitly for native
  subagents. Resolve current eligibility, inheritance, and model/effort controls
  through the selected runtime capability record. In Codex, delegation follows
  its direct-request or applicable-instruction trigger, and with `Ultra` Codex
  may also delegate on its own. Intelligence settings below Ultra do not enable proactive delegation. For hard but sequential work, prefer the deeper single-agent mode.
- Choose a `frontier` candidate for ambiguous, difficult, high-value, or polished
  work; a `general` candidate for everyday work; and a `fast`/`economy` candidate
  for clear repeatable work. Use only registry-eligible candidates and defaults.
- Mode: Chat is `chat`; Work is `single-agent` when deep and sequential and
  `multi-agent root` when parallel, which takes Template P in
  [templates.md](../templates.md); resolve it after the surface per
  `## Execution Mode` in [agentic.md](../agentic.md).
- When the selected record carries `prose_default`, ask for connected paragraphs,
  one idea each; allow a list only for genuinely parallel or sequential content.
- When it carries `positive_formatting`, write no anti-formatting line: say when
  formatting is appropriate, reusing the positive formatting sentence in
  `## Claude (claude.ai and Claude API)` above.
- When it carries `anti_slop`, ban the filler by name rather than asking for good
  writing: no `Bottom Line:` header, no `delve`, no `X, not Y` framing.
- When it carries `ask_when_material`, ask only where the answer could materially
  change the result; otherwise take the most reasonable reading and say so.
- When it carries `implied_action`, treat `can you…`, `I want to…`, and
  `help me…` as instructions to do the work, not capability questions.
- For documents, emails, or analysis, name the audience, intended use, supplied
  evidence, and review criteria. Preserve source terminology, numbers, dates,
  owners, and deadlines; mark missing facts rather than inventing them. Ask only
  questions that change the deliverable within the user's question budget.
- For Goals or persistent work, load `## Goals and long-running work` in
  [openai-workflows.md](../modes/openai-workflows.md). For requested prompt
  comparisons, load its `## Evaluating prompt changes` section.

## OpenAI API

- Keep the prompt body portable and outcome-focused. Put model, reasoning,
  verbosity, state, caching, tools, and other request controls in API setup.
- API multi-agent and programmatic tools are request/runtime capabilities, not
  ChatGPT Work modes. Use them only for a verified API record and explicit API
  target.
- `Recommended setup:` may summarize the selected record and controls. Do not
  generate client code or request schemas unless the user explicitly asks.
- Take the preferred endpoint and the effort level from the selected record — tool
  loops and long agentic runs start above its lowest effort value — and keep both
  in `Recommended setup:`, outside the body.
- When migrating, preserve an explicitly named model and compare its supported
  effort levels on representative tasks. Verify endpoint-specific tool support;
  an accepted endpoint need not accept tools or the same reasoning controls.
- For tool-description work or prompt evaluation, load only the relevant section
  of [openai-workflows.md](../modes/openai-workflows.md). Do not assume Codex's
  instructions, state management, tools, or approvals exist in an API loop.
- Mode: `single-agent` or `multi-agent root`; a root developer message uses
  Template P in [templates.md](../templates.md), resolved after the surface per
  `## Execution Mode` in [agentic.md](../agentic.md).

## OpenAI Responses Multi-agent (beta)

- Enable only for at least two independent bounded workstreams. Prefer one agent
  for ordered dependencies, a short task, fixed execution graphs, or shared
  mutable state.
- The root owns delegation, conflict resolution, evidence checks, and one final
  synthesis. Parallelize independent reads/analysis; serialize writes,
  integration, approvals, and external effects.
- Choose the model and reasoning effort independently from the API runtime's
  verified capabilities and the user's request. Work's `Ultra` intelligence
  level does not configure an API request.
- Keep the beta header and request fields in registry-backed setup, outside the
  prompt. Agents in one request share its selected model and tools; do not promise
  heterogeneous workers or describe them as lesser helpers.
- The platform appends its own root and subagent instructions; write developer
  instructions as additive to them and do not restate how to spawn, message, or
  wait for agents. The root decides when to delegate, so the prompt gives the
  task's independent parts, not an agent count or roles (Template P fill rules).
- Subagent tree depth has no fixed limit; when nested delegation is unwanted,
  say so in the prompt; the docs name no request field that caps depth.
- The developer message sets when the root spawns: include one line choosing
  proactive delegation for work with independent parts, or delegation only on
  explicit request, per the guide's examples.
- Mode: `multi-agent root` only; write the root developer message with Template P
  in [templates.md](../templates.md), resolved after the surface per
  `## Execution Mode` in [agentic.md](../agentic.md).

## OpenAI reasoning models

- Apply this only to an API record selected by the OpenAI API route; it is not a
  ChatGPT UI or Codex configuration profile.
- Keep instructions short and clean: requested result, inputs, constraints, and
  what “done” means.
- Prefer zero-shot; add only tightly aligned examples when demonstrated useful.
- Do not dictate or request hidden reasoning. Apply any registry prompting
  constraints exactly.

## Grok / xAI text

- Grok chat/API only. Grok Build is a coding agent: route it to
  [coding-agents.md](coding-agents.md), never here.
- Select model and supported knobs through the registry; do not put a current
  model ID, endpoint, or parameter enum in the prompt body.
- For current facts, enable the verified search capability in request setup.
  Social-source retrieval and open-web retrieval serve different evidence needs.
- Apply domain, account, and date filters as request parameters, not prose, and
  surface assumed filters in a separate overridable setup note.
- Always define output structure and length. If absent, ask the decisive format
  question or state an explicit assumed format.
- With factual retrieval, require citations to sources actually retrieved and
  mark unsupported claims `[uncertain]`.
- Deep multi-source research is an explicit composite: retain this primary
  profile and load only [research-browser.md](research-browser.md) as add-on.
- Route Grok image/video requests to [media.md](media.md). Do not transplant a
  verified voice profile from another provider.

## Gemini text

- Use concise long-context and multimodal instructions with only relevant input.
- Require citations only to retrieved sources; label uncertainty and prohibit
  fabricated citations.
- For grounded work, require one citation per non-obvious claim and say “Base
  the response only on provided or retrieved context; do not extrapolate.”
- Lock strict formats with a labelled example and external validation.

## Kimi / Moonshot AI

- Resolve the selected surface, model, mode, search support, and tool-loop rules
  from the registry before producing setup guidance.
- For direct chat/extraction/classification, keep the prompt focused; for hard or
  agentic work, state the result and constraints without reasoning scaffolding.
- Pass tool schemas in the API tools field rather than narrating tool use in the
  system prompt. Preserve any provider-required reasoning/tool state verbatim
  across turns.
- If the verified search surface conflicts with the selected reasoning mode,
  split retrieval and analysis rather than claiming both in one call.
- For factual research, use the provider-native citation/credibility structure
  supported by the selected surface and distinguish confirmed facts, estimates,
  insights, and references.
- App-native swarm work receives one large decomposable task and final artifact;
  do not script an agent count. Do not conflate it with a separate researcher
  product or promise the same interface through an API.
- Treat plan access and product modes as prerequisites to verify, not assumed
  availability. Never silently derive the output format.

## Z.AI / BigModel GLM

- Preserve aliases such as GLM, Z.AI, Zhipu, BigModel and chat.z.ai in routing;
  model/default resolution belongs to the registry. Coding Plan and ZCode are a
  different binding and belong to the agentic profile, not this one.
- Enable the verified reasoning mode for hard coding/analysis. When the selected
  record carries `thinking_required`, never disable reasoning: on that surface a
  disabled toggle is a rejected request, not a cheaper mode. For simple extraction
  or formatting, drop to the record's lightest verified reasoning-effort value
  instead. Only a record without `thinking_required` may have reasoning turned
  off, and only where the record verifies it. Keep sampling controls at verified
  settings.
- Use tool schemas and buffer streaming reasoning, final content, and tool-call
  argument deltas separately. Preserve provider-required state across turns.
- Agentic prompts still need scope, destructive-action stops, runnable checks,
  and evidence; use [agentic.md](../agentic.md).
- For JSON, combine the provider's structured-output control with an explicit
  schema and external validation.
- This family is no longer uniformly text-only: one member accepts images,
  video and files natively while the rest do not. Read the selected record's
  modalities before promising visual input, and pass images in the content-block
  form that record documents rather than describing them in prose. A cheaper
  sibling is not a substitute for a capability the selected record lacks, and a
  capable sibling is not a reason to send visual input to a text-only record.
- For search, apply the citation contract and verify the active surface.
  Do not mix general and coding endpoints or route visual input to a text-only
  surface.

## Qwen

- For instruct-style operation, use a clear role, focused task, explicit output
  contract, and JSON schema when appropriate.
- For a verified thinking mode, shorten the prompt and apply registry
  constraints; for non-thinking mode, use the fuller instruct structure.

## DeepSeek

- Resolve model, mode, effort, endpoints, and status solely from the registry.
- Use a reasoning mode for hard analysis/agentic work and a direct mode for
  extraction, classification, formatting, translation, or latency-sensitive
  work; never request hidden reasoning.
- In direct mode, system prompts and measured few-shot examples are available.
- Preserve provider-required assistant state after tool calls. For JSON, combine
  structured-output setup with an explicit prompt contract.
- For research, pair verified retrieval/RAG with the citation contract; do not
  imply a native deep-research agent unless the selected record supports it.

## MiniMax

- No current official registry record is available. Retain the user's target
  name, verify its active API surface and documentation, and do not reuse stale
  model names or settings from this compatibility heading.
- Until verified, use a generic role, goal, inputs, constraints, and output
  contract. Do not assume GPT compatibility, tool schemas, context size,
  reasoning tags, structured output, or sampling ranges.
- If current documentation cannot be checked, mark those capabilities
  `[unverified]` and apply [decompiler-fallback.md](decompiler-fallback.md).
