Agent memory/context file guidance for the coding-agent profile. The shared part
is host-neutral; per-host loading mechanics live in the `###` sections, verified
against vendor documentation (quotes and dates in `docs/sources.md`).

## Agent memory files

Covers writing or improving a persistent instruction file a coding agent
loads by itself at the start of a run. The deliverable form (file content versus
a meta-prompt) is fixed by the SKILL.md Primacy Zone hard rule; this section
carries the mechanics. Resolve volatile specifics from the selected route
registry record (see Registry boundary), never from prose, and mark anything
unresolved `[unverified]`.

**Routing:** resolve the host from the file name the user gave or the tool they
named, then apply that host's section below. A mechanism absent from the
target host's documentation is `[unverified]` there, never a default.

### Host-neutral core

- **Skeleton (specificity-first, headers + bullets):** WHAT — a short map of the
  codebase (key directories, entry points, where things live); WHY — the purpose
  and the constraints that explain non-obvious choices; HOW — build/test/run
  commands and how to verify the work.
- **Curation test:** for every line ask whether removing it would cause a
  mistake; if not, cut it. Fold a repeated correction into one durable project
  rule instead of appending one-off fixes.
- **Length and applicability:** keep the file short, carry only instructions that
  apply almost everywhere, and point to detail files read on demand instead of
  inlining them. WHY: the harness injects the file as context, not as enforced
  configuration, so narrow lines are routinely ignored and dilute the universal
  ones. Scope anything narrower with the host's path-scoping mechanism, or leave
  it in the one-shot prompt.
- **Not a linter:** do not encode formatting or style enforcement here; route
  deterministic style to formatters, linters, and hooks. Reserve the file for
  judgement the agent cannot derive mechanically.
- **Optional behavioral block:** only on request, add a short principles section
  (Think Before Coding / Simplicity First / Surgical Changes / Goal-Driven
  Execution), held to the same bar.
- **Recommended setup:** the hand-crafted skeleton is the primary artifact; an
  auto-generator may serve only as a recon pass followed by manual curation,
  never shipped as-is.

### Claude Code

- **Files:** `CLAUDE.md` at the project root (or `.claude/CLAUDE.md`), user-scope
  `~/.claude/CLAUDE.md`, an organization-managed policy file, and a git-ignored
  `CLAUDE.local.md` for personal project notes.
- **Loading:** `CLAUDE.md` and `CLAUDE.local.md` load from the working directory
  and every directory above it, concatenated "from the filesystem root down to
  your working directory" rather than overriding each other, with
  `CLAUDE.local.md` appended after `CLAUDE.md` in the same directory. Files in
  subdirectories "are included when Claude reads files in those subdirectories" —
  lazily, not at launch.
- **Composition:** `@path/to/import` pulls another file in (relative or absolute,
  recursive to a maximum depth of four hops; a path inside backticks stays
  literal). `.claude/rules/*.md` holds topic files; a `paths:` frontmatter list of
  globs scopes a rule to matching files, and a rule without `paths` loads every
  session.
- **Length:** the documented target is under 200 lines per file; longer files
  "consume more context and reduce adherence".
- Claude Code reads `CLAUDE.md`, not `AGENTS.md`; to keep one source of truth,
  import `AGENTS.md` from `CLAUDE.md` rather than duplicating it.

### Codex

- **Chain:** in each directory Codex "checks for `AGENTS.override.md`, then
  `AGENTS.md`, then any fallback names in `project_doc_fallback_filenames`". The
  same override-first order applies in the Codex home directory (`~/.codex` unless
  `CODEX_HOME` is set), which supplies cross-repository defaults.
- **Traversal:** "Starting at the project root (typically the Git root), Codex
  walks down to your current working directory." Files are concatenated from the
  root down, and ones "closer to your current directory override earlier guidance
  because they appear later in the combined prompt" — so put general rules high in
  the tree and specific ones next to the code.
- **Size:** Codex "stops adding files once the combined size reaches the limit
  defined by `project_doc_max_bytes` (32 KiB by default)" and skips empty files.
  A file past the budget is simply not loaded; keep the whole chain inside it.
- **Not documented:** no import syntax and no per-path rules directory for these
  files; treat both as `[unverified]` here rather than carrying them over.
- **Refresh and diagnose:** discovery happens once per run or launched session.
  After edits, start a new run/session in the intended directory. Check the
  actual workspace root and `CODEX_HOME`, empty files, override precedence,
  fallback spelling, and the combined byte budget before adding stronger wording.
  Referencing another file does not prove its instructions were loaded. Inspect
  available instruction-source logs or request a source summary in an authorized
  session; do not start a live model runner merely to test this artifact.

Source: [Instruction discovery and troubleshooting](https://learn.chatgpt.com/docs/agent-configuration/agents-md).

### Grok Build (formerly Cursor)

Grok Build has two surfaces that read rule files differently; ask which one, or
write for both.

- **Agents Window (desktop, the former Cursor):** project rules "live in
  `.cursor/rules` as `.mdc` files and are version-controlled"; a plain `.md` file
  placed there "is ignored". Rule frontmatter `description`, `globs`, and
  `alwaysApply` selects how the rule attaches — always, on the agent's judgement
  from the description, on a file-pattern match, or by `@`-mention.
- **Terminal UI (`grok`):** reads `AGENTS.md` from the repository root down to the
  working directory and every `*.md` file in `.grok/rules/`. It "does not load
  `.mdc` files at all", and frontmatter such as `globs` or `alwaysApply` is
  stripped, so every rule loads in every session.
- **Both surfaces:** `AGENTS.md`, "which both surfaces read". In the Agents Window
  a nested file applies "when working with files in that directory or its
  children"; the Terminal UI loads the files from the repository root down to
  the working directory, deeper files winning on conflicts. Default to `AGENTS.md` when the surface is unknown; offer
  `.cursor/rules/*.mdc` only for scoped rules in the Agents Window, and a
  `.grok/rules/*.md` copy only for the Terminal UI.
- **`CURSOR.md`:** not documented on either rules page. Accept it as a
  user-named file when the user asks for that name, put the real mechanics in
  `AGENTS.md` or `.cursor/rules`, and do not claim Grok Build loads `CURSOR.md`
  automatically. `.cursorrules` is likewise undocumented; do not present it as
  supported.

Sources: [Rules in the Agents Window](https://docs.x.ai/build/agents-window/rules),
[AGENTS.md in the Terminal UI](https://docs.x.ai/build/features/project-rules).

### Devin Desktop (formerly Windsurf)

Devin Desktop has no Grok Build surfaces; do not ask about the Agents Window or
the Terminal UI.

- **`AGENTS.md`:** read as always-on rules at the workspace root and in each
  directory between the root and the one the agent works in; `AGENTS.local.md` holds personal
  rules kept out of version control.
- **`.devin/rules/*.md`:** one rule per file, with `trigger` frontmatter:
  `always_on` (every session), `glob` with `globs:` (when the agent works with
  matching files), `model_decision` (when the agent decides the rule's
  description is relevant), or `manual` (only when invoked). Write the `trigger:` line
  whenever you write a file here. `.devin/global_rules.md` is a single always-on
  file.
- **Legacy names:** `.windsurf/rules/*.md`, `.windsurf/global_rules.md`, and
  `.windsurfrules` are imported by default. When the user asks for a Windsurf
  rules file, write `.devin/rules/<name>.md` and mention the legacy path only if
  the repository already uses it.

Source: [Devin Local customizations](https://docs.devin.ai/desktop/devin-local/customizations).
