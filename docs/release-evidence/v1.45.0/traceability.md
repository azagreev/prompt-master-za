# v1.45.0 — traceability

Two pieces of work, one of which was supposed to be routine. The re-verification
the `zai-bigmodel` family was due on 2026-09-07 turned up a withdrawn claim, two
wrong modality sets, a model that has left the catalogue, a routing statement
that had inverted, and a guard that could not see the model this release adds.

## Changes

| Change | File | Acceptance criterion | Test | Evidence |
|---|---|---|---|---|
| `F45-01/02` — the two Flash records | `facts/zai-bigmodel.json` | own ids, 1M context, forced thinking, multimodal input, list pricing | `v145-glm-5-3-flash`; 6 mutations | model page, release notes, blog, model card |
| `F45-03` — GLM-5.2 re-verified | `facts/zai-bigmodel.json` | every value confirmed unchanged against its own page | validator freshness rule | `guides/llm/glm-5.2.md` |
| `F45-04` — the plan diverts two more models | `facts/zai-bigmodel.json` | claim names Flash as the target for 5-Turbo / 4.7 | `v145`; golden `glm-plan-diverts-legacy-request` | `devpack/overview` (fresh fetch, cache bypassed) |
| `F45-05..09` — five legacy records re-sourced | `facts/zai-bigmodel.json` | no record cites the migration guide for `channel` / `availability` | `v145` loop over every source | each model's own page |
| `F45-10` — GLM-4.6V output limit withdrawn | `facts/zai-bigmodel.json` | the record carries no `max_output_tokens` | `v145`; mutation "the withdrawn GLM-4.6V output limit comes back" | page has no such card |
| `F45-10/11` — vision modalities corrected | `facts/zai-bigmodel.json` | input covers video and file on both records | `v145`; golden `glm-4-6v-video-and-file-input` | both pages say Video / Image / Text / File |
| `F45-12` — GLM-Z1 retired | `facts/zai-bigmodel.json` | `retired`/`unavailable`, basis recorded, no invented date | `v145`; mutation; golden `glm-z1-not-callable` | absent from `openapi.json`, `llms.txt`, pricing, release notes |
| `F45-13` — Flash open weights | `facts/*`, `index.json` | `open-weights` in scope, model card cited, frameworks listed | `v145` | HuggingFace model card |
| `F45-14/15` — profile branches | `profiles/*.md` | modality is per-record; the plan's disable-conversion is not universal | lint guards, both proven by violating them | — |
| `F45-16` — guards generalised | `scripts/lint.js` | the forced-thinking check follows a list, not one literal id | lint | — |
| `F45-17` — 4.7 / 4.6 weights | `facts/zai-bigmodel.json` | `open-weights` in scope, repository cited | validator | `github.com/zai-org/GLM-4.5` |
| `F45-18` — an endpoint citation re-pointed | `facts/zai-bigmodel.json` | the cited page states the host | validator source-coverage rule | `devpack/latest-model` |
| `F45-20/21` — assertions and mutations | `scripts/test-registry.js`, harness | each new fact fails when violated | 64/64, 31/31 | — |
| `F45-22` — two disarmed mutations re-aimed | harness | no mutation is skipped, and a skip is an error | 31/31, zero skips | — |

## Gate

lint 0/0 · registry **64/64** · golden **164/164** · mutations **31/31** · scenarios 107 → 114 · fixtures 150 → 164 · records 122 → 124

## Method

Every value was read from the raw `.md` of the page that supports it — docs.z.ai
serves one per page, and `/llms.txt` lists them all — plus the published
`openapi.json`. This was a deliberate response to v1.44, where a structured
extraction invented a model list. Nothing here rests on a rendered view or on a
summary.

Three sources arrived from the requester mid-work: the launch blog, the
HuggingFace model card and the GLM-4.5 repository. The model card is what makes
the open-weights scope and the architecture claim citable rather than inferred;
the repository is a second, independent witness that GLM-4.7 accepts a disabled
thinking toggle.

## What the tooling caught, and what it did not

**Did not catch, and this is the finding.** A clean lint and a green 63/63 said
nothing about the new records: the forced-thinking guard was written as
`model_id === 'glm-5.3'`, so GLM-5.3-Flash — which rejects a disabled toggle
identically — sat outside every check that appeared to cover it. This is the
third release in a row where a checker keyed to a **name** rather than to a
**property** silently excused exactly the case it existed for (v1.43: a checker
outside the gate; v1.44: a whitelist that amnestied any marker). The guard now
iterates a named list, and adding a sibling means adding it in one place.

**Caught, late.** Two v1.43 mutations anchored on adjacency — "5.3's coding-plan
record immediately followed by 5.2's". Inserting Flash between them made both
anchors unmatchable, and the harness printed SKIP and finished. The count fell
from 25/25 to 29/31 and nothing else complained. A skipped mutation now prints an
error, and both anchors were re-aimed at the element they mutate rather than at
its neighbour.

## Operator error worth recording

One mutation run reported `DID NOT BITE` for an assertion that reproduces
correctly by hand. The cause was mine: patches were applied in the foreground
while the harness was mutating and restoring the same tree, so a run observed a
file state neither step intended. Re-run with nothing concurrent: 31/31. The
lesson is procedural, not a code defect — on this two-vCPU host the harness owns
the working tree for the duration of its run.

## Left open

- `max_output_tokens` for Flash rests on the page's "consistent with GLM-5.3"
  sentence, not on a figure of its own.
- The Coding Plan's disable-to-low effort conversion is documented for GLM-5.3
  and not restated for Flash; both record and profile call it unspecified.
- GLM-4.5, GLM-5V-Turbo, GLM-OCR and the `-Flash`/`-FlashX` variants are callable
  per the OpenAPI enum and have no records here.
- Carried from v1.44: `runway.gen4-5` and `runway.aleph2` still cite a navigation
  shell; three Kimi prompting guides remain uncited; F-003.

## Addendum — the delivery gap (added after the release)

`dist/` is gitignored, so a build never travels with a branch. v1.43.0, v1.43.1,
v1.44.0 and v1.45.0 were each packaged in a scratch clone and published from
there; the owner's working copy still held nothing newer than v1.42.0. All four
gates were green throughout.

The gate had a dist check, and it was the wrong question. It ran only when
`dist/` already existed and asked whether zips came in pairs — never whether the
current version was present. It verified **correctness of a build**, not
**delivery of a release**.

Closed by `scripts/check-dist-delivery.js`, called from `lint.js`: a warning when
a tagged version has no artefact in this working copy, an error when an artefact
disagrees with its own sidecar, silent in CI and before the tag. Proven by
`scripts/w1-harness/v145-prove-dist-delivery.js` — 8 cases, one of which
reproduces the historical failure exactly — and wired into `test-safe`, which is
now 21 checks. Verified end-to-end by hiding the artefact and confirming lint
reports it.

The four missing artefacts were copied into `dist/` and each verified three ways:
recomputed hash, its `.sha256` sidecar, and the `digest` of the published GitHub
asset. All four matched.

No version bump — this changes tooling only, and the skill package is
byte-identical to the one v1.45.0 published.
