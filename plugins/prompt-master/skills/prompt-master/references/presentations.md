# Presentations

Load this file when the requested artifact is a presentation (slides, deck, pitch deck, .pptx), whatever the route: a deck for Claude keeps the Claude row and still loads it. SKILL.md keeps the order of slots and the question budget, and wins on any conflict; the route's profile and the registry keep tool facts and current values. Load one section at a time: `node references/scripts/pm-load.js section references/presentations.md "<heading>"`; open Charts and Data grounding only when the request carries data.

Status tags on method rules: **[research]** a published study; **[practice]** practitioner or vendor guidance; **[heuristic]** a working default, not a measured result. **[doc]** marks tool behaviour taken from the tool's own documentation (sources: `docs/sources.md`, Presentations). An untagged rule is this skill's own design decision.

## Questions

- A meaning fork is asked only when its answer changes the brief and cannot be inferred from the request. With no named tool the target question comes first; at most two meaning questions follow it.
- Priority: how the deck will be shown (live talk · sent to read · both · doesn't matter · don't know), then who the audience is and what they should do afterwards. Audience options come from the request (for a new pricing plan: sales team, start selling; leadership, approve the launch; customers, switch plans).
- The key message is not a question by default: assume one and offer 2–3 wordings among the open forks. The presentation type is inferred and confirmed inside one of the questions, with options from Narratives and the user's material.
- "Doesn't matter" or "don't know" gets a default that is marked as an assumption.
- Slide count, density, theme, and images stay knobs. A named talk length gives the slide count as a knob, not a question.

## Narratives

The deck goes from the answer to the evidence, and each slide title is a full-sentence claim ("Q3 revenue grew 18% on the Pro plan", not "Q3 revenue") with visual evidence below it [research: Garner, Alley et al., ASEE 2011 — better delayed recall of complex concepts, no difference on basic facts]. The key message is one sentence with the author's position and the stake [practice: Knaflic, Duarte].

The structures below are options for the presentation type, not a mandatory order; the user's own order wins.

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

The chart follows the message, not the data [practice: FT Visual Vocabulary]. One chart per independent conclusion; every chart carries its message as the slide claim, the data source, and no invented values: missing data is `[placeholder]` [research: UniPPTBench 2026 — figure–claim alignment and chart fidelity are where slide generators fail].

| Message | Charts | Not when [heuristic] |
|---|---|---|
| Change over time | line, short-series columns, area | more than 4–5 lines: split or highlight one |
| Ranking | sorted horizontal bars, lollipop, slope for two points | more than ~10 items: top items plus "other" |
| Part of a whole | stacked bar, treemap, waterfall; pie or donut only for 2–3 shares | shares that do not add up to 100% |
| Deviation from plan | diverging bar, surplus/deficit line | no common reference point |
| Correlation | scatter, line plus columns | few points; the audience will read it as cause |
| Distribution | histogram, boxplot, dot plot | an audience new to boxplots: use a histogram |
| Magnitude | columns, paired columns | an axis that does not start at zero |
| Place | choropleth, dot map | geography does not matter to the conclusion |
| Flow | Sankey, waterfall | more than ~8 nodes on a slide |

Processes, stages, and dates take a diagram, not a chart: timeline, process flow, 2×2 matrix, funnel.

## Density

Density follows how the deck is shown, not taste. Live slides support speech: cut what is extra, signal the main point, do not put on screen what is said aloud; the redundancy effect weakens for short text, learner-paced viewing, a non-native audience, or no graphic, so short captions still help [research: Mayer 2023]. A deck read without a presenter is a slidedoc: denser, still scannable [practice: Duarte, Slidedocs]. Numeric limits are [heuristic].

| Profile | Title | Slide body | Speaker notes | In words, for tools without a density setting |
|---|---|---|---|---|
| Live | claim, up to 2 lines | a visual or up to 3 short bullets | yes, the full talk track | "keep text per slide brief: one headline sentence and a visual, at most 3 short bullets; put the talk track in speaker notes" |
| Both | claim | a visual and up to 5 bullets | yes, key points | "medium density: headline sentence, a visual and up to 5 bullets" |
| Read | claim | short paragraphs, captioned charts | no | "written to be read without a presenter: full sentences, short paragraphs, captioned charts" |

A tool's own density setting takes its values from the registry, not from this table.

## Data grounding

The general grounding rules apply (Grounding anchors in `references/quality-gate.md`, PM-030); this section adds only what decks need.

- Numbers come only from the user's materials. When the target accepts files, the prompt points to the source (file, sheet, range) and does not copy its numbers; when it does not, the numbers go into the prompt as a verbatim table. Numbers typed in the message keep their values, units, and precision.
- A missing number is `[placeholder]`. A computed value (sum, share, growth) shows its formula and inputs; percent and percentage points stay distinct; unit, scale, currency, and period come from the data; a missing value is "n/a", never 0.
- Charts and tables are native, not images, with a short source line on the slide or in the notes.
- No conclusions, fixes, or recommendations that the materials do not support; an unsupported conclusion becomes an open question. Call something strong or an advantage only with its metric, baseline, and period from the materials.
- The user's own script keeps its wording and slide order, and outranks the claim-title rule.

## Layout defaults

Hard rules, not weakened without an explicit request:

- No text overflow, overlap, or content outside the slide [OPF validator].
- Text contrast at least 4.5:1 against its background; 3:1 for text from 18 pt, or 14 pt bold [WCAG 2.2 SC 1.4.3].
- Bar and column axes start at zero; a line chart may start elsewhere [research: Yang et al. 2021; Long, Kay 2024].
- No 3D pie and no dual Y axes [research: Rho et al., CogSci 2024].
- At least 0.5 in from the slide edge [OPF validator].

Guides the user may override:

- Text size: live body text 22–24 pt or more (never below 20), axis labels and legends 16 pt or more; read decks 12 pt or more [research: Durso et al. 2011; Gottlieb et al. 2024].
- Bullets: live at most 3, both at most 5 [heuristic: working memory].
- Words per slide: live about 20, warn above 40 [research: Garner, Alley 2013 — 21 against 41]; read decks warn above 180 [heuristic: presenton].
- At most 2 typefaces; one palette of at most 3 main colours plus 1 accent; pie only for 2–3 shares; avoid 3D bars [heuristic; 3D bars: small effect, Rho et al. 2024].

In Gamma, Canva, and Copilot the look comes from the theme: a bad look is a reason to change the theme or template, not the prompt. The skill does not render the deck; its post-generation checks go in the note under the prompt: slide count against the target (Gamma 5 may differ by a card or two [doc]), numbers against their sources, and each number in its place (metric, period, currency, sign; percent against percentage points).

## Adapters

The brief is the same for every tool; an adapter decides only what goes to settings and what goes to text. A tool without its own adapter (Canva, Beautiful.ai, Pitch, and others) gets the general brief, and brand and theme go to the tool's settings. Copilot in PowerPoint and Gemini in Google Slides have no adapter yet and get the general brief too. A field or value of one surface never moves to another; current fields and values come from the route's registry record.

| Tool | To settings | To prompt text | Source |
|---|---|---|---|
| Gamma app | target card count, effort level, theme or template, images by intent (own, none, placeholders) | the whole brief, density in words; for ready text "keep my wording, one slide per section" with `---` between slides; "only use the attached file" is a request, not a guarantee: the agent may still search the web | [doc] help.gamma.app: create with Agent, create a presentation, effort picker |
| Gamma 5 API | `numCards` as a soft target, `format`, `themeId` or `templateId` (not both), `quality`, `sourceUrls`, `files`, `exportAs` | the brief in `prompt`; tone, audience, language, density, and image style in `additionalInstructions` | [doc] developers.gamma.app: create agent generation, migrate from Classic |
| Gamma Classic API | `textMode`, `numCards`, `cardSplit`, `textOptions`, `imageOptions`, `themeId`; `cardSplit: inputTextBreaks` ignores `numCards` | the brief and a verbatim data table in `inputText`; style in `additionalInstructions` without conflicting with parameters | [doc] developers.gamma.app: generate API parameters |
| ChatGPT | path (Slides in a Space or a .pptx file in Work) by the surface fork; a style reference deck as an attachment | "preserve the source numbers, and flag missing information"; one neutral fallback line: "If an editable slide deck is not available, create a downloadable .pptx file instead."; numbers in charts or tables, never in images; speaker notes only as a wish; end with assumptions, missing data, and sources it could not open | [doc] learn.chatgpt.com: Space slides, image generation, use ChatGPT |
| Claude | "Create and edit files" enabled for a .pptx file | the brief plus the named format (Slides artifact or .pptx file) and a request to check the rendered slides | [doc] support.claude.com: artifacts, create and edit files |
| DeepSeek chat and other text LLMs | — | the brief plus the output format (Markdown, HTML, or Marp; never one passed off as another); visuals as descriptions and `[placeholder]`; no promise of .pptx or images; in a chat with built-in web search, the only-my-data line | [doc] api-docs.deepseek.com |

For any Gamma chart: name the chart type, give the data explicitly, and keep category labels from looking like numbers [doc: developers.gamma.app, charts and structured content].
