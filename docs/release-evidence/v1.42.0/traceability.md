# Traceability — v1.42.0 (registry correction sweep)

Branch `feat/v1.42-glm-5-3`, 13 commits on top of `f466886`.

**Scope note.** This release was re-scoped mid-flight. The cycle began as GLM‑5.3 support; W0.5 re-verification showed that a third of the stale registry records were factually wrong, including a routing default that pointed at a model returning HTTP 404. On the owner's decision the registry corrections became v1.42.0 and GLM‑5.3 moved to v1.43.0. The GLM change IDs (`G53-01…06`, `G53-10…12`, `G53-21…24`) carry over unstarted.

A row is closed only when all six columns are filled. `manual:source-verification` is an allowed test value for exactly two things — checking a registry value against its cited page, and content review of documents — because those are irreducibly human.

| Change ID | Finding (source) | File | Acceptance criterion | Test | Commit |
|---|---|---|---|---|---|
| `G53-18` | plan §W0 | `docs/release-evidence/v1.42.0/` | baseline, stale inventory, GLM scenario inventory and binding audit exist; baseline pins the pre-change gate | `node scripts/lint.js` + `test-safe --strict` captured on the untouched tree | `78d8f07` |
| `G53-20` | sweep §1.3 (B3) | `binding-audit.{md,json}` | every routing row classified as correct / violating / deliberate exception; nothing unclassified | `binding-audit.js` (read-only, re-runnable) | `78d8f07` |
| `G53-19` | sweep §1.3 (B1) | all 9 stale shards | all 28 records re-opened at their cited URL; every `supports` field checked against page text | `manual:source-verification` — per-record log in `w0.5-verification.md` | `3444882` |
| `G53-19-6` | sweep — **not in the research report** | `facts/google.json`, `facts/index.json` | `gemini-3-pro` (404) no longer a default; the three aliases resolve to a public production api record | `test-registry.js` → `v142-registry-corrections` (proved to bite) | `91f06cf` |
| `G53-19-1` | sweep | `facts/openai.json` | `o3` is `deprecated` + `deprecated_do_not_default`, never a default | same block, mutation "o3 back to production" → BITES | `3deb752` |
| `G53-19-2` | sweep | `facts/openai.json` | `o4-mini` likewise | same block | `3deb752` |
| `G53-19-3` | sweep | `facts/openai.json` | `effort_levels` = the five documented values; `default_reasoning_effort` present | `validate-registry` claim/source mapping | `3deb752` |
| `G53-19-4` | sweep | `facts/deepseek.json` | `preserve_thinking` states the unconditional requirement | mutation "re-narrowed to tool calls" → BITES | `3deb752` |
| ~~`G53-19-5`~~ | sweep — **retracted** | — | finding was false; the registry already carried `4K` in `f466886` | `git diff f466886 HEAD` touches no veo line | `590dba7` |
| `G53-19-7` | sweep | `facts/perplexity.json` | catalogue lists callable ids only; presets use the tier names | mutation "wildcard id reintroduced" → BITES | `b0f0c26` |
| `G53-19-8` | sweep | `facts/gamma.json` | claims are either sourced or absent — **removed, then restored** once `llms-full.txt` was supplied | `validate-registry` claim/source mapping | `2966b54`, `fe5c011` |
| `G53-19-9` | sweep | `facts/moonshot-ai.json` | the disproved direction is not asserted; the conflict is described with both sources | mutation "re-asserted as true" → BITES | `3deb752`, `e423179` |
| `G53-19` (dates) | plan §W0.5 | 9 shards | `last_verified` moved only where every field was confirmed | `validate-registry` staleness rule; 28 → 0 | `d425266`, `2966b54` |
| *(new)* `kimi-k3` | sweep — coverage gap | `facts/moonshot-ai.json`, `index.json` | flagship present; `kimi`/`moonshot` default to a public production record | `test-registry.js` alias assertions | `e423179` |
| *(new)* Gemini line | sweep — coverage gap | `facts/google.json`, `index.json` | four current text models added as candidates; no `effort_levels` invented where pages do not state them | two independent verification passes + `validate-registry` | `fe5c011` |
| `G53-09` | plan §W3 | `scripts/test-registry.js` | every correction pinned; every assertion proved to fail when violated | 5/5 mutations caught by `10-prove-tests-bite.js` | `15281b7` |
| `G53-13` | plan §W5 | `docs/sources.md` | dated provenance for the sweep incl. both mistakes and the recorded conflict | `manual:source-verification` (content review) | `3ebd107` |
| `G53-14` | plan §W5 | `docs/REFRESH_CHECKLIST.md` | the two stale pointers repaired; lessons block added | `manual:source-verification` (content review); lint safe-gate check | `3ebd107` |
| `G53-16` | plan §W6 | `CHANGELOG.md` | 1.42.0 section states scope, both mistakes, and the weak-metadata caveat | lint changelog checks | `7bab12d` |
| `G53-17` | plan §W6 | both `plugin.json` | versions synchronised at 1.42.0 | lint version parity check | `7bab12d` |

## Deferred to v1.43.0

`G53-01…06` (GLM‑5.3 records, routing, profile branch, lint guards), `G53-10…12` (golden scenarios and fixtures), `G53-21…24` (agentic/non-agentic binding split, coding-agents GLM section, binding scenarios, packaging). The binding audit `G53-20` is complete and its single finding — the GLM row routing Coding Plan and ZCode to `hosted-text` — is the input to `G53-21`.

## Out of scope, recorded as debt

- The Veo condition "1080p and 4k only at 8s duration" is documented but unexpressed on all three Veo records.
- `availability.regions`, `availability.status` and several `recommended_for` tags have no textual basis on pages carrying no "Best for" row — a convention across all 119 records.
- `claims.modalities` is an undirected list although the Gemini pages distinguish inputs from outputs.
- F-003 (the wall-clock `suiteTimeout` assertion) remains open; see `root-cause.md` D-001.
