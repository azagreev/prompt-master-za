<p align="center">
  <img src="./assets/readme/hero.svg" width="100%"
       alt="Prompt Master asks the two or three things it needs, then writes one prompt instead of four. A vague request — compare coffee grinders — becomes three questions, then a Perplexity brief specifying the table columns and requiring a source for every price.">
</p>

<p align="center">
  <a href="https://github.com/azagreev/prompt-master-za/releases/latest"><img alt="Latest release" src="https://img.shields.io/badge/release-latest-E9A63C?style=flat-square&labelColor=15181C"></a>
  <a href="LICENSE"><img alt="MIT licence" src="https://img.shields.io/badge/licence-MIT-868E97?style=flat-square&labelColor=15181C"></a>
</p>

# Prompt Master

> Asks the two or three things it needs. Then writes one prompt instead of four.

**English** · [Русский](README.ru.md)

You know what you want. The model does not — and you usually find that out on the third attempt. Prompt Master closes the gap before anything is generated: it asks what actually changes the output, resolves which tool will receive the prompt, and hands back one block you paste. Nothing outside that block is part of the prompt.

**Run the skill in:** Claude Code, Cowork, claude.ai, grok.com, ChatGPT or Codex.
**Write prompts for:** ChatGPT, Claude, Gemini, Grok, Kimi, Z.AI, Grok Build (formerly Cursor),
Perplexity, Midjourney and other text, coding, research and media tools.

**Also:** briefs for presentations and decks — key message, claim titles,
density for a live talk or a deck read on its own, and a check list for the
generated slides. See [Presentations](#presentations); every release is in the
[changelog](CHANGELOG.md).

---

## Six modes

Below are the six things it does. The requests are what you would type; the outputs are reconstructed from the skill's own output contract in `SKILL.md` — faithful to what it emits, not transcripts of one specific run.

### 1. It asks before it writes

*Three questions now instead of three rewrites later.*

**You write**

```
help me compare coffee grinders
```

**It asks**

```
1. Where will this run?
   A) Perplexity  B) ChatGPT with search  C) Claude with web access
   Or name another tool.
2. What should come back?
   A) one comparison table  B) a table plus a short verdict
   Or describe your own format.
3. Which grinders, at what price?
   A) electric only, under $100  B) manual and electric, under $200
   Or give your own range.
```

**You answer**

```
1A, 2B, 3B. Grind consistency and burr type matter most.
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

Search queries
- Start with short, broad queries. Put no model name, price or spec into a query
  unless it is in this task or in a page you have already opened.
- End with "Queries run": every query you ran, verbatim.

Then three lines, no more: best consistency for the money, best manual, what to skip and why.

Data gaps & confidence: what you could not find; for each of the three lines, what it
rests on (hands-on test, owner reports, manufacturer spec), where sources disagree,
and how fresh the prices are.
```

🎯 Target: Perplexity,💡 the table shape is fixed before the search starts, every price and capability claim needs a named source, and an unknown spec is written as `not stated` rather than filled in from a neighbouring model — which is exactly where comparison tables normally go wrong. The queries carry no guessed model or price, and the list of queries run shows what was actually searched.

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
shallow depth of field --ar 16:9
--no blurry, low quality, watermark, cartoon, anime, extra limbs
```

🎯 Target: Midjourney,💡 comma-separated descriptors instead of prose, lighting and mood anchored early, aspect ratio locked, banned terms in the `--no` flag the model actually reads instead of a prose negative block.
Assumed settings: aspect ratio 16:9 — change it in the prompt suffix. No `--v` flag: the fact registry has no current default Midjourney version, so the skill does not pick one.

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

🎯 Target: Claude Code,💡 every vague cue about the "Notion aesthetic" translated into exact hex and pixel values so the agent cannot guess wrong; animations pinned to a method, a trigger and a duration; a Done When block so the agent knows when to stop.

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

🎯 Target: ChatGPT,💡 `good and engaging` instructs nothing, so it is replaced by an audience, a fixed section order, a banned-phrase list, and one rule that does the real work: no number, no claim.

### 4. It re-routes a prompt to a different tool

*Same intent, different grammar — because the tools are not the same shape.*

**You write**

```
Take my Claude Code prompt and make it work in the Grok Build Agents Window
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

Done when:
`npm run typecheck` passes and no file outside the scope list has been modified.
```

🎯 Target: Grok Build (Agents Window, formerly Cursor),💡 the Claude Code version let the agent walk the repository and decide the scope itself. For Grok Build the skill anchors every edit to a path, so the same task is rewritten as a hard file list, an explicit do-not-touch boundary, and a Done when with one command that proves it worked. The model is picked in the Agents Window, not in the prompt.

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

🎯 Target: Claude Code,💡 three prompts rather than one, each with its own Done when, each explicitly building on the previous without rewriting it. A single prompt for all of this would drift somewhere in the second third and quietly rebuild the schema.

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

🎯 Target: Claude Code,💡 the **Do not** section carries more weight than the stack description. Agents rarely forget what exists — they go wrong by adding things nobody asked for.

---

## Get it

In the Claude Code terminal:

```bash
/plugin marketplace add azagreev/prompt-master-za
/plugin install prompt-master@prompt-master
```

In Cowork, the same through the interface: **Customize → Browse plugins → Personal → + → Add marketplace from GitHub →** `azagreev/prompt-master-za`, then install **prompt-master**.

Codex, the claude.ai and grok.com skill upload, the plugin package for claude.ai, ChatGPT and Codex, manual installation and how to keep any of them current: **[Installation guide](docs/installation.md)**, which opens with a table of which release file goes where. For an upload take a release file, not the skill folder from this repository: the folder lacks the loader manifest.

Then ask in your own words — it triggers on intent, not on a command:

```
Write me a prompt for Grok Build (formerly Cursor) to refactor my auth module
Here's a bad prompt I wrote, fix it: [paste it]
Give me 3 prompt directions for Claude Code, with tradeoffs and when to use each
I need a research prompt with citations — ask me what you need to know
```

Or call it explicitly: `$prompt-master` in Codex, `/prompt-master:prompt-master` in Claude Code.

---

## How it decides

<p align="center">
  <img src="./assets/readme/routing.svg" width="100%"
       alt="A request naming a tool goes into SKILL.md, which resolves the receiving surface before the model, extracts ten intent dimensions and asks at most three questions by default, plus one round for forks the answers open. It loads one evergreen profile bundle and one record from the fact registries, and returns one fenced prompt with a target and strategy line. A missing or stale record is marked unverified and falls back to verified capabilities.">
</p>

1. **The target surface is resolved first.** A model family spread across several products is not yet an answer — ChatGPT Chat, ChatGPT Work, Codex and the Responses API each need a different prompt.
2. **Ten dimensions of intent get extracted** — goal, task, target surface, output format, constraints, success criteria, input, context, audience, examples. The goal is the outcome the task serves, so a request that names only a step still gets a prompt aimed at the result.
3. **The gaps are closed deterministically.** At most three questions by default, and only the ones whose answers change the output. Each comes with concrete A/B options and room for your own answer; where the host has a question tool (Claude, grok.com), they arrive as a card, otherwise as text. If your answers open or contradict a fork that changes the tool, the surface or the shape of the prompt, it asks one more round about those forks only; everything else becomes a written assumption. Tell it to keep asking until it is sure and it will; say `no questions` and it asks none. When an agent or a script calls it, it asks none either: it returns the prompt with the open forks listed. Delegating to it, pass the goal and the target tool, say how you want the result back if a program reads it, and hand the forks to your person if you have one. The skill cannot ask your person before it writes the prompt: the forks come back with the prompt, and a revised request gets a revised prompt.
4. **One architecture is chosen, silently.** One template, one tool profile. You never see a framework name.
5. **Techniques are applied only where they earn it.** A role only when expertise or voice changes the result; examples only when format consistency beats instructions.
6. **The result is audited for dead weight** and everything that would not change the output is deleted.

It routes to hosted and local text models, coding agents and IDEs, research and browser agents, presentation and workflow builders, and image, video, voice and 3D tools. The full routing table is in the [reference](docs/reference.md); anything with no profile goes through a capability-safe fallback rather than a guess.

Facts and workflow guidance are kept apart on purpose. Profile bundles hold evergreen behaviour — scope, approvals, citation contracts, media grammar. The fact registries hold everything with a shelf life — model IDs, defaults, context limits, availability. When a record is missing, stale or ambiguous, the route is marked `[unverified]` and falls back to verified capabilities instead of inventing a plausible one.

A few behaviours worth knowing:

- **Research modes of chat products.** "Deep research in ChatGPT" or Claude Research gets a research brief, not a chat prompt. ChatGPT deep research runs in ChatGPT Work, so it does not ask Chat or Work.
- **No smuggled guesses in search.** A research prompt keeps numbers, names and conclusions that are not in the task or in a source already read out of its search queries, starts with broad queries and ends with a "Queries run" list (not for Sonar API, which runs retrieval itself).
- **Field-by-field returns.** When you list fields or give a schema, every field comes back with a value and its source, or `null` with where it was searched. A worker that a coordinator starts in an isolated packet opens its deliverable with `status: done | partial | failed`, plus a `stop_reason` when it is not done.
- **Unattended runs.** A prompt for a run nobody watches, with no place to report problems, asks for a final "Problems with the task or environment" section: what still fails, what was tried, the evidence.
- **Codex with Ultra.** Codex decides how to split the work itself, so the skill writes a single-agent prompt that lists the task's independent parts — no multi-agent root, no agent count or roles.

---

## Supported targets

The skill's host and the prompt's destination are different choices. You can run
Prompt Master in Claude Code and ask it to write a prompt for Gemini or Midjourney.

| What you need | Example destinations | What changes in the prompt |
| --- | --- | --- |
| Text and analysis | ChatGPT, Claude, Gemini, Grok, Kimi, Z.AI, DeepSeek | Structure, reasoning controls, output and citation rules |
| Code and repository work | Codex, Claude Code, Grok Build (formerly Cursor), Devin Desktop (Windsurf), Kimi Code | File scope, permissions, stop conditions and runnable checks |
| Research and browser tasks | Perplexity, Sonar, Manus, browser agents | Source contracts, retrieval scope and action boundaries |
| Images, video, voice and 3D | Midjourney, FLUX, Stable Diffusion, Veo, Kling, Runway, ElevenLabs, Meshy | Media grammar, references, parameters and output constraints |
| Presentations | Gamma, or any text model you ask for slides | Key message, claim titles, density, settings versus prompt text |
| Interfaces and automation | Bolt, v0, Lovable, Zapier, Make, n8n | Deliverable structure, settings and field mapping |
| Local models | Ollama, Llama, Mistral and local Qwen | Compact prompts and locally verified capabilities |

These are prompt destinations, not claims of a native skill integration or live
testing in every product. Model IDs, defaults and limits come from the fact
registry ([`references/facts/`](plugins/prompt-master/skills/prompt-master/references/facts/index.json)),
taken from the vendors' own docs ([sources](docs/sources.md)).
The full routing table is in the [reference](docs/reference.md).

**One family, several products.** ChatGPT Chat, ChatGPT Work, Codex and the
OpenAI API each get their own prompt and their own default model from the
registry; the model name alone does not decide the prompt.

## Presentations

Ask for a presentation, deck, slides, pitch deck or `.pptx` and the skill writes a
deck brief, whatever tool will build it. Gamma is chosen only when you name it;
"make me a deck for the board" gets the usual question about the tool, and a deck
for Claude stays a Claude prompt.

The brief carries:

- **Key message** — one sentence with your position and the stake.
- **Claim titles** — each slide title is a full-sentence claim ("Q3 revenue grew 18% on the Pro plan", not "Q3 revenue") with the evidence below it.
- **Narrative** — a structure for the deck type (decision, status report, investor pitch, sales, training, research results, strategy), or your own order.
- **Delivery** — a live talk, read without a presenter, or both; it sets how much text goes on a slide.
- **Closing** — the last slide asks for the action the deck is for.
- **Data** — your real figures, or explicit `[placeholder]`s instead of invented numbers.

Above the prompt, a deck of about six slides or more, or one that asks for a
decision, gets a one-line `What you'll get:`. Under the prompt sits a short
*what to check after generation*: the slide count against the target, every
number against its source, and each number in its place (metric, period,
currency, percent against percentage points). The skill does not render the deck.

A deck of more than about 12 slides, or one whose whole purpose is a decision,
gets a two-step offer among the open forks: Prompt 1 drafts the plan (claim titles
and their evidence, no layout), Prompt 2 builds the deck from the agreed plan. If
you gave your own slide plan or text, the plan step is already done and there is
no offer.

For the Gamma 5 API, settings such as the card count, format and theme go to the
request and the rest goes to the prompt text; the card count is a target, not a
guarantee. Other tools get the same brief as text. Rules and their sources:
[`references/presentations.md`](plugins/prompt-master/skills/prompt-master/references/presentations.md).

## Limits

- **Multi-agent work needs a real split.** Template P requires at least two independent, bounded workstreams and an authorized native runtime. Overlapping edits and final integration stay serial; when native delegation is unavailable, use one agent. Model choice never grants extra access or permissions.
- **It does not invent capabilities.** For a tool it has no profile for, it builds a capability fingerprint — inputs and interfaces, output and schema, tools, actions and network, constraints and knobs — and marks anything unverifiable `[unverified]` rather than borrowing it from a similar tool.
- **It excludes unreliable techniques by default.** Mixture of Experts, Tree of Thought, Graph of Thought, Universal Self-Consistency and layered chaining are applied only on explicit request to a target that supports them.
- **Claude Desktop on third-party platforms.** With skill scanning on, that build accepts a skill of up to 400 KB, or 1 MB when Opus 5.5 or Sonnet 5.5 is in its model list. Prompt Master is about 750 KB, so there it needs one of those two models. Every other limit of the common skill requirements (name, description, body, file size, file count) is checked by `scripts/lint.js`.
- **It is not a model.** It writes the prompt; whatever you paste it into does the work. A precise prompt to a weak model is still a weak result.

---

## Reference

- **How it works inside** — templates, techniques, the failure-pattern registry, memory blocks, runtime layout, native multi-agent support: [docs/reference.md](docs/reference.md)
- **Install and update, every host:** [docs/installation.md](docs/installation.md)
- **Changes:** [CHANGELOG.md](CHANGELOG.md) · **Licence:** MIT, see [LICENSE](LICENSE)
- **Issues and ideas:** [open an issue](https://github.com/azagreev/prompt-master-za/issues). The useful ones name the target tool, what you asked for, and what came back.

### For contributors

- The skill is [`SKILL.md`](plugins/prompt-master/skills/prompt-master/SKILL.md) plus [`references/`](plugins/prompt-master/skills/prompt-master/references/) (profiles, templates, failure patterns, the fact registry); every host entry point resolves to these files. Checks live in `scripts/`, their fixtures in `tests/`.
- Offline checks: `node scripts/test-safe.js --strict` runs all of them; CI splits them into the groups `fast`, `provers` and `release` on Ubuntu and Windows; the three slowest Windows provers (K4, K5, v151) run nightly ([ci.yml](.github/workflows/ci.yml)). No check calls a live model.
- A feature PR bumps the version itself. After CI is green on `main`, [release.yml](.github/workflows/release.yml) tags and publishes the release if that version has no tag yet.
- Risk levels, reviews and the rest of the process: [docs/PROCESS.md](docs/PROCESS.md) (in Russian).
