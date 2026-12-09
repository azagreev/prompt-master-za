# v1.65.0 verification

Cursor was renamed Grok Build on 2026-11-30, and Windsurf Devin Desktop on
2026-06-02. This release renames the routing row, gives Devin Desktop its own row, splits the profile and the context-file section by surface (Agents Window
and Terminal UI), and narrows the Grok chat rules so they no longer catch Grok
Build.

| Requirement | Evidence |
|---|---|
| Every agentic binding stays on coding-agents; the renamed row is policed | [Binding audit baseline](binding-audit.json): 42 rows, 0 violations; markers `grok build`, `agents window` |
| Facts come from official pages with verbatim quotes | `docs/sources.md`, section "2026-12-09 — Grok Build (formerly Cursor)" |
| Context-file mechanics per surface | `scripts/test-contracts.js` T-11 / G-05 |
| Behaviour | `tests/golden/scenarios.json`: five new scenarios with decision-table rows and offline fixtures; live run results in the PR |
