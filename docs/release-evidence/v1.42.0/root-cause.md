# Root-cause analysis — v1.42.0

One defect was encountered during this cycle.

---

## D-001 · `suiteTimeoutDoesNotCountUnexecutedScenarioAsPassed` fails only inside the full gate

**Classification:** `environment`

### 1. Symptom

Verbatim, from the first full-gate run after the registry corrections:

```
FAIL suiteTimeoutDoesNotCountUnexecutedScenarioAsPassed: suite timeout should fail, got null: Running 2 fake golden
scenario(s), model=sonnet, claude=C:\Program Files\nodejs\node.exe C:\pm-release\v1.42.0\repo\scripts\fake-claude.js
FAIL (exit 1): node scripts/test-run-golden-safe.js
SUMMARY expected=19 executed=19 passed=18 failed=1 skipped=0
```

`node scripts/lint.js` in the same tree reported `0 error(s), 0 warning(s)`.

### 2. Reproduction

Not reproducible in isolation, reproducible under load:

| Command | Runs | Result |
|---|---|---|
| `node scripts/test-run-golden-safe.js` alone | 3 | 17/17 passed every time (11.8 s, 7.5 s, 9.3 s) |
| `node scripts/test-safe.js --strict` immediately after a lint run | 1 | 18/19, the failure above |
| `node scripts/test-safe.js --strict` on a settled machine | 2 | **19/19, exit 0, both times** |

### 3. Root cause

The assertion is a **wall-clock** test: it starts fake-claude subprocesses, imposes a suite timeout, and expects the runner to report a timeout failure. It measures elapsed time, not work done.

The host has **2 vCPUs**, already 80–100 % busy with the `claude` processes and browsers before any test starts. When the assertion runs as the 14th of 19 checks — directly after `lint.js` and the golden-fixture suite — the subprocesses are descheduled long enough that the runner's own bookkeeping returns `null` instead of a timeout verdict before the assertion samples it.

So the failure is a property of **scheduling contention**, not of the code under test and not of anything in this release: the change set is registry JSON, which cannot influence a golden-runner timeout path.

This is the previously recorded follow-up **F-003** from the v1.40 cycle ("run-golden ENV_ERROR classifier + suiteTimeout wall-clock case"), now with a concrete reproduction condition attached.

### 4. Real fix

The genuine repair belongs to F-003 and is out of scope here: the assertion should be rewritten to be **deterministic rather than wall-clock-bound** — inject a clock or a fake timer, or assert on the runner's state transition instead of on elapsed real time. Raising the timeout would only move the threshold and would re-fail on a busier host.

### 5. Rejected workarounds

- **Raising the suite timeout.** Rejected: this is precisely the "bump the timeout instead of removing the cause" pattern the plan forbids. It hides contention rather than removing the dependency on real time.
- **Marking the assertion skipped.** Rejected: it would silently delete coverage of a real safety property (an unexecuted scenario must not be counted as passed).
- **Weakening the assertion to accept `null`.** Rejected: `null` is exactly the ambiguous state the assertion exists to catch.
- **Declaring it the "known share flake" from the memo.** Rejected: the W0 baseline recorded 17/17 in this same local clone, so the documented share-related flake is not the explanation. The cause had to be found, and it was.

### 6. Disposition

Gate accepted at **19/19, exit 0**, confirmed twice on a settled machine. No source or test file was changed in response to this defect, and no assertion was weakened. F-003 remains open and is the correct home for the deterministic rewrite.
