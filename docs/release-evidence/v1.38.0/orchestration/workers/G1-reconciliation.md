# G1 reconciliation (root) — 2026-07-14 — CLOSED

Wave W1 executed under Amendment A1 (Claude read-only sub-agents; transport
claude-subagent). This is the final reconciliation; G1 is CLOSED.

## Wave integrity (mechanical) — OK
- 3/3 workers returned; no timeout.
- All verified the pinned immutable inputs: HEAD 20b5bba, tree d62cd85,
  plan 250a2e49 (pre-amendment), G0B 0d49af9e, and their own role-profile hash.
- changed_paths == [] for all three; main working-tree snapshot unchanged.
- adversarial_reviewer ran in a separate independent context.

## Verdicts (initial wave)
| role | task | verdict |
|---|---|---|
| repo_explorer | W1-REPO-001 | PASS |
| eval_architect | W1-EVAL-001 | PASS |
| adversarial_reviewer | W1-ADV-001 | FAIL (4 HIGH: H1-H4) |

## HIGH findings — resolved by Amendment A1 + inline fixes
- H1 (Claude W1 defeats codex root-attestation) -> A1 claude-subagent attestation model; w1-attestation.json records harness-observed facts; model field non-authoritative; §11 transport-change reopened G0B/G1 for W1 only.
- H2 (false "no Claude execution" release claim) -> §1/§9 rescoped to runtime/behavioral; W1 Claude-execution disclosed; blanket claim withdrawn.
- H3 (undocumented approval_policy) -> added to §3.2 command contract with containment note.
- H4 (developer-instruction binding contradiction) -> §3.2 corrected to response-item-hash proxy; decoded value offline-reproducible via scripts/w1-harness/t0-static-gate.js; digest re-verify deferred to W2B.

## Independent re-review — W1-ADV-002 — PASS
Fresh independent context, pinned to amended plan 9b65e286. Verdict PASS:
H1-H4 all independently confirmed RESOLVED (reviewer re-ran t0-static-gate.js: exit 0, 9/9); no new critical/high introduced by A1.
Root then applied the reviewer's non-blocking follow-ups:
- MED-1: §3.4 W1 DAG row + §3.5 reconciled inline with A1.
- MED-2: attestation_basis corrected (dropped unrecorded per-report hash claim).
- LOW-1/LOW-2 accepted (cosmetic; defensible in context).
Plan hash progression: 250a2e49 (run) -> 9b65e286 (A1) -> 8716e61e (G1 cleanup).

## Root ratifications (eval_architect design decisions)
- C1: ADOPT orthogonal `disposition` enum {activate, repair, refuse, single_agent_only} on eval cases (keeps scenario_kind + activation_expected).
- C2: BIND RP-07 assertions to R38-R08 + R38-E04 (no new acceptance ID minted).
- Mutation count: ADOPT 10 (the 8 named in plan §8 plus M-NEG-ACT and M-TRUST); §8's list is a floor, not a cap. Fixture uniqueness key (fixture_id, case_id, mutation_id) adopted (C4). GLOBAL-A-OWNER / M-OWNER adopted (C3).

## Frozen at G1 (inputs to G2A/W2A and W2B)
- Task IDs, immutable input commit (20b5bba), owned-path split, and acceptance-ID coverage per W1-EVAL-001 Artifacts 1-8.
- W2A data/validator interface (Artifact 5) and W2B envelope interface (Artifact 6) are frozen as the implementable contract, with the C1/C2/C3/C4 ratifications above applied.
- Medium items forwarded (non-blocking): M1 canonical strict-test inventory (implement in W2B), M2 dirty-tree hygiene (writers confined to clean checkouts of the immutable commit + pre-package untracked guard), M3 model-catalog snapshot, M4 toolchain pinning for byte-identity.

## Gate decision
G1 CLOSED. Zero unresolved critical/high. Next: G2A (W2A eval-freeze -> commit S) and W2B envelope hardening, executed per Amendment A1 transport (Claude sub-agents) unless the owner directs otherwise.