# v1.53.1 verification

This patch shortens the always-loaded core by 757 UTF-8 bytes while preserving
the approval, trust, redaction, network, and critique rules through mandatory
owner loading. No model facts, profiles, policy, or templates were removed.

| Requirement | Evidence |
|---|---|
| Four core shortenings preserve their safeguards | [Requirement map and checked file hashes](core-cleanup-verification.json) |
| All model and lifecycle records remain unchanged | [Byte-level registry preservation](registry-preservation.json) |
| Regressions catch incorrect owners, links, sections and approval gates | Source contracts: 16/16; 42 intentional mutations rejected |
| Personalized installations obey the same 24,000-byte limit | 10 installed-plugin cases in `scripts/test-codex-layout.js` |
| Independent review closes the two identified test gaps | [Initial Astra Max review](astra-initial-review.md), [fresh-context final review](astra-final-review.md) |
| All 29 checks execute without a real Claude runner | [Release gate log](release-safe-gate.log) |
| The distributable has the exact canonical runtime | [Release preparation and package hashes](release-preparation.json) |

The Astra reviews cover the runtime and validation implementation. Release
preparation subsequently changes version carriers, README release pointers and
evidence; the reviewed source/test files retain their recorded hashes.

The canonical ZIP contains 51 runtime files. User-specific defaults and local
plugin backups are excluded. Personal Codex installations must be validated
separately with `node scripts/test-codex-layout.js --plugin-root <directory>`;
a passing repository gate cannot attest to a modified global cache.

Verification is structural and offline. No live-model quality claim is made.
Two pre-existing open near-copy warnings remain visible in the rule validator;
no new warning-suppression exceptions were added.
