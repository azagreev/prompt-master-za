# Installing Prompt Master

**English** · [Русский](installation.ru.md) · [← back to README](../README.md)

Prompt Master was written as a Claude skill. Since v1.34 the same canonical runtime is reachable through separate host-specific entry points: the Claude Code / Cowork plugin, a claude.ai ZIP upload, a Codex repository skill, and a Codex plugin. `SKILL.md` and `references/` are never copied into a separate Codex implementation — every entry point resolves to the same files under `plugins/prompt-master/skills/prompt-master/`.

## Contents

- [Requirements](#requirements)
- [Claude Code and Cowork — plugin marketplace](#claude-code-and-cowork--plugin-marketplace)
- [claude.ai — ZIP upload](#claudeai--zip-upload)
- [Claude Code — manual skills directory](#claude-code--manual-skills-directory)
- [ChatGPT and Codex — plugin ZIP upload](#chatgpt-and-codex--plugin-zip-upload)
- [Codex — pick exactly one mode](#codex--pick-exactly-one-mode)
- [Keeping it up to date](#keeping-it-up-to-date)
- [When a version looks stuck](#when-a-version-looks-stuck)
- [Building the bundle yourself](#building-the-bundle-yourself)

---

## Requirements

Using the skill needs nothing beyond your host: Claude Code, Cowork, claude.ai, or Codex.

Extra tooling is only needed if you build or test the repository yourself:

| You want to | You need |
|---|---|
| Build the ZIP bundle from a clone | PowerShell 7 (`pwsh`) — cross-platform, not preinstalled on macOS or Linux |
| Attach that bundle to a GitHub release | GitHub CLI (`gh`), authenticated |
| Run the validation and test scripts | Node.js |

Codex commands below were verified against `codex-cli 0.144.1`.

---

## Claude Code and Cowork — plugin marketplace

This is the shortest path and the one to prefer.

In the Claude Code terminal:

```bash
# Add the marketplace from GitHub
/plugin marketplace add azagreev/prompt-master-za

# Install the plugin
/plugin install prompt-master@prompt-master
```

In Cowork, the same thing through the interface: **Customize → Browse plugins → Personal → + → Add marketplace from GitHub →** `azagreev/prompt-master-za`, then install **prompt-master**.

Claude Code CLI and the desktop app are separate installations with separate plugin stores. Installing in one does not install in the other.

---

## claude.ai — ZIP upload

Each release carries the bundle twice, byte for byte the same: `prompt-master-<version>.zip` and `prompt-master-<version>.skill`.

1. Take the ready bundle from the [latest release](https://github.com/azagreev/prompt-master-za/releases/latest), or [build it yourself](#building-the-bundle-yourself) from a clone.
2. **New skill** (prompt-master is not installed yet): upload `prompt-master-<version>.zip` or `prompt-master-<version>.skill` — either works. Claude's help: "Drop in your ZIP file or browse for it. You can also add a `.skill` file, or a single `.md` file whose frontmatter has the `name` and `description` fields." ([claude.com/docs/skills/how-to](https://claude.com/docs/skills/how-to), checked 2026-12-09.) In claude.ai, click **Plugins** in the sidebar, click **Add**, then select **Upload plugin**, and upload the file. If you still see **Customize** instead, go to **Customize → Skills**, click **+**, click **+ Create skill**, then select **Upload a skill**. (Source: [Use Skills in Claude](https://support.claude.com/en/articles/12512180-use-skills-in-claude), checked 2026-12-09.)
3. **Update an installed skill** (the **Update** button on prompt-master): upload `prompt-master-<version>.skill`. This comes from the owner's experience on 2026-12-09, not from Claude's help, which does not describe the Update form: dragged into **Update**, the release `.zip` was refused with "invalid file type", while the same archive as `.skill` was accepted. If `.skill` is refused too, delete the old skill and add the new one as in step 2.

The archive holds one folder, `prompt-master/`, with `SKILL.md` and `references/` inside it. Claude's help requires this: "The ZIP should contain the skill folder as its root (not a subfolder)" and "Ensure the folder name matches your skill's name"; files directly in the ZIP root are marked "Incorrect structure" ([How to create custom skills](https://support.claude.com/en/articles/12512198-how-to-create-custom-skills)). Release archives before v1.76.1 kept `SKILL.md` at the ZIP root — the incorrect structure; take v1.76.1 or later.

Each release also carries a `.sha256` checksum next to each file (`prompt-master-<version>.zip.sha256`, `prompt-master-<version>.skill.sha256`; the two digests are equal). Verify the one you upload if you care where the file came from:

```bash
sha256sum -c prompt-master-<version>.zip.sha256
sha256sum -c prompt-master-<version>.skill.sha256
```

This upload path is also a way around marketplace caching: the ZIP is built directly from the tagged runtime tree — `package-skill.ps1 -Upload` refuses to publish unless HEAD is the commit the tag names and every archive entry `prompt-master/<file>` is the blob that tag's tree carries and the `.skill` is the ZIP's exact bytes — so it never depends on a stale marketplace clone.

---

## Claude Code — manual skills directory

```bash
git clone https://github.com/azagreev/prompt-master-za.git
cp -r prompt-master-za/plugins/prompt-master/skills/prompt-master ~/.claude/skills/prompt-master
```

The skill directory must contain `SKILL.md` and `references/` at its root — copying the path above gives you exactly that.

---

## ChatGPT and Codex — plugin ZIP upload

From v1.79.2 each release also carries `prompt-master-<version>-openai-plugin.zip` (+ `.sha256`): a ChatGPT/Codex plugin package, not a skill archive. Its root holds `plugin.json` (the portable Agent Plugins manifest, tracked as `packaging/openai-plugin/plugin.json`) and the skill sits under `skills/prompt-master/`, the layout OpenAI's [Plugin structure](https://developers.openai.com/plugins/build/plugins#plugin-structure) describes. The skill files are byte for byte the ones in the skill archive; `package-skill.ps1 -Upload` refuses to publish otherwise.

The skill archive and its `.skill` twin have no plugin manifest, so they are not a plugin package for ChatGPT. On 2026-12-11 the owner gave ChatGPT's Plugin Creator a package of this layout, built by hand from 1.79.0: it was accepted as a private plugin (`scope=USER`, `discoverability=PRIVATE`), showed up enabled in ChatGPT's plugin settings, and Codex Desktop registered `prompt-master:prompt-master`. That is the evidence for this path; OpenAI's help does not describe a personal ZIP upload step by step.

- Give `prompt-master-<version>-openai-plugin.zip` to Plugin Creator and ask it to create a private plugin from it.
- The package has no `hooks/`: the optional multi-agent hook is in the Git-installed plugin only (OpenAI: installing a plugin on the web does not deploy hook scripts, [Plugins](https://learn.chatgpt.com/docs/plugins)).
- Do not keep this upload and the [Codex Git marketplace](#mode-b--installed-codex-plugin) install active at the same time: Codex then lists two `prompt-master` skills.
- In the owner's run, `codex plugin list --marketplace created-by-me-remote` (Codex CLI 0.172.0) showed nothing and `codex plugin add prompt-master@created-by-me-remote` failed with `not found`, although the plugin was installed. Check the result in ChatGPT's plugin settings and in Codex Desktop, not with that CLI command.

---

## Codex — pick exactly one mode

Codex does not merge skills that share a name. If a repository entry and an installed plugin are both active, the selector shows two separate `prompt-master` entries. Choose one of the two modes below.

### Mode A — repository discovery

For working inside a clone:

```bash
git clone https://github.com/azagreev/prompt-master-za.git
cd prompt-master-za
codex
```

Codex scans `.agents/skills/` from the working directory up to the repository root. The entry at `.agents/skills/prompt-master` points to the canonical runtime in `plugins/prompt-master/skills/prompt-master`.

- Explicit invocation: `$prompt-master`.
- Implicit invocation: ask in natural language to write, fix or adapt a prompt; Codex matches the request against the skill's `description`.
- Skill file changes are detected automatically. If the skill does not appear in the selector, restart Codex.
- This mode discovers the skill without requiring you to trust a plugin hook.

### Mode B — installed Codex plugin

In the Codex app, open the **Plugins** screen, add the GitHub marketplace `azagreev/prompt-master-za` and install **prompt-master**. The equivalent CLI flow:

```bash
# Add the Git marketplace snapshot
codex plugin marketplace add azagreev/prompt-master-za

# Install <plugin>@<marketplace>
codex plugin add prompt-master@prompt-master

# Check what is installed
codex plugin list
```

The plugin uses `.codex-plugin/plugin.json`; the existing `.claude-plugin/marketplace.json` serves as a compatible catalogue. **The skill ZIP / `.skill` from Releases is not a Codex installation path;** the plugin package for an upload is `prompt-master-<version>-openai-plugin.zip` ([above](#chatgpt-and-codex--plugin-zip-upload)).

### Removing the duplicate

To keep repository mode, remove the installed plugin:

```bash
codex plugin remove prompt-master@prompt-master
```

To keep installed-plugin mode while working inside a clone, disable the repository skill in `~/.codex/config.toml` (use an absolute path):

```toml
[[skills.config]]
path = "/absolute/path/to/prompt-master-za/.agents/skills/prompt-master/SKILL.md"
enabled = false
```

Open a new Codex session afterwards and confirm there is exactly one `prompt-master` selector.

### Hook trust in Codex

The installed plugin ships a `UserPromptSubmit` hook. Codex shows the command of a non-managed hook and asks you to trust it before it runs. This is visible and entirely optional:

- the hook only adds advisory `additionalContext` when a request both asks for a prompt and targets a multi-agent runtime;
- it stays a no-op for every other request and should not block prompt submission;
- declining or skipping it leaves `$prompt-master` fully working — the core behaviour lives in `SKILL.md` and `references/`.

---

## Keeping it up to date

### Claude Code and Cowork

Official Anthropic marketplaces have auto-update enabled by default. Third-party marketplaces — including this one — have it **disabled** by default.

- **Turn auto-update on once (recommended):** `/plugin` → **Marketplaces** → `prompt-master` → enable **auto-update**, or the equivalent toggle on the marketplace page in Cowork.
- **Update manually:** `/plugin marketplace update prompt-master`, then `/reload-plugins` (or restart the session).
- Update the CLI and the desktop app separately. They keep separate stores.

### Codex

- **Repository mode:** `git pull`. Codex detects skill changes automatically; restart only if the skill does not reappear.
- **Installed plugin:** `codex plugin marketplace upgrade prompt-master` refreshes the configured Git marketplace snapshot. The installed plugin is itself a cached snapshot, so reinstall it to pick up changed plugin files:

  ```bash
  codex plugin remove prompt-master@prompt-master
  codex plugin add prompt-master@prompt-master
  ```

- No automatic-update behaviour is claimed here for Codex app/CLI `0.144.1`. Check the installed state with `codex plugin list`.

After reinstalling or adding local preferences, validate the actual plugin directory reported by `codex plugin list`. Run this from the repository clone, first against the staged source and then against the installed cache:

```bash
node scripts/test-codex-layout.js --plugin-root /absolute/path/to/prompt-master
```

This checks the selected directory's plugin metadata, runtime inventory, skill frontmatter and the project's 24,000-byte `SKILL.md` body budget. The repository's 29-check safe gate validates tracked source; it does not inspect a separately personalized global cache. A green source gate does not replace this installation check.

---

## When a version looks stuck

After a new release the **Update** button can look active and do nothing, because it compares a stale local clone against itself.

Escalate in this order:

1. `/plugin marketplace update prompt-master` → `/reload-plugins`.
2. Reinstall the plugin. In our own runs, enabling auto-update refreshed the marketplace clone but not always the installed plugin cache, so a reinstall was still needed to pick up new files. This is not documented Claude Code behaviour — treat it as a workaround, not a rule.
3. Full refresh: `/plugin marketplace remove prompt-master` → `/plugin marketplace add azagreev/prompt-master-za` → `/plugin install prompt-master@prompt-master` → `/reload-plugins` → restart the session.
4. Bypass the marketplace entirely with the [ZIP upload](#claudeai--zip-upload).

Slash commands such as `/plugin` are a Claude Code terminal feature. In the Cowork chat, use the plugin interface described above instead.

### Verifying what is actually running

Compare four sources. If they disagree, the plugin cache is the usual culprit:

| Source | What it tells you |
|---|---|
| The `/plugin` interface | What the host thinks is installed |
| `~/.claude/plugins/installed_plugins.json` | The recorded `version` and the `installPath` of the cache directory |
| The directory at that `installPath` | The files actually being loaded |
| The marketplace clone's git HEAD vs the [latest release](https://github.com/azagreev/prompt-master-za/releases/latest) | Whether the clone is behind |

---

## Building the bundle yourself

```bash
git clone https://github.com/azagreev/prompt-master-za.git
cd prompt-master-za
pwsh ./scripts/package-skill.ps1
```

The script reads the version from `plugins/prompt-master/.claude-plugin/plugin.json`, archives the canonical skill directory `plugins/prompt-master/skills/prompt-master` as the folder `prompt-master/` at the root of the archive (every entry is `prompt-master/...`, including `prompt-master/SKILL.md`; the folder name equals `name` in `SKILL.md`) — the structure claude.ai's skill upload requires, see [above](#claudeai--zip-upload) — and writes:

```text
dist/prompt-master-<version>.zip
dist/prompt-master-<version>.zip.sha256
dist/prompt-master-<version>.skill
dist/prompt-master-<version>.skill.sha256
dist/prompt-master-<version>-openai-plugin.zip
dist/prompt-master-<version>-openai-plugin.zip.sha256
```

The `.skill` is a byte-for-byte copy of the ZIP. The build checks both digests. Git ignores `dist/`. The archive contains the files listed in `plugins/prompt-master/runtime-manifest.json` and a copy of that manifest at `prompt-master/references/runtime-manifest.json`. The standalone loader uses this copy after extraction. Wildcards are rejected. The plugin package holds `packaging/openai-plugin/plugin.json` as `plugin.json` and the same files under `skills/prompt-master/` ([ChatGPT and Codex](#chatgpt-and-codex--plugin-zip-upload)).

| Flag | Effect |
|---|---|
| `-DryRun` | Show what would happen, write nothing |
| `-AllowDirty` | Allow building an uncommitted runtime tree for local checks. Not compatible with `-Upload` |
| `-Upload` | Attach the ZIP, the `.skill`, the plugin package and their checksums to the existing GitHub release `vX.Y.Z` via `gh release upload`. Always requires a clean tree |
