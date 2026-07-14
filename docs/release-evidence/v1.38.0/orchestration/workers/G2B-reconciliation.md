# G2B reconciliation (root) — 2026-07-14 — CLOSED

Wave W2B (Codex execution-evidence hardening + eval-test wiring + M1) executed
under Amendment A1. Gate G2B is CLOSED.

## Wave
- **W2B materialization** (Claude write sub-agent): edited only the 5 allowed gate
  scripts; iterated the full offline gate to GREEN. Verdict PASS.
- **W2B-CHK-001 package_checker** (independent read-only): PASS on all 5 checks —
  no-model-spawn (new checks + envelope validator are pure fs/crypto; NO_LIVE_MODEL_CALLS
  intact), runtime tree untouched (only 5 scripts; no plugins/**, runtime-manifest,
  tests/skill-evals frozen S, .codex, plan), envelope validator correct (9 single-code
  mutations; H4 bindings recomputed; argv/rollout presence-only not overclaimed),
  M1 single-source count (portable derives from test-safe DEFAULT_CHECKS.length=19,
  no hardcoded), full gate 19/19. changed_paths [].

## Root independent re-verification
- `node scripts/test-codex-agents.js` -> ok {baseline_profiles:9, mutations:8, envelope_baseline:10, envelope_mutations:9}, exit 0.
- `node scripts/validate-codex-agents.js` -> exit 0 (now envelope-validates g0b-smoke.json).
- `node scripts/test-portable-verification.js` -> 11/11, count derived from single source.
- `node -e require('./scripts/test-safe.js').DEFAULT_CHECKS.length` -> 19, no suite side effects.
- `node scripts/lint.js` PASSED (0/0); `node scripts/test-safe.js --strict` -> expected=19 executed=19 passed=19 failed=0 skipped=0.
- git scope: only the 5 gate scripts changed; frozen commit S (tests/skill-evals/**) and runtime untouched.

## Resolutions landed
- M1 (canonical single-source strict-check count): test-safe.js is the single source (exports DEFAULT_CHECKS, require.main-guarded); test-portable-verification.js derives the count — no separately maintained hardcoded integer. (plan §5.3 / R38-E05 mechanism.)
- H4 (developer-instruction binding): validateEnvelopes recomputes the two offline-reproducible bindings (role_profile_sha256, decoded developer_instructions_sha256) and validates the rest structurally; argv/rollout/task-packet digests validated for presence only, with the offline-non-reproducibility recorded (not overclaimed).
- Frozen eval suite (commit S) is now enforced by the strict gate (validate-skill-evals + test-skill-evals in DEFAULT_CHECKS).

## G2B gate
Profile + envelope validators and mutations pass; no offline test can spawn a model
process; runtime tree remains untouched. Zero unresolved findings (checker: 0
critical/high/medium/low). => **G2B CLOSED**.

## Deferred / forward (non-blocking)
- freeze-record.json — finalized at W3 (ancestor proof needs the first runtime commit).
- W3 candidate (runtime_author): implement the six runtime paths; the frozen eval
  deterministic checks are token/phrasing-coupled — runtime prose must satisfy them.
- M3 (model-catalog snapshot) and M4 (byte-identity toolchain pinning) remain for their
  gates (G6/G7). Stray untracked `FAIL` at repo root — recommend removal before release.
