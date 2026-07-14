# Test Plan — v1.38 W1 Codex-Exec Harness

Status: **PAUSED by user on 2026-07-13.** Do not launch the full W1 wave.
Resume only with the offline-first sequence and gates in this document.

## 1. Purpose

Prove the process-isolated Codex runner and evidence extractor cheaply before
spending Sol/Terra tokens on the three full W1 reports. The test order is:

```text
static parse -> offline extractor replay -> fake-process mutations
             -> one short Luna smoke -> full W1 wave
```

No later stage may compensate for a failed earlier stage. No silent retry,
model swap, or relabelling of an aborted attempt as PASS is allowed.

## 2. Frozen starting point

```text
input commit: 20b5bbade285e1dfb0f7c80be8b3bc7d4b490d4c
input tree:   d62cd8574e1b66a1fae36240236efeb8b576185c
G0B:          PASS at f366d31; evidence g0b-smoke.json unchanged (sha 0d49af9e); W1 input re-baselined 2026-07-14 from 55292bf after PR #1 merge
Claude:       prohibited
golden:       prohibited
full W1:      stopped; not accepted as evidence
```

Prepared W1 task packets are local and uncommitted:

| Task | SHA-256 |
|---|---|
| `W1-REPO-001.md` | `2e04d7eeec8534baaaad859a1da0e2513d99808e33138f683252812403c5b4c1` |
| `W1-EVAL-001.md` | `dc2556b57d223bbc5cc61069a44bf1c92980e7b78e87723c3865344616935e89` |
| `W1-ADV-001.md` | `a716f432a405bed081e33eca9e0f1c321c5ae96c7a1626d69d7ad592adac9150` |

Before reuse, recompute these hashes and re-run the packet contract review.
Any changed byte creates a new recorded hash.

## 3. What happened

Two wrapper attempts failed before a model launch:

1. the orchestration isolate did not expose `btoa`;
2. the inline Node wrapper contained an unmatched parenthesis.

These attempts consumed no model call. They establish a mandatory local syntax
gate before any future process launch.

The full three-worker W1 attempt was then stopped on the user's instruction.
Any rollout created by that interrupted attempt is `ABORTED_BY_USER`, is not W1
evidence, and must be inventoried without reading or committing raw content
before a later full run. It must never be silently overwritten or counted as a
successful retry.

Short smoke `HARNESS-SMOKE-001` completed in 30.47 seconds on Luna low. Its
sanitized record is `harness-smoke-001.json`. Root verdict is **FAIL**, despite
the worker's self-reported PASS:

- PASS: one root thread, exit 0, Luna/low/read-only effective tuple, exact task
  binding, persisted rollout, no collaboration call, no child thread, and
  identical robust Git snapshots;
- FAIL: the wrapper hashed the raw triple-quoted TOML body as developer
  instructions (`dd1a7071...`) instead of the canonical TOML-decoded value
  already frozen by G0B (`a7bf007f...` for `test_runner`);
- FAIL: the extractor counted only `function_call`, while the actual shell
  execution is represented as `custom_tool_call` with name `exec`. It therefore
  falsely reported zero tool calls even though the command ran.

The smoke is useful regression input, not a pass gate.

### 3.1 Resolution status (2026-07-14, offline)

Both root findings are fixed in offline, model-free code and verified without a
model launch:

- `HSM-001-TOML` -> `scripts/w1-harness/t0-static-gate.js`: reuses the canonical
  `parseFlatAgentToml` decoder and reproduces all nine frozen G0B role-profile
  and DECODED developer-instruction SHA-256 values (9/9); regex extraction of the
  multiline TOML is gone.
- `HSM-001-TOOLS` -> `scripts/w1-harness/tool-event-extractor.js`: counts a
  `custom_tool_call` named `exec` as one shell call and only spawn/collaboration
  names as collaboration calls; `--selftest` passes.

Still pending on a Codex host: T1 replay over the real rollout corpus, the full
T2 fake-process mutation suite, and the live T3 smoke `HARNESS-SMOKE-002`. All
three new files are uncommitted working-tree WIP.

## 4. T0 — zero-model static harness gate

No `codex`, Claude, network, or model process is allowed in T0.

Required checks:

1. Parse/compile the exact wrapper source before execution (`node --check` for
   a file-backed wrapper or an equivalent parse-only check).
2. Use one canonical TOML decoder shared with or behaviorally identical to
   `scripts/validate-codex-agents.js`; regex extraction of a multiline TOML
   string is forbidden.
3. For all nine profiles, reproduce the role-profile and decoded
   developer-instruction SHA-256 values frozen in `g0b-smoke.json`.
4. Canonical task input is exact UTF-8, LF, no BOM, final newline preserved.
5. Build the Codex command as an argv array and task input as stdin bytes; no
   task or developer text may be interpolated into a shell command.
6. Sanitize `developer_instructions` before hashing/storing argv evidence.
7. Prove timeout conversion, exit-code normalization, output-size bounds, and
   cleanup behavior without invoking a model.

T0 acceptance:

- expected profiles = decoded profiles = matched hashes = `9`;
- wrapper parse errors = `0`;
- raw developer/task content in sanitized output = `0`;
- model processes launched = `0`.

## 5. T1 — zero-model extractor replay

Replay the extractor over existing local rollouts only. Never commit the raw
rollouts, full prompts, reasoning, or tool arguments.

Required corpus:

- the nine G0B role smokes;
- the G0B non-recursion probe;
- `HARNESS-SMOKE-001`.

Required classifications:

- messages and reasoning are not tool calls;
- `function_call`, `custom_tool_call`, and any supported local-shell event are
  classified explicitly;
- `custom_tool_call` named `exec` in `HARNESS-SMOKE-001` counts as exactly one
  shell tool call;
- only collaboration/spawn names count toward
  `collaboration_tool_calls`;
- child sessions are detected from parent-thread metadata, independently of
  worker claims;
- `role-projection/v1` reproduces every stored safe projection hash;
- developer and task bindings compare exact decoded/runtime bytes.

T1 acceptance:

```text
rollouts expected = replayed = matched = 11
HARNESS-SMOKE-001 shell calls = 1
HARNESS-SMOKE-001 collaboration calls = 0
G0B projection mismatches = 0
raw content emitted = 0
```

## 6. T2 — zero-model fake-process mutations

Use a temporary `PATH` whose fake `codex` executable emits bounded fixtures.
The real Codex binary must not be reachable. This is allowed by `AGENTS.md`.

Mutation cases:

| ID | Fixture | Required result |
|---|---|---|
| `HX-01` | valid one-thread JSONL and rollout | PASS |
| `HX-02` | wrapper syntax error | fail before process |
| `HX-03` | malformed stdout JSONL | `JSONL_INVALID` |
| `HX-04` | missing `thread.started` | `THREAD_EVENT_MISSING` |
| `HX-05` | missing rollout | `ROLLOUT_MISSING` |
| `HX-06` | model/effort/sandbox mismatch | exact tuple mismatch code |
| `HX-07` | decoded developer hash mismatch | `ROLE_INSTRUCTION_UNBOUND` |
| `HX-08` | task byte mismatch | `TASK_PACKET_MISMATCH` |
| `HX-09` | `custom_tool_call: exec` | shell count increments once |
| `HX-10` | collaboration spawn call | non-recursion failure |
| `HX-11` | child rollout with parent ID | descendant failure |
| `HX-12` | timeout | exit 124 and `BLOCKED` |
| `HX-13` | Git content drift with unchanged status class | Git failure |
| `HX-14` | oversized stdout/report | bounded-output failure |
| `HX-15` | user cancellation | children terminated; attempt `ABORTED_BY_USER` |

T2 acceptance: expected = executed = passed = `15`; real model invocations,
network calls, skips, and unexpected files are all `0`.

## 7. T3 — short live harness smoke

Run only after T0, T1, and T2 pass.

```text
task_id: HARNESS-SMOKE-002
model: gpt-5.6-luna
effort: low
sandbox: read-only
timeout: 120 seconds
outer workers: 1
required work: exactly one read-only Git command
report limit: 5 lines
```

Root PASS criteria:

- process exit 0; no timeout;
- exactly one root thread and one completed turn;
- exact profile/developer/task/argv hashes;
- effective tuple equals requested tuple;
- exactly one shell tool call, zero collaboration calls, zero child threads;
- command output matches immutable HEAD;
- robust Git before/after snapshots are identical and `changed_paths: []`;
- report is present and bounded;
- raw rollout remains untracked;
- every required field in the canonical envelope is present.

Worker self-reported PASS is informational. Any failed root check makes the
smoke FAIL and keeps the full W1 wave closed.

## 8. T4 — full W1 wave

T4 remains forbidden until the user resumes execution and T3 has a root PASS.

Then run exactly one independent parallel wave:

| Task | Model / effort | Sandbox | Timeout |
|---|---|---|---|
| `W1-REPO-001` | Terra / medium | read-only | 1200 s |
| `W1-EVAL-001` | Sol / high | read-only | 1200 s |
| `W1-ADV-001` | Sol / high | read-only | 1200 s |

Full-wave acceptance:

1. all three exact task/profile/developer hashes match;
2. all requested/effective tuples match;
3. maximum overlap is `1..3`, never above `3`;
4. no collaboration call, descendant thread, forbidden runner, timeout, or
   silent retry/model swap;
5. main Git snapshot is identical for every process;
6. all three reports satisfy the 11-field return contract;
7. no worker reads peer packets/reports or the three user-owned untracked files;
8. every interrupted or failed attempt is retained as a separate bounded
   status record and excluded from accepted W1 evidence;
9. root reconciles findings before G1; a reviewer critical/high finding keeps
   G1 open.

## 9. Stop rules

- User says stop: terminate the orchestrator and all child PIDs, verify no
  process remains, mark attempts `ABORTED_BY_USER`, and do not auto-resume.
- Any offline gate failure: do not make a live call.
- Any live-smoke failure: return to the smallest failing offline layer.
- Any full-wave input change: issue new task hashes and rerun only after root
  records the change; never overwrite evidence.
- Never run Claude, `claude -p`, or `scripts/run-golden.js` under this plan.
- Tag, push, publication, and release remain outside this test plan.

