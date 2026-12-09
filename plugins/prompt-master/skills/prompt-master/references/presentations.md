# Presentations

Load this file when the requested artifact is a presentation (slides, deck, pitch deck, .pptx), whatever the route: a deck for Claude keeps the Claude row and still loads it. SKILL.md keeps the order of slots and the question budget, and wins on any conflict; the route's profile and the registry keep tool facts and current values. Load one section at a time: `node references/scripts/pm-load.js section references/presentations.md "<heading>"`.

Status tags on method rules: **[research]** a published study; **[practice]** practitioner or vendor guidance; **[heuristic]** a working default, not a measured result. **[doc]** marks tool behaviour taken from the tool's own documentation (sources: `docs/sources.md`, Presentations). **[design]** this skill's own decision. Every rule carries exactly one status.

## Questions

Ask a presentation question only when its answer changes the brief and cannot be read from the request. SKILL.md keeps the question budget, the order target → format → domain, and the form: concrete A/B forks with a free-text escape [design].

Gamma named without saying the deck is built by code (through the API, a script or an automation) is the Gamma app: the request names the surface, so no surface question is asked, and the assumptions note under the prompt says the prompt is for the Gamma app. A request that says the deck is built by code names the API surface, and SKILL.md resolves which API [design].

After the target question, ask at most two meaning questions by default, highest priority first: how the deck will be seen, then who the audience is and what they must do. A question budget the user sets wins and is asked in layers, as SKILL.md says [design].

How the deck will be seen: Live talk · Read without a presenter · Both · Doesn't matter · Don't know. The answer fills the `Delivery:` field of Template O and picks the density profile [design].

Who the audience is and what they must do: options built from the request (for a new pricing plan: the sales team, to start selling it; leadership, to approve the launch; clients, to switch to it) · Doesn't matter · Don't know [design].

The presentation type is read from the situation and confirmed inside one of these questions, never asked on its own [design].

The key message is not a question by default: assume it and list 2–3 other wordings among the open forks under the prompt. It becomes a question only when budget is left after the two questions above [design].

Doesn't matter takes the default. Don't know takes a conservative assumption, marked as an assumption in the note under the prompt [design].

Slide count, density, theme and images are knobs, never questions (SKILL.md). A talk length the user names gives the slide count as a knob, not a question [design].

Under `no questions` no new assumption line appears: the delivery mode goes into the `Delivery:` field and as an item of the assumptions note; audience and action go into the `Audience:` and `Goal / outcome:` fields; `Assumed goal:` follows the condition of intent.md unchanged [design].

Gamma app: recommend Express mode in `⚙️ Recommended setup:` only when the user confirmed the key message, the audience and the delivery mode; otherwise recommend no mode [design].

For a deck of more than about 12 slides, or a decision deck, offer the two-step mode as one open-fork line under the prompt: Prompt 1 drafts the plan (claim titles and their evidence, no layout), Prompt 2 builds the deck from the agreed plan. It is the split mode of SKILL.md, not a new mechanism [design].

## Narratives

The deck goes from the answer to the evidence, and each slide title is a full-sentence claim ("Q3 revenue grew 18% on the Pro plan", not "Q3 revenue") with visual evidence below it [research: Garner, Alley et al., ASEE 2011 — better delayed recall of complex concepts, no difference on basic facts].

The key message is one sentence with the author's position and the stake [practice: Knaflic].

The structures below are options for the presentation type, not a mandatory order; the user's own order wins [design].

| Type | Structure | Status |
|---|---|---|
| Decision, board, recommendation | answer → three arguments → risks → what is needed from the board | [practice: Minto, SCQA] |
| Status report | one-line summary → what changed → metrics against plan → risks and blockers → decisions needed | [heuristic] |
| Investor pitch | about 10 slides: problem, solution, market, business model, team, traction, ask | [practice: Kawasaki 10/20/30] |
| Sales to a client | client's problem and its cost → solution → proof (case, numbers) → offer → next step | [practice: Beautiful.ai] |
| Training, onboarding | session goals → one idea per block → practice → check of understanding | [research: Mayer, segmenting] |
| Research results | finding → method in brief → one slide per claim with its evidence → limitations → next | [research: assertion–evidence] |
| Strategy, vision | where we are → what is changing → where we go → options → choice and plan | [heuristic] |

## Charts

Filled in a later release; until then follow SKILL.md and Template O.

## Density

Density follows how the deck is shown, not taste. Live slides support speech: cut what is extra, signal the main point, do not put on screen what is said aloud; the redundancy effect weakens for short text, learner-paced viewing, a non-native audience, or no graphic, so short captions still help [research: Mayer 2023].

A deck read without a presenter is a slidedoc: denser, still scannable [practice: Duarte, Slidedocs].

The numeric limits in the table are working defaults, not measured results [heuristic].

| Profile | Title | Slide body | Speaker notes | In words, for tools without a density setting | Status |
|---|---|---|---|---|---|
| Live | claim, up to 2 lines | a visual or up to 3 short bullets | yes, the full talk track | "keep text per slide brief: one headline sentence and a visual, at most 3 short bullets; put the talk track in speaker notes" | [heuristic] |
| Both | claim | a visual and up to 5 bullets | yes, key points | "medium density: headline sentence, a visual and up to 5 bullets" | [heuristic] |
| Read | claim | short paragraphs, captioned charts | no | "written to be read without a presenter: full sentences, short paragraphs, captioned charts" | [heuristic] |

A tool's own density setting takes its values from the registry, not from this table [design].

## Data grounding

Filled in a later release; until then follow SKILL.md and Template O.

## Layout defaults

Hard rules, not weakened without an explicit request:

- No text overflow, overlap, or content outside the slide [practice: OPF validator].
- Text contrast at least 4.5:1 against its background; 3:1 for text from 18 pt, or 14 pt bold [practice: WCAG 2.2 SC 1.4.3].
- Bar and column axes start at zero; a line chart may start elsewhere [research: Yang et al. 2021; Long, Kay 2024].
- No 3D pie and no dual Y axes [research: Rho et al., CogSci 2024].
- At least 0.5 in from the slide edge [practice: OPF validator].

Guides the user may override:

- Text size: live body text 22–24 pt or more (never below 20), axis labels and legends 16 pt or more; read decks 12 pt or more [research: Durso et al. 2011; Gottlieb et al. 2024].
- Bullets: live at most 3, both at most 5 [heuristic: working memory].
- Words per slide, live: about 20, warn above 40 [research: Garner, Alley 2013 — 21 against 41].
- Words per slide, read decks: warn above 180 [heuristic: presenton].
- At most 2 typefaces; one palette of at most 3 main colours plus 1 accent; pie only for 2–3 shares; avoid 3D bars [heuristic; 3D bars: small effect, Rho et al. 2024].

The skill does not render the deck; its post-generation checks go in the note under the prompt: slide count against the target (Gamma 5 may differ by a card or two [doc: https://developers.gamma.app/agent-gamma-5/create-agent-generation]), numbers against their sources, and each number in its place (metric, period, currency, sign; percent against percentage points).

## Adapters

The brief is the same for every tool; an adapter decides only what goes to settings and what goes to text. A field or value of one surface never moves to another; current fields and values come from the route's registry record [design].

| Tool | To settings | To prompt text | Source |
|---|---|---|---|
| Gamma 5 API | `numCards` as a soft target (the agent may deviate by a card or two; above the plan maximum the request fails with 400), `format`, `themeId` or `templateId` (never both: the pair fails with 400), `quality`, `sourceUrls`, `files`, `exportAs` | the brief in `prompt`; tone, audience, language, and style in `additionalInstructions`, which is guidance, not a validated constraint | [doc: https://developers.gamma.app/agent-gamma-5/create-agent-generation] |

Other tools: adapters are added in later releases; until then use the generic brief [design].
