# v1.44.0 — traceability

Two independent pieces of work in one release: Kimi Code as a binding, and three
shutdowns that had already happened. They ship together because the second is
what made the first's audit trustworthy.

## Changes

| Change | File | Acceptance criterion | Test | Commit |
|---|---|---|---|---|
| `K44-01` — DeepSeek aliases retired | `facts/deepseek.json` | both `retired`/`unavailable`, dates and replacements kept | validator's passed-sunset rule; `pastSunset` fixture | `d2ac65e` |
| `K44-02` — `gen4_aleph` retired | `facts/runway.json` | `retired`/`unavailable`; the claim says requests fail | same | `d2ac65e` |
| `K44-03` — passed-sunset rule | `scripts/validate-registry.js` | `sunset_scheduled` with a date ≤ today is an error | `mutations.json` `pastSunset` (error) and `retiredPastSunset` (pass) | `d2ac65e` |
| `K44-10` — the Kimi Code record | `facts/moonshot-ai.json` | own ids, own hosts, `default_reasoning_effort: high`, `thinking_required` | `v144-kimi-code` block; 5 mutations | *(this commit)* |
| `K44-11` — the `kimi code` alias | `facts/index.json` | no default (account-gated); the chat alias does not offer the record | `v144-kimi-code`; mutation "chat alias absorbs the subscription record" | *(this commit)* |
| `K44-12` — routing row + rule | `references/tool-profiles.md` | row → `coding-agents`; chat row excludes it; the rule names it | lint guards; binding audit; both proven by mutation | *(this commit)* |
| `K44-13` — profile section | `profiles/coding-agents.md` | self-contained; states the model substitution, the host split, the cache cost | lint guards, wrap-tolerant | *(this commit)* |
| `K44-14` — lint guards | `scripts/lint.js` | the record and the section must agree | proven by violating each | *(this commit)* |
| `K44-15/16` — golden | `tests/golden/*` | six scenarios, twelve fixtures, both sides of the split | 150/150 | *(this commit)* |
| `K44-17/18` — assertions | `scripts/test-registry.js`, harness | the facts most likely to rot are pinned | 63/63, mutations 25/25 | *(this commit)* |
| `K44-19` — audit whitelist scoped | `scripts/w1-harness/v142-binding-audit.js` | an excepted row may not acquire an agentic marker | proven: putting Kimi Code back on the chat row now fails | *(this commit)* |

## What the tooling caught, and what it did not

**Caught immediately.** Adding a routing row failed `test-safe` on the first run,
because v1.43.0 put the binding audit into the gate. The same change in v1.43.0
broke the audit silently.

**Not caught, and why.** Two holes had to be closed before the audit could be
trusted on this release:

1. `kimi code` was not in `AGENTIC_MARKERS`, so the Kimi row scored zero hits. A
   marker the audit cannot see is a binding it cannot police.
2. The exception whitelist was a blanket amnesty. A whitelisted row could acquire
   any marker and still be filed as an exception — so adding "Kimi Code" to the
   chat row would have passed. The whitelist now excuses a row's identity only,
   and the regression fails.

That second one matters beyond Kimi: every future binding added to an excepted
row would have been invisible the same way.

## Method note

A structured extraction, asked for the model list on the Runway API index, returned
"gen4_turbo, aleph2" and declared `gen4_aleph` ABSENT. The page contains no model
names at all. Previous failures in this project came from lossy views dropping
content; this one fabricated it, including a plausible negative. The verdict was
re-derived from the changelog, which states the shutdown in words.

## Left open

- `runway.gen4-5` and `runway.aleph2` still cite `docs.dev.runwayml.com/api/`, a
  navigation shell that documents none of their claims. Not re-verified here.
- Three Kimi prompting guides remain uncited: `kimi-k3-tool-calling-best-practice`,
  `use-kimi-k3-to-setup-agent`, `use-reasoning-effort`.
- The `zai-bigmodel` family other than the GLM-5.3 records goes stale 2026-09-07.
- F-003, the wall-clock `suiteTimeout` assertion.
