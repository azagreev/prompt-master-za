# ChatGPT templates and multi-agent refresh — 2026-10-15

Status: VERIFIED_OFFLINE; implementation complete, source changes only, unreleased.

## Outcome and scope

Update the canonical Prompt Master templates and routing guidance for Chat,
Work, and Codex. Preserve existing provider refreshes and unrelated local work.
Use concurrent `gpt-6-luna` workers with reasoning effort `high`. Complete the
unchanged 29-check strict offline gate without invoking the real Claude runner.

## Source correction

Model selection, intelligence/mode selection, and runtime authorization are
separate decisions. The official Models page explicitly lists GPT-6.1 Sol from
Light through Ultra, subject to account/client/workspace settings. GPT-6 Luna
supports up to Max and does not support Ultra; this does not prohibit explicitly
requested native subagents in a supported runtime. In Work, Ultra permits
proactive delegation; at most other levels the user requests it. Local Codex
also delegates under applicable AGENTS.md or skill instructions. Governing
runtime instructions still take precedence. No API `ultra` effort is inferred.

Sources checked 2026-10-15:
- https://learn.chatgpt.com/docs/models
- https://learn.chatgpt.com/docs/agent-configuration/subagents
- https://learn.chatgpt.com/docs/prompting
- https://developers.openai.com/api/docs/guides/latest-model
- https://developers.openai.com/cookbook/examples/partners/harness_aware_plugin_evals/harness_aware_plugin_evals

## Parallel ownership

1. `refresh_templates`: `references/templates.md` only. Make the ChatGPT brief
   outcome-first and optional in structure, tailor Work acceptance to its
   deliverable, and resolve Template P delegation policy by verified runtime.
2. `refresh_multiagent_rules`: `references/agentic.md`, hosted-text and coding
   profiles, and `references/modes/openai-workflows.md`. Align native delegation,
   scoped ownership, result collection, and proportional verification.
3. `refresh_prompt_tests`: registry, loader, and source-contract tests only.
   Protect model/surface/mode distinctions and exercise regressions offline.
4. Root: official-source verification, OpenAI facts, plan/changelog/source
   evidence, integration review, and the complete offline gate.

All reference paths above are under
`plugins/prompt-master/skills/prompt-master`. Workers preserve one another's
edits. Root reviews and integrates shared contracts after required returns.

## Acceptance

- Short Chat prompts do not require a role, XML, a long process, or agent roles.
- Work documents/research have source, value, and artifact acceptance criteria;
  coding tasks retain relevant runnable checks without mandatory test churn.
- Template P uses native subagents, a runtime-specific authorization rule,
  independent work packets, bounded ownership, evidence, complete result
  collection, one final synthesis, and propagated stop/scope changes.
- Sol 6.1 Ultra availability is not confused with exclusive model capability;
  Luna lacking Ultra is not confused with lacking native subagents. Sol 6.1
  Codex exposes `ultra` in `effort_levels`; API and Luna do not inherit it.
- Model/effort/concurrency/activation controls remain outside prompt bodies.
- Existing trust and authorization boundaries remain enforced.
- `node scripts/test-safe.js --strict --jobs 4` returns exit 0 with expected=29,
  executed=29, passed=29, failed=0, skipped=0. Its fake-Claude/PATH and Node
  guards remain active. Syntax checking `run-golden.js` is allowed; executing
  its real Claude path is forbidden. No install, commit, push, or publish.
- Structural/offline success is not represented as live-model quality evidence.

## Verification evidence

The final strict gate returned exit 0: expected=29, executed=29, passed=29,
failed=0, skipped=0. Source contracts passed 16/16, loader 432/432, registry
69/69; all seven new negative mutations were rejected as expected. Existing
decision and review mutation harnesses passed. Skill validation and
`git diff --check` passed. The real Claude runner was blocked throughout.

- [Final verification and requirement results](release-evidence/v1.53.0/chatgpt-multiagent-verification.json)
- [Complete passing gate log](release-evidence/v1.53.0/chatgpt-multiagent-p2-gate.log)
- Log SHA-256: `2feb1b0a50392581c3377f641e3fe89c63ba517e895c44cf6e807ec863573113`

The first 27/29 attempt is retained separately. Its failures exposed a negative
fixture that did not match the capitalized source text. The fixture was fixed,
all assertions retained, and the full gate rerun. Five pre-existing G-03
near-copy warnings remain informational; all 23 registered rules have one owner.

## Requirement traceability

The IDs below are stable for this change. PASS_OFFLINE refers to executed
deterministic checks, not live-model quality. Test labels/assertions use the same
IDs. The final JSON above names exact test contracts, negative cases, and hashes
of the verified runtime/test snapshot. Paths in the implementation column are
relative to the canonical skill unless prefixed with `scripts/`.

| ID | Requirement and source | Implementation | Acceptance and check | Evidence / current state |
| --- | --- | --- | --- | --- |
| PMO-01 | Minimal outcome-first Chat prompts. Official Prompting guide. | `references/templates.md` canonical structure; hosted-text profile | Optional role/XML/process, task-relevant output and boundaries; source contracts + loader section completeness | PASS_OFFLINE — 16/16 contracts; 432/432 loader |
| PMO-02 | Work acceptance follows the artifact. Prompting + Enterprise Prompting Guide supplied earlier in this conversation. | Template M; hosted-text profile; OpenAI workflow details | Code checks remain conditional; documents/research/data/layout use appropriate evidence; contracts distinguish both branches | PASS_OFFLINE — PMO-02 contract and N1 mutation |
| PMO-03 | Separate model, surface, and intelligence. Official Models + Subagents; user annotation 1. | `references/facts/openai.json`; agentic/profiles; Template P setup | Sol 6.1 app/Codex Ultra supported subject to settings; Luna no Ultra still permits native delegation; no API `ultra` inferred; Codex effort enum matches Ultra support; registry + loader + contracts | PASS_OFFLINE — 69/69 registry; loader PMO-03; N1/N2/N3 mutations |
| PMO-04 | Resolve native delegation from the receiving runtime and governing instructions. Official Subagents + Using GPT-6. | Template P; `references/agentic.md`; coding/hosted profiles | Work explicit/eligible Ultra and Codex direct request/applicable instructions stay distinct; uncertain capability does not simulate agents; contracts + route loading | PASS_OFFLINE — PMO-04 contract and N1/N2/N3 mutations |
| PMO-05 | Independent packets, named ownership, required returns, scope/stop propagation, evidence and root integration. Official Subagents plus existing skill safety contracts. | Template P and agentic fragments/profiles | Disjoint write scopes, serialized conflicts/integration, compact evidence returns, scope end condition, trust boundary retained; source contracts + existing mutation harnesses | PASS_OFFLINE — PMO-05 assertions; 23/23 rule owners |
| PMO-06 | Preserve target-specific coding safeguards while simplifying Chat/Work. Existing rule registry and review contracts; Using GPT-6 proportional verification guidance. | Template M conditional additions and selected coding profile | Retry/authority boundaries, consequence-boundary independent review, concise document length and meaningful progress retained; existing tagged contracts/mutations | PASS_OFFLINE — PMO-06 contracts; T-08a mutation caught |
| PMO-07 | New checks must detect relevant regressions. Evaluation best practices and existing project negative-test policy. | `scripts/test-contracts.js`, `scripts/test-loader.js`, `scripts/test-registry.js` as needed | Negative fixtures fail for incorrect Ultra/model/surface decisions or missing delegation/acceptance contract; controls pass | PASS_OFFLINE — all 7 new negative mutations rejected |
| PMO-08 | Run all 29 safe checks without real Claude. Explicit user request and repository AGENTS.md. | Existing `scripts/test-safe.js` and fake-Claude safety tests, unchanged check list | Exit 0; expected/executed/passed=29; failed/skipped=0; Claude denial guard remains active; no live evaluation claims | PASS_OFFLINE — 29/29 strict gate; 17/17 fake-Claude safety tests |

Source documents supply product facts. Existing repository contracts supply the
safety invariants retained here. This matrix maps requirements to deterministic
evidence; it does not establish that a live model produces better outputs.

## P2 remediation and repeated review

The review found Sol 6.1 Codex Ultra support missing from its selectable effort
list. The record now includes `ultra`, with existing client/settings constraints
and delegation authorization preserved. API and Luna values remain distinct.

Regression PMO-03-N3 removes only the Codex effort while keeping the capability
flag true; the production-record contract rejects this inconsistency. The
loader checks that the selectable value reaches the prompt author. Both suites
failed against the original record before the data fix, as recorded in the
[red log](release-evidence/v1.53.0/chatgpt-multiagent-p2-red.log), then passed.
The complete strict safe gate was rerun after the fix and passed 29/29. The
[previous evidence snapshot](release-evidence/v1.53.0/chatgpt-multiagent-verification-before-p2.json)
is retained. [Independent Astra/Max review](release-evidence/v1.53.0/chatgpt-multiagent-p2-astra-review.md)
in a fresh context found no Important issues and confirmed P2 closed offline.
The reviewer independently removed only Codex `ultra` in memory; both suites
rejected the mutation with the expected P2 errors. All snapshot/evidence hashes
and the unchanged 29-check list were checked. Registry 69/69 and loader 432/432
were independently rerun; no real Claude/API evaluation was performed.
