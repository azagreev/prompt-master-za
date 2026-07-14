# G2A reconciliation (root) — 2026-07-14 — CLOSED

Wave W2A (eval freeze) executed under Amendment A1 (Claude transport). Gate G2A
is CLOSED; eval-freeze commit **S = `228bf0c9d371aa1612041e20d44f9fa64c218f60`**.

## Wave
- **W2A materialization** (Claude write sub-agent): materialized the full frozen
  G1 interface — `tests/skill-evals/**` (evals.json 7 cases/29 assertions,
  acceptance-map.json 24 R38-* closed-world, preservation.json, review-rubric.json,
  8 schemas, 17 fixtures) + `scripts/{skill-eval-core,validate-skill-evals,test-skill-evals}.js`.
  Iterated to deterministically GREEN. Verdict PASS; changed_paths limited to owned sets.
- **W2A-CHK-001 package_checker** (independent read-only Claude sub-agent): PASS on
  all 4 checks — preservation hashes reproduce (v1.26.3 archive digest 242959c4,
  v1.37 manifest c8017deb + 44/44 inventory, 0 mismatch); tests/skill-evals + scripts
  + .codex + docs excluded from runtime-manifest/ZIP by the allowlist (structurally
  enforced by package-skill.ps1); new scripts have no live-model/network/credential
  route; data 7/29/24 closed-world; validators green independently. changed_paths [].

## Root independent re-verification (not trusting self-report)
- `node scripts/validate-skill-evals.js` -> ok {cases:7, assertions:29, acceptance_ids_mapped:24, orphans:0, fixtures:17}, exit 0.
- `node scripts/test-skill-evals.js` -> {ok:true, baseline_cases:7, mutations:10}, exit 0; each mutation fails only its target check.
- `node scripts/lint.js` PASSED (0/0); `node scripts/test-safe.js --strict` 17/17/17.
- git scope: only owned paths (tests/skill-evals/** + 3 skill-eval scripts) changed; the pre-existing excluded set (FAIL, user docs, CODEX_HANDOFF_v1.38_W0B, audits) untouched.

## G2A gate
Validator + mutations pass; seven evals/assertions + acceptance map reconcile;
preservation baseline verifies. Zero unresolved findings (checker: 0 critical/high/medium/low).
=> **G2A CLOSED**, commit S is immutable.

## Reconciliation decisions (root)
- C2 binding location: RP-07 -> R38-E04 recorded in acceptance-map.json
  (`R38-E04.assertion_ids=[RP07-A1,RP07-A2,RP07-A3]`) rather than on the frozen
  assertion rows; forward-closure + orphan checks hold. ACCEPTED.
- M-REOPEN shared by RP02-A3 and RP06-A1; the single fixture targets RP02-A3 (case
  EVAL-RP-02). No conflict. ACCEPTED.
- Negative-control cases (RP-03/04/05) are represented by their golden fixtures;
  no separate `negative/` dir needed (fixtures N=17 = 7 golden + 10 mutations). ACCEPTED.
- Schema-only files (freeze-record, codex-envelope, offline-evidence, publication-audit)
  are parse/CRLF/BOM-guarded but not instance-validated (no data instances until later waves). ACCEPTED.

## Deferred to W2B / later (non-blocking, tracked)
- Wire skill-eval validator + mutation tests into `scripts/test-safe.js` and add the
  M1 canonical strict-test inventory (so test-safe.js and test-portable-verification.js
  derive one count) — W2B.
- H4 full envelope-digest re-verification — W2B.
- `freeze-record.json` (records S + hashes every frozen input; ancestor proof
  `git merge-base --is-ancestor S <first-runtime-commit>`) — finalized at W3 when the
  first runtime commit exists. S is recorded here in the interim.
- Deterministic checks are token/phrasing heuristics; W3 runtime_author must emit runtime
  prose satisfying the same tokens (intended coupling for a contract freeze).
- Stray untracked `FAIL` at repo root (flagged again by checker) — recommend removal
  before release; not an eval-freeze artifact.
