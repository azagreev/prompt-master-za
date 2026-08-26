# v1.43.0 — source verification for GLM-5.3

Every claim added or changed in this release, with the page it came from and the
page's own words. Read 2026-08-26.

The release plan was built on an integration report assembled from someone else's
machine snapshot; that report is not in this repository and none of it was taken
on trust. Three of its conclusions turned out to be wrong, which is recorded here
rather than quietly corrected.

## `zai-bigmodel.glm-5-3.api`

| Claim | Value | Page | What the page says |
|---|---|---|---|
| `context_window_tokens` | `1000000` | GLM-5.3 guide; migration guide | "a 1M-token context window"; "Maximum context 1M, maximum output 128K" |
| `max_output_tokens` | `128000` | GLM-5.3 guide; migration guide; API reference | "a maximum output length of 128K tokens"; "GLM-5.3 maximum output 128K, context 1M"; "the GLM-5.3, GLM-5.2, GLM-5.1, GLM-5, GLM-4.7, GLM-4.6 series supports 128K maximum output" |
| `modalities` | text → text | GLM-5.3 guide | "GLM-5.3 currently supports text-only inputs" |
| `thinking_mode` | forced, `disabled` fails | GLM-5.3 guide; Deep Thinking | "Supports reasoning only; disabling reasoning is not supported"; "GLM-5.3 no longer supports disabling thinking (an error will occur if the `thinking.type` parameter in the API request is set to `disabled`)" |
| `reasoning_effort_values` | `low, high, max` | GLM-5.3 guide; Deep Thinking; API reference | "supports three reasoning effort levels: `low`, `high`, and `max`"; "For GLM-5.3, only `max`, `high` and `low` are supported. Any other input will result in an error" |
| `default_reasoning_effort` | `max` | GLM-5.3 guide; Deep Thinking | parameter table default `max`; "`max` (default and recommended, deep inference)" |
| `default_temperature` | `1.0` | migration guide; API reference | "`temperature` defaults to `1.0`"; "The GLM-5.3 … series default value is `1.0`" |
| `default_top_p` | `0.95` | migration guide; API reference | "`top_p` defaults to `0.95`" |
| `preserve_thinking` | off by default here; opt in with `clear_thinking=false` | Thinking Mode | "**enabled by default** on the **Coding Plan endpoint** and **disabled by default** on the **standard API endpoint** … set **"clear_thinking": false**, and **you must return the complete**, unmodified reasoning_content" |
| `streaming_requirements` | `stream`, `tool_stream`, separate buffers, concat by index | migration guide | "Enable `stream=true` and `tool_stream=true` and stream-concatenate `delta.tool_calls[*].function.arguments`" |
| `structured_output` | `json_object` + prompt contract + external validation | GLM-5.3 guide; Structured Output | GLM-5.3 guide lists "Structured Output：Supports structured output formats such as JSON"; the guide it links shows `{"type": "json_object"}`, "Define the expected JSON structure and field requirements in system messages", and `validate(instance=result, schema=schema)` |
| `endpoint` | `https://api.z.ai/api/paas/v4/chat/completions` | API reference; GLM-5.3 quick start | the reference's request line, and the page's own cURL example |
| `pricing_snapshot` | 1.4 / 0.26 / 4.4 | pricing | "GLM-5.3 · $1.4 · $0.26 · Limited-time Free · $4.4" |

`availability: public` — GLM-5.3 appears on the public price table and is the
`model` parameter's documented default (`default:glm-5.3`). No gate is stated for
the standard API.

**Note on `structured_output`.** The Structured Output guide enumerates "glm-5,
glm-4.7, glm-4.5, glm-4.6, etc." and does **not** name GLM-5.3. The claim is
carried jointly: the GLM-5.3 page establishes that 5.3 supports the feature, the
guide establishes the mechanism. Citing only the guide would have asserted a
model it never mentions.

## `zai-bigmodel.glm-5-3.coding-plan-api`

| Claim | Value | Page | What the page says |
|---|---|---|---|
| `endpoint` | three protocol hosts | How to Switch Models; GLM-5.3 guide | "Claude Code / Goose (Anthropic-compatible): `https://api.z.ai/api/anthropic`; Codex: `https://api.z.ai/api/v1`; Other OpenAI-compatible tools: `https://api.z.ai/api/coding/paas/v4`" |
| `thinking_mode` | disabled toggle becomes `low`, request continues | How to Switch Models | "`thinking.type` is `false`, `disabled`, `none`, `off` → low → Continues the request; still performs lightweight thinking" |
| `reasoning_effort_values` | `low, high, max` | Deep Thinking | "In the Coding Plan request: For GLM-5.3, `none`, `minimal`, and `low` are mapped to `low`; `medium`, `high` are mapped to `high`; `xhigh` and `max` are mapped to `max`" — three effective levels |
| `default_reasoning_effort` | `max` | How to Switch Models | "The default level is `max`" |
| `preserve_thinking` | on by default here | Thinking Mode | "enabled by default on the Coding Plan endpoint" |
| `model_variants` | `glm-5.3`, `glm-5.3[1m]` | How to Switch Models | "add the `[1m]` suffix to the model name (e.g., `glm-5.3[1m]`) and configure … `"CLAUDE_CODE_AUTO_COMPACT_WINDOW": "1000000"`" |
| `subscription_gated` | `true` | Coding Plan overview; How to Switch Models | "Active GLM Coding Plan subscription and a valid Z.AI API key" |
| `platforms_supported` | Claude Code, Goose, Codex, Cline, OpenCode | Coding Plan overview; How to Switch Models | "applied to coding tools such as Claude Code, Cline, and OpenCode"; the per-tool endpoint list adds Goose and Codex |

The two records exist because these two rows disagree: on the standard API a
disabled toggle **fails**, on the Coding Plan it is **converted to `low`**. One
record could not carry both without lying about one of them.

## `zai-bigmodel.glm-5-2.coding-plan-api` — retired

> "All plans support **GLM-5.3**, GLM-5-Turbo and GLM-4.7."
> "Requests for previous models (GLM-5.2/GLM-5.1) will be automatically routed to GLM-5.3."
> — Coding Plan overview

A record that says "GLM-5.2 on the Coding Plan" now describes a model the surface
does not run. `channel: retired`, `availability.status: unavailable`,
`deprecated_do_not_default`; it stays reachable as a candidate for compatibility,
and the claim spells out the redirect.

## Withdrawals

**`claims.architecture` on `zai-bigmodel.glm-5-2.api`.** The record claimed
`744B / 40B` citing the GLM-5.2 guide. That page states no parameter count. The
figure is on the **GLM-5** page: "Parameter Scale: Increased from 355B (32B
activated) to 744B (40B activated)". Because the v1.42.0 blocker was a correct
claim deleted on a lossy reading, the GLM-5.2 page was re-checked as **raw HTML**
before removal: the string `744` does not occur anywhere in it. Removed rather
than re-pointed — the GLM-5 page states the figure for GLM-5.

**`no_visible_reasoning` on all three GLM records.** The tag means "never ask the
target to echo, transcribe, reproduce, or show its reasoning" (`SKILL.md:29`).
The Deep Thinking page recommends the opposite:

> "**Enhanced Interpretability**: Display the thinking process to help users understand the model's reasoning logic"
> "**Streaming output**：Combine streaming output to see the thinking process, improving user experience"

and its own examples print `reasoning_content`. `no_cot` — the tag that actually
suppresses scaffolding — is kept.

## Where the integration report was wrong

| Report said | Sources say |
|---|---|
| `max_output_tokens: 131072` | 128K on three pages. 131072 is the `max_tokens` **parameter range** shared by every model on the endpoint |
| `availability: account_gated` for the API record | public pay-as-you-go pricing; `glm-5.3` is the documented default of the `model` parameter |
| add 5.3 as a candidate, keep 5.2 as default | with the eligibility and endpoint questions resolved, holding the default at a superseded model is the defect v1.42.0 removed. Owner decision 2026-08-26: promote |

The report also proposed record JSON in a shape the schema rejects (`provider`,
`constraints`, `claims` as an object, `sources` plural, `availability` without
`sunset_on`). None of it was pasted; the records here were written against
`schema.json`.
