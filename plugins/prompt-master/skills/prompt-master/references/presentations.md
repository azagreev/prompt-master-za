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

For a deck of more than about 12 slides, or a decision deck (a deck whose whole purpose is a decision of the audience, such as approve or choose; a decision item inside a status update does not make one), offer the two-step mode as one open-fork line under the prompt: Prompt 1 drafts the plan (claim titles and their evidence, no layout), Prompt 2 builds the deck from the agreed plan. A research → deck split does not replace the plan step. When the user gave their own slide plan or text (keep my wording, their own sections), the plan step is done: do not offer the line. It is the split mode of SKILL.md, not a new mechanism [design].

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

Pick the chart from the message, not from the data: name what the slide must show, find its relation in the table, and name the chart type in the brief ("bar chart comparing X and Y", not "include a chart") [practice: FT Visual Vocabulary].

| Message | Relation | Chart | Status |
|---|---|---|---|
| How it changed over time | Change over time | line; columns for a short series | [practice: FT Visual Vocabulary] |
| Who is bigger or smaller | Ranking | ordered horizontal bars; slope for two moments | [practice: FT Visual Vocabulary] |
| What the whole is made of | Part-to-whole | stacked bar, waterfall | [practice: FT Visual Vocabulary] |
| Gap to a plan or norm | Deviation | diverging bar, bars against a target line | [practice: FT Visual Vocabulary] |
| How two values move together | Correlation | scatter | [practice: FT Visual Vocabulary] |
| How values are spread | Distribution | histogram | [practice: FT Visual Vocabulary] |
| How large, before and after | Magnitude | columns, paired columns | [practice: FT Visual Vocabulary] |
| Where | Spatial | map | [practice: FT Visual Vocabulary] |
| What flows where | Flow | Sankey, waterfall | [practice: FT Visual Vocabulary] |

A process, stages or a schedule is a diagram, not a chart: timeline, process flow, 2×2 matrix, funnel [heuristic].

One chart holds about 6–8 categories at most; above that, split it or show the top items and "other" [heuristic: lieflat-charts].
A line chart holds 4–5 lines at most; above that, split it or highlight one line [heuristic].

One chart per conclusion: no more charts than conclusions with numbers, and a slide without numbers (context, history, a qualitative risk) gets no chart [heuristic: lieflat-charts].

Each chart sits under the claim it proves and names its data source: slide generators fail most at matching a chart to its claim and at turning data into the chart [research: UniPPTBench].

Chart data goes in the brief as a table, a list with numbers, or a source reference (file, sheet, range); a figure that is not there yet is `[placeholder]`, never invented [design].

Several sources make one storyline: one line of argument, each source cited as evidence under the claim it supports, never one block per source ("Report 1: …", "Report 2: …") [research: UniPPTBench].

Layout stays out of the slide text: chart types, axes and layout go in the `Data and charts` and `Visuals` fields of the brief; a slide title and its evidence never carry a production order such as "create a bar chart" [practice: presenton].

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

The general rule is Grounding anchors in `references/quality-gate.md`; this section adds only what a deck prompt with the user's data needs [design].

Data reaches the prompt by what the target can do: a target that reads files gets a reference to the source (file, sheet, range) and no numbers copied from it; a target that takes text only gets the numbers as a verbatim table in the prompt [design].

The Gamma app can read the data of an .xlsx or .csv file attached in the prompt box, so for these files it is a target that reads files: the prompt refers to the attached file and copies no numbers from it [doc: https://help.gamma.app/en/articles/11047840-how-can-i-import-slides-or-content-into-gamma].

Numbers the user wrote in the message are carried over verbatim: the same values, units and precision [design].

With the user's data the prompt carries a Data grounding block of four lines, in the language of the prompt:

1. One source line: "Use only the numbers in [the attached file / the table below / this message]. Do not add numbers from web search or general knowledge." When the user asked for research, it reads instead: "Use web search only for [topic]; mark those numbers with their source." [design]

2. Computed numbers are marked: a sum, share or growth comes with its formula and source numbers next to it or in the notes; percent and percentage points stay apart; units, scale, currency and period come from the data and are not converted silently; a missing value is "n/a", never zero, and a true zero stays apart from "n/a"; close metrics are not mixed (revenue and GMV, EBITDA and adjusted EBITDA, an announced deal and a closed one); a small or negative value stays visible on the chart with its label [design].

3. Charts and tables are native, not pictures, because a number inside a picture cannot be checked; a short source line (file, sheet, page) sits on the slide with the number, or in the speaker notes when the target has notes [design].

4. Conclusions come only from the materials: "Do not propose solutions, mitigations or recommendations that are not in the materials; if the materials do not support a conclusion, list it as an open question. Call something strong, leading or an advantage only with its metric, comparison baseline and period from the materials." A slide or column title matches its content: a list of products is not called advantages [design].

When the target writes the deck text itself (a chat model or another text LLM), the prompt ends with a self-check: "List every number with its source; remove any number you cannot source." [practice: Anthropic, reduce hallucinations]

For a large or multi-sheet file, the prompt first asks to list the numbers the deck needs with their place in the source; the two-step mode fits it: a plan with the numbers to confirm, then the deck [practice: Anthropic, reduce hallucinations].

When the skill cannot read an attachment, it does not guess the numbers: the prompt points to the file, and the note under the prompt tells the user [design].

When the user gives their own script, the prompt says "keep my wording and slide order", and the script wins over the claim-title rule [design].

`textMode: preserve` is written only when the user named the Gamma Classic API (`/v1.0/generations`); with it, the missing and computed numbers are listed in the note under the prompt [design].

When the script and the data disagree, the note under the prompt shows the conflict to the user, and the prompt asks the generator to mark the discrepancy on the slide instead of choosing one of the numbers [design].

When the target reads the file and the data has gaps, the prompt describes each gap by metric and period, what the file has and what it lacks, and copies no values from the file: "net profit: 2023 only, 2024–2025 n/a" [design].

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

## Visuals

These rules apply to slides whose image the target tool generates; other targets follow Adapters [design].

1. Each generated image gets a brief: its job on the slide, the subject, the composition (framing and the slide's aspect ratio), the deck style, and what to leave out [practice: OpenAI image prompting guide].

2. The deck style for images is one sentence written as a scene description, not a list of keywords, set once for the whole deck. Name a palette only when there is no theme or template, and HEX codes only when the user gave them [practice: Google Nano Banana 3 prompting guide].

3. Unless the user asks otherwise, numbers, chart labels and slide text are not drawn into images; the deck tool sets them, so they stay exact and editable [design].

4. When the brief asks for a full-bleed image behind a title, the composition names where the title sits as a part of the frame (for example "left third") and keeps that area plain [practice: Figma resource library].

5. Unless the user names an image model, the brief names none; the model is a setting of the tool [design].

## Adapters

The brief is the same for every tool; an adapter decides only what goes to settings and what goes to text. A field or value of one surface never moves to another; current fields and values come from the route's registry record [design].

| Tool | To settings | To prompt text | Source |
|---|---|---|---|
| Gamma 5 API | `numCards` as a soft target (the agent may deviate by a card or two; above the plan maximum the request fails with 400), `format`, `themeId` or `templateId` (never both: the pair fails with 400), `quality`, `sourceUrls`, `files`, `exportAs` | the brief in `prompt`; tone, audience, language, and style in `additionalInstructions`, which is guidance, not a validated constraint | [doc: https://developers.gamma.app/agent-gamma-5/create-agent-generation] |
| Gamma app | Slide-by-slide when the text marks its slides with `---` | for ready text, keep my wording, one slide per section, with `---` between sections (the default generator takes text handling from the prompt); for an existing deck, targeted edits in Edit with Agent (the agent fixes just that, without reworking the rest); text right, look wrong: restyle by request, not a new generation | [doc: https://help.gamma.app/en/articles/11047840-how-can-i-import-slides-or-content-into-gamma https://help.gamma.app/en/articles/11016396-what-are-slides-in-gamma-and-how-do-they-work https://help.gamma.app/en/articles/8033284-how-do-i-edit-my-content-with-ai] |
| Copilot in PowerPoint | the organization's template, opened first (Copilot keeps its theme and layouts); the Brand Kit in Select brand | the brief (many languages are supported; quality is highest in English); answers to Copilot's clarifying questions (audience, length, template, imagery), or skip them and let Copilot decide; a Word file as the source (Word or PDF with a Microsoft Copilot license), one file at a time | [doc: https://support.microsoft.com/en-us/powerpoint/copilot/create-a-new-presentation-with-copilot-in-powerpoint https://support.microsoft.com/en-us/powerpoint/copilot/keep-your-presentation-on-brand-with-copilot https://support.microsoft.com/en-us/powerpoint/frequently-asked-questions-about-copilot-in-powerpoint] |
| Gemini in Slides | an existing deck as the style reference (uploaded to match a presentation style); new slides follow the current theme | the brief in English, because generating a deck or slides from a prompt is desktop- and English-only; source files named with @ in the prompt (`@ProjectNotes`); slide numbers for edits to existing slides | [doc: https://support.google.com/docs/answer/17111393?hl=en https://support.google.com/docs/answer/16961475?hl=en https://support.google.com/docs/answer/14355071?hl=en] |
| ChatGPT | the surface: ChatGPT Slides, created in Space (Create > Slide); an example deck shared to guide the style and layout | the brief; a .pptx file when prompted directly; images by the Visuals briefs (Slides can generate custom images); attached spreadsheets (XLSX, XLS, CSV) referred to as files | [doc: https://help.openai.com/en/articles/20001605-creating-and-collaborating-on-slides-in-chatgpt https://help.openai.com/en/articles/6825453-chatgpt-release-notes https://help.openai.com/en/articles/8555545-file-uploads-faq] |
| Claude | Code execution and file creation on (called Create and edit files in the updated Settings layout): Settings > Capabilities; on Team and Enterprise, Organization settings > Capabilities | the brief and one output form: the Slides artifact (export to PowerPoint or PDF) or a .pptx file; data: an uploaded CSV file referred to as a file; an XLSX file only with code execution and file creation on | [doc: https://support.claude.com/en/articles/12111783-create-and-edit-files-with-claude https://support.claude.com/en/articles/17153992-what-are-artifacts-and-how-do-i-use-them https://support.claude.com/en/articles/8241126-upload-files-to-claude] |
| DeepSeek chat | — | the brief; an attached file goes through file upload and text extraction | [doc: https://api-docs.deepseek.com/news/news250115] |

Gemini in Slides: the English brief asks to keep Russian names and terms as written [design].

ChatGPT: when the request does not name the surface, the skill asks one surface chooser (ChatGPT Slides or a .pptx file); with `no questions` it writes `Assumed surface: ChatGPT Slides (Space)` and puts one neutral fallback line in the prompt: "If an editable slide deck is not available, create a downloadable .pptx file instead." [design]

ChatGPT: the prompt asks for speaker notes as a wish, not as a promised result [design].

ChatGPT Work: a deck prompt for Work also follows `agentic.md` [design].

ChatGPT: research for the deck goes in a separate prompt before the deck prompt (split mode) [design].

ChatGPT: the prompt ends with a final block that lists the assumptions, the missing data and the sources it could not open [design].

Claude: the prompt names exactly one output form, the Slides artifact or a .pptx file [design].

Claude: the prompt asks Claude to check the rendered slides (no overflow, overlap or text outside the slide) before handing them over [design].

DeepSeek chat and other text LLMs: the prompt names one output format (an outline, Markdown, HTML or Marp) and never presents one format as another [design].

DeepSeek chat and other text LLMs: the prompt promises no .pptx file and no generated images; visuals are described in words with a `[placeholder]` [design].

DeepSeek chat: the data goes into the prompt as a verbatim table by default; an attached file is the second option [design].

DeepSeek Harness is an unknown tool: the prompt gets the existing `Capability fingerprint:`, not an adapter of its own [design].

Claude, DeepSeek chat and other text LLMs: the prompt carries a layout block with the values of Layout defaults: at most 2 typefaces, text sizes, margins, one palette with one accent, and labels with units on every chart [design].

In that layout block every image and chart gets alt text, and colour is never the only carrier of meaning [practice: WCAG 2.2 SC 1.1.1, SC 1.4.1].

Tools without their own adapter (Canva, Beautiful.ai, Pitch and others) get the generic brief; their brand and theme go to the tool's settings, not to the prompt text [design].
