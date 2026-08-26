# v1.43.0 — traceability

Every change, where it came from, and the test that would catch its removal. A
row with an empty test column is not an accepted change.

"Finding" distinguishes the integration report from verification done this cycle:
`report` means the plan raised it, `sweep` means it was found while checking the
report against the vendor's pages and would not otherwise have been noticed.

## Planned changes

| Change | Finding | File | Acceptance criterion | Test | Commit |
|---|---|---|---|---|---|
| `G53-01` | report | `facts/zai-bigmodel.json` | `zai-bigmodel.glm-5-3.api` exists, public production, forced thinking, 1M/128K | `test-registry.js` v143 block; mutations "loses thinking_required", "131072 parameter range" | `db304dc`, `19bd718` |
| `G53-02` | report | `facts/zai-bigmodel.json` | `zai-bigmodel.glm-5-3.coding-plan-api` exists, account-gated, its own endpoint set and effort semantics | v143 block; mutation "the coding-plan record loses thinking_required" | `db304dc`, `19bd718` |
| `G53-03` | report + owner decision | `facts/index.json` | five family aliases default to the 5.3 API record; the two agentic aliases carry no default and offer the 5.3 plan record first | v143 block; mutations "family default silently reverts", "agentic alias is given a default" | `db304dc` |
| `G53-04` | report — **inverted** | `facts/index.json` | *planned:* the default stays on GLM-5.2. *shipped:* the default moves to GLM-5.3, because the two blockers the plan named were both resolved by the sources (see `source-verification.md`) | v143 block pins the new default; v1.42 identity pins moved deliberately | `db304dc` |
| `G53-05` | report + sweep | `profiles/hosted-text.md` | the reasoning advice branches on `thinking_required` instead of telling every GLM caller to disable reasoning for simple work | lint: "a GLM record carries thinking_required, so the hosted-text GLM section must branch on it"; proven by removing the branch | `d02ef47` |
| `G53-06` | sweep | `scripts/lint.js` | the tag reaches a profile branch; both 5.3 records exist; no forbidden effort value; the binding split holds | 5/5 lint mutations | `d02ef47` |
| `G53-07` | report | `scripts/validate-registry.js` | every routing default is public production, not merely non-broken | `mutations.json` `accountDefault` / `regionDefault` now expect the error | `d264318` |
| `G53-08` | report (extended) | `tests/registry/fixtures/mutations.json` | both gated-default fixtures inverted; a gated **candidate** still passes | the fixtures themselves; `gatedCandidate` | `d264318` |
| `G53-09` | report | `scripts/test-registry.js` | first GLM assertion block in the suite | 15/15 mutations fail the v143 block specifically | `d264318` |
| `G53-10` | report | `tests/golden/scenarios.json` | the six GLM-5.2 scenarios are byte-identical to `81e97a5` | direct comparison against `git show 81e97a5:` — all six IDENTICAL, fixtures unchanged | `e7e4f44` |
| `G53-11` | report | `tests/golden/scenarios.json`, `scripts/lint.js` | nine GLM-5.3 behaviour scenarios, all in the lint inventory | `test-golden-regex.js`; lint golden coverage | `e7e4f44` |
| `G53-12` | report | `tests/golden/offline-fixtures.json` | a pass and a fail fixture per new scenario | 138/138 | `e7e4f44` |
| `G53-13` | report | `docs/sources.md` | GLM-5.3 provenance, the three corrections, the two withdrawals, the recorded gaps | manual:source-verification — every line traceable to `source-verification.md` | *(this commit)* |
| `G53-14` | sweep | `docs/REFRESH_CHECKLIST.md` | this cycle's lessons and the GLM re-check hot spots | manual:content-review | *(this commit)* |
| `G53-15` | report — **replaced** | `docs/release-evidence/v1.43.0/source-verification.md` | *planned:* republish the integration report with corrected JSON. *shipped:* a per-claim verification log instead — the report is not in this repository, three of its conclusions were wrong, and republishing it would preserve the errors next to their corrections | manual:source-verification | *(this commit)* |
| `G53-16`…`G53-18` | report | `CHANGELOG.md`, manifests, this directory | version 1.43.0 in both manifests; evidence complete | lint version/tag checks | *(release commit)* |
| `G53-20` | sweep | `references/tool-profiles.md` | the agentic-binding rule and its deliberate exceptions are written down, so the vendor-managed swarms are not "fixed" later | reviewed as content; the rule's mechanical half is the lint row check | `d02ef47` |
| `G53-21` | sweep | `references/tool-profiles.md` | Coding Plan / ZCode routes to `coding-agents`; the chat row no longer claims those aliases | lint: missing-row and chat-row guards; both proven by mutation | `d02ef47` |
| `G53-22` | sweep | `profiles/coding-agents.md` | a self-contained GLM section — no pointer into `hosted-text` | lint: self-containment guard, proven by inserting the pointer | `d02ef47` |
| `G53-23` | sweep | `tests/golden/scenarios.json` | both sides of the split asserted: agentic form required for ZCode, agentic scaffolding forbidden in an API prompt | `glm-5-3-agentic-binding-zcode`, `glm-5-3-nonagentic-binding-api` + fixtures | `e7e4f44` |
| `G53-24` | sweep (lesson of v1.40) | `dist/` | artifact built, unpacked, round-tripped | recorded at release | *(release)* |

## Unplanned — found by verification, not by the report

| Change | File | Why it could not be left | Test |
|---|---|---|---|
| `G53-25` — GLM-5.2 retired on the Coding Plan | `facts/zai-bigmodel.json` | the plan serves 5.3 / 5-Turbo / 4.7 and routes a 5.2 request to 5.3, so the record described a model the surface does not run. Everything about it validated; only reading the plan's page exposed it | v143 block; mutation "restored to production" |
| `G53-30` — `claims.architecture` withdrawn | `facts/zai-bigmodel.json` | "744B/40B" is stated on the GLM-5 page, never on the GLM-5.2 page cited for it; confirmed against raw HTML before removal | v143 block asserts no GLM record carries it; mutation "GLM-5 parameter counts are inherited" |
| `G53-31` — `no_visible_reasoning` withdrawn | `facts/zai-bigmodel.json` | the cited page advertises displaying the reasoning process. Second recurrence of the Gemini case from v1.42.0 | covered by the constraint pins in the v143 block |

## Changes the sources refused

| Planned | Why it was not done |
|---|---|
| `glm-5-3-web-search-citations` scenario | nothing states GLM-5.3's web-search behaviour or citation payload. A scenario asserting unverified behaviour is worse than a recorded gap |
| `thinking_required` on `glm-4.7` | Deep Thinking calls GLM-4.7 forced-thinking under `enabled` but names only GLM-5.3 as erroring on `disabled`. Two different claims; the second is unsourced |
| separate `.claude-code` / `.codex` surface records | owner decision 2026-08-26: the binding split covers the routing defect; the protocol references those records would need do not exist |
| `max_output_tokens: 131072` | the parameter range, not the model's limit |

## Assertions proven by violation

Both classes of v1.42.0 defect were looked for deliberately.

- **15/15** registry mutations fail the `v143-glm-5-3` block *by name*
  (`scripts/w1-harness/v143-prove-assertions-bite.js`). Two needed re-aiming
  first: one was being caught by a sibling assertion rather than the guard it was
  named for, and one anchor never matched — it had been silently skipping, which
  reads as a pass in a count.
- **5/5** profile and routing mutations fail lint. Two of those guards were wrong
  on the first attempt: one matched the exclusion clause it was meant to permit,
  so the fix flagged itself; the other accepted the flagship losing
  `thinking_required` because a sibling record still carried the tag.

## Review round — the diff read cold against these criteria

No fresh-context reviewer was available this cycle, so the diff was re-read
against the acceptance criteria above without reference to the plan. Five
findings, four of them in this release's own work.

| Finding | Verdict | Resolution |
|---|---|---|
| `hosted-text.md` still told the reader to "preserve … Coding Plan, and ZCode in routing" after the routing row was split | CONFIRMED | the bullet now names only the chat aliases and points at the agentic profile. The split had been made in the routing table and contradicted one file away |
| `glm-5-2.api` sources `reasoning_effort_values` and `default_reasoning_effort` to the Thinking Mode page, which documents interleaved, preserved and turn-level thinking and never mentions `reasoning_effort` | CONFIRMED | Deep Thinking added as the source. Same class as the `kimi-k2.6` mis-citations of v1.42.0, found the same way — by reading the page rather than the key list |
| the new deliberate-exception list named three rows; the committed audit records six | CONFIRMED | corrected to six with each reason, and pointed at the machine-checkable form |
| the binding audit still scored the **fixed** GLM chat row as a violation | CONFIRMED | `AGENTIC_MARKERS` matched "coding plan" inside "not the Coding Plan". This is D-004 recurring in a second, independent tool: neither could tell a claimed alias from an excluded one. Negated clauses are now stripped before matching, and the fix was proven by putting the alias back |
| `--check` was pinned to `v1.42.0/binding-audit.json` and was in no gate | CONFIRMED — it broke the moment a row was added, and nothing would have said so | the baseline now follows the newest release-evidence artefact, so frozen evidence stays frozen; the check joined `test-safe` (19 → 20). Regenerating the baseline then exposed that the script never emitted the fields `--check` reads back, so it could not produce an artefact it could verify |

The last two are the ones worth remembering. A check that is not in a gate is a
check that is not running, and this one had been broken-on-first-change since the
release that introduced it.

## Known debt carried forward

- The `zai-bigmodel` family other than the 5.3 records still carries
  `last_verified: 2026-07-09` and goes stale **2026-09-07**.
- `schema.json` still allows `thinking_disabled_for_web_search` while the test
  forbids it (open since v1.42.0).
- F-003: the wall-clock `suiteTimeout` assertion. `test-hook` joined the class
  this cycle — see `root-cause.md`, D-001-r4.
- `gamma-assumed-settings` golden scenario, deferred by the owner from v1.42.0
  and untouched here.
