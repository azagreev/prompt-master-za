# Tool Profiles — routing and compatibility index

Choose exactly one row, load its one **Primary profile**, and resolve its **Fact
lookup** in [facts/index.json](facts/index.json). The index is the sole source of
route aliases/defaults and shard inventory. `pm-load.js route` takes a registry alias:
the row's **Fact lookup** alias or one the row or its profile names. A model
name that is not an alias goes to `--record <record id>` on such an alias. A simple request loads no other
profile bundle. Only an explicit composite may load the row's single **Add-on**.
Provider facts, current defaults, availability, channels, and status dates do
not live here. Version-like strings in **Match** are compatibility aliases only,
never selection, default, availability, or status claims.

Every primary bundle is self-contained. If a route/fact/profile is missing or
unreadable, load [decompiler-fallback.md](profiles/decompiler-fallback.md) and do
not recreate it from memory. `none (evergreen-only)` means the route has no volatile
provider/model fact; verify capabilities locally and never invent a registry
record.

### OpenAI surface tie-break

Resolve the receiving surface before selecting an OpenAI-family row. ChatGPT,
OpenAI, GPT, or a model name alone does not distinguish Chat, Work, Codex, and
API. Use the surface question/fallback contract in `SKILL.md`; never cross from
a user-facing prompt to Codex configuration or API request syntax silently.
The execution mode is resolved after the surface, not with it: see
`## Execution Mode` in [agentic.md](agentic.md).
After resolving Chat versus Work, use `chatgpt chat` or `chatgpt work` from
the registry; `chatgpt` remains the unresolved-family compatibility alias.
ChatGPT deep research is already resolved to Work (`## Research-mode tie-break`).

### Presentation tie-break

Generic deck words mark the artifact type, not a route: presentation, deck,
slides, pitch deck, .pptx, «презентация», «преза», «слайды», «питч-дек»,
«колода», «доклад со слайдами». They load the presentation reference listed
among the conditional files in `SKILL.md` (Reference Files) and select no row
by themselves.

- Select the Gamma row only when Gamma is named ("a deck in Gamma", «презентация в Gamma»).
- With no named tool, ask the ordinary target question: "make me a deck for the board" or «сделай презентацию для совета» gets the target question, never the Gamma row.
- A deck for a named tool keeps that tool's row: "a presentation in Claude" uses the Claude row and still loads the presentation reference.
- "Copilot" alone stays GitHub Copilot, a coding tool; only Copilot in PowerPoint or PowerPoint Copilot is a deck tool.
- "Pitch" without "deck" (pitch an idea to the team, a podcast pitch; «питч» без «дек») and "keynote" in the sense of a talk («доклад», «выступление» without slides) are not triggers: they load nothing and keep the request's own row.

## Routing index

| Route (legacy-compatible) | Match / preserved aliases | Primary profile | Fact lookup | Add-on only for explicit composite |
|---|---|---|---|---|
| **Claude / Anthropic text** | Bare Claude, claude.ai, Claude API; named models resolve in registry | [hosted-text](profiles/hosted-text.md) | [route: `claude`](facts/index.json) | [research-browser](profiles/research-browser.md), Research only |
| **Claude frontier / long-horizon** | Explicit Fable or Mythos registry alias only | [hosted-text](profiles/hosted-text.md) | [route: `claude-frontier`](facts/index.json) | — |
| **Claude Advisor Tool** | Claude Advisor, advisor tool, bounded Claude checkpoint | [hosted-text](profiles/hosted-text.md) | [route: `advisor`](facts/index.json) | — |
| **Claude Managed Agents** | Claude Managed Agents, CMA, Anthropic Managed Agents, Plan Big Execute Small | [hosted-text](profiles/hosted-text.md) | [route: `managed-agents`](facts/index.json) | — |
| **ChatGPT Chat / Work** | Explicit Chat, Quick Chat, ChatGPT Work, or non-code ChatGPT app prompt after surface resolution | [hosted-text](profiles/hosted-text.md) | [route: `chatgpt`](facts/index.json) | [research-browser](profiles/research-browser.md), deep research only |
| **OpenAI API** | Explicit OpenAI API, Responses API, SDK/client request, endpoint, or request-field prompt | [hosted-text](profiles/hosted-text.md) | [route: `openai-api`](facts/index.json) | — |
| **OpenAI Responses Multi-agent** | Explicit Responses Multi-agent or OpenAI API multi-agent request | [hosted-text](profiles/hosted-text.md) | [route: `responses-multi-agent`](facts/index.json) | — |
| **OpenAI reasoning API** | Named OpenAI reasoning API record | [hosted-text](profiles/hosted-text.md) | [route: `openai-reasoning`](facts/index.json) | — |
| **Grok / xAI** | Grok, xAI — chat and API use, not Grok Build; named models resolve in registry | [hosted-text](profiles/hosted-text.md) | [route: `grok`](facts/index.json) | [research-browser](profiles/research-browser.md), research only |
| **Gemini / Google** | Gemini, Google AI Studio, Vertex; named models resolve in registry | [hosted-text](profiles/hosted-text.md) | [route: `gemini`](facts/index.json) | [research-browser](profiles/research-browser.md), grounded research only |
| **Kimi / Moonshot AI** | Kimi, Moonshot — chat and API use, not Kimi Code | [hosted-text](profiles/hosted-text.md) | [route: `kimi`](facts/index.json) | [research-browser](profiles/research-browser.md), research/swarm only |
| **Z.AI / BigModel GLM** | GLM, Z.AI, Z.ai, Zhipu, BigModel, chat.z.ai — chat and API use, not the Coding Plan | [hosted-text](profiles/hosted-text.md) | [route: `glm`](facts/index.json) | — |
| **Qwen / Alibaba** | Qwen, Alibaba model; named models resolve in registry | [hosted-text](profiles/hosted-text.md) | [route: `qwen`](facts/index.json) | — |
| **Ollama** | Ollama; local Llama, Mistral, Qwen, CodeLlama | [local-text](profiles/local-text.md) | `none (evergreen-only)` | — |
| **Llama / Mistral / open-weight** | Named Llama, Mistral, or open-weight variant | [local-text](profiles/local-text.md) | `none (evergreen-only)` | — |
| **DeepSeek** | DeepSeek; named models resolve in registry | [hosted-text](profiles/hosted-text.md) | [route: `deepseek`](facts/index.json) | — |
| **MiniMax** | MiniMax; no verified model alias, require current-doc verification | [hosted-text](profiles/hosted-text.md) | `none (evergreen-only)` | — |
| **Codex** | Explicit Codex app/CLI/IDE, repository work, code execution, or developer-tool task | [coding-agents](profiles/coding-agents.md) | [route: `codex`](facts/index.json) | — |
| **Claude Code** | Inside Claude Code or a Claude Code prompt | [coding-agents](profiles/coding-agents.md) | [route: `claude-code`](facts/index.json) | — |
| **GLM Coding Plan / ZCode** | GLM Coding Plan, ZCode, coding-plan endpoint, agentic repository work on GLM | [coding-agents](profiles/coding-agents.md) | [route: `zcode`](facts/index.json) | — |
| **Kimi Code / Kimi Code CLI** | Kimi Code, Kimi Code CLI, Kimi For Coding, kimi-for-coding, agentic repository work on a Kimi subscription | [coding-agents](profiles/coding-agents.md) | [route: `kimi code`](facts/index.json) | — |
| **Cortex Code** | Cortex Code, Snowflake Cortex | [coding-agents](profiles/coding-agents.md) | `none (evergreen-only)` | — |
| **Antigravity** | Antigravity, Google agentic IDE | [coding-agents](profiles/coding-agents.md) | [route: `antigravity`](facts/index.json) | — |
| **Grok Build (formerly Cursor)** | Grok Build, Grok Build TUI, grok CLI, Agents Window, Cursor, Cursor CLI, cursor-agent | [coding-agents](profiles/coding-agents.md) | `none (evergreen-only)` | — |
| **Devin Desktop (formerly Windsurf)** | Devin Desktop, Windsurf, Windsurf editor | [coding-agents](profiles/coding-agents.md) | `none (evergreen-only)` | — |
| **Cline** | Cline, Claude Dev | [coding-agents](profiles/coding-agents.md) | `none (evergreen-only)` | — |
| **GitHub Copilot** | GitHub Copilot inline completion | [coding-agents](profiles/coding-agents.md) | `none (evergreen-only)` | — |
| **Bolt / v0 / Lovable / Figma Make / Google Stitch** | Named no-code/low-code or UI generator | [builders-workflows](profiles/builders-workflows.md) | `none (evergreen-only)` | — |
| **Gamma / AI presentations** | Gamma, Gamma app, Gamma API | [builders-workflows](profiles/builders-workflows.md) | [route: `gamma`](facts/index.json) | — |
| **Devin / SWE-agent** | Devin, SWE-agent — autonomous agent, not Devin Desktop | [coding-agents](profiles/coding-agents.md) | `none (evergreen-only)` | — |
| **Perplexity** | Perplexity, Sonar, research/search Comet question | [research-browser](profiles/research-browser.md) | [route: `perplexity`](facts/index.json) | — |
| **Manus / multi-agent orchestrators** | Manus, web-research orchestrator, Comet mission | [research-browser](profiles/research-browser.md) | `none (evergreen-only)` | — |
| **Computer-Use / Browser agents** | Comet, Atlas, Claude in Chrome, browser agent | [research-browser](profiles/research-browser.md) | `none (evergreen-only)` | — |
| **Image AI — Generation** | Generate with Midjourney, GPT-image, SD, FLUX.2, SeeDream, Nano Banana, Grok Imagine | [media](profiles/media.md) | [route: `image`](facts/index.json) | — |
| **Image AI — Reference Editing** | Change/edit/modify an image or uploaded reference | [media](profiles/media.md) | [route: `image`](facts/index.json) | — |
| **ComfyUI** | ComfyUI node workflow | [media](profiles/media.md) | `none (evergreen-only)` | — |
| **3D AI** | Text-to-3D or game asset with Meshy, Tripo, Rodin | [media](profiles/media.md) | `none (evergreen-only)` | — |
| **3D AI — In-Engine** | Unity or Blender AI tooling | [media](profiles/media.md) | `none (evergreen-only)` | — |
| **Video AI** | Veo, Kling, Runway, Sora, LTX, Luma, Seedance, Grok Imagine, Omni Flash | [media](profiles/media.md) | [route: `video`](facts/index.json) | — |
| **Voice AI** | Voice, speech, or audio output; ElevenLabs | [media](profiles/media.md) | `none (evergreen-only)` | — |
| **Workflow AI** | Zapier, Make, n8n automation | [builders-workflows](profiles/builders-workflows.md) | `none (evergreen-only)` | — |
| **Prompt Decompiler** | Break down, adapt, simplify, or split an existing prompt | [decompiler-fallback](profiles/decompiler-fallback.md) | `none (evergreen-only)` | — |

## Agentic-binding tie-break

A harness that works a repository routes to
[coding-agents](profiles/coding-agents.md), never to a text profile, even when the
model behind it is the same one a chat row would select: Codex, Claude Code,
Cortex Code, Antigravity, Grok Build (formerly Cursor), Devin Desktop
(formerly Windsurf), Cline, GitHub Copilot, Devin/SWE-agent,
GLM Coding Plan / ZCode, and Kimi Code / Kimi Code CLI. A plan or subscription
name is a binding, not a model.

Six rows stay on a non-coding profile deliberately and must not be "corrected".
**OpenAI Responses Multi-agent** and the **Kimi / Moonshot AI** swarm add-on
are vendor-managed: the templates forbid scripting a topology the vendor owns.
**Claude Managed Agents** is a hosted agent runtime, not a repository: the agent
decides when to delegate or start a workflow run, and its system prompt says
when to use a run. **Claude Advisor Tool** is a bounded advisory
checkpoint, not an executor. **Manus / multi-agent orchestrators** and
**Computer-Use / Browser agents** actuate a browser rather than a repository, so
they belong to research-browser. The machine-checkable form of this list is
`scripts/w1-harness/v142-binding-audit.js`, baselined against
`docs/release-evidence/v1.43.0/binding-audit.json`.

## Comet tie-break (preserved)

A research/search **question** routes to **Perplexity**; in-browser **actions**
(click, fill, transact) route to **Computer-Use / Browser agents**; a long
multi-step autonomous **mission** (decompose and deliver) routes to
**Manus / multi-agent orchestrators**.

## Research-mode tie-break

A research mode of a chat product (ChatGPT deep research, Claude Research, or
«deep research в …» on another row that names research-browser) is a research task on that
product, not a separate tool and not a route alias. Keep the product's row and
pass `route` only its alias, without the mode words. The mode is the explicit
research composite: load [research-browser](profiles/research-browser.md) as the
row's one add-on (on a research-browser row it is already the primary) and use
Template N. A row's `research_alias` in the index names the surface alias that
serves the mode: ChatGPT deep research runs in Work, so it resolves to
`chatgpt work` with no Chat-or-Work question. Claude Research is a claude.ai
feature on paid plans, so the setup line names the app, not the API. When
`route` gets such an alias plus mode words, its error carries `research_mode`
with the alias to retry, the add-on, and the template. A row without
research-browser has no research mode here.
