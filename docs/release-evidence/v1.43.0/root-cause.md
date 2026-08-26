# v1.43.0 — root causes

One entry per failure in `defects.jsonl`. The useful part of most of these is not
the fix but the class, so each says what would stop the class rather than the
instance.

---

## D-001-r4 — `test-hook` joins the wall-clock timeout class

**Symptom.** In the baseline `test-safe --strict`:

```
FAIL (timeout 5000ms): "prompt for a team of agents doing research" — hook must not hang
FAIL (timeout 5000ms): "help me write a prompt for Midjourney" — hook must not hang
2/25 fixtures failed
SUMMARY expected=19 executed=19 passed=17 failed=2 skipped=0
```

**Reproduction.** `node scripts/test-safe.js --strict` on the untouched tree at
`81e97a5`. Not reproducible in isolation: `node scripts/test-hook.js` returned
25/25 three times in a row, and `node scripts/test-run-golden-safe.js` returned
17/17 three times.

**Root cause.** Both suites assert against a fixed wall-clock budget while running
inside a harness that puts several node processes on two vCPUs. The assertion
measures the host's spare capacity, not the code. This is the same defect as
D-001/r2/r3, which had only ever appeared in `test-run-golden-safe`; the new
information is that the class is not specific to that suite.

**The real fix.** F-003 as already stated: replace the wall-clock budget with a
deterministic signal — assert that the hook *terminated* and that its output is
well-formed, not that it did so within 5000 ms of wall time. Any suite that
asserts "did not hang" by timing is measuring the machine.

**Rejected workarounds.** Raising the timeout (moves the threshold, keeps the
flake, and hides a genuine hang). Marking the fixtures skipped (deletes the
coverage). Serialising `test-safe` (slower for everyone, and still timing-based).

---

## D-002 — the patch script's index anchor was written from normalised JSON

**Symptom.** `ASSERT FAILED: G53-03 default to GLM-5.3 — alias glm not found`, after
four earlier edits in the same script had already been written to disk.

**Root cause.** The anchor `{"alias":"glm",` was copied from a `JSON.stringify`
dump used to inspect the file. `index.json` is stored with spaces:
`{ "alias": "glm",`. The inspection tool normalised away the thing the anchor
depended on — the same derived-view mistake this project keeps meeting, in
miniature.

**The real fix.** Anchors come from the file's own bytes (`grep`), never from a
re-serialised view of it. The assert did its job: the run stopped instead of
writing a wrong edit, and `git checkout -- facts/` restored a clean tree.

**Rejected workaround.** A whitespace-tolerant regex, which would have made the
anchor match things it was never verified against.

---

## D-003 — the v1.42 identity pin fired on the default move

**Symptom.** `FAIL v142-registry-corrections: bigmodel must default to
zai-bigmodel.glm-5-2.api, not zai-bigmodel.glm-5-3.api`.

**Root cause.** None. This is the pin working. v1.42.0 added an explicit map of
all 38 routing defaults precisely so that changing one requires editing the map,
and it caught the change on the first run.

**Action.** Five entries moved in a commit that says why. No weakening of the
pin, no exemption.

---

## D-004 — a guard that flagged its own fix

**Symptom.** `ERROR: tool-profiles.md: the GLM chat row must not claim the Coding
Plan / ZCode aliases` — raised against the row that had just been corrected to
say "not the Coding Plan".

**Root cause.** The guard searched the row for the substring `Coding Plan`. The
correct row *must* name the Coding Plan in order to exclude it, so the pattern
could not distinguish a claim from a disclaimer.

**The real fix.** Read the row's Match cell and judge the claim: reject `ZCode`
outright, and require the phrase that states the exclusion. Now the guard fails
both when the alias comes back and when the exclusion silently disappears.

**Rejected workaround.** Rewording the row to avoid the substring — that would
have kept a guard which cannot tell the two cases apart.

---

## D-005 — a lint guard that passed while the flagship lost its tag

**Symptom.** In the guard smoke test, `DID NOT BITE — thinking_required dropped
from the 5.3 API record`.

**Root cause.** The guard asked whether *any* GLM record carried
`thinking_required`. The coding-plan record still did, so removing the tag from
the flagship API record changed nothing observable. Exactly the v1.42.0 class:
an assertion that is satisfied by a state it was meant to forbid.

**The real fix.** State the contract instead of a proxy for it. Reasoning is
unswitchable on *both* bindings, so *every* `glm-5.3` record must carry the tag.

**Rejected workaround.** Naming the specific record id in the guard, which would
go stale the moment a third surface appears.

---

## D-006 — `routes is not defined`

**Symptom.** `FAIL v143-glm-5-3: routes is not defined` on the first run of the
new block.

**Root cause.** `routes` is built inside each preceding `try` block, not at module
scope; the new block was written as if it were shared.

**The real fix.** Build it inside the block. The blocks are deliberately
independent so one failure cannot mask another, and reaching across them would
undo that.

---

## D-007 — two mutations that were not testing what they were named for

**Symptom.**

```
DID NOT BITE  the general record starts addressing the coding endpoint
    got: FAIL v143-glm-5-3: the GLM-5.3 API record must address the general endpoint
SKIP          GLM-5.2 is dropped from the family candidates — anchor not found
```

**Root cause.** Two different failures with one lesson.

The endpoint mutation replaced the whole URL, so the *preceding* assertion — "must
address the general endpoint" — fired first. The block went red, so a harness that
only asked "did something fail?" would have scored it as proof. It proved a
different assertion.

The candidate mutation's anchor never matched, so nothing was mutated and the run
was scored `SKIP`. A skip inside a suite reported as "13/15 caught" is easy to
read as a rounding error rather than as absent coverage.

**The real fix.** Both were re-aimed: the endpoint mutation now keeps the general
host in the value so only the coding-endpoint guard can object, and the candidate
anchor was taken from the file. The harness already reads the `FAIL v143-glm-5-3:`
line and compares it against the mutation's expected text — that is what exposed
the first one — and it prints skips separately from catches rather than folding
them into the total.

**Rejected workaround.** Loosening `expect` to any failure. That is precisely the
weakness the harness exists to remove.

---

## D-008 — a fixture that failed on Russian inflection

**Symptom.** `expected pass=true, got pass=false — missing /(валидац|validat)/i`.

**Root cause.** The scenario regex used the stem `валидац`; the fixture text says
"валидируйте". Both are the same word; only one stem was covered.

**The real fix.** Match the shorter shared stem `валид`. Recorded here because it
is a standing hazard for this repository specifically: scenarios are written in
Russian, and a stem chosen from one inflection quietly narrows what the assertion
can see. The `why` field of every affected scenario states the limitation.
