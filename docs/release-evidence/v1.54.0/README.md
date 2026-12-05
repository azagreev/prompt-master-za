# v1.54.0 verification

This release adds the vendors' new flagship models to the registry, re-verifies
every production, preview and beta record against official pages with stored
verbatim quotes, adds per-role model selection for multi-agent prompts, and
repairs the scheduled registry refresh job.

| Requirement | Evidence |
|---|---|
| Every new record cites official pages with verbatim quotes | `docs/registry-evidence/<vendor>.json`; `node scripts/check-registry-sources.js --offline` |
| Routing defaults follow a quoted vendor recommendation | `docs/sources.md`, section "New flagships wave — 2026-12-04" |
| New aliases keep every agentic binding on the right profile | [Binding audit baseline](binding-audit.json): 41 rows, 0 violations, 89 routes |
| The refresh job publishes confirmed records on days other records are overdue | `scripts/test-registry-attention.js` (21 offline tests, including the review scenario) |
| Offline gate | [Gate log](release-safe-gate.log): 30/32 in this sandbox; the two failures are `test-release-tooling.js` and its v151 control, which need `pwsh` (absent here). CI `strict-safe` on Ubuntu and Windows runs all 32 on the release PR. |

No real Claude runner was invoked. Verification is structural and offline; no
live-model quality claim is made. Plan and acceptance criteria:
`docs/PLAN_new-flagships_2026-12-04.md`.

The ZIP asset is built by `scripts/package-skill.ps1 -Upload` (PowerShell) on a
machine with `pwsh`; it is not part of this evidence.
