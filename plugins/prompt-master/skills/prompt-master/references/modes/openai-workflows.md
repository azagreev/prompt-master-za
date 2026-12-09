# OpenAI workflow details

Load only the section relevant to the requested prompt. This supports the
[hosted-text](../profiles/hosted-text.md) and
[coding-agent](../profiles/coding-agents.md) profiles, not a second profile.
Model IDs, access, controls, and defaults belong to the selected
[registry](../facts/index.json) record. Sources below were checked 2026-10-15.

## Goals and long-running work

Use this when the user requests a persistent goal or sustained work, not for
every multi-step task. Drafting a Goal does not activate one.

The prompt contract contains an observable end state, its verification evidence,
preserved invariants, allowed resources, how to select the next experiment, and
the blocker report needed when no valid path remains. Keep a ledger of attempts,
results, unresolved claims, and the next useful action. Improvement without
meeting the acceptance condition is partial progress; unavailable verification
is a limitation, and exhausted budget is not completion. Honor the existing
attempt cap and approval boundaries in [agentic.md](../agentic.md).

Use the route's runtime capability record to recommend activation in setup.
Do not promise the same continuation mechanism in hosted Work, local Codex,
and a standalone API process. Goal state belongs to its chat; it does not become
global memory or repository instructions. Preserve the objective when the user
steers the task or asks a side question. A Goal grants no additional access.

Sources: [Using Goals in Codex](https://developers.openai.com/cookbook/examples/codex/using_goals_in_codex),
[Long-running work](https://learn.chatgpt.com/docs/long-running-work).

## Model, surface, and depth

Resolve model identity, receiving surface, and the surface's depth control as
separate settings. ChatGPT Work intelligence levels are app controls; they do
not configure API or Codex reasoning effort. Work Ultra is an app
intelligence/orchestration mode that enables proactive delegation when the
selected model, account, and runtime support it. It is not a model identity and
does not establish whether another surface supports an `Ultra` reasoning effort.
At other Work intelligence levels, delegation needs an explicit request. Codex
follows a direct user request or applicable project/skill instruction, and with
Ultra it may also decide on its own when to bring in subagents (per the GPT-6.2
Codex guide; the subagents page names only the request/instruction trigger). For API and Codex, resolve model, effort, and delegation
through the selected capability record, explicit request, and active
configuration; do not infer capability from a model name or copy Work settings
across surfaces. Do not let prompt text override governing instructions.

For non-code Work, define completion through source coverage and quality,
required calculations or findings, and inspection of the requested artifact in
its intended format. Use rendered or native review when layout or interaction
matters. Require builds or software tests only when the deliverable contains
executable code, the user requests them, or the target workflow requires them.

Sources: [Subagents](https://learn.chatgpt.com/docs/agent-configuration/subagents),
[Models](https://learn.chatgpt.com/docs/models),
[Prompting](https://learn.chatgpt.com/docs/prompting), checked 2026-10-15.

## Maintenance prompts

For code removal or feature-flag cleanup, name the repository or subsystem,
require evidence from actual consumers, runtime/configuration state, history,
and overlapping changes where accessible. Inspect indirect references and
cross-service dependencies. Preserve operational controls and behavior; escalate
an uncertain candidate with evidence instead of deleting it. Missing telemetry
or inaccessible connected sources remain explicit gaps.

For flaky tests, define the run history, reproducible failure, accepted fix,
and checks that preserve coverage. For CI optimization, rank proposals using
the repository's observed workload and estimated minutes saved. Begin with a
small reviewable change; broaden only within the user's authorized scope.
Prepare draft PR contents locally when publication is not authorized.

For a suspected harmful AGENTS.md instruction, compare the original task on the
same repository snapshot and model with only that instruction changed. Measure
task quality, behavior, tool calls, tokens, runtime, and cost where available.
An example benchmark is evidence for that workload, not a universal model rank.

Source: [Maintaining software with the GPT-6 family](https://developers.openai.com/blog/maintaining-software-with-the-gpt-6-family).

## Tool descriptions and contracts

When tool guidance is the requested artifact, define each tool's purpose, when
to use or skip it, parameter meaning and format, result meaning, and relevant
failure or empty-result behavior. Keep tool schemas and request controls in
setup or the requested tool-definition artifact, outside the ordinary task
prompt. Never invent tool names or grant capabilities through prose.

Use enums and schema structure to exclude invalid calls; pass already-known
values in application code. Keep initially exposed tools relevant. For deferred
tools, keep namespace discovery concise and put usage detail on the tool itself.
Add examples for observed failures rather than assuming more examples help.

Validate tool choice and arguments as well as the final answer. Distinguish
unavailable evidence from retryable failure and material ambiguity; never
invent resource IDs when a resolver returns no candidate.

Source: [Function calling](https://developers.openai.com/api/docs/guides/function-calling).

## Evaluating prompt changes

Use this when the user asks whether a prompt, instruction, or skill improved.
Choose representative tasks and failure cases, define success before testing,
and compare baseline and candidate on the same inputs. Include ambiguity,
missing evidence, tool errors, and instruction conflicts when relevant. Change
one factor at a time; calibrate automated grading against human review and
repeat variable cases when authorized. Track quality and required evidence
alongside tokens, latency, and cost; fewer tokens alone do not establish a win.

Separate deterministic contract checks, a controlled model/tool loop, and the
actual receiving harness. Record model, effort, prompt and tool revisions,
loaded skills/instructions, permissions, and state handling. Inspect tool traces
and artifacts, not just final prose. Keep reference answers and secrets outside
the evaluated agent's accessible files. A standalone API result does not prove
Codex or Work behavior; replayed traces do not prove a new live run.

Provide a bounded evaluation plan when execution is not authorized. Respect
repository restrictions on paid or real model runners. Report offline checks
as structural validation, never as measured prompt-quality improvement.

Sources: [Evaluation best practices](https://developers.openai.com/api/docs/guides/evaluation-best-practices),
[Harness-aware evaluation of plugins](https://developers.openai.com/cookbook/examples/partners/harness_aware_plugin_evals/harness_aware_plugin_evals).
