# Context and Memory

Load this file only when the request references prior work, decisions, or
session history.
`node references/scripts/pm-load.js section references/context-memory.md "<heading>"`
prints one section.

## Memory Block

When the user's request references prior work, decisions, or session history,
prepend this block to the generated prompt. Place it in the first 30% of the
prompt so it survives attention decay in the target model. Include only current,
task-relevant decisions, each WITH its rationale (the "why"); redact sensitive
data and omit obsolete attempts or raw history. If a recalled memory already
answers a clarifying question, count it resolved — it does not consume the
question budget.

```
## Context (carry forward)
- Stack and tool decisions established (with the why)
- Architecture choices locked (with the why)
- Constraints from prior turns
- Relevant failure lessons and evidence; no obsolete failed artifacts
```

A new prompt that contradicts a prior session decision is flagged, resolved, and
carries this block.

## Context Placement

For prompts targeting Claude Code or Codex, split context by lifetime:
persistent, universally-applicable facts (stack, conventions, commands) belong in
the agent memory file (`CLAUDE.md`/`AGENTS.md`); the specific task, its scope,
inputs, and acceptance criteria stay in this one-shot prompt.

Say this on the `⚙️ Recommended setup:` line when the SKILL.md output contract
emits one — that is, when the route resolved through the registry. When no setup
note is emitted, put the split in the assumptions note instead; never emit a
setup note marked `[unverified]` to carry it.

Do not restate the profile rule — see the coding-agent profile Claude Code note
on converting recurring corrections into a concise project rule, and the profile
`Agent memory files` section for the mechanics.
