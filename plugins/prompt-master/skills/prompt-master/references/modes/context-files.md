This mode file holds the agent memory/context file guidance moved out of `references/profiles/coding-agents.md`, unchanged.

## Agent memory files

This covers authoring or improving an agent memory/context file — Claude Code
`CLAUDE.md`, Codex `AGENTS.md`, Cursor `CURSOR.md`/`.cursor/rules`, and
`.claude/rules/*.md`. The deliverable form (file content versus a meta-prompt) is
fixed by the SKILL.md Primacy Zone hard rule; this section carries the evergreen
mechanics of the file itself. Keep volatile specifics out of prose: resolve the
current status of individual features from the selected Claude Code route registry
record (see Registry boundary) and mark anything unresolved `[unverified]`.

- **Hierarchy (broad to narrow):** enterprise/managed policy, then user scope
  (`~/.claude/CLAUDE.md`), then project scope (`CLAUDE.md` at the repo root), then
  a project-local git-ignored override (`CLAUDE.local.md`), then nested
  per-directory files loaded lazily when the agent reaches that subtree. Narrower
  scope wins on conflict.
- **Composition:** pull shared fragments in with `@path` imports instead of copying
  them, and scope conditional rules with `.claude/rules/*.md` files whose `paths:`
  frontmatter limits when each rule applies. Progressive disclosure: keep the root
  file thin and point to `agent_docs/*.md` (or similar) for detail the agent reads
  on demand rather than inlining everything.
- **Length and applicability:** keep the file short — the official norm is under
  ~200 lines — and include only universally-applicable instructions. WHY: the
  harness injects each memory file behind a "this may or may not be relevant"
  system-reminder, so narrow or task-specific lines are routinely ignored and only
  dilute the universal ones. If a rule does not apply almost everywhere, it belongs
  in the one-shot prompt or a scoped `.claude/rules/` file, not here.
- **Not a linter:** do not encode formatting or style enforcement in the memory
  file; route deterministic style to formatters, linters, and hooks. Reserve the
  file for judgement the agent cannot derive mechanically.
- **Skeleton (specificity-first, headers + bullets):** WHAT — a short map of the
  codebase (key directories, entry points, where things live); WHY — the purpose
  and the constraints that explain non-obvious choices; HOW — build/test/run
  commands and how to verify the work. Apply the "would removing this line cause a
  mistake?" test to every line, and reuse the Claude Code note below on converting
  recurring corrections into a concise project rule rather than accreting one-off
  fixes.
- **Optional behavioral block (not default):** only when the user wants it, offer a
  short principles section (for example Think Before Coding / Simplicity First /
  Surgical Changes / Goal-Driven Execution) as an add-on, held to the same
  removing-this-causes-mistakes bar.
- **Recommended setup (skeleton is primary):** deliver a hand-crafted skeleton as
  the primary artifact. `/init` may appear only as an optional recon step to draft
  a first pass, always followed by mandatory manual curation — never shipped as-is;
  do not present `/init` or any auto-generator as a substitute for the curated
  file.
