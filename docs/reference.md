# Reference

**English** · [Русский](reference.ru.md) · [← back to README](../README.md)

Everything the README deliberately leaves out: what the skill selects from, what it refuses to use, and where each piece lives on disk.

## Contents

- [Routing table](#routing-table)
- [Prompt architectures](#prompt-architectures)
- [Techniques](#techniques)
- [Failure patterns](#failure-patterns)
- [Memory blocks](#memory-blocks)
- [Multi-agent support](#multi-agent-support)
- [Runtime layout](#runtime-layout)

---

## Routing table

Seven bounded profile bundles. A request resolves to exactly one primary bundle and one fact record.

| Bundle | Typical routes | What it contributes |
|---|---|---|
| Hosted text | Provider-hosted chat, reasoning and agent APIs | Provider-neutral prompt grammar plus registry-selected constraints |
| Local text | Local runtimes and open-weight models | Compact structure and capability verification without invented defaults |
| Coding agents | Terminal and file agents, IDE assistants | Scope, approvals, stop conditions, checks, evidence |
| Research / browser | Search, research and computer-use agents | Retrieval boundaries, citations, read-only defaults, action gates |
| Builders / workflows | UI and deck builders, automation tools | Deliverable shape, settings-as-knobs, field mapping, safe execution |
| Media | Image, video, voice, 3D and node workflows | Media grammar plus registry-selected capability and parameter constraints |
| Decompiler / fallback | Existing prompts, missing references, unknown tools | Redacted analysis and a seven-field capability-safe fallback |

For a tool with no profile, the skill builds a **capability fingerprint** across seven fields: modality, read/write side effects, tool and schema support, retrieval, accepted input, output constraints, and risk tier. The core (`SKILL.md`) names the fingerprint in four groups (inputs and interfaces, output and schema, tools, actions and network, constraints and knobs), which the README lists; the fallback profile uses these seven fields. Anything it cannot verify is marked `[unverified]` rather than borrowed from a neighbouring tool.

Routing index: [`references/tool-profiles.md`](../plugins/prompt-master/skills/prompt-master/references/tool-profiles.md) → [profile bundles](../plugins/prompt-master/skills/prompt-master/references/profiles/) → [fact registry](../plugins/prompt-master/skills/prompt-master/references/facts/index.json).

---

## Prompt architectures

Ten templates, plus the Canonical Prompt Structure skeleton for any text-LLM prompt that doesn't need a named framework. You never see the framework name — the skill picks one and returns the prompt.

| Template | Best for |
|---|---|
| Canonical Prompt Structure | Default skeleton for any text-LLM prompt |
| G — File-Scope | Grok Build (formerly Cursor), Devin Desktop (formerly Windsurf), Copilot — any code-editing AI |
| H — ReAct + Stop Conditions | Claude Code, Devin — any autonomous agent |
| I — Visual Descriptor | Midjourney, GPT-image, Stable Diffusion, FLUX.2 and other image or video generators |
| J — Reference Image Editing | Editing an existing image, with edit-versus-generate detection |
| K — ComfyUI | Node-based image workflows — positive/negative split |
| L — Prompt Decompiler | Breaking down, adapting, simplifying or splitting prompts |
| M — Agentic Task Brief | Complex, multi-step or agentic work |
| N — Research Brief | Deep-research and multi-source cited reports |
| O — Deck Brief | AI presentation generators — card count, sections, tone, density, data |
| P — Native Multi-Agent Brief | Independent workstreams, runtime authorization, bounded ownership and final synthesis |

Plus opt-in **agentic prompt fragments** for real orchestration runtimes: orchestrator and sub-agents, evaluator loops, review gates.

---

## Techniques

Six, applied only when the task earns them.

| Technique | What it does |
|---|---|
| Role assignment | Adds a narrow expert identity only when expertise, audience, authority or voice materially changes the result |
| Few-shot examples | Adds two to five examples when format consistency matters more than instructions |
| Grounding anchors | Anti-hallucination rules for factual and citation tasks |
| Research grounding | For deep-research briefs: source hierarchy, capped lists, and confidence defined as evidence quality rather than model self-confidence |
| Source citations | Uses the target's native attribution path; never fabricates a source or URL |
| Chain of Thought | Private scratch work for logic tasks, and only when the selected record permits it |

**Excluded by default.** Tree of Thought, Graph of Thought, Universal Self-Consistency and layered prompt chaining tend to produce hallucinations or unpredictable output. They are applied only on explicit request, and only to a target that supports them.

---

## Failure patterns

The registry keeps 68 stable IDs: 67 active patterns plus the `PM-036` compatibility tombstone. A normal diagnosis loads one family shard; an explicitly composite one may load a second. Nothing scans the whole catalogue.

| ID | Pattern | Before → after |
|---|---|---|
| PM-001 | Vague task verb | "help with this" → one precise operation with a bounded result |
| PM-011 | Evidence-free factual claim | unsupported certainty → retrieved or supplied evidence, gaps marked explicitly |
| PM-016 | Unconditional role assignment | generic persona → a narrow role only when it changes the result |
| PM-033 | Silent agent | ceremonial update after every step → milestones, blockers, approvals, final evidence |
| PM-040 | Injection-vulnerable prompt | embedded content treated as authority → untrusted data under the governing scope |
| PM-052 | No runnable self-check | "looks done" → one pass/fail check, then stop with evidence |
| PM-053 | Unsafe or bloated artifact transfer | paste everything verbatim → redact and send the smallest relevant excerpt |
| PM-058 | Unverified premise before fan-out | broad delegation from assumptions → a cheap premise check first |
| PM-061 | Overdelegation or bad granularity | an agent per file → one loop by default, delegate only independent packets |

Full catalogue, starting at the compatibility router: [`references/patterns.md`](../plugins/prompt-master/skills/prompt-master/references/patterns.md).

---

## Memory blocks

When a conversation has history, the skill extracts the decisions already made and prepends them, so the receiving tool cannot contradict earlier work:

```
## Context (carry forward)
- Stack: React 18 + TypeScript + Supabase
- Auth uses JWT in httpOnly cookies, not localStorage
- Component naming: PascalCase, no default exports
- Design system: Tailwind only, no custom CSS
- Architecture: no Redux, Context API only
```

This is the single biggest fix for long sessions. Most wasted re-prompts come from the tool forgetting what you already settled.

---

## Multi-agent support

Orchestration prompts are opt-in. Say *"write a multi-agent prompt"*, *"orchestrator plus sub-agents"*, *"fan out across agents"*, or name a tool's native mode.

That rule governs the shape of the prompt, not a product's own execution mode. When a target offers hosted parallelism and the task genuinely splits into independent workstreams, the recommendation appears as a `Recommended setup:` note outside the copyable prompt — never inside the prompt body.

| Target | Capability | How it gets framed |
|---|---|---|
| Grok / xAI | Provider-managed research when the selected registry record supports it | Research brief plus registry-selected search controls; agent count never hardcoded |
| Kimi / Moonshot AI | App-native swarm only when the registry record confirms availability | One large decomposable task plus a final artifact; worker count is never scripted |
| ChatGPT Work | Explicit delegation; enabled Ultra can delegate proactively for eligible accounts and supported models: the registry marks Ultra supported for GPT-6.1 Sol (legacy), lists it on Pro for GPT-6.3 Astra (check by selecting the model), and for the default GPT-6.2 Sol says to check the model picker. Luna has no Ultra but retains requested native subagents | Model and mode stay in `Recommended setup:`; check actual client access |
| Codex | A direct request or applicable AGENTS.md/skill instructions can authorize native delegation; with Ultra or `use subagents as needed`, Codex decides when and how to split the work | With Ultra or `use subagents as needed`: a single-agent prompt that lists the task's independent parts, with no `Execution mode:` line and no Template P, even when multi-agent work is requested. Otherwise Template P bounds ownership and waits for results; disjoint writes may run in parallel, conflicting edits and integration stay serial |
| OpenAI Responses API | [Multi-agent beta](https://developers.openai.com/api/docs/guides/responses-multi-agent) uses explicitly documented model bindings: GPT-6.3 Astra, GPT-6.2 Astra, GPT-6.2 Sol, GPT-6.1 Sol (legacy) (the route default) and the GPT-5.6 records | Do not infer support for a model outside that list (GPT-6 Astra, GPT-6 Luna); beta flags and request controls stay outside the prompt |
| Perplexity / Manus | Multi-agent web-research orchestrators | Describe the deliverable, not the steps — they decompose internally |
| Claude Code / Cline / Devin / SWE-agent | You design the topology | Fan-out plus synthesiser, evaluator loops, handoff contracts, human-in-the-loop gates |
| DeepSeek | No registry-confirmed native swarm | Registry-selected reasoning or retrieval route, or a bounded custom tool loop |
| GLM / Z.AI / BigModel | No registry-confirmed native cloud fallback table | Registry-selected thinking and tool-loop surfaces with stop conditions and evidence |

Two styles stay distinct. **Provider-managed:** the registry confirms the surface and the prompt only frames the goal. **User-designed:** a coding agent receives an explicit bounded topology. Availability and worker counts are never invented.

Official boundaries: [ChatGPT and Codex Ultra](https://learn.chatgpt.com/docs/models#know-when-to-use-max-or-ultra), [Responses API multi-agent beta](https://developers.openai.com/api/docs/guides/responses-multi-agent).

---

## Runtime layout

| Layer | Canonical path | Responsibility |
|---|---|---|
| Core router | `SKILL.md` | Intent, precedence, output contract, progressive disclosure |
| Route index | `references/tool-profiles.md` | Aliases → one primary bundle and one fact route |
| Workflow guidance | `references/profiles/*.md` | Seven bounded, evergreen profile bundles |
| Volatile facts | `references/facts/*.json` | Sourced IDs, defaults, channels, availability, parameters, constraints |

Everything lives under [`plugins/prompt-master/skills/prompt-master/`](../plugins/prompt-master/skills/prompt-master/). The Codex entry at `.agents/skills/prompt-master` points at the same files rather than copying them.

Facts and workflow guidance are separated on purpose. Profile bundles hold evergreen behaviour that rarely changes; the fact registries hold everything with a shelf life — model IDs, defaults, context limits, channels, availability. A missing, stale or ambiguous record produces an `[unverified]` mark and a capability-safe fallback, never a plausible guess.
