<p align="center">
  <img src="./assets/readme/hero.svg" width="100%"
       alt="Prompt Master asks the two or three things it needs, then writes one prompt instead of four. A vague request — compare coffee grinders — becomes three questions, then a Perplexity brief specifying the table columns and requiring a source for every price.">
</p>

<p align="center">
  <a href="https://github.com/azagreev/prompt-master-za/releases/latest"><img alt="Latest release" src="https://img.shields.io/badge/release-latest-E9A63C?style=flat-square&labelColor=15181C"></a>
  <a href="docs/release-evidence/v1.54.0/README.md"><img alt="Offline checks: 32/32" src="https://img.shields.io/badge/offline%20checks-32%2F32-E9A63C?style=flat-square&labelColor=15181C"></a>
  <a href="LICENSE"><img alt="MIT licence" src="https://img.shields.io/badge/licence-MIT-868E97?style=flat-square&labelColor=15181C"></a>
</p>

# Prompt Master

> Asks the two or three things it needs. Then writes one prompt instead of four.

**English** · [Русский](README.ru.md)

You know what you want. The model does not — and you usually find that out on the third attempt. Prompt Master closes the gap before anything is generated: it asks what actually changes the output, resolves which tool will receive the prompt, and hands back one block you paste. Nothing outside that block is part of the prompt.

**Run the skill in:** Claude Code, Cowork, claude.ai or Codex.
**Write prompts for:** ChatGPT, Claude, Gemini, Grok, Kimi, Z.AI, Cursor,
Perplexity, Midjourney and other text, coding, research and media tools.

**New in v1.54.0:** the vendors' new flagships (GPT-6.2 Astra and Sol,
Claude Sonnet 5.5 and Haiku 5.5, Gemini 4, Grok 4.7, GLM-5.4, Kimi K3.1 Pro,
FLUX 3 and more), every model fact backed by a stored quote from the vendor's
docs, and per-role model choice for multi-agent prompts.
[Release evidence](docs/release-evidence/v1.54.0/README.md)
· [Supported targets](#supported-targets).

---

## Six modes

Below are the six things it does. The requests are what you would type; the outputs are reconstructed from the skill's own output contract in `SKILL.md` — faithful to what it emits, not transcripts of one specific run. The Midjourney and Claude Code examples ship with the project.

### 1. It asks before it writes

*Three questions now instead of three rewrites later.*

**You write**

```
help me compare coffee grinders
```

**It asks**

```
1. Where will this run — Perplexity, ChatGPT with search, or Claude with web access?
2. Manual, electric, or both? Any price ceiling?
3. What decides it for you — price, burr type, grind consistency, warranty?
```

**You answer**

```
Perplexity. Both, under $200. Grind consistency and burr type matter most.
```

**You get**

```
Compare burr coffee grinders for home espresso, currently sold in the US, under $200.

Scope
- Burr grinders only, manual and electric. Exclude blade grinders.
- Only models with a price listed by a named retailer today.

Output
One markdown table, sorted by price ascending, 8-12 rows:
| Model | Manual/Electric | Burr type | Grind settings | Espresso range | Price | Source |

Rules
- Price = lowest current listed price from a named retailer. Link that exact page.
- "Espresso range" = yes only where the manufacturer or a hands-on review confirms
  adjustment fine enough for espresso. Otherwise no.
- If a spec is not stated by the manufacturer or a hands-on review, write "not stated".
  Do not infer it from a similar model in the same product line.
- Cite a source for every price and every espresso-range claim.

Then three lines, no more: best consistency for the money, best manual, what to skip and why.
```

🎯 **Target:** Perplexity · 💡 the table shape is fixed before the search starts, every price and capability claim needs a named source, and an unknown spec is written as `not stated` rather than filled in from a neighbouring model — which is exactly where comparison tables normally go wrong.

Don't want the questions? Say `no questions` and you get zero, plus every assumption written out so you can check them.

### 2. It writes from scratch

*The default. You describe the outcome, it picks the architecture.*

**You write**

```
Write me a Midjourney prompt for a realistic samurai standing in the rain at night
```

**You get**

```
lone samurai standing in heavy rain at night, traditional armor,
neon reflections on wet cobblestone street, cinematic lighting,
dramatic shadows, fog, ultra detailed, photorealistic,
shallow depth of field --ar 16:9 --v 8.1 --raw
--no blurry, low quality, watermark, cartoon, anime, extra limbs
```

🎯 **Target:** Midjourney · 💡 comma-separated descriptors instead of prose, lighting and mood anchored early, aspect ratio and version locked, banned terms in the `--no` flag the model actually reads instead of a prose negative block.
**Assumed settings:** aspect ratio 16:9 and version 8.1 — change either in the prompt suffix.

<details>
<summary><b>A longer one — turning "make it look like Notion" into something buildable</b></summary>

<br/>

**You write**

```
Build a Claude Code prompt for a landing page for a business dashboard
that looks and feels exactly like Notion — smooth animations, clean UI
```

**You get**

```
Objective:
Build a fully detailed, production-quality static landing page for a
business dashboard product. Design must match Notion's exact aesthetic —
clean, minimal, typographic, with smooth animations throughout.

Stack:
Single HTML file with embedded CSS and vanilla JS. No frameworks.
No external dependencies except Google Fonts (Inter).

Design Spec — match these exactly:
- Background: #ffffff / Primary text: #1a1a1a / Secondary: #6b7280
- Border: #e5e7eb / Accent: #000000
- Font: Inter, weights 400 / 500 / 600 / 700
- Base spacing unit: 8px / Radius: 6px cards, 4px buttons
- Shadows: 0 1px 3px rgba(0,0,0,0.08) only — no dramatic shadows

Sections in order:
1. Navbar — logo left, links center, "Get started free" CTA right; sticky,
   adds a subtle border-bottom on scroll via JS.
2. Hero — large left-aligned heading (max 3 lines), subtext, two CTAs,
   16:9 screenshot placeholder (gray rounded card).
3. Logos bar — "Trusted by teams at…" + 5 muted placeholder names.
4. Features — 3-column grid; card hover: border → #d1d5db, translateY(-2px), 200ms.
5. How it works — alternating left/right, 3 steps with number badge.
6. Pricing — 2 tiers; Pro tier black bg, "Most popular" badge, 4 features each.
7. CTA banner — full-width dark section, centered heading + one CTA.
8. Footer — 4-column links, copyright.

Animations:
- Fade-in + translateY(20px→0) on scroll via IntersectionObserver (threshold 0.15, 500ms ease-out).
- Staggered feature cards (100ms apart). Smooth scroll on anchors.

Constraints:
- Single file, all CSS/JS embedded, no external files except Google Fonts.
- Placeholder images = styled gray divs. Pixel-perfect at 375px and 1440px.

Done When:
- All 8 sections render at both breakpoints; animations trigger without layout shift;
  navbar sticks + border appears on scroll; hover states work; zero console errors.
```

🎯 **Target:** Claude Code · 💡 every vague cue about the "Notion aesthetic" translated into exact hex and pixel values so the agent cannot guess wrong; animations pinned to a method, a trigger and a duration; a Done When block so the agent knows when to stop.

</details>

### 3. It fixes a prompt you already have

*Paste the one that keeps disappointing you.*

**You write**

```
Fix this for ChatGPT: "write a blog post about AI agents,
make it good and engaging, around 1500 words"
```

**You get**

```
Write a 1,500-word explainer on AI agents for engineers who ship web apps
but have never built an agent.

Open with one concrete failure: an agent that loops forever because nobody
defined a stop condition. Use it to set up the piece.

Cover, in this order:
1. What separates an agent from a scripted model call — the tool loop.
2. The three things every agent needs: a goal, tools, a stop condition.
3. Where they break in production: cost, loops, silent failure, no audit trail.
4. When not to build one — the cheaper single call that would have worked.

Constraints:
- Second person. No "unlock", "leverage", "in today's fast-paced world".
- Every claim about cost or failure gets a concrete number or a named scenario.
  If you do not have one, cut the claim rather than hedging it.
- One code block maximum, and only if it shows the tool loop.

End with the single question a reader should ask before building their first agent.
```

🎯 **Target:** ChatGPT · 💡 `good and engaging` instructs nothing, so it is replaced by an audience, a fixed section order, a banned-phrase list, and one rule that does the real work: no number, no claim.

### 4. It re-routes a prompt to a different tool

*Same intent, different grammar — because the tools are not the same shape.*

**You write**

```
Take my Claude Code prompt and make it work in Cursor
```

**You get**

```
Files in scope:
  src/auth/session.ts
  src/auth/tokens.ts
  src/middleware/requireAuth.ts
Do not open or edit anything outside this list.

Change:
Replace the localStorage token store with httpOnly cookies.
- tokens.ts — remove all reads and writes to localStorage; export set/clear
  helpers that call the server session endpoint instead.
- session.ts — read the session from the cookie on init, not from localStorage.
- requireAuth.ts — reject when the cookie is absent; keep the existing 401 body shape.

Keep:
Exported function names and signatures. No renames.

Verify:
`npm run typecheck` passes and no file outside the scope list has been modified.
```

🎯 **Target:** Cursor · 💡 the Claude Code version was a ReAct loop with stop conditions and permission to walk the repository. Cursor does not work that way — it edits what you put in front of it — so the same task is rewritten as a hard file list, an explicit do-not-touch boundary, and one command that proves it worked.

### 5. It splits work that is too big for one prompt

*When one prompt would run out of context halfway through.*

**You write**

```
I need a Claude Code prompt to build a whole booking system
```

**You get**

```
Prompt 1 — Data model
Design and migrate the schema for resources, availability windows, bookings
and cancellations. Postgres. Include the uniqueness constraint that makes
double-booking impossible at the database level, not in application code.
Done when: migrations run clean up and down, and a test proves two overlapping
bookings for one resource cannot both commit.

Prompt 2 — Availability engine
Using the schema from Prompt 1 unchanged, implement availability lookup for a
resource over a date range, accounting for windows, existing bookings and
buffer time. Pure functions, no HTTP layer.
Done when: unit tests cover the boundary cases — zero-length window, booking
that ends exactly when the next begins, cancelled booking, DST transition — and pass.

Prompt 3 — API surface
Using Prompt 1 and Prompt 2 unchanged, expose create, cancel and list-availability.
Reject conflicting writes with 409, not 500.
Done when: an integration test books a slot, fails a double-book with 409,
cancels, and successfully rebooks the freed slot.
```

🎯 **Target:** Claude Code · 💡 three prompts rather than one, each with its own Done when, each explicitly building on the previous without rewriting it. A single prompt for all of this would drift somewhere in the second third and quietly rebuild the schema.

### 6. It writes your project's memory file

*A memory file is a prompt too — it just runs every time.*

**You write**

```
Create a CLAUDE.md for this project
```

**You get**

```
# Project

Next.js 15 app router, TypeScript strict, Supabase, Tailwind.
Package manager is pnpm. Node 20.

## Conventions
- No default exports. Named exports only.
- Server components by default; add "use client" only when a hook requires it.
- Data access lives in lib/db/*. Components never call Supabase directly.
- Tailwind only. No CSS modules, no styled-components.

## Do not
- Do not add a state library. Context is sufficient here.
- Do not hand-edit supabase/migrations/* — generate them.
- Do not commit .env.local.

## Before you say it is done
- pnpm typecheck && pnpm lint && pnpm test all pass.
- No new dependency without stating why in the summary.
```

🎯 **Target:** Claude Code · 💡 the **Do not** section carries more weight than the stack description. Agents rarely forget what exists — they go wrong by adding things nobody asked for.

---

## Get it

In the Claude Code terminal:

```bash
/plugin marketplace add azagreev/prompt-master-za
/plugin install prompt-master@prompt-master
```

In Cowork, the same through the interface: **Customize → Browse plugins → Personal → + → Add marketplace from GitHub →** `azagreev/prompt-master-za`, then install **prompt-master**.

Codex, the claude.ai ZIP upload, manual installation and how to keep any of them current: **[Installation guide](docs/installation.md)**.

Then ask in your own words — it triggers on intent, not on a command:

```
Write me a prompt for Cursor to refactor my auth module
Here's a bad prompt I wrote, fix it: [paste it]
Give me 3 prompt directions for Claude Code, with tradeoffs and when to use each
I need a research prompt with citations — ask me what you need to know
```

Or call it explicitly: `$prompt-master` in Codex, `/prompt-master:prompt-master` in Claude Code.

---

## How it decides

<p align="center">
  <img src="./assets/readme/routing.svg" width="100%"
       alt="A request naming a tool goes into SKILL.md, which resolves the receiving surface before the model, extracts nine intent dimensions and asks three questions by default. It loads one evergreen profile bundle and one record from the fact registries, and returns one fenced prompt with a target and strategy line. A missing or stale record is marked unverified and falls back to verified capabilities.">
</p>

1. **The target surface is resolved first.** A model family spread across several products is not yet an answer — ChatGPT Chat, ChatGPT Work, Codex and the Responses API each need a different prompt.
2. **Nine dimensions of intent get extracted** — task, target surface, output format, constraints, input, context, audience, success criteria, examples.
3. **The gaps are closed deterministically.** Three questions by default, and only the ones whose answers change the output. Tell it to keep asking until it is sure and it will; say `no questions` and it asks none.
4. **One architecture is chosen, silently.** One template, one tool profile. You never see a framework name.
5. **Techniques are applied only where they earn it.** A role only when expertise or voice changes the result; examples only when format consistency beats instructions.
6. **The result is audited for dead weight** and everything that would not change the output is deleted.

It routes to hosted and local text models, coding agents and IDEs, research and browser agents, presentation and workflow builders, and image, video, voice and 3D tools. The full routing table is in the [reference](docs/reference.md); anything with no profile goes through a capability-safe fallback rather than a guess.

Facts and workflow guidance are kept apart on purpose. Profile bundles hold evergreen behaviour — scope, approvals, citation contracts, media grammar. The fact registries hold everything with a shelf life — model IDs, defaults, context limits, availability. When a record is missing, stale or ambiguous, the route is marked `[unverified]` and falls back to verified capabilities instead of inventing a plausible one.

---

## Supported targets

The skill's host and the prompt's destination are different choices. You can run
Prompt Master in Claude Code and ask it to write a prompt for Gemini or Midjourney.

| What you need | Example destinations | What changes in the prompt |
| --- | --- | --- |
| Text and analysis | ChatGPT, Claude, Gemini, Grok, Kimi, Z.AI, DeepSeek | Structure, reasoning controls, output and citation rules |
| Code and repository work | Codex, Claude Code, Cursor, Windsurf, Kimi Code | File scope, permissions, stop conditions and runnable checks |
| Research and browser tasks | Perplexity, Sonar, Manus, browser agents | Source contracts, retrieval scope and action boundaries |
| Images, video, voice and 3D | Midjourney, FLUX, Stable Diffusion, Veo, Kling, Runway, ElevenLabs, Meshy | Media grammar, references, parameters and output constraints |
| Interfaces, slides and automation | Bolt, v0, Lovable, Gamma, Zapier, Make, n8n | Deliverable structure, settings and field mapping |
| Local models | Ollama, Llama, Mistral and local Qwen | Compact prompts and locally verified capabilities |

These are prompt destinations, not claims of a native skill integration or live
testing in every product. See the [full routing reference](docs/reference.md).

### OpenAI: Chat, Work, Codex and API

The receiving product decides the prompt; the model name alone does not.

| Target | Prompt and acceptance | Current guidance |
| --- | --- | --- |
| ChatGPT Chat | A compact goal, context and requested output | Keep the Chat route separate from Work models |
| ChatGPT Work | Check the requested document, research, data or code artifact | GPT-6.1 Sol by default; explicit Luna targets are preserved |
| Codex | Define scope, stop conditions and meaningful runnable checks | GPT-6.1 Sol by default; `ultra` only where the client enables it |
| OpenAI API | Use the selected endpoint's tool and output contracts | Resolve effort values from its own record; do not copy app controls |

**Template P** assigns bounded work to native subagents and requires their results
before one final synthesis. Work normally needs an explicit delegation request;
enabled Ultra can delegate proactively. Codex follows an explicit request or
applicable `AGENTS.md`/skill instructions. Sol 6.1 supports Ultra where enabled;
Luna's lack of Ultra does not prevent authorized native delegation. Model choice
never grants additional access or permissions.

Guidance was checked against official sources on **2026-10-15**, including the
remaining 13 stale records across Anthropic, Google, Kimi, Stability AI and xAI.
See [sources](docs/sources.md) and the
[requirement-to-test plan](docs/PLAN_chatgpt-multiagent-refresh_2026-10-15.md).
The release's 29-check gate uses offline fixtures and isolated fake-Claude tests.
[Independent Astra/Max review](docs/release-evidence/v1.53.0/chatgpt-multiagent-p2-astra-review.md)
closed the Codex Ultra regression; these checks do not measure live-model quality.

## Limits

- **Multi-agent work needs a real split.** Template P requires at least two independent, bounded workstreams and an authorized native runtime. Overlapping edits and final integration stay serial; when native delegation is unavailable, use one agent.
- **It does not invent capabilities.** For a tool it has no profile for, it builds a capability fingerprint — modality, side effects, tool support, retrieval, input, output constraints, risk tier — and marks anything unverifiable rather than borrowing it from a similar tool.
- **It excludes unreliable techniques by default.** Tree of Thought, Graph of Thought, Universal Self-Consistency and layered chaining are applied only on explicit request to a target that supports them.
- **It is not a model.** It writes the prompt; whatever you paste it into does the work. A precise prompt to a weak model is still a weak result.

---

## Reference

- **How it works inside** — templates, techniques, the failure-pattern registry, memory blocks, runtime layout, native multi-agent support: [docs/reference.md](docs/reference.md)
- **Install and update, every host:** [docs/installation.md](docs/installation.md)
- **Changes:** [CHANGELOG.md](CHANGELOG.md) · **Licence:** MIT, see [LICENSE](LICENSE)
- **Issues and ideas:** [open an issue](https://github.com/azagreev/prompt-master-za/issues). The useful ones name the target tool, what you asked for, and what came back.
