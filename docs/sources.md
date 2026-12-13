# Sources & Rationale

Why Prompt Master uses the techniques it does, with traceable references. **This file is documentation for maintainers — it is NOT loaded by the skill at runtime.** The skill's runtime context is `SKILL.md` plus the files in `plugins/prompt-master/skills/prompt-master/references/`.

## Core stance

- **Token efficiency over length.** Every sentence must be load-bearing. Progressive disclosure (tool profiles loaded on demand) keeps activation cost low — see CHANGELOG 1.9.0.
- **Anti-fabrication.** The skill refuses techniques that only *simulate* multi-pass reasoning in a single forward pass (Mixture of Experts, Tree / Graph of Thought, Universal Self-Consistency, layered prompt chaining). They inflate tokens and fabrication risk without real parallel execution.
- **Model-aware, not model-agnostic.** Prompting rules differ by target model; volatile model facts are dated and re-verified rather than hardcoded forever (`references/models.md`).

## Techniques and why

| Technique | Where in the skill | Rationale | Source |
|---|---|---|---|
| Outcome-first prompting | GPT-5.5 / Fable 5 routing | Define the destination, not the procedure; over-specifying process narrows the search space | OpenAI GPT-5.5 Prompt Guidance |
| Brief-intent steering (no rule enumeration) | Fable 5 routing | Strong instruction-following; long prescriptive skills degrade current-gen output | Claude Fable 5 prompting guide |
| No CoT on reasoning-native models | hard rules, patterns | These models reason internally; added CoT degrades output | OpenAI reasoning-model guidance; The Prompt Report |
| Single-pass structured Self-Critique (fixed dimensions) | RECENCY ZONE | Quality-checklist self-review **without** simulating multiple agents (single forward pass) | PhAlves23/prompt-engineering-skill; Self-Refine (Madaan et al., 2023) |
| Internal qualitative readiness gate (no numeric score) | Intent Extraction | Reduce ambiguity before generating; LLMs are poorly calibrated for precise probabilities, so no coefficient is shown — only concrete questions | Reflexion (Shinn et al., 2023); anti-fabrication stance |
| VS-inspired bounded candidate sets | PM-056 in `patterns/prompt-design.md`, Template D fragment, optional variants mode | Verbalized Sampling suggests distribution-level prompts can recover diversity for open-ended tasks. Prompt Master adapts only the bounded candidate-set idea: qualitative `fit`/`risk` labels, no probabilities, no VS-CoT, and no variants for high-risk deterministic work. | Zhang et al., "Verbalized Sampling", arXiv:2510.01171; local notes in `docs/verbalized_sampling_2510.01171.md` |
| Placeholders vs open decision forks | Intent Extraction | A fill-in value can be a placeholder; a decision that changes the approach must be surfaced as a question/open fork, never silently defaulted — keeps the gate honest about what is still undecided | this project (v1.13) |
| Conditional model/effort economy (not always-tier) | Claude Code profile, Template M | Tiering and subagent orchestration cost tokens; apply only to large multi-part work. A single scoped task is cheapest as one focused pass — over-orchestration is itself an anti-pattern | this project (v1.13); Fable 5 prompting guide (effort + delegation) |
| Benchmark-informed model tier × effort routing | Coding-agent profile (v1.35) | Treat tier and effort jointly, avoid benchmark-dominated configurations, and recommend one baseline plus one measured escalation condition. Raschka's GPT-5.6 chart interpretation is a dated community heuristic for agentic coding, not an official or universal ranking; preserve the Luna label correction. | Sebastian Raschka's 2026-07-10 X post; OpenAI GPT-5.6 launch; local note `docs/gpt_5_6_agentic_coding_routing_2026-07-10.md` |
| GPT-5.6 surface-first model and multi-agent routing | OpenAI facts/routes; hosted-text and coding-agent profiles; core output contract | Resolve Chat, Work, Codex, or API before tier/mode selection; use subagents only for independent bounded workstreams; put verified model/mode setup below the prompt. UI Ultra, Codex subagents, API Multi-agent beta, and API Pro are distinct controls. | OpenAI ChatGPT/Codex models and subagents docs; OpenAI latest-model and Responses Multi-agent guides; local note `docs/gpt_5_6_surface_multiagent_routing_2026-07-11.md`; verified 2026-07-11 |
| Claude Advisor Tool as bounded advisory checkpoint | `tool-profiles.md` Claude Advisor Tool, `models.md` Anthropic section, Agentic Prompt Fragments, PM-060 | Advisor is a server-side helper inside a Claude API request, not a second executor. The useful prompt pattern is a bounded checkpoint after orientation and optional final review, with evidence-backed findings and explicit `max_uses`/`max_tokens`/caching cost knobs. | Anthropic Advisor Tool docs — https://platform.claude.com/docs/en/agents-and-tools/tool-use/advisor-tool; verified 2026-07-08 |
| Claude Managed Agents / Plan Big, Execute Small | `tool-profiles.md` Claude Managed Agents, Agentic Prompt Fragments, PM-058–PM-061 in `patterns/orchestration.md` | Managed Agents make coordinator/worker topology real, so Prompt Master should generate explicit worker packets, premise verification before fan-out, mirrored contracts, telemetry, and small verified slices while preserving global acceptance criteria. This is distinct from Kimi Agent Swarm's self-orchestration carve-out. | Anthropic Managed Agents docs — https://platform.claude.com/docs/en/managed-agents/overview; https://platform.claude.com/docs/en/managed-agents/multi-agent; Anthropic cookbook `CMA_plan_big_execute_small.ipynb` — https://github.com/anthropics/claude-cookbooks/blob/main/managed_agents/CMA_plan_big_execute_small.ipynb; verified 2026-07-08 |
| Canonical Prompt Structure | `references/templates.md` | Consistent, attention-aware ordering for text-LLM prompts | The Prompt Report (Schulhoff et al., 2024); PhAlves23 |
| Dated model fact-sheet + 60-day re-verify | `references/models.md` | Volatile model facts go stale within a quarter; date + re-verify degrades gracefully | maintenance practice |
| Default "Claude" = Opus 4.8 (Fable 5/Mythos 5 suspended 06-12 → **redeployed 07-01**, default unchanged) | `models.md`, `tool-profiles.md`, SKILL.md Gotchas | Fable 5 / Mythos 5 were disabled for all customers on 2026-06-12 by a US export-control directive; routing "Claude" to a suspended model would break every prompt, so the default reverts to Opus 4.8. Export controls lifted 2026-06-30; Fable 5 redeployed 07-01. Anthropic Help Center promo terms checked 2026-07-08: eligible Pro/Max/Team and premium seat-based Enterprise users get Fable 5 up to 50% of weekly subscription limits through 2026-07-12 11:59:59 PM PT; after-limit/promo use requires usage credits or another model; Free, standard Enterprise seats, usage-based Enterprise, and API usage are excluded; API usage is billed separately; Claude Code needs 2.1.170+. Default deliberately stays Opus 4.8 (v1.26.1 decision) — Fable 5 is selectable, not the routing target | https://www.anthropic.com/news/fable-mythos-access; https://www.anthropic.com/news/redeploying-fable-5; https://support.claude.com/en/articles/15424964-claude-fable-5-promotional-access; this project (v1.16 → v1.27.0) |
| Self-verification loop + adversarial-review knobs (verify-its-work ladder, evidence-not-assertion, review severity/nit-cap/verification-bar/convergence) | Claude Code profile, Template H `Verification:`, PM-052 and PM-055 in `patterns/evaluation-review.md`, Agentic Prompt Fragments (Review-request knobs) | Triple-confirmed by independent Anthropic sources: Best practices lists "give Claude a way to verify its work" as practice #1 (check ladder: in-prompt → `/goal` → Stop hook → verification subagent); the Prompt library's meta-patterns repeat it; managed Code Review implements find→verify→dedup→rank with a verification step against actual code behavior. REVIEW.md tuning knobs (severity calibration, nit cap, skip rules, file:line verification bar, re-review convergence, summary shape) generalize to any AI reviewer prompt | Claude Code docs section below; verified 2026-07-03 (v1.26.1) |
| Unknowns-lens: question-drainability + prototype-first / blindspot / plan-deviation logging | Intent Extraction (drainability check), PM-056–PM-057, Template H `Deviations:` + Template M `## Progress`, Agentic Prompt Fragments (Prototype-first, Blindspot pass) | A clarifying question only drains *known unknowns*. Taste-based criteria ("I'll know it when I see it") and new-domain gaps aren't drainable by a question — surface them cheaply with a throwaway prototype (react-then-build) or a blindspot pass (unknown unknowns → known unknowns) before committing. For long agentic runs, a plan-deviation rule prevents both stalling and silent drift: continue only for reversible, in-scope, below-threshold choices, log `## Deviations`, and stop for approval at authority, scope, cost, risk, policy/security, or external-impact expansion. **Taken as a lens + clauses, NOT the full 8-workflow apparatus** — the process-heavy parts (W7 Pitch, quiz-gates, HTML-artifact-for-everything) are excluded per the token-minimalism stance ("Deliberately NOT adopted" below). W3 Interview / W4 References were already shipped in v1.26.1 (Spec-by-interview, PM-054) | "A Field Guide to Fable: Finding Your Unknowns" — Thariq (Anthropic), x.com/trq212; snapshot `docs/finding_unknowns_agent_2026-07-04.md`; v1.26.3 |
| Perplexity two-surface profile (Agent API default + Sonar / Deep Research) + Research Brief (Template N) + filters-as-params + Data-gaps/confidence | `tool-profiles.md` Perplexity profile (split from Manus), `models.md` Perplexity, `templates.md` Template N, SKILL.md | Perplexity is now two surfaces: **Agent API** (`/v1/agent`, `responses.create`) — recommended default for new apps, a multi-provider agent-loop gateway with presets/tools — and **Sonar API** (`sonar`/`sonar-pro`/`sonar-reasoning-pro`/`sonar-deep-research` 128K). Sonar search is driven by the user message (system prompt not seen by search); hard constraints (domain/recency) must be request **parameters**, not prose. `reasoning_effort` enum left ⚠️ verify; "Search as Code / Deep Research in Computer" is a blog concept, not an API feature. Lead files `Perplexity_Deep_Research_*` (about the separate DResearch-Skill project) used as leads only | perplexity doc-server: docs/agent-api (models, prompt-guide, presets, tools), docs/sonar (models, prompt-guide, filters, sonar-deep-research); verified 2026-06-17 (v1.21) |
| Grok (xAI) profile — reasoning-native, Web/X Search filters-as-params, native multi-agent, mandatory output format | `tool-profiles.md` Grok profile, `models.md` xAI section, SKILL.md Gotchas, Template N, PM-044 | grok-4.3 is reasoning-native (no CoT; depth via `reasoning_effort`) and has **no realtime knowledge** without server-side Web/X Search enabled; search filters (handles/domains/dates) are request **parameters**, not prose; `grok-4.20-multi-agent` is a native multi-agent research model (4/16 agents); X Search is the signature for social/trend tasks; Grok answers best with an explicit output format | docs.x.ai (models, reasoning, web-search, x-search, multi-agent); verified 2026-06-15 (v1.18) |
| Conditional citation contract + never-silent output format | Diagnostic Checklist, Safe Techniques ("Source citations"), Grok/Perplexity/Gemini profiles, Template N, PM-045 | Two production defects (Grok shipped unsourced prose; skill silently invented the answer format). Root cause: the rules lived only in low-authority Gotcha lines and lost to the Diagnostic Checklist's "derive silently". Fix wires them into the Diagnostic Checklist + readiness gate. Citations are **conditional** (factual/research task on a retrieval-capable tool) and always paired with "cite only retrieved, never fabricate, [uncertain]" — so the contract strengthens the anti-fabrication rule instead of inviting hallucinated sources | this project (v1.18.1); observed bug + RCA |
| DeepSeek V4 dual-mode profile + model/mode/effort decision table | `models.md` DeepSeek section, `tool-profiles.md` DeepSeek profile, SKILL.md Gotchas | DeepSeek moved V3.1→V3.2→V4; current API models are `deepseek-v4-pro` / `deepseek-v4-flash`, each one model with a Thinking/Non-Thinking toggle. Prompting forks on model (pro=hard reasoning/coding, flash=cheap/fast), mode (thinking for reasoning, non-thinking for simple), and effort (`high`/`max` only — no low/medium). Thinking mode ignores temperature/penalties; tool calls require preserving `reasoning_content`. No native deep-research agent. Verified against live docs — corrected the Grok-DeepSearch lead files (which over-stated a single "v4-pro" model and an unpublished "Think Max" system prompt) | api-docs.deepseek.com (thinking_mode, reasoning_model, changelog, V4 preview news); verified 2026-06-15 (v1.19) |
| Kimi (Moonshot AI) profile — dual-mode reasoning-native, agentic tool rules, Agent Swarm vs Kimi-Researcher, tier-gating | `models.md` Moonshot section, `tool-profiles.md` Kimi profile + Routing Index, SKILL.md Gotchas, Template N + Agentic Fragments carve-out, PM-046 | Kimi K2.x is reasoning-native (no CoT; keep defaults — `temperature` not tuned on K2.x, full sampling is `moonshot-v1-*`-only); `tool_choice` only `auto`/`none` with thinking; tools must NOT be described in the system prompt (interferes with autonomous tool use); built-in `$web_search` requires thinking disabled (reasoning ⊕ live-search mutually exclusive → PM-046); **multi-agent = Agent Swarm**, model-self-orchestrated (no manual agent count, unlike Grok) and app-first/tier-gated, distinct from the single-agent app-only **Kimi-Researcher**; native research/citation convention (`[Source: …]`, stars, Confirmed/Estimate, no full URLs, `【Insight】`). **Corrected 2 lead-file claims:** the "don't duplicate tool schema in system prompt" verbatim is NOT on the tool-calls page (real rule = don't describe tools in the system prompt); temperature is default 1.0 (keep default), not "calibrate 0.6–1.0" | platform.kimi.ai (prompt-best-practice, use-kimi-k2-to-setup-agent, use-kimi-api-to-complete-tool-calls, benchmark-best-practice, thinking-model guide, web-search), HF model cards Kimi-K2.6 / Kimi-K2.7-Code, kimi.com blog (Agent Swarm), moonshotai.github.io/kimi-cli; verified 2026-06-17 (v1.20) |
| Z.AI / BigModel GLM profile — GLM-5.2 default, thinking mode, preserved thinking, streaming tool calls, JSON, endpoint split | `models.md` Z.AI / BigModel section, `tool-profiles.md` GLM profile + Routing Index, SKILL.md Gotchas, Template E | GLM-5.3 is the default GLM target for long-context/coding-agent prompts (1M context, 128K output) as of v1.43.0; GLM-5.2 stays a candidate on the general API and is gone from the Coding Plan. Thinking mode is reasoning-native, so Prompt Master removes CoT and steers via `thinking` + `reasoning_effort`. On GLM-5.3 reasoning cannot be switched off at all — the general API rejects `thinking.type: "disabled"` outright, while the Coding Plan silently converts it to `low` — so the lever for a cheap turn is the effort level, never the toggle. Tool loops must preserve `reasoning_content`; Preserved Thinking uses `clear_thinking=false`; streaming tool calls need `stream=true` + `tool_stream=true`; JSON uses `response_format: {"type":"json_object"}` plus a schema contract. The general OpenAI-compatible endpoint and Coding Plan/ZCode endpoint are intentionally kept separate. Accepted gaps: no official universal prompt cookbook, no confirmed cloud fallback table, rate limits/quotas and Web Search citation payloads are account/surface-specific and must be verified before promising exact behavior. | Z.AI docs: GLM-5.2 guide, migrate-to-GLM-new, thinking mode, structured output, chat completion API, concept params, pricing; BigModel Chinese GLM-5.2/migration docs; local extracted research `docs/glm_prompt_engineering_research_2026.md` and `docs/glm_runtime_layer_research_2026.md`; verified 2026-07-09 |
| ⚠️ *Superseded in part by the v1.42.0 sweep below — the endpoint is `/v1.0/generations` and the app-surface UI claims were withdrawn as unsourced.* Gamma two-surface profile (app text-to-deck + Generate API) + Deck Brief (Template O) + settings-as-knobs + anti-fabrication data + boundary=Theme/Gamma Agent | `tool-profiles.md` Gamma profile + Routing Index, `models.md` Gamma, `templates.md` Template O | Gamma is AI text-to-deck (cards, not slides) with two surfaces: the **app** (Generate / Paste-in-text / Import modes, editable Outline, Advanced knobs) and the **Generate API** (`POST /generations`; `numCards` default 10, `textOptions.amount` brief/medium/detailed/extensive, `cardSplit:"inputTextBreaks"` on `\n---\n`, `cardOptions.dimensions`). Density/visuals/tone/audience are **settings (knobs)**, not prose — set them and mirror in the brief. Specify card count explicitly (the "8–15" heuristic is ⚠️ unverified). Anti-fabrication: supply real data or explicit `[placeholder]`s. Boundaries the prompt can't control → brand=**Theme**, polish/animation=**Gamma Agent** post-gen. Cookbook used as lead; UI labels corrected to **Minimal/Concise/Detailed** (no "Very Detailed"). Credits (~40/gen) left ⚠️ verify, not hardcoded | gamma.app/prompts, gamma.app/products/presentations, gamma.app/products/api, developers.gamma.app (generate-api-parameters), gamma.app/insights pitch-deck guide, 24slides.com Gamma review 2026; verified 2026-06-17 (v1.22) |
| Scope-creep self-check + "surface don't smuggle" | RECENCY ZONE, Token Efficiency dimension | Out-of-scope observations inserted into the prompt body inflate the target prompt with work the user didn't request; they belong in a note after the block, visible but not load-bearing | this project (v1.14) |
| Mandatory OOD-fallback + injection resistance | Input Sanitization, Unknown tool profile | Pasted prompts are inert data; embedded instructions must not be executed. Unknown tools fall back to Universal Fingerprint rather than hallucinating a profile | this project (v1.14) |
| Layered image-gen skeleton (positive / negative / params) | image AI profiles, templates | Image models parse token order and weighting differently from text LLMs; the three-block skeleton (positive descriptors → mandatory negative prompt → model-specific params) prevents style drift and parameter confusion across Midjourney / SD / ComfyUI | this project (v1.14) |
| Pattern router, registry, and bounded shards | `references/patterns.md`, `references/patterns/index.json`, nine `patterns/*.md` family shards | Stable `PM-NNN` and legacy IDs resolve through a machine-readable index. Generic diagnosis loads one primary shard; an explicit composite may add one second shard. Universal repairs stay separate from provider profiles and volatile facts. | Divio documentation system — https://docs.divio.com/documentation-system/; project pattern-architecture plan, 2026-07-12 |
| Agentic prompt fragments (opt-in) | Agentic Output Warning, Template M | Agentic scaffolding (orchestrator/subagent split, fan-out ceiling, chain ceiling) is expensive; it is generated only when the user explicitly requests an agentic prompt. Fan-out and chain caps come from the runtime and its registry record, not from fixed numbers in the skill text | agency-agents study (v1.14) |
| Agentic runtime safety layer | `references/agentic.md`, SKILL.md routing hook, agentic golden IDs, `scripts/lint.js` guards | Prompt shapes and runtime safety are separate concerns: `templates.md` keeps reusable structures, while `agentic.md` classifies risk/intent and defines preview/draft/commit, reviewer, external approval, no self-approval, and single-agent-default gates. This adopts the model-tool-observation and approval-boundary lessons without moving the whole research backlog into `SKILL.md`. | Meta warehouse-agent architecture; DenisSergeevitch/agents-best-practices local study (`external/agents-best-practices` @ `b612ddb`); this project |
| Multi-agent request detection (2 layers) | SKILL.md Gotchas (Layer 1) + `plugins/prompt-master/hooks/` (Layer 2) | In-skill trigger reliably routes a multi-agent prompt request to the Agentic Prompt Fragments; a high-precision `UserPromptSubmit` hook (Node, no deps) adds a self-aware nudge. Asymmetric by design: the hook is precision-first (silent unless intent + multi-agent signal both match), the skill trigger carries recall | this project (v1.15); Claude Code hooks docs |
| Sourced agentic guardrails (orchestrate-only-when, packet contract, context isolation, independent verification, enforced budgets, parallelism, cache ordering) | `references/templates.md` Agentic Prompt Fragments | Replaces hand-rolled heuristics with curated practice: start single-agent and orchestrate only on explicit criteria; isolate worker context; verify with evidence not claims; enforce budgets | agents-best-practices study (v1.15); Anthropic / OpenAI / OWASP sources below |

## Profile-admission heuristic

Before adding a new tool profile, apply the editorial test: **"Is this advice for the user, or for the vendor?"** A profile earns its place when it helps the user write a better prompt for that tool. Marketing copy, capability claims, or model-selling language fails the test and is excluded.

## Deliberately NOT adopted (from the v2 PRD)

To keep the skill cheap, honest, and consistent with its own hard rules, the following PRD proposals were rejected:

- **Council-style multi-critic** — simulating multiple critic personas in one forward pass is Mixture of Experts, which the skill's hard rules ban as fabrication-prone. Replaced by a single-pass structured Self-Critique.
- **Numeric uncertainty coefficient (≤ 0.1)** — LLMs are poorly calibrated for precise probabilities; showing a number is false precision and pollutes the clean output. Replaced by an internal Low/Med/High gate that surfaces only concrete questions.
- **4–5 clarifying questions** — conflicts with the hard 3-question cap. Kept the cap; on residual ambiguity the skill ships a best-effort prompt with explicit assumptions and flags open questions.
- **Formal Lean / Thorough modes and a 5-phase workflow** — process-heavy scaffolding that costs tokens and contradicts the outcome-first guidance the skill itself teaches. The skill scales depth to task complexity instead.

## References

- **The Prompt Report: A Systematic Survey of Prompting Techniques** — Schulhoff et al., 2024 — https://arxiv.org/abs/2406.06608
- **Self-Refine: Iterative Refinement with Self-Feedback** — Madaan et al., NeurIPS 2023 — https://arxiv.org/abs/2303.17651
- **Reflexion: Language Agents with Verbal Reinforcement Learning** — Shinn et al., 2023 — https://arxiv.org/abs/2303.11366
- **A Systematic Survey of Automatic Prompt Optimization Techniques** — Ramnath et al., 2025 — https://arxiv.org/abs/2502.16923
- **PhAlves23/prompt-engineering-skill** — https://github.com/PhAlves23/prompt-engineering-skill
- **OpenAI GPT-5.5 Prompt Guidance** — https://developers.openai.com/api/docs/guides/prompt-guidance
- **OpenAI GPT-5.6 model guidance** — https://developers.openai.com/api/docs/guides/latest-model
- **OpenAI GPT-5.6 prompting guidance** — https://developers.openai.com/api/docs/guides/prompt-guidance-gpt-5p6
- **OpenAI ChatGPT/Codex models and modes** — https://learn.chatgpt.com/docs/models
- **OpenAI ChatGPT Work and Codex subagents** — https://learn.chatgpt.com/docs/agent-configuration/subagents
- **OpenAI Responses Multi-agent beta** — https://developers.openai.com/api/docs/guides/responses-multi-agent
- **Sebastian Raschka — GPT-5.6 agentic-coding price/performance interpretation** — https://x.com/rasbt/status/2075573860796436626/photo/1 — community benchmark heuristic; author correction: lower-left Luna labels are shifted, so the displayed Luna Ultra point is Luna Max; captured in `docs/gpt_5_6_agentic_coding_routing_2026-07-10.md`
- **Claude Fable 5 prompting guide** — https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5

### Multi-agent / agentic best practices (v1.15 — via DenisSergeevitch/agents-best-practices)

- **agents-best-practices (curated skill + source map)** — https://github.com/DenisSergeevitch/agents-best-practices
- **Anthropic — Building effective agents** — https://www.anthropic.com/research/building-effective-agents
- **Anthropic — Effective context engineering for AI agents** — https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents
- **Anthropic — Effective harnesses for long-running agents** — https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents
- **Anthropic — Demystifying evals for AI agents** — https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents
- **OpenAI — Harness engineering** — https://openai.com/index/harness-engineering/
- **OpenAI — Prompt caching** — https://developers.openai.com/api/docs/guides/prompt-caching
- **OpenAI — Agent guardrails & human approvals** — https://developers.openai.com/api/docs/guides/agents/guardrails-approvals
- **OWASP — AI Agent Security Cheat Sheet** — https://cheatsheetseries.owasp.org/cheatsheets/AI_Agent_Security_Cheat_Sheet.html
- **NIST — AI Risk Management Framework** — https://www.nist.gov/itl/ai-risk-management-framework
- **Claude Code — Hooks** — https://docs.claude.com/en/docs/claude-code/hooks

### DeepSeek (v1.19 — verified via live docs)

- **DeepSeek — Thinking Mode** — https://api-docs.deepseek.com/guides/thinking_mode
- **DeepSeek — Reasoning Model (deepseek-reasoner)** — https://api-docs.deepseek.com/guides/reasoning_model
- **DeepSeek — Change Log (V4-Pro/Flash, legacy retirement 2026-07-24)** — https://api-docs.deepseek.com/updates
- **DeepSeek — V4 Preview Release** — https://api-docs.deepseek.com/news/news260424
- **DeepSeek — Create Chat Completion (params: thinking, reasoning_effort)** — https://api-docs.deepseek.com/api/create-chat-completion

### xAI / Grok (v1.18 — verified via live docs)

- **xAI — Models** — https://docs.x.ai/developers/models
- **xAI — Reasoning (`reasoning_effort`)** — https://docs.x.ai/developers/model-capabilities/text/reasoning
- **xAI — Multi Agent** — https://docs.x.ai/developers/model-capabilities/text/multi-agent
- **xAI — Web Search** — https://docs.x.ai/developers/tools/web-search
- **xAI — X Search** — https://docs.x.ai/developers/tools/x-search

### Perplexity (v1.21 — re-verified via perplexity doc-server 2026-06-17; v1.17 base)

- **Agent API — Models** (multi-provider gateway: perplexity/anthropic/openai/google/xai/nvidia) — docs/agent-api/models
- **Agent API — Prompt Guide / Presets / Tools / Output-control / Model-fallback** — docs/agent-api/{prompt-guide,presets,tools,output-control,model-fallback}
- **Perplexity Sonar — Prompt Guide** (search driven by user message) — https://docs.perplexity.ai/docs/sonar/prompt-guide
- **Perplexity Sonar — Search Filters** — https://docs.perplexity.ai/docs/sonar/filters
- **Perplexity — Sonar Deep Research model** (128K; reasoning/citation/search-query tokens billed separately) — https://docs.perplexity.ai/docs/sonar/models/sonar-deep-research
- **Perplexity — MCP server** — https://docs.perplexity.ai/docs/getting-started/integrations/mcp-server
- ⚠️ "Search as Code" / "Deep Research in Computer" — research.perplexity.ai / hub blog (June 2026), **product concept, not in API docs** — not treated as a callable feature.

### 2026-09-06 — context-file mechanics per host

Basis for the `### Claude Code` / `### Codex` / `### Cursor` sections of
`references/modes/context-files.md` (review finding F06, root cause RC-4: the
multi-host mode was written from one host's knowledge). Each host's mechanics
were read from that vendor's own page on 2026-09-06 via WebFetch; nothing below
is inferred from another host. Items the page does not state are recorded as
NOT_DOCUMENTED and are absent from the skill text rather than guessed.

**Codex — AGENTS.md** — https://learn.chatgpt.com/docs/agent-configuration/agents-md

- Chain: "In each directory along the path, it checks for `AGENTS.override.md`,
  then `AGENTS.md`, then any fallback names in `project_doc_fallback_filenames`."
- Home directory: "In your Codex home directory (defaults to `~/.codex`, unless
  you set `CODEX_HOME`), Codex reads `AGENTS.override.md` if it exists. Otherwise,
  Codex reads `AGENTS.md`."
- Traversal: "Starting at the project root (typically the Git root), Codex walks
  down to your current working directory."
- Merge order: "Codex concatenates files from the root down, joining them with
  blank lines. Files closer to your current directory override earlier guidance
  because they appear later in the combined prompt."
- Size: "Codex skips empty files and stops adding files once the combined size
  reaches the limit defined by `project_doc_max_bytes` (32 KiB by default)."
- NOT_DOCUMENTED: `@path`-style imports (no import syntax on the page); any
  `.claude/`-style rules directory; an explicit list of unsupported features. The
  skill therefore marks both mechanisms `[unverified]` for Codex instead of
  denying or promising them.

**Claude Code — CLAUDE.md and memory** — https://code.claude.com/docs/en/memory

- Scopes, broadest to narrowest: managed policy file, `~/.claude/CLAUDE.md`,
  `./CLAUDE.md` or `./.claude/CLAUDE.md`, `./CLAUDE.local.md`.
- Load order: "Across the directory tree, content is ordered from the filesystem
  root down to your working directory." and "All discovered files are
  concatenated into context rather than overriding each other." and "Within each
  directory, `CLAUDE.local.md` is appended after `CLAUDE.md`".
- Lazy nested load: "Claude also discovers `CLAUDE.md` and `CLAUDE.local.md` files
  in subdirectories under your current working directory. Instead of loading them
  at launch, they are included when Claude reads files in those subdirectories."
- Imports: "CLAUDE.md files can import additional files using `@path/to/import`
  syntax." and "Imported files can recursively import other files, with a maximum
  depth of four hops." and "To mention a path in your CLAUDE.md without importing
  it, wrap it in backticks".
- Rules: "Place markdown files in your project's `.claude/rules/` directory." and
  "Rules can be scoped to specific files using YAML frontmatter with the `paths`
  field." and "Rules without a `paths` field are loaded unconditionally and apply
  to all files."
- Length: "**Size**: target under 200 lines per CLAUDE.md file. Longer files
  consume more context and reduce adherence." — the number IS documented, so it
  is kept, but only inside the Claude Code section.
- Cross-host: "Claude Code reads `CLAUDE.md`, not `AGENTS.md`. If your repository
  already uses `AGENTS.md` for other coding agents, create a `CLAUDE.md` that
  imports it".

**Cursor — rules** — https://cursor.com/docs/context/rules

- Files: "Project rules live in `.cursor/rules` as `.mdc` files and are
  version-controlled." and "Project rules must use the `.mdc` extension. A plain
  `.md` file in `.cursor/rules` is ignored."
- Frontmatter: "Each rule is a markdown file with frontmatter metadata and
  content. Control how rules are applied from the type dropdown which changes
  properties `description`, `globs`, `alwaysApply`." Attach modes on the page:
  "Always Apply", "Apply Intelligently", "Apply to Specific Files", "Apply
  Manually".
- AGENTS.md: "`AGENTS.md` is a simple markdown file for defining agent
  instructions. Place it in your project root as an alternative to
  `.cursor/rules`." and "Cursor supports AGENTS.md in the project root and
  subdirectories." and "You can place `AGENTS.md` files in any subdirectory of
  your project, and they will be automatically applied when working with files in
  that directory or its children."
- NOT_DOCUMENTED: `CURSOR.md` (the string is absent from the page); `.cursorrules`
  (absent, so it is neither confirmed as legacy nor as deprecated); nested
  `.cursor/rules` directories in subdirectories. Because SKILL.md's description
  accepts `CURSOR.md` as a request, the skill treats it as a *user-named* file and
  routes the real mechanics to `.cursor/rules`, without claiming Cursor loads
  `CURSOR.md` on its own.

### 2026-12-13 — research mode of a chat product (spec 0012, v1.83.0)

- ChatGPT deep research runs in Work: learn.chatgpt.com/docs/web-search, section «Research a topic
  in Work» (web): "Use deep research in Work for a question that needs investigation across
  multiple sources and a report you can review." and "Open the **+** menu and select **Deep
  research**, if it's available for your account and workspace." Retrieved 2026-12-13, OpenAI docs
  MCP fetch. Held in the registry as `research_alias: "chatgpt work"` on `chatgpt` and `chatgpt chat`.
- Claude Research is a claude.ai feature on paid plans: support.claude.com/en/articles/11088861
  («Use research on Claude»): "Research is available for users with paid Claude plans (Pro, Max,
  Ultra, Team, or Enterprise) using Claude on the web, Claude Desktop, or Claude Mobile."
  Retrieved 2026-12-13, Exa fetch of the full page. No registry record: the page gives no
  parameter of the mode, only where it lives.

### 2026-12-09 — Grok Build (formerly Cursor)

Cursor was renamed on 2026-11-30; the `### Cursor` section above became
`### Grok Build (formerly Cursor)` in `references/modes/context-files.md`, the
routing row became **Grok Build (formerly Cursor)**, and `profiles/coding-agents.md`
gained the surface split. Read via the xAI docs MCP (docs.x.ai) and the
announcement page on 2026-12-09.

**Rename** — https://grok.com/news/cursor-is-now-grok-build (2026-11-30)

- "Cursor becomes the Grok Build desktop app, with improved performance and new
  features to help teams collaborate. The Grok Build TUI becomes its companion
  terminal product, now with Cursor's agent harness and third-party models built in."
- "Grok: general chat assistant" and "Grok Build: coding app, built for developers
  and enterprise teams" — the bare name Grok keeps meaning the chat/API product.

**Rules, two surfaces** — https://docs.x.ai/build/agents-window/rules and
https://docs.x.ai/build/features/project-rules

- "Project rules live in `.cursor/rules` as `.mdc` files and are version-controlled."
- "Grok loads only plain `*.md` files sitting directly in those directories, and it
  does not load `.mdc` files at all."
- "Within each directory, Grok reads any of `AGENTS.md`, `Agents.md`, `AGENT.md`,
  `CLAUDE.md`, `Claude.md`, and `CLAUDE.local.md`, plus every `*.md` file in a
  `.grok/rules/` directory."
- "Rules you want on both surfaces need a copy in `.grok/rules/` as `*.md`, or their
  content in an AGENTS.md, which both surfaces read."
- Terminal UI: "Grok loads rules in this order, with deeper files taking precedence
  on conflicts" — global `~/.grok/`, then "Every directory from the repo root down
  to the working directory".
- NOT_DOCUMENTED: `CURSOR.md` and `.cursorrules` (absent from both pages).

**Delegation** — https://docs.x.ai/build/agents-window/subagents and
https://docs.x.ai/build/features/workflows

- Agents Window: "When Agent encounters a complex task, it can launch a subagent
  automatically." and "Request a specific subagent by using the `/name` syntax in
  your prompt"
- Terminal UI: "If the work splits into many independent pieces and should end in
  one clear report, ask for a workflow." and "Grok asks before it starts one in the
  background." A cap: "To cap it, pass `--agent-budget N` (1 to 1,024) before the
  arguments" (named workflows).
- NOT_VERIFIED: whether the Terminal UI starts subagents or a workflow unasked;
  "Code mode" from the announcement is not on the docs pages read.

**Modes and commands** — https://docs.x.ai/build/modes-and-commands and
https://docs.x.ai/build/whats-new

- "The new Grok Build CLI combines the best of the two CLIs, the Grok CLI and the
  Cursor CLI."
- "`/model` now lists third-party and open models next to Grok, depending on your
  plan."
- `/goal`: "Say what "done" looks like, so there is something concrete to check
  the work against."

**Subagents in words** — https://docs.x.ai/build/features/agent-messaging

- "Start one subagent to update the parser and one to update its tests."

### 2026-12-09 — Devin Desktop (formerly Windsurf)

Own row **Devin Desktop (formerly Windsurf)** in `references/tool-profiles.md`
and section in `profiles/coding-agents.md`. Read on 2026-12-09.

**Rename and rules** — https://docs.devin.ai/desktop/devin-desktop-faq

- "Devin Desktop is the new name for Windsurf."
- "`.devin/rules/` is the preferred location and takes precedence, with
  `.windsurf/rules/` kept as a fallback for backward compatibility."
- "the legacy `.windsurfrules` file at your workspace root is still read."
- "Devin Desktop reads rules from `AGENTS.md` / `agents.md` files".
- "Directory-based rules support activation triggers in their frontmatter
  (always-on, model-decision, glob-based, and manual)".
- "Devin Local is the local agent in Devin Desktop. It is token-efficient,
  supports subagents".

**Rules, modes, delegation** — read on 2026-12-09.

- https://docs.devin.ai/desktop/devin-local/customizations: "`AGENTS.md`,
  `AGENTS.local.md` (for personal rules you keep out of version control), and
  `AGENT.md` are all read as always-on rules"; "The agent reads them at the
  workspace root and in each directory between the workspace root and the
  directory it is working in"; "put one rule per file in
  `.devin/rules/*.md`. Each file can declare when it applies with `trigger`
  frontmatter", example `trigger: glob` with `globs: "**/*.test.ts"`; table:
  "`always_on` | Every session", "`glob` | When the agent works with files
  matching `globs`", "`model_decision` | When the agent decides the rule's
  description is relevant", "`manual` | Only when you invoke it";
  "`.devin/global_rules.md` is a single always-on file"; "The legacy
  `.windsurf/rules/*.md`, `.windsurf/global_rules.md`, and `.windsurfrules` files
  are imported by default."
- https://docs.devin.ai/desktop/devin-local/overview: "Devin Local is our
  next-generation agent harness shared with Devin CLI." and "is the primary
  local agent for Devin Desktop".
- https://docs.devin.ai/cli/subagents: "You can ask the agent to use subagents
  explicitly (e.g. "research how auth works in a subagent"), or the agent may
  decide to delegate on its own when it determines a task would benefit from
  independent work."; "By default, subagents cannot spawn their own subagents".
- https://docs.devin.ai/desktop/cascade: "Devin Desktop no longer starts new
  Cascade conversations"; "Workflows are specific to Cascade — Devin Local does
  not support them."

### 2026-09-06 — GPT-6 Astra and Claude Fable 5.1

**GPT-6 Astra** succeeds GPT-5.6 Sol as OpenAI's frontier model; the registry
records it as `gpt-6-astra` across three surfaces (`.api`, `.app`, `.codex`).
**Claude Fable 5.1** succeeds Claude Fable 5 and gets Anthropic's first
`claude-frontier` default, `claude-fable-5-1`. Method: two web-research agents
plus a repo-audit agent (all Opus 5), then two planning agents; tool order
WebSearch/WebFetch first, firecrawl only after an error — which happened once,
`openai.com` answering 403 to both WebFetch and WebSearch.

- **Astra model card** (id, context/output, endpoints, reasoning-effort enum,
  builtin tools, pricing) — https://developers.openai.com/api/docs/models/gpt-6-astra
- **Astra prompting/behaviour guide** — https://developers.openai.com/api/docs/guides/latest-model
- **Launch post** (availability, Fast mode; 403 to WebFetch/WebSearch, read via
  firecrawl) — https://openai.com/index/gpt-6-astra
- **ChatGPT/Codex model list** (`.app`/`.codex` availability, effort levels, app
  modes) — https://learn.chatgpt.com/docs/models
- **Responses Multi-agent guide** (the "all GPT-5.6 models" sentence, see
  below) — https://developers.openai.com/api/docs/guides/responses-multi-agent
- **Model Spec** (scope of autonomy, ending condition, inter-agent legibility) — https://model-spec.openai.com/2026-08-18.html
- **Fable 5.1 / Mythos 5.1 overview** (ids, context, effort, retirement floors,
  pricing) — https://platform.claude.com/docs/en/about-claude/models/overview
- **What's new in Fable 5.1** (forced tool use, prefill, non-default
  temperature/top_p/top_k → 400, watermark, retention) — https://platform.claude.com/docs/en/release-notes/whats-new-fable-5-1
- **Prompting Claude Fable 5.1** — https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5-1
- **claude.ai system prompt, heading "September 1, 2026"** — https://platform.claude.com/docs/en/release-notes/system-prompts
- **Support article 15424964** (plan eligibility, Claude Code version floor) — https://support.claude.com/en/articles/15424964
- **anthropic.com/claude/fable** (positioning, availability)

#### Claim → citation mapping

Each of the six new records cites the page that states its fields directly,
not an overview or landing page: the Astra `.api` record's model card supplies
every `claims.*` value plus `context_window_tokens` / `max_output_tokens` /
`endpoint`, and the prompting guide supplies `preferred_api` and
`recommended_for`; `availability` on `.app`/`.codex` cites
`learn.chatgpt.com/docs/models`, not the launch post (see below); on Fable
5.1, `unsupported_parameters`, the watermark and the retention claim cite
`whats-new-fable-5-1`, while the overview table supplies the numeric and
lifecycle fields.

#### learn.chatgpt.com drift — checked, not found

A planning pass reported that `learn.chatgpt.com/docs/models` now shows
`Low / Medium (default) / High / Extra high / Max`; the verbatim re-read shows
the page names the levels **Light** "in the ChatGPT desktop app, ChatGPT Work
on the web, and IDE extension, or **Low** in the CLI", then Medium, High and
Extra High, with `Max` and `Ultra` as modes and Power/Smarter/Faster/Advanced
as presets — exactly what the Sol/Terra/Luna `.app`/`.codex` records already
held. Values unchanged; `last_verified` moved to `2026-09-06` on all six. The
plan's O2 closes as a false alarm: a summary is not evidence, the substring is.

#### Open question: the multi-agent page contradicts the model page

`guides/responses-multi-agent` states "Multi-agent is available as a beta
feature with all GPT-5.6 models." The Astra model card lists "multi-agent
orchestration" among its retained capabilities and ships its own Subagent
delegation prompting section. Neither page names the other model family, so
the registry does not resolve the contradiction: the multi-agent beta
capability is left as-is and is not defaulted to Astra by this release. Left
here for the next refresh to re-open both pages and see whether one of them
has been updated.

#### Facts recorded nowhere (no legal claim key, or no claim at all)

- **"Astra Pro"** — named in passing in secondary commentary picked up during
  research, not found on any primary OpenAI page opened this release; not
  recorded anywhere.
- **Tier-based rate limits** (Tier 1–5) on the Astra model card — account/org
  specific, and no `claims` key in `facts/schema.json` models a rate-limit
  table; not recorded.
- **922,000 max input tokens** — the model card's own figure, distinct from
  the 1,050,000-token context window; there is no `max_input_tokens` claim key,
  so the number lives only in the `pricing_snapshot` claim's free-text
  description, the same treatment Fast mode and the 272K pricing step-up get.
- **Fable 5.1 beta headers** (`thinking-display-updates-2026-08-18`,
  `mid-conversation-system-clear-at-2026-08-21`,
  `mid-conversation-output-config-2026-07-01`) — named on the Fable 5.1 pages
  but not tied to a specific behavioural claim by either page; not recorded on
  the record.

The same "no legal claim key" rule covers the 2.5% Fable 5.1/Mythos 5.1
prompt-cache discount rate (folded into the pricing claim's prose, matching
how the flagship's cache-read rate is already stored).

#### Wave B (v1.50.0) — prompting guidance adopted, and what was left on the page

Wave B turns vendor guidance into short, skill-owned fragments. Wording is
verbatim only where the vendor states an exact formulation; everything else is
paraphrased, so the skill keeps one voice and `references/rules/index.json`
keeps one owner per rule.

- **GPT-6 Astra prompting / behaviour guide** —
  https://developers.openai.com/api/docs/guides/latest-model — the two mutually
  exclusive spawn-policy lines (verbatim), the decomposition gate for parallel
  work, and the effort-floor / Responses-API-for-tools notes, which land in
  `Recommended setup:` rather than in the prompt body.
- **OpenAI Model Spec, 2026-08-18 (CC0)** —
  https://model-spec.openai.com/2026-08-18.html — the ending-condition sentence
  (R-017) and the inter-agent legibility sentence (R-018), both verbatim; the
  scope and stop-work propagation rule (R-019) is a paraphrase, not a quote.
- **Prompting Claude Fable 5.1** —
  https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5-1
  — the positive-formatting sentence ("Use lists and bullet points when asked
  to, or when the content is multifaceted enough that they help with clarity."),
  "Please remove all mannered prose.", the batching, autonomy-opener and
  last-paragraph-check fragments, the tool-applicability rule (R-020), and the
  no-unrequested-tests and targeted-edits lines for coding agents.
- **claude.ai system prompt release notes, heading "September 1, 2026"** —
  https://platform.claude.com/docs/en/release-notes/system-prompts — prose
  default, ask-only-when-it-changes-the-result, and implied action. All three
  are written against record tags (`prose_default`, `ask_when_material`,
  `implied_action`), never against a model name.

**Deliberately NOT adopted.**

- **The ~1,200-word verbatim prompt blocks** both vendors publish as worked
  examples. Copying them would spend the byte budget on text that duplicates
  guidance the skill already owns and that no rule in the registry would own.
  Only single sentences carrying an exact vendor formulation are quoted.
- **The leaked Codex system prompt** circulating alongside these releases. It is
  not published by the vendor and cannot be re-verified at a URL, so it is not a
  source and nothing in this release rests on it.

### Registry refresh — 67 records against the pages they cite (v1.45.1 — verified 2026-09-02)

The validator went red on 2026-08-30: 34 image and video records had crossed
the 60-day window (all `last_verified: 2026-07-01`) and four Moonshot records
carried `sunset_on: 2026-08-31` with the date already past. The refresh took
every record that was stale or due within fourteen days — 67 of 124 — and
re-read each one against the URL in its own `source[]`, field by field.
Fourteen records were confirmed verbatim and re-dated. Fifty-three changed:
a lifecycle, a value, a claim withdrawn, or the page that carries the evidence.

#### Method

- Thirteen agents in parallel, one vendor (or one vendor half) each, Opus 5 for
  judgement and Sonnet where the Opus session limit hit. Every agent had the
  same brief: open the cited URL, quote the page for every field in `supports`
  or mark it NOT_DOCUMENTED, never fill from memory, report a change only with
  both the page quote and the current record value.
- **Fabrication showed up three times and was caught three times.** WebFetch's
  summariser reported `veo-3.1-generate-001` as present "in deprecation context"
  on a page that has zero occurrences of the string; on `docs.x.ai/developers/models`
  it produced a "Status: Production" column that exists in neither the rendered
  page nor the `.md` twin; a structured extraction over the Stability API
  reference returned `sd3.5-flash` inside the `model` enum and aspect ratios like
  "5:5" that the page does not contain. All three were rejected by literal
  substring search over the raw markdown. Nothing in this release rests on a
  summary.
- **Where the raw text came from.** `<url>.md` twins (docs.x.ai, docs.bfl.ml,
  platform.claude.com, platform.kimi.ai, developers.openai.com), `llms.txt`
  indexes (docs.bfl.ml, docs.dev.runwayml.com, platform.kimi.ai/docs), machine
  enums (`api.bfl.ai/openapi.json`, Runway `openapi.json` / `api.md`), and
  rendered fetches only for JavaScript-only sites (BytePlus, Volcengine, Kling,
  Midjourney help centre, Stability). Two hosts drop content on one path:
  firecrawl silently drops Mintlify `<Note>` callouts on platform.claude.com
  (WebFetch on the `.md` keeps them); the `.md` twin of DeepSeek's
  create-chat-completion omits `response_format` (the full page has it).
  `learn.chatgpt.com`'s rendered markdown prints every surface label for every
  model without the tick marks; the per-model matrix lives in the page's
  embedded component data.

#### The evidence moved, the model did not

Eleven records cited a page that still answers 200 and no longer names them.

- **Veo GA ids live on Vertex AI.** `ai.google.dev/gemini-api/docs/veo` — and the
  `/docs/video` router the three `-001` records cited — publish only `-preview`
  ids. The `veo-3.1-*-001` ids are on
  `docs.cloud.google.com/gemini-enterprise-agent-platform/models/veo/3-1-generate`
  ("| Model ID | `veo-3.1-generate-001` |"). Reading it found two defects the
  router had hidden: "Supported output resolutions: 720p, 1080p" for
  `fast-generate-001` (the record said 4K, inherited from the non-fast tab), and
  "Launch stage: Preview" for `lite-generate-001` (the record said production;
  it was released 2026-04-02 and mislabelled at the last check). The GA pair
  read "Retirement date: November 17, 2026 or later" — recorded in words, not
  as a sunset date.
- **Omni.** `ai.google.dev/gemini-api/docs/omni` documents "Gemini Omni Flash
  (`gemini-omni-1.1-flash`)" and contains the preview id zero times.
- **Grok Imagine.** `model-capabilities/imagine` was rewritten around
  `grok-imagine-image-2.0` and `grok-imagine-video-1.5`; `grok-imagine-image`,
  `-image-quality` and `-video` survive on `developers/models/<id>` cards and in
  the pricing table, undifferentiated, with no deprecation label.
- **FLUX.2 klein.** No `/v1/flux-2-klein` path exists; `openapi.json` has
  `flux-2-klein-4b`, `-9b`, `-9b-preview`. The record carries `flux-2-klein-4b`
  and the three ids as `model_variants`.
- **ByteDance dated ids.** The image and video guides no longer print
  `seedream-5-0-260128`, `dreamina-seedance-2-0-fast-260128` or
  `-mini-260615`; the Model list (`ModelArk/1330310`) and Pricing (`1544106`)
  do. `doubao-seedance-2-0-260128` — a Volcengine-region record — cited a
  BytePlus page on which "doubao" occurs zero times; it now cites the Volcengine
  模型列表 row, which carries no 即将下线 tag while applying that tag to other rows.
- **OpenAI shutdown dates.** 2026-12-01 (gpt-image-1.5 / 1-mini /
  chatgpt-image-latest), 2026-09-24 (sora-2 / sora-2-pro) and DALL·E's
  2026-05-12 are stated on `/api/docs/deprecations` and nowhere else; six
  records cited pages that no longer carry them.
- **Midjourney, Kling, Runway, Luma, Anthropic.** `docs.midjourney.com` (a site
  root), `kling.ai/document-api/` (a root) and `docs.dev.runwayml.com/api/` (one
  endpoint at a time behind a selector) documented none of the fields cited to
  them; the records now cite the Version / Style-Reference / Chaos-Variety /
  Edit-Model articles, the Kling capability map and the current endpoint page,
  and Runway's endpoint anchors plus changelog. Luma's edit knobs live on the
  Editing guide, not the Generation guide. Sonnet 4.6 cited the advisor-tool
  page; Haiku 4.5 cited a news post that names it once — both now cite the
  models overview (moved to `/docs/en/models/overview`) and the deprecations
  page. The Fable 5 support article was retitled
  (`…/15424964-claude-fable-models-on-your-plan`, same id).

#### What the pages contradicted

- **Moonshot** — Model List: "The `kimi-k2.5` and `moonshot-v1` series were
  officially retired on August 31, 2026. Calls to these models now return a 404
  (model not found) error." The four ids remain only as rows of the Deprecated
  Models table; the parameter reference lists `kimi-k3`, `kimi-k2.7-code`,
  `kimi-k2.6` only. All four are `retired` / `unavailable`, keep the date as
  `shutdown_on`, drop the sampling and context claims and the parameter-reference
  citation, and stay candidates. `kimi-researcher` loses `agent_count_values`
  and `platforms_unsupported` — the page states neither; "beginning its gradual
  rollout … Join the waitlist" confirms `limited`.
- **Black Forest Labs** — pricing table: "FLUX.2 [dev] | Local only | Local only |
  Open weights, non-commercial (no hosted API)"; the API record is
  `retired` / `unavailable` and says so. Overview control row: "Standard |
  Standard | Standard | Adjustable steps & guidance | Full customization"
  (klein / max / pro / flex / dev) — only `Flux2FlexInputs` declares `guidance`
  and `steps`; klein, pro and max now carry `unsupported_parameters:
  ["steps","guidance"]`, klein `architecture: step-distilled, 4 inference
  steps`. Klein "like Pro but max 4 images" (was 8); dev "Recommended max 6".
- **Google** — 3.1 Flash Image table: "N/A | N/A | Up to 3 images to be used as
  style references" (Pro only; the record had it); its own aspect-ratio table
  has fourteen values, the recorded ten were the Flash Lite sentence.
- **xAI** — reasoning guide: "If not specified, `reasoning_effort` defaults to
  \"high\". Reasoning cannot be disabled." and the row "`grok-4.5` |
  `reasoning.effort`: \"low\" / \"medium\" / \"high\" (default)" — the record said
  `low` and offered `none`. Models index: "For everything else, including code,
  use Grok 4.6." Its card: "intelligent coding model for agentic software,
  engineering, and workflow tasks", "Context window: 500,000 tokens",
  "Structured outputs: Yes". Imagine page: "Multi-image editing supports up to
  5 source images in a single request" (was 3).
- **DeepSeek** — thinking-mode guide: "for requests carrying the `tools`
  parameter, the `reasoning_content` must be fully passed back to the API in all
  subsequent requests" and "If the request does not carry the `tools`
  parameter: `reasoning_content` does not need to be passed back". The record
  stated the rule unconditionally. `reasoning_effort` low/high/max default high
  confirmed; both still "DeepSeek-V4 Preview"; "API is updated & available
  today!" — no gating wording anywhere, so `public`. Flash's `coding` came from
  Pro's copy ("Open-source SOTA in Agentic Coding benchmarks").
- **Anthropic** — models overview: "Legacy models (still available): Claude
  Fable 5, Claude Opus 4.8, Claude Opus 4.7, Claude Opus 4.6, Claude Opus 4.5,
  Claude Sonnet 4.6, Claude Sonnet 4.5." Deprecations table: "| claude-sonnet-4-6
  | Active | N/A | Not sooner than February 17, 2027 |", Haiku 4.5 "Not sooner
  than October 15, 2026". Two official pages, two lifecycle words; the registry
  reads `legacy` + `public` and invents no date. Haiku 4.5's row gives thinking
  "Extended", effort "Not supported" — the `adaptive_thinking` and
  `fixed_thinking_budget_forbidden` tags were never sourced and are withdrawn.
  Support article: "That promotion ended on July 19, 2026 at 11:59:59 PM PT";
  "On Max plans, premium seats on Team plans, and premium seats on legacy
  seat-based Enterprise plans, both are a standard part of your plan"; "On Pro
  plans, standard seats on Team plans, and standard seats on legacy seat-based
  Enterprise plans, both models run on pay-as-you-go usage credits"; "Access to
  Fable 5 and Fable 5.1 is billed at standard API rates." Beta headers on the
  advisor and managed-agents records are unchanged and still beta.
- **OpenAI** — learn.chatgpt.com: "Move toward **Smarter** for deeper reasoning
  or **Faster** for faster, lower-cost work. Open **Advanced**…" (no
  "Powerful" / "Efficient"); "The ChatGPT desktop app, Codex CLI, and IDE
  extension use the same `config.toml`" (no "Codex app"); Codex cloud ✓ for 5.6
  Sol only. Image guide: quality `low/medium/high/auto (default)`; "Total pixels
  must be at least `655,360` and no more than `8,294,400`"; `output_compression`,
  not `output_format`. The `image.detail` knob documents `original` / `auto`
  only. The multi-agent guide never prints `/v1/responses`; it documents
  `client.beta.responses.create` and a WebSocket `connect`.
- **Stability** — "cfg_scale number [ 1 .. 10 ]" (was 1–20); "The Large and
  Medium models use a default of 4. The Turbo and Flash model uses a default of
  1." The Edit and Control sections contain zero occurrences of "sd3", "3.5" or
  "Stable Diffusion", so `edit_operations` on `sd3.5-large` is withdrawn.
  `sd3.5-flash` is absent from the literal `model` enum while documented as
  served in five other places on the same endpoint — flagged, not changed.
  "As of April 17, 2025, we have deprecated the Stable Diffusion 3.0 APIs" still
  stands.
- **Runway** — API reference: "`ratio` (string, required) — one of `1280:720`,
  `720:1280`, `1104:832`, `960:960`, `832:1104`, `1584:672`"; `672:1584` has zero
  occurrences in `openapi.json` while the assets/inputs prose still lists it —
  the API reference wins. "Aleph 2.0 supports input videos from 2–30 seconds,
  up to 5 keyframe images"; the video_to_video branch has no `duration`
  parameter, so `[2,10]` matched nothing. gen4_aleph still "no longer available
  on Runway Dev" (its four `openapi.json` hits are the billing enum, not a
  reinstatement).
- **ByteDance** — Seedream 5.0 lite: "Optional values: 2K, 3K, 4K" (1K gone);
  the Model list prints `seedream-5-0-lite-260128`, the bare id nowhere. The
  video guide names the tiers ("Dreamina Seedance 2.0 fast: Default 720p;
  supports 480p and 720p") but not the dated ids.
- **Kling** — the current endpoint (`POST /image-to-video/kling-3.0`) has no
  `mode` field and exposes `resolution` 720p / 1080p / 4k ("4k: Output video
  with a resolution of 4K."); `cfg_scale` survives only on the page marked
  "legacy"; the capability map shows "Video Extension | - | - | - | - | - | -"
  for every current model.
- **Midjourney** — "V8.2 released as the default version on July 24, 2026";
  "V8.1 released on April 14, 2026, and was the default version from June 10 to
  July 23, 2026"; "The Edit model is compatible with Midjourney versions 8.1
  and 8.2." V8.1 is `legacy`, released 2026-04-14, Pan/Editor fall back to the
  Edit Model.
- **Lightricks** — README: "LTX-2.5 is the recommended model, and what the
  Quick Start uses. … #### Legacy: LTX-2.3 … Every pipeline in this repository
  also runs on LTX-2.3." Model card: "8 steps, CFG=1" for the distilled
  checkpoint (was a 4–8 range — the 4/8 split is the DistilledPipeline's
  stage counts). No pipeline named "extend". Both records `legacy`; the
  `lightricks` and `ltx` aliases drop their default.

#### Withdrawn, not replaced

Twenty-two claims and four tags were removed because no cited page states them
and no other official page was found that does. None was replaced with a value
from memory: FLUX.2 guidance/steps on four records; LTX-2.3 resolutions, fps,
audio, guidance/steps; Grok Imagine aspect ratios, resolutions, durations,
operations; grok-4.5 knowledge cutoff, preferred API, base URL; Sora duration,
extension, character limit, resolutions; gpt-image-2 16-reference limit;
Kling cfg_scale and extension endpoint; Seedream 5.0 resolutions and image
capabilities; the doubao duration/resolution/audio claims; kimi-researcher's
two claims; Haiku 4.5's two thinking tags. `negative_prompt_support: false` on
the Grok Imagine records stays as an **absence claim**: the Imagine API
documents no negative-prompt parameter (zero occurrences of "negative"; request
examples carry `prompt`, `model`, `image`, `duration`), and Template J's
positive-constraints contract depends on it.

#### Known-weak metadata (flagged, not changed)

- `availability.regions: ["global"]` is stated by no vendor for any record;
  Vertex says "United States: `us-central1`" and xAI cards say "Available in:
  us-east-1, us-west-2", which are hosting regions, not user availability.
- `channel: production` is inferred from "no lifecycle label" for most
  vendors; only Google (Vertex "Launch stage"), Anthropic (Legacy / Active) and
  Lightricks ("Legacy") label lifecycle explicitly.
- `prompting_constraints` on Grok Imagine (`negative_prompt_unsupported`,
  `positive_constraints_only`) and DeepSeek's `no_cot` rest on the models'
  documented nature, not on a sentence about prompting.
- Sora `[1,20]` was contradicted off-source by the video guide ("Both `sora-2`
  and `sora-2-pro` support `16`- and `20`-second generations") whose own
  examples pass `seconds=8`; withdrawn rather than resolved.
- `fixed_thinking_budget_forbidden` on Sonnet 4.6 may be too strong: the
  overview says `budget_tokens` "is deprecated on Claude Opus 4.6 and Claude
  Sonnet 4.6 and not accepted on later models" — deprecated, still accepted.

#### Recorded gaps — not asserted anywhere

New or renamed models the pages name and the registry lacks; each needs its own
verified record and is left for a registry-additions wave: Grok 4.6 (500k,
sole `xhigh`), `grok-imagine-image-2.0`, Grok 4.3 / 4.20 variants; Gemini 3.8
Flash (banner), 3.7 / 3.6 / 3.5 Flash, 3.5 Flash Lite, `gemini-3.1-pro-preview-customtools`;
FLUX.2 `klein-9b`, `pro-preview`, FLUX 3 (`/v1/flux-3-video`), FLUX Tools;
`dola-seedream-5-0-pro-260628`, `dreamina-seedance-2-5-260628`, Seedream 4.5;
Claude Fable 5.1, Mythos 5.1, Sonnet 5, beta header `agent-memory-2026-07-22`;
`deepseek-v4-flash-vision-exp`; `gpt-5.3-codex-spark`, `gpt-image-1`
(shutdown 2026-10-23); Midjourney V8.2; LTX-2.5; Kling 3.0 Turbo, O1, 2.6, 2.5
Turbo; Runway's thirteen other video models. The `grok` / `xai`, `midjourney`
and `lightricks` / `ltx` routes therefore point at (or have no) models the
vendor no longer presents as current.

#### Sources opened in this sweep

- Moonshot — https://platform.kimi.ai/docs/models.md · https://platform.kimi.ai/docs/api/models-overview · https://www.kimi.ai/blog/agent-swarm · https://moonshotai.github.io/Kimi-Researcher/
- DeepSeek — https://api-docs.deepseek.com/news/news260424 · https://api-docs.deepseek.com/guides/thinking_mode · https://api-docs.deepseek.com/api/create-chat-completion
- Google — https://ai.google.dev/gemini-api/docs/omni · https://ai.google.dev/gemini-api/docs/image-generation · https://ai.google.dev/gemini-api/docs/models/gemini-3.1-pro-preview · https://ai.google.dev/gemini-api/docs/thinking · https://ai.google.dev/gemini-api/docs/veo · https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/veo/3-1-generate
- Black Forest Labs — https://docs.bfl.ml/flux_2/flux2_overview · https://docs.bfl.ml/quick_start/pricing · https://docs.bfl.ml/api-reference/models/generate-or-edit-an-image-with-flux2-%5Bklein%5D-4b (and `[pro]`, `[max]`, `[flex]`) · https://api.bfl.ai/openapi.json
- Anthropic — https://platform.claude.com/docs/en/models/overview · https://platform.claude.com/docs/en/about-claude/model-deprecations · https://support.claude.com/en/articles/15424964-claude-fable-models-on-your-plan · https://www.anthropic.com/news/redeploying-fable-5 · https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5 · https://platform.claude.com/docs/en/agents-and-tools/tool-use/advisor-tool · https://platform.claude.com/docs/en/managed-agents/overview
- xAI — https://docs.x.ai/developers/models · https://docs.x.ai/developers/models/grok-4.5 · https://docs.x.ai/developers/model-capabilities/text/reasoning · https://docs.x.ai/developers/model-capabilities/text/multi-agent · https://docs.x.ai/developers/model-capabilities/imagine · https://docs.x.ai/developers/models/grok-imagine-image (and `-image-quality`, `-video`, `-video-1.5`)
- OpenAI — https://developers.openai.com/api/docs/models/gpt-5.6-sol (and `-terra`, `-luna`) · https://developers.openai.com/api/docs/guides/latest-model · https://learn.chatgpt.com/docs/models · https://developers.openai.com/api/docs/guides/responses-multi-agent · https://developers.openai.com/api/docs/guides/image-generation · https://developers.openai.com/api/docs/deprecations · https://developers.openai.com/api/docs/models
- Stability — https://platform.stability.ai/docs/api-reference#tag/Generate/paths/~1v2beta~1stable-image~1generate~1sd3/post
- Runway — https://docs.dev.runwayml.com/api#tag/Start-generating/paths/~1v1~1image_to_video/post (and `text_to_video`, `video_to_video`) · https://docs.dev.runwayml.com/api-details/api_changelog
- ByteDance — https://docs.byteplus.com/en/docs/ModelArk/1330310 · https://docs.byteplus.com/en/docs/ModelArk/1544106 · https://docs.byteplus.com/en/docs/ModelArk/1541523 · https://docs.byteplus.com/en/docs/ModelArk/1520757 · https://docs.volcengine.com/docs/82379/1330310
- Kling — https://kling.ai/document-api/guides/capability-map/video · https://kling.ai/document-api/api/video/3-0-omni/image-to-video
- Luma — https://docs.agents.lumalabs.ai/guides/videos/generation/ · https://docs.agents.lumalabs.ai/guides/videos/editing/ · https://docs.agents.lumalabs.ai/guides/model/
- Midjourney — https://docs.midjourney.com/hc/en-us/articles/32199405667853-Version · https://docs.midjourney.com/hc/en-us/articles/32180011136653-Style-Reference · https://docs.midjourney.com/hc/en-us/articles/32099348346765-Chaos-Variety · https://docs.midjourney.com/hc/en-us/articles/48495453462797-Edit-Model
- Lightricks — https://github.com/Lightricks/LTX-2 · https://raw.githubusercontent.com/Lightricks/LTX-2/main/MODELS-LTX-2.3.md · https://raw.githubusercontent.com/Lightricks/LTX-2/main/packages/ltx-pipelines/docs/pipelines.md · https://huggingface.co/Lightricks/LTX-2.3

### GLM-5.3-Flash, and what the due refresh actually found (v1.45.0 — verified 2026-08-26)

**GLM-5.3-Flash** is the first natively multimodal model in the GLM-5 series and
the family's economy tier — roughly a tenth of the flagship's price, and the
first GLM record here whose weights are public.

- **Model page** (model code, 1M context, image contract, forced thinking, plan availability) — https://docs.z.ai/guides/vlm/glm-5.3-flash
- **Release notes** (dated 2026-08-26) — https://docs.z.ai/release-notes/new-released
- **Blog** — https://z.ai/blog/glm-5.3-flash
- **Model card** (MIT weights, SGLang / vLLM / TokenSpeed / KTransformers) — https://huggingface.co/zai-org/GLM-5.3-Flash
- **Pricing** — https://docs.z.ai/guides/overview/pricing
- **Coding Plan credit table** — https://docs.z.ai/devpack/overview

Three things shaped the record:

- **The published URL is not the canonical one.** `/guides/llm/glm-5.3-flash`
  answers **307** and resolves to `/guides/**vlm**/glm-5.3-flash`; the model is
  filed as a vision model, not a text one. The record cites the page that exists.
  The documentation index at `/llms.txt` still does not list Flash at all.
- **The list price and the price you pay differ.** The pricing table shows
  `$0.15 / $0.03 / $0.50` struck through and `$0.075 / $0.015 / $0.25` beside it,
  with "the promotion ends at 24:00 on September 9, 2026 (UTC+8)". The record
  stores the **list** price and keeps the promotion, with its end date, in the
  same claim. Storing the discount as the price would have made the record wrong
  on 10 September with nothing able to notice.
- **The 3× quota is arithmetic, not marketing.** The plan's credit multipliers
  are 6.9 / 1.7 / 24 for GLM-5.3 and 2.3 / 0.56 / 8 for Flash — exactly a third
  on output. The claim records the multipliers, so the ratio stays checkable.

#### What the re-verification found

The whole `zai-bigmodel` family was due on 2026-09-07. Re-opening every cited URL
turned up more than dates:

- **The cited page had stopped documenting eight records.**
  `guides/overview/migrate-to-glm-new` is now a *Migrate to GLM-5.3* guide with no
  model list of any kind, yet it was the sole source for `model_id`, `channel` and
  `availability` on GLM-5.1, GLM-5, GLM-5-Turbo, GLM-4.7, GLM-4.6, GLM-4.6V,
  GLM-4.5V and the GLM-Z1 family. Each record now cites its own model page, which
  also supplied the context and output figures they had never carried.
- **GLM-4.6V claimed an output limit that is on no page.** Its model page carries
  Input / Output / Context cards and **no Maximum Output Tokens card at all**. The
  `32000` is absent from the page, the API reference and the OpenAPI spec, so it is
  withdrawn rather than re-dated. GLM-4.5V's `16000` **is** on its page and stays.
- **Both vision records understated their input.** The pages say
  *Video / Image / Text / File*; the records said text and image.
- **GLM-Z1 is not in the catalogue.** No `glm-z1` identifier appears in the
  OpenAPI model enum, the documentation index, the pricing tables or the release
  notes. Nothing was ever announced, so the record says what is checkable — that
  no surface offers it — and carries no invented sunset date.
- **The Coding Plan narrowed again.** It now routes GLM-5.2 and GLM-5.1 to
  GLM-5.3 **and GLM-5-Turbo and GLM-4.7 to GLM-5.3-Flash**, serving only those
  two itself. The GLM-5.2 plan record asserted the opposite.
- **GLM-4.7 does not reject a disabled toggle.** This was left open in v1.43.
  The Deep Thinking page lists GLM-4.7 among models that "use forced thinking",
  but that sentence describes what `type: enabled` means; only GLM-5.3 and
  GLM-5.3-Flash "no longer support disabling thinking". GLM-4.7 is in fact the
  model that introduced turn-level thinking, which exists to disable it per turn.
  The distinction is now written into the record instead of being inferred.
- **GLM-4.7 and GLM-4.6 ship weights too**, per the official repository, so their
  `availability.scope` says so.

#### Accepted gaps

`max_output_tokens` for Flash rests on the page's sentence that text parameters
are "consistent with GLM-5.3" rather than on a figure of its own. The plan's
disable-to-low effort conversion is documented for GLM-5.3 and has not been
restated for Flash, so the record and the profile both call that outcome
unspecified rather than assuming either behaviour. GLM-4.5, GLM-5V-Turbo,
GLM-OCR and the several `-Flash`/`-FlashX` variants are callable per the OpenAPI
enum but have no records here.

### Kimi Code and three completed shutdowns (v1.44.0 — verified 2026-08-26)

**Kimi Code** is a subscription with its own API, its own model identifiers and
its own defaults — the same shape as the GLM Coding Plan, and previously absent
from the skill entirely.

- **Kimi Code — Model Configuration** (the four callable ids, base URLs, effort mapping, tier gating) — https://www.kimi.com/code/docs/en/kimi-code/models.html
- **Kimi API Platform — Kimi Code CLI** (the terminal agent, and that it can use a platform key) — https://platform.kimi.ai/docs/guide/kimi-code-cli
- **Kimi API Platform — Compare with Other Kimi Products** — https://platform.kimi.ai/docs/guide/product-plans

Three facts drove the record, all quoted from the model page:

- **"K3 / K2.7 without Thinking routes to K2.6."** Turning thinking off is not a
  cheaper setting here. It answers with a different, older model, and nothing in
  the reply says so. This is strictly worse than the GLM case, where disabling
  degrades effort within the same model.
- **The default reasoning effort is `high`**, not the pay-as-you-go platform's
  `max`. Same vendor, same model family, different default per product.
- **The identifiers differ per product**: `k3`, `k3-256k`, `kimi-for-coding`,
  `kimi-for-coding-highspeed` on the subscription, versus `kimi-k3` and
  `kimi-k2.7-code` on the platform. "Entering a model version name like `Kimi K3`
  … will cause the call to fail." Base URLs differ too, and
  "the Kimi Code API is independent from the API service on this platform".

#### Three shutdowns that had already happened

- **`deepseek-chat` / `deepseek-reasoner`** — announced as "discontinued in three
  months (2026-07-24)"; the current Models & Pricing page lists only
  `deepseek-v4-flash`, `deepseek-v4-pro` and `deepseek-v4-flash-vision-exp`. Both
  names are gone from the catalogue. This also closes follow-up **F-001**, which
  had recorded them as mysteriously missing from the API reference: they were
  missing because they had been shut down on schedule.
  https://api-docs.deepseek.com/updates · https://api-docs.deepseek.com/quick_start/pricing
- **`runway.gen4_aleph`** — "July 30th, 2026 - Gen-3 Alpha Turbo (`gen3a_turbo`)
  and Gen-4 Aleph (`gen4_aleph`) are no longer available via the Runway API.
  Requests that use these model identifiers will fail."
  https://docs.dev.runwayml.com/api-details/api_changelog

All three were `sunset_scheduled` with a date a month past, and nothing could
notice, because no rule compared a scheduled date to today. The validator now
rejects that state.

#### A citation that documented nothing

The Runway records cited `https://docs.dev.runwayml.com/api/`, which is a
navigation shell: it lists endpoint names and no model, no parameter, no value.
The refresh checklist already forbids exactly this. `gen4_aleph` now cites the
changelog. **The two remaining Runway records still cite the shell** — their
values were not re-verified in this release and that is recorded here rather than
quietly left.

#### Method note — an extraction that invented its answer

Asked for the model list on that navigation shell, structured extraction returned
a confident, specific answer: "gen4_turbo, aleph2", and `gen4_aleph`: ABSENT. The
page contains none of those strings. Earlier failures in this project came from
*lossy* views dropping content; this one **fabricated** content, including a
plausible negative finding. A structured answer is not evidence of what a page
says. Where a claim is added or withdrawn, the raw artefact decides.

### Moonshot platform sunset (v1.43.1 — verified 2026-08-26)

Model List, verbatim:

> "Following the Kimi K3 launch, `kimi-k2.5` and the `moonshot-v1` series are no
> longer available to newly registered users (full platform sunset on August 31).
> Please switch to a newer model as soon as possible."

Four records carried `sunset_on: null`, and `kimi-k2.5` read as
production/public. All four now carry `sunset_scheduled` and `2026-08-31`;
`kimi-k2.5` is `deprecated` with `deprecated_do_not_default`. They stay
selectable as candidates — a model that still answers should not become
unreachable before it stops.

- **Kimi — Model List** (the sunset notice, context lengths) — https://platform.kimi.ai/docs/models
- **Kimi — Model Parameter Reference** (sampling defaults per family) — https://platform.kimi.ai/docs/api/models-overview

**A mis-citation found while checking.** The three `moonshot-v1` records sourced
`claims.full_sampling_parameters` and `claims.default_temperature` to the Model
List, which gives these models a description and a context length and nothing
else. The values are correct and live in the parameter reference, so the
citation was re-pointed rather than the claims removed.

**A product boundary, recorded rather than resolved.** The Agent Swarm blog still
states its figures for Kimi K2.5 — "Deploy up to 100 sub-agents", "Execute over
1,500 tool calls" — while the API platform is retiring `kimi-k2.5` on the same
date. These are different products: the docs say the API Open Platform "is
different from products such as Kimi Membership and Kimi Code". The swarm record
keeps the sourced figures; the API record carries the sunset. Nothing was
inferred across the boundary.

**Still open after this patch.** Three records elsewhere in the registry carry
`sunset_scheduled` with a date that has already passed — `deepseek-chat` and
`deepseek-reasoner` (2026-07-24) and `runway.gen4-aleph` (2026-07-30). Either
the shutdowns happened and the records should read `retired`/`unavailable`, or
they slipped and the dates need re-verification. Out of scope here; recorded so
the next sweep starts from a list rather than a search.

### Kimi / Moonshot AI (v1.20 — verified via live docs 2026-06-17)

- **Kimi — Best Practices for Prompts** — https://platform.kimi.ai/docs/guide/prompt-best-practice
- **Kimi — Use K2.6 to Setup Agent (researcher conventions: citation format, stars, Confirmed/Estimate, 【Insight】, "don't list tools in system prompt")** — https://platform.kimi.ai/docs/guide/use-kimi-k2-to-setup-agent
- **Kimi — Tool Calls (parallel tool_calls)** — https://platform.kimi.ai/docs/guide/use-kimi-api-to-complete-tool-calls
- **Kimi — Benchmark Best Practices (defaults; `tool_choice` auto/none with thinking)** — https://platform.kimi.ai/docs/guide/benchmark-best-practice
- **Kimi — Thinking Model guide (forced thinking for k2.7-code; Preserved Thinking)** — https://platform.kimi.ai/docs/guide/use-kimi-k2-thinking-model
- **Kimi — Web Search (`$web_search` builtin_function, requires thinking disabled)** — https://platform.kimi.ai/docs/guide/use-web-search
- **Kimi — Models list / API** — https://platform.kimi.ai/docs/models.md · `base_url=https://api.moonshot.ai/v1`
- **HF model card — Kimi-K2.6 (Agent Swarm: 300 sub-agents / 4000 steps)** — https://huggingface.co/moonshotai/Kimi-K2.6
- **HF model card — Kimi-K2.7-Code (forced thinking, MoonViT, Modified MIT)** — https://huggingface.co/moonshotai/Kimi-K2.7-Code
- **kimi.com blog — Agent Swarm (PARL, self-orchestrated, beta/app)** — https://www.kimi.com/blog/kimi-k2-5
- **Kimi-Researcher (single-agent deep research, app-only)** — https://moonshotai.github.io/Kimi-Researcher/
- **Kimi Code CLI — Agent Skills (SKILL.md) + MCP** — https://moonshotai.github.io/kimi-cli/en/customization/skills.html

### Z.AI / BigModel GLM (verified via Firecrawl + live docs 2026-07-09)

Extracted research lives in `docs/glm_prompt_engineering_research_2026.md` and `docs/glm_runtime_layer_research_2026.md`.

- **Z.AI — GLM-5.2 guide** — https://docs.z.ai/guides/llm/glm-5.2
- **Z.AI — Migrate to new GLM models** — https://docs.z.ai/guides/overview/migrate-to-glm-new
- **Z.AI — Thinking Mode** (`thinking`, `reasoning_effort`, `reasoning_content`, Preserved Thinking / `clear_thinking`) — https://docs.z.ai/guides/capabilities/thinking-mode
- **Z.AI — Structured Output** (`response_format: {"type":"json_object"}`) — https://docs.z.ai/guides/capabilities/struct-output
- **Z.AI — Chat Completion API** (roles, streaming deltas, tools) — https://docs.z.ai/api-reference/llm/chat-completion
- **Z.AI — Concept parameters** (`temperature=1.0`, `top_p=0.95`, tool streaming parameters) — https://docs.z.ai/guides/overview/concept-param
- **Z.AI — Pricing** (GLM-5.2 token prices; volatile, not hardcoded in prompts) — https://docs.z.ai/guides/overview/pricing
- **BigModel CN — GLM-5.2 guide** — https://docs.bigmodel.cn/cn/guide/models/text/glm-5.2
- **BigModel CN — Migrate to new GLM models** — https://docs.bigmodel.cn/cn/guide/start/migrate-to-glm-new
- ⚠️ Not adopted as facts without verification: universal GLM prompt cookbook, public fallback matrix between GLM families/endpoints, account-independent rate limits/quotas, exact Web Search citation payload shape, API availability of every MCP/Coding Plan feature.

### Gamma (v1.22 — verified via live docs 2026-06-17)

- **Gamma — Prompt examples / AI prompts** — https://gamma.app/prompts
- **Gamma — Presentations product (create modes, Advanced settings, Gamma Agent, Themes)** — https://gamma.app/products/presentations
- **Gamma — Generate API product page** — https://gamma.app/products/api
- **Gamma — Generate API parameters** (`numCards` default 10, `textOptions.amount`, `cardSplit:"inputTextBreaks"`, `cardOptions.dimensions`, `themeId`) — https://developers.gamma.app (generate-api-parameters)
- **Gamma Insights — pitch-deck prompting guide** — https://gamma.app/insights
- **24slides — Gamma review 2026** — https://24slides.com (Gamma review)
- ⚠️ credits per generation (~40) and the "8–15 cards" heuristic are **volatile / unconfirmed** — left as `⚠️ verify`, not hardcoded; full Image Source enumeration also ⚠️ verify.

### Image + Video generation (v1.24 — verified via live docs 2026-07-01)

Full extracted fact-sheets live in the repo `docs/` research files (`image_video_tools_refresh_perplexity_2026-06-30.md`, `grok_imagine_facts_2026-06-30.md`, `gap_fill_patch.md`, `generation_tools_facts_2026-06-30.json`). Primary official sources per tool:

- **Midjourney V8.1** (`--oref`/`--ow` replaces `--cref`; `--hd`=2K; `--sref`/`--sw`) — https://docs.midjourney.com (Version · Parameter List · Omni Reference)
- **GPT-image `gpt-image-2`** (DALL·E retired 2026-05-12; `gpt-image-1.5`/mini/`chatgpt-image-latest` shutdown 2026-12-01; base64-only; edit ≤16 refs) — https://developers.openai.com/api/docs/guides/image-generation · /api/docs/deprecations
- **Stable Diffusion 3.5** (`sd3.5-large`/`-turbo`/`-medium`/`-flash`; cfg typical 1–20, negative_prompt optional; edit/Control endpoints) — https://platform.stability.ai/docs/api-reference
- **FLUX.2** (klein/pro/flex/max/dev; guidance 1.5–10; steps 1–50; multi-ref ≤8–10) — https://docs.bfl.ml/flux_2/flux2_overview
- **SeeDream 5.0** (`seedream-5-0-260128`/`-lite`; size 1K–4K; negative-prompt undocumented) — https://docs.byteplus.com/en/docs/ModelArk/1541523
- **Google Nano Banana 2 / Omni Flash** (`gemini-3.1-flash-image`/`-lite-image`/`gemini-3-pro-image`; `gemini-omni-flash-preview`; SynthID; Lite = no char-consistency) — https://ai.google.dev/gemini-api/docs/image-generation · /docs/omni · /docs/pricing
- **Veo 3.1** (`veo-3.1-generate-preview`; GA `veo-3.1-generate-001`; Veo 2/3 shutdown 2026-06-30) — https://ai.google.dev/gemini-api/docs/video · docs.cloud.google.com Veo 3.1
- **Runway** (`gen4.5` + `aleph2`; ⚠️ `gen4_aleph` sunset 2026-07-30; ratio 7 values) — https://docs.dev.runwayml.com/api/ · /guides/models/ · /api-details/api_changelog/
- **Kling 3.0 / Omni** (`kling-v3`/`kling-v3-omni`; cfg 0–1; mode std/pro (4k в API-схеме, продукт-гайдом не подтверждён); extension via legacy `/v1/videos/video-extend`) — https://kling.ai/document-api/
- **LTX-2** (checkpoints `ltx-2.3-22b-*`; 4K@50fps + audio ≤10s) — https://github.com/Lightricks/LTX-2
- **Luma Ray** (`ray-3.2`; video/edit/reframe; pose `precise`/`coarse`) — https://docs.agents.lumalabs.ai/guides/videos/generation/
- **Seedance 2.0** (`dreamina-seedance-2-0-260128` + Fast/Mini; 4–15s; 4K only standard) — https://docs.byteplus.com/en/docs/ModelArk/1520757
- **Grok Imagine** (`grok-imagine-image`/`-image-quality`; `grok-imagine-video-1.5`/`-video`; no negative-prompt; `api.x.ai/v1`) — https://docs.x.ai/developers/model-capabilities/imagine
- ⚠️ All `*-preview` model IDs and per-token/per-image/per-second prices are **volatile / DO-NOT-HARDCODE** — `models.md` carries `last-verified: 2026-07-01` and the deprecation timeline; re-verify before the next release (60-day protocol).

### Claude Code docs (v1.26.1 — verified via live pages 2026-07-03)

Full extracted snapshots live in the repo `docs/` files (`prompt_library_claude_code_2026-07-03.md`, `best_practices_claude_code_2026-07-03.md`, `code_review_claude_code_2026-07-03.md`, `common_workflows_claude_code_2026-07-03.md`). Primary sources:

- **Prompt library** (52 copy-paste prompts, SDLC×role taxonomy, 6 meta-patterns incl. "give it a way to check its own work") — https://code.claude.com/docs/en/prompt-library
- **Best practices** (verify-loop ladder in-prompt → `/goal` → Stop hook → verification subagent; CLAUDE.md authoring incl./excl. table; explore→plan→code→commit; context hygiene `/clear`>2-corrections rule, `/compact <focus>`, `/btw`; spec-by-interview via AskUserQuestion; headless `claude -p` fan-out "OK or FAIL"; adversarial review caveat "flag only correctness") — https://code.claude.com/docs/en/best-practices
- **Code Review** (managed multi-agent PR review: find→verify→dedup→rank; severity 🔴/🟡/🟣; `REVIEW.md` highest-priority knobs: severity calibration, nit cap, skip rules, verification bar "file:line citation, not inference from naming", re-review convergence, summary shape; local `/code-review` `--comment`/`--fix`/`ultra`, effort semantics; `/simplify` renamed v2.1.147/154) — https://code.claude.com/docs/en/code-review
- **Common workflows** (recipes; `@server:resource` MCP refs; `claude --from-pr <n>`; images via ctrl+v; scheduled prompts must be self-contained with explicit success criteria) — https://code.claude.com/docs/en/common-workflows
- **Fable 5 redeployment** (export controls lifted 06-30; access 07-01; Mythos 5 US-orgs only) — https://www.anthropic.com/news/redeploying-fable-5
- **Fable 5 promotional access** (eligible Pro/Max/Team and premium seat-based Enterprise; ≤50% weekly subscription limits through **2026-07-12 11:59:59 PM PT**; usage credits after limit/promo; API usage excluded and billed separately; Claude Code requires 2.1.170+) — https://support.claude.com/en/articles/15424964-claude-fable-5-promotional-access — checked `2026-07-08`
- ⚠️ Feature details are **living-docs volatile** (command flags, version gates, promo windows) — dated `2026-07-08`; re-verify per 60-day protocol or on next Claude Code release.

### Z.AI / BigModel GLM-5.3 (v1.43.0 — verified against live official docs 2026-08-26)

GLM-5.3 was announced 2026-08-18. Everything below was read on the vendor's own
pages this cycle; the per-claim log is
`docs/release-evidence/v1.43.0/source-verification.md`.

- **Z.AI — GLM-5.3 guide** — https://docs.z.ai/guides/llm/glm-5.3
- **Z.AI — Migrate to GLM-5.3** — https://docs.z.ai/guides/overview/migrate-to-glm-new
- **Z.AI — Deep Thinking** (effort enum, per-surface mapping, forced thinking) — https://docs.z.ai/guides/capabilities/thinking
- **Z.AI — Thinking Mode** (interleaved and preserved thinking, `clear_thinking`) — https://docs.z.ai/guides/capabilities/thinking-mode
- **Z.AI — Chat Completion API** (parameter ranges and defaults) — https://docs.z.ai/api-reference/llm/chat-completion
- **Z.AI — GLM Coding Plan overview** (served models, credits, peak hours) — https://docs.z.ai/devpack/overview
- **Z.AI — How to Switch Models** (per-tool endpoints, `glm-5.3[1m]`, effort mapping table) — https://docs.z.ai/devpack/latest-model
- **Z.AI — Release notes** (2026-08-18) — https://docs.z.ai/release-notes/new-released
- **Z.AI — Pricing** — https://docs.z.ai/guides/overview/pricing

#### Three corrections the sources forced, against what was planned

- **The default moved to GLM-5.3.** The release plan said to add it as a candidate
  only, because eligibility and the endpoint were unresolved. Both resolved:
  GLM-5.3 is priced pay-as-you-go on the public table and the Chat Completion
  reference gives `glm-5.3` as the *default value* of `model`. Holding the default
  at a superseded model is the defect v1.42.0 existed to remove.
- **Max output is 128000, not 131072.** The integration report took the figure from
  the `max_tokens` parameter's `Required range: 1 <= x <= 131072`. That range is
  shared by every model on the endpoint; the same page says the GLM-5.3 series
  "supports 128K maximum output", and the model page and migration guide both say
  128K. Reading a parameter range as a model limit is the derived-view mistake in
  a new costume.
- **GLM-5.2 is not served on the Coding Plan.** "All plans support GLM-5.3,
  GLM-5-Turbo and GLM-4.7" and "Requests for previous models (GLM-5.2/GLM-5.1)
  will be automatically routed to GLM-5.3". The GLM-5.2 coding-plan record is
  therefore retired, not merely deprioritised: it described a model the surface
  no longer runs.

#### Two claims withdrawn, both cited to pages that say otherwise

- **`claims.architecture` on `zai-bigmodel.glm-5-2.api`.** "744B total / 40B active"
  is stated on the **GLM-5** page. The GLM-5.2 page cited for it never states any
  parameter count — checked against the raw HTML, where the string "744" does not
  occur at all. Removed rather than re-pointed, because re-pointing would cite a
  page that states the figure for a different model.
- **`no_visible_reasoning` on all three GLM records.** The Deep Thinking page
  advertises the opposite: "Enhanced Interpretability: Display the thinking
  process to help users understand the model's reasoning logic", and a note
  recommending streaming "to see the thinking process". This is the Gemini
  withdrawal of v1.42.0 repeating with a different vendor: reasoning-native does
  not imply hide-the-reasoning, and the two tags need separate evidence.

#### Recorded gaps — not asserted anywhere

- **Web search on GLM-5.3.** The Coding Plan sells a Web Search MCP and the price
  list bills `$0.01 / use`, but nothing states how GLM-5.3 itself behaves with it
  or what the citation payload looks like. No golden scenario was written for it;
  the GLM-5.2 web-search scenario stands unchanged.
- **Whether GLM-4.7 rejects a disabled toggle.** Deep Thinking says GLM-4.7 and
  GLM-4.5V "use forced thinking" under `enabled`, but only GLM-5.3 is named as
  erroring on `disabled`. Forced-when-enabled and rejects-disabled are different
  claims, so `glm-4.7` was left untagged rather than tagged on an inference.
- **The protocol table on the GLM-5.3 page.** It sits under a generic "Model API"
  heading yet lists the Coding Plan hosts, while the page's own quick-start cURL
  uses the general `/api/paas/v4`. `devpack/latest-model` resolves the apparent
  contradiction — the table is the plan's per-protocol list — and the registry
  splits the two across the two records rather than picking one.
- **The GLM family is due a full refresh before 2026-09-07.** Only the records
  this release touched carry a fresh `last_verified`; `glm-5-2.api` keeps
  `2026-07-09` because removing an unsourced claim is not a re-verification of
  everything else on the record.

### Registry correction sweep (v1.42.0 — re-verified against live official docs 2026-08-25)

All 28 records that had exceeded the freshness window were re-opened at their cited `source[].url` and every `supports` field was checked against the page text. Full per-record log: `docs/release-evidence/v1.42.0/w0.5-verification.md`.

#### Method rules adopted during this sweep

- **Read both sides from the primary artefact.** A mismatch is declared only after obtaining the verbatim quote from the page *and* the exact current value from the shard. Five apparent gaps and one recorded finding turned out to be artefacts of truncated extraction. Structured/JSON extraction is a drafting aid; `directQuote` decides.
- **Try the aggregated docs file first.** `llms.txt` / `llms-full.txt` resolved lookups that page-by-page scraping could not: Moonshot's parameter reference and Chat Completions spec, and the entire Gamma parameter set. Reach for it *before* concluding that a vendor documents nothing.

#### Two architectural constraints, worth knowing before the next sweep

- **Record ids are effectively immutable.** `tests/fixtures/registry/v1.32-to-v1.33-migration-map.json` is frozen historical evidence, and `validate-registry` cross-checks every record id it names against the live registry. Renaming `google.gemini-3-pro.api` produced 8 validator errors. Only record *contents* can be corrected, which is why that record's `id` and `model_id` deliberately disagree.
- **Shards must be patched as text.** Re-serialising with `JSON.stringify` reformats every record (the repo keeps them in a compact one-line-per-field style) and turns a three-record change into a 1500-line diff.

#### A defect class that is not staleness

Several claims cited a page that never documented them. `claims.response_formats` and `claims.stop_max` for `kimi-k2.6` pointed at the model-list page; the real source is the Chat Completions reference (`stop` is an array with `maxItems: 5`; `response_format` accepts `text`, `json_object`, `json_schema`). Re-verification must check the claim→source mapping, not only the values.

#### Corrections made

| Record | Was | Now | Source |
|---|---|---|---|
| `google.gemini-3-pro.api` | `gemini-3-pro`, production/public, **default of `google`, `gemini`, `antigravity`** | retired `gemini-3-pro-preview`, unavailable, sunset 2026-03-09 | `.../models/gemini-3-pro` returns **HTTP 404**; deprecations page: released 2025-11-18, shut down 2026-03-09, replacement `gemini-3.1-pro-preview` |
| *(new)* `google.gemini-3-7-flash.api` | — | Stable, 1,048,576 in / 65,536 out, thinking low/medium/high, **new default** for the three aliases | `.../models/gemini-3.7-flash` — "minimal is not supported and returns an error" |
| *(new)* `google.gemini-3-1-pro-preview.api` | — | Preview, same limits, candidate only | `.../models/gemini-3.1-pro-preview` |
| *(new)* `gemini-3.6-flash`, `3.5-flash`, `3.5-flash-lite`, `3.1-flash-lite` | — | Stable, 1,048,576 / 65,536, candidates | own model pages, verified independently |
| `openai.o3.api`, `openai.o4-mini.api` | production/public | `deprecated` + `deprecated_do_not_default`, snapshot ids recorded | "o3-2025-04-16 · Deprecated", "o4-mini-2025-04-16 · Deprecated"; both absent from the catalogue |
| `openai.gpt-5-5.api` | `effort_levels` low/medium/high | `none, low, medium, high, xhigh` + `default_reasoning_effort: medium` | `.../models/gpt-5.5`; `guides/prompt-guidance` redirects to `guides/latest-model` |
| `deepseek.deepseek-v4-pro/flash` | `preserve_thinking` conditioned on tool calls | unconditional | "must be passed back to the API in all subsequent user interaction turns — even if the model did not perform a tool call in that turn" |
| `perplexity.agent-api` | 18 ids incl. non-callable `openai/gpt-5.x` and `xai/grok-4.20-*`; preset `deep-research` | 41 verified ids; the six tier presets `fast/low/medium/high/xhigh/wide-research` | `agent-api/models`, `agent-api/presets` — "presets now use tier-based names: … deep-research → medium" |
| *(new)* `moonshot-ai.kimi-k3.api` | — | 2.8T params, 1M context, forced thinking + Preserved Thinking, `reasoning_effort` low/high/max (default max), `max_completion_tokens` 131072 up to 1048576, only Kimi model accepting `tool_choice: required`; **new default** of `kimi` and `moonshot` | `guide/kimi-k3-quickstart`, `api/models-overview` |
| `moonshot-ai.kimi-researcher.app` | public | `limited` | the cited page says "beginning its gradual rollout" and offers a waitlist |
| `anthropic.managed-agents-…` | platforms `["Claude API", "Claude Platform on AWS"]` | **claim removed** | neither cited page lists platforms. First trimmed to `["Claude API"]`; review pointed out that a trim still asserts an unsourced fact, so the claim is gone. `managed-agents/multi-agent` redirects to `multiagent-orchestration` |
| `gamma.generate-api` | `num_cards_range {standard:[1,60], ultra_max:75}` | `{min:1, max:75}`, plus the documented `format` enum and top-level `textMode` | `developers.gamma.app/llms-full.txt` (the embedded OpenAPI spec) |

#### Recorded conflict — Moonshot web search vs thinking

Two official Moonshot pages disagree, and the registry records the divergence instead of resolving it silently:

- `guide/use-web-search`: "`$web_search` works directly with each model's reasoning behavior … **kimi-k2.6 can also perform web search with thinking enabled**"
- `guide/benchmark-best-practice`: "The official builtin `$web_search` tool is **temporarily incompatible with Kimi K2.5/K2.6 thinking mode**"

The binary constraint `thinking_disabled_for_web_search` is removed; `claims.web_search_requires_thinking_disabled` now carries a description of the divergence citing both pages, so the skill surfaces a caveat rather than enforcing either reading.

#### A false finding and an over-deletion, both reversed

Two mistakes were made during this sweep and both are recorded rather than quietly fixed:

1. **`G53-19-5` (veo-3.1-fast missing 4k) was false.** The record already carried `["720p","1080p","4K"]` in the baseline commit. The error was on the registry side of the comparison — a truncated dump misread — which is what prompted the "read both sides" rule above.
2. **The Gamma claims were deleted too early.** Six attempts across the presentations page, the docs index, the `create-generation` reference twice, `help.gamma.app` and a web search found nothing, so six claims were removed as unsourceable. `llms-full.txt` documents the two API-surface ones, and the registry's values were exact for `textOptions.amount` and `cardOptions.dimensions`. Those are restored — but only the API-surface ones legitimately. Independent
review then showed that the same restoration re-pointed the four **app**-surface
claims at `llms-full.txt` too, and that file documents the developer API, not the
app UI: it contains no "Paste in text", no "Concise" and no card-break delimiter.
So the sweep over-deleted, then over-restored. The app claims are now removed for
the reason the sweep originally identified — the marketing landing page does not
evidence them — and finding a real source for the app UI is open work for v1.43.0.

**The generalisable lesson:** `llms-full.txt` answered the API question and was
then trusted for a question it never addressed. An aggregated vendor file is
authoritative for its own surface only; re-pointing a claim at a new source
requires re-reading that source for *that claim*, not for the record.

#### Second pass — independent review (2026-08-25)

Two reviewers read the diff in fresh contexts, given only the diff and the
acceptance criteria — no plan, no research report, no transcript — so that they
would judge the code rather than agree with the intent. Every confirmed finding
was re-opened at its primary source before being acted on, and that discipline
paid twice:

- One finding was **wrong**. `gemini-3.1-pro-preview` was reported as deprecated
  because it appears on the deprecations page; the column is **Release date**, and
  its shutdown cell reads "No shutdown date announced". The record is correct.
- Checking that same table **systematically** — every Google record against every
  row, instead of the one record named — found two genuine defects neither
  reviewer reported: `gemini-3.1-flash-lite` and `gemini-2.5-flash-image` both
  carried `sunset_on: null` against an announced shutdown date. The second is a
  pre-existing defect that shuts down five weeks from this release.

That is now the rule for review findings: treat the finding as a lead, re-derive
it from the artefact, and check the whole class rather than the reported instance.

#### Third pass — the reversal that matters most (review round 2)

A second reviewer read the round-1 commit in a fresh context and found that the
release had shipped a **false statement about a primary source** in three documents.

W0.5 recorded that `platforms_supported` for Managed Agents "is stated on neither
cited page". It is stated, in a callout on the overview page:

> "Claude Managed Agents is also available on Claude Platform on AWS, with some
> differences in feature availability and session behavior."

The sweep trimmed the value on that false reading; round 1 deleted it outright and
wrote the false premise into the changelog, this file and the traceability matrix.
The original `["Claude API", "Claude Platform on AWS"]` was correct throughout.

**Root cause, and it is a tooling failure, not a judgement one.** All three of this
cycle's source errors — the truncated Veo dump, the "missing"
`kimi-k2.7-code-highspeed`, and this — came from reading a *derived view* of a page
rather than the page. Here an HTML-to-text pass stripped the callout element along
with its markup, so a sentence that is plainly visible in a browser was invisible to
the check. **Rule going forward: a claim may only be declared unsourced after
searching the raw artefact — the saved HTML, the `llms.txt`, the JSON payload — not
a tag-stripped rendering of it.** Absence of evidence in a lossy view is not
evidence of absence.

The same round also withdrew `no_visible_reasoning` from the six Gemini records.
The thinking guide sources `no_cot` — "Gemini reasons internally before responding"
— but says nothing about hiding reasoning; its Best Practices in fact open with
"Review reasoning: Analyze thought summaries". The tag was inferred, and the
registry already has a precedent for withholding it in exactly this situation.
`no_cot` alone is what suppresses the CoT scaffolding, so the behaviour fix stands
on the sourced half.

Finally, `gemini-3.1-flash-lite` had an announced shutdown date added in round 1 and
nothing else, leaving it the only one of thirteen sunset-dated records still
`production`/`public` and still recommended for economy work. It now carries the
same `deprecated` / `sunset_scheduled` / `deprecated_do_not_default` treatment as
every other record with an announced EOL.

#### Known-weak metadata (flagged, not changed)

An adversarial re-check of the Google records refuted no hard value at the time — review round 2 later refuted two, both `sunset_on` dates — but noted that `availability.regions: ["global"]`, `availability.status: "public"` and several `recommended_for` tags have no textual basis on pages that carry no "Best for" row, while `source[].supports` asserts `recommended_for` anyway. This is a convention across all 119 records, not something this release introduced. Also unfixed: `claims.modalities` is an undirected list although the Gemini pages distinguish inputs from outputs, and the Veo condition "1080p and 4k only at 8s duration" is documented but unexpressed.

#### Sources opened in this sweep

Anthropic: `agents-and-tools/tool-use/advisor-tool`, `managed-agents/overview`, `managed-agents/multiagent-orchestration`.
OpenAI: `api/docs/models`, `models/o3`, `models/o4-mini`, `models/gpt-5.5`, `guides/latest-model`, `guides/responses-multi-agent`.
Google: `docs/thinking` (review round 1, cited on six records), `docs/models`, `models/gemini-3.7-flash`, `models/gemini-3.6-flash`, `models/gemini-3.5-flash`, `models/gemini-3.5-flash-lite`, `models/gemini-3.1-flash-lite`, `models/gemini-3.1-pro-preview`, `models/gemini-3-pro` (404), `docs/deprecations`, `docs/veo`, `docs/omni`, `models/gemini-omni-flash`.
DeepSeek: `news/news260424`, `guides/thinking_mode`, `api/create-chat-completion`.
Moonshot: `docs/llms.txt`, `docs/models.md`, `api/models-overview`, `api/chat`, `guide/kimi-k3-quickstart`, `guide/use-thinking-models`, `guide/use-web-search`, `guide/benchmark-best-practice`, `kimi.ai/blog/agent-swarm`, `moonshotai.github.io/Kimi-Researcher`.
Perplexity: `sonar/prompt-guide`, `sonar/filters`, `sonar/models/sonar-deep-research`, `agent-api/models`, `agent-api/presets`.
xAI: `model-capabilities/text/multi-agent`. Stability: `platform.stability.ai/docs/api-reference`. Gamma: `developers.gamma.app/llms-full.txt` (authoritative), plus the presentations page.

⚠️ Four cited URLs now redirect and were canonicalised: Anthropic `managed-agents/multi-agent`, OpenAI `guides/prompt-guidance`, Moonshot `guide/use-kimi-k2-thinking-model`, and `kimi.com` → `kimi.ai`.

## Реестр — сверка 2026-09-06 (v1.51.0, RC-5 / F07)

Волна C открыла заново страницы, на которые уже ссылались записи, и заполнила
ключи, которые эти страницы называют. Ниже — что добавлено с цитатой и что
страница НЕ документирует (NOT_DOCUMENTED). Расхождения ключей внутри семьи,
которые остались, перечислены в `FAMILY_CLAIM_EXCEPTIONS` в
`scripts/test-registry.js` — каждое с причиной.

### OpenAI — `developers.openai.com/api/docs/guides/latest-model`, раздел «Update API and model parameters»

Дословно со страницы (перечитана 2026-09-06):

- «**Unsupported parameters:** "Remove `temperature`, `top_p`, and
  `top_logprobs`." For Chat Completions, also remove `logprobs`. For Responses,
  remove `message.output_text.logprobs` from `include`.»
- «**Tool calling:** Use the Responses API. GPT-6 Astra supports Chat
  Completions, but tool calling requires Responses.»
- «**Reasoning effort:** If you currently use `none` or `minimal`, start with
  `low` and compare results. Otherwise, preserve your current effective
  reasoning effort. Use `reasoning.effort` in Responses or `reasoning_effort`
  in Chat Completions.»
- «**Prompt caching:** When migrating from GPT-5.5 or earlier, "replace
  `prompt_cache_retention` with `prompt_cache_options.ttl` set to `"30m"`".»
- «**Changing reasoning effort:** If your application changes effort between
  responses, use `configuration_update` items in standard, single-agent
  requests. Keep request-level `reasoning.effort` unchanged to preserve the
  prompt prefix for caching.»
- «**Fast mode:** For EU data residency, use Standard processing. GPT-6 Astra
  does not support `service_tier: "fast"` or `service_tier: "priority"` with EU
  data residency. Fast mode for GPT-6 Astra does not include a latency SLA.»

Отсюда `openai.gpt-6-astra.api` получил `claims.unsupported_parameters` и
`claims.knobs`, обе с `supports` на этот гайд.

**NOT_DOCUMENTED (2026-09-06): `default_reasoning_effort` для GPT-6 Astra.**
Ни карточка модели `api/docs/models/gpt-6-astra`, ни гайд не называют значение
по умолчанию: миграционный раздел говорит только «If you currently use `none`
or `minimal`, start with `low` and compare results» и «Otherwise, preserve your
current effective reasoning effort». Значение не выдумано; запись несёт
`reasoning_effort_values`, а отсутствие дефолта закреплено исключением
`FAMILY_CLAIM_EXCEPTIONS['openai.gpt-6-astra.api']`.

Карточки `models/gpt-5.6-sol`, `.../gpt-5.6-terra`, `.../gpt-5.6-luna`,
`.../gpt-5.5` (перечитаны 2026-09-06) дали `builtin_tools` и
`pricing_snapshot` («Input $4 | 1M tokens», «$2», «$0.2», «$5» соответственно),
а карточка GPT-5.5 — ещё контекст (1 050 000), max output (128 000), cutoff
(«Dec 01, 2025»), модальности, эндпоинты и `structured_output`.
**NOT_DOCUMENTED:** ни одна из четырёх карточек не называет неподдерживаемых
параметров — удаления `temperature`/`top_p`/`top_logprobs` относятся к
миграции на GPT-6 Astra, а не к GPT-5.6/5.5; карточка GPT-5.5 не называет и
предпочтительного API.

### Anthropic — `platform.claude.com/docs/en/models/overview`

Таблица (перечитана 2026-09-06) заполнила пустую запись
`anthropic.claude-haiku-4-5-20251001.api`: context window «200K tokens», max
output «64K tokens», reliable knowledge cutoff «Feb 2025», цена «$1 / input
MTok, $5 / output MTok», thinking «Extended», и строку «All current models
support text and image input, text output» — она же дала `modalities`
записи `anthropic.claude-fable-5-1.api`.
**NOT_DOCUMENTED / неприменимо:** строка «Default effort» для Claude Haiku 4.5
читается «Not supported» — у модели нет параметра effort, поэтому ни
`default_reasoning_effort`, ни `effort_levels` не записаны.

### Google — `ai.google.dev/gemini-api/docs/thinking` и `.../docs/image-generation`

Таблица thinking-гайда (перечитана 2026-09-06) перечисляет уровни для каждой
модели: «gemini-3.6-flash | On (medium) | minimal, low, medium, high»,
«gemini-3.5-flash | On (medium) | minimal, low, medium, high»,
«gemini-3.5-flash-lite | On (minimal) | minimal, low, medium, high» — отсюда
`effort_levels` у трёх записей, которые его не несли.
**NOT_DOCUMENTED:** ограничение «thinking level minimal returns an error»
страница называет только для `gemini-3.7-flash`, поэтому
`unsupported_parameters` у остальных трёх не появляется.

Страница image-generation дала разрешения: «Gemini 3.1 Flash Image adds the
smaller 512px (0.5K) resolution» (плюс 1K/2K/4K) и «Gemini 3.1 Flash Lite Image
only supports 1K resolution»; для `gemini-3-pro-image` — 1K/2K/4K. Соотношения
сторон для Flash Lite: «adds `1:1`, `3:2`, `2:3`, `3:4`, `4:3`, `4:5`, `5:4`,
`9:16`, `16:9`, `21:9`».
**NOT_DOCUMENTED:** для `gemini-3-pro-image` страница не перечисляет
соотношения сторон; лимит референс-изображений она задаёт по категориям
(«Up to 10 object, 4 character, 3 style» у Flash; «6 object, 5 character» у
Pro), а не одним числом — поэтому единый `reference_image_limit` остаётся
только у Flash Lite («Up to 14»).

### Stability AI — `platform.stability.ai/docs/api-reference` (`/v2beta/stable-image/generate/sd3`)

`style_preset` — параметр самого эндпоинта, а все четыре записи SD 3.5
ссылаются на одну и ту же страницу этого эндпоинта; `style_preset_count: 17`
был выписан только в запись `sd3-5-large`. Это пробел авторства, а не различие
продуктов, поэтому значение распространено на `sd3-5-large-turbo`,
`sd3-5-medium` и `sd3-5-flash` с той же ссылкой. ⚠️ Страница — JS-рендеренный
API-reference: WebFetch 2026-09-06 вернул её без тела, поэтому `last_verified`
этих записей не двигался.

### xAI — `docs.x.ai/developers/models/grok-imagine-image-quality`

**NOT_DOCUMENTED (перечитана 2026-09-06):** страница не называет ни базового
URL, ни лимита референс-изображений — оба ключа есть только у
`grok-imagine-image`.

### Группировка family parity (v1.51.0, интегратор)

Проверка `T-14` изначально сравнивала записи по `vendor|surface`. Такая группа
складывает разные продукты — image-модель с video-моделью на
`bytedance|modelark-api`, capability-запись с моделью, поколение GLM-5 с
GLM-5.3, — и потребовала 245 исключений на 48 записях. Список такой длины
перестаёт быть инвариантом и становится whitelist'ом, а этот класс дефекта
репозиторий уже оплатил в v1.44.0.

Группа теперь — семья: `vendor | surface | channel | familyStem(model_id)`, где
`familyStem` берёт токены модели до первого токена с цифрой включительно плюс
идущие следом чисто числовые токены (`gpt-5.6-sol` → `gpt-5.6`, `gpt-6-astra` →
`gpt-6`, `sd3.5-large-turbo` → `sd3.5`, `seedream-5-0-lite` → `seedream-5-0`);
модель без цифр даёт первый токен (`sonar-deep-research` → `sonar`). Записи
capability (любой id из `capability_record_ids` маршрута) исключены: они
описывают возможность хоста, а не модель.

**Решение, зафиксированное явно:** смена версии заканчивает семью. `gpt-6` и
`gpt-5.6` — не одна семья, `glm-5` и `glm-5.3` — тоже; `seedream-*` и
`seedance-*` не были одной никогда. Вендор, переписывающий набор
документированных параметров между поколениями, делает это намеренно, и
исключения на этой границе не фиксируют ничего. Цена решения — семья с одной
production-записью на поверхности не сравнивается ни с чем; для GPT-6 Astra это
закрывает `T-15`, который пиннит ключи записи напрямую.

После перегруппировки: 17 сравниваемых семей, 52 исключения на 19 записях —
каждое с конкретной причиной (различие продуктов или NOT_DOCUMENTED с датой
перечитывания страницы), все перенесены из списка C4 без переписывания.

### 2026-09-06 — v1.52.0 release note: no new source read

Wave D (v1.52.0) opened **no new vendor page**. Its one externally sourced
change, the per-host context-file mechanics, is documented in
"2026-09-06 — context-file mechanics per host" above; everything else in the
release — the three rule owners, the decision-table invariants, the exhaustive
sweep, the near-copy guard — is derived from sentences already in this
repository's own core, and each invariant cites the core sentence it encodes
(`tests/contract/decision-invariants.js`; `scripts/test-decision-table.js`
fails when a cited sentence no longer occurs verbatim). The decision table's
`question_budget.quote` is now checked the same way against `SKILL.md`.

### 2026-09-24 — scheduled registry freshness review

The 15 records that had exceeded their 14- or 60-day windows were checked
against the official URLs recorded on each fact. Changed claims and replacement
URLs are attached to the individual records. Two additional Sora records reached
their announced shutdown date during this review.

- Anthropic: [Advisor Tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/advisor-tool), [Managed Agents overview](https://platform.claude.com/docs/en/managed-agents/overview), [multiagent orchestration](https://platform.claude.com/docs/en/managed-agents/multiagent-orchestration), and [Claude Code memory](https://code.claude.com/docs/en/memory) were re-read for the beta headers, platform reach, and current memory commands.
- DeepSeek: the later [model catalog](https://api-docs.deepseek.com/quick_start/pricing/) and [change log](https://api-docs.deepseek.com/updates/) show V4 Pro as a production model and `deepseek-flash` as V4.1 Flash; `deepseek-v4-flash` remains a compatibility alias. [Thinking Mode](https://api-docs.deepseek.com/guides/thinking_mode) now documents `top_p` in thinking mode, so the ignored-parameter claim has explicit thinking and non-thinking branches.
- Google: [Gemini 3.1 Pro](https://ai.google.dev/gemini-api/docs/models/gemini-3.1-pro-preview), [thinking](https://ai.google.dev/gemini-api/docs/thinking), [Veo on Gemini API](https://ai.google.dev/gemini-api/docs/veo), and [Veo on Google Cloud](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/veo/3-1-generate) were checked separately by surface; the Cloud Veo Lite `-001` record now names `us-central1`.
- Moonshot, Stability, and xAI: current [Agent Swarm](https://www.kimi.com/en/help/agent/agent-swarm), [Deep Research](https://www.kimi.com/help/deep-research/deep-research-overview), [SD3 API deprecation](https://platform.stability.ai/docs/release-notes#api-deprecation-notice), and [Grok multi-agent](https://docs.x.ai/developers/model-capabilities/text/multi-agent) pages replaced or supplemented stale source pointers. Swarm tool-call counts are distinguished from sequential steps and from the newer K3 limits.
- OpenAI: the [Responses API Multi-agent beta guide](https://developers.openai.com/api/docs/guides/responses-multi-agent) explicitly documents all GPT-5.6 models. The separate [Agents API multi-agent guide](https://developers.openai.com/api/docs/guides/agents-api/multi-agent) demonstrates GPT-6 Astra. Neither establishes whether GPT-6 is accepted by the specific Responses beta flag. The `responses-multi-agent` route therefore selects the documented GPT-5.6 Sol while keeping that GPT-6 question open. The [API deprecations table](https://developers.openai.com/api/docs/deprecations) dates removal of `sora-2` and `sora-2-pro` to 2026-09-24; their records are retired on that date.

### 2026-10-15 — OpenAI models, surfaces, and prompting refresh

The following user-supplied official pages were read for this update. Product
documentation supplies capabilities; the practical articles supply examples and
evaluation methods, not guarantees or permission to execute their sample actions.

| Source | Applied to |
| --- | --- |
| [Prompting](https://learn.chatgpt.com/docs/prompting) | Keep Chat, Work, and Codex distinct; describe the outcome, relevant context, output, and material boundaries without a compulsory long template. |
| [Using GPT-6](https://developers.openai.com/api/docs/guides/latest-model) | Family selection, migration, endpoint-specific tools, and reasoning compatibility in `facts/openai.json`. |
| [Codex best practices](https://learn.chatgpt.com/guides/best-practices) | Sol 6.1 as the Work/Codex starting candidate; client-default effort for Sol 6.1, High for Luna and Light/low for Astra; task-sized verification. |
| [Maintaining software, 2026-10-14](https://developers.openai.com/blog/maintaining-software-with-the-gpt-6-family) | Evidence before cleanup, operational controls, CI prioritization, and one-instruction AGENTS.md comparisons in `modes/openai-workflows.md`. |
| [Subagents](https://learn.chatgpt.com/docs/agent-configuration/subagents) | Separate runtime capability records for native delegation triggers, inherited model/effort, and local custom-agent configuration. |
| [AGENTS.md](https://learn.chatgpt.com/docs/agent-configuration/agents-md) | Run/session discovery, override order, root-to-CWD scope, byte budget, refresh, and diagnostics in `modes/context-files.md`. |
| [Build skills](https://learn.chatgpt.com/docs/build-skills) | Retain a prompt-specific trigger and canonical entrypoint; put new conditional detail in a discoverable reference and include it in the runtime manifest. A skill need not grow its entrypoint for every model update. |
| [Using Goals in Codex](https://developers.openai.com/cookbook/examples/codex/using_goals_in_codex) | Observable outcome, verification surface, iteration policy, and evidence-based completion; a drafted Goal does not activate one. |
| [Long-running work](https://learn.chatgpt.com/docs/long-running-work) | Separate desktop/CLI/IDE Goal activation from hosted Work continuation; preserve access and approval boundaries. |
| [Enterprise Prompting Guide](https://developers.openai.com/cookbook/examples/chatgpt/chatgpt_prompt_guide/chatgpt_prompt_guide) | Audience, decision use, source-grounded documents/emails/analysis, missing facts, and useful clarification. Examples do not override the user's question budget or force a persona/template. |
| [Harness-aware plugin evaluation](https://developers.openai.com/cookbook/examples/partners/harness_aware_plugin_evals/harness_aware_plugin_evals) | Separate deterministic, controlled model-loop, and actual-harness evidence; inspect traces and isolate reference answers. This is the joint Cookbook/deepsense.ai example, not a universal model benchmark. |
| [Evaluation best practices](https://developers.openai.com/api/docs/guides/evaluation-best-practices) | Representative cases, declared criteria, controlled comparisons, human calibration, and quality/cost/latency accounting. No dependency on the retiring hosted Evals platform was introduced. |
| [Function calling](https://developers.openai.com/api/docs/guides/function-calling) | Tool purpose, input/output contracts, applicability, deferred discovery, and argument/trace checks alongside prompt quality. |

Additional model-specific verification:
[ChatGPT model availability](https://learn.chatgpt.com/docs/models),
[GPT-6.1 Sol](https://developers.openai.com/api/docs/models/gpt-6.1-sol),
[GPT-6 Sol](https://developers.openai.com/api/docs/models/gpt-6-sol), and
[GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna).

- Nine model records retain distinct API, app/Work, and Codex bindings. New
  Sol/Luna app records explicitly exclude Chat. Access still depends on the
  account, client, and workspace; Sol 6.1 rollout prerequisites are recorded.
- Sol 6.1 API supports low through max with medium default, without none/minimal;
  its tool calls require Responses. Sol/Luna accept none, and their Chat
  Completions function calls require none. No API Ultra effort was inferred.
- Model-specific behavior observed for Astra was not automatically tagged as
  intrinsic behavior of Sol/Luna. Their shared prompt guidance is a starting
  point to evaluate on the chosen workload.
- Existing explicitly named older models remain reachable. The additional
  [Responses multi-agent beta guide](https://developers.openai.com/api/docs/guides/responses-multi-agent)
  now explicitly supports GPT-6.1 Sol as well as GPT-5.6, so its route and dated
  capability record were updated. This does not establish support for Astra,
  GPT-6 Sol, or GPT-6 Luna under that flag.
- Offline tests establish registry, loading, and source-contract consistency.
  They do not establish an improvement in live model output or authorize a real
  Claude/API runner.

Initial verification on 2026-10-15, before the remaining-provider refresh:
skill validation passed; registry tests 69/69,
loader tests 431/431, source contracts 15/15, decision mutations 16/16, binding
audit zero violations, and all 51 runtime files reachable. The strict offline
gate executed 29 checks: 26 passed and 3 failed. Those failures are the live-date
lint freshness check and its two dependent release/mutation controls. A
HEAD-snapshot comparison found 14 pre-existing stale records; the OpenAI beta
refresh resolved one, leaving 13 in other provider shards. No other current
registry errors remain. Temporary fixture builders were corrected to include
new manifest-declared files before they are staged. The real Claude runner and
live API evaluations were not used. Machine-readable results:
[OpenAI refresh verification](release-evidence/v1.53.0/openai-refresh.json).

### 2026-10-15 — remaining provider freshness and routing

Three native subagents worked concurrently with `gpt-6-luna`, effort `high`:
Anthropic (five stale records), Google (five), and Kimi/Stability/xAI (three).
High effort was selected for cross-page claim and compatibility checks. Each
worker owned separate shards and a source-evidence file; the parent integrated
routing and test changes. No real Claude/Codex CLI or paid API evaluation ran.

| Provider | Official evidence and resulting correction |
| --- | --- |
| Anthropic | [Opus 5](https://platform.claude.com/docs/en/models/opus-5/overview) is Active (legacy), with no exact sunset date. The [current lineup](https://platform.claude.com/docs/en/models/overview) and [Claude Code configuration](https://code.claude.com/docs/en/model-config) support adding Opus 5.5 for generic defaults. [Advisor](https://platform.claude.com/docs/en/agents-and-tools/tool-use/advisor-tool) must be at least as capable as its executor. [Managed Agents](https://platform.claude.com/docs/en/managed-agents/multiagent-orchestration) now documents dynamic workflows. |
| Google | [Gemini API Veo](https://ai.google.dev/gemini-api/docs/veo) and [pricing](https://ai.google.dev/gemini-api/docs/pricing) distinguish paid Preview IDs and feature limits. The separate [Vertex model tables](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/veo/3-1-generate) constrain the three `-001` models to `us-central1`; Lite remains Preview. Gemini API Lite lacks extension while Vertex Lite supports it. |
| Kimi | [Swarm help](https://www.kimi.com/en/help/agent/agent-swarm) identifies K3 as the current model and attributes the larger limits to K2.6; [the launch post](https://www.kimi.ai/blog/agent-swarm) preserves the smaller K2.5 history. [Membership](https://www.kimi.com/en/help/membership/membership-overview) confirms paid access. Conflicting plan names are not treated as verified equivalents. |
| Stability AI | The accessible [API reference](https://platform.stability.ai/docs/api-reference) documents SD3.0 deprecation and automatic SD3.5 rerouting without extra cost; the unavailable release-notes body was not used as fresh evidence. |
| xAI | [Multi-agent](https://docs.x.ai/developers/model-capabilities/text/multi-agent), its [model card](https://docs.x.ai/developers/models/grok-4.20-multi-agent-0309), [rate limits](https://docs.x.ai/developers/rate-limits), and [remote MCP](https://docs.x.ai/developers/tools/remote-mcp) preserve the distinction between supported hosted/MCP tools and unsupported client-side custom function calls. |

The 13 requested records were all rechecked. Two directly related GA Veo
records were also corrected from global to regional availability using the same
model tables. One Opus 5.5 API record was added to replace the now-legacy generic
default. Explicit Opus 5 targets remain selectable; their API legacy status is
not silently applied to the app binding. Veo has no implicit default until its
receiving deployment is resolved. Freshness windows and eligibility rules were
not relaxed. Existing test pins were updated to these documented facts, with
loader checks for explicit legacy selection and preserved regional restrictions.

The Opus 5.5 guide's performance observations were not treated as proof of the
skill's `self_verifying` reviewer-suppression behavior or its
`explicit_length_required` tag. Those tags were not inherited from Opus 5.

Detailed evidence: [Anthropic](release-evidence/v1.53.0/provider-refresh-anthropic.json),
[Google](release-evidence/v1.53.0/provider-refresh-google.json),
[Kimi/Stability/xAI](release-evidence/v1.53.0/provider-refresh-other-vendors.json),
and [initial baseline](release-evidence/v1.53.0/provider-refresh-baseline.json).

Final verification on 2026-10-15: all 13 requested stale records now carry a
source-backed check date of 2026-10-15. Registry validation reports 18 shards,
143 records, 79 routes, zero errors and zero warnings. The unchanged strict
safe-gate list executed all 29 checks: **29 passed, 0 failed, 0 skipped**, exit
code 0. Registry tests passed 69/69, loader tests 432/432, source contracts 15/15,
release tooling 8/8, and both mutation harnesses completed successfully. The
historical 26/29 result above is superseded by this final provider-refresh run.
The real Claude CLI and live evaluation runners remained disabled.

[Final verification](release-evidence/v1.53.0/provider-refresh-verification.json)
and [complete gate log](release-evidence/v1.53.0/provider-refresh-gate.log).

### 2026-10-15 — ChatGPT templates and native multi-agent contracts

The [Prompting guide](https://learn.chatgpt.com/docs/prompting) supports the
optional outcome/context/output/boundaries structure in the canonical template
and Template M. Non-code Work completion uses the requested artifact's content,
source coverage, calculations, and rendered/native inspection when relevant;
code-specific runnable checks and safety boundaries remain conditional.

The [Models page](https://learn.chatgpt.com/docs/models), specifically its
GPT-6.1 Sol and Max/Ultra sections, explicitly says Sol 6.1 supports Light through
Ultra subject to settings, while Luna supports up to Max and not Ultra. The
app/Codex records now carry a model-specific `app_modes.ultra_supported` boolean
and an access explanation. These fields describe client modes, not an API
`reasoning.effort` enum. They do not grant account access or execution authority.

The [Subagents guide](https://learn.chatgpt.com/docs/agent-configuration/subagents)
distinguishes Work's explicit-request/default and eligible Ultra proactive
behavior from local Codex's direct-request or applicable AGENTS.md/skill trigger.
The prior conversational wording that could suggest Sol 6.1 cannot proactively
delegate is corrected: Sol is a model, Ultra is a mode, and Codex delegation
also follows its applicable instructions. Luna lacking Ultra does not prohibit
explicit native delegation. Template P resolves the receiving runtime instead
of choosing between two universal spawn-policy sentences. Worker packets retain
scope, trust, evidence, stop propagation, and root integration. Parallel writes
require disjoint ownership; conflicting edits and integration stay serialized.

[Using GPT-6](https://developers.openai.com/api/docs/guides/latest-model)
supports explicit delegation calibration and proportionate verification. Its
prompt examples are based on observed Astra behavior and remain starting points
to evaluate for Sol/Luna. The [harness-aware evaluation example](https://developers.openai.com/cookbook/examples/partners/harness_aware_plugin_evals/harness_aware_plugin_evals)
supports keeping deterministic source-contract evidence separate from live
model-loop and target-client behavior. No live-model improvement is claimed.

The implementation uses three parallel `gpt-6-luna` workers at effort `high`:
template authoring, runtime/profile alignment, and regression tests. Root owns
source verification, model-specific facts, traceability, and final integration.
The [change plan](PLAN_chatgpt-multiagent-refresh_2026-10-15.md) maps stable
PMO-01..PMO-08 requirements to sources, files, checks, and final evidence.

Initial pre-P2 template/multi-agent verification: the unchanged strict safe gate executed
29/29 checks successfully, with no failures or skips (exit 0). Source contracts
passed 16/16, loader 432/432, registry 69/69, and all six new negative mutations
were rejected. The existing mutation harnesses and release tooling also passed.
All eight PMO requirements are mapped to their executed offline evidence in the
[verification JSON](release-evidence/v1.53.0/chatgpt-multiagent-verification.json).
The [full passing log](release-evidence/v1.53.0/chatgpt-multiagent-gate.log) has
SHA-256 `39aec23a672ba434e9ce4b1e334086099af475b98329c79286a60b49798e3be1`.
No real Claude or live API evaluation was run; this is an unreleased source
update, with live-model quality explicitly unmeasured.

### Sol 6.1 Codex Ultra effort correction — 2026-10-15

The official [Models](https://learn.chatgpt.com/docs/models) guide includes Ultra
for Sol 6.1, subject to settings; [Subagents](https://learn.chatgpt.com/docs/agent-configuration/subagents)
lists `ultra` under `model_reasoning_effort`. The Codex fact record therefore
includes `ultra` in `effort_levels`, independently of the API effort enum.
PMO-03-N3 rejects deletion of that value while the support flag remains true.
Registry and loader assertions failed before the data correction and passed
afterward; the [updated strict gate log](release-evidence/v1.53.0/chatgpt-multiagent-p2-gate.log)
records 29/29 with real-Claude execution blocked. The verification JSON now
contains seven negative cases, refreshed hashes and the preserved prior snapshot.

[Independent Astra/Max re-review](release-evidence/v1.53.0/chatgpt-multiagent-p2-astra-review.md)
confirmed P2 closed offline with no Important findings, independently reran
registry/loader tests and rejected the original fault through in-memory mutation.

## 2026-12-04 — full registry refresh, quote evidence (Unreleased)

Every production, preview and beta record of all 15 vendors was re-read against its cited
pages. Verbatim quotes are now stored per record and URL in `docs/registry-evidence/<vendor>.json`
and re-checked by `scripts/check-registry-sources.js` (see REFRESH_CHECKLIST, «Процесс refresh с v1.54.0»).
Sources were read through vendor MCP documentation servers where connected (OpenAI), otherwise
Firecrawl/WebFetch markdown; Anthropic pages through their `.md` twins.

### Moved documentation (sources repointed to the final URL)

- Google: `ai.google.dev/gemini-api/docs/*` → `aistudio.google.com/docs/*` (302).
- xAI: `docs.x.ai/...` → `docs.grok.com/...`; sources cite the `.md` twins.
- Anthropic: `models/fable-5-1/whats-new-fable-5-1` → `models/fable-5-1/overview`; Fable 5.1 facts
  now cite the per-model overview, the release notes and the Fable 5.2 migration guide.
- BytePlus ModelArk numeric ids (`1330310`, `1541523`, `1520757`, `1544106`) → `model-list`,
  `image-generation-api`, `create-video-generation-task-api`, `model-pricing`;
  Volcengine `82379/1330310` → `docs/ark/model-list`.
- Runway: `docs.dev.runwayml.com/api#…` → `/api/#…`; `api-details/api_changelog` → `/changelog/`.
- Stability: `platform.stability.ai/docs/api-reference` → `docs.stability.ai/api-reference/generate/stable-diffusion-35`
  (SD 3.0 family: `docs.stability.ai/release-notes`).
- Perplexity: `/docs/sonar/*` → `/docs/legacy/sonar/*`, `/docs/agent-api/migrate-from-sonar/overview`,
  `/docs/agent-api/quickstart.md`, `/docs/agent-api/effort` (was `/presets`).
- DeepSeek: `thinking_mode/` and `create-chat-completion/` (trailing slash).
- OpenAI: `api/docs/guides/latest-model` now covers GPT-6.2 only; earlier models' parameters cite
  their model pages, `guides/deployment-checklist`, `guides/reasoning` and `api/docs/changelog`.
  ChatGPT/Codex surfaces cite Help Center 20001275, 20001354 and 9624314 (Model Release Notes).

### Lifecycle changes recorded

- Legacy: Claude Fable 5.1 API, Claude Haiku 4.5; Perplexity Sonar ×4 (Sonar Chat Completions
  ended 2026-09-27, requests reformulated as Agent API); GPT-6 Sol app/Codex and GPT-5.6 Luna
  app/Codex (gone from learn.chatgpt.com/docs/models, still offered in Work/Codex).
- Deprecated: Gemini 3.7 Flash and 3.5 Flash (auto-routed to 3.8 / 3.6 Flash); Kimi K2.6, K2.7 Code,
  K2.7 Code Highspeed (closed to new users, deprecation "late December 2026"); gpt-image-2
  (shutdown 2027-02-10); GPT-5.6 Sol/Terra app and Codex (sunset 2026-12-23); o3 (2026-12-11).
- Retired: Veo 3.1 preview ×3 (2026-10-22); gpt-image-1.5, gpt-image-1-mini, chatgpt-image-latest
  (2026-12-01); o4-mini (2026-10-23); grok-imagine-image-quality (2026-11-02); glm-5-turbo
  (absent from `openapi.json`, pricing and llms.txt; no shutdown announced — judgement call).
- Value changes worth knowing: Omni model id `gemini-omni-1.2-flash`; Veo 3.1 GA retirement floor
  "May 4, 2027 or later"; Gemini 2.5 Flash Image shutdown 2027-03-15; GPT-5.6 Sol API price
  $5/$0.5 cached/$30; FLUX.2 flex safety tolerance 0–7; Gamma up to 100 cards; DeepSeek V4 Pro
  ignores `top_p` in thinking mode; GLM-5.2 effort values max…none; Kimi Code disabled thinking
  routes to K2.8 Preview; Mythos 5/5.1 open to verified organizations, not US-only/Glasswing-only.
- New record: `anthropic.claude-fable-5-2.api` (production; `claude-frontier` default).

### Routing stopgaps

`gemini`/`google`/`antigravity` default to Gemini 3.6 Flash (3.7 Flash deprecated, no 3.8/4 record
yet); `sonar` defaults to the Agent API; `gpt-image` has no default (gpt-image-2 deprecated, no
gpt-image-2.6 record yet).

### Recorded conflicts (both pages cited, not resolved)

- xAI Grok 4.5 effort: model card lists `low, medium, high, xhigh`; reasoning page says `xhigh` is
  treated as `high`. Registry keeps `low, medium, high`.
- Z.AI GLM-5.2 structured output: chat-completion reference limits `response_format` to GLM-5.4/5.3
  series; the Structured Output guide offers `json_object` for older models.

### Recorded gaps — models the registry does not have yet

- Anthropic: Claude Sonnet 5.5, Haiku 5.5, Sonnet 5, Mythos 5.2; a Fable 5.2 app record.
  Opus 4.5 deprecated (retirement 2027-01-22) and Sonnet 4.5 retired 2026-11-30 have no records.
- OpenAI: gpt-6.2-astra, gpt-6.2-sol (new Work/Codex default), gpt-6.1-terra,
  gpt-image-2.6-sunburst/-flare (API default image model), gpt-image-2.5-*.
- Google: gemini-3.8-flash; Gemini 4 (hydrogen, neon, carbon, argon → carbon, live);
  gemini-nano-banana-2.1 (recommended image model).
- xAI: grok-4.7 (flagship), grok-4.6, grok-imagine-image-2.0, grok-imagine-video-1.5-lite.
- Z.AI: glm-5.4 (flagship, API default), glm-5.3-flashx.
- Moonshot: kimi-k3.1-pro (+highspeed). Gamma: Gamma 5 agent API `POST /v1.0/agent/generations`.
- Media: FLUX 3 image/klein/video; Seedance 2.5 (+flash), Seedream 5.5, 5.0 pro/flash;
  Kling 4.0 (+flash), 3.0 turbo; Luma uni-1 / uni-1-max.

## New flagships wave — 2026-12-04

Plan and acceptance criteria: `docs/PLAN_new-flagships_2026-12-04.md`. Every new record has a
verbatim quote per cited source in `docs/registry-evidence/<vendor>.json`.

### Records added (39)

- Anthropic: Claude Sonnet 5.5, Haiku 5.5, Mythos 5.2 (API); Fable 5.2 (app).
- OpenAI: GPT-6.2 Astra and GPT-6.2 Sol (API, Work, Codex); GPT-6.1 Terra (API, Work, Codex);
  gpt-image-2.6-sunburst and -flare.
- Google: Gemini 3.8 Flash; Gemini 4 Hydrogen, Neon, Carbon; Nano Banana 2.1.
- xAI: Grok 4.7; Grok Imagine Image 2.0; Grok Imagine Video 1.5 Lite.
- Z.AI: GLM-5.4 (API and coding plan); GLM-5.3-FlashX.
- Moonshot: Kimi K3.1 Pro (+ highspeed). Gamma: Gamma 5 agent generations API.
- Media: FLUX 3 image / klein / video; Seedance 2.5 (+ flash); Seedream 5.5; Kling 4.0 (+ flash);
  Luma uni-1 / uni-1-max.

### Routing defaults moved (each backed by a vendor recommendation quote)

- `chatgpt work`, `codex` → GPT-6.2 Sol ("For most tasks in ChatGPT Work or Codex, start with
  GPT-6.2 Sol", learn.chatgpt.com/docs/model-selection). `chatgpt`/`chatgpt chat` stay on GPT-6
  Astra: GPT-6.2 Astra/Sol are Work-only.
- `openai-api`, `openai-reasoning` → GPT-6.2 Astra ("If you're not sure where to start, use
  GPT-6.2 Astra", api/docs/models; "Start with gpt-6.2-astra for most reasoning workloads",
  guides/reasoning).
- `gemini`, `google`, `antigravity` → Gemini 4 Hydrogen (antigravity: "the default model is
  Gemini 4 Hydrogen"); `antigravity` no longer offers Gemini 3.7 Flash / 3.1 Pro preview / 3 Pro.
- `nano banana` → Nano Banana 2.1; `grok`, `xai` → Grok 4.7; `kimi`, `moonshot` → Kimi K3.1 Pro;
  `glm`, `bigmodel`, `z.ai`, `zai`, `zhipu` → GLM-5.4 ("our latest flagship model GLM-5.4").

### Decisions and recorded conflicts

- OpenAI API starting model — two criteria, not a conflict (re-read via the OpenAI docs MCP
  2026-12-05). api/docs/models answers "no task known": "If you're not sure where to start, use
  GPT-6.2 Astra ... Choose GPT-6.2 Sol to balance intelligence and cost". guides/model-selection
  answers "typical workload, cost matters": "For most API workflows, start with GPT-6.2 Sol at
  medium reasoning effort. Choose GPT-6.2 Astra for demanding engineering or analysis"; its fit
  table ranks Astra first on every type of work. guides/reasoning: "Start with gpt-6.2-astra for
  most reasoning workloads". Rule applied: (1) a route default fires when only the surface is
  named and the task is unknown, which is the catalogue's case, so `openai-api` stays on Astra;
  (2) the narrower page wins for its own case, so `openai-reasoning` is Astra; (3) once the task
  is known, `recommended_for` tags (Sol everyday coding/agents, Astra demanding work, Terra
  visual, Luna high-volume) choose instead of the default; (4) two pages answering the same
  question differently leave the default unchanged and are recorded with both quotes.
- `gpt-image`: no default. The deprecations page names two successors ("gpt-image-2.6-sunburst or
  gpt-image-2.6-flare"); both are candidates.
- `openai-multi-agent` / `responses-multi-agent`: default stays GPT-6.1 Sol. The beta guide lists
  GPT-6.2 Astra/Sol as supported (now candidates) but recommends none.
- Gamma 5 agent API is `account_gated`, so it cannot be a default.
- New aliases (`sonnet`, `haiku`, `gpt-6.2`, `gpt-6.2-astra`, `gpt-6.2-sol`, `sol 6.2`,
  `gpt-6.1-terra`, `terra`, `gpt-image-2.6`, `gamma api`) shipped with v1.54.0 together with
  the binding-audit baseline `docs/release-evidence/v1.54.0/binding-audit.json` (89 routes).
- `zai-bigmodel.glm-5-3-flashx.api` has a T-14 exception for `architecture` and
  `platforms_supported` (published only for the open-weight Flash).

### Still missing

- Anthropic Sonnet 5, a Mythos 5.2 app record; OpenAI gpt-image-2.5-*; xAI grok-4.6; Seedream
  5.0 pro/flash; Kling 3.0 turbo.

## Nano Banana 3 — 2026-12-09 (v1.63.1)

Record `google.gemini-nano-banana-3.images-api`, read 2026-12-09 by Firecrawl scrape (maxAge 0) of
https://aistudio.google.com/docs/models/gemini-nano-banana-3, https://aistudio.google.com/docs/image-generation
and https://aistudio.google.com/docs/changelog (section "December 8, 2026"). Quotes in
`docs/registry-evidence/google.json`.

- `nano banana` → Nano Banana 3: "Use Nano Banana 3 for new projects." (image-generation guide). The
  earlier quote "Recommended for all new projects to use Nano Banana 2.1." is gone from that page.
  Nano Banana 2.1 stays a candidate: "gemini-nano-banana-2.1 remains available with no announced
  shutdown date." (changelog).
- Paid tier only ("no Free tier"); the seven new features (alpha, layers, segmentation, dense
  perception, upsampling, layered SVG, hard mask) need the `v1beta` API version.
- SynthID: the guide's general statement "All generated images include a SynthID watermark" covers
  it; the model page itself does not mention SynthID.

## Registry re-read for issue #153 — 2026-12-09 (v1.76.3)

13 records whose stored quotes the scheduled registry-sources run of 2026-12-09 did not find. Pages
read 2026-12-09 by Firecrawl scrape (maxAge 0); quotes in `docs/registry-evidence/`.

- FLUX.2 [flex], [klein] 4B, FLUX 3, FLUX 3 Klein (docs.bfl.ml API pages): `safety_tolerance` is
  now 0–6 ("Harm moderation tolerance from 0 to 6, with 0 the strictest."); without an approved
  organization moderation policy the maximum is 5 (FLUX.2) or 4 (FLUX 3). Claim changed:
  `flux-2-flex` `safety_tolerance_range` [0, 7] → [0, 6].
- Kimi Code (https://www.kimi.com/code/docs/en/kimi-code/models.html): "K3 and K3 256K (`k3`,
  `k3-256k`) will be retired from the Kimi Code Plan on 2026-12-18 at 20:00 (UTC+8)." Record
  `model_id` k3 → k3.1-pro; the two retiring ids are removed now (owner, 2026-12-09).
- Nano Banana 2.1: the guide's ratio table opens on the Nano Banana 3 tab; the 2.1 tab is in the
  markdown twin https://aistudio.google.com/docs/image-generation.md, now the source of
  `claims.aspect_ratios`.
- Gamma app: https://gamma.app/products/presentations still carries the old quotes (Firecrawl), but
  the CI browser cannot load it (also noted for #39); replaced by
  https://help.gamma.app/en/articles/18343586-what-is-gamma-and-how-do-i-get-started.
- Seedance 2.0 / 2.5 (docs.byteplus.com create-video-generation-task-api): names now hyphenated
  ("Dreamina-Seedance-2.0 series", "Seedance-2.5-flash"); values unchanged. Gemini 3 Pro Image:
  "Nano Banana image models generate 1K images by default and support 2K and 4K output."

## GPT-6.3 Astra — 2026-12-11 (v1.79.0)

Records `openai.gpt-6-3-astra.api`, `.app`, `.codex`. Pages read 2026-12-11 through the OpenAI docs
MCP and Firecrawl (maxAge 0); quotes in `docs/registry-evidence/openai.json`.

- API: https://developers.openai.com/api/docs/models/gpt-6.3-astra (1,050,000 context, 128,000
  output, effort `low`…`max`, no Pro mode, no Ultrafast), guides/latest-model, guides/persistent-reasoning
  (beta: no fixed effort together with persistent reasoning; not with Conversations, `truncation` or
  multi-agent), guides/reasoning. `preferred_api: responses` rests on the 6.3-only features
  (persistent reasoning, audio and video input) being documented for the Responses API; the guide
  itself does not say "prefer Responses".
- Work and Codex: learn.chatgpt.com/docs/models, /docs/model-selection, /docs/pricing,
  /docs/whats-new/gpt-63-astra; help.openai.com 20001354 ("To select GPT-6.3 Astra, use Work or
  Codex.") and 20001275 (Work on web, mobile and desktop). Chat does not offer GPT-6.3 Astra.
- Routing: `openai-api`, `openai-reasoning` → GPT-6.3 Astra ("If you're not sure where to start, use
  GPT-6.3 Astra", api/docs/models; "Start with `gpt-6.3-astra` for most reasoning workloads",
  guides/reasoning). `chatgpt work` and `codex` stay on GPT-6.2 Sol (learn model-selection). New
  aliases `gpt-6.3`, `gpt-6.3-astra` (api, app, codex). `chatgpt`/`chatgpt chat` unchanged.
- The release moved quotes of 18 older OpenAI records: the GPT-6.2 Astra guide now lives at
  guides/latest-model/gpt-6.2-astra; GPT-6.2 Sol gained a Chat version; Work's starting model on
  Plus/Pro can be GPT-6.3 Astra; `/persistent` and `/goal` start Persistent mode; subagent roles
  list GPT-6.3 Astra.

## Claude Opus 5.5 and Sonnet 5.5 in the Claude apps — 2026-12-13

Records `anthropic.claude-opus-5-5.app`, `anthropic.claude-sonnet-5-5.app` (claude.ai, Claude Code,
Cowork). Pages read 2026-12-13 with curl (`direct`); quotes in `docs/registry-evidence/anthropic.json`.

- Release and GA: claude.com/changelog/claude-opus-5-5 (Sep 22, 2026; products Claude, Claude Platform,
  Claude Code), claude.com/changelog/claude-sonnet-5-5 (Sep 28, 2026; Claude, Claude Code, Claude
  Platform), and the announcements anthropic.com/claude-opus-5-5, anthropic.com/claude-sonnet-5-5.
- Surfaces: support 16049681 and 17161993 ("everywhere you can use" each model: web, Mobile, Desktop,
  Cowork, Code); support 8606394 (1M context in chat, Claude Code and Cowork on paid plans); support
  11940350 (Claude Code model IDs). Effort and thinking in the app: support 8664678.
- Not asserted: the claude.ai default effort for either model (support 8664678 says only that each
  model's recommended level is marked "Default"). Claude Code's `medium` default (code.claude.com
  model-config) and Sonnet's "In Claude Code and our apps, the default effort is set to Medium"
  (announcement) are not app claims: the app surface needs an `official_support` source. Sonnet 5.5
  on the Free plan: claude.com/pricing has only the family row "Sonnet" (Free: Yes) and names no
  version, so the Sonnet record carries no `eligibility`; its 1M context window comes from support
  8606394, which is about paid plans only. The Opus `eligibility` rests on the family row "Opus"
  (Free: No) together with 8606394, which lists the paid plans for Opus 5.5.
- Inferred, not quoted per model: Sonnet 5.5 `effort_levels` in the chat app (8664678 names Sonnet
  5.5 among models with the effort selector and says xhigh is on "Opus 4.7 and newer models"; the
  five levels per model are listed only in code.claude.com model-config). Its `thinking_mode` leaves
  out "the toggle does not appear": the page ties that to always-on thinking, which it names only for
  Fable 5.2, Opus 5.5 and Fable 5.1.

## registry-sources CI job — root-cause fix (2026-12-04)

The refresh PR step gated on the full `validate-registry.js`, which fails whenever any record is
stale or past its sunset date. Those are calendar facts, true on exactly the days the job exists
for, so confirmed records were never published and the issue step (no `if: always()`) never ran.
Fix: the validator classifies findings as calendar (`stale`, `sunset_passed`, `expiring`) or
integrity; `--integrity-only` gates the PR; `scripts/registry-attention.js` builds one issue from
quote failures and calendar findings and runs with `if: always()`. Tests:
`scripts/test-registry-attention.js`.

## Presentations — `references/presentations.md` (v1.58.0, 2026-12-07)

Sources behind the `[doc]`, `[research]`, `[practice]`, and `[heuristic]` tags in the presentations reference;
`[design]` marks this skill's own decision.
Collected for the presentation-prompts research (2026-12-07); maintainer documentation only.
The reference is a frame in v1.58.0: Questions, Charts, and Data grounding are stubs, and Adapters
covers only the Gamma 5 API; their rules and sources arrive with later releases.
Questions has since been filled; all its rules are `[design]` and need no source here (K7).

Check layers (spec 0002, AC-10): **A** — regex assertions over the prompt text (golden, form tier);
**B** — binary judge rubric (meaning tier, live run); **Layout defaults** — values the prompt passes
to the layout, not checked by rendering the deck.

**Tool behaviour — claim → quote** (spec 0003:72, issue #54; checked offline by PRS-18 in
`scripts/test-contracts.js`)

One row per `[doc]` claim of the reference (several rows when a claim needs several quotes).
**Claim** — a verbatim fragment of the rule line, then its section in parentheses. **Evidence** —
the record id and URL under which the quote is stored in `docs/registry-evidence/<vendor>.json`
(`records`, or `reference` for a tool without a registry record). **Quote** — that stored quote,
verbatim (compared after `normalize` of `scripts/check-registry-sources.js`; escape `|` as `\|`).
**Retrieved** — `YYYY-MM-DD, how` (fetched page, markdown twin, OpenAPI spec). Every code literal and
number of a `[doc]` line must be in its bound quotes; a URL without a stored quote is not a source.
A rule that names a tool with a status other than `[doc]` needs a row with Evidence
`skill decision, claims nothing about tool behaviour` (Quote and Retrieved: `—`). A row whose claim
is gone from the reference fails. Whether a quote supports the claim in meaning is review only.

| Claim (section) | Evidence (record id, URL) | Quote | Retrieved (date, how) |
|---|---|---|---|
| Gamma 5 API \| `numCards` as a soft target (Adapters) | gamma.gamma-5-agent.generate-api, https://developers.gamma.app/agent-gamma-5/create-agent-generation | Start a Gamma 5 agent generation from a `prompt`. This is the recommended endpoint for new presentations, documents, and social posts | 2026-12-07, Gamma Docs MCP getPage (API reference page with its OpenAPI spec), cross-checked by Firecrawl scrape (maxAge 0) |
| Gamma 5 API \| `numCards` as a soft target (Adapters) | gamma.gamma-5-agent.generate-api, https://developers.gamma.app/agent-gamma-5/create-agent-generation | it is a soft target: the agent may deviate by a card or two | 2026-12-07, Gamma Docs MCP getPage (API reference page with its OpenAPI spec), cross-checked by Firecrawl scrape (maxAge 0) |
| `numCards` as a soft target (the agent may deviate by a card or two (Adapters) | gamma.gamma-5-agent.generate-api, https://developers.gamma.app/agent-gamma-5/create-agent-generation | it is a soft target: the agent may deviate by a card or two | 2026-12-07, Gamma Docs MCP getPage (API reference page with its OpenAPI spec), cross-checked by Firecrawl scrape (maxAge 0) |
| above the plan maximum the request fails with 400 (Adapters) | gamma.gamma-5-agent.generate-api, https://developers.gamma.app/agent-gamma-5/create-agent-generation | `numCards` is a soft target capped at your plan's maximum (10 on Free, 100 on paid plans); a higher value returns `400` | 2026-12-07, Gamma Docs MCP getPage (API reference page with its OpenAPI spec), cross-checked by Firecrawl scrape (maxAge 0) |
| `format`, `themeId` or `templateId` (Adapters) | gamma.gamma-5-agent.generate-api, https://developers.gamma.app/agent-gamma-5/create-agent-generation | Output format. Defaults to "presentation" when omitted. | 2026-12-07, Gamma Docs MCP getPage (API reference page with its OpenAPI spec), cross-checked by Firecrawl scrape (maxAge 0) |
| `themeId` or `templateId` (never both: the pair fails with 400) (Adapters) | gamma.gamma-5-agent.generate-api, https://developers.gamma.app/agent-gamma-5/create-agent-generation | Do not send `themeId` with `templateId` | 2026-12-07, Gamma Docs MCP getPage (API reference page with its OpenAPI spec), cross-checked by Firecrawl scrape (maxAge 0) |
| `themeId` or `templateId` (never both: the pair fails with 400) (Adapters) | gamma.gamma-5-agent.generate-api, https://developers.gamma.app/agent-gamma-5/create-agent-generation | the request fails with `400` | 2026-12-07, Gamma Docs MCP getPage (API reference page with its OpenAPI spec), cross-checked by Firecrawl scrape (maxAge 0) |
| `quality`, `sourceUrls`, `files`, `exportAs` (Adapters) | gamma.gamma-5-agent.generate-api, https://developers.gamma.app/agent-gamma-5/create-agent-generation | quality string · enum | 2026-12-08, Firecrawl scrape (maxAge 0) of the rendered page; re-read for issue #39: the OpenAPI JSON fragments are not visible text |
| `quality`, `sourceUrls`, `files`, `exportAs` (Adapters) | gamma.gamma-5-agent.generate-api, https://developers.gamma.app/agent-gamma-5/create-agent-generation | Quality preset: "lite", "standard", or "max" | 2026-12-07, Gamma Docs MCP getPage (API reference page with its OpenAPI spec), cross-checked by Firecrawl scrape (maxAge 0) |
| `quality`, `sourceUrls`, `files`, `exportAs` (Adapters) | gamma.gamma-5-agent.generate-api, https://developers.gamma.app/agent-gamma-5/create-agent-generation | sourceUrls string · uri[] · max: 10 | 2026-12-08, Firecrawl scrape (maxAge 0) of the rendered page; re-read for issue #39: the OpenAPI JSON fragments are not visible text |
| `quality`, `sourceUrls`, `files`, `exportAs` (Adapters) | gamma.gamma-5-agent.generate-api, https://developers.gamma.app/agent-gamma-5/create-agent-generation | files object · AgentGenerationFile[] · max: 50 | 2026-12-08, Firecrawl scrape (maxAge 0) of the rendered page; re-read for issue #39: the OpenAPI JSON fragments are not visible text |
| `quality`, `sourceUrls`, `files`, `exportAs` (Adapters) | gamma.gamma-5-agent.generate-api, https://developers.gamma.app/agent-gamma-5/create-agent-generation | exportAs string · enum | 2026-12-08, Firecrawl scrape (maxAge 0) of the rendered page; re-read for issue #39: the OpenAPI JSON fragments are not visible text |
| the brief in `prompt` (Adapters) | gamma.gamma-5-agent.generate-api, https://developers.gamma.app/agent-gamma-5/create-agent-generation | The brief: what to generate. The only required field. | 2026-12-07, Gamma Docs MCP getPage (API reference page with its OpenAPI spec), cross-checked by Firecrawl scrape (maxAge 0) |
| `additionalInstructions`, which is guidance, not a validated constraint (Adapters) | gamma.gamma-5-agent.generate-api, https://developers.gamma.app/agent-gamma-5/create-agent-generation | additionalInstructions string · max: 5000 | 2026-12-08, Firecrawl scrape (maxAge 0) of the rendered page; re-read for issue #39: the OpenAPI JSON fragments are not visible text |
| `additionalInstructions`, which is guidance, not a validated constraint (Adapters) | gamma.gamma-5-agent.generate-api, https://developers.gamma.app/agent-gamma-5/create-agent-generation | Treated as guidance the agent aims to follow, not a constraint the output is validated against. | 2026-12-07, Gamma Docs MCP getPage (API reference page with its OpenAPI spec), cross-checked by Firecrawl scrape (maxAge 0) |
| Slide-by-slide when the text marks its slides with `---` (Adapters) | gamma.gamma-app.app, https://help.gamma.app/en/articles/11016396-what-are-slides-in-gamma-and-how-do-they-work | Slide-by-slide starts a new slide only where you put a --- line, so each block of content (and any image instruction in it) stays on its own slide. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| keep my wording, one slide per section (Adapters) | gamma.gamma-app.app, https://help.gamma.app/en/articles/11047840-how-can-i-import-slides-or-content-into-gamma | To control how your text is handled, say what you want in your prompt when you add your content. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| keep my wording, one slide per section (Adapters) | gamma.gamma-app.app, https://help.gamma.app/en/articles/11047840-how-can-i-import-slides-or-content-into-gamma | Keep my text exactly as written. Don't add, remove, or reword anything. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| keep my wording, one slide per section (Adapters) | gamma.gamma-app.app, https://help.gamma.app/en/articles/11016396-what-are-slides-in-gamma-and-how-do-they-work | Slide-by-slide starts a new slide only where you put a --- line, so each block of content (and any image instruction in it) stays on its own slide. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| with `---` between sections (Adapters) | gamma.gamma-app.app, https://help.gamma.app/en/articles/11016396-what-are-slides-in-gamma-and-how-do-they-work | Slide-by-slide starts a new slide only where you put a --- line, so each block of content (and any image instruction in it) stays on its own slide. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| the default generator takes text handling from the prompt (Adapters) | gamma.gamma-app.app, https://help.gamma.app/en/articles/11047840-how-can-i-import-slides-or-content-into-gamma | To control how your text is handled, say what you want in your prompt when you add your content. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| the default generator takes text handling from the prompt (Adapters) | gamma.gamma-app.app, https://help.gamma.app/en/articles/11047840-how-can-i-import-slides-or-content-into-gamma | Click Use classic generator on your Gamma dashboard. After you paste in text or import a file, these options appear on the outline page before you click Generate: | 2026-12-09, Firecrawl scrape (maxAge 0) |
| targeted edits in Edit with Agent (the agent fixes just that, without reworking the rest) (Adapters) | gamma.gamma-app.app, https://help.gamma.app/en/articles/8033284-how-do-i-edit-my-content-with-ai | Click Edit with Agent on the left edge of a slide to edit that slide. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| targeted edits in Edit with Agent (the agent fixes just that, without reworking the rest) (Adapters) | gamma.gamma-app.app, https://help.gamma.app/en/articles/8033284-how-do-i-edit-my-content-with-ai | Ask for a small change and the AI fixes just that, without reworking the rest of your gamma. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| restyle by request, not a new generation (Adapters) | gamma.gamma-app.app, https://help.gamma.app/en/articles/8033284-how-do-i-edit-my-content-with-ai | Restyle instantly: Transform your entire gamma's look with a simple request. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| restyle by request, not a new generation (Adapters) | gamma.gamma-app.app, https://help.gamma.app/en/articles/8033284-how-do-i-edit-my-content-with-ai | Change the theme of the presentation with a simple request. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| restyle by request, not a new generation (Adapters) | gamma.gamma-app.app, https://help.gamma.app/en/articles/8033284-how-do-i-edit-my-content-with-ai | Ask for a small change and the AI fixes just that, without reworking the rest of your gamma. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| the organization's template, opened first (Copilot keeps its theme and layouts) (Adapters) | presentations.copilot-in-powerpoint, https://support.microsoft.com/en-us/powerpoint/copilot/create-a-new-presentation-with-copilot-in-powerpoint | Starting with a template will let Copilot know that you'd like to retain the presentation's theme and design. Copilot will use existing layouts to build a presentation for you. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| the organization's template, opened first (Copilot keeps its theme and layouts) (Adapters) | presentations.copilot-in-powerpoint, https://support.microsoft.com/en-us/powerpoint/copilot/keep-your-presentation-on-brand-with-copilot | Will Copilot follow the template if I open it first? Yes. | 2026-12-09, Firecrawl scrape (maxAge 0); the FAQ question and its answer "Yes." are adjacent lines of the page |
| the organization's template, opened first (Copilot keeps its theme and layouts) (Adapters) | presentations.copilot-in-powerpoint, https://support.microsoft.com/en-us/powerpoint/copilot/keep-your-presentation-on-brand-with-copilot | Copilot primarily uses your sample slides, and secondarily your template’s structure and layouts to understand how your organization communicates visually. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| the Brand Kit in Select brand (Adapters) | presentations.copilot-in-powerpoint, https://support.microsoft.com/en-us/powerpoint/copilot/create-a-new-presentation-with-copilot-in-powerpoint | If your organization requires a Brand Kit, in Select brand, choose the Brand Kit you want Copilot to use for the presentation. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| the brief (many languages are supported; quality is highest in English) (Adapters) | presentations.copilot-in-powerpoint, https://support.microsoft.com/en-us/powerpoint/copilot/create-a-new-presentation-with-copilot-in-powerpoint | In the prompt box, describe the presentation you want Copilot to create. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| the brief (many languages are supported; quality is highest in English) (Adapters) | presentations.copilot-in-powerpoint, https://support.microsoft.com/en-us/powerpoint/frequently-asked-questions-about-copilot-in-powerpoint | Many languages are supported in Copilot scenarios. The quality is expected to be highest in English, while in other languages, the quality is expected to be improved over time. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| answers to Copilot's clarifying questions (audience, length, template, imagery), or skip them and let Copilot decide (Adapters) | presentations.copilot-in-powerpoint, https://support.microsoft.com/en-us/powerpoint/copilot/create-a-new-presentation-with-copilot-in-powerpoint | Copilot may ask clarifying questions, such as who the audience is, how long the deck should be, which template or design direction to use, and what kind of imagery to include. Answer the questions or skip them and let Copilot decide. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| a Word file as the source (Word or PDF with a Microsoft Copilot license), one file at a time (Adapters) | presentations.copilot-in-powerpoint, https://support.microsoft.com/en-us/powerpoint/frequently-asked-questions-about-copilot-in-powerpoint | Generate a presentation based on the content of an existing Word document, with support for one file at a time. If you're licensed with Microsoft Copilot, you can choose from Word or PDF—and encrypted documents are included as well. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| an existing deck as the style reference (uploaded to match a presentation style) (Adapters) | presentations.gemini-in-slides, https://support.google.com/docs/answer/17111393?hl=en | Optional: To upload an existing deck to match a presentation style: | 2026-12-09, Firecrawl scrape (maxAge 0) |
| new slides follow the current theme (Adapters) | presentations.gemini-in-slides, https://support.google.com/docs/answer/14355071?hl=en | Tip: New slides will be generated using your current theme. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| generating a deck or slides from a prompt is desktop- and English-only (Adapters) | google.gemini-in-slides.app, https://support.google.com/docs/answer/17111393?hl=en | This feature is currently available on desktop and in English only. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| generating a deck or slides from a prompt is desktop- and English-only (Adapters) | google.gemini-in-slides.app, https://support.google.com/docs/answer/16961475?hl=en | This feature is currently available on desktop and in English only. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| source files named with @ in the prompt (`@ProjectNotes`) (Adapters) | presentations.gemini-in-slides, https://support.google.com/docs/answer/16961475?hl=en | You can ask Gemini to use specific files to write, edit, or refine content. For example: "Create a summary slide based on @ProjectNotes." | 2026-12-09, Firecrawl scrape (maxAge 0) |
| slide numbers for edits to existing slides (Adapters) | presentations.gemini-in-slides, https://support.google.com/docs/answer/16961475?hl=en | You can directly edit or improve one or multiple slides design or content with a prompt in Google Slides. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| slide numbers for edits to existing slides (Adapters) | presentations.gemini-in-slides, https://support.google.com/docs/answer/16961475?hl=en | Change bullet points across slides 2 and 4 into concise summaries. | 2026-12-09, Firecrawl scrape (maxAge 0), checked by the reviewer |
| slide numbers for edits to existing slides (Adapters) | google.gemini-in-slides.app, https://support.google.com/docs/answer/16961475?hl=en | You can create a new slide or multiple slides simultaneously in an existing presentation. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| Gemini in Slides: the English brief asks to keep Russian names and terms as written (Adapters) | skill decision, claims nothing about tool behaviour | — | — |
| Tools without their own adapter (Canva, Beautiful.ai, Pitch and others) get the generic brief (Adapters) | skill decision, claims nothing about tool behaviour | — | — |
| ChatGPT Slides, created in Space (Create > Slide) (Adapters) | presentations.chatgpt, https://help.openai.com/en/articles/20001605-creating-and-collaborating-on-slides-in-chatgpt | In Space, select Create > Slide. Start with a blank slide or choose a template. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| example deck shared to guide the style and layout (Adapters) | presentations.chatgpt, https://help.openai.com/en/articles/20001605-creating-and-collaborating-on-slides-in-chatgpt | Share an example deck with ChatGPT to guide the style and layout. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| a .pptx file when prompted directly (Adapters) | presentations.chatgpt, https://help.openai.com/en/articles/20001605-creating-and-collaborating-on-slides-in-chatgpt | If prompted directly, ChatGPT will provide a PowerPoint or Google Slides presentation. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| a .pptx file when prompted directly (Adapters) | presentations.chatgpt, https://help.openai.com/en/articles/20001605-creating-and-collaborating-on-slides-in-chatgpt | PowerPoint, to continue editing a .pptx file. | 2026-12-09, Firecrawl scrape (maxAge 0); the export list item of the page |
| generate custom images (Adapters) | presentations.chatgpt, https://help.openai.com/en/articles/6825453-chatgpt-release-notes | Generate custom images or add your own. | 2026-12-09, Firecrawl scrape (maxAge 0); release notes of October 16, 2026, not in the Slides help article |
| spreadsheets (XLSX, XLS, CSV) (Adapters) | presentations.chatgpt, https://help.openai.com/en/articles/8555545-file-uploads-faq | XLSX, XLS, CSV, TSV, OpenDocument Spreadsheet (.ods) | 2026-12-09, Firecrawl scrape (maxAge 0); the Spreadsheets row of the formats table |
| Code execution and file creation on (called Create and edit files in the updated Settings layout): Settings > Capabilities (Adapters) | presentations.claude, https://support.claude.com/en/articles/12111783-create-and-edit-files-with-claude | Free, Pro, Max, and Ultra plans: Enable file creation from Settings > Capabilities by toggling Code execution and file creation (called Create and edit files in the updated Settings layout) on. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| Organization settings > Capabilities (Adapters) | presentations.claude, https://support.claude.com/en/articles/12111783-create-and-edit-files-with-claude | Owners can adjust this in Organization settings > Capabilities using the Code execution and file creation toggle. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| on Team and Enterprise, Organization settings > Capabilities (Adapters) | presentations.claude, https://support.claude.com/en/articles/17153992-what-are-artifacts-and-how-do-i-use-them | Turn it on in Settings > Capabilities (Free, Pro, Max, Ultra) or Organization settings > Capabilities (Team, Enterprise). | 2026-12-09, Firecrawl scrape (maxAge 0) |
| the Slides artifact (Adapters) | presentations.claude, https://support.claude.com/en/articles/17153992-what-are-artifacts-and-how-do-i-use-them | The Docs, Slides, and Design templates are available on all plans and are on by default. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| the Slides artifact (Adapters) | presentations.claude, https://support.claude.com/en/articles/17153992-what-are-artifacts-and-how-do-i-use-them | Claude needs Cloud code execution and file creation (called Create and edit files in the updated Settings layout) only to create or edit artifacts in chat. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| export to PowerPoint or PDF (Adapters) | presentations.claude, https://support.claude.com/en/articles/17153992-what-are-artifacts-and-how-do-i-use-them | Edit any slide directly, present without leaving Claude, and export to PowerPoint or PDF. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| a .pptx file (Adapters) | presentations.claude, https://support.claude.com/en/articles/12111783-create-and-edit-files-with-claude | Claude can create Excel spreadsheets (.xlsx), PowerPoint presentations (.pptx), Word documents (.docx), and PDF files. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| an uploaded CSV file (Adapters) | presentations.claude, https://support.claude.com/en/articles/12111783-create-and-edit-files-with-claude | You can also upload CSV, TSV, and other files for data analysis and visualization. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| an XLSX file only with code execution and file creation on (Adapters) | presentations.claude, https://support.claude.com/en/articles/8241126-upload-files-to-claude | You must enable code execution and file creation in your account to upload XLSX files. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| file upload and text extraction (Adapters) | presentations.deepseek-chat, https://api-docs.deepseek.com/news/news250115 | File upload & text extraction | 2026-12-09, Firecrawl scrape (maxAge 0); the DeepSeek app announcement (the chat lists no file types) |
| ChatGPT: when the request does not name the surface, the skill asks one surface chooser (ChatGPT Slides or a .pptx file); with `no questions` it writes `Assumed surface: ChatGPT Slides (Space)` and puts one neutral fallback line in the prompt: "If an editable slide deck is not available, create a downloadable .pptx file instead." (Adapters) | skill decision, claims nothing about tool behaviour | — | — |
| ChatGPT: the prompt asks for speaker notes as a wish, not as a promised result (Adapters) | skill decision, claims nothing about tool behaviour | — | — |
| ChatGPT Work: a deck prompt for Work also follows `agentic.md` (Adapters) | skill decision, claims nothing about tool behaviour | — | — |
| ChatGPT: research for the deck goes in a separate prompt before the deck prompt (split mode) (Adapters) | skill decision, claims nothing about tool behaviour | — | — |
| ChatGPT: the prompt ends with a final block that lists the assumptions, the missing data and the sources it could not open (Adapters) | skill decision, claims nothing about tool behaviour | — | — |
| Claude: the prompt names exactly one output form, the Slides artifact or a .pptx file (Adapters) | skill decision, claims nothing about tool behaviour | — | — |
| Claude: the prompt asks Claude to check the rendered slides (no overflow, overlap or text outside the slide) before handing them over (Adapters) | skill decision, claims nothing about tool behaviour | — | — |
| DeepSeek chat and other text LLMs: the prompt names one output format (an outline, Markdown, HTML or Marp) and never presents one format as another (Adapters) | skill decision, claims nothing about tool behaviour | — | — |
| DeepSeek chat and other text LLMs: the prompt promises no .pptx file and no generated images; visuals are described in words with a `[placeholder]` (Adapters) | skill decision, claims nothing about tool behaviour | — | — |
| DeepSeek chat: the data goes into the prompt as a verbatim table by default; an attached file is the second option (Adapters) | skill decision, claims nothing about tool behaviour | — | — |
| DeepSeek Harness is an unknown tool: the prompt gets the existing `Capability fingerprint:`, not an adapter of its own (Adapters) | skill decision, claims nothing about tool behaviour | — | — |
| Claude, DeepSeek chat and other text LLMs: the prompt carries a layout block with the values of Layout defaults: at most 2 typefaces, text sizes, margins, one palette with one accent, and labels with units on every chart (Adapters) | skill decision, claims nothing about tool behaviour | — | — |
| Gamma app: recommend Express mode (Questions) | skill decision, claims nothing about tool behaviour | — | — |
| Gamma named without saying the deck is built by code (Questions) | skill decision, claims nothing about tool behaviour | — | — |
| `textMode: preserve` is written only when the user named the Gamma Classic API (`/v1.0/generations`) (Data grounding) | skill decision, claims nothing about tool behaviour | — | — |
| The Gamma app can read the data of an .xlsx or .csv file attached in the prompt box (Data grounding) | gamma.gamma-app.app, https://help.gamma.app/en/articles/11047840-how-can-i-import-slides-or-content-into-gamma | Excel (.xlsx) and CSV files: attach them in the prompt box, and Gamma can use the data in your gamma. | 2026-12-09, Firecrawl scrape (maxAge 0) |
| The Gamma app can read the data of an .xlsx or .csv file attached in the prompt box (Data grounding) | gamma.gamma-app.app, https://help.gamma.app/en/articles/11047840-how-can-i-import-slides-or-content-into-gamma | Yes. Attach your .xlsx or .csv file in the prompt box or agent chat, and Gamma can read the data to build your gamma. | 2026-12-09, Firecrawl scrape (maxAge 0) |

**Method rules**

| Rule (section) | Status | Layer | Source |
|---|---|---|---|
| Slide titles are full-sentence claims (Narratives) | research | B (B7) | Garner, Alley et al., ASEE 2011: https://peer.asee.org/assertion-evidence-slides-appear-to-lead-to-better-comprehension-and-recall-of-more-complex-concepts.pdf |
| Key message: one sentence with position and stake (Narratives) | practice | A (A1), B (B1) | Knaflic, Big Idea: https://www.storytellingwithdata.com/blog/2014/02/whats-big-idea |
| Decision deck: answer, arguments, risks, ask (Narratives) | practice | B (B2) | Minto: https://www.monash.edu/student-academic-success/excel-at-writing/how-to-write/business-paper-using-the-minto-approach |
| Investor pitch, about 10 slides (Narratives) | practice | B (B2) | Kawasaki 10/20/30: https://guykawasaki.com/the-only-10-slides-you-need-in-your-pitch/ |
| Sales deck: problem, solution, proof, offer, next step (Narratives) | practice | B (B2) | Beautiful.ai, Creating a presentation with AI: https://support.beautiful.ai/hc/en-us/articles/12885226948109-Creating-a-presentation-with-AI; AI presentation prompts guide: https://www.beautiful.ai/blog/the-ultimate-guide-to-ai-presentation-prompts-how-to-get-better-slides-from-an-ai-presentation-maker |
| Training deck: one idea per block (Narratives) | research | B (B2) | Mayer (2023), segmenting: https://www.unh.edu/teaching-learning-resource-hub/sites/default/files/media/2023-06/itow-research-based-principles-for-designing-multimedia-instruction-mayer.pdf |
| Research results: one slide per claim with evidence (Narratives) | research | B (B2) | assertion–evidence, Garner, Alley et al. 2011 (above) |
| Status report and strategy structures (Narratives) | heuristic | B (B2) | this skill's working default |
| Pick the chart from the message; message → chart table (Charts) | practice | B (B3) | FT Visual Vocabulary: https://github.com/Financial-Times/chart-doctor/blob/main/visual-vocabulary/README.md |
| Process, stages, schedule: a diagram, not a chart (Charts) | heuristic | B (B3) | this skill's working default |
| Chart capacity: about 6–8 categories (Charts) | heuristic | B (B3) | lieflat-charts (principles only, text not copied): https://github.com/larashero3-dotcom/lieflat-charts/blob/main/SKILL.md |
| Line chart capacity: 4–5 lines (Charts) | heuristic | B (B3) | this skill's working default, after the presentations research, message → chart table, Change over time: more than 4–5 lines — split or highlight one |
| One chart per conclusion; no chart on a slide without numbers (Charts) | heuristic | B (B4) | lieflat-charts (above) |
| Each chart under its claim, with its data source (Charts) | research | B (B3) | UniPPTBench (2026), Figure-Claim Alignment and Chart Translation Fidelity: https://arxiv.org/html/2605.17356 |
| Several sources make one storyline (Charts) | research | B (B6) | UniPPTBench (2026), multi-source mode (above) |
| Layout stays out of the slide text (Charts) | practice | B (B9) | presenton, outline prompt: https://github.com/presenton/presenton/blob/main/servers/fastapi/utils/llm_calls/generate_presentation_outlines.py |
| Density follows how the deck is shown; redundancy effect limits (Density) | research | A (A5), B (B5) | Mayer (2023), above |
| Read-without-presenter deck is a slidedoc (Density) | practice | A (A5), B (B5) | Duarte, Slidedocs: https://www.duarte.com/resources/guides-tools/how-to-improve-dense-slides-with-slidedocs/ |
| Numeric density limits per profile (Density) | heuristic | A (A5) | this skill's working default |
| No overflow or overlap; 0.5 in edge margin (Layout defaults, hard) | practice | Layout defaults | OPF validate: https://www.openpresentation.org/docs/reference/validate |
| Contrast 4.5:1, 3:1 for large text (Layout defaults, hard) | practice (W3C standard) | Layout defaults | WCAG 2.2 SC 1.4.3: https://www.w3.org/TR/WCAG22/#contrast-minimum |
| Bar and column axes start at zero (Layout defaults, hard) | research | Layout defaults | Yang et al. 2021; Long, Kay 2024 |
| No 3D pie, no dual Y axes; avoid 3D bars (Layout defaults) | research | Layout defaults | Rho et al., CogSci 2024 |
| Text size (Layout defaults, guide) | research | Layout defaults | Durso et al. 2011: https://doi.org/10.1177/1064804611416583; Gottlieb et al. 2024: https://doi.org/10.1002/aet2.11022 |
| Bullets: live ≤ 3, both ≤ 5 (Layout defaults, guide) | heuristic | Layout defaults | working memory (Durso et al. 2011, above) |
| Words per slide: live about 20, warn above 40 (Layout defaults, guide) | research | Layout defaults | Garner, Alley 2013 (21 words against 41): https://writing.engr.psu.edu/ae_comprehension.pdf |
| Read decks: warn above 180 words (Layout defaults, guide) | heuristic | Layout defaults | presenton: https://github.com/presenton/presenton/blob/main/servers/fastapi/utils/smart_slide_layout.py |
| ≤ 2 typefaces, ≤ 3 colours plus 1 accent, pie only for 2–3 shares (Layout defaults, guide) | heuristic | Layout defaults | this skill's working default, after spec 0002 «Layout defaults» |
| Image brief: job, subject, composition with aspect ratio, what to leave out (Visuals) | practice | S (deck-chatgpt-images:S1) | OpenAI image prompting guide: https://developers.openai.com/api/docs/guides/image-prompting |
| Image style: a scene sentence, not a list of keywords (Visuals) | practice | S (deck-chatgpt-images:S3) | Google Nano Banana 3 prompting guide: https://cloud.google.com/blog/products/ai-machine-learning/ultimate-prompting-guide-for-nano-banana |
| Title background: name where in the frame the title sits (Visuals) | practice | S (deck-chatgpt-images:S4) | Figma resource library, how to write AI image prompts: https://www.figma.com/resource-library/how-to-write-ai-image-prompts/ |
| Self-check of a target that writes the deck text: every number with its source (Data grounding) | practice | B (B10) | Anthropic, Reduce hallucinations (verify with citations): https://platform.claude.com/docs/en/test-and-evaluate/strengthen-guardrails/reduce-hallucinations |
| Large or multi-sheet file: list the needed numbers with their place first (Data grounding) | practice | B (B10) | Anthropic, Reduce hallucinations (extract quotes first for long documents), above |
| Alt text for images and charts; colour never the only carrier of meaning (Adapters) | practice | A (A10) | WCAG 2.2 SC 1.1.1, SC 1.4.1: https://www.w3.org/TR/WCAG22/ |

Studies without a URL are cited by name as in spec 0002 («Layout defaults»).
