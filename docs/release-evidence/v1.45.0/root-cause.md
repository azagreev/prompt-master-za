# v1.45.0 — root cause

Two defects in this cycle are worth more than their fix. The rest are in
`defects.jsonl`.

## D-007 — a guard keyed to a name cannot see a sibling

**Symptom.** With both GLM-5.3-Flash records in the tree and nothing else
changed:

```
Checking GLM / Z.AI coverage...
Results: 0 error(s), 0 warning(s)
PASSED
```

**Reproduction.** Add a record for a model that rejects a disabled thinking
toggle, omit `thinking_required` from it, run `node scripts/lint.js`. Green.

**Root cause.** The guard was written as a literal:

```js
for (const record of glmRecords.filter((r) => r.model_id === 'glm-5.3')) {
```

That line was itself a fix. In v1.43 the check had been "at least one GLM record
carries `thinking_required`", which passed while the flagship quietly lost the
tag; tightening it to *every* record named `glm-5.3` closed that hole and opened
this one. The property being enforced — *this model rejects a disabled toggle* —
was encoded as a string equality against one model's name, so the first sibling
sharing the property fell outside a check that appeared to cover it.

This is the third consecutive release in which the same shape has surfaced:

- v1.43 — a checker that existed but sat outside the gate, so nothing ran it.
- v1.44 — an exception whitelist keyed by row name, which amnestied any marker
  the row later acquired.
- v1.45 — a guard keyed by model name, blind to a model with the same property.

Each was a correct fix to the previous problem, expressed as a name.

**Real fix.** Name the property once and iterate it:

```js
const GLM_FORCED_THINKING = ['glm-5.3', 'glm-5.3-flash'];
```

Both the existence check and the tag check read that list, so a future sibling is
covered by editing one line. The registry assertions cover both records
independently, and a mutation proves the tag check bites on the new one.

**Rejected workarounds.** Adding a second `if` for `glm-5.3-flash` would have
worked today and reproduced the defect on the next sibling. Loosening back to
"some record carries the tag" would have restored the v1.43 hole. Deriving the
list from the records themselves (for example, "any record whose `thinking_mode`
claim mentions failure") was rejected because the guard would then be checking
the data against itself: a record with a wrong `thinking_mode` would silently
excuse its own missing tag.

## D-005 — an anchor that describes a neighbour stops describing anything

**Symptom.**

```
SKIP          GLM-5.2 is dropped from the family candidates — anchor not found, mutation not applied
SKIP          the agentic alias offers the retired 5.2 record first — anchor not found, mutation not applied

29/31 mutations were caught (2 skipped)
```

**Reproduction.** Insert any record id into a candidate array between the two ids
a mutation's `find` string names consecutively.

**Root cause.** Both anchors encoded adjacency rather than identity:

```js
find: '"zai-bigmodel.glm-5-3.coding-plan-api", "zai-bigmodel.glm-5-2.api", ...'
```

Flash was inserted between them, and a string that describes *where an element
sits relative to its neighbours* stops matching the moment a neighbour appears.
Worse, the harness treated an unmatched anchor as a skip and still exited on the
count alone — so a release could disarm a mutation and see only a smaller number.

**Real fix.** Anchor on the element being mutated. Dropping GLM-5.2 from every
candidate list is now `find: ', "zai-bigmodel.glm-5-2.api"'` with the existing
`all: true`, which is adjacency-free by construction. The ordering mutation
anchors on the alias plus its first element, neither of which moves when a
sibling is appended. Separately, a skipped mutation now prints an error:

```
${skipped} mutation(s) never applied — an unmatched anchor tests nothing
```

**Rejected workarounds.** Re-writing the anchors to include Flash would have
worked until the next insertion — the same defect one release later. Deleting the
two mutations, on the grounds that other assertions cover the same records, was
rejected: those two are the only evidence that the candidate-reachability and
ordering assertions do anything.

## Note on D-006

One mutation reported `DID NOT BITE` for an assertion that reproduces correctly
by hand. The cause was operational: patch scripts were run in the foreground
while the harness was mutating and restoring the same working tree. Re-run with
nothing concurrent, 31/31. Recorded because the failure mode is convincing — it
looks exactly like a real assertion gap, and the only way to tell was to
reproduce the mutation by hand and then re-run clean.
