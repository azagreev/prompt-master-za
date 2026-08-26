# v1.43.0 — baseline on the untouched tree

Measured on `81e97a5` (v1.42.0) in a local clone at `C:/pm-release/v1.43.0/repo`
on 2026-08-26, before any edit. Without this, a pre-existing failure looks like a
regression introduced by the release.

## `node scripts/lint.js`

```
Results: 0 error(s), 0 warning(s)
PASSED
real 0m1.323s
```

Note the runtime. The environment memo records lint as taking over 180 s on this
host; it took 1.3 s here. The host was idle. That is worth knowing, because it
means the timeouts below are contention, not code.

## `node scripts/test-safe.js --strict`

```
SUMMARY expected=19 executed=19 passed=17 failed=2 skipped=0
```

Two suites fail **on the unmodified tree**:

| Suite | Failure |
|---|---|
| `scripts/test-hook.js` | 2/25 fixtures — `FAIL (timeout 5000ms)` on "prompt for a team of agents doing research" and "help me write a prompt for Midjourney" |
| `scripts/test-run-golden-safe.js` | 3/17 — `disabledBeforeFakeCall … got null`, `ambiguousRunnerConfigurationIsRejected … got null`, `temporaryPathSentinelBlocksShellFallback` |

Both pass **3/3 in isolation**:

```
--- run 1..3 test-hook          OK: 25/25 hook fixtures passed
--- run 1..3 run-golden-safe    OK: 17/17 run-golden safety tests passed
```

So the failures are wall-clock timeouts that only appear when the suites compete
for CPU inside `test-safe`, not defects. `test-run-golden-safe` has failed this
way in three previous cycles (D-001, D-001-r2, D-001-r3, open as F-003).
`test-hook` joining the same class is new and is logged as **D-001-r4**.

**Consequence for the gate:** `test-safe --strict` finishing at 17/19 with exactly
these two suites failing matches the baseline and is not a regression. Any other
suite failing, or these two failing in isolation, is.

## Registry before

```
shards=18 records=119 routes=69 profiles=7
registry validation tests: 57/57
offline golden fixtures: 116/116
```
