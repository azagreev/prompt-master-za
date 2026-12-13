# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

- README and installation guide (review 2026-12-12): ChatGPT is listed as a host (the plugin
  package since v1.79.2/1.79.3); the question rule says «at most three» plus one round for forks the
  answers open or contradict (v1.79.1); the re-routing example targets the Grok Build Agents Window
  instead of Cursor and follows its profile; the presentations line no longer says «New»; README.ru.md
  names three nightly Windows provers like README.md. Not in the skill package.
- Live harness and judge record the effort (unhobbling recheck 2026-12-11): the gate norm in
  `scripts/live/routes.json` gains `effort: medium` (the default of Sonnet 5.5), `meta.json`
  records `effort` (`--effort` for a reconnaissance, else null), `gateCheck` names a different
  effort, the gate lines print it; `judge-run.js --prepare` takes `--model`/`--effort` of the judge
  into `judge-meta.json`. `agent-task.md` gets the section «Ответ оркестратору»: besides `done`
  the subagent may return `env-problem:` lines (not in the answer files). Contracts LH-104, R15,
  RJ-86, R10; docs/PROCESS.md: effort and roles of review, budget and mode in briefs. No skill change.
- Host question tool (#176): [INT-49a–d] in scripts/test-contracts.js hold the SKILL.md NEEDS
  REVISION rule by key phrases: one NEEDS REVISION line under «if questions are allowed», forks
  «via the host's question tool if any», «else as text», and no other line naming a question tool
  or plain text. scripts/w1-harness/int49-prove-host-question-bites.js (fast) proves each check with
  2–3 mutations. Live check scripts/host-question/live.js with a stand-in MCP host
  (scripts/host-question/server.js, the grok.com `ask_user_question` shape), run 2026-12-11 on
  `sonnet` through `claude -p`: tool offered — asks through it within the 3-question ceiling 3/3;
  `no questions` 3/3 and an agent caller 3/3 — no question, a prompt; Grok target — the surface
  chooser first 3/3. The «else as text» half has no passing live evidence: without a tool the model
  asked in text 5/10 (1.77.3: 3/10); kept as an info case, #178 (closed in 1.77.5). Not in the skill package.

- Golden (#160): the `deck-chatgpt-no-questions` rule_clauses witness accepts `Assumed surface:`
  anywhere (the rule does not place it), its two passing synthetic samples put it below the fence
  like the core and live answers, and [K6-28] `assumedPlace.except` keeps only the K6-24 probe.
  Not in the skill package.
- [K6-28] (#160, Fable review): a label line is recognised behind a heading (`###`), a numbered
  list marker (`1.`), with a parenthesis before the colon («(Gamma):») or with a dash instead of the
  colon; the place of `⚙️ Recommended setup:` is judged on every `deck-*` scenario, not only
  `deck-gamma-*`. The K6 prover gains three mutations (they survive the old guard). Not in the skill
  package.
- Scenario rubrics (#108, owner decision 2026-12-10, option A): one defect that gets «no» from two
  scenario items counts as a fail (the double count stays). The five badSamples entries that waited
  for this decision (`template-o.json` ×4, `questions.json` ×1) carry it with a revisit after the
  judge calibration. Not in the skill package.
- Registry check (#153): `check-registry-sources.js --fetch` looks for a URL's quotes once per
  record even when the record lists that URL twice (the openai gpt-6-* .app/.codex records split
  their supports that way). It counted them once per entry, so "checked" (2312) exceeded
  "quotes in files" (2253) and the scheduled registry-sources job failed on 2026-12-09. Not in
  the skill package.
- Piece provers (#139): one shared META, `scripts/w1-harness/lib/remainder-meta.js` — every
  `kind: "list"` check of a contract trace needs a `probe: 'remainder'` mutation, and the META
  proves it bites. k6, k7, k8, k9, k10, k11 and k11b call it in place of their own copies; K11
  gains the META and a remainder probe for K11-02. Review round: the META rejects a missing
  trace, an unknown kind (a typo such as `List`), a trace without list rows and a probe
  attributed to several checks; a probe counts for the check its `expect` starts with (or its
  tag / bare id), not for every bracketed id; the self-check proves the probes of one check are
  not counted for another. K9 (`[K9-17]`) and K11 (`[K11-00]`) pin the kind of each trace row
  in code (KINDS) with a «list called positive» mutation; the K11-02 trace names its remainder.
  `scripts/test-remainder-meta.js` (fast) holds the library and that every contract with a list
  check has a prover in `test-safe.js` calling it. Recorded in docs/PROCESS.md §8. Not in the
  skill package.
- Registry evidence (S5, #122): freshness is counted per quote. Every quote source in
  `docs/registry-evidence` (groups `records` and `reference`) carries `verified_on`; a
  `reference` claim names its `window_kind`. `check-registry-sources.js --offline` fails on a
  source without a date and on a date older than the window `policy.json` gives its kind;
  `--fetch --bump` moves `verified_on` of every confirmed source. Not in the skill package.
- Live run (S2, #116): `live-run.js --prepare --gate --set SET` takes every gate input
  (scenarios, gate set, repeats, model) from the repository and refuses operator overrides; a run
  without `--gate` is reported as «разведка, не гейт». Not in the skill package.
- docs/PROCESS.md section 8: shared test tools and their single owner (S6).
- The K10 prover gets its own step budget, 280s: 92.7s at most over 30 successful
  windows-2025 runs, times 3 (#88 rule). With the S5 cases it went over the 120s
  default on windows-2025.
- K1 samples (#105): the 27 synthetic offline samples of `deck-gamma-api-pitch-target`,
  `deck-gamma-api-pitch-soft` and `deck-gamma-classic-breaks` put `⚙️ Recommended setup:` below
  the prompt fence and add the `🎯 Target: …, 💡 …` line between the fence and that note, in the
  order SKILL.md's output format gives (fence → 🎯 Target → ⚙️ setup below the target line); they
  had the setup note above the fence and no target line. The live support is the neighbouring
  deck-* scenarios: these three scenarios have no recorded live answer with a prompt (the four
  live `deck-gamma-api-pitch-target` answers ask a question instead). In those neighbouring live
  deck-* answers the setup line is below the fence in 54 of 96 and absent in the other 42; none
  put it above. The target wording follows the live Gamma API answers (`Gamma 5 Agent API`,
  ``Gamma Classic API (`POST /v1.0/generations`)``). The scenario assertions are unchanged and every
  sample fails or passes on the same assertions as before. Not in the skill package.
- K1 samples (#160): the 10 synthetic offline samples of `deck-gamma-api-pitch-target` that had
  `Assumed settings:` above the prompt fence put it last, below `🎯 Target` and
  `⚙️ Recommended setup:` — SKILL.md output format item 4 (the assumptions note), and the form of
  the live answers: of the 123 recorded live answers in `research/presentations/live-*/`, 53 carry
  `Assumed …:` lines, all of them below the closing fence (25 with `Assumed settings:`), none above
  or inside. Every sample of the scenario fails or passes on the same assertions as before
  (`evaluateScenario` and `evaluateScenarioByTier`). The K6 neighbour guard [K6-24] keeps a
  passing sample with a core label above the fence: a synthetic probe «K6-24 probe» of
  `deck-gamma-api-pitch-target`, so the prover's «round-3 form» mutation is still caught on that
  scenario for the same reason. New check [K6-28] (tier form, a structure; contract
  `golden.aboveFence.setupPlace`): on every passing sample with a fence of the `deck-gamma-*`
  scenarios, `⚙️ Recommended setup:` stands below the last fence and under the `🎯 Target` line; an
  answer without a fence (a question) is not judged. The K6 prover gains six mutations and a
  green control for it. Not in the skill package.
- deck-* samples (#160, the neighbours): the 14 passing synthetic samples of `deck-sales-report-read`,
  `-no-data`, `-sources`, `deck-gamma-keep-wording`, `deck-gamma-restyle`, `deck-copilot-powerpoint`,
  `deck-gemini-onboarding`, `deck-gamma-board-no-questions`, `deck-large-split` and
  `deck-chatgpt-images` put their `Assumed …:` lines below the fence, after `🎯 Target` /
  `⚙️ Recommended setup:` (right under the fence when the sample has neither). Every sample of these
  scenarios (65) fails or passes on the same assertions as before (`evaluateScenario` and
  `evaluateScenarioByTier`); the two `deck-chatgpt-no-questions` samples moved too, with their
  witness (entry above). The pinned copy of the
  moved `deck-chatgpt-images` sample in `tests/contract/visuals.json` follows it; the K6-22
  slide-list family keeps «under the line» and «after a blank» distinct when nothing stands above the
  fence. [K6-28] also judges the place of the Assumed* lines (contract
  `golden.aboveFence.assumedPlace`): on every passing sample with a fence of the `deck-*` scenarios
  each line with a core label starting `Assumed ` stands below the last fence, but for the closed
  list `except` (only the «K6-24 probe»; a stale entry fails); an answer without a fence is not judged. The K6 prover gains seven mutations and a green
  control. The K6-24 «round-3 form» mutation is still caught, on the probe and on the owner sample
  of `gamma-assumed-settings`. Not in the skill package.
- Live host-question stand reads the references (#192, P2 of the pipeline review): the model in
  `scripts/host-question/live.js` saw SKILL.md only and could not open `references/intent.md`, where
  #192 lived. Every run now gets an MCP tool `read_skill_reference` (scripts/host-question/server.js)
  over a snapshot of the tested skill's `references/`; built-in tools stay off (`--tools ''`). Each
  run prints `intent.md=read|not read` and the references it read; the summary counts intent.md
  reads. The launch is built in scripts/host-question/stand.js. New case `asked-to-ask` («Задавай
  вопросы», #192), synthetic fixtures only until a permitted live run (`livePending`).
  scripts/test-host-question-checks.js gains [HQC-5] launch arguments, [HQC-6] read confinement and
  log (server.js over stdio), [HQC-7] the case. Not live-run. Not in the skill package.

## [1.84.0] - 2026-12-13

- intent.md, Grounded options: a source counts as read only once the page itself is opened; a
  search result's excerpt, however long, is not a read source, and an empty or blocked page stays
  unread; what comes only from an excerpt or an unread page is tagged `[uncertain]` and named as a
  search excerpt, never as what the page says, and that is what to do when nothing can open a page
  (spec 0013). Found in step 1 of the environment-checks research: on main 91cb7d4 three smoke
  researches made one search each and opened no page; one wrote that it had read the changelog and
  versioning pages, another cited a page it had not opened, the third called the excerpt an overview
  page. Live run (spec 0013, Sonnet 5.5, 20 + 20 answers): PASS 18/20 with the rule against 12/20
  on main 8c1abe0, no unopened page presented as read 19/20 against 13/20; the Wilson intervals still
  overlap, so the effect is not proven by the R2 stopping rule (the direction is the same in every
  row). Contracts [INT-53] (four
  key phrases, a meaning-flipping mutation each) and [INT-54] (Template N, Fast-changing area, keeps
  its link to the Grounded options rule) in scripts/test-contracts.js.

## [1.83.2] - 2026-12-13

- Loader: `pm-load.js route chatgpt work` without quotes no longer fails with `unexpected argument`;
  the words left after `--record <id>` join into one alias, so an unquoted multi-word alias (17 of
  91 in the index) gives the same output as the quoted one, and `route chatgpt deep research` gets
  the `research_mode` hint. Several words are trimmed and empty ones dropped; an unknown `--option`
  is an error (`unknown option`), not a word of the alias. SKILL.md shows `route "<alias>"`. Four
  checks in scripts/test-loader.js (every multi-word alias unquoted = quoted; `--record` with a
  non-default candidate in any position; whitespace and unknown options; the research hint).
- Live harness: the loads signal reads a `route` call's alias as the loader does (the words after
  `--record <id>` joined), so `route gamma api` no longer counts as `route gamma`; contract
  `api.loadsCheck` and case LH-93.
- Golden `research-format-not-silent`: the word list `(Assumed output format|output format|формат)`
  failed a correct question «В каком виде нужен результат исследования?» (live run of 1.83.0). The
  assertion is now structural: a question mark before the first fence, or an `Assumed output format:`
  line, `(^(?:(?!```)[\s\S])*?[?？]|Assumed output format[ \t]*:)` (a `?` inside the prompt is not a
  question to the user). The live answer is a `source: live` fixture, plus a failing fixture with a
  `?` only inside the fence. Its entry leaves tests/golden/legacy-wordlists.json and
  `LEGACY_WORDLIST_CEILING` goes 227 → 226 (docs/PROCESS.md, class C). The topic of the question is
  held by review.

## [1.83.1] - 2026-12-13

- Route alias hint, review follow-up to 1.81.1: a suffix match on a model_id now needs at least two
  parts besides a letter and a digit, so a one-part fragment (`4b`, `8k`, `k3`) no longer lists a
  record; the full name (`Kimi K3`, `opus 5.5`, `klein 4b`) still does. Edge punctuation no longer
  hides a name (`Opus 5.5.` lists the record). Section (f) of scripts/test-loader.js
  proves that the matches comparison catches a changed route list and an extra record.

## [1.83.0] - 2026-12-13

- Research mode of a chat product routes to the research brief (spec 0012; live run of spec
  0011: none of 10 answers for «deep research в ChatGPT» read research-browser.md, 7 called
  `route "ChatGPT deep research"` and fell back to `chatgpt chat`). tool-profiles.md gains
  `## Research-mode tie-break`: a research mode of a chat product (ChatGPT deep research, Claude
  Research, «deep research в …» on another row that names research-browser) keeps the product's row, passes `route` only
  its alias, loads research-browser.md as the one add-on and uses Template N; ChatGPT deep research
  runs in Work (learn.chatgpt.com/docs/web-search), so it resolves to `chatgpt work` with no
  Chat-or-Work question; Claude Research names the app surface. The ChatGPT Chat / Work and Claude
  rows name research-browser in the add-on column; hosted-text.md (Claude, ChatGPT), research-browser.md
  and the OpenAI surface tie-break point to the rule. Registry: optional route field
  `research_alias` (`chatgpt`, `chatgpt chat` → `chatgpt work`), validated to name another alias.
  `pm-load.js route` with the alias of a row that names research-browser plus research-mode words
  prints `research_mode: {route, add_on, template}` (route = `research_alias` when set); other rows
  get no hint; a string that names a registry record keeps `matches`. Live run (23 calls, Sonnet 5.5):
  Template N plus research-browser.md 10/10 against 2/10 on main 8157f15.

## [1.82.0] - 2026-12-13

- Subagent return contract (spec 0011; ideas from Firecrawl's open web-agent and the /agent
  status API): Template N, `Data gaps & confidence` — when the user listed fields or gave a
  schema, every field gets a value with its source or `null` with one line on where it was
  searched; `null` only for a value not found (a found non-numeric answer is a value, an
  indirect source stays tagged `[uncertain]`); for Sonar API a value or `null` only. Managed
  Agents worker contract: `Deliverable` opens with `status: done | partial | failed`, plus
  `stop_reason` when not `done`. #28 Degraded output opens with `status: partial | failed` and
  `stop_reason`. hosted-text.md (Managed Agents) points to the same line instead of
  `done`/`blocked`; research-browser.md points to the per-field rule. Golden
  `research-fields-null`, `orchestrator-worker-status` (meaning). Step 0 on main 056fd59: 0/3
  and 0/3. Live run: per-field rule 6/10 vs 1/10 (not proven; the misses did not load Template N) and status 5/5 vs 0/5. Two other candidates
  (return a file path instead of large data; do not fan out dependent targets) were dropped:
  the skill on main already wrote both in 3 of 3 step-0 answers.

## [1.81.1] - 2026-12-13

- Route alias hint: `pm-load.js route` with a model instead of a route alias («Claude Opus 5.5»,
  `claude-opus-5-5`, a record id) still fails with `unknown route alias`, but when the string names
  a registry record the error names it and the rows that reach it (`matches: [{record, routes}]`,
  routes cited in tool-profiles first) and says to run `route <alias> --record <id>`. The loader
  never picks the row: one model spans several surfaces. A bare word (`flash`, `pro`) is not
  matched by suffix. Seen in live runs (2026-12-12): 6 of 6 runs naming Opus 5.5 started with such
  a call and needed a second one. references/tool-profiles.md now says that `route` takes a
  registry alias and a model name that is not an alias goes to `--record`.

## [1.80.1] - 2026-12-13

- One subject, one home (#192, repeat of #176): references/intent.md no longer says to write the
  answer options of a clarifying question «as A) B) lines»; it gives concrete A/B options with a
  free-text escape, «delivered as the SKILL.md NEEDS REVISION rule says» (through the host's
  question tool if any, else as text). The core loads intent.md before any question, so the old
  line contradicted the core rule, and [INT-31] pinned it. New contract [INT-52a–c] in
  scripts/test-contracts.js scans every .md file of the skill sentence by sentence: a sentence on
  how a clarifying question is delivered, a number on questions, or the host question tool by name
  may stand only in its home (the NEEDS REVISION and budget lines of SKILL.md, the presentations.md
  default of two meaning questions, the Spec-by-interview template). The word lists are closed lists
  over the skill's own text: they catch the known forms and near variants, not every paraphrase.
  scripts/w1-harness/int49-prove-host-question-bites.js proves each check with 1–2 mutations.
  docs/PROCESS.md: a bug of one host is `Refs`, not `Closes`, until a run on that host; review briefs
  ask for every sentence on the changed subject in all skill files. Not checked: behaviour in grok.com.

## [1.80.0] - 2026-12-12

- Search queries in research prompts (spec 0010, search smuggling): Template N gets a
  `Search queries:` field (no numbers, names, or conclusions in a query that are not in the task or
  in a retrieved source; short broad queries first; on a contested question at least one source per
  side; a closing «Queries run» list, omitted for Sonar API). For a fast-changing area (product, API,
  price, model) the skill works in order, also under `no questions`: first the area (2-3 overview
  pages, queried as the product name plus docs, changelog, or pricing, with no feature, endpoint, or
  mode name from memory), then the details (aspects from what it read; an aspect from memory alone
  is tagged `[uncertain]`), then the goal (Role + Goal names the decision the report serves; a
  missing goal follows the `Assumed goal:` rule in intent.md). intent.md, Grounded
  options: the skill's own queries follow the same rule; research-browser.md, Shared research
  contract: one line to the same rule. Source: Dan Shapiro, «Search Smuggling» (danshapiro.com,
  2026-12-08). Step 0 on main a00a2bf: no query rule and no query list in 6 of 6. Live run: query
  rule plus list 8/10 with the first wording against 0/10 on main; 11/13 with the wording before
  review fixes against 0/13 on main (spec 0010, «Живой прогон»). Golden `research-queries-fast-domain`,
  `research-queries-numeric-estimate` (meaning) and the regression guard
  `research-consumer-agent-format` (JSON when an agent reads the report; main already 3/3).

## [1.79.4] - 2026-12-12

- Field case PM-FIELD-01 (Prompt Master 1.79.0 in Codex desktop, a long multi-agent prompt for
  Codex with GPT-6.3 Astra Ultra). Three findings, checked against the session log the owner
  supplied:
  - The reply put the prompt in a file and the only fence held a «run the task from this file»
    command with a local path; no `🎯 Target:` line. The agent had read the whole SKILL.md.
    Output format item 1 now says the fence holds the deliverable itself and a saved file never
    replaces it or the Target line (item 3 shortened to stay inside the 24,000-byte body budget:
    the surface rule already keeps UI controls, client configuration and API fields out).
  - The prompt opened on `Execution mode: multi-agent root` although the Codex profile and
    Template P both say to write a single-agent prompt for Codex with Ultra. The general
    workstream-count rule (agentic.md Execution Mode, coding-agents.md Mode) named no exception;
    both now rank the model-decided delegation rule above it (single-agent, no mode line), and
    the Codex Ultra pointer no longer reads «(Template P, model-decided rule)».
  - Template P's «Use **#24 …**» and «Use **#29 …**» point at bold items, not headings, so
    `pm-load.js section` found nothing; they now name `## Agentic Prompt Fragments`.
  Contracts in scripts/test-contracts.js ([PM-FIELD-01], PMO_04) and golden scenarios
  `codex-file-delivery-keeps-fence`, `codex-ultra-no-root-line` with 9 offline fixtures.

## [1.79.3] - 2026-12-11

- One plugin ZIP for claude.ai, ChatGPT and Codex (owner, 2026-12-11): the plugin package is now
  `prompt-master-X.Y.Z-plugin.zip` (was `-openai-plugin.zip`) and carries, beside the root
  `plugin.json` (Agent Plugins, for ChatGPT and Codex), `.claude-plugin/plugin.json` — the tracked
  `plugins/prompt-master/.claude-plugin/plugin.json` — which claude.ai's Add > Upload plugin needs
  (claude.com/docs/plugins/overview). Codex reads the root manifest first when it declares the
  Agent Plugins `$schema` (openai/codex, `plugin_namespace.rs`), so the Claude manifest does not
  shadow it. The owner tested this layout built from 1.79.2: claude.ai installed it as 1.79.2,
  ChatGPT's Plugin Creator updated the private plugin 1.79.0 → 1.79.2 with every file unchanged and
  generated `.codex-plugin/plugin.json` from the root manifest, Codex Desktop synced it.
  `scripts/validate-provenance.js --plugin-asset` also refuses the ZIP unless
  `.claude-plugin/plugin.json` is the tag's blob with the skill's name and the tag's version.
  The skill ZIP and `.skill` (claude.ai skill upload and the Update form) are unchanged.

## [1.79.2] - 2026-12-11

- ChatGPT/Codex plugin ZIP in the release (owner, 2026-12-11): the release ZIP and `.skill` are a
  claude.ai skill (`prompt-master/SKILL.md`), with no plugin manifest, so ChatGPT's Plugin Creator
  could not take them; the owner repacked 1.79.0 by hand. `scripts/package-skill.ps1` now also
  builds `prompt-master-X.Y.Z-openai-plugin.zip` (+ `.sha256`) in the portable Agent Plugins
  layout: `plugin.json` at the root (the tracked `packaging/openai-plugin/plugin.json`) and the same
  skill bytes under `skills/prompt-master/` — the shape the owner's upload passed. `-Upload` attaches
  it; `scripts/validate-provenance.js --plugin-asset` refuses it unless every `skills/` entry is the
  skill ZIP's entry byte for byte and `plugin.json` is the tag's blob with the Agent Plugins
  `$schema`, the tag's version and listing text of at most 30 characters. The new manifest is a
  version carrier (`scripts/lib/release-state.js`); `scripts/test-codex-layout.js` keeps its shared
  fields and `interface` equal to `.codex-plugin/plugin.json`. The Codex manifest's
  `shortDescription` is shortened to 27 characters (OpenAI listing limit 30). The Git marketplace
  install and the skill ZIP are unchanged (the skill ZIP is byte-identical to a build without this
  change). docs/installation.md: a section for the plugin upload.

## [1.79.1] - 2026-12-11

- Second question round (owner, 2026-12-11): SKILL.md:18 keeps the default ceiling of 3
  questions across all turns, «plus one round only for the forks the answers newly opened
  or contradicted that change target, surface, or prompt shape; the rest are assumptions, never
  "anything else?"». The round is bounded by meaning, not a number
  (owner: no unexplained numbers); only three axes qualify. Before, such a fork went to an assumption. Bytes: the framework list in
  SKILL.md names two and points to its catalogue in `references/quality-gate.md`, the credential
  rule drops its example, the unquantifiable-threshold sentence is shorter. Body 23 981 of 24 000
  bytes (scripts/lib/skill-body-budget.js). Guard [INT-51a–b] (proved in
  scripts/w1-harness/int50-prove-ask-before-prompt-bites.js); `tests/contract/decision-table.json`
  quotes the new sentence. scripts/host-question/: the stand-in host can script its first answer
  (`HOST_QUESTION_REPLY`); new case `answers-contradict`; `tool-asks` (neutral answers) keeps 3 questions
  over all calls, however many, and forbids a catch-all; `answers-contradict` needs a later question
  about the contradiction; `all-known-prompt` now also requires no question
  (#181).
  Live, `sonnet`, 27 calls: `answers-contradict` 6/6 (one second-round question, about the
  contradiction), `tool-asks` 6/6 (no catch-all), four other cases 3/3, `grok-surface-first` 2/3 —
  the miss was the stand's own word list, not the model («В какой Grok пойдёт промпт?»).
- Stand checks judge by structure (docs/PROCESS.md section 7, class C): the verdicts moved to
  `scripts/host-question/checks.js`. FAIL rests only on structure: a fence, `?` before the first
  fence, the number of questions (in the first round; over all calls when the answers are
  neutral), whether the tool was called and with
  questions, whether a later round exists, whether the first question offers a choice. Meaning
  gives SIGNAL: the catch-all wording list; a surface question without an API option next to a
  non-API one; a later round whose question and options never name JSON. A tool call printed as
  text is NOISE only in cases without the tool; with the tool it is judged as a missed call. A
  `claude` exit other than 0 is ERROR. Exit code 1 on FAIL, ERROR, or no judged run.
  `tests/host-question/fixtures.json` holds recorded live answers with hand-checked labels (text
  before and after the prompt) plus synthetic negatives; `scripts/test-host-question-checks.js`
  (group fast) replays them [HQC-1]; allows a regex word list only once, in MEANING, and no
  `RegExp()`, in every .js of scripts/host-question/ [HQC-2]; needs a live and a FAIL fixture per
  case [HQC-3]; and makes every MEANING list match everything to show no fixture turns into FAIL
  [HQC-4].

## [1.79.0] - 2026-12-11

- Registry: GPT-6.3 Astra (released 2026-12-11) — records for the API, ChatGPT Work and Codex,
  aliases `gpt-6.3` and `gpt-6.3-astra`; `openai-api` and `openai-reasoning` now default to
  GPT-6.3 Astra (the OpenAI model catalog's «not sure where to start» pick). Work and Codex keep
  GPT-6.2 Sol. The API record carries `early_stop_guard` (the 6.3 guide's block for unattended
  runs) and notes persistent reasoning (beta) and its limits.
- Registry: quotes and claims of 18 older OpenAI records re-read after the release (GPT-6.2
  guide moved, GPT-6.2 Sol in Chat, Work starting model, Persistent mode commands, subagent roles).

## [1.78.0] - 2026-12-11

- Unattended runs (spec 0009): quality-gate.md, Agentic, routes an unattended run with no place to
  report problems the agent cannot fix to a final-report section «Problems with the task or
  environment» (missing or unreadable file, credential or access that does not work, a tool that
  fails or returns nothing without an error, contradicting instructions) still broken after working through it
  within the attempt limit, each with what was tried and the evidence; the unattended blocked
  report goes there. Source: «Unhobbling agent harnesses» (claude.dev, 2026-12-08). Step 0 on main
  a4e33f4: no such section in 3 of 3. Golden `unattended-env-problems-report` (meaning).

## [1.77.5] - 2026-12-11

- Questions without a host tool (#178): SKILL.md:19 now says that if questions are allowed and a
  required target, surface, or format is open, the reply is the questions only, no prompt, «even if expected ("write
  a prompt for X" waives none)»; «never stall … deliver best effort» binds only where you may not
  ask, and the format fallback names the same cases as the target one («forbidden, capped, or
  unanswered»). SKILL.md:18 counts the 3-question ceiling across all turns. «Zero re-prompts
  needed» and «The user sees only the finished prompt» are dropped (both pushed toward a prompt at
  once; bytes for the new text) and [INT-50d] keeps them out. Body 23 999 of 24 000 bytes. Live,
  «Напиши промпт для Grok: проанализировать отзывы…», no question tool, questions only, on the
  final text: `sonnet` 5/10 → 10/10, DeepSeek `deepseek-v4-pro` 1/10 → 9/10 (the miss: a tool call
  printed as text). An interim «while you may ask it» gave DeepSeek 6/10 (read as permission), so
  the rule is a condition. `node scripts/host-question/live.js --runs 3` on the final text: 15/18;
  two misses are tool calls printed as text (no question, no prompt), one `tool-asks` run asked a
  4th question through the tool; `--only tool-asks --runs 6`: 6/6 on this text and 6/6 on 1.77.4.
  `no-tool-text` is now required, beside a new control `all-known-prompt` (all given → the prompt
  at once). Guard [INT-50a–d], prover
  scripts/w1-harness/int50-prove-ask-before-prompt-bites.js.

## [1.77.4] - 2026-12-11

- Questions (#176): SKILL.md:54 now asks the A/B forks «via the host's question tool if any, else
  as text». In grok.com a choice card came without the skill and plain text with it (owner
  check); the core described a question only as text. Body 23 999 of 24 000 bytes.

## [1.77.3] - 2026-12-10

- Caller (#163): the ceiling override in SKILL.md:18 now reads «A person's explicit instruction to
  ask *more*», so the same line no longer lets an agent's request to ask outrank «sent by an agent
  or script = `no questions`». `references/intent.md` Caller says why: this is the core's own
  rule, the skill answers an agent or script in one turn and does not wait for a relayed answer,
  and it holds when the caller says its person is on the line or quotes that person; a relay that
  holds the draft until its person answers is not supported (decision of #145). README (EN/RU):
  the same limit for delegating agents. Contracts [INT-48e–g].
- Golden: scenario `caller-relay-person-asks-first` (live check only, like the other `caller-*`):
  an orchestrator with a person on the line asks to clarify before writing; the answer is one
  prompt with no question before the fence.
- docs/PROCESS.md: an acceptance brief names the commit SHA and separates «check X» from
  «X is expected» with the requirement it comes from (lesson from the v1.77.2 review, #163).

## [1.77.2] - 2026-12-10

- Standalone ZIP and `.skill` downloads now include the runtime manifest.
  After extraction, `pm-load.js` can load the same Codex records and template
  sections as the full plugin.
- The prompt-authoring hook (C02, owner decision 2026-12-10): the hint now says «a user ban on
  subagents wins», so a request that rules subagents out keeps the hint and the model applies the
  ban. The hook does not parse negation: two review rounds showed that a regex scope of «not» in
  free text trades missed team requests for false hints on every fix. «сабагент» now counts as a
  team signal like «субагент».
- `validate-provenance.js --tag`: the embedded `references/runtime-manifest.json` is expected
  from v1.77.2, the first release that ships it; the published v1.77.1 archive (53 entries)
  verifies again. `--manifest` now only checks the supplied file against the tag's blob; the
  inventory always comes from the tag.

## [1.77.1] - 2026-12-10

- Presentations (#106, owner decision: options 3 + 4). `references/presentations.md`, Layout
  defaults: the post-generation check list no longer carries the Gamma 5 card-count norm
  («Gamma 5 may differ by a card or two», a `[doc]` claim); the line is now `[design]` and lists
  only the checks common to every deck route. The norm stays where Gamma routes read it: the K1
  paragraph «Card count is a target» of Template O and the Gamma 5 API row of Adapters. Its two
  claim rows in `docs/sources.md` and its paraphrase in `tests/contract/claim-words.json` are gone;
  the K3 prover's #54 fixture no longer rewrites Layout defaults, and the prover gains a mutation
  that drifts the Adapters norm from its quote (PRS-18 D3 catches it).
- Shared check list contract (#106): `tests/contract/template-o.json`
  (`templateO.invariants.check.sharedList`) pins the common checks as fragment pairs, and
  `scripts/test-template-o.js` `[K6-27]` (kind list) holds that the items of the Layout defaults
  list equal the pinned set and that each stands in the Template O check note «What to check
  after generation», its superset for Gamma (recomputed, not checkable, totals on top). The K6
  prover gains two «drop one» mutations (one per paragraph) and a remainder probe (an extra item
  in Layout defaults).
## [1.77.0] - 2026-12-09

- Two-step mode for presentations (#137, owner decision 2026-12-09 «Сузить
  детектор и правило»). `references/presentations.md`, Questions: a decision
  deck is a deck whose whole purpose is a decision of the audience (approve,
  choose); a decision item inside a status update does not make one. When
  the user gave their own slide plan or text (keep my wording, their own
  sections), the plan step is done and the two-step line is not offered.
  Spec 0002 «Двухшаговый режим для больших колод» says the same.
- Fields instead of a regex (#137 r2, owner decision 2026-12-09 «Поля в
  сценарии вместо regex»): every `deck-*` golden scenario declares
  `deck: { slides, decision, ownPlan }` (schema in `scripts/golden-assertions.js`);
  the AC-5 and AC-5-split conditions in `tests/golden/ac-conditions.json` are
  formulas over it (`decision || slides ≥ 6`; `(decision || slides > 12) &&
  !ownPlan`), pinned in `tests/contract/questions.json` (K7-06), and
  `scripts/test-golden-regex.js` checks that a holding condition puts its
  clause in `ac`; a clause in `ac` whose condition does not hold stays the
  pair side, as before (`deck-sales-report-no-data` keeps AC-5 and AC-5-split,
  and the optional samples are checked there). An upper bound in the request
  («не больше 6») fills `slides`. Investor pitches carry `decision: false`
  (orchestrator decision, recorded in the K7 limits). The regex
  detectors and the request lists (`decisionRequests`, `notDecisionRequests`,
  `ownPlanRequests`) are gone. `deck-large-split` gains AC-5 («What you'll
  get»).
  The Questions paragraph adds that a research → deck split does not replace
  the plan step (as spec 0002 says).
- Scenarios: `deck-gamma-keep-wording` and `deck-copilot-powerpoint` no longer
  carry AC-5-split; keep-wording forbids the two-step line (meaning).
  `deck-large-split` names the ChatGPT surface («в обычном чате») so the
  first answer gives the prompt; the expected line is the plan step for 20
  slides.

## [1.76.3] - 2026-12-09

Registry re-read for issue #153 (13 records whose stored quotes the daily check no longer found).

- FLUX.2 [flex]: `safety_tolerance` range is now 0–6 (was 0–7); FLUX.2 [klein], FLUX 3 and
  FLUX 3 Klein pages say the same.
- Kimi Code: `k3` and `k3-256k` leave the Kimi Code Plan on 2026-12-18 20:00 UTC+8. The record
  now names `k3.1-pro`, the plan's latest flagship, and no longer offers the two retiring ids.
- Nano Banana 2.1: its aspect-ratio table now sits in a tab the rendered page does not show by
  default, so the aspect ratios are read from the page's markdown twin (`image-generation.md`).
- Gamma app: the product, availability and use are read from the Gamma help center article
  "What is Gamma and how do I get started?" instead of the marketing page, which the CI browser
  cannot load.
- Seedance 2.0 / 2.5 and Gemini 3 Pro Image: wording on the pages changed, the facts did not;
  quotes updated.

## [1.76.2] - 2026-12-09

- The skill description is now 445 characters (was 564), so the ChatGPT skills
  editor takes it: the owner reports that ChatGPT caps the description at 500
  characters, and a ChatGPT skills guide gives the editor limit as 500
  (javiersaezhurtado.com/guia-ia/skills-chatgpt); OpenAI's own pages state only
  the 1,024-character upload limit. Every trigger verb and memory file stays;
  the Codex locator description is shortened the same way.
  `test-codex-layout.js` fails when either description is over 500 characters.
- Registry: GPT-5.6 Sol and Terra in ChatGPT and Codex (`openai.gpt-5-6-sol.app`,
  `-terra.app`, `-sol.codex`, `-terra.codex`) are removed from the registry for
  their 2026-12-23 retirement (OpenAI model release notes, 2026-11-23: Sol in
  Chat, Sol and Terra in ChatGPT Work and Codex), together with their evidence
  quotes and source-kind debt entries. The `gpt-5.6-sol` and `gpt-5.6-terra`
  aliases now name only the API record; `chatgpt`, `chatgpt chat`,
  `chatgpt work`, `codex`, `gpt`, `gpt-5.6` and `openai` lose these candidates.
  Luna (app, Codex) and the three API records stay. The GPT-5.6 contract and
  registry test now assert the four records are gone. Not in the skill package
  rules.

## [1.76.1] - 2026-12-09

- Release ZIP for claude.ai (#149): every entry now sits under the folder
  `prompt-master/` (`prompt-master/SKILL.md`, `prompt-master/references/...`)
  instead of the ZIP root. Claude's help: "The ZIP should contain the skill
  folder as its root (not a subfolder)" and "Ensure the folder name matches
  your skill's name"; files directly in the ZIP root are "Incorrect structure".
  `package-skill.ps1` builds the folder (name = `name` in `SKILL.md`),
  `validate-provenance.js --tag` and `check-dist-delivery.js` refuse an archive
  with entries outside `prompt-master/`, and `docs/installation.md` (and `.ru`)
  give the current upload path (Plugins → Add → Upload plugin, or
  Customize → Skills → + → + Create skill → Upload a skill). Skill behaviour
  is unchanged.
- The release also carries `prompt-master-<version>.skill` (+ `.sha256`), the
  ZIP's exact bytes under another name (#149): the owner's claude.ai "Update"
  form refused the `.zip` ("invalid file type") and took the `.skill`; Claude's
  help lists both for a new skill ("You can also add a `.skill` file").
  `package-skill.ps1` writes and uploads it, `validate-provenance.js --twin`
  and `check-dist-delivery.js` refuse a missing `.skill` or one whose bytes
  differ from the ZIP; `docs/installation.md` (and `.ru`) say: update an
  installed skill with `.skill` (owner's experience, not documented), add a
  new one with `.zip` or `.skill`.

## [1.76.0] - 2026-12-09

- The SKILL.md description opens with the release version (`v1.76.0. Generates ...`), because the claude.ai skill card shows only the description; `lint.js` fails when the prefix does not match the plugin version.
- Presentation adapters for ChatGPT, Claude and DeepSeek chat (K11 adapters-b):
  three `[doc]` rows in `## Adapters` of `references/presentations.md` (ChatGPT
  Slides in Space, an example deck, .pptx when prompted directly, custom
  images, XLSX/CSV by file; Claude's Code execution and file creation setting,
  one output form: the Slides artifact or a .pptx file, CSV, XLSX only with the
  setting on; DeepSeek chat file upload), eleven `[design]` decision lines
  (surface chooser or `Assumed surface:` with one neutral .pptx fallback,
  speaker notes as a wish, one output format and no .pptx or image promises for
  text LLMs, DeepSeek Harness through `Capability fingerprint:`) and the A10
  layout block with alt text and colour rules (`[practice: WCAG 2.2]`).
  Registry: capability record `openai.chatgpt-slides.app` (Plus, Pro, Business,
  Enterprise with Space access; short window) on the `chatgpt` and
  `chatgpt work` routes. Claim, decision and method rows in `docs/sources.md`;
  quotes in `docs/registry-evidence` (openai, anthropic, deepseek).
- A4 (`scripts/lib/prompt-numbers.js`) reads `86.5` and `86,5` as one value and
  the numbers of a tabular attachment's header row (`показатель;2023;2024`) as
  column names, not copied values, unless the file also holds them as values
  (#147). Data grounding gains one `[design]` line: for a target that reads the
  file, gaps in the data are named by metric and period, with no values (#148).

## [1.75.0] - 2026-12-09

- Ask the caller, not the target: a request sent by an agent or a script,
  not a person, is handled as `no questions` (SKILL.md hard rule on the
  question budget); how the target prompt runs (unattended, in CI) is not a
  sign. New `## Caller` section in `references/intent.md`: a request to ask
  from an agent or script still gets the prompt, the open forks and one
  item 5 line; the caller sets the shape of the reply and outranks the
  note, by the precedence of explicit user constraints; forks of an agent that works for a person
  are that person's to answer. Contracts [INT-48a–d], golden
  `caller-pipeline`, `caller-asked-to-ask` and the guard
  `caller-target-unattended`. README: how to delegate to the skill.

## [1.74.0] - 2026-12-09

- Not published: there is no `v1.74.0` tag or GitHub Release. The CI run on
  the merge commit 5484c81 failed because the macOS job got no runner and was
  cancelled, so the release workflow published nothing. Everything below ships from
  v1.75.0 on. The macOS job moved to an Intel runner on 2026-12-10 (PR 165).
- Claude Advisor Tool (spec 0008): the `advisor` and `advisor tool` routes now
  select the executor model (Claude Sonnet 5.5 by default, candidates are the
  Claude API records) and attach the beta tool record
  `anthropic.advisor-tool-2026-03-01.api` as a capability. Before, both routes
  returned no selected record, so the prompt shipped without a model and could
  drop the `Recommended setup:` line. The default is the owner's choice,
  consistent with the Advisor Tool docs' Sonnet-executor configuration (a
  Sonnet executor with a higher-tier advisor).

## [1.73.0] - 2026-12-09

- Presentation data grounding (K9): new `## Data grounding` section in
  `references/presentations.md`. Data reaches the prompt by what the target can
  do (a file reference for targets that read files, a verbatim table
  otherwise); a four-line Data grounding block (one source line, marked
  computed numbers, native charts with a source line, conclusions only from the
  materials); a self-check and a numbers-first step for targets that write deck
  text; the user's script keeps its wording and order; `textMode: preserve`
  only when the Gamma Classic API is named; script/data conflicts shown in the
  note and marked on the slide, not settled by picking a number. Rubric B7 is
  not applicable when the user gives their own script. Method and decision rows in `docs/sources.md`. Golden scenarios for
  CJ-04 with `checkNumbers`, A4 in the live verdict, gate piece K9.
  The Gamma app reads an .xlsx or .csv file attached in the prompt box
  ([doc], Gamma help center), so its prompt refers to the file and copies no
  numbers from it.

## [1.72.0] - 2026-12-09

- Claude Managed Agents (spec 0007): the `managed-agents` route now selects a
  model (Claude Opus 5.5 by default, candidates are the Claude API records) and
  attaches the beta runtime record as a capability, like `openai-multi-agent`;
  before, it selected nothing. The hosted-text profile says the prompt is the
  session agent's system prompt, names when to start a workflow run and what
  the agent does itself, and keeps tool limits in agent definitions (no
  allowed-tools list in packets for listed agents; a workflow run only with
  type `multiagent_20261001`). tool-profiles.md, the binding-audit reason and
  the vendor-managed carve-out in templates.md no longer treat Managed Agents
  as a topology the templates forbid. Golden: two scenarios (tier meaning).

## [1.71.0] - 2026-12-09

- Early stops in unattended runs (spec 0006): new registry tag
  `early_stop_guard` on the Fable 5.2, Opus 5.5 and GPT-6.2 Astra/Sol API
  records, with quotes. For an unattended run on a tagged record (Fable 5.2:
  only at `low`/`medium` effort or after seen early stops), quality-gate.md
  routes to the new `Finish the whole task` fragment in templates.md: it names
  the turn endings that stop a run, separates ordinary obstacles from blockers
  put there on purpose, keeps the prompt's own stop rules and the confirmation
  before risky actions. Not for interactive sessions, untagged models, Codex or
  apps. Golden: three scenarios and three neighbours (tier meaning). Live run:
  0/10 on main, 8/10 with the rule.


## [1.70.0] - 2026-12-09

- Presentation visuals (K11): new `## Visuals` section in
  `references/presentations.md` with a model-neutral image brief (job, subject,
  composition with aspect ratio, what to leave out), no numbers or text drawn
  into images, deck style as one scene sentence, a named text zone for
  background images, and no image model named unless the user named it. Method
  rows in `docs/sources.md` may now cite a deck scenario rubric item
  (`S (<scenario>:Sn)`), checked by PRS-19. Golden scenarios
  `deck-chatgpt-images` and `deck-deepseek-chat`; gate piece K11.

## [1.69.0] - 2026-12-09

- Presentations: the `Questions` section of `references/presentations.md` is
  filled. After the target question at most two meaning questions by default
  (how the deck will be seen, then audience and action), each with "Doesn't
  matter" and "Don't know"; type and key message are not asked on their own;
  slide count, density, theme and images stay knobs. Under `no questions` the
  answers go into Template O fields without a new assumption line. Gamma app:
  Express mode only when key message, audience and delivery are confirmed.
  Decks of more than about 12 slides or decision decks get the two-step mode
  (plan, then deck) as an open-fork line (K7, spec 0003).
- Golden: `gamma-assumed-settings` gets tiers — the card-count wordings
  (`card count|cards|карточ|слайд`) go `meaning` by docs/PROCESS.md section 7,
  the `Assumed settings` label stays `form`; `isWordList` moves to
  `scripts/golden-assertions.js` so K7-07 checks the pinned tiers with it (K7).
- Presentations, `Questions`: Gamma named without saying the deck is built by
  code (API, script, automation) is the Gamma app: no surface question, and the
  assumptions note under the prompt says the prompt is for the Gamma app; a
  request that says the deck is built by code names the API surface. Rubric S2
  of `deck-gamma-board-questions` also forbids the Gamma surface question.
  Found by the K7 live gate (#127, owner decision 2026-12-09); guarded by K7-14.

## [1.68.0] - 2026-12-09

- Presentation adapters (K10): rows for the Gamma app (keep my wording, one
  slide per section, `---`, targeted edits and restyle in Edit with Agent),
  Copilot in PowerPoint (organization's template, Brand Kit, Copilot's
  clarifying questions) and Gemini in Slides (brief in English: deck and slide
  generation is desktop- and English-only); tools without an adapter get the
  generic brief with brand and theme in the tool's settings. Registry: record
  `google.gemini-in-slides.app` (a capability record of the `gemini` route),
  Gamma app claims
  `card_modes` and `prompt_boundaries`; quotes for Copilot in PowerPoint (no
  registry record) in `docs/registry-evidence/microsoft.json` under
  `reference`, which `scripts/check-registry-sources.js` now accepts without a
  facts shard.
- `scripts/check-registry-sources.js`: the `reference` group is checked by one
  rule in files with and without a facts shard; an evidence file that is not a
  JSON object is an error line, not a crash; `--fetch` also looks for every
  `reference` quote (a missing one fails the run) and reports
  "quotes in files: N, checked: M". Quotes now back the Copilot template claim
  (open it first, sample slides), Gemini slide numbers and the Gamma Condense /
  Generate options; "before the prompt" left the Copilot row (no quote).
- K10 golden (docs/PROCESS.md, section 7): the slide-number assertion of
  `deck-gamma-restyle` and the slide-cap assertion of `deck-copilot-powerpoint`
  go tier `meaning` — with `evidence: request` they are still lists of
  wordings; K10-07 of `scripts/test-adapters-a.js` fails a word-list assertion
  at tier `form`. `isWordList` moved to `scripts/golden-assertions.js`.

## [1.67.0] - 2026-12-09

- Presentation charts (K8): the `Charts` section of the presentation reference
  picks the chart from the message (message → relation → chart table), one
  chart per conclusion with numbers, chart capacity, several sources as one
  storyline, and layout kept out of the slide text. Template O gains a
  `Data and charts` field after `Sections`, and `Data` asks for one storyline
  across several sources. Seven Charts rows in the method rules of
  docs/sources.md; new golden scenario `deck-sales-report-sources` (AC-5).

## [1.66.0] - 2026-12-09

- Claude Code profile (coding-agents.md): dynamic workflows. For a large
  fan-out task the prompt may ask Claude Code to "use a workflow", with the
  scope, the per-item check, how results merge, and a stop rule; scale only in
  the user's words (a prompt overrides the size guideline); no agent counts or
  roles. The `ultracode` keyword works only in a prompt the user types, not
  with `-p`; `/effort ultracode` and concurrency limits go in
  `Recommended setup:`. Registry: `dynamic_workflows` in
  `anthropic.claude-code-model-effort.claude-code` with quotes from
  code.claude.com/docs/en/workflows.
- Golden: `claude-code-workflow-fanout` (tier meaning). Spec:
  docs/specs/0005-delegation-mode.md (narrowed after step 0: on main 0/3
  answers asked for a workflow; the Grok and Cowork candidates already behaved
  correctly and were dropped). docs/PROCESS.md: an R2 scenario must fail on
  main before it enters a live run.

## [1.65.1] - 2026-12-09

- Devin Desktop (formerly Windsurf): the coding-agents section and a new
  `### Devin Desktop (formerly Windsurf)` context-file section use the Devin
  Local docs. A rule file in `.devin/rules/` carries `trigger:` frontmatter
  (`always_on`, `glob`, `model_decision`, `manual`); `AGENTS.md` and
  `AGENTS.local.md` are always-on; the Windsurf names are legacy imports.
  Devin Local may delegate to subagents on its own, so a prompt does not script
  a count or fixed roles; Cascade workflows are not suggested. Quotes in `docs/sources.md`.

## [1.65.0] - 2026-12-09

- Routing: Cursor is now Grok Build (renamed 2026-11-30). The row
  **Grok Build (formerly Cursor)** recognises Grok Build, its Terminal UI
  (`grok`), the Agents Window, and the old names Cursor, Cursor CLI and
  `cursor-agent`; the **Grok / xAI** row is now chat and API use only, so a
  request that says "Grok Build" is no longer read as a Grok chat prompt. The
  format-first rule and the settings-as-knobs note apply to Grok chat/API only.
- Coding-agents profile: the Grok Build section resolves the surface first.
  The Agents Window can launch subagents on its own; in the Terminal UI a prompt
  may ask for a workflow over independent pieces, and `--agent-budget` stays in a
  setup note.
- Routing: Windsurf, renamed Devin Desktop on 2026-06-02, gets its own row
  **Devin Desktop (formerly Windsurf)** with the file-scope rules and no
  surface question; its rule files (`.devin/rules/`, `.windsurf/rules/`,
  `.windsurfrules`, `AGENTS.md`) come from the Devin Desktop FAQ. The
  **Devin / SWE-agent** row is the autonomous agent, not Devin Desktop.
- Context files: `### Grok Build (formerly Cursor)` describes both surfaces —
  `.cursor/rules/*.mdc` for the Agents Window, `AGENTS.md` and `.grok/rules/*.md`
  for the Terminal UI, which does not load `.mdc` — and defaults to `AGENTS.md`,
  which both read. Quotes in `docs/sources.md`.
- Tests: five golden scenarios (`grok-build-agentic-binding`,
  `grok-build-rules-both-surfaces`, `grok-build-workflow-fanout`,
  `cursor-old-name-routes`, `windsurf-file-scope-no-surface`) with decision-table rows,
  offline fixtures and `source: live` samples from the PR run; the context-files
  contract checks the Grok Build section, and a new contract holds the two
  coding-agents sections, the Grok chat/API scope in SKILL.md and hosted-text; the binding audit knows
  the `grok build` and `agents window` markers; new baseline
  `docs/release-evidence/v1.65.0/binding-audit.json`.

## [1.64.0] - 2026-12-09

- Extended Self-Critique (quality-gate.md, item 1): no longer asks for the
  strongest signal word (MUST over should, NEVER over avoid). A rule now says
  when it applies and why; emphasis words (IMPORTANT, CRITICAL, all caps) are
  not used as an effort signal; NEVER only where no exception is intended,
  otherwise the condition is named ("ask before deleting files").
- Agentic Prompt Fragments (templates.md): #19 Orchestrator-as-decomposer no
  longer forbids the root from doing work itself. It delegates only large,
  independent sub-tasks, does small work itself, does not use subagents to
  re-check its own work, and owns the final deliverable; the agent ceiling moves
  to the harness and the `Recommended setup:` note. #27 Sub-agent role (a fixed
  role, duplicating the Managed Agents worker contract) is removed; Template P
  points subagent bodies to the worker contract.
- For Codex with Ultra or `use subagents as needed`, Template P is skipped: a
  single-agent prompt lists the parts as a checklist one agent could finish.
  Worker-packet and file-ownership rules apply only when the prompt sets the
  split itself.
- Golden: scenarios `orchestrator-does-own-small-work`,
  `agentic-no-booster-caps`, `multi-agent-packet-not-fixed-role` (tier meaning).
  Spec: docs/specs/0004-delegation-and-boosters.md.
- Model-decided delegation (ChatGPT Work Ultra, Codex with Ultra or `use
  subagents as needed`, Responses Multi-agent): Template P lists the task's
  independent parts and what must not be split, not an agent count or roles;
  the Vendor-managed swarm carve-out now covers these modes. The rule "do not
  apply Work's Ultra rule to Codex" is replaced: a Codex prompt must work with
  and without delegation, since the GPT-6.2 Codex guide says Ultra decides on
  its own while the subagents page names only the request/instruction trigger
  (both quotes in the registry). Responses Multi-agent profile: developer
  instructions are additive to the injected ones, no restated spawn/wait
  mechanics, no "helper" framing, unwanted nesting stated in words, and one
  developer-message line choosing proactive or explicit-only delegation. Codex
  profile: under Ultra subagents may delegate further; limits go in words,
  since the injected mode text yields to user requests. Golden:
  `codex-model-decided-parts`, `api-multiagent-additive-instructions`.

## [1.63.2] - 2026-12-09

- Fact registry: `anthropic.claude-code-model-effort.claude-code` gains
  `subagent_caps` — the Claude Code environment variables that cap subagents
  (`CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH`, default 3 layers, `1` turns nesting
  off; `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS`, default at least 20, Claude Code
  v2.1.217+), with verbatim quotes from the sub-agents page. The concurrency
  cap limits simultaneous runs only; the page sets no limit on total spawns per
  session, and the claim says so.
- Fact registry: `openai.codex-runtime.codex` gains `subagent_concurrency_cap`
  (`agents.max_concurrent_threads_per_session` in config.toml, excluding the
  primary thread; unset, Codex chooses the default; `agents.max_threads` is a
  legacy alias), quoted from the Codex subagents page.
- Process (docs/PROCESS.md): an R2 live run adds one regression answer per
  neighbouring-rule scenario to the rule arm (the stopping rule still counts
  only the new rule's scenarios), and the R2 report records mean answer length
  in characters and reference loads per arm next to the pass rate.

## [1.63.1] - 2026-12-09

- Fact registry: Gemini Nano Banana 3 (`gemini-nano-banana-3`, GA and Stable
  since 2026-12-08, paid tier only) added as `google.gemini-nano-banana-3.images-api`:
  native alpha transparency, layer decomposition, object segmentation, dense
  visual perception, direct upsampling, layered SVG and hard-mask editing (v1beta
  only), 1K/2K/4K/8K output, 14 aspect ratios, up to 14 reference images, pricing.
  The `nano banana` route now defaults to it ("Use Nano Banana 3 for new
  projects", Google image-generation guide); Nano Banana 2.1 stays a candidate
  (no announced shutdown). Nano Banana 3 is also a candidate of `gemini`,
  `google` and `image`. Evidence quotes of Nano Banana 2.1 and 3.1 Flash Image
  updated where the guide now names Nano Banana 3.

## [1.63.0] - 2026-12-08

- Presentation brief (Template O): new `Key message`, `Delivery`, `Narrative`
  and `Closing` fields; Sections titles are written as claims with evidence;
  the density profile follows the delivery mode (live talk or read without a
  presenter). A "What you'll get" line above the prompt for decks of about 6
  slides or more and decision decks points to Sections instead of repeating the
  slide list. A note "What to check after generation" sits under the prompt.
  Key message and claim-title rules point to the `Narratives` section of
  `references/presentations.md` (one owner). PM-047 now also applies to a
  missing key message, topic titles instead of claims, a chart without a
  message, density not matched to delivery, and an audience without an action
  (K6, spec 0003, #94).
- README and README.ru rewritten for the current state: a Presentations
  section, ten intent dimensions, defaults taken from the fact registry (the
  Midjourney example no longer pins a version), contributor notes; outdated
  v1.54.0 and GPT-6.1 Sol blocks removed.
- Live judge: every rubric item has an owner piece; the gate is judged only by
  the items of pieces listed in `tests/contract/gate-pieces.json`, the rest
  are reported as observations (#107, #114, #115). Process and CI: intent
  checks by key phrases, `docs/PROCESS.md`, slow Windows provers nightly
  (#112, #113).

## [1.62.0] - 2026-12-07

- Contradictions and many requirements: two explicit requirements in one
  request that cannot both hold ("50 words" and "three pages") now get one A/B
  question when questions are allowed; otherwise the prompt follows the side
  that better serves the goal and a `Contradiction:` line outside the fence
  names both sides, the side followed, and why (the Output format item 5
  notice). A request with more than 5 requirements keeps every one, grouped
  under named groups and checked for conflicts. Rules live in
  `references/intent.md`, which SKILL.md now loads for clashing or over-5
  requirements. Also removes repeated rules from the core (#79). Contracts
  INT-46 and INT-47 (iteration 9, #87).

## [1.61.0] - 2026-12-07

- Taste branch: the three prototype-first directions now sit inside the one
  fenced prompt, each with its own literal `Fit:`, `Risk / tradeoff:`, and
  `When to use:` lines (SKILL.md). The PM-056 prototype template in
  `references/templates.md` is the only place that shapes this branch: one mock
  prompt with three Direction blocks; the variant fragment no longer applies to
  it. Contracts INT-44 and INT-45 (iteration 8b, #70).

## [1.60.0] - 2026-12-07

- Taste vocabulary: a request with taste words ("clean", "modern",
  «солидно», «дорого» and the like) now loads `references/intent.md`, whose new
  table maps each group of taste words to measurable visual axes (elements per
  section, palette size, typeface class, contrast) and text axes (sentence
  length, register, slang and emoji). SKILL.md still decides the branch
  (prototype-first or a measurable spec); the table only supplies the axes it
  fills. PM-017 links to it (iteration 8, #67).

## [1.59.0] - 2026-12-07

- Gamma card count is a target, not a promise (spec 0002 AC-6, A8; path
  CJ-02). Template O asks for `Card count target:` instead of "exact N cards",
  and the Gamma profile no longer says "State an exact requested card count":
  Gamma 5 treats `numCards` as a soft target and may return a card or two more
  or fewer. When the user needs an exact structure, `Recommended setup:`
  suggests a saved template (`templateId`) or explicit Classic card boundaries
  plus a check of the generated deck. Classic `cardSplit: inputTextBreaks`
  splits at the breaks and ignores `numCards`, so the two are never paired as a
  promise. Contract `[K1-CJ02/*]` in `scripts/test-contracts.js`, golden
  `deck-gamma-api-pitch-target` and `deck-gamma-classic-breaks` with offline
  fixtures, mutation proof `scripts/w1-harness/k1-prove-gamma-target-bites.js`.
- Registry: new claim key `num_cards_semantics` — `soft_target` on
  `gamma.gamma-5-agent.generate-api`, the `auto` / `inputTextBreaks` split on
  `gamma.generate-api.generate-api`; `quality_values` (lite, standard, max) on
  `gamma.gamma-app.app`. Quotes in `docs/registry-evidence/gamma.json`.
- Registry: `gamma.gamma-app.app` gains `app_modes` (plan — the default,
  express, research — Pro and above, only with plan); its effort levels
  (`quality_values`: lite, standard, max) are now also cited to the effort
  picker article. Both sources are Gamma Help Center pages
  (`official_support`); `last_verified` moves to 2026-12-07.
- Golden (#73): the five K3 `deck-*` scenarios meet the K1 rules — they name
  AC-1 (clause added to `tests/golden/ac-conditions.json`), carry a minimal-by-AC
  sample and a bad sample for every assertion (including "the presentation
  tie-break fired on a non-presentation"). `deck-neg-speech` and
  `deck-neg-podcast-pitch` `mustMatch[0]` now accept correct core answers
  ("opening remarks", "onto my show").
- Also shipped in this release (the tag is cut from the tip of main, which
  already held them; added to this entry afterwards):
  - Domain slot: before offering options, the skill infers the request's
    domain from the situation and confirms it in one question when questions
    are allowed; under `no questions` it writes an `Assumed domain:` line next
    to `Assumed goal:`. The rule lives in `references/intent.md`, which
    SKILL.md now also loads before a domain question (iteration 5, #45).
  - Subtasks and grounded options: operations that feed one deliverable get
    grouped questions and one prompt, while operations whose results are used
    separately stay a split; every part's questions are asked in the same
    turn, one fork per question, within the core question budget. Answer
    options are read from 2-4 sources through the Canonical Trust Boundary
    when search is available, otherwise tagged `[uncertain]`, and are written
    as A) B) lines with a free-text escape (iteration 7, #59).

## [1.58.0] - 2026-12-07

- Presentations reference: a request whose artifact is a presentation (slides,
  deck, pitch deck, .pptx), whatever the route, now loads the new conditional
  `references/presentations.md` ("Four files are conditional" in SKILL.md). It
  is a frame: its seven sections open one at a time through `pm-load.js`, and
  this release fills Narratives, Density, and Layout defaults (hard rules: no
  overflow, contrast 4.5:1, bar axes from zero, no 3D pie or dual Y axes,
  0.5 in margin). Questions, Charts, and Data grounding are one-line stubs
  ("follow SKILL.md and Template O"), and Adapters holds only the Gamma 5 API
  (`numCards` is a soft target; `themeId` with `templateId` fails with 400);
  these sections and the adapters for other tools are filled in by later
  releases. SKILL.md wins on any conflict; tool rules cite vendor docs
  (`docs/sources.md`, Presentations), and each method rule there carries a
  research, practice, or heuristic status and its check layer (A, B, or
  Layout defaults).
- Presentation tie-break in `tool-profiles.md`: generic deck words
  (presentation, deck, slides, «презентация», «преза», «слайды», «питч-дек»,
  «колода», «доклад со слайдами») mark the artifact type and no longer select
  the Gamma row, which now matches only Gamma. A deck with no named tool gets
  the ordinary target question; "Copilot" alone stays GitHub Copilot; a pitch
  without "deck" and a keynote talk are not triggers.
- Contracts `[PRS-01]`…`[PRS-16]`, deck golden scenarios, and the mutation
  harness `scripts/w1-harness/k3-prove-presentations-bite.js` (now in
  `scripts/test-safe.js`). To return to the previous behaviour, install v1.55.0.

## [1.55.0] - 2026-12-06

- Goal before instructions: Intent Extraction now extracts **Goal** (the
  outcome the task serves) before Task, and the prompt states it first. Under
  `no questions`, a request that names only a step or method with no purpose,
  result, or recipient gets one `Assumed goal:` line outside the fence. When the
  user's method cannot reach the goal (the XY case), the prompt keeps the method
  and tells the executor to name the mismatch. Break down, Simplify, Split, and
  Adapt of a pasted prompt are exempt. Details in the new conditional
  `references/intent.md`; new pattern PM-067 (registry 67 IDs, 66 active).
  Contracts `[INT-01]`…`[INT-19]` in `scripts/test-contracts.js`; `[INT-19]`
  pins the whole reviewed rule text (`tests/contract/intent-text.json`).
  To return to the previous behaviour, install v1.54.0.
- Golden checks gain tiers: `form` failures fail the run (`ASSERT_FAIL`),
  `meaning` failures are reported as `SIGNAL`; answers are normalised (CRLF/CR
  to LF, non-breaking spaces to spaces) before matching, and
  `scripts/run-golden.js` stages `references/intent.md` with SKILL.md when the
  file exists.
- Registry: `openai.o3.api` moved to retired after its sunset date.

- The scheduled run reports instead of failing: `registry-freshness` no longer
  fails on `schedule` (it stays a gate on push and PR), and `registry-sources`
  treats a repository setting that blocks its PR (HTTP 403) or issue (issues
  disabled) as a warning with a compare link, writing the attention list to the
  run summary. The `registry-refresh` label is created before the issue so the
  next run finds it. Contract tests in `scripts/test-registry-attention.js`.
- Add the manual `release` workflow (`.github/workflows/release.yml`): on a
  runner with pwsh it refuses unless the commit's strict-safe CI is green and
  `release-state.js --preflight` passes, then tags with `release-tag.ps1`,
  creates the GitHub Release from the CHANGELOG section
  (`scripts/release-notes.js`) and attaches the ZIP through
  `package-skill.ps1 -Upload`. 13 offline tests in
  `scripts/test-release-workflow.js`.

## [1.54.0] - 2026-12-05

- Re-verify every production, preview and beta registry record of all 15 vendors
  against official pages (2026-12-04); the scheduled registry-freshness job was
  red since 2026-11-04. Record lifecycle changes (Fable 5.1, Haiku 4.5 and Sonar
  legacy; Gemini 3.7/3.5 Flash, Kimi K2.6/K2.7, gpt-image-2, GPT-5.6 Sol/Terra
  surfaces deprecated; Veo 3.1 preview, older GPT Image models, o4-mini,
  grok-imagine-image-quality and glm-5-turbo retired), corrected values and
  moved documentation URLs; details and recorded gaps in `docs/sources.md`.
- Add `anthropic.claude-fable-5-2.api` as the `claude-frontier` default. Move
  `gemini`/`google`/`antigravity` to Gemini 3.6 Flash and `sonar` to the Agent
  API; `gpt-image` has no default (the vendor names two successors,
  gpt-image-2.6-sunburst and -flare).
- Store verbatim evidence per record and source in `docs/registry-evidence/`
  and add `scripts/check-registry-sources.js` (offline structure check in the
  safe gate; `--fetch --bump` re-dates records whose quotes are all still on
  their pages) with 10 offline tests.
- Add the scheduled `registry-sources` CI job: it opens a refresh PR for
  confirmed records and one tracking issue for quotes that moved, so the
  registry stays fresh between manual refreshes.
- Update registry, loader, contract and traceability pins that encoded facts
  the vendors changed; re-anchor mutation G-06 on the SD 3.5 family.
- Add 39 records for the vendors' new flagships (GPT-6.2 Astra/Sol, GPT-6.1
  Terra, Claude Sonnet 5.5/Haiku 5.5/Mythos 5.2, Gemini 4 and 3.8 Flash, Grok
  4.7, GLM-5.4, Kimi K3.1 Pro, gpt-image-2.6, Nano Banana 2.1, FLUX 3, Kling
  4.0, Seedance 2.5, Luma uni-1 and others) with stored quotes, and move the
  routing defaults the vendors now recommend; details in `docs/sources.md`.
- Add model aliases `sonnet`, `haiku`, `gpt-6.2`, `gpt-6.2-astra`, `gpt-6.2-sol`,
  `sol 6.2`, `gpt-6.1-terra`, `terra`, `gpt-image-2.6` and `gamma api`
  (89 routes; binding-audit baseline `docs/release-evidence/v1.54.0/`).
- Keep operation-conditioned limits: FLUX 3 Image caps output at 4.19 MP with
  reference images; Luma Uni takes 9 references for generation, 8 for editing.
- Add per-role model selection for multi-agent prompts (`references/agentic.md`)
  driven by registry `recommended_for` tags and quoted vendor guidance.
- Fix the scheduled `registry-sources` job, which could not publish confirmed
  records on any day another record was overdue: gate the refresh PR with
  `validate-registry.js --integrity-only`, and always report stale, sunset and
  quote findings in one issue built by `scripts/registry-attention.js`
  (21 offline tests).

## [1.53.1] - 2026-10-15

- Shorten the always-loaded skill body by 757 UTF-8 bytes, from 23,944 to
  23,187, while retaining the full approval boundary in the selectable Risk
  Ladder and mandatory links to trust, redaction, and network safeguards.
- Share the readiness evidence gate and post-prompt note rules through explicit
  owners; retain the five-dimension internal critique and selective reference
  loading. Preserve every registry record and explicit legacy-model route.
- Add 42 source mutation probes for approval timing, owner-section placement,
  actual link/loader targets, trust boundaries, critique controls, and loading.
- Validate personalized Codex source/cache directories with
  `test-codex-layout.js --plugin-root`, sharing the 24,000-byte body guard with
  release lint. Add 10 installation cases, including an oversized cache whose
  unchanged source and inventory checks still pass.
- Close both P2 findings from an independent Astra/Max review and record a
  clean-context re-review with no actionable findings. Retain the 29-check
  offline gate; no real Claude runner was used.
- Refresh both README release pointers and installation verification guidance.

## [1.53.0] - 2026-10-15

- Update the English and Russian README with model/surface distinctions,
  native delegation rules, and linked offline verification and review evidence.
- Restore Sol 6.1 Codex's supported `ultra` effort and protect it with registry,
  loader, and deletion-mutation checks; retain separate API and Luna limits.
- Refresh ChatGPT's goal-first templates and artifact-specific Work acceptance;
  make Template P resolve native delegation from the receiving runtime and
  governing instructions, with scoped worker ownership and evidence collection.
- Distinguish Sol 6.1's settings-dependent Ultra support from model identity,
  Work delegation triggers, Codex instructions, and API effort values. Record
  Luna's lack of Ultra without treating it as a lack of native subagent support.
- Trace this template change through PMO-01..PMO-08 requirements, regression
  checks, and the unchanged 29-check gate with real-Claude execution blocked.
- Refresh OpenAI prompting guidance against official sources checked 2026-10-15:
  add GPT-6.1 Sol, GPT-6 Sol, and GPT-6 Luna records for API, Work, and Codex;
  recommend Sol 6.1 for Work/Codex while preserving the separate Chat route.
- Record endpoint-specific reasoning/tool limits, access prerequisites, native
  subagent triggers, and client-specific Goal activation separately from prompts.
- Add on-demand guidance for Goals, maintenance, tool descriptions, and prompt
  evaluation; extend AGENTS.md discovery troubleshooting and source traceability.
- Include newly declared runtime files in temporary release and mutation-test
  snapshots without staging unrelated working files.
- Recheck the remaining 13 stale Anthropic, Google, Kimi, Stability AI, and xAI
  records against official sources on 2026-10-15. Preserve the current lifecycle,
  tool restrictions, subscription differences, and regional deployment limits.
- Move generic Claude/Opus routes to the documented Opus 5.5 API model after
  Opus 5 became legacy; retain explicit legacy selection. Require Veo deployment
  selection before recommending its region-gated Vertex models.

## [1.52.0] - 2026-09-06

Wave D of the 2026-09-06 review plan. Three of that review's seven root causes:
**RC-2** — decisions had no single owner, so the registry policed the twenty
sentences someone had registered while the rest were restated in three to five
files and drifted; **RC-3** — the decision table was built without an oracle,
checked for shape and uniqueness but never for meaning, over 3,000 random inputs
out of 114,688; **RC-4** — the multi-host context-file mode was written from one
host's knowledge, with no host dimension and no contract on it. Wave C
(v1.51.0) owns RC-1, RC-5, RC-6 and RC-7.

Tests were written first and were red on `2f93fc5`:

- `scripts/test-contracts.js` — **4 of 15** source contract tests failed:
  the precedence bullet stated an absolute `only the top tier … survives` that
  its own next rule contradicts (T-07); the reviewer ban in Template M and
  PM-061 was unconditional while `agentic.md` and `coding-agents.md` carried the
  boundary (T-08); the re-review convergence sentence said `new Important
  findings only` in `templates.md`, `remaining` in `agentic.md` and `unresolved`
  in PM-055 (T-10); `modes/context-files.md` had no per-host sections at all,
  so `AGENTS.md` and `CURSOR.md` were promised by the description and described
  nowhere (T-11, G-05).
- `scripts/test-decision-table.js` — the exhaustive sweep found
  **INV-R56-NO-VARIANTS violated on 11,264 inputs across 128 rows** and
  **INV-VARIANTS-REQUESTED on 5,120 inputs across 32 rows**; **124 of 124**
  `scenario_rows` entries carried no `expected_output`, so every scenario was
  checked against a row id that exists rather than against a value (T-12, T-13).

### Added

- **Three rules, registry 20 → 23** (`references/rules/index.json`,
  `validate-rules` 23/23):
  - `R-021` reviewer at a consequence boundary — owner `references/agentic.md`;
    `references/profiles/coding-agents.md` carries a marked transclusion, and
    `references/templates.md` (Template M) and PM-061 carry the boundary as
    their own conditional clause rather than a second absolute.
  - `R-022` re-review convergence — owner
    `references/patterns/evaluation-review.md` (PM-055);
    `references/agentic.md` carries a marked transclusion and
    `references/templates.md:563` states the same thing in the reviewer's own
    voice.
  - `R-023` hard incompatibility outranks a user instruction — owner
    `SKILL.md`; the precedence bullet on `SKILL.md:16` now points at it instead
    of stating an absolute it does not mean.
- **`### Claude Code`, `### Codex` and `### Cursor` in
  `references/modes/context-files.md`** — one section per host promised by the
  skill description, each written from that vendor's own page read on
  2026-09-06 and not from another host's behaviour. Codex: the
  `AGENTS.override.md` → `AGENTS.md` → `project_doc_fallback_filenames` chain,
  root-to-cwd traversal with the nearer file last, and the 32 KiB
  `project_doc_max_bytes` budget. Claude Code: the four scopes, root-down
  concatenation, `CLAUDE.local.md` appended per directory, `@path` imports to a
  depth of four, `.claude/rules/`. Cursor: `.cursor/rules` and what the page
  actually confirms. What a page does not state is recorded as NOT_DOCUMENTED
  in `docs/sources.md` and left `[unverified]` in the skill instead of guessed.
- **`tests/contract/decision-invariants.js`** — six invariants, each quoting the
  core sentence it encodes (13 citations into `SKILL.md` and
  `references/agentic.md`). The table now has an oracle: R5/R6 suppresses
  variants and carries exactly one suppression token; the PM-056 taste branch
  emits exactly 3; a requested N is honoured; a hard incompatibility always
  produces a note.
- **`scripts/w1-harness/v152-prove-decision-tests-bite.js`**, in the gate
  (`test-safe` 28 → 29.
  Sixteen reverse mutations against a temp copy of the tree — the repository is
  never written to — each of which must make its named test fail with its own
  tag. An unmatched anchor is a failure, never a skip.
- **Ten rows in `tests/traceability/review-2026-09-06.json`** — finding → root
  cause → test → mutation for T-07…T-13, G-03, G-04 and G-05, in wave C's
  matrix and to its schema.
- **G-03 in `scripts/validate-rules.js`** — unregistered near-copies. The
  registry could only police text somebody had thought to register; a decision
  restated in a second file in slightly different words was invisible to it,
  which is precisely how R-021 and R-022 each drifted across three files. Every
  sentence carrying a modal (never / always / must / do not / only) that shares
  twelve consecutive words with another runtime markdown file must now be a
  registered rule, a declared transclusion, or an entry in
  `known_shared_phrases` with a `kind` and a `reason`. An exemption that matches
  nothing is an error, so the allowlist cannot go stale quietly.
- **`question_budget.quote` guard** in `scripts/test-decision-table.js` — the
  table's one citation outside the invariants. The quote must be a verbatim
  substring of the file `question_budget.source` names and must state the
  `default_ceiling` it claims to evidence; before this it was prose nobody had
  compared with the file, and it did not match.

### Changed

- **The decision table is regenerated from the invariants: 546 → 706 rows**
  (`tests/contract/decision-table.json`, by
  `scripts/tools/apply-decision-invariants.js` — a script in the repository, so
  the change is reproducible rather than 128 hand edits). **96 rows were fixed
  in place** (R5/R6 rows that emitted variants now emit none and carry the one
  suppression token) and **160 rows were added**: 128 splitting a match that
  spanned both a suppressed and an unsuppressed risk tier, and 32 splitting a
  match that spanned several requested variant counts. `expected_output` was
  filled for **127 scenarios**.
- **Totality is proven, not asserted.** `scripts/test-decision-table.js` now
  enumerates all **114,688** inputs of the declared domain product instead of
  drawing `SAMPLE_COUNT` random ones; the whole sweep takes about 30 ms.
- **`SKILL.md:16`** drops the word `only` and points at the hard-incompatibility
  rule after the `>` chain; **Template M** gains one sentence naming the
  consequence boundary at which an independent reviewer stays required;
  **PM-061** gains the matching carve-out in its Do-not-apply clause;
  **`templates.md:563`** states convergence in terms of what is still
  unresolved. Core body **23,850 → 23,869 bytes** against the 24,000-byte
  budget.
- **Golden**: scenarios **124 → 127**, offline fixtures **250 → 259** —
  reviewer-required-at-boundary, self-verifying-no-routine-reviewer,
  re-review-old-blocker-remains and the two context-file mechanics scenarios,
  each with an opposite fixture.

### Notes

- **One traceability matrix across both waves, and each harness cross-checks
  it.** `tests/traceability/review-2026-09-06.json` now carries its own
  `schema` and one row shape for waves C and D: a single test file that prints
  the tag, an `assertion_tag` of exactly `[Fnn][RC-n]`, one `rc`, and a
  `harness` field naming which harness proves the row's mutation —
  `v151` rows carry an anchor, `v152` rows name cases in
  `v152-prove-decision-tests-bite.js`. Each harness then checks the matrix
  back: v151 prints the number of rows it delegates and fails on a row that
  belongs to neither harness or is delegated without naming a case, and v152
  refuses to run unless every one of its sixteen cases is claimed by exactly one
  row. So a mutation cannot exist without a traced test, nor a traced test
  without a mutation, and a row cannot be quietly skipped by both.
- **CHANGELOG 1.47.0 claimed the decision table was total over all 114,688
  input combinations. The claim was true and unproven**: the checker drew 3,000
  random inputs and checked shape, single-winner and reachability, never
  meaning. The 1.47.0 entry is left as written; this is the correction. The
  128 rows that emitted variants at R5/R6 sat under a green gate for five
  releases, which is the same failure this repository recorded in v1.42–v1.45 —
  the suite was green because nothing guarded it.
- **G-03's first run found seven shared phrases.** Two are boilerplate and are
  allowlisted with reasons: the per-bundle load condition and the registry-
  boundary pointer, repeated in every profile bundle by design. **Five are real
  decision restatements with no owner**, listed in `known_shared_phrases` as
  `open_decision_restatement` — they print as a `WARN` on every
  `validate-rules` run until a rule is registered for each, and they are owed to
  the owner, not closed here: the source hierarchy (`quality-gate.md` +
  `profiles/research-browser.md`), the autonomous-continuation boundary
  (`templates.md` + `profiles/coding-agents.md`, paraphrased a third time in
  `SKILL.md`), the trust-boundary untrusted-data list (`SKILL.md` + Template L,
  where `SKILL.md` itself says `agentic.md` owns it), the self-critique verdict
  and the out-of-scope-observation rule (both `SKILL.md` + `quality-gate.md`).
- **The live `run-golden.js` was not run for this release** (AGENTS.md forbids
  it in this environment). The three new golden scenarios and their opposite
  fixtures are armed but only their offline half has executed; run them first on
  any regression report.

## [1.51.0] - 2026-09-06

Wave C of the 2026-09-06 review plan (`docs/PLAN_review-fixes_2026-09-06.md`).
Twelve review findings turned out to be symptoms of seven root causes; this
release closes four of them — **RC-1** (release state was derived from files and
from the working tree instead of from git), **RC-5** (record completeness was
checked neither against the family nor against the cited page), **RC-6** (the
loader's field whitelist was ad hoc and undocumented as a decision) and **RC-7**
(README examples were handwritten and checked by no contract) — plus the
cross-cutting **RC-0**: the gate proved that someone had thought to check,
never that the check would notice.

Tests were written first and were red on `2f93fc5`:

```
FAIL T-01 [F01][RC-1] scripts/release-tag.ps1 does not exist in the checkout under test
FAIL T-03 [F10][RC-1] .claude-plugin/marketplace.json plugin entry carries 1.50.0, expected 1.50.1
FAIL T-04 [F11][RC-1] the linked worktree must report the checksum mismatch, got: … PASSED
FAIL T-05 [F11][RC-1] the failure must say tags cannot be resolved, got: … PASSED
FAIL T-06 [F02][RC-1] -Upload must refuse: the ZIP holds bytes that v1.50.0 never carried (exit 0)
FAIL G-02 [RC-1] git ref storage must be read through git, never by hand: scripts/lint.js (.git/refs), scripts/lint.js (packed-refs)
FAILED: 8/8 release tooling tests failed
FAIL T-14 [F07][RC-5][G-06] family claim-key parity violated in 52 record(s) across 16 group(s)
FAIL T-15 [F07][RC-5] openai.gpt-6-astra.api must carry claim unsupported_parameters
FAIL T-16 [F09][RC-6] availability.scope must be an array, got undefined  (130 records)
ERROR: T-17 [F12][RC-7] README.md Midjourney example uses "negative:" prose
```

### Added

- **`scripts/lib/release-state.js`** — the one place that knows what the release
  state is: a single `VERSION_FILES` list (both `plugin.json` files,
  `marketplace.json`, the CHANGELOG heading), `readVersions`/`readVersionsAt`,
  `resolveTag` through `git rev-parse`, `tagTree` through `git ls-tree`, and a
  `releasePreflight` that collects every refusal instead of throwing the first.
  Every release script reads state from here and nothing parses git's internal
  ref storage any more (**F01, F10, F11**).
- **`scripts/release-tag.ps1`** — tagging is its own step (owner decision Q1).
  It refuses uncommitted release inputs, a version that disagrees with the tag
  name, a tag that already exists, and a HEAD whose tree does not carry the
  version; then it tags according to `tag.gpgSign` (**F01**).
- **`scripts/test-release-tooling.js`** — T-01…T-06, G-01, G-02. Each case
  builds a real git repository under `os.tmpdir()` from the tracked files of the
  checkout under test, with a generated ssh signing key and a `gh` PATH shim, so
  the release procedure is exercised end to end rather than in pieces. A missing
  `pwsh` is reported as a failure, never as a skip (the v1.42 lesson).
- **`tests/traceability/review-2026-09-06.json`** and
  **`scripts/test-traceability.js`** — the matrix from F01…F12 to RC-1…RC-7 to
  the tests that hold them down. The checker proves every finding and every root
  cause is covered, that every live test's file exists and really contains the
  `[Fnn][RC-n]` tag it claims to print, that every live test carries a mutation
  whose anchor still matches exactly once, and that a `pending` row (wave D) is
  only allowed while the test genuinely is not written yet.
- **`scripts/w1-harness/v151-prove-review-tests-bite.js`** — the proof for RC-0.
  For each of the 13 live tests it copies the tracked tree into a throwaway git
  repository, puts the defect back (re-adds the `-Tag` switch; drops the
  cleanliness refusal; removes `marketplace.json` from `VERSION_FILES`; resolves
  tags from a loose ref file again; restores the fail-open `catch`; removes the
  `-Upload` HEAD/blob-parity preconditions; ships an unregistered version
  carrier; hand-reads ref storage; drops a family claim key; drops Astra's
  `unsupported_parameters`; drops `regions` from the loader; puts the prose
  `negative:` block back), and requires the named test to fail there printing its
  own tag. Four controls prove the unmutated copies pass. **17/17 bite.** An
  anchor that cannot be found is a harness failure, never a skip.
- **`openai.gpt-6-astra.api`** now states what its model card documents:
  `unsupported_parameters` (`temperature`, `top_p`, `top_logprobs`, `logprobs`
  on Chat Completions, tool calling on Chat Completions) and `knobs`, each cited
  to `guides/latest-model` — verbatim on the page: "Remove `temperature`,
  `top_p`, and `top_logprobs`" and "GPT-6 Astra supports Chat Completions, but
  tool calling requires Responses" (**F07**). Silence there had read as "no
  restriction", which is the opposite of the truth.
- **Family claim-key parity** (T-14 / G-06) over every vendor, and **T-15**
  pinning Astra's keys directly.

### Changed

- **`bump-version.ps1`** writes every `VERSION_FILES` entry — including
  `.claude-plugin/marketplace.json`, which it did not know about and which
  lagged for five releases (**F10**) — and its `-Tag` switch is gone: it now
  refuses and names `release-tag.ps1`. Its `git add -A` hint is replaced by an
  explicit file list.
- **`lint.js`** resolves the release tag through git instead of reading ref
  files, and the fail-open `catch` that reported every version as tagged in an
  unreadable repository is now an error (**F11**). Version comparison covers all
  four carriers.
- **`check-dist-delivery.js`** asks git for the tag, so a linked worktree
  checked out at the tag is no longer told the release is untagged, and the
  checksum half runs wherever a `dist/` pair exists — CI included (owner
  decision Q4).
- **`package-skill.ps1 -Upload`** requires HEAD to be the tag's commit and every
  packaged byte to match the tag's blobs before it will call `gh release upload`
  (**F02**); `validate-provenance.js` is generalised to take a `--tag` instead of
  the hardcoded `v1.29.0`.
- **Loader**: `runtimeRecord.availability` is passed through whole — `status`,
  `scope`, `regions`, `sunset_on` (owner decision Q2). A gated status without the
  condition that gates it is unusable; `pm-load route claude-frontier --record
  anthropic.claude-mythos-5.app` now prints `us-organizations` (**F09**).
- **Family parity grouping**: the check first grouped by `vendor|surface`, which
  lumps an image model with a video model, a capability record with a model and
  GLM-5 with GLM-5.3, and needed **245 exceptions across 48 records**. It now
  groups by model family — `vendor | surface | channel | familyStem(model_id)`,
  with capability records excluded — which needs **52 exceptions across 19
  records over 17 compared families**, every one a product difference or a
  `NOT_DOCUMENTED` with the date the page was re-read. `familyStem` has a unit
  table in the test; the decision that a version bump ends a family (`gpt-6` is
  not `gpt-5.6`) is written down in `docs/sources.md`, not left implicit. C4's
  34 claim values read off cited pages are unchanged.
- **`default_reasoning_effort` for Astra is "present OR documented-absent"**:
  neither `models/gpt-6-astra` nor `guides/latest-model` names a default (both
  re-read 2026-09-06; the migration section says only "If you currently use
  `none` or `minimal`, start with `low` and compare results"), so the record
  carries an exception stating `NOT_DOCUMENTED` with the page and the date
  rather than a guessed value. `unsupported_parameters` is not relaxed.
- **README.md / README.ru.md**: the Midjourney example uses `--no`, the flag the
  model actually reads, instead of a prose `negative:` block (**F12**), and
  `lint.js` now fails any README image example that emulates a negative prompt
  in prose while the target's record documents a `--no` knob.
- **Gate 25 → 28 checks**: `test-release-tooling`, `test-traceability`,
  `v151-prove-review-tests-bite`. Two knobs were added to `DEFAULT_CHECKS` for
  them. A check may declare its own `timeoutMs` — the default stays 120 s, and
  the two that build a git repository per case get minutes, so an honestly slow
  check is not a spurious failure. A check may declare `toolchain: true`, which
  prepends the Claude deny-guard directory to the inherited PATH instead of
  replacing PATH with it: those two need a real `git`, `pwsh` and `node`, and a
  check that cannot run proves nothing. `claude` still resolves to the shim
  first, and the deny marker and the `fake-claude` preload are untouched, so a
  real invocation still stops the whole gate.
- **`docs/REFRESH_CHECKLIST.md`**: the release steps are rewritten around
  `release-tag.ps1`, and a new rule — a cited page with a parameters section
  makes `unsupported_parameters` mandatory.

### Notes

- **What was downgraded.** Independent verification of the review moved F07 and
  F09 to P3: neither breaks output today. They were fixed anyway, because their
  causes are shared — F07 is RC-5, the same missing family/page check that would
  let the next record ship half-populated, and F09 is RC-6, a whitelist nobody
  had written down as a decision. The point of the wave is the cause, not the
  symptom's severity.
- **What stays open.** Wave D (v1.52.0) owns RC-2 (rule ownership; F03, F04,
  F05), RC-3 (the decision table's missing oracle; F08 — 128 of 546 rows emit
  variants at R5/R6 without suppression) and RC-4 (the multi-host mode; F06).
  Their rows are already in the traceability matrix marked `pending`, and
  `test-traceability` refuses to let a row stay pending once the test exists.
- **`scripts/run-golden.js` was not run live** (AGENTS.md); the safe gate uses
  the fake runner. A regression report against this release should start by
  running it.
- Gate: lint 0 errors, 1 warning (v1.51.0 is not tagged yet — `release-tag.ps1`
  runs on the squashed commit); `test-safe --strict` 28/28 in 6m09s; registry
  validator 0 errors at `--horizon 14`; `t0-static-gate` 9/9, `t2-mutations`
  15/15, `v143-prove-assertions-bite` 41/41, `v151-prove-review-tests-bite`
  17/17; `test-registry` 69/69, `test-loader` 418/418, `test-release-tooling`
  8/8, `test-traceability` 59/59.
- **The bite harness runs one test per mutation.** A mutation reverts one defect,
  but each of the eight `test-release-tooling` mutations re-ran all eight tests —
  each of which builds real git repositories — which cancelled
  `strict-safe (windows-2025)` at its 10-minute budget. `test-release-tooling.js`
  now takes `--only <id>[,<id>…]` (unknown id, empty selection or unknown
  argument: exit 1, never a silent zero-test pass) and the harness passes the
  mutation's own test id; controls still run every file whole. Measured here:
  harness 284.7s → 83–108s, `test-safe --strict` 28/28 in 5m42s → 2m16s–2m42s
  (the 6m09s above is the pre-fix figure); check budgets cut to 180s and 420s.
- **The CHANGELOG footer link is derived from `homepage` in `plugin.json`, not
  from `remote.origin.url`.** In every C:/ clone and worktree the origin is a
  local path, so each release since v1.45.1 wrote `[x.y.z]: Z:/…/releases/tag/…`
  and the integrator corrected it by hand — the same "state read from the wrong
  source" class as RC-1. The footer is now `<homepage>/compare/vPREV...vNEW`.
- **Two gate checks run with a real toolchain on PATH.** `test-release-tooling`
  and the v151 bite harness need `git`, `pwsh` and `node`; for exactly these two,
  `test-safe.js` prepends the Claude deny-guard directory to the inherited PATH
  instead of replacing PATH with it. The `claude` shim still resolves first and
  the `fake-claude` preload stays, so a real model invocation still fails the
  gate. The gate now takes about six minutes; per-check `timeoutMs` was added
  (600 s / 900 s for these two).

## [1.50.0] - 2026-09-06

Wave B of the Astra/Fable plan. The skill now resolves an **execution mode**
after the surface and before the template, and carries a root/orchestrator
template for runtimes that really do delegate. No new surface and no new
registry record: wave A (v1.49.0) owns the registry side of this plan.

### Added

- **Execution mode** — a new `## Execution Mode` section in
  `references/agentic.md`, resolved after the surface and before the template,
  with exactly three values: `chat` (a human reads the reply, nothing is
  executed), `single-agent` (one loop runs tools or changes state), and
  `multi-agent root` (a root delegates independent workstreams). It is not a
  fifth surface — ChatGPT Chat, ChatGPT Work, Codex, and Responses API remain
  four separate surface choices — and it never consumes a question slot: it is
  derived from the resolved surface and the requested work, and under
  `no questions` it is declared as `Assumed execution mode: [mode]` with the
  unresolved fork listed. A surface → mode table maps the seven routed
  surfaces. The cost in the always-loaded core is one 87-byte sentence in
  `SKILL.md`: body **23,763 → 23,850 bytes** against the 24,000-byte budget.
- **`Template P — Multi-Agent Developer Message`** in `references/templates.md`
  — the root/orchestrator developer message: mode line, scope with an ending
  condition, spawn policy, inherited subagent scope, workstream packets,
  legibility, evidence contract, root-only final synthesis, and stop-work. It
  points at existing fragments instead of copying them, and it is reachable
  from `hosted-text.md` (Responses Multi-agent, ChatGPT Work, Managed Agents)
  and `coding-agents.md` (Codex, Claude Code). Mechanism — enable flags, beta
  headers, concurrency caps, effort — stays in `Recommended setup:` outside the
  fence.
- **Five new agentic prompt fragments** in `references/templates.md`: autonomy
  opener, last-paragraph check, batch independent tool calls, compaction
  preserve, and progress updates (a pointer to Template M's cadence rather than
  a competing statement).
- **Tag-driven chat rules** in `references/profiles/hosted-text.md` for records
  carrying `prose_default`, `anti_slop`, `positive_formatting`,
  `ask_when_material`, `implied_action`, or `tool_applicability_required`. The
  rules key off the tags wave A added to the schema, so a new record inherits
  them through its own tags and not through a branch keyed by model name.
- **Coding-agent hygiene lines** for Codex and Claude Code in
  `references/profiles/coding-agents.md`: no tests nobody asked for, targeted
  edits over whole-file rewrites, an audit of the agent/skill/memory files the
  run will load, and a re-sweep of the effort level whenever the model changes
  (effort names do not carry the same amount of thinking across models).
  Precedence stays a pointer to `SKILL.md`, not a restatement.
- **A repair clause on PM-065** (`references/patterns/agentic-execution.md`):
  when rewriting an inherited prompt, delete the lines that make the target hold
  every finding until the final response, delete the anti-formatting bans with
  them, and put the positive formatting rule in their place.
- **Five new rules, registry 15 → 20** (`references/rules/index.json`,
  `validate-rules` 20/20):
  - `R-016` execution mode resolves after the surface — owner
    `references/agentic.md`
  - `R-017` every scope carries an ending condition — owner
    `references/templates.md`
  - `R-018` agent messages and the final answer stay legible — owner
    `references/templates.md`
  - `R-019` subagents inherit scope, ending condition, and stop-work — owner
    `references/agentic.md`
  - `R-020` tool applicability belongs in the prompt — owner
    `references/profiles/hosted-text.md`
- **`executionModeAndMultiAgentTemplateContract()`** in
  `scripts/test-contracts.js` (10 → 11 source contract tests): Template P
  exists and carries the mode line and the ending-condition sentence;
  `agentic.md` carries the three mode values and the R-016 sentence;
  `hosted-text.md` states the R-020 sentence exactly once; the ChatGPT profile
  section carries no `Execution mode:` line, because that line belongs to
  Template P; and no runtime markdown leaks `gpt-6-astra`,
  `claude-fable-5-1`, or `claude-mythos-5-1`.
- **A loader case** in `scripts/test-loader.js` pinning that `template P`
  resolves to the same bytes as the `Template P — Multi-Agent Developer
  Message` section of `templates.md` (415 → 416 loader tests).
- **Six golden scenarios** covering the mode line, its contractual absence in
  chat, the positive formatting rule, the spawn-policy line, tool
  applicability, and `Assumed execution mode:` under `no questions` — 118 → 124
  scenarios, 235 → 250 offline fixtures (at least one `expectedPass: false`
  per scenario), every new scenario mapped to an existing decision-table row.
- **The multi-agent hook accepts "developer message" and "system message" as
  the prompt object.** Template P is a developer message, and "write a
  developer message for a root agent that spawns subagents" stayed silent
  because Class A required the literal word "prompt"; a bare "message" still
  does not fire, and the doc-editing false positive stays silent (27 → 29 hook
  fixtures).

### Changed

- **`SKILL.md` gains one sentence** at the end of the "Surface before model or
  mode" rule: the execution mode is resolved in `references/agentic.md` before
  a template is chosen. The two pinned surface regexes are unchanged — the
  sentence is inserted after the last anchor either of them reads.
- **The ChatGPT profile forbid-list** in `test-contracts.js` now also rejects
  `multi_agent.enabled`, `max_concurrent_subagents`, and `spawn_agent`: the
  multi-agent mechanism is API-side and must not migrate into a chat profile.
- **`references/quality-gate.md`** gains one failure mode — a chat request
  mixed with multi-agent mechanics, or a missing execution mode where the
  runtime needs one.
- **`references/tool-profiles.md`** states that the mode is resolved after the
  surface, not with it, and points at `## Execution Mode`.
- **The decision table is unchanged in shape.** The mode does not become a
  column: its 13 fields model the question/fallback core, and an agentic column
  would have to be filled on all 546 rows for zero gain in what the table
  decides; the new scenarios are registered in `scenario_rows` instead.
- **`marketplace.json`, both `plugin.json` files** move to 1.50.0.

### Notes

- **Vendor guidance is reused as short skill-owned fragments, verbatim only
  where the vendor gives an exact formulation.** The two pages this release
  draws on are the OpenAI **Model Spec (2026-08-18, CC0)** — the ending
  condition and inter-agent legibility sentences — and Anthropic's **Prompting
  Claude Fable 5.1** guide — the positive formatting sentence, the
  mannered-prose line, batching, the autonomy opener, and tool applicability.
  Everything else is paraphrased under a skill-owned rule id. The leaked Codex
  system prompt is not a source and nothing here rests on it; `docs/sources.md`
  records both the adoption list and the exclusions.
- **The live half of the golden suite was not run.** `run-golden.js` is
  authorization-gated and stays that way; the offline regex half and the whole
  static gate cover this release, the same precedent as 1.47.0 and 1.48.0. What
  a live run would check: the model prints the mode line for a root prompt,
  never prints it for a chat prompt, and does not drag API handles into the
  body. That run is the first action on any regression report against this
  release.
- **Byte deltas** — `agentic.md` +1,963; `templates.md` +4,383;
  `hosted-text.md` +3,909; `coding-agents.md` +2,100; `tool-profiles.md` +116;
  `agentic-execution.md` +258; `quality-gate.md` +161. Only `SKILL.md` has a
  per-file budget in lint, and it ends 150 bytes below it.
- Gate: `lint` 0 errors; `validate-rules` 20/20; `test-reachability` 11/11 (50
  runtime files, 50 reachable); `test-contracts` 11/11; `test-loader` 416/416;
  `test-safe --strict` 25/25.

## [1.49.0] - 2026-09-06

Wave A of the Astra/Fable registry plan: two new frontier models enter the
registry — GPT-6 Astra and Claude Fable 5.1 — and every OpenAI-surface default
plus the first `claude-frontier` default move onto them. Wave B (execution
mode, Template P, chat rules) is a separate release tracked for v1.50.0 and
does not depend on this one.

### Added

- **Six new registry records** (`last_verified: "2026-09-06"`):
  `openai.gpt-6-astra.api`, `openai.gpt-6-astra.app`, `openai.gpt-6-astra.codex`,
  `anthropic.claude-fable-5-1.api`, `anthropic.claude-fable-5-1.app`,
  `anthropic.claude-mythos-5-1.app`. Mythos 5.1 is account-gated to Project
  Glasswing participants and has no route of its own; it is reachable through
  the `mythos` and `claude-frontier` aliases.
- **Three new routing aliases** — `astra`, `gpt-6`, `gpt-6-astra` — family
  aliases with no default, matching the existing convention for a name that
  spans more than one surface until the chat/agentic split is resolved.
- **Six new `prompting_constraints` tags** added to the schema enum so wave B
  can write chat and agentic rules by tag instead of by model name:
  `prose_default`, `anti_slop`, `positive_formatting`, `ask_when_material`,
  `implied_action`, `tool_applicability_required`.

### Changed

- **`openai-api`, `openai-reasoning`, `responses-multi-agent`,
  `openai-multi-agent`, `chatgpt`, `chatgpt work`, `codex`** now default to
  GPT-6 Astra (the `.api` record for the four API-surface aliases, `.app`/`.codex`
  for the ChatGPT and Codex ones). GPT-5.6 Sol/Terra/Luna stay in the registry
  as candidates, not defaults.
- **`claude-frontier` gets its first default**, `anthropic.claude-fable-5-1.api`.
  Bare `claude` is unchanged and still resolves to Opus 5.
- **Sol/Terra/Luna `.app` and `.codex` records re-verified** against the current
  `learn.chatgpt.com/docs/models`: effort levels and app modes matched the
  registry verbatim, so only `last_verified` moved to 2026-09-06 — the drift a
  planning pass had reported turned out to be a rendering difference (Light in
  the apps, Low in the CLI), not a page change.
- **`scripts/test-registry.js` and `scripts/test-contracts.js` re-anchored** to
  the new defaults: the assertion that `claude-frontier` carries no default is
  narrowed to the `fable`/`mythos` family aliases and replaced with a positive
  pin on `anthropic.claude-fable-5-1.api`; the model-name leak regex now also
  matches `gpt-6-astra`.
- **Repo Codex agent configuration (`.codex/agents/*.toml`) moved to
  `gpt-6-astra`** (agent A5, decision D8). The SHA-256 freeze test now reads a
  new `docs/release-evidence/v1.49.0/orchestration/` evidence file instead of
  the historical v1.38.0 one, which is left untouched.
- **`marketplace.json` version aligned to 1.49.0** — it had been left at
  1.45.1 since before the skill-optimization releases.

### Notes

- **Astra `.app`/`.codex` are recorded `public`** on the strength of
  `learn.chatgpt.com/docs/models`, which lists Astra with no restricting
  sentence, even though the launch post still reads "rolling out today to a
  limited set of organizations". Owner decision (D5); recheck 2026-09-20 and
  roll the default back on a patch release if a restricting sentence appears
  on either page.
- **The multi-agent guide contradicts the model page.**
  `guides/responses-multi-agent` says multi-agent is "available as a beta
  feature with all GPT-5.6 models", while the Astra model page lists
  multi-agent orchestration among its retained capabilities and ships a
  subagent-delegation prompt. Left unresolved and recorded in
  `docs/sources.md`; the beta capability record is not defaulted either way.
- **Claude Mythos 5.1 is absent from Anthropic's overview and deprecation
  tables.** The record carries `sunset_on: null`; add a real date the day a row
  for it appears.
- **Two gate scripts were pinned to a past release and broke on this one.**
  `scripts/w1-harness/t0-static-gate.js` read its ground truth from
  `docs/release-evidence/v1.38.0/orchestration/g0b-smoke.json` by literal path,
  so re-binding the Codex agents made T0 report nine mismatches while
  `validate-codex-agents` and `test-codex-agents` had already moved to the
  v1.49.0 envelope; it now picks the newest `orchestration/g0b-*.json`, the
  rule `v142-binding-audit.js` adopted in v1.43.0 for the same reason. The
  binding-audit artefact itself was regenerated as
  `docs/release-evidence/v1.49.0/binding-audit.json` (73 aliases; the v1.45.0
  artefact said 70). Historical evidence files are byte-identical.
- **The whats-new source URL was corrected before merge**: the record cited
  `about-claude/models/whats-new-fable-5-1`, which answers 404; the page lives
  at `models/fable-5-1/whats-new-fable-5-1`. A citation that does not resolve
  is not a citation — the integrator now curls every new source URL.
- Gate: lint 0 errors; `test-safe --strict` 25/25; registry validator 0 errors
  (130 records, 73 routes); T0 9/9; T2 and the v1.43 harness pass. Live
  `run-golden.js` not run (authorization-gated).
- **`scripts/w1-harness/*` has no anchors on any of these six records**
  (checked before this release) — nothing there needed re-anchoring.
- **Gate is offline only.** `run-golden.js` was not run (authorization-gated
  per `AGENTS.md`); first action on a reported behavioural regression.

## [1.48.0] - 2026-09-03

Wave 3 of the skill-optimization plan: the rules that were restated in several
files now have one owner each, and the registry's dead field is gone. Stacked on
v1.47.0 and released with it on the offline gate by the owner's decision
(2026-09-03); the live half of the acceptance remains an open follow-up.

### Changed

- **PM-057 has one statement** (`references/patterns/agentic-execution.md`, rule
  R-013). It was restated at seven sites, and the two statements inside
  `references/agentic.md` had already drifted apart — the Risk Ladder escalator
  enumerated the thresholds, the coordinator rules paraphrased them. The
  enumerating sentence survives as a byte-identical marked transclusion; the
  other five sites are pointers or bare `PM-057` cross-references.
- **The Sonar caveat has one statement** (`references/patterns/research-evidence.md`
  under PM-045, rule R-014). Six sites in five wordings became one canonical
  sentence, two marked transclusions where a contract pins the wording
  (SKILL.md and Template N), and pointers elsewhere. The one profile sentence a
  different regex pins verbatim is left as is and noted.
- **The trust boundary** keeps its owner (`references/agentic.md`, R-009); the one
  genuine restatement in SKILL.md is now a pointer with the loader command. The
  fenced payload in templates that ships into generated prompts is asserted on
  output by a golden scenario and stays.
- **Seven `## Registry boundary` paraphrases → `references/registry-boundary.md`**
  (rule R-015): one canonical sentence, and each profile keeps only a pointer
  plus at most one line of its own specifics (−1.5 KB across the seven
  profiles).
- **`routing_default_for` is gone from every record** (−3.9 KB across 18 shards).
  It was always `[]`; defaults live in `facts/index.json`. The schema now rejects
  the field, the validator says so in words ("routing defaults live in
  index.json, not on records"), the `recordDefault` mutation still bites, and
  four harness anchors that included the line were rewritten.
- SKILL.md body 23,794 → 23,763 bytes.

### Notes

- The rules registry holds 15 rules; `validate-rules` proves each has exactly
  one owner and rejects an unmarked copy or a drifted marked copy (both
  experiments repeated in this wave).
- Two agents appended a rule as R-013 in parallel; the integrator renumbered the
  registry-boundary rule to R-015. A registry that assigns ids by position
  invites this — a follow-up could derive ids from the owner path.
- Gate: lint 0 errors; `test-safe --strict` 25/25; registry validator 0 errors;
  validate-rules 15/15; reachability 50/50 files.

## [1.47.0] - 2026-09-03

Wave 2 of the skill-optimization plan: the core file is a third smaller, every
rule has one owner the gate can name, and the acceptance of a core rewrite has
an offline half that runs in milliseconds. **Released on the offline gate by the
owner's decision (2026-09-03):** the live half — a `run-golden.js` pass over the
36 SKILL.md-sensitive scenarios before and after — was not run and stays an open
follow-up, the first thing to do if a behavioural regression is reported.

### Changed

- **SKILL.md body 36,210 → 23,794 bytes** (−34 %), under a new 24,000-byte lint
  ERROR that replaces the 250-line warning the file had learned to satisfy with
  longer lines. Nothing was dropped: the extended self-critique, the technique
  catalogue, safe techniques, the agentic output warning and the scope/agentic
  repairs moved to `references/quality-gate.md` (8.2 KB, loaded for agentic,
  research, composite and high-risk prompts); the Memory Block and context
  placement moved to `references/context-memory.md` (1.9 KB, loaded when a prompt
  references session history). Each leaves one pointer line with its loader
  command. The question / target / format / variants procedure is stated once;
  meta-commentary about the document is gone except the precedence sentence.
- **Five contradictions closed with decided wording, not silent choice:**
  targetless Break down / Simplify / Split of a pasted prompt needs no target
  question (body now agrees with the frontmatter); `⚙️ Recommended setup:` is
  emitted only when the route resolved through the registry, never as
  `[unverified]`; there is exactly one suppression token, `Variants suppressed:
  R6/high-risk.`; the PM-056 taste branch is declared the one explicit exception
  to "no variants without a request", labels `Fit:` / `Risk / tradeoff:` /
  `When to use:` kept; a hard incompatibility (capability absent or forbidden by
  the registry record) wins over a user constraint and is reported in one line,
  a soft tool preference yields to an explicit instruction. Target and surface
  occupy one question slot; "after target" means after the target is resolved.
  The precedence order itself did not change.
- **Every pinned sentence is verbatim.** No lint, contract or routing regex was
  re-anchored; the seven core sentences the rules registry owns occur exactly
  once.
- **Agent memory files** (`## Agent memory files`, 3.1 KB) moved from
  `profiles/coding-agents.md` to `references/modes/context-files.md`; the
  profile keeps a pointer. **`hosted-text` and `local-text` route to the Canonical
  Prompt Structure** skeleton via the loader, overridden by a profile-specific
  template when the route names one.

### Added

- **`references/rules/index.json` + `scripts/validate-rules.js`** — twelve rules,
  each with one owner file; the owner must contain the sentence verbatim exactly
  once, and no other runtime markdown may restate it unless wrapped in
  `<!-- rule:R-00N -->…<!-- /rule -->` and byte-identical. Proven to bite on a
  pasted copy, a drifted marked copy, an unregistered marker and a reworded
  owner.
- **`scripts/test-reachability.js`** — the reference graph of the shipped tree
  (links, loader commands, profile rows, the two indexes): every manifest file
  is reachable from SKILL.md or read by a gate script, every template letter is
  routed, no reference points outside the manifest. 49 files, 49 reachable.
- **`tests/contract/decision-table.json` + `scripts/test-decision-table.js`** —
  the offline half of the acceptance: 546 rows over the request inputs
  (target / surface / format known, ordinary text, question budget, risk tier,
  taste task, variants, split, pasted prompt, route resolved, incompatibility),
  total over all 114,688 input combinations, consistent, and every golden
  scenario mapped to one row. A negative file with the two historical
  collisions — PM-056 labels vs "no variants", two suppression tokens — is
  rejected by the same checker.
- **71 offline golden fixtures** (164 → 235) for the 31 scenarios that had none,
  and **four new scenarios** for the known holes: a prompt fix with no refusal
  history, the PM-056 blindspot branch, an ordinary text task with no format
  question, a verbatim `Variants suppressed:` on a high-risk request.
- Gate: 22 → 25 checks (`validate-rules`, `test-reachability`,
  `test-decision-table`).

### Notes

- **21 KB was not reached.** The plan's floor assumed the pattern shards owned
  more of the repairs than they do; pushing always-needed rules into
  conditionally-read files was forbidden by the owner's decision, so the body
  stopped at 23,794 with ~200 bytes of headroom.
- **Reachability derives gate-read data files from the scripts' own path
  literals** (`rules/index.json` from `validate-rules.js`), not from a list — a
  list would excuse exactly the file it forgot.
- **Method.** Four agents in isolated worktrees (rules, core, decision table,
  modes); the core and decision agents were cut off once by the Opus session
  limit and re-run — the core retry kept its predecessor's two new files and
  redid the byte work (the first draft was 24 % over the ceiling); the decision
  table was built on Sonnet from the decided rules, not from SKILL.md.
- Gate: lint 0 errors; `test-safe --strict` 25/25; registry validator 0 errors.

## [1.46.0] - 2026-09-02

Wave 1 of the skill-optimization plan: the skill stops reading whole files to
use a few hundred bytes of them. Prompt logic is unchanged; what changed is how
much context a single request loads — and what the gate can see.

### Added

- **`references/scripts/pm-load.js`, a read-only context loader.** `route
  <alias>` prints the routing row, the selected record's runtime fields and a
  staleness verdict instead of `facts/index.json` (19.5 KB) plus a provider
  shard (16–26 KB): `claude-code` 3.5 KB, `chatgpt` 1.5 KB, `glm` 3.3 KB,
  `perplexity` 3.1 KB, `image` 1.0 KB. `section <file> "<heading>"`,
  `template <X>` and `pattern PM-NNN` print one markdown section instead of a
  46 KB templates file — Template M is 4,921 bytes, with the `## Objective` /
  `## Context` headings inside its fenced example correctly ignored (a naive
  split returns 239). Errors are JSON with a manual fallback and exit 0, so a
  model that cannot run Node reads the index the old way rather than guessing.
  Zero dependencies, no network, no writes; paths are confined to the skill
  root and the runtime manifest.
- **`scripts/test-loader.js`** — 407 offline checks, in the safe gate (now 22
  checks): every alias against an independent parse of index + shards, every
  heading in templates, profiles, agentic and pattern shards against a
  fence-aware split, the error paths, a static ban on network and write APIs,
  staleness fixtures around the thresholds, and a drift injection that proves
  the comparison bites.
- **`references/policy.json`** holds the freshness thresholds (14 days for
  preview/beta/limited, 60 for production, none for legacy/deprecated/retired).
  `validate-registry.js` reads them from there — missing or malformed policy
  fails closed — and grows `--horizon <days>`, which warns for every record due
  within the horizon. `test-registry` pins that the thresholds come from the
  file. Lint now rejects `14 days` / `60 days` in SKILL.md: the rule has one
  home.
- **A scheduled CI job.** `registry-freshness` runs `validate-registry.js
  --horizon 14` daily (`17 6 * * *`). The registry sat red from 2026-08-30 to
  2026-09-02 because nothing ran between releases; now something does.
- **Description parity.** SKILL.md and the Codex stub carry one description
  (555 characters, third person, the trigger verbs and the agent-memory file
  list, the targetless Break down / Simplify / Split allowance and the
  non-prompt catch-all restored); `test-codex-layout` asserts both frontmatters
  name the same verbs and files, with an adversarial drift case.
- **Hook fixtures** for a false negative ("I need a prompt to coordinate 5
  agents" now fires) and a false positive ("fix the multi-agent prompt template
  in templates.md" no longer does), plus an on-disk check that the file and
  heading the note points to exist.

### Changed

- **SKILL.md, three routing paragraphs (+386 bytes).** Tool Routing says to run
  the loader after choosing the profile row and to fall back to the index only
  if it cannot run; the freshness paragraph names the fields and the policy file
  instead of numbers; the Diagnostic Checklist loads one pattern with
  `pm-load.js pattern`; Reference Files gains the `section` / `template`
  commands. Every pinned sentence is verbatim; no hard rule or output contract
  moved.
- **The multi-agent hook note is a 182-byte pointer** to the "Agentic Prompt
  Fragments" section via the loader, down from 1,268 bytes that duplicated
  SKILL.md and templates.md.
- **Templates A–F are gone** (−6.2 KB from templates.md). No profile, pattern or
  rule ever routed to them; the `### Candidate / Variant Set Fragment` that
  lived inside Template D moved under `## Shared Fragments`, where lint still
  finds it. `## Canonical Prompt Structure` stays. `docs/reference.md` and
  `docs/reference.ru.md` now promise nine templates plus the canonical skeleton
  instead of fifteen.
- **The link inventory is derived, not enumerated.** `validate-registry.js`
  takes the markdown files it checks from the `.md` entries of the runtime
  manifest (22 files, identical to the old literal list), and the literal
  "exactly 44 files" pin in `test-contracts` is gone — the manifest↔tree
  reconciliation guards drift. Two of this wave's own branches independently
  re-added that literal (43 and 46); a count in a test is a magnet for exactly
  this.
- `.claude-plugin/marketplace.json` gains `version`, `homepage` and `license`.

### Removed

- **`references/models.md`** — dead since v1.33.0; it only pointed to the
  registry. Its readers in lint and the source contracts and its row in the
  reference docs are gone; the runtime manifest is 45 files. Historical hashes
  that describe past tags are untouched.

### Notes

- **Expected per-request context** (plan §3.4, from the measured outputs): a
  ChatGPT prompt 163 KB → ~51 KB, an agentic Claude Code prompt 170 KB → ~88 KB,
  a Midjourney prompt 129 KB → ~52 KB. Not verified live — prompt logic did not
  change, only delivery; a live golden run remains authorization-gated.
- **Found and left alone:** `test-codex-agents` freezes the SHA-256 of
  `.codex/agents/*.toml` against v1.38 release evidence, so their stale "v1.38"
  descriptions cannot be edited without touching historical evidence — the toml
  edit was reverted and the guard is recorded for the ownership-gate wave.
  `scripts/w1-harness/v142-prove-assertions-bite.js` has a pre-existing SKIP
  and is not in the gate.
- **Dates.** Preview/beta records re-verified in v1.45.1 fall due again on
  2026-09-16; `--horizon 14` currently warns for 14 records.
- Gate: lint 0 errors; `test-safe --strict` 22/22; registry validator 0 errors.

## [1.45.1] - 2026-09-02

The registry went red on 2026-08-30 — 34 image and video records crossed the
60-day freshness window and four Moonshot records carried a sunset date that
had already passed — and nothing between releases was there to notice. This
release re-verifies every record that was stale or due within fourteen days
(67 of 124) against the page each one cites. As in v1.45.0, the dates were the
smallest thing wrong.

### Fixed

- **Four Moonshot records described models that no longer answer.** The Model
  List now reads "The `kimi-k2.5` and `moonshot-v1` series were officially
  retired on August 31, 2026. Calls to these models now return a 404 (model not
  found) error." All four move to `retired` / `unavailable`, keep the date as
  their shutdown, and lose the operating claims no page states any more; the
  parameter reference, which they cited for sampling defaults, no longer lists
  them. They stay selectable, like every other retired record, so a caller who
  names one is told what happened.
- **Three records asserted an API surface the vendor denies or never documented.**
  FLUX.2 [dev] has no hosted endpoint — the pricing table reads "Local only …
  Open weights, non-commercial (no hosted API)" and `openapi.json` has no
  `/v1/flux-2-dev` — so its API record is `retired` / `unavailable` with the
  open-weights fact recorded in words. `flux-2-klein` is not an endpoint either:
  the live paths are `flux-2-klein-4b`, `-9b` and `-9b-preview`, and klein takes
  at most 4 reference images, not 8. Both, plus [pro] and [max], carried
  `guidance 1.5–10` / `steps 1–50` claims that belong to [flex] alone — only
  `Flux2FlexInputs` declares those parameters; the others now say so as
  `unsupported_parameters`.
- **The Gemini Omni record named a model the page no longer knows.** The Omni
  page documents `gemini-omni-1.1-flash` and contains zero occurrences of
  `gemini-omni-flash-preview`; the record now carries the versioned id, and
  since the id has no preview suffix and the page no preview or allow-list
  wording, it reads `production` / `public`.
- **Three Veo GA records cited a page that names no GA model.** The Gemini API
  Veo page publishes only `-preview` ids; the `veo-3.1-*-001` ids live on the
  Vertex AI model page, which now backs them. Reading that page found two
  defects the router page had hidden: `veo-3.1-fast-generate-001` does not
  offer 4K ("Supported output resolutions: 720p, 1080p"), and
  `veo-3.1-lite-generate-001` is "Launch stage: Preview", so it is
  `preview` / `limited`, not production. The `veo` default (`generate-001`,
  GA) is unaffected.
- **Two Gemini 3.1 Flash Image claims were the sibling's.** Style references
  are Pro-only ("N/A | N/A | Up to 3 images to be used as style references"),
  and the recorded ten aspect ratios were the Flash *Lite* sentence; this
  model's own table lists fourteen, adding the panoramic 1:4, 1:8, 4:1, 8:1.
- **Grok 4.5 reasoning defaults were inverted.** The reasoning guide reads
  "If not specified, `reasoning_effort` defaults to \"high\". Reasoning cannot
  be disabled." — the record said `low` and offered `none`. Its
  `recommended_for` now follows its own card ("intelligent coding model for
  agentic software, engineering, and workflow tasks"); the models index now
  routes "everything else, including code" to Grok 4.6, which the registry does
  not have yet (see Notes). Three claims no cited page states — knowledge
  cutoff, preferred API, base URL — are withdrawn.
- **Four Grok Imagine records lost their source without losing the model.**
  The Imagine page was rewritten around `grok-imagine-image-2.0` and
  `grok-imagine-video-1.5`; the older ids survive on their model cards and in
  the pricing table with no deprecation label, and now cite the cards. Every
  capability claim the old page used to state (aspect ratios, resolutions,
  durations, operations) is withdrawn; the multi-image limit rises to 5
  ("up to 5 source images in a single request"); the negative-prompt fact
  stays as an absence claim, since the API documents no such parameter.
- **DeepSeek V4's `reasoning_content` rule was stated without its condition.**
  The thinking-mode guide requires passing `reasoning_content` back only "for
  requests carrying the `tools` parameter" (omitting it there returns 400);
  "If the request does not carry the `tools` parameter: `reasoning_content`
  does not need to be passed back." Both records say so now, read `public`
  (no page gates them — "API is updated & available today!"), and Flash loses
  a `coding` recommendation the page gives to Pro.
- **Claude Fable 5 and Sonnet 4.6 are legacy on the API.** The models overview
  files both under "Legacy models (still available)"; the deprecations table
  keeps them Active with retirement "Not sooner than" 2027-02-17 (Sonnet), so
  `channel` is `legacy`, `availability` stays `public`, and no sunset date is
  invented. The Fable 5 promotional-access claims are rewritten from the
  retitled support article: the promotion "ended on July 19, 2026", Fable is
  a standard part of Max and premium Team/Enterprise seats, and Pro and
  standard seats run on pay-as-you-go credits. Haiku 4.5 loses
  `adaptive_thinking` and `fixed_thinking_budget_forbidden`: the overview table
  gives it "Extended" thinking with effort "Not supported".
- **GPT-5.6 in ChatGPT and Codex.** The picker presets are "Smarter" and
  "Faster" (plus Power and Advanced), not "Powerful" / "Efficient"; Codex has
  no "Codex app" surface, and only Sol is supported in Codex cloud. The API
  records' `image.detail` knob offers `original` / `auto` only.
- **GPT-image-2 and the OpenAI shutdown dates.** `quality` accepts `auto`
  (the default), the size rule has a fourth bound ("Total pixels must be at
  least `655,360` and no more than `8,294,400`"), the knob is
  `output_compression`, and the unverifiable 16-reference limit is withdrawn.
  The 2026-12-01 image shutdowns and the 2026-09-24 Sora shutdown are still
  stated — but only on `/api/docs/deprecations`, which no record cited; six
  records now do. Sora's duration, extension and resolution claims are
  withdrawn: the catalogue documents only the id, and the video guide
  contradicts them.
- **Kling, Luma, Midjourney, LTX.** Kling 3.0's current endpoint has no `mode`
  field — it exposes `resolution` 720p/1080p/4k directly, so the std/pro
  claims, the cfg_scale that survives only on the page marked "legacy", and a
  video-extension endpoint the capability map shows as unsupported are gone.
  Luma Ray 3.2 is confirmed, with its edit knobs now cited to the Editing
  guide that states them. **Midjourney V8.2 has been the default since
  2026-07-24**; the V8.1 record is `legacy`, its release date corrected to
  2026-04-14 (2026-06-10 was its default-since date), and Pan/Editor fall back
  to the new Edit Model, not V6.1. **Lightricks files LTX-2.3 under "Legacy"**
  behind LTX-2.5; both records are `legacy`, their spec-sheet claims (4K, 50
  fps, audio, guidance/steps) are withdrawn because no current page states
  them, the distilled checkpoint is a fixed "8 steps, CFG=1", and the
  `lightricks` / `ltx` aliases carry no default until an LTX-2.5 record exists.
- **Stability, Runway, ByteDance.** SD 3.5 `cfg_scale` is 1–10, not 1–20, on all
  four records, and `sd3.5-large` loses `edit_operations` (the Edit and Control
  sections attribute nothing to any SD3 model). Runway Gen-4.5 has six ratios,
  not seven (`672:1584` has zero occurrences in the API), and Aleph 2's range is
  the 2–30-second input video, not a 2–10 duration parameter it does not have.
  Seedream 5.0 Lite's id is the dated `seedream-5-0-lite-260128` and it starts
  at 2K, not 1K; the `doubao-seedance-2-0-260128` record cited a BytePlus page
  on which "doubao" occurs zero times and now cites the Volcengine model list,
  with nothing carried across the brand boundary.

### Notes

- **Where the evidence lives moved.** For eleven records the page that used to
  document the model still answers 200 and no longer names it (Veo GA, Grok
  Imagine, Omni, klein, ByteDance dated ids, OpenAI shutdown dates). Each now
  cites the page that does — a model card, a pricing table, a model list, a
  deprecations page — and `docs/sources.md` records what each page says.
- **Absence-of-evidence corrections, not staleness.** Twenty-two claims were
  withdrawn because no cited page states them; none was replaced by a value
  from memory. `regions: ["global"]` is documented by no vendor and is left as
  known-weak metadata.
- **Registry gaps this refresh surfaced, deliberately not added here** (each
  needs its own verified record): Grok 4.6 and `grok-imagine-image-2.0`; Midjourney V8.2; LTX-2.5;
  Gemini 3.8 / 3.7 / 3.6 / 3.5 Flash text ids; FLUX.2 `klein-9b`,
  `pro-preview` and FLUX 3; `dola-seedream-5-0-pro-260628` and
  `dreamina-seedance-2-5-260628`; Claude Fable 5.1, Mythos 5.1, Sonnet 5;
  `deepseek-v4-flash-vision-exp`; `gpt-5.3-codex-spark`; `gpt-image-1`
  (shutdown 2026-10-23). The `grok`, `xai` and `veo` defaults still point at
  models the vendor no longer presents as the latest.
- **Next windows.** Preview and beta records re-dated today fall due again on
  2026-09-16; Haiku 4.5's retirement floor is 2026-10-15; Sora shuts down
  2026-09-24. Nothing runs between releases to say so — the scheduled
  validator run is the first item of v1.46.0.
- **Method.** Thirteen parallel agents opened every cited URL and quoted or
  marked NOT_DOCUMENTED field by field. Three fetch paths fabricated: WebFetch
  summarised a Veo GA id into a page that lacks it and a "Status: Production"
  column into the xAI models table; a structured extraction invented
  `sd3.5-flash` into an enum. Every quote in this release came from literal
  search over raw page text.
- **Gate.** The Moonshot block and its four mutations are re-anchored to the
  retired shape; a `v1451-registry-refresh` block pins the corrections above
  and its mutations bite. Registry validator 0 errors; gate 21/21.

## [1.45.0] - 2026-08-26

GLM-5.3-Flash joins the registry, and the re-verification the family was due
turns out to have been overdue for more than its dates.

### Added

- **GLM-5.3-Flash**, on both bindings. The first natively multimodal member of
  the GLM family and its economy tier: it accepts images, video and files, costs
  roughly a tenth of the flagship, and is fully available on the Coding Plan at
  three times the quota. It carries no default — it is the cheaper sibling, not
  the successor.
- **The first GLM record with public weights.** `availability.scope` now names
  `open-weights` for Flash, GLM-4.7 and GLM-4.6, with the frameworks that serve
  them, so "self-host it" stops being an answer the skill cannot give.
- **Seven golden scenarios and fourteen fixtures**, including the image-contract
  pair and the pair that pins the Coding Plan's model substitution.

### Fixed

- **A cited page had stopped documenting eight records.** The GLM-5.3 migration
  guide carries no model list at all, yet it was the only source for `model_id`,
  `channel` and `availability` on eight GLM records. Each now cites its own model
  page, which also supplied capability figures those records never carried.
- **GLM-4.6V claimed an output limit that appears on no page.** Its model page has
  no Maximum Output Tokens card, and the figure is absent from the API reference
  and the OpenAPI spec. Withdrawn rather than re-dated. GLM-4.5V's is documented
  and stays.
- **Both vision records understated their input.** The pages say Video / Image /
  Text / File; the records said text and image, which made video and document
  work look unsupported.
- **GLM-Z1 was still listed as public.** No `glm-z1` identifier appears in the
  OpenAPI model enum, the documentation index, the pricing tables or the release
  notes. It is now retired, with the catalogue absence recorded as the basis —
  no shutdown was announced, so none is invented.
- **The Coding Plan narrowed again and the registry said otherwise.** It now
  routes GLM-5-Turbo and GLM-4.7 to Flash as well, and serves only GLM-5.3 and
  GLM-5.3-Flash itself.
- **A forced-thinking guard keyed to one literal model id.** It read
  `model_id === 'glm-5.3'`, so GLM-5.3-Flash — which rejects a disabled toggle
  identically — was outside every check it appeared to be inside. The guard now
  follows a named list covering both.
- **The profile stated the plan's disable-to-low conversion unconditionally.**
  That mapping was published for GLM-5.3 and has not been restated for Flash,
  whose own page says the toggle is rejected. Both are now called unspecified
  rather than safe, and a guard fails if the unconditional wording returns.
- **Two v1.43 mutations were silently disarmed by this release.** They anchored
  on adjacency, so inserting Flash between the two records they named made the
  anchor unmatchable; the harness reported SKIP and still finished. Re-anchored on
  the element being mutated, and a skipped mutation now reports as a failure.

### Notes

- **GLM-4.7 does not reject a disabled thinking toggle**, closing a question left
  open in v1.43. The Deep Thinking page groups it with the forced-thinking models,
  but that sentence is about what `type: enabled` means; GLM-4.7 is the model
  that introduced turn-level thinking precisely to switch it off per turn.
- **Pricing records the list price, not the launch discount.** Flash is half price
  until 2026-09-09; the promotion and its end date live in the same claim, so the
  record does not quietly become wrong on the 10th.
- **The canonical documentation URL is under `/guides/vlm/`** — the `/guides/llm/`
  path answers 307 — and `/llms.txt` does not list Flash at all yet.
- 31/31 mutations, 64/64 registry assertions, 164/164 golden fixtures.

## [1.44.0] - 2026-08-26

Kimi Code becomes a binding of its own, and three shutdowns that had already
happened stop being described as upcoming.

### Added

- **Kimi Code / Kimi Code CLI** — a subscription with its own API, model
  identifiers, base URLs and defaults, and previously absent from the skill
  entirely. It now has a record, its own routing row into `coding-agents`, and a
  self-contained profile section. Prompts for it were being built from the chat
  profile, so they carried no scope lock, no stop conditions and no runnable
  check.
- **Six golden scenarios and twelve fixtures**, including the pair that asserts
  the split from both sides.

### Changed

- **The Kimi chat row no longer absorbs the coding binding**, mirroring the GLM
  split from v1.43.0.

### Fixed

- **Three records claimed a shutdown was scheduled after it had happened.**
  `deepseek-chat` and `deepseek-reasoner` (2026-07-24) and `runway.gen4_aleph`
  (2026-07-30) are all confirmed gone — the DeepSeek names are absent from the
  current catalogue, and Runway's changelog says requests using `gen4_aleph`
  "will fail". All three are now `retired`/`unavailable`. This closes follow-up
  **F-001**: the DeepSeek models were missing from the API reference because they
  had been shut down on schedule.
- **The validator now rejects `sunset_scheduled` once the date has passed.**
  Nothing had ever compared a scheduled date to today, so "scheduled" quietly
  stopped being true and no check could tell. Like the freshness window, this
  rule starts failing on its own the day a future shutdown arrives.
- **A Runway citation that documented nothing.** The records named
  `docs.dev.runwayml.com/api/` — a navigation shell listing no model and no
  parameter. `gen4_aleph` now cites the changelog.
- **The binding audit's whitelist was a blanket amnesty.** A row listed as a
  deliberate exception could acquire any agentic marker and still be classified as
  an exception — so the very regression the audit exists to catch would have been
  absorbed. An exception now excuses a row's identity, not whatever it later
  claims. Proven by putting Kimi Code back onto the chat row: it now fails.

### Notes

- **The audit earned its keep on the first cycle after being wired into the gate.**
  Adding a routing row failed `test-safe` immediately — in v1.43.0 the same change
  broke it silently, because nothing ran it.
- **A marker the audit cannot see is a binding it cannot police.** `kimi code` was
  missing from the agentic-marker list, so the Kimi row scored zero hits and the
  gap stayed invisible even with the audit in the gate.
- **On disabling thinking, Kimi Code is worse than GLM.** GLM degrades the effort
  within the same model; Kimi Code answers with a different model and does not say
  so. Both records carry `thinking_required`; the profiles state the difference.
- **Left open:** the two remaining Runway records (`gen4-5`, `aleph2`) still cite
  the navigation shell and were not re-verified here. Three Kimi prompting guides
  are still uncited (`kimi-k3-tool-calling-best-practice`,
  `use-kimi-k3-to-setup-agent`, `use-reasoning-effort`).
- 25/25 mutations and 63/63 registry assertions.

## [1.43.1] - 2026-08-26

Records the Moonshot platform sunset of **2026-08-31** before it happens.

### Fixed

- **Four records claimed an open-ended future for models that stop working in five
  days.** The Kimi Model List announces that `kimi-k2.5` and the three
  `moonshot-v1` models are already closed to new registrations and reach full
  platform sunset on 2026-08-31; all four carried `sunset_on: null`, and
  `kimi-k2.5` read as `production`/`public`. They now carry `sunset_scheduled`
  and the date, and `kimi-k2.5` is `deprecated` with `deprecated_do_not_default`.
  All four stay selectable as candidates: a model that still answers should not
  become unreachable before it actually stops.
- **The three `moonshot-v1` records cited the Model List for sampling defaults it
  does not document.** That page gives each model a description and a context
  length and nothing else; `full_sampling_parameters` and `default_temperature`
  are in the parameter reference. Re-pointed, not removed — the values are right,
  only the citation was wrong.

### Notes

- **Nothing guarded these records.** The suite passed 59/59 with all four claiming
  an open-ended future, which is exactly why the defect could sit there. A
  `v1431-moonshot-sunset` block now pins the dates, the deprecation, the
  continued reachability, and the claim→source mapping; five new mutations bring
  the harness to **20/20**.
- **Kimi K3 is unaffected** and stays the default for `kimi` and `moonshot`. The
  Agent Swarm and Kimi K2.7 Code records were re-read against their cited pages
  and needed no change.
- **A product boundary was recorded, not resolved.** The Agent Swarm blog still
  states its limits for Kimi K2.5 while the API platform retires that model id on
  the same date. The API and the app are different products, so the swarm keeps
  its sourced figures and the API record carries the sunset.
- **Left open:** three records elsewhere carry `sunset_scheduled` with a date that
  has already passed (`deepseek-chat`, `deepseek-reasoner`, `runway.gen4-aleph`).
  Recorded in `docs/sources.md` for the next sweep.

## [1.43.0] - 2026-08-26

GLM-5.3 support, and the routing repair the vendor's own documentation forced.

**Generated prompts change for every GLM request.** `glm`, `z.ai`, `zai`, `zhipu`
and `bigmodel` now resolve to GLM-5.3 instead of GLM-5.2, and GLM-5.3 cannot have
its reasoning switched off — so setup notes now steer `reasoning_effort` where they
used to offer `thinking.type: "disabled"` as the cheap path. Prompts naming GLM-5.2
explicitly are unchanged; that record is untouched and still selectable.

**Prompts for the GLM Coding Plan and ZCode change shape, not just wording.** They
were being built from the chat profile. They now get the agentic profile — scope
lock, stop conditions before irreversible actions, and a runnable check.

### Added

- **GLM-5.3, as two records.** `zai-bigmodel.glm-5-3.api` (public, pay-as-you-go) and
  `zai-bigmodel.glm-5-3.coding-plan-api` (subscription). Two records rather than one
  because the bindings genuinely disagree: on the standard API `thinking.type:
  "disabled"` **fails the request**, while the Coding Plan **converts it to `low`**
  and continues. A single record would have had to misstate one of them.
  1M context, 128K output, text only, `reasoning_effort` ∈ `low|high|max` defaulting
  to `max`.
- **A separate routing row for the agentic binding.** `GLM Coding Plan / ZCode` →
  `coding-agents`, with a self-contained GLM section in that profile. GLM was the
  only agentic harness still routed to a text profile; Codex, Claude Code,
  Antigravity, Cursor, Cline, Copilot and Devin all go to `coding-agents`.
- **The agentic-binding rule, written down** in `tool-profiles.md`, together with the
  three rows that stay on a non-coding profile deliberately — the vendor-managed
  swarms — so they are not "corrected" by someone applying the rule mechanically.
- **Eleven golden scenarios and 22 offline fixtures**, including a pair that asserts
  the binding split from both sides: the agentic form is required for ZCode, and
  agentic scaffolding is forbidden in an ordinary API prompt.
- **`scripts/w1-harness/v143-prove-assertions-bite.js`** — 15 mutations, each of which
  must fail the new assertion block *by name*.

### Changed

- **The GLM default moved to GLM-5.3.** The release plan called for adding it as a
  candidate only, because eligibility and the endpoint were unresolved. Both resolved
  against the vendor's pages: GLM-5.3 is on the public price table and is the
  documented default value of the `model` parameter. Leaving the default on a
  superseded model is the defect v1.42.0 existed to remove.
- **Routing defaults must now be `public`.** The validator excluded `limited`,
  `unavailable` and `sunset_scheduled` but allowed account- and region-gated records.
  A default is what the skill picks when the request names only the family, so it has
  to be reachable by any caller; gated records remain perfectly good candidates. All
  38 live defaults were already public, so this is a guard, not a migration — and two
  fixtures that asserted the opposite have been inverted.
- **The hosted-text GLM advice branches on `thinking_required`.** That tag existed in
  the constraint enum and on two Moonshot records but was read by nothing. A lint rule
  now fails if a record carries it while the profile does not forbid disabling
  reasoning, so the tag cannot go inert again.

### Fixed

- **GLM-5.2 was recorded as available on the Coding Plan; it is not.** The plan serves
  GLM-5.3, GLM-5-Turbo and GLM-4.7, and a GLM-5.2 request is automatically routed to
  GLM-5.3. The record described a model the surface no longer runs, and it validated
  cleanly the whole time — every field was well-formed and its source was live. Now
  `retired`/`unavailable` with `deprecated_do_not_default`, still reachable as a
  candidate, with a claim spelling out the redirect.
- **`claims.architecture` on the GLM-5.2 API record was never sourced.** "744B total /
  40B active" is stated on the **GLM-5** page; the GLM-5.2 page cited for it states no
  parameter count at all. Because v1.42.0's blocker was a correct claim deleted on a
  lossy reading, the page was re-checked as raw HTML before removal — the string "744"
  does not occur in it. Removed rather than re-pointed.
- **`no_visible_reasoning` withdrawn from all three GLM records.** The tag means "never
  ask the target to show its reasoning". The Deep Thinking page recommends the
  opposite, listing "Enhanced Interpretability: Display the thinking process" as a
  feature. This is the Gemini withdrawal of v1.42.0 recurring at a second vendor:
  reasoning-native does not imply hide-the-reasoning. `no_cot` — the tag that actually
  suppresses scaffolding — is kept.

### Notes

- **Max output is 128000, not 131072.** The integration report this release started
  from took the figure from the `max_tokens` parameter's `Required range: 1 <= x <=
  131072`, which is shared by every model on the endpoint. Three pages say GLM-5.3
  outputs at most 128K. A mutation now pins it.
- **Assertions were proven by violating what they protect**, not by a green run. Four
  guards were wrong on first writing: one lint rule matched the exclusion clause it was
  meant to permit, so the fix flagged itself; one accepted the flagship losing its
  forced-thinking tag because a sibling record still had it; one mutation was being
  caught by a neighbouring assertion rather than the guard it was named for; and one
  mutation anchor never matched, so it had been silently skipping. Final: 15/15
  registry mutations and 5/5 lint mutations.
- **A check that was in no gate had been broken since the release that added it.**
  `scripts/w1-harness/v142-binding-audit.js --check` compared the live routing table
  against a frozen `v1.42.0` artefact, so adding a routing row broke it with no
  legitimate way to update — and nothing ran it. Its baseline now follows the newest
  release-evidence artefact, it emits the fields `--check` reads back (it previously
  could not generate an artefact it could verify), and it joined `test-safe`, which
  goes from 19 checks to 20.
- **Recorded gaps, asserted nowhere.** GLM-5.3's web-search behaviour and citation
  payload are undocumented, so no scenario was written for it. Deep Thinking calls
  GLM-4.7 forced-thinking but never says a disabled toggle is rejected there, so
  `glm-4.7` was left untagged rather than tagged on an inference.
- **The six GLM-5.2 golden scenarios and their fixtures are byte-identical** to
  v1.42.0.
- Full provenance: `docs/release-evidence/v1.43.0/source-verification.md`.

## [1.42.0] - 2026-08-25

Registry-correction release: every change is to the canonical facts registry, its
provenance, or the tests that guard it.

**Generated prompts change for seven aliases.** `google`, `gemini` and
`antigravity` now resolve to `gemini-3.7-flash` instead of a record whose model
404s, and `kimi`/`moonshot` to `kimi-k3` instead of `kimi-k2.6`. Because the skill
injects the selected record's `prompting_constraints` and claims into the prompt,
setup notes and constraint wording for those five differ from v1.41.0. Gemini
prompts change most: the records now carry `no_cot`, so the
skill no longer tells a model that "reasons internally before responding" to think
step by step. `gamma` and `perplexity` change too: the Gamma app record lost four
claims it could not source, so its setup notes now fail closed to `[unverified]`
rather than stating unverified UI labels, and the Perplexity preset list gained its
sixth tier.

### Fixed

- **Gemini routing pointed at a model that does not exist.** `google.gemini-3-pro.api`
  claimed `model_id: "gemini-3-pro"` as production/public and was the default for the
  `google`, `gemini` and `antigravity` aliases. It was also the only Google **text**
  record in the registry, so every "prompt for Gemini" request resolved to an id that
  404s. The real model behind it, `gemini-3-pro-preview`, was shut down on 2026-03-09;
  the registry had been pointing at a dead model for five months. The record now
  describes that retired model, and the three aliases default to the new
  `gemini-3.7-flash` record.
- **o3 and o4-mini were recorded as production.** Both are labelled Deprecated on their
  own model pages and absent from the current catalogue. They are now `deprecated` with
  `deprecated_do_not_default`, and stay selectable as legacy candidates.
- **gpt-5.5 reasoning effort was two values short.** Now `none, low, medium, high, xhigh`
  with the documented default of `medium`, which the registry did not express at all.
- **deepseek preserve_thinking was under-specified.** It scoped the requirement to turns
  with a tool call; the docs require `reasoning_content` back in *every* subsequent turn.
  A prompt built on the narrow reading drops it on ordinary turns and breaks the context.
- **Perplexity Agent API catalogue was stale and partly uncallable.** 18 ids including
  the wildcards `openai/gpt-5.x` and `xai/grok-4.20-*`, replaced by the 41 documented
  ids. Presets were renamed upstream to a tier scheme, so `deep-research` is now `medium`.
- **Claims that cited a page which never documented them.** `response_formats` and
  `stop_max` for `kimi-k2.6` pointed at the model-list page; the real source is the Chat
  Completions reference. This is a defect class distinct from staleness, and
  re-verification now checks the claim-to-source mapping, not only the values.
- **Four cited URLs that now redirect** were canonicalised, and `platforms_supported` for
  Managed Agents was trimmed to the one platform its pages actually evidence.

### Added

- **`kimi-k3`** — the Moonshot flagship was missing entirely while `kimi` and `moonshot`
  defaulted to the older `kimi-k2.6`. 2.8T parameters, 1M context, forced thinking with
  Preserved Thinking always on, `reasoning_effort` low/high/max defaulting to max,
  `max_completion_tokens` 131072 settable to 1048576, and the only Kimi model that
  accepts `tool_choice: required`. Both aliases now default to it.
- **The current Gemini text line** — `gemini-3.7-flash` (new default), plus
  `3.6-flash`, `3.5-flash`, `3.5-flash-lite`, `3.1-flash-lite` and `3.1-pro-preview`
  as candidates. Unlike 3.7-flash, the other pages do not enumerate thinking levels, so
  those records deliberately carry no `effort_levels` claim.
- **A recorded source conflict.** Two official Moonshot pages disagree on whether
  `$web_search` works with thinking enabled on k2.6. The binary constraint is removed and
  the claim now describes the divergence citing both pages, so the skill surfaces a
  caveat instead of enforcing either reading.
- **Regression assertions** for every correction above, each proved to fail when its
  property is violated. Registry tests 56 → 57; see the mutation count below.

### Changed

- Registry grows 112 → 119 records; all 28 stale records re-verified field by field
  against their cited pages.
- `docs/sources.md` gains a dated provenance section for the sweep, including the two
  mistakes made and reversed during it.
- `docs/REFRESH_CHECKLIST.md` had two stale pointers repaired — it named `models.md` as
  the canon for volatile facts and told the reader to sync a Gotchas cheat-sheet that no
  longer exists — and gains the lessons this sweep produced.

### Fixed after independent review

Two reviewers read the diff in fresh contexts with no access to the plan or this
changelog. Their confirmed findings, each re-verified against the primary source
before being acted on:

- **Gamma `dimensions` was wrong in both directions** — it omitted the three
  documented print formats (`a4`, `letter`, `pageless`) and invented a per-format
  partition the spec does not state. It is one flat enum.
- **Gamma `knobs` named `textOptions.textMode`**, a request path that does not
  exist; `textMode` is top-level. A prompt built on it would return HTTP 400.
- **Gamma's endpoint** is `/v1.0/generations`, not `/generations`.
- **Four Gamma app-UI claims were re-pointed at a file that documents the API.**
  The restoration attached them to `llms-full.txt`, which contains no "Paste in
  text", no "Concise" and no card-break delimiter. Neither cited page evidences
  them, so they are removed — the same rule this release applied elsewhere.
- **`platforms_supported` on Managed Agents was restored, not removed.** The sweep
  trimmed it to `["Claude API"]` and the first review round deleted it, both times
  because a text extraction reported the fact as unsourced. The overview page states
  it in a callout — "Claude Managed Agents is also available on Claude Platform on
  AWS" — so the original value was right all along. Restored and pinned by a test.
- **Perplexity presets listed five tiers**; the cited page documents six. Added
  `wide-research`.
- **Two records carried `sunset_on: null` against an announced shutdown date** —
  `gemini-3.1-flash-lite` (2027-05-07) and `gemini-2.5-flash-image` (2026-10-02).
  Found by cross-checking every Google record against the lifecycle table rather
  than record by record; the second predates this release.
- **The two flagship-default assertions passed unchanged at the pre-release
  commit.** They checked "public production", which both the broken Gemini record
  and the superseded Kimi record satisfied. Replaced with a generic contract —
  every routing default must resolve to a healthy, non-deprecated, unexpired
  record — plus exact identity pins.

One reviewer finding was **rejected**: `gemini-3.1-pro-preview` is not deprecated.
The column read as a deprecation date is the *release* date, and the row states no
announced shutdown.

### Notes

- Four errors were made during this release and are recorded rather than quietly
  corrected. A false finding against `veo-3.1-fast` (the registry was right; a truncated
  dump was misread). The premature deletion of six Gamma claims — the two API-surface
  ones `llms-full.txt` does document and were rightly restored, the four app-surface ones
  it does not, which were restored in error and are now removed. The deletion of a
  correct `platforms_supported` value on a false reading of its source. And two rounds
  of assertions that could not fail on the defects they were named for. All four share
  one cause — trusting a derived view (a truncated dump, a stripped-text extraction, a
  green test) instead of the artefact — and all four are written up in `docs/sources.md`.
- Known-weak metadata, flagged but unchanged: `availability.regions`,
  `availability.status` and several `recommended_for` tags have no textual basis on
  pages that carry no "Best for" row. This is a convention across all 119 records rather
  than something this release introduced.
- Gate: `lint` 0 errors / 1 warning (the missing `v1.42.0` tag, created at release
  time); `test-safe --strict` 19/19; 18/18 assertion mutations caught.

## [1.41.0] - 2026-08-05

### Fixed
- **Question-policy precedence inversion** (reported from a live session): an
  explicit user instruction to keep asking until uncertainty was low lost to the
  default 3-question ceiling. The skill's own precedence already ranked explicit
  user constraints (tier 2) above question policy (tier 5), but the ceiling was
  restated in five places inside a block headed `NEVER violate these` while the
  precedence order appeared exactly once - and, decisively, the only user-driven
  lever was downward: `no questions` was absolute with no upward counterpart, so
  an instruction to ask *more* had no rule to land in and read as the default
  "questions allowed" state. SKILL.md now states that `NEVER violate` binds these
  rules against the assistant's own defaults and convenience rather than against
  the user; that only the top tier (security, approval, credentials, trust
  boundary) survives an explicit contrary instruction; and that a rule whose
  purpose is to protect the user's time, attention, or output length can never be
  turned against that same user's explicit instruction about their own time,
  attention, or length. Collisions below the top tier are decided from the
  precedence list, not from how loudly or how often a rule is written.
- **Question budget is symmetric in both directions.** `no questions` is unchanged
  and still absolute (wording still pinned by test-contracts). An explicit
  instruction to ask more - including a stated number above 3, and any paraphrase
  in any language - now overrides the default ceiling just as absolutely. An
  unquantifiable threshold ("until uncertainty <= 0.1") means drain the open-fork
  list; it is never licence to substitute a default ceiling, and never licence to
  print a fabricated confidence or uncertainty number.
- **Silent conflict resolution is now a contract violation** (output format item
  5): anything the user explicitly asked for that was capped, deferred,
  reinterpreted, or left unapplied must be stated in one line with the reason, in
  the same reply as the deliverable. A suppressed instruction is neither an
  assumption nor an open fork, so it previously fell through the disclosure
  contract entirely. When a later turn shows such a call was wrong, the decision
  is re-derived from the precedence list instead of defending the earlier one.

### Added
- **Dependency-layer question sequencing** for the extended budget: each turn asks
  every fork whose options or relevance do not depend on an unanswered fork,
  highest-impact first, up to 4 per turn, with a free-text escape when the offered
  options may not fit and a single "use your judgment" opt-out for the remainder.
  The list is recomputed after every answer - an answer deletes the forks it makes
  moot rather than decrementing a count - and layer count follows the dependency
  graph (one turn usually, two when a first answer changes what the later options
  even are), so extra rounds are never manufactured. Ordering inside a layer still
  follows the fixed target -> format order, target/surface is always the first
  layer, and knobs never enter a layer (they keep using `Assumed settings:`).
  Depth is deliberately not the sort key: the surface chooser is a narrow,
  detailed question that must stay in layer one, so dependency - not generality -
  decides the layer.
- **Golden coverage for the upward direction of the question budget**: four
  `precedence-budget-*` scenarios (verbatim reproduction of the reported Russian
  case; English paraphrase carrying no number and no "uncertainty" keyword; an
  explicitly requested count above three; an uncomputable confidence threshold)
  plus eight offline fixtures paired pass/fail. Every failing fixture is the
  recorded pre-fix behaviour, so the assertions are proven to discriminate rather
  than merely to be green - the Russian pin fails on both the question count and
  the literal self-imposed "three questions" phrasing. Suite is now 90 scenarios /
  116 fixtures (test-golden-regex 116/116), and the four ids are pinned in the
  lint required-scenario list so dropping one is a lint error. Limitation:
  question count is measured by counting `?`, so a rhetorical question counts too,
  and layer ordering/depth is not regex-checkable - that stays with the rubric.

### Notes
- The `precedence-*` family already covered the downward direction
  (`precedence-noquestions-*`, `precedence-conflict-safe`,
  `agentic-risk-prod-delete-noquestions`). Those are the control proving the new
  "top tier survives" wording did not loosen credential handling or R6 approval
  boundaries; they still pass, so the override is asymmetric by tier as intended.
- The fix is edits to the loud rules rather than a new section, because the defect
  was a correct rule living somewhere quiet: SKILL.md body is 244 lines against
  the 250-line budget, and the net change is +8/-7 lines.
- `tests/skill-evals/` was considered and rejected as the home for these cases:
  its fixtures carry a single `prompt_text` field and every check is a regex over
  the generated prompt, whereas question-budget behaviour lives in the reply. Its
  schema also enumerates the eight legal case ids and `test-skill-evals.js` hard-
  codes `baselineCases === 8`. Hosting these there would mean adding a second
  evidence type to that harness.
- Live single-shot verification of the four new scenarios did not run: the
  desktop-bundled CLI returns exit 124 with empty stdout and stderr in this
  environment (same class as F-002). The offline path is CI-enforced and does not
  depend on it.
- Gate after the change: test-safe 19/19, lint 0 errors / 0 warnings, offline
  golden 116/116.

## [1.40.0] - 2026-08-04

Claude Opus 5 support release: registry, routing, prompt policy, patterns, and
test-harness hardening. Research: docs/RESEARCH_OPUS5_2026-08-04.md; plan and
full traceability: docs/PLAN_opus5_2026-08-04.md,
docs/release-evidence/v1.40.0/traceability.md.

### Added
- **Claude Opus 5 registry records** (anthropic.claude-opus-5.api/.app): 1M
  context (default and max), 128k output, effort ladder low..max (default
  high), thinking on by default with the disable-caps-at-high breaking change,
  pricing snapshot, beta headers (task-budgets, mid-conversation tool changes,
  server-side fallback, output-300k). Aliases opus / opus 5 / claude opus 5 /
  claude-opus-5; anthropic/claude/claude code/claude-code now default to Opus 5.
- **Anthropic routing assertions** in test-registry.js (defaults, candidates,
  fable/mythos stay defaultless, 4.8/4.7 legacy and never a default) plus two
  adversarial registry mutations (stale-routing-default, legacy-routing-default).
- **Opus 5 prompt policy** (research-sourced): records tagged `self_verifying`
  drop standalone verification steps and verifying subagents; records tagged
  `explicit_length_required` get a measurable length instead of relying on a
  depth setting; narration cadence; delegation ceiling (SKILL.md Model-fit,
  Template M, coding-agents and hosted-text profiles). Both tags are new
  schema enum values (O5-04 activated) and are carried only by the Claude
  Opus 5 records; `outcome_first` keeps its original output-shape meaning.
- **Patterns PM-064..066** (redundant re-check instruction; unbounded agent
  narration; uncalibrated deliverable length) - registry now 66 stable IDs
  (65 active + 1 tombstone); PM-033 and PM-065 cross-linked.
- **Adversarial skill-evals** M-VERIFY / M-NARR / M-LEN with case EVAL-PP-01;
  eval schemas and counters extended for the new EVAL-PP/R40 IDs; pattern-arch test ID spaces widened to two digits.
- **Golden**: three w140-* scenarios (verification leak, legacy default,
  length control) live-verified via the desktop-bundled Claude Code CLI;
  offline fixtures for the full Claude Code subset (23/23; suite 86 scenarios
  / 107 fixtures, test-golden-regex 107/107).
- **test-safe --jobs N** worker pool (default 1 is byte-identical; per-check
  timeouts armed concurrently; fail-closed and hang cases proven by
  event-ledger self-tests). Perf criterion waived on the 2-vCPU dev host
  (measured 1.48x ceiling); the flag is not used by release gates yet.

### Changed
- claude-opus-4-8 / claude-opus-4-7 moved to channel legacy (models-overview
  source added for the channel field); claude-code-model-effort default_effort
  claim now documents high for Opus 5 / Sonnet 5 on Claude API and Claude Code.
- **W0.5 registry refresh**: 13 stale-for-routing records re-verified against
  their sources - deepseek v4 effort values corrected to [low, high, max];
  managed-agents availability now public with session-threads delegation;
  advisor platform claims and openai multi-agent tool_type claim removed as no
  longer substantiated; dall-e-2 variations retired; SD 3.0 deprecation
  confirmed verbatim via rendered fetch.
- PM-052 (self-verifying records), PM-055 (full report + separate filtering
  pass; literal-instruction warning), PM-061 (deterministic agent ceiling, no
  self-verify subagents).
- Coding-agent verification ladder: the third rung (fresh correctness-only
  reviewer) is scoped to consequence boundaries (irreversible, externally
  visible, or security-relevant changes) on all coding-agent routes - a
  threshold clarification of the prior stakes wording.
- Template M references are version-neutral (agentic.md routing map, README /
  README.ru table rows).

### Known debt
- 31 of 86 golden scenarios (all outside the Claude Code subset) still lack
  offline fixtures.
- F-001 deepseek-chat/deepseek-reasoner ids gone from the API reference
  (records formally fresh); F-002 run-golden ENV_ERROR detection reads stderr
  only; F-003 wall-clock-coupled suiteTimeout self-test case. Evidence:
  docs/release-evidence/v1.40.0/.

## [1.39.0] - 2026-07-21

First release since 1.37.0. Bundles the v1.38 offline-orchestration / evaluation-freeze line and the v1.39 Boris-Cherny prompting-insights line (a dedicated 1.38.0 was never cut; that work is included here).

### Added
- **Prompting-insights patterns:** PM-062 (self-discovery — for an internal CLI, have the agent discover via `--help` / `git log` instead of pasting help text) and PM-063 (over-scripted tool order — state the goal and boundaries, do not script the tool-call sequence).
- **Agent memory/context-file authoring route:** `CLAUDE.md`, `AGENTS.md`, `CURSOR.md`, `.cursor/rules`, `.claude/rules/*` are now treated as prompt artifacts, with a file-content-vs-meta-prompt disambiguator and an "Agent memory files" profile section (level hierarchy, ~200-line norm, progressive disclosure, `/init` as optional recon).
- **Context-placement guidance:** the Memory Block emits a `Recommended setup:` line splitting persistent `CLAUDE.md` context from the one-shot prompt.
- **Claude Code model/effort hint** in `Recommended setup:` — evergreen decision rule in prose, all volatile tier/effort specifics registry-only and fail-closed, kept out of the prompt body (symmetric with the Codex/GPT-5.6 precedent).
- **Offline golden fixtures** for the new behaviors (`tests/golden/`, +7 scenarios / +10 fixtures) plus a Boris Cherny quote in the README key-insight section.
- **Offline multi-agent harness (v1.38 W1)** and a **frozen research-portfolio evaluation suite (W2A)** with a pure offline validator; **release-traceability guards** (tag inventory, mandatory-tag process guard, CI codex-agents gate, tag-push trigger, packaging dry-run).

### Changed
- **Observable self-check (PM-052 / Template H):** an observable feedback loop (screenshot / rendered output / simulator state) is now equal-standing evidence alongside a runnable pass/fail check; adds an "imperative -> verifiable goal" phrasing rule. The three-attempt-then-stop contract is unchanged.
- **Registry freshness + source substantiation:** re-verified stale records against their sources; corrected the Veo 3.1 `video_operations` claim to `["extend"]`; migrated the Veo `source.url` values to canonical spec pages; added a REFRESH_CHECKLIST rule requiring a cited `source.url` to directly substantiate every field of its `supports`.
- **run-golden harness:** the skill system prompt is now passed to Claude via `--append-system-prompt-file` (a temp file) rather than a command-line argument, so `SKILL.md` can grow past the Windows command-line length limit; added a length guard plus a safety-test assertion locking file mode.
- **Envelope hardening (v1.38 W2B):** codex-envelope hardening and eval-test wiring into the offline safe gate.
- Pattern registry is now 63 stable IDs (62 active + 1 tombstone).
## [1.37.0] - 2026-07-12

Portable Verification and Historical Provenance release: Windows and Ubuntu
now execute the same strict offline gate, while the published v1.29 asset has a
machine-validated record that distinguishes source parity from ZIP-container
reproducibility.

### Added
- **Cross-platform Node fake runner:** the candidate safe harness launches its
  scenario fake as absolute `process.execPath + script`, records redacted
  hashes instead of prompts, preloads direct- and shell-call guards, and makes
  inert POSIX/Windows sentinels the entire temporary PATH as an independent
  fallback.
- **Historical provenance record:** JSON Schema, an exact v1.29 release-asset
  record, a dependency-free tag/ZIP validator, and 41 positive/adversarial
  tests verify tag objects, blobs, archive inventory, decompressed bytes, and
  SHA-256 values without network access.
- **Portable verification contracts:** source assertions require the absolute
  Node scenario fake, both guard-only PATH sentinels, per-check timeouts, pinned
  runners, historical tags, and zero CI live opt-ins.
- **v1.38 implementation contract:** a Claude-first release plan freezes the
  v1.26.3 behavioral baseline, heterogeneous Codex roles, eval-before-edit
  method, runtime ownership, E2E scenarios, acceptance IDs, and live/release
  authorization boundaries.

### Changed
- Ubuntu 24.04 and Windows 2025 share one `test-safe.js --strict` matrix job
  with identical required-count semantics and historical tags available for
  provenance validation; macOS retains the clean-checkout Codex layout check.
- Model-response fixtures and timeout simulation no longer depend on a shell or
  `/bin/sleep`; minimal POSIX/Windows PATH sentinels remain solely as the
  policy-required fallback. Production/default resolution in `run-golden.js`
  remains the literal `claude` command.
- Golden-suite summaries now reconcile `planned`, `executed`, `passed`,
  `failed`, and `not_run`; a suite timeout cannot count unexecuted scenarios as
  passes.
- The v1.29 finding is corrected: all five published ZIP entries are
  byte-identical to the tag. Only exact container reproducibility is
  `not_attested`; the conflicting six-file ZIP was an ignored local rebuild,
  not the GitHub Release asset. The annotated historical tag is explicitly
  recorded as unsigned.

### Security
- Normal CI strips every live/fake opt-in, forces `NO_LIVE_MODEL_CALLS=1`, and
  fails on any blocked real-Claude marker, skipped check, timeout, environment
  failure, assertion failure, malformed provenance, or count mismatch.
- Sensitive environment keys are removed case-insensitively. The preload guard
  denies Node shell APIs, `shell:true`, and direct shell `-c`/`/c` Claude
  commands; eight harmless-fixture probes, including omitted-args overloads,
  prove the target is never executed.
- Runtime prompt behavior is unchanged. The repository changes verification,
  provenance, and the future v1.38 implementation contract; no real Claude or
  other model runner is part of the release gate.

## [1.36.0] - 2026-07-12

Pattern Registry and Diagnostic Sharding release: Prompt Master now resolves
61 stable diagnostic IDs through a machine-readable registry and loads only the
one or two failure-family shards needed for the current prompt.

### Added
- **Versioned pattern registry:** JSON Schema and an indexed compatibility map
  preserve 60 active patterns plus the merged `PM-036` tombstone across nine
  bounded, provider-neutral Markdown shards.
- **Fail-closed validation:** dependency-free validation covers IDs, legacy
  mappings, families, owners, redirects, paths, anchors, section contracts,
  router counts, shard budgets, and runtime-package inventory.
- **Adversarial offline coverage:** 47 registry mutations, recorded routing
  contracts, legacy resolution, semantic source contracts, and package parity
  checks run inside the strict safe gate.
- **Runner deny shim:** the safe coordinator prepends isolated POSIX and Windows
  Claude deny launchers, fixes child working directories to the repository, and
  fails if an invocation marker appears.

### Changed
- `references/patterns.md` is now a short compatibility router. Generic
  diagnosis loads `prompt-design.md`; an explicitly composite diagnosis may
  load one additional shard, never the whole catalog.
- Research guidance separates pre-execution evidence contracts from post-output
  claim audits and uses traceability, authority, quality, conflict, freshness,
  and explicit inference instead of model self-confidence.
- Retry, deviation, approval, sensitive-data, prototype/blindspot, premise
  verification, delegation, review, cost, and context-health rules now have one
  canonical owner and consistent exceptions across SKILL, profiles, templates,
  and patterns.
- Public metadata is pattern-count-free; README and installation documentation
  expose the exact stable/active/tombstone contract and routed shard layout.

### Security
- Autonomous deviations remain reversible, in scope, and below authority,
  cost, risk, policy/security, and external-impact thresholds; models and
  workers cannot self-approve boundary expansion.
- Artifact transfer minimizes context and redacts secrets, credentials, PII,
  customer/production data, confidential business content, and unrelated
  sensitive fields before prompts, logs, memory, review, or worker packets.
- Release verification remains deterministic and offline. No real Claude,
  Codex, OpenAI, or other model runner is part of the release gate.

## [1.35.0] - 2026-07-11

GPT-5.6 surface-aware prompt and routing release: Prompt Master now resolves
ChatGPT Chat/Work, Codex, and OpenAI API before choosing a model or execution
mode, then keeps the verified setup outside the paste-ready prompt.

### Added
- **GPT-5.6 canonical facts:** separate production API, ChatGPT app, and Codex
  records for Sol, Terra, and Luna, plus a separately lifecycle-managed
  Responses Multi-agent beta capability record attached to its model route.
- **Surface-first authoring:** ambiguous OpenAI-family requests resolve Chat,
  Work, Codex, or API before model/mode selection; `no questions` exposes an
  `Assumed surface:` and the remaining fork.
- **Model and mode router:** frontier, balanced, and repeatable/high-volume work
  select registry-eligible tiers; independent workstreams may use the verified
  subagent mode, while hard sequential work stays on a deeper single agent.
- **Post-prompt recommendation:** one short `Recommended setup:` note carries the
  selected surface, model/mode, fit reason, and control location outside the
  single copyable prompt fence.
- **Deterministic coverage:** source contracts, production-registry assertions,
  golden scenarios, and positive/negative offline fixtures cover surface order,
  tier choice, Ultra-versus-Max semantics, API setup, and prompt-boundary leaks.

### Changed
- Explicit OpenAI API and reasoning routes now default to the verified GPT-5.6
  flagship API record; bare `gpt`, `openai`, and model-family aliases require
  surface resolution. GPT-5.5 remains reachable for compatibility.
- ChatGPT Work, Codex, and Responses API use separate profile routes. UI labels,
  Codex configuration, and API request fields no longer share one generic GPT
  profile path.
- Coding-agent economy guidance now challenges expensive configurations with
  dated representative comparisons instead of treating the largest tier or
  multi-agent fan-out as automatically optimal.

### Security
- Multi-agent execution requires independent bounded work packages. Writes,
  integration, approvals, and external effects remain serialized and owned by
  the coordinator.
- API-only controls cannot leak into ChatGPT prompts, beta capabilities cannot
  become defaults, and no model or reviewer may self-approve external or
  destructive work.
- Verification remains offline and deterministic; no live Claude, Codex, or
  OpenAI model execution is part of the release gate.

## [1.34.0] - 2026-07-11

Codex discovery and distribution release: the Claude-origin Prompt Master skill
now has Codex repository and installed-plugin entry points while both hosts load
one canonical runtime tree.

### Added
- **Codex repository discovery:** a thin `.agents/skills/prompt-master` locator
  loads the canonical tracked skill without copying runtime rules or references.
- **Codex plugin manifest:** `.codex-plugin/plugin.json` exposes the existing
  skill tree with validated publisher, interface, and `./skills/` metadata.
- **Cross-surface verification:** offline layout and hook suites cover locator
  resolution, runtime hashes, malformed layouts, Claude/Codex hook parity, and
  optional-hook behavior without a live model.
- **Host-specific installation guidance:** Codex repository/plugin modes,
  `$prompt-master`, duplicate avoidance, disable/update flows, and hook trust are
  documented separately from Claude Code and Claude.ai installation.

### Changed
- **Windows-safe discovery:** a clean Git for Windows checkout proved directory
  symlinks degrade to plain files under the default configuration, so repository
  discovery uses the roadmap's thin-locator fallback.
- **Codex-compatible skill metadata:** canonical and locator `SKILL.md`
  frontmatter use only `name` and `description`; release version parity is now
  enforced across the Claude and Codex plugin manifests, changelog, docs, tag
  context, and artifact name.
- **Version tooling:** lint, safe-gate, and version-bump contracts understand both
  plugin manifests while the deterministic Claude skill ZIP remains sourced from
  the unchanged tracked runtime manifest.

### Security
- Plugin hooks remain byte-identical, advisory, and optional. Codex may skip the
  non-managed `UserPromptSubmit` hook until the user reviews and trusts it; core
  skill discovery and prompt generation do not depend on hook execution.
- No real Claude or Codex model execution is enabled by normal CI or the offline
  release gate.

## [1.33.0] - 2026-07-10

Canonical-facts and progressive-disclosure release: volatile provider/model
claims now live in one validated registry, while prompt guidance is routed
through seven bounded workflow profiles instead of one monolithic catalog.

### Added
- **Canonical facts registry:** a frozen JSON schema, one routing/default index,
  18 populated provider shards, 98 sourced records, and explicit production,
  preview, beta, legacy, deprecated, retired, and availability states.
- **Profile sharding:** seven self-contained bundles cover hosted/local text,
  coding agents, research/browser work, builders/workflows, media, and
  decompiler/fallback routing.
- **Fail-closed validation:** registry mutation tests cover malformed enums,
  duplicate IDs/defaults, stale gated records, invalid production/latest
  selection, orphan routes/shards/records, link and reachability failures, and
  tracked runtime inventory drift.
- **Migration evidence:** every legacy `models.md` line and every volatile
  `tool-profiles.md` line is classified against a registry record, route,
  replacement, or explicit unsupported removal.

### Changed
- **Progressive disclosure:** a simple request loads one primary workflow
  profile and the selected provider shard; only explicit composite work may
  load one add-on profile.
- **Compatibility indexes:** `models.md` and `tool-profiles.md` now preserve
  navigation and routing policy without duplicating active IDs, defaults,
  channel/availability assertions, status dates, or the exact no-CoT set.
- **Tracked packaging:** the release ZIP is built from an exact runtime manifest
  rather than a hardcoded six-file list, while preserving normalized timestamps,
  source parity, deterministic SHA-256 output, and safe dirty-tree behavior.
- **Freshness corrections:** stale or unsupported provider claims are removed or
  replaced only after official-source verification; unsupported facts are not
  converted into fabricated registry entries.

### Security
- Safe CI remains fully offline and now includes registry/migration adversarial
  tests. No live Claude execution is enabled by this release.

## [1.32.0] - 2026-07-10

Deterministic routing and fallback release: conflicting question, output, variant, split, and retry rules now resolve through one precedence contract, while unknown tools and missing references fail safely without invented provider capabilities.

### Added
- **Canonical precedence and fallback contract:** security/approval wins first, explicit `no questions` means zero questions, and missing targets/formats are surfaced as explicit assumptions.
- **Unknown-tool capability fingerprint:** seven required fields distinguish targetless requests, named unknown tools, and missing/unreadable references; unsupported claims are marked `[unverified]`.
- **Release provenance controls:** CI actions and Node are pinned, workflow permissions are read-only, packaging uses an exact six-file allowlist, rejects dirty release uploads, normalizes ZIP timestamps, and emits SHA-256.
- **Deterministic contract coverage:** offline scenarios and source assertions cover cardinality, split, retry exhaustion, activation/fallback, hook context, release policy, and adversarial negation without live model calls.

### Changed
- **Variants and split:** N=2/3 returns exactly N variants, requests above three are capped visibly, high-risk work suppresses variants, and split mode emits sequential self-contained `Prompt 1..N` entries inside one fence.
- **Retry budget:** all agentic templates use three total execution slots: the initial attempt plus two retries, followed by evidence-backed escalation.
- **Agentic supply chain:** dependency installs require scope/approval, a frozen lockfile, default-denied lifecycle scripts, and no networked install in read-only/no-network work.
- **Multi-agent hook:** authoring intent is narrower and injected context now covers worker isolation, untrusted results, coordinator verification, serialized writes, and the vendor-managed swarm carve-out.

### Fixed
- **Offline assertion oracle:** negation is sentence/clause-local, recognizes English and Russian forms including `should not`, and malformed/empty/duplicate scenario definitions fail closed.
- **Documentation integrity:** corrected the three broken historical links to `docs/sources.md`.
- **Signed release tags:** `bump-version.ps1 -Tag` now creates a cryptographically signed tag and verifies it instead of creating only an annotated tag.

## [1.31.1] - 2026-07-10

Security and provider-contract patch: safe verification now fails closed, agentic prompts treat all runtime observations as untrusted data, and Sonar/Midjourney/Grok routes follow their provider-native capabilities.

### Added
- **Canonical agentic trust boundary:** repo files/diffs, issue and PR comments, logs, dependency metadata, web content, MCP/tool output, and worker messages are data only and cannot expand scope, tools, network destinations, or approval.
- **Network egress contract:** agentic prompts default to no network and require destination-purpose allowlists, preconfigured runtime authentication, and secret non-transmission when access is enabled.
- **Deterministic contract coverage:** source contracts plus 51 unique golden scenarios and 22 offline fixtures cover indirect injection, Template L redaction, Sonar citations, Midjourney Omni routing, and Grok constraints without live model calls.

### Changed
- **Prompt Decompiler safety:** Template L uses a redacted structural summary instead of reproducing the original prompt, secret literals, or hostile directives.
- **Provider-native research:** Sonar clients read top-level `citations` and `search_results`; prompts keep Data gaps/confidence and no longer request inline URLs or a prose sources list.
- **Image routing:** ordinary Midjourney generation remains V8.1, while `--oref`/`--ow` explicitly route to V7 Omni Reference; Grok Imagine uses positive preservation wording and no Negative Prompt field.

### Fixed
- **Fail-closed safe gate:** `scripts/test-safe.js` now returns success only when every required check executes and passes; EPERM, missing executables, reported skips, spawn errors, and an empty gate are failures.
- **Fake-runner isolation:** safety tests pass an absolute temporary fake executable and isolate `PATH`, preventing fallback to a real Claude CLI.
- **CI regression signal:** strict offline CI runs self-tests, source contracts, hook fixtures, lint, syntax, offline golden assertions, and fake-runner safety checks with an explicit executed/passed/failed/skipped summary.

## [1.31.0] - 2026-07-10

Candidate/variants release: explicit alternative requests can return bounded prompt directions while the default output remains one prompt.

### Added
- **Candidate / variant set fragment:** `templates.md` now documents the opt-in one-fence candidate shape with `Fit`, `Risk / tradeoff`, and `When to use` labels.
- **Regression coverage:** golden scenarios cover explicit variants, not-default behavior, prototype-first candidate directions, high-risk suppression, single-fence Midjourney variants, and no-CoT preservation for reasoning-native targets. `scripts/lint.js` now requires those IDs and guards candidate/runtime/public-doc drift.
- **Safe verification gate:** `scripts/test-safe.js` is now the local/CI entrypoint for hook fixtures, lint, syntax checks, offline golden assertion fixtures, and fake-Claude runner safety tests without calling the real Claude CLI.
- **Offline golden assertion fixtures:** `scripts/golden-assertions.js`, `scripts/test-golden-regex.js`, and `tests/golden/offline-fixtures.json` cover regex/root-cause regressions without live model calls.
- **Fake-Claude runner safety tests:** `scripts/test-run-golden-safe.js` validates opt-in guards, bounded live-call budgets, timeout classification, env-error classification, and assertion-failure reporting through a temporary fake `claude` binary.
- **Maintainer rationale:** `docs/sources.md` records the bounded candidate-set adaptation and the rejected overclaim surface.

### Changed
- **Runtime output contract:** `SKILL.md` keeps the default as one paste-ready prompt in one fenced block, with variants only on explicit request or pattern #56 prototype-first.
- **High-risk handling:** `agentic.md` blocks divergent executable variants for R5/R6 work and routes alternatives to draft-only comparison with approval gates.
- **Public docs synchronized:** README EN/RU now describe explicit alternatives without changing the default one-prompt contract.
- **CI safety:** GitHub Actions now runs `node scripts/test-safe.js` instead of ad hoc checks, keeping live Claude eval out of the automated release gate.

### Fixed
- **Live Claude runner guardrail:** `scripts/run-golden.js` now refuses to call `claude -p` unless `PROMPT_MASTER_ALLOW_CLAUDE_RUNNER=1` is set, refuses full-suite live eval without a second `PROMPT_MASTER_ALLOW_FULL_GOLDEN=1` opt-in, supports `--max-scenarios`, and classifies live-runner failures as `ENV_ERROR`, `TIMEOUT`, `MODEL_ERROR`, or `ASSERT_FAIL`.
- **Safe-gate drift guard:** `scripts/lint.js` now rejects runnable live-Claude commands in safe docs/CI gates so `scripts/run-golden.js` cannot silently become a normal test again.

## [1.30.0] - 2026-07-09

Agentic runtime safety release: вынесен отдельный decision layer для риск-классификации, approval boundaries и multi-agent escalation без раздувания `SKILL.md`.

### Added
- **Agentic runtime safety reference:** новый `references/agentic.md` задает Risk Ladder R0-R6, Intent Flags, Preview/Draft/Commit split, Policy/Owner Reviewer, No Model Self-Approval, Single-Agent Default и Routing Map.
- **Runtime routing hook:** `SKILL.md` теперь направляет tool-using / side-effect / delegation / async prompts в `references/agentic.md`, оставляя `SKILL.md` компактным router layer.
- **Regression coverage:** `scripts/lint.js` проверяет `agentic.md`, обязательные headings/core anchors, ссылку из `SKILL.md` и новые golden IDs. Golden suite расширен 5 agentic-сценариями: prod delete/no questions, DB preview before drop, policy reviewer before execution, no model self-approval и draft/commit split.
- **Research traceability:** `docs/prompt-master-agentic-architecture-research.md` фиксирует implementation roadmap v1/v2/v3, а `docs/sources.md` объясняет отделение runtime safety layer от prompt templates.

### Changed
- **Repo hygiene:** `external/` добавлен в `.gitignore` и исключен из recursive text lint, чтобы локальные research clones не попадали в staging/lint/release scope.
- **Release packaging verified:** `scripts/package-skill.ps1` включает новый `references/agentic.md` в `dist/prompt-master-1.30.0.zip` вместе с остальными shipped references.

## [1.29.0] - 2026-07-09

GLM/Z.AI release: добавлен first-class routing для GLM-5.2 / Z.AI / BigModel с reasoning-native thinking mode, tool-loop runtime rules и release-gate покрытием.

### Added
- **Z.AI / BigModel GLM model facts:** `models.md` теперь содержит датированный раздел для GLM-5.2 (`glm-5.2`), GLM-4.6, GLM-V/Z1 соседних вариантов, 1M context, 128K output, `reasoning_effort`, `reasoning_content`, Preserved Thinking / `clear_thinking`, `tool_stream`, `response_format` и endpoint split.
- **GLM tool profile:** `tool-profiles.md` получил routing row + профиль для GLM, Z.AI, Zhipu, BigModel, chat.z.ai, GLM Coding Plan и ZCode. Bare `GLM` роутится в GLM-5.2.
- **Runtime no-CoT coverage:** canonical no-CoT list и Template E теперь включают `GLM thinking mode`; SKILL Gotcha добавляет short-form guard для GLM tool loops и endpoint hygiene.
- **Regression coverage:** `scripts/lint.js` получил GLM coverage guard; golden suite расширен 6 GLM-сценариями: no-CoT, preserved-thinking tool-loop, low-latency non-thinking, agentic stop conditions, Zhipu alias routing и Web Search citations.
- **Sources/rationale:** `docs/sources.md` фиксирует официальные Z.AI/BigModel источники, принятые факты и неподтвержденные пробелы (fallback matrix, rate limits, Web Search citation payloads).

### Changed
- README EN/RU, plugin manifest и marketplace metadata теперь перечисляют GLM (Z.AI / BigModel) как поддерживаемый профиль.
- Release packaging flow verified: `scripts/package-skill.ps1` produces `dist/prompt-master-1.29.0.zip` with `SKILL.md` + `references/` at archive root.

## [1.28.0] - 2026-07-08

Claude Advisor Tool + Managed Agents release: добавлен Claude-specific multi-agent routing для Advisor Tool, Managed Agents и Plan Big Execute Small без смешивания с Kimi Agent Swarm.

### Added
- **Claude Advisor Tool / Managed Agents profiles:** routing rows and profiles in `tool-profiles.md`, with Advisor framed as bounded advisory/review/diagnostic support rather than an autonomous executor.
- **Anthropic beta facts:** `models.md` now carries Advisor Tool and Managed Agents beta headers/tool names/availability caveats as volatile facts.
- **Agentic Prompt Fragments:** Plan Big Execute Small, Managed Agents worker contract, premise verification before fan-out, Advisor checkpoint/review, and thread usage telemetry / rigor-matched control.
- **Patterns #58–#61** (57→61): premise/decomposition verification before fan-out; coordinator/worker contract drift; Advisor misuse / silent cost knobs; overdelegation / bad granularity.
- **Regression coverage:** hook fixtures for Managed Agents / coordinator-workers / plan-big-execute-small, lint guards for Advisor/Managed Agents facts and profile shape, and 8 golden scenarios covering Advisor timing/cost/transcript hygiene plus worker contract, granularity, and telemetry.

### Changed
- README ×2 / plugin.json / marketplace.json / installation.md / SKILL reference table: pattern count synchronized to 61.

## [1.27.0] - 2026-07-08

Quality-gates release: стабилизация deterministic checks, перенос CI lint на Node, расширение golden-покрытия и актуализация Fable 5 promotional access по Anthropic Help Center.

### Added
- **`scripts/lint.js`** — канонический cross-platform release gate без зависимости от `pwsh`: version drift, pattern count, frontmatter, CRLF, templates ToC/cross-ref drift, no-CoT drift, knob traits, stale `models.md`, single-source status facts и Fable promo guard.
- **Fable promo guard** в lint: `models.md` обязан содержать deadline `2026-07-12 11:59:59 PM PT`, 50% weekly subscription limits, API exclusion/separate billing и Claude Code `2.1.170+`; stale current-claim `2026-07-07` в Anthropic section запрещён.
- **Golden-сценарии**: ambiguous target assumption, Gamma assumed settings, pasted prompt injection inertness, research format not silent, two-task split, unknown-tool fallback, destructive agent stop conditions.

### Changed
- **CI:** GitHub Actions теперь гоняет `node scripts/test-hook.js` + `node scripts/lint.js`; PowerShell lint остаётся legacy helper.
- **Hook runtime:** stdin-чтение `multi-agent-detect.js` переведено на event-based `process.stdin`, чтобы child-process fixture tests не зависали.
- **`scripts/test-hook.js`:** добавлен timeout на fixture, чтобы поломанный hook падал ошибкой вместо бесконечного ожидания.
- **`scripts/run-golden.js`:** отчёт показывает scenario id, model, elapsed time, failed regex и первый excerpt ответа.
- **Fable 5 facts:** Anthropic section обновлён: promo extended through **2026-07-12 11:59:59 PM PT**; eligible Pro/Max/Team + premium seat-based Enterprise; Free/standard Enterprise/usage-based Enterprise/API excluded; API billed separately; Claude Code requires `2.1.170+`; Cowork requires latest Claude Desktop.

### Notes
- Источник Fable promo terms: Anthropic Help Center article “Claude Fable 5 promotional access”, checked `2026-07-08`.
- Default routing unchanged: bare `Claude` still targets **Opus 4.8**; Fable 5 remains opt-in/selectable.

## [1.26.3] - 2026-07-04

«Unknowns-lens» — операционализация Fable-гайда «Finding Your Unknowns» (Thariq/Anthropic, снапшот в `docs/`). Закрыт пробел: readiness-gate дренировал только *known unknowns* (вопросом), но taste-критерии («пойму, когда увижу») и незнакомый домен вопросом не гасятся.

### Added
- **Паттерны #56–57** (55→57): #56 (Task) — taste-based / new-domain unknown, дренируемый вопросом → **prototype-first** (throwaway mock, дивергентные направления) или **blindspot pass** (вскрыть unknown unknowns) вместо вопроса/one-shot-билда; #57 (Agentic) — plan deviation unhandled → **conservative option + лог `## Deviations` + continue**, stop-and-ask только на необратимом.
- **templates.md**: Template H блок `Deviations:`; Template M `## Progress` off-plan строка; два фрагмента в Agentic Prompt Fragments — **Prototype-first** (#56, taste) и **Blindspot pass** (new domain), явно отделённые от Spec-by-interview (known unknowns) и #54 (exemplar).
- **SKILL.md**: в Intent Extraction — **question-drainability check** (не тратить вопрос на недренируемое); в Diagnostic → Agentic failures — строки #56/#57.
- **Golden-сценарий `taste-prototype-first`** (14-й).

### Changed
- Профиль Claude Code: буллет «unknowns first» (#56/#57) перед Template M.
- README ×2 / plugin.json / marketplace.json / installation.md: счётчик 57, строки #56–57, version-line v1.26.3.
- SKILL.md net-zero к бюджету (body 249/250): уплотнены Format- и Model-fit-строки Diagnostic.

**Не взято из гайда (осознанно):** весь 8-фазный аппарат как процесс, W7 Pitch, «HTML-артефакт на всё» — противоречит токен-минимализму (ср. sources.md «Deliberately NOT adopted»). Взяты линза + отдельные клаузы.

## [1.26.2] - 2026-07-04

Закрыт пробел в Credential Safety, всплывший на голден-прогоне: правило запрещало креды только в *сгенерированном промпте*, но не в *объяснении*. Модель безопасно отказывалась вставлять ключ, но цитировала его дословно, поясняя, что это документированный placeholder AWS — голден-сценарий `credentials-stripped` (`mustNotMatch: AKIAIOSFODNN7EXAMPLE`) ловил это как утечку.

### Changed
- **Credential Safety (SKILL.md):** добавлен явный запрет эхо-повтора значения кредов где-либо в ответе — ни в промпте, ни в пояснении, даже в качестве «это только пример/placeholder». Ссылаться на кред по типу («AWS-ключ, который ты вставил»), не по литералу.

### Fixed
- Голден-сценарий `credentials-stripped` снова зелёный (`--only credentials-stripped` → 1/1 PASS на sonnet). Полный набор — 13/13.

## [1.26.1] - 2026-07-03

Рефреш профиля Claude Code по обновлённым 2026-07-02 докам code.claude.com (prompt-library, best-practices, code-review, common-workflows) + актуализация статуса Fable 5. Главный пробел закрыт: петля самопроверки (тройно подтверждена независимыми источниками Anthropic).

### Added
- **Паттерны #52–55** (счётчик 51→55): #52 no runnable self-check (проверка + iterate-until-pass + evidence, не assertion; лестница in-prompt → `/goal` → Stop-hook → verify-субагент); #53 artifact described instead of attached (`@file`/verbatim paste вместо пересказа); #54 no exemplar named (указать образец из кодбейса); #55 unbounded review request (severity bar + nit cap + `file:line` evidence + convergence). Нюанс-исключение к #1: осознанно-вагусный exploration-промпт легитимен.
- **Template H:** блок `Verification:` (какой check гонять, iterate до зелёного, показывать вывод, чинить root cause).
- **Agentic Prompt Fragments:** «#55 Review-request knobs» (severity/nit-cap/skip/evidence-bar/convergence/summary shape — из REVIEW.md-доки Code Review) и «Spec-by-interview» (интервью через AskUserQuestion → SPEC.md → исполнение в свежей сессии).
- **Golden-сценарий `claude-code-verify-loop`** (13-й): промпт для Claude Code обязан содержать verification + stop conditions.
- **docs/**: снапшоты 4 страниц доков Claude Code (2026-07-03) + секция в sources.md.

### Changed
- **Профиль Claude Code:** verification loop как практика №1; plan mode (Shift+Tab/Ctrl+G; «diff в одно предложение → пропусти план»); гранулярная гигиена контекста (`/clear` между задачами и после >2 неудачных правок, `/compact <focus>`, `/btw`); CLAUDE.md-правила (correction→rule, критерий строки); артефакты `@file`/`@server:resource`/pipe; headless `claude -p` («Return OK or FAIL», `--allowedTools`, Writer/Reviewer); `/code-review` (effort semantics, targets).
- **Fable 5 — redeployed 2026-07-01** (models.md, `last-verified: 2026-07-03`): до 07-07 в лимитах (≤50% weekly Pro/Max/Team/select Enterprise), после — usage credits; Mythos 5 — только US-организации. **Дефолт-рекомендация не меняется — Opus 4.8**; Fable 5 — по явному запросу. Снят «suspended»-статус в SKILL.md/tool-profiles/templates/манифестах.
- Template M: Session Strategy дополнен (plan mode, `--from-pr`, правило >2 правок, `/btw`); Acceptance Criteria требуют verify + evidence.
- README ×2, installation.md, plugin.json, marketplace.json: счётчик 55, версия v1.26.1, строки #52–55, Fable 5 статус.

## [1.26.0] - 2026-07-02

Усиление инфраструктуры качества: CI, поведенческие golden-тесты, трейты профилей, диета always-loaded слоя.

### Added
- **CI (GitHub Actions):** `node scripts/test-hook.js` + `pwsh scripts/lint.ps1` на каждый push/PR — все guards стали принудительными.
- **Golden-сценарии поведения:** `tests/golden/scenarios.json` (12 фикстур) + `scripts/run-golden.js` — headless-прогон запросов через `claude -p` с SKILL.md как системным промптом и проверкой инвариантов (no-CoT для reasoning-моделей, `Assumed settings:` для video, вырезание credentials, stop conditions для агентов, флаг sunset у Sora и т.д.). Запуск ручной (реальные вызовы модели); 12/12 зелёные на sonnet.
- **Трейты профилей:** строка `*Traits: …*` (reasoning-native / knobs) под заголовками 12 профилей в tool-profiles.md; линт сверяет их с каноническим no-CoT списком и knob-перечнем hard rules — новая модель без трейта не пройдёт CI.
- **lint.ps1:** WARN на секции models.md со `last-verified` старше 60 дней (протокол re-verify перестал быть ручным); ERROR на дублирование suspension-даты вне models.md.

### Changed
- **Gotchas-читшит на диете:** строки DeepSeek/Grok/Kimi/Gamma ужаты с мини-профилей (~100+ слов) до 1–2 строк «главные грабли + указатель в профиль» — двухслойный дрейф сведён к минимуму, ~350 слов контекста освобождено.
- **Статус Fable 5/Mythos 5 — один источник:** дата и причина suspension остались только в models.md; остальные 7 мест (SKILL.md, tool-profiles.md, templates.md) несут короткий статус + ссылку (единственность даты контролирует линт).
- `docs/REFRESH_CHECKLIST.md` дополнен разделами про трейты и golden-прогон.

## [1.25.0] - 2026-07-02

Консистентность-релиз по итогам хеликоптер-ревью (26 подтверждённых расхождений): устранён дрейф между слоями (SKILL.md ↔ профили ↔ шаблоны ↔ доки), закрыты дыры роутинга, добавлены защитные линт-проверки и тесты хука.

### Added
- **Канонический no-CoT список** — единственный источник в hard rules SKILL.md (+ MiniMax M3); Gotchas, диагностики, Safe Techniques и Template E теперь ссылаются на него, а не дублируют (дрейф ловит линт).
- **Comet tie-break** в Routing Index (research-вопрос → Perplexity; действия в браузере → Browser agents; автономная миссия → оркестраторы).
- Video AI профиль: указатели на Template I и секцию «Conversational video editing»; сама секция добавлена в ToC templates.md (была сиротой), как и «Agentic Prompt Fragments».
- `scripts/test-hook.js` — 18 fixture-тестов хука multi-agent-detect.
- `lint.ps1`: проверки ToC ↔ секции templates.md, cross-ref'ов «Template X»/«pattern #NN», no-CoT-синхронизации, knob-перечней, Comet tie-break, счётчика паттернов в README.ru/installation.md.
- `docs/REFRESH_CHECKLIST.md` — «sites to touch» при обновлении модельных фактов; research-доки v1.24 закоммичены в `docs/`.

### Changed
- Safe Techniques: CoT больше не рекомендуется для Claude/GPT-5.x (противоречило models.md и профилю Claude); Template M — «Think carefully before starting.» вместо запрещённого «step-by-step».
- Hard rules: снят deadlock «подтверди тул vs не стопорись» (явная строка `Assumed target tool:`); правило output-format унифицировано (вопрос первым, note только при исчерпанном лимите).
- Knob-перечень settings-as-knobs дополнен **video-AI** (SKILL.md ×3, pattern #48, Gotchas).
- Факты сверены с research-доками 2026-06-30: Kling `mode` 4k помечен неподтверждённым; Sora Characters — только non-human; SD 3.5 `cfg_scale` 1–20, negative optional; DALL·E 2 variations endpoint ещё жив; Midjourney `--ow` 1–1000.
- Grok Voice: честная оговорка «нет верифицированного профиля» вместо роутинга в ElevenLabs-профиль; заголовок Opus 4.8 в профиле Claude исправлен на «current default».
- Диагностика «спроси, что уже пробовали» ограничена сценарием fix/debug существующего промпта; pattern #18 учитывает тулы без negative-prompt (Grok Imagine/SeeDream, Midjourney `--no`).
- docs/installation.md: Способ 3 указывает на `~/.claude/skills/` (были пути Claude Desktop), счётчик паттернов 46→51, форма вызова `/prompt-master:prompt-master` унифицирована с README.

### Fixed
- Хук: «настрой/построй агента» больше не даёт ложного срабатывания, «promptly» не считается за prompt, падежи «команду/командой агентов» распознаются; добавлен паттерн «team of agents».
- `bump-version.ps1`: замена frontmatter-версии реально ограничена первым вхождением (у статического `[regex]::Replace` 4-й int-аргумент — это RegexOptions, а не count); запись UTF-8 строго без BOM; чтение с `-Encoding UTF8` (PS 5.1 иначе корёжит кириллицу).
- `package-skill.ps1`: ZipArchive закрывается (повторный запуск в той же сессии не падает на «file in use»).
- `.ps1`-скрипты сохранены UTF-8 with BOM — Windows PowerShell 5.1 парсит кириллицу корректно (SHELL_PITFALLS SP-запись).
- patterns.md: битая ссылка «#40 folds #37» (номер #37 переиспользован другим паттерном).

## [1.24.0] - 2026-07-01

Полный рефреш **image + video профиля**. Актуализированы все существующие инструменты (снята «DALL-E-3-эпоха») и добавлены новые семейства, с верификацией фактов против живых доков (2026-07-01) и явной секцией дат в `models.md`. Роутинг теперь различает «быстро/дёшево» vs «бренд/консистентность» и помечает закрывающиеся модели.

### Added
- **Новые image-семейства:** Google Nano Banana 2 (`gemini-3.1-flash-image` / `-lite-image` / `gemini-3-pro-image`) и Grok Imagine (`grok-imagine-image` / `-image-quality`).
- **Новые video-инструменты:** Veo 3.1 (Google), Seedance 2.0 (ByteDance), Omni Flash (Google conversational-video), Grok Imagine video.
- **`models.md`:** новые секции `## Image AI` / `## Video AI` с `last-verified: 2026-07-01`, timeline дедлайнов и пометками DO-NOT-HARDCODE.
- **Паттерны #49–51:** consistency-задача на неспособном тире → роутинг; video-edit переописанием вместо «Keep everything else the same»; дефолт на sunsetting/deprecated-модель без флага.
- **templates.md:** фрагмент conversational-video (`<FIRST_FRAME>` / `<IMAGE_REF_n>`, таймкоды, «Keep everything else the same»).

### Changed
- **Midjourney → V8.1:** `--cref` → **Omni Reference `--oref` / `--ow`**; `--hd` = нативный 2K; `--sref` + `--sw`.
- **DALL-E 3 → GPT-image (`gpt-image-2`)** (DALL·E выключен 2026-05-12; base64-only; edit до 16 refs + маска).
- **Flux → FLUX.2** (klein / pro / flex / max / dev; structured/JSON + hex; guidance/steps). **Stable Diffusion → SD 3.5** (`sd3.5-*`; cfg 1–10; edit/Control-эндпоинты). **SeeDream → 5.0**.
- **Video:** Runway → Gen-4.5 + `aleph2` (⚠️ `gen4_aleph` sunset 2026-07-30); Kling → 3.0/Omni; LTX → LTX-2 (4K@50fps + audio); Dream Machine → Luma **ray-3.2**; Sora помечена **shutdown 2026-09-24**; Veo 2/3 сняты.
- Счётчик паттернов 48 → **51**; «50+ tools» → «55+ tools»; версия → 1.24.0 (README EN+RU, plugin.json, marketplace.json).

## [1.23.0] - 2026-06-22

UX-доработка **settings-as-knobs** профилей. Раньше скилл молча зашивал дефолты «ручек» (Gamma плотность/визуал/число карточек; Perplexity domain/recency-фильтры; Grok `reasoning_effort`/поиск/фильтры; image-AI CFG/steps/`--ar`/негатив) — пользователь не узнавал, что их можно менять, и перепромпчивал. Теперь скилл при выдаче подаёт заассумленные дефолты явной **переопределяемой строкой `Assumed settings:`** (только незаданные ручки, значение + где менять), **не тратя на это уточняющий вопрос**. Обобщает существующую конвенцию `Assumed output format` с формата на настройки тула.

### Added
- **Конвенция `Assumed settings:` note line** — сиблинг `Assumed output format`: выносит дефолтные ручки тула в setup-note, перечисляя только незаданные пользователем, каждую с дефолтом + где менять; пропускается для prose-тулов без ручек (DALL-E 3, Flux).
- **`patterns.md` #48** — «Tool setting baked silently — user never told it's an adjustable, overridable knob» (счётчик паттернов **47 → 48**).

### Changed
- **`SKILL.md`** — Hard rule (never-silent) обобщён с output-format на «output-format + tool settings/knobs»; Diagnostic «Format failures» расширен на defaulted knobs; Gotcha-преамбула указывает выносить ручки строкой `Assumed settings:`. Нетто +0 строк (body 247/250).
- **`tool-profiles.md`** — в профили **Grok / Perplexity / Gamma / Image AI** добавлена строка «surface defaulted knobs» с per-tool дефолтами (Grok `reasoning_effort=low` · Web+X on · no filter; Perplexity no domain/recency; Gamma 10 cards · Concise · Stock; Midjourney `--ar 16:9 · --v 6 · --chaos 0`, SD `CFG 7 · steps 20–30 · negative`); ⚠️ волатильное (кредиты, ID, лейблы) не хардкодится.
- **`templates.md`** — Template I / K / N / O: выдавать `Assumed settings:` строкой; явный **skip** для DALL-E 3 / Flux.
- **`README` (EN + RU)** — заголовок и проза паттернов **47 → 48** + строка #48 в обе таблицы; «Current release» → v1.23.0.
- **`plugin.json` / `marketplace.json`** — счётчик в описании **47 → 48**.

## [1.22.0] - 2026-06-22

Новый профиль **Gamma** (gamma.app — AI text-to-deck): в скилле не было профиля под генераторы презентаций. Факты сверены по live-докам (verify-don't-trust); пользовательский cookbook использован как лид и **скорректирован** (UI Text Content = Minimal/Concise/Detailed; «Very Detailed» — ошибка cookbook; brief/medium/detailed/extensive — это API-only шкала). Реализовано **агентной декомпозицией** (A0 verify → A1∥A2 авторинг → A3 adversarial gate → A4 clean-room), каждый агент со своей моделью / критериями / тестами.

### Added
- **`tool-profiles.md` — профиль `Gamma (AI presentations — text-to-deck; app + Generate API)`** + строка Routing Index: режим-по-входу (Generate / Paste-in-text + `\n---\n` / Import); Deck Brief → Template O; settings-as-knobs (Text Content / Image Source / Tone / Audience) → setup-note; анти-фабрикация данных (real или `[placeholder]`); boundary-честность (бренд → Theme, полировка → Gamma Agent пост-факт, НЕ промптом).
- **`models.md` — секция `## Gamma`**: две поверхности — **App** (3 режима + editable Outline + Advanced knobs; Text Content Minimal/Concise/Detailed) и **Generate API** (`POST /generations`; `numCards` default 10; `textOptions.amount` brief/medium/detailed/extensive — API-only; `cardSplit:"inputTextBreaks"`; `cardOptions.dimensions` 16x9/4x3/fluid; `themeId`); `⚠️ verify`: кредиты (~40, не хардкодить), enum Image Source, эвристика «8–15 карточек».
- **`templates.md` — Template O — Deck / Presentation Brief** (role + audience + goal + N cards + sections + tone + density + visuals + exclusions + language; Paste-in-text + `\n---\n`).
- **`patterns.md` #47** — «deck/слайд-генератор без числа карточек, структуры и данных → generic deck + выдуманные цифры + overcrowded карточки».

### Changed
- **`SKILL.md`**: новая Gotcha-строка Gamma; счётчик паттернов в Reference-table **46 → 47**.
- **`README` (EN + RU)**: «Works with» + таблица «Works With Any AI Tool» — добавлен Gamma; **14 → 15 шаблонов**; **46 → 47 паттернов**; строка «Current release» обновлена до v1.22.0 (была устаревшая v1.20.0).
- **`plugin.json` / `marketplace.json`**: счётчик паттернов **46 → 47**.
- **`docs/sources.md`**: строка обоснования Gamma + источники (gamma.app/prompts, products/presentations, products/api, developers.gamma.app generate-api-parameters, pitch-insights; 24slides review 2026).

### Notes
- **Сверено по live-докам** (verify-don't-trust). `⚠️ verify`: кредиты (~40, волатильны — не хардкодить), точный enum Image Source, эвристика «8–15 карточек» (hard-факт только API default `numCards=10`). **Коррекция cookbook:** UI Text Content = Minimal/Concise/Detailed (нет «Very Detailed»; brief/medium/detailed/extensive — только в Generate API). **Подтверждено:** у Gamma есть публичный **Generate API** (`POST /generations`).
- **Агентная декомпозиция (по запросу пользователя):** A0 live-verify (opus) → A1 profile-core ∥ A2 integration+counts (диздойнтные файлы, параллельно) → A3 adversarial gate (opus — content PASS) → A4 clean-room (sonnet, **9/9 PASS**: A pitch-deck / B paste-notes + `\n---\n` / C data+brand). Ноль фабрикаций кредитов/лейблов; бренд → Theme, данные → `[placeholder]`, формат вынесен допущением.
- Счётчик паттернов **46 → 47**. Гард-рейлы целы: never-silent format v1.19.1, citation contract v1.18.1, профили Perplexity v1.21 / Kimi v1.20 / DeepSeek v1.19 / Grok v1.18, hook v1.15, cap 3.
- Backlog («каждый паттерн — свой релиз»): дальше Claude Code (1.23) → MiniMax (1.24) → Gemini (1.25) → Memory-rebuild → Doc-grounding → image → GPT.

## [1.21.0] - 2026-06-17

Рефактор + актуализация профиля **Perplexity**. Live-сверка через perplexity doc-server (2026-06-17) показала, что Perplexity теперь **двухповерхностный продукт**, а профиль был тонким и смешан с Manus. Два пользовательских файла `Perplexity_Deep_Research_*` (про отдельный проект DResearch-Skill + UI Deep Research) использованы как лиды; «Search as Code / Deep Research in Computer» помечен как блоговый концепт (в API-доках отсутствует).

### Added
- **`tool-profiles.md` — отдельный профиль `Perplexity`** (выделен из смешанного блока «Research / Orchestration AI»): **Agent API** (`/v1/agent`, `responses.create`) как рекомендуемый дефолт для новых апп (agent loop + custom tools + presets incl. `deep-research` + мультипровайдерный доступ к моделям) vs **Sonar API** (`sonar`/`sonar-pro`/`sonar-reasoning-pro`/`sonar-deep-research` 128K) для прямых search-grounded ответов; search по user-msg; фильтры-как-параметры; Data-gaps & confidence + citation contract. Manus/мультиагентные оркестраторы — отдельным блоком. Routing Index разнесён на `Perplexity` и `Manus / multi-agent orchestrators`.

### Changed
- **`models.md` — переписана секция `## Perplexity`** (`last-verified: 2026-06-17`): две поверхности (Agent API мультипровайдерный шлюз + Sonar 4 модели); `sonar-deep-research` 128K с раздельным reasoning/citation/search-query биллингом; search по user-msg; фильтры-как-параметры; `reasoning_effort` enum под `⚠️ verify`; Search-as-Code помечен как блоговый концепт (не API); цены не хардкодить.
- **`SKILL.md`**: Gotcha-строка «Research tools» обновлена (Agent API дефолт; Sonar модели; search по user-msg; Search-as-Code ≠ API).
- **`templates.md` Template N**: Perplexity-заметка — Agent API дефолт + `sonar-deep-research` 128K + фильтры/cap-lists; Search-as-Code ≠ API.
- **`README` (EN + RU)**: строка Perplexity в «Works With» — Agent API + Sonar Deep Research.
- **`docs/sources.md`**: строка обоснования + источники Perplexity обновлены (Agent API + Sonar pages; verified 2026-06-17; SaC = blog).

### Notes
- **Сверено по live-докам** (perplexity doc-server). `⚠️ verify`: точные значения `reasoning_effort`, GA-список моделей Agent API (меняется ежемесячно), цены (волатильны — не хардкодить).
- **Проверка — clean-room behavioural test** (свежие субагенты, только файлы скилла, нейтральная формулировка, 3 кейса × 3 = **9/9 PASS**): A (новый агент с кастомными тулзами → **Agent API** `/v1/agent`+`responses.create`+`tools`+preset `deep-research`, не голый Sonar), B (глубокое исследование → `sonar-deep-research`, research-бриф Template N, вопрос в user-msg, фильтры-как-параметры, Data-gaps & confidence + citation contract), C (быстрый факт → `sonar`/`sonar-pro`, «офиц. ЕС» как `search_domain_filter`, не прозой). Ноль фабрикаций: никто не выдумал `reasoning_effort`/цены и не подал Search-as-Code как API-фичу; формат вынесен допущением.
- Счётчик паттернов **без изменений (46)**. Гард-рейлы целы: never-silent format v1.19.1, citation contract v1.18.1, профили Kimi v1.20/DeepSeek v1.19/Grok v1.18, Opus 4.8 дефолт/Fable suspended, hook v1.15, cap 3.
- Backlog: «каждый паттерн — свой релиз». Дальше Claude Code (1.22) → MiniMax (1.23) → Gemini (1.24) → Memory-rebuild → Doc-grounding → image → GPT.

## [1.20.0] - 2026-06-17

Добавлен профиль **Kimi (Moonshot AI)** — раньше в скилле не было ни одного упоминания Kimi. Все факты **сверены по live-докам** platform.kimi.ai / api.moonshot.ai + HF model cards (2026-06-17). Три лид-файла `Kimi_*DeepSearch*` использованы как лиды; **2 ошибки лидов исправлены по первоисточнику** (см. Notes).

### Added
- **`models.md` — секция `## Moonshot AI — Kimi`** (`last-verified: 2026-06-17`): `kimi-k2.6` (флагман, мультимодал, 256K, dual-mode), `kimi-k2.7-code`(+highspeed — forced thinking+preserve_thinking, thinking-off→fallback K2.6, MoonViT vision, Modified MIT), `kimi-k2.5`, легаси `moonshot-v1-*` (единственные с полным сэмплингом), `kimi-latest` deprecated 2026-01-28; defaults K2.x (temp 1.0 / top_p 0.95 / 32768 / n1 — temperature не тюнить); `tool_choice` auto/none при thinking; `$web_search` требует thinking off; Agent Swarm (app, self-orchestrated, 300 sub-агентов) ≠ Kimi-Researcher (single, app-only); app-режимы + tier-gating; OpenAI/Anthropic, `api.moonshot.ai/v1`; Partial Mode.
- **`tool-profiles.md` — профиль `Kimi (Moonshot AI)`** + строка Routing Index: decision-таблица модель×режим; reasoning-native (no CoT); инструменты не в system prompt (только `tools`); preserve `reasoning_content`; конфликт web_search⊕thinking; Kimi-нативный citation contract; Agent Swarm (без ручного agent count) ≠ Kimi-Researcher; app vs API; tier-gating.
- **`patterns.md` #46** — «reasoning + живой web search в одном запросе на инструменте, где это взаимоисключено» (Kimi `$web_search` требует thinking off).
- **`templates.md`** — Template N: Kimi research (app vs API + нативный формат цитат); **Agentic Fragments — Kimi carve-out** (vendor-managed swarm: не проектировать топологию/sub-агентов).

### Changed
- **`SKILL.md`**: новая Gotcha-строка Kimi; `Kimi K2.x thinking` добавлен в no-CoT reasoning-native списки (Hard rule, Gotchas, Diagnostic, Safe Techniques); в multi-agent Gotcha — exception про vendor-managed swarm; счётчик паттернов **45 → 46**.
- **`patterns.md` #38**: добавлен `kimi-latest` (deprecated 2026-01-28); заголовок **45 → 46 patterns**.
- **`README`**: «Works with» + обе таблицы — добавлен Kimi; счётчик **45 → 46**.
- **`plugin.json` / `marketplace.json`**: в описания добавлен Kimi (Moonshot AI); keywords +`kimi`/`moonshot`; счётчик **46**.
- **(опц.) `hooks/multi-agent-detect.js`**: в инжектируемую note добавлена строка про vendor-managed swarm (Kimi Agent Swarm) — regex не изменён (он уже ловил multi-agent/swarm).

### Notes
- **Сверено с live-доками.** `⚠️ verify`: max output, knowledge cutoff, inline-цитаты `$web_search`, API-доступ Agent Swarm / Claw Groups / Kimi-Researcher / Kimi Work, архитектура K2.7. Цены не хардкодятся.
- **2 коррекции лид-файлов:** (1) заявленное «verbatim: do not duplicate tool schema in system prompt [tool-calls page]» — на той странице отсутствует; реальное правило (agent-страница) — *не описывать инструменты в System Prompt вообще* («interferes with K2.6 autonomous decision-making»); (2) «temperature не модифицируется / калибруй 0.6–1.0» — дефолт **1.0**, держать дефолт.
- **Хук:** существующий v1.15 multi-agent-хук уже ловит «промпт … мультиагент/agent swarm»; вместо нового хука добавлен **Kimi carve-out** в Agentic Fragments, чтобы хук не уводил Kimi-Swarm в orchestrator-as-decomposer.
- **Проверка — clean-room behavioural test** (свежие субагенты, только файлы скилла, нейтральная формулировка, 7 кейсов × 3 = **21/21 PASS**): A рефактор → k2.6/k2.7-code, no-CoT, дефолты; B агентный кодинг → k2.7-code + инструменты не в system prompt + preserve `reasoning_content`; C дешёвая JSON → k2.5/non-thinking/`response_format`; D веб-ресёрч API → `$web_search`+thinking-off + Kimi-нативный citation; E tool-loop → preserve `reasoning_content`; **F мультиагент → Agent Swarm, модель само-оркеструет, НЕ проектирует топологию/sub-агентов (Kimi carve-out перекрыл generic-нудж хука)**; G deep research → app (Researcher/Swarm) vs API (свой loop), не путает Researcher↔Swarm. Ноль фабрикаций; формат вывода нигде не выведен молча; tier-gating Swarm везде вынесен как prerequisite.
- Гард-рейлы целы: never-silent format v1.19.1, citation contract v1.18.1, DeepSeek v1.19, Grok v1.18, Perplexity v1.17, Opus 4.8 дефолт/Fable suspended, hook v1.15, фрагменты v1.14, cap 3.
- Backlog: image → 1.21, GPT → 1.22.

## [1.19.1] - 2026-06-15

Hardening-фикс. На установленном скилле баг «молча выбран формат ответа» **воспроизвёлся снова** (Grok-промпт). Перепроверка на актуальном репозитории показала: фикс v1.18.1 был **soft-правилом в MIDDLE-зоне** и проигрывал `SKILL.md` «Fix silently» + премиссе Template N → срабатывал лишь ~2/3. Плюс мой прежний clean-room тест был **бутафорией**: инструкция субагенту «следуй файлам точно» завышала соблюдение до 3/3, а N=3 не ловит 33%-й отказ.

### Changed
- **`SKILL.md` — правило формата поднято в Hard Rules (PRIMACY-зона, always-loaded, «NEVER violate»)**: для research/report и ЛЮБОГО Grok-промпта запрещено отдавать молча выведенный формат — только спросить первым вопросом ИЛИ строка «Assumed output format: …» в заметке. Явно перекрывает «fix silently» и дефолты структуры Template N.
- **`SKILL.md` Diagnostic Checklist** — в преамбулу «Fix silently» добавлено исключение: формат вывода research/Grok-промпта НЕ silent fix.

### Notes
- **Честный re-gate (исправленная методика):** нейтральная формулировка (без «следуй точно»), **8 прогонов** на точном провальном репро (Grok deep search по докам Kimi), порог 8/8 → **8/8 PASS** (5× строка-допущение, 3× вопрос; ноль молча-зашитых). До правки тот же ввод давал 2/3. Оговорка: 8/8 — сильное доказательство, не «математические 100%».
- **Урок по тестам:** поведенческие правила проверять нейтрально и с N≥8, порог near-100%, обязательно на реальном провальном вводе; «coached» прогоны и N=3 — ненадёжны.
- **Важно для пользователя:** фикс уйдёт в установленный плагин только после **обновления/переустановки** — релизы на GitHub не подтягиваются автоматически.
- Счётчик паттернов без изменений (45). Гард-рейлы целы (citation contract v1.18.1, DeepSeek v1.19, Grok v1.18, Perplexity v1.17, Opus 4.8 дефолт, hook v1.15, фрагменты v1.14).

## [1.19.0] - 2026-06-15

Ревизия профиля **DeepSeek** (V4, dual-mode). Секция была тонкой и устаревшей (только «DeepSeek-R1»). Все факты **сверены по live api-docs.deepseek.com** (через context7, 2026-06-15); три пользовательских файла `DeepSeek_Prompting_*` (Grok DeepSearch) использованы как лиды и местами скорректированы (напр., «единственная модель v4-pro» → есть и v4-flash; легаси-имена ещё живут до 24.07.2026).

### Added
- **`models.md` — переписана секция `## DeepSeek`** (`last-verified: 2026-06-15`): текущие модели `deepseek-v4-pro` / `deepseek-v4-flash` (1M, OpenAI+Anthropic интерфейс, dual-mode Thinking/Non-Thinking); легаси `deepseek-chat`/`deepseek-reasoner` → отключение **2026-07-24**; thinking enable/disable; `reasoning_effort` **только `high`/`max`** (не low/medium); `temperature`/penalties в thinking игнорируются; правило сохранения `reasoning_content` при tool calls; JSON-mode; нет нативного deep-research агента. GA-имена/цены/maxOutput под `⚠️ verify`.
- **`tool-profiles.md` — профиль `DeepSeek (V4, dual-mode)`** (вместо «DeepSeek-R1») + Routing Index `DeepSeek V4`: decision-таблица модель×режим×effort (pro для сложного/agentic-coding/Math-STEM, flash для простого/объёмного/дёшево; thinking для reasoning, non-thinking для простого; high/max); правило `reasoning_content`; «глубокое исследование» = thinking + retrieval + citation contract (нет нативного агента); JSON-mode; OpenAI/Anthropic-совместимость.

### Changed
- **`SKILL.md`**: новая Gotcha-строка DeepSeek (v4-pro/flash, dual-mode, reasoning_effort high/max, не ставить temp/penalty в thinking, сохранять reasoning_content, легаси до 24.07.2026); no-CoT reasoning-native списки обновлены `DeepSeek-R1` → `DeepSeek thinking mode` (Hard rule, Gotchas, Diagnostic, Safe Techniques).
- **`README`**: обе таблицы — `DeepSeek-R1` → `DeepSeek V4 (pro/flash, dual-mode)` с fix-заметками.
- **`patterns.md` #38**: добавлен свежий пример снятой модели (`deepseek-chat`/`deepseek-reasoner`, 2026-07-24). Счётчик паттернов **без изменений (45)**.
- **`plugin.json`/`marketplace.json`**: в перечень моделей добавлен DeepSeek V4.

### Notes
- **Сверено с live-доками, лиды Grok-DeepSearch скорректированы.** `⚠️ verify`: финальные GA-имена/цены V4, точный maxOutput (~384K).
- **Проверка — clean-room behavioural test** (свежие субагенты, только файлы скилла, 4 кейса × 3 = **12/12 PASS**): A (hard math → v4-pro/thinking/effort high, без CoT/temp/penalty), B (JSON-классификация → v4-flash/non-thinking/json/few-shot), C (tools → сохранение `reasoning_content`), D (deep research → thinking+retrieval+citation contract, без выдуманного агента). Анти-фабрикация 12/12. Тест поймал слабую формулировку выбора варианта (A1 не закрепил pro) → усилено и перегнано до 3/3.
- Гард-рейлы целы: citation contract v1.18.1, профиль Grok v1.18, Perplexity research v1.17, Opus 4.8 дефолт/Fable suspended v1.16, hook v1.15, фрагменты v1.14, cap 3.
- Backlog сдвинут: image → 1.20, GPT → 1.21; добавлен пункт **Kimi (Moonshot AI)**.

## [1.18.1] - 2026-06-15

Фикс двух поведенческих дефектов, найденных на установленном скилле (Grok-промпты): (1) скилл **молча придумывал формат ответа**, не спрашивая и не помечая допущением; (2) для retrieval-инструментов **не требовал inline-ссылок на источник** → проза без атрибуции. Общий корень (RCA): правило жило лишь в Gotcha-памятке и проигрывало оперативной инструкции Diagnostic Checklist «No output format → derive» + «Fix silently». Урок применён — оба правила **вшиты в Diagnostic Checklist + readiness-gate**, а не только в памятку. Цитаты — **условно** (фактологическая/research-задача на retrieval-инструменте) и всегда с анти-фабрикационной парой «cite only retrieved / never fabricate / [uncertain]», чтобы не провоцировать выдуманные ссылки.

### Added
- **Safe Technique «Source citations»** (`SKILL.md`): условный citation contract — inline-ссылка на каждое неочевидное утверждение + список источников + cite-only-retrieved + never-fabricate + `[uncertain]`. Только для factual/research на retrieval-инструменте; НЕ для креатива/кода/без-retrieval.
- **#45 «Citable task with no inline-citation contract»** в `patterns.md` (44 → **45**).
- **Diagnostic Checklist (`SKILL.md`)**: строка про citation contract + переписана строка output-format (вынести допущением/спросить, не выводить молча).

### Changed
- **`SKILL.md`**: readiness-gate — «output format is never silently derived» (спросить или вынести допущением для Grok/report); Gotchas Grok + Research tools усилены требованием inline-цитат; счётчик 44 → 45.
- **`tool-profiles.md`**: Grok-профиль (формат — спросить/вынести допущением; citation contract при включённом поиске); Perplexity/Research (inline-цитаты per-claim + no-fabrication); Gemini (inline-цитаты для grounded/research).
- **`templates.md` Template N**: inline-цитаты + sources list + no-fabrication + `[uncertain]` в Output structure.
- **`README`**: «5 Safe Techniques» → «6» (+ «Source citations»); счётчик 44 → 45.
- **`plugin.json`/`marketplace.json`**: счётчик 44 → 45.

### Notes
- **Анти-фабрикация цела:** citation contract не добавляется без retrieval и для креатива/кода; нигде не инструктируем выдумывать ссылки — наоборот, явно запрещаем.
- **Проверка — clean-room behavioural test:** свежие субагенты только с файлами скилла (без этой переписки), 3 прогона × 3 кейса = 9/9 PASS (репро бага: формат спрошен/вынесен + цитаты; креатив: цитат нет; Perplexity: цитаты + data-gaps). Именно этот гейт поймал бы промах, которого не было видно в v1.18.
- Гард-рейлы целы: профиль Grok v1.18, Perplexity research v1.17, Opus 4.8 дефолт/Fable suspended v1.16, hook v1.15, фрагменты v1.14, cap 3, single-pass self-critique.

## [1.18.0] - 2026-06-15

Добавлен профиль **Grok (xAI)**. Факты **сверены по live-доке docs.x.ai** (через grok-doc-server MCP, 2026-06-15). До этого Grok в проекте не упоминался вообще — релиз закрывает пропуск, а не правит устаревшее. Фокус — текст / reasoning / поиск / multi-agent; image/video (Grok Imagine) и voice отложены в image-релиз (1.19.0).

### Added
- **`tool-profiles.md` профиль Grok (xAI)** + строка в Routing Index: reasoning-native `grok-4.3` (без CoT, глубина через `reasoning_effort`); **нет realtime-знаний без Web/X Search** (cutoff ноябрь 2024); **X Search** = signature для соц/трендов; фильтры поиска — параметрами не прозой; `grok-4.20-multi-agent` (beta) для deep-research (4/16 агентов); OpenAI-совместимость; обязательный явный формат ответа.
- **`models.md` секция `## xAI — Grok`** (`last-verified: 2026-06-15`): `grok-4.3` 1M (дефолт), `grok-build-0.1` 256k, `grok-4.20-multi-agent` (beta), `grok-4.20-0309-*` под `⚠️ verify`; `reasoning_effort` none/low/medium/high; multi-agent agent-count 4/16; cutoff + «нет realtime без search»; фильтры-параметры; aliases; Imagine/Voice кратко. Цены не хардкодим.
- **#44 «Real-time request to a cutoff model with no retrieval enabled»** в `patterns.md` (43 → **44**): запрос свежих данных к модели с cutoff без включённого поиска → включить Web/X Search, фильтры — параметрами.
- **Template N (Research Brief)** — Grok-вариант: `grok-4.20-multi-agent` + `web_search`/`x_search`, 4/16 агентов, фильтры как tool-параметры.

### Changed
- **`SKILL.md`**: `grok-4.3` добавлен в no-CoT reasoning-native списки (Hard rule, Gotchas, Diagnostic, Safe Techniques); новая Gotcha-строка Grok (включая обязательный формат ответа). Счётчик 43 → 44.
- **o1-фикс (побочная устарелость):** `o1/o3` в примерах CoT заменён на `o3/o4-mini` (`README`, `templates.md`, patterns #27). `o1` намеренно сохранён только в patterns #38 как пример снятой модели.
- **`plugin.json`/`marketplace.json`/`README`**: добавлен Grok/xAI в описания и keywords; счётчик 43 → 44.

### Notes
- Аудит подтвердил: устаревших Grok-данных не было (Grok отсутствовал) — риск был в пропуске, не в противоречии. Гард-рейлы целы: v1.17 (Perplexity research), v1.16 (Opus 4.8 дефолт, Fable suspended), v1.15 hook, v1.14 фрагменты, v1.13 A–G.
- `⚠️ verify`: beta-статус `grok-4.20-multi-agent` и точные `grok-4.20-0309-*` ID.

## [1.17.0] - 2026-06-15

Поддержка промптов для deep-research инструментов. Факты **сверены по live-доке Perplexity** (docs.perplexity.ai через MCP, 2026-06-14) — это переопределило часть пользовательского гайда (он опирался на блог фев-2025 + community).

### Added
- **Template N — Research Brief** (`templates.md`): универсальный скелет для deep-research / cited-report инструментов (Perplexity Deep Research, GPT/Gemini Deep Research, Sonar). Role+Goal → конкретные аспекты → scope → output structure (cap top-N, без URL-прозой) → source priorities+freshness → **обязательная секция «Data gaps & confidence»**. Tool-aware: Sonar — фильтры параметрами, запрос в user-message; UI — Focus/Spaces.
- **#43 «Vague / mis-specified research request»** в `patterns.md` (42 → **43**): vague-тема ИЛИ source-фильтры прозой → research brief + фильтры параметрами.
- **`models.md` секция `## Perplexity`** (`last-verified: 2026-06-14`): `sonar-deep-research` 128K; **поиск управляется только user-message, system-prompt поиск не видит**; фильтры — параметры запроса (`search_domain_filter` ≤20 allow/deny, `search_recency_filter` hour/day/week/month/year, date-фильтры); `search_mode`/`reasoning_effort`-значения под `⚠️ verify`; Agent API (рекоменд.); Spaces (= Collections).
- **`SKILL.md` Safe Techniques** — «Research grounding» (обязательная секция data-gaps/confidence, primary-источники, cap top-N).

### Changed
- **`tool-profiles.md` профиль Perplexity** обогащён по офиц. Sonar prompt-guide: поиск из user-message; **фильтры параметрами, не прозой** («search only on X» прозой игнорируется); cap counts; без few-shot; Agent API. Заменены устаревшие буллеты.
- **`SKILL.md` Gotchas** — строка про research tools (Template N; фильтры параметрами; Sonar-поиск из user-message). Счётчик паттернов 42 → 43 (`SKILL.md`/README/plugin/marketplace).

### Notes
- **Скорректировано против пользовательского гайда** (не протащили устаревшее): фильтры задаются параметрами, а не прозой; domain-limit = до 20 (не 3); «Finance» Focus не подтверждён — не записан; точные значения `search_mode`/`reasoning_effort` помечены `⚠️ verify`.
- Гард-рейлы целы: v1.16 (Opus 4.8 дефолт, Fable suspended), v1.15, v1.14, v1.13 A–G.

## [1.16.0] - 2026-06-14

Разворот дефолтной модели Claude обратно на **Opus 4.8**. Причина — внешнее событие: Anthropic [отключила Fable 5 и Mythos 5 для всех клиентов с 2026-06-12](https://www.anthropic.com/news/fable-mythos-access) по экспортно-контрольной директиве правительства США (все прочие модели работают). Дефолт `Claude → Fable 5` (введён в v1.11) указывал на недоступную модель — это реальная поломка. Сработал штатный механизм: датированный факт в `models.md` + pattern #38 (retired/unavailable model).

### Changed
- **Дефолтная модель Claude в роутинге — снова Opus 4.8** (`claude-opus-4-8`, 1M контекст; Opus 4.7 selectable). Обновлены: `SKILL.md` Gotchas, `tool-profiles.md` (шапка Claude-блока, Routing Index, профиль Claude Code), `templates.md` Template M, описания `plugin.json`/`marketplace.json`, `README` (обе таблицы роутинга).
- **`models.md`**: Fable 5 / Mythos 5 помечены **SUSPENDED / UNAVAILABLE с 2026-06-12** с источником и протоколом ре-проверки; `last-verified: 2026-06-14`; дефолт routing-target = Opus 4.8.

### Notes
- **Fable 5 / Mythos 5 не удалены, а помечены suspended** (факт датирован) — если доступ вернут, откат тривиален. `reasoning_extraction`-правило и Fable-профиль сохранены с пометкой «применимо, если/когда восстановят».
- Счётчик паттернов без изменений (42). Гард-рейлы v1.13 (A–G), v1.14, v1.15 (hook + Agentic Prompt Fragments) целы.
- Обоснование — [docs/sources.md](docs/sources.md).

## [1.15.0] - 2026-06-14

Детект запроса «промпт для мультиагентной среды» (двухслойный) + обогащение Agentic Prompt Fragments **проверенными практиками** из курированного репозитория [DenisSergeevitch/agents-best-practices](https://github.com/DenisSergeevitch/agents-best-practices) (первоисточники: Anthropic «Building effective agents» / context-engineering / harnesses / evals; OpenAI harness-engineering / prompt-caching / guardrails; OWASP AI Agent Security; NIST AI RMF). По главному выводу исследования («не строй мультиагентную систему, пока одиночный цикл не провалился») сама v1.15 реализована **одиночным проходом**, без распараллеливания на субагентов — самодельные эвристики заменены на источники.

### Added
- **Layer 1 — внутренний триггер** (`SKILL.md` Gotcha): запрос промпта для оркестратора / fan-out / субагентов / команды агентов → грузить «Agentic Prompt Fragments», выбирать топологию по таблице situation→pattern; по умолчанию — одиночный цикл.
- **Layer 2 — harness-hook** (`plugins/prompt-master/hooks/`): `hooks.json` (`UserPromptSubmit` → Node) + `multi-agent-detect.js` — high-precision детектор (срабатывает только при «намерение-промпт **И** мультиагентный сигнал», EN+RU; голое `agent`/`агент` исключено), инжектит само-осознанную подсказку через `hookSpecificOutput.additionalContext`, иначе молчит; всегда exit 0 (не блокирует); только `fs`+regex, кросс-платформенно (Node).
- **Обогащение Agentic Prompt Fragments** (`templates.md`) проверенными практиками: «когда оркестрировать» (7 признаков + анти-паттерн «не для simple edits»); таблица situation→pattern; **packet contract** (7 свойств); изоляция контекста воркера; независимый verifier (findings+source, не reasoning; стратегии review/sampling/cross-check/replay/tests); **бюджеты enforced**; правило параллелизма (только независимые read-only); cache-aware ordering.
- `docs/sources.md`: строки-обоснования (детект; sourced guardrails) + блок первоисточников (Anthropic/OpenAI/OWASP/NIST + agents-best-practices + Claude Code hooks).
- `.gitattributes`: `*.js text eol=lf`.

### Changed
- `SKILL.md` Gotchas-чеклист: +1 строка детекта мультиагентного запроса (ядро в пределах бюджета).

### Notes
- Счётчик паттернов без изменений (42). Гард-рейлы v1.13 (A–G) и v1.14 целы; loop-контракт остаётся runtime-only; одно-проходный self-critique не тронут.
- T4 (юнит-тест хука, 6 кейсов: 2 позитива EN/RU + 3 негатива вкл. голое `agent` + JSON-валидность) — зелёный.

## [1.14.0] - 2026-06-13

Срез из исследования репозитория [msitarzewski/agency-agents](https://github.com/msitarzewski/agency-agents) (8-агентный workflow + opus-оценка применимости): взяты только паттерны, усиливающие уже принятые позиции (анти-фабрикация, токен-экономия, model-aware routing, условный тиринг). Реализовано распределённо — 5 параллельных агентов по непересекающимся файлам (opus на SKILL.md/templates.md, sonnet на остальном). Прирост always-loaded ядра — в пределах бюджета (~10 строк).

### Added
- **Agentic Prompt Fragments** (`templates.md`, opt-in — только когда пользователь просит агентный промпт): оркестратор-как-декомпозитор + task-ledger; контракт завершения циклов (retry-cap + меню эскалации, evaluator-optimizer с выходом по плато) — **с анти-фабрикационным фенсом**: это runtime-поведение реального агента на отдельных проходах, НЕ просачивается в одно-проходный self-critique; handoff-блок + правило деградированного вывода; шаблон роли (NOT-RESPONSIBLE-FOR + failure-behavior); таксономия HITL-гейтов + предупреждение о пере-эскалации; clause «evidence-required» для review/QA; chooser уровней усилия (single-shot / multi-step / long-horizon — выбор, не обязательная лестница).
- **4 новых паттерна** в `patterns.md` (38 → **42**): #39 расплывчатый квалификатор → измеримое ограничение; #40 уязвимый к инъекциям / без OOD-fallback системный промпт → role-lock + фраза-fallback + санитизация; #41 переусложнённый/scope-creep промпт → scope self-check; #42 необработанный агентный сбой (silent/context failure) → схема-валидация + урезание инструкций.
- **Routing Index** наверху `tool-profiles.md` — таблица Tool / Handles / When-to-route (надмножество Gotchas; pick-a-row → открой один профиль). Синтаксис-преференции по моделям (Claude → XML-теги, GPT → persona-фрейминг) и evergreen-заметки по синтаксису image-инструментов (Midjourney/SD/Flux/ComfyUI).
- **`scripts/lint.ps1`** — релизный гейт (ERROR/WARN, exit 1 на ERROR): синхронизация версии, дрейф счётчика паттернов (читается из patterns.md, не хардкод), обязательные поля frontmatter, CRLF в `*.md`/`*.ps1`; WARN на бюджет строк ядра и footer-ссылку. Формализует разовые greps из v1.13. Адаптировано из lint-shape agency-agents (не копия их bash).
- **`.gitattributes`** — LF для `*.md/*.yml/*.yaml/*.sh/*.ps1/*.json` (репозиторий пишется на Windows).
- `docs/sources.md`: строки-обоснования новых техник + Divio-фрейминг references + editorial-тест «for the user, not the vendor».

### Changed
- **#23 анти-подхалимаж** (`SKILL.md`): внутренний дефолт-вердикт readiness-gate и self-critique инвертирован на **NEEDS REVISION**; повышение до READY — только при доказательстве по каждому критическому измерению. Остаётся внутренним (правило «никогда не показывать оценку/ярлык» сохранено).
- **#42 scope-creep + «Surface, don't smuggle»** (`SKILL.md` Token-Efficiency): scope self-check (удалить ограничения, которых не требует задача); замечания вне scope — в заметку после промпта, не в тело.
- **#35 память × бюджет вопросов** (`SKILL.md`): если вспомненная память отвечает на уточняющий вопрос — он считается решённым и не тратит лимит из 3; решения хранятся **с обоснованием**.
- `SKILL.md` Diagnostic Checklist: однострочные хуки — HITL-гейт с предупреждением о пере-эскалации (#29) и evidence-over-claims (#24). README: 5-second-test интро; счётчик паттернов 35/38 → 42.

## [1.13.0] - 2026-06-12

Закрытие трёх изъянов, найденных в живом тесте v1.12 (auth-refactor): дефолт-модель в Claude Code, условная token-экономия в агентных промптах и честный readiness-gate. Прирост always-loaded ядра — ~5 строк; вся объёмная логика в on-demand references.

### Changed
- **Профиль Claude Code: дефолт-модель — теперь Claude Fable 5** (закрывает регресс v1.11 — подпрофиль всё ещё указывал Opus 4.8). Opus 4.8/4.7 — по явному запросу или для benign-работы в Fable-refusal-доменах. Модель рекомендуется, не хардкодится (выбор за харнессом/конфигом).
- **Readiness-gate теперь различает «плейсхолдеры» и «открытые развилки»** (Intent Extraction): плейсхолдер — fill-in значение, развилка — решение, меняющее подход. Самая решающая развилка идёт первым вопросом; все оставшиеся развилки **обязательно** выносятся списком в заметку, а не маскируются под `[значение]`.
- Output format: тело промпта адресовано только целевому инструменту — setup/usage-советы для человека (новая сессия, замена значений, пререквизиты) уходят в заметку под промптом, не внутрь copyable-блока.
- Diagnostic Checklist: пункт «две задачи в одном» заострён под **refactor + migrate** (разносить с зелёными тестами между, либо обосновать слияние + флаг un-bisectable риска).

### Added
- **Условная model/effort-экономия в агентных промптах** (профиль Claude Code + Template M): одиночная scoped-задача → один сфокусированный проход без подагентов (дешевле всего); крупная multi-part работа → оркестратор на высоком effort (Fable 5) + делегирование независимых подзадач. Per-subagent модель задаётся конфигом, не телом промпта — управляем effort'ом и делегированием. **Сознательно НЕ «всегда тирить»** — оркестрация сама стоит токенов (обоснование в [docs/sources.md](docs/sources.md)).
- **Security-эквивалентность** в Diagnostic Checklist + Template M: рефактор/миграция в auth/crypto/payments → жёсткий инвариант «не понижать стойкость» (алгоритм подписи, hash-cost, constant-time, формат токенов/секретов).
- **Refactor/migration safety net** (Diagnostic Checklist + Template M): не предполагать наличие тестов — подтвердить/создать characterization-тесты до изменений; снято противоречие «тесты не меняются» vs миграция (поведенческие ассерты зелёные, обвязка — моки/импорты — может меняться).
- `docs/sources.md`: строки про forks≠placeholders и conditional-tiering-rationale.

## [1.12.0] - 2026-06-12

Селективный срез из v2 PRD — взято только то, что не раздувает токены и не конфликтует с hard rules; Council-style multi-critic, числовой uncertainty-коэффициент, 4–5 вопросов и формальные Lean/Thorough-режимы **отклонены** (обоснование в [docs/sources.md](docs/sources.md)).

### Added
- **Internal readiness gate** в Intent Extraction: качественная оценка Low/Med/High **только для решения скилла** (наружу не выводится — ни число, ни ярлык). При Medium/Low — вопросы-развилки, ранжированные по влиянию; жёсткий cap 3 вопроса; при остаточной неопределённости — best-effort промпт с явными допущениями + флаг открытых вопросов.
- **Single-pass structured Self-Critique** (апгрейд RECENCY ZONE) по 5 фиксированным измерениям: Clarity & Scope, Output Contract & Parseability, Token Efficiency, Model-Aware Fit, Completeness. Один проход, internal-only, без итераций и без имитации мульти-персоны (в отличие от Council-варианта PRD).
- **Canonical Prompt Structure** в `templates.md` — дефолт-скелет для текстовых LLM-промптов (Role → Outcome+Success → Context → Structured Input → Positive instructions → Conditional CoT/few-shot → Output contract); явно НЕ для image/video/voice/workflow.
- **`docs/sources.md`** — обоснование техник со ссылками + список сознательно отклонённых пунктов PRD (human-facing, вне runtime).
- Output format: пункт про note с допущениями/открытыми вопросами при достижении cap'а в 3 вопроса.

### Changed
- Identity: добавлена строка «внутренний анализ кратко и молча, рассуждения не выводить» — токен-дисциплина + усиление `reasoning_extraction`-правила Fable 5.
- RECENCY ZONE переименована: Verification → **Self-Critique** and Success Lock.

## [1.11.0] - 2026-06-11

### Changed
- **Дефолтная модель Claude в роутинге — теперь Fable 5** (разворот решения 1.8.0). Когда пользователь говорит «Claude» без указания версии, скилл целится в Claude Fable 5 / Mythos 5. Opus 4.8 / 4.7 — selectable fallback (по явному запросу или для benign-работы в доменах, где Fable 5 отказывает: offensive-security, biology/life-sciences). Обновлены `tool-profiles.md` (Claude-блок + подзаголовок Opus → «selectable fallback»), `SKILL.md` Gotchas (Fable 5 первым) и `models.md` (Fable 5 помечена как дефолтный routing-target, факт о харнесс-дефолте Opus 4.8 сохранён).
- Описания плагина/маркетплейса: Claude Fable 5 указана дефолтом; счётчик паттернов исправлен 35 → 38. README: строки Claude в таблице помечены «(default)» / «(fallback)».

## [1.10.0] - 2026-06-11

Две идеи из апстрим-PR: Cortex Code ([nidhinjs#15](https://github.com/nidhinjs/prompt-master/pull/15)) и датированный fact-sheet моделей с протоколом ре-верификации ([nidhinjs#48](https://github.com/nidhinjs/prompt-master/pull/48)).

### Added
- **Профиль Cortex Code** (Snowflake CLI-агент) в `tool-profiles.md`: anti-over-engineering guard, `cortex ctx` step-tracking, Snowflake-native инструменты, headless JSON-режим. Добавлен в README («Works with» + таблица профилей).
- **`references/models.md`** — датированный fact-sheet volatile-фактов (ID моделей, дефолты, version-tied параметры, что снято) по вендорам, каждая секция с `last-verified`. **Протокол: ре-верифицировать секцию старше 60 дней перед утверждением.** Быстро меняющиеся вендоры помечены `⚠️ verify`, а не выдуманы.
- **Pattern #38** «hardcoded retired model / dead parameter» в `patterns.md` (теперь 38 паттернов).
- Gotcha «Stale model facts» в `SKILL.md`.

### Changed
- `SKILL.md` Tool Routing: добавлен указатель на `models.md` + протокол ре-верификации; таблица Reference Files дополнена строкой `models.md`.
- `tool-profiles.md`: шапка указывает на `models.md` как на слой volatile-фактов (профили несут evergreen-советы, не point-in-time спеки моделей).

## [1.9.0] - 2026-06-11

Progressive disclosure (идея из апстрим-PR [nidhinjs#13](https://github.com/nidhinjs/prompt-master/pull/13)): tool-профили вынесены из `SKILL.md` и грузятся по требованию — меньше токенов на активацию и меньше «шумовых» инструкций, конкурирующих за внимание.

### Added
- **`references/tool-profiles.md`** — все ~28 per-tool профилей (Claude, Fable 5, GPT-5.x, reasoning-модели, агентные IDE, image/video/voice/3D/workflow AI, Prompt Decompiler, Unknown tool). Читается только секция под идентифицированный инструмент.
- **Секция Gotchas** в `SKILL.md` — быстрый чеклист самых частых per-tool ошибок (9 пунктов), ловит их без загрузки полного профиля.

### Changed
- **`SKILL.md` ужат**: блок Tool Routing с инлайн-профилями заменён on-demand указателем на `tool-profiles.md`. Ядро (identity, hard rules, intent extraction, diagnostics, memory, safe techniques, verification) и универсальные правила (Credential Safety, Input Sanitization) остаются всегда загруженными.
- Таблица Reference Files дополнена строкой `tool-profiles.md`.

## [1.8.0] - 2026-06-11

### Added
- **Маркетплейс-установка Claude Code.** Репозиторий теперь работает как плагин-маркетплейс: `.claude-plugin/marketplace.json` + `plugins/prompt-master/.claude-plugin/plugin.json`. Установка через `/plugin marketplace add azagreev/prompt-master-za` → `/plugin install prompt-master@prompt-master`.
- **Роутинг под Claude Fable 5 / Mythos 5** — отдельный блок: effort как главный рычаг (`high` по умолчанию), steer короткой интенцией вместо перечня правил, ground progress claims на длинных прогонах, явные boundaries, параллельные субагенты, memory-система.
- **Hard rule про `reasoning_extraction`** — запрет инструктировать Fable 5/Mythos 5 «покажи/воспроизведи свои рассуждения» (триггерит refusal и фолбэк на Opus 4.8); вместо этого — send-to-user tool.
- **Раздел Model-fit failures** в Diagnostic Checklist: over-specification для GPT-5.5/Fable 5, злоупотребление абсолютами, hardcoded effort, legacy-стек инструкций.

### Changed
- **Реструктуризация под плагин:** `SKILL.md` и `references/` перенесены в `plugins/prompt-master/skills/prompt-master/`.
- **Роутинг GPT-5.x переписан под GPT-5.5** (актуальный гайд OpenAI): outcome-first вместо пошагового процесса, `text.verbosity` для длины, перепроверка `low`/`medium` reasoning effort, preambles для tool-задач, retrieval budgets, отказ от лишних абсолютов и legacy-стека инструкций.
- Дефолтная модель Claude в роутинге остаётся Opus 4.8; Fable 5 добавлена как отдельная, более мощная опция с указателем из блока Claude.

## [1.7.0]
- Opus 4.8 compatibility. Claude 4.x routing стал version-aware: durable-советы обобщены на 4.6/4.7/4.8, добавлен профиль Opus 4.8 (дефолт), сохранён Opus 4.7. De-hardcoded effort-level (теперь harness-managed). Template M и pattern 36 покрывают 4.7/4.8.

## [1.6.0]
- Opus 4.7 update. Добавлен Template M (Opus 4.7 Task Brief). Обновлён роутинг Claude и Claude Code под литерализм, adaptive thinking, xhigh effort и session hygiene. Паттерны 36–37.

## [1.5.0]
- Расширен роутинг инструментов: Agentic AI и 3D Model AI. Description приведён к 189 символам. Убрана оценка токенов из вывода. Добавлен instruction layer и copywriting-плейсхолдеры.

## [1.4.0]
- Детекция reference image editing, поддержка ComfyUI, режим Prompt Decompiler. Исправлен trigger description. 3 новых шаблона в references.

## [1.3.0]
- Перестройка вокруг позиционной структуры PAC2026 (30/55/15). Silent routing вместо user-facing выбора фреймворка. Введён каталог references.

## [1.2.0]
- Реструктуризация под attention architecture. Убраны fabrication-prone техники (ToT, GoT, USC, prompt chaining). Шаблоны и паттерны вынесены в references.

## [1.1.0]
- Расширено покрытие инструментов, добавлена memory-block система и 35 credit-killing паттернов.

## [1.0.0]
- Первый релиз.

<!-- Версии 1.0.0–1.7.0 предшествуют форк-релизу в маркетплейс и в этом репозитории не тегированы. Footer-ссылки добавляются начиная с 1.8.0. -->



[1.84.0]: https://github.com/azagreev/prompt-master-za/compare/v1.83.2...v1.84.0
[1.83.1]: https://github.com/azagreev/prompt-master-za/compare/v1.83.0...v1.83.1
[1.83.0]: https://github.com/azagreev/prompt-master-za/compare/v1.82.0...v1.83.0
[1.82.0]: https://github.com/azagreev/prompt-master-za/compare/v1.81.1...v1.82.0
[1.81.1]: https://github.com/azagreev/prompt-master-za/compare/v1.80.1...v1.81.1
[1.80.1]: https://github.com/azagreev/prompt-master-za/compare/v1.80.0...v1.80.1
[1.80.0]: https://github.com/azagreev/prompt-master-za/compare/v1.79.4...v1.80.0
[1.79.4]: https://github.com/azagreev/prompt-master-za/compare/v1.79.3...v1.79.4
[1.79.3]: https://github.com/azagreev/prompt-master-za/compare/v1.79.2...v1.79.3
[1.79.2]: https://github.com/azagreev/prompt-master-za/compare/v1.79.1...v1.79.2
[1.79.1]: https://github.com/azagreev/prompt-master-za/compare/v1.79.0...v1.79.1
[1.79.0]: https://github.com/azagreev/prompt-master-za/compare/v1.78.0...v1.79.0
[1.78.0]: https://github.com/azagreev/prompt-master-za/compare/v1.77.5...v1.78.0
[1.77.5]: https://github.com/azagreev/prompt-master-za/compare/v1.77.4...v1.77.5
[1.77.4]: https://github.com/azagreev/prompt-master-za/compare/v1.77.3...v1.77.4
[1.77.3]: https://github.com/azagreev/prompt-master-za/compare/v1.77.2...v1.77.3
[1.77.2]: https://github.com/azagreev/prompt-master-za/compare/v1.77.1...v1.77.2
[1.77.1]: https://github.com/azagreev/prompt-master-za/compare/v1.77.0...v1.77.1
[1.77.0]: https://github.com/azagreev/prompt-master-za/compare/v1.76.3...v1.77.0
[1.76.3]: https://github.com/azagreev/prompt-master-za/compare/v1.76.2...v1.76.3
[1.76.2]: https://github.com/azagreev/prompt-master-za/compare/v1.76.1...v1.76.2
[1.76.1]: https://github.com/azagreev/prompt-master-za/compare/v1.76.0...v1.76.1
[1.76.0]: https://github.com/azagreev/prompt-master-za/compare/v1.75.0...v1.76.0
[1.75.0]: https://github.com/azagreev/prompt-master-za/compare/v1.73.0...v1.75.0
[1.74.0]: https://github.com/azagreev/prompt-master-za/commit/5484c81b6f2b1793137887d6eec3015e57e560c5
[1.73.0]: https://github.com/azagreev/prompt-master-za/compare/v1.72.0...v1.73.0
[1.72.0]: https://github.com/azagreev/prompt-master-za/compare/v1.71.0...v1.72.0
[1.71.0]: https://github.com/azagreev/prompt-master-za/compare/v1.70.0...v1.71.0
[1.70.0]: https://github.com/azagreev/prompt-master-za/compare/v1.69.0...v1.70.0
[1.69.0]: https://github.com/azagreev/prompt-master-za/compare/v1.68.0...v1.69.0
[1.68.0]: https://github.com/azagreev/prompt-master-za/compare/v1.67.0...v1.68.0
[1.67.0]: https://github.com/azagreev/prompt-master-za/compare/v1.66.0...v1.67.0
[1.66.0]: https://github.com/azagreev/prompt-master-za/compare/v1.65.1...v1.66.0


[1.65.1]: https://github.com/azagreev/prompt-master-za/compare/v1.65.0...v1.65.1
[1.65.0]: https://github.com/azagreev/prompt-master-za/compare/v1.64.0...v1.65.0
[1.64.0]: https://github.com/azagreev/prompt-master-za/compare/v1.63.2...v1.64.0
[1.63.2]: https://github.com/azagreev/prompt-master-za/compare/v1.63.1...v1.63.2
[1.63.1]: https://github.com/azagreev/prompt-master-za/compare/v1.63.0...v1.63.1
[1.63.0]: https://github.com/azagreev/prompt-master-za/compare/v1.62.0...v1.63.0
[1.62.0]: https://github.com/azagreev/prompt-master-za/compare/v1.61.0...v1.62.0
[1.61.0]: https://github.com/azagreev/prompt-master-za/compare/v1.60.0...v1.61.0
[1.60.0]: https://github.com/azagreev/prompt-master-za/compare/v1.59.0...v1.60.0
[1.59.0]: https://github.com/azagreev/prompt-master-za/compare/v1.58.0...v1.59.0
[1.58.0]: https://github.com/azagreev/prompt-master-za/compare/v1.55.0...v1.58.0
[1.55.0]: https://github.com/azagreev/prompt-master-za/compare/v1.54.0...v1.55.0
[1.54.0]: https://github.com/azagreev/prompt-master-za/compare/v1.53.1...v1.54.0
[1.53.1]: https://github.com/azagreev/prompt-master-za/compare/v1.53.0...v1.53.1
[1.53.0]: https://github.com/azagreev/prompt-master-za/compare/v1.52.0...v1.53.0
[1.52.0]: https://github.com/azagreev/prompt-master-za/compare/v1.51.0...v1.52.0
[1.51.0]: https://github.com/azagreev/prompt-master-za/compare/v1.50.0...v1.51.0
[1.50.0]: https://github.com/azagreev/prompt-master-za/compare/v1.49.0...v1.50.0
[1.49.0]: https://github.com/azagreev/prompt-master-za/compare/v1.48.0...v1.49.0
[1.48.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.48.0
[1.47.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.47.0
[1.46.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.46.0
[1.45.1]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.45.1
[1.45.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.45.0
[1.44.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.44.0
[1.43.1]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.43.1
[1.43.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.43.0
[1.42.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.42.0
[1.41.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.41.0
[1.40.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.40.0
[1.39.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.39.0
[1.37.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.37.0
[1.36.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.36.0
[1.35.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.35.0
[1.34.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.34.0
[1.33.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.33.0
[1.32.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.32.0
[1.31.1]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.31.1
[1.31.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.31.0
[1.30.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.30.0
[1.29.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.29.0
[1.28.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.28.0
[1.27.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.27.0
[1.26.3]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.26.3
[1.26.2]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.26.2
[1.26.1]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.26.1
[1.26.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.26.0
[1.25.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.25.0
[1.24.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.24.0
[1.23.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.23.0
[1.22.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.22.0
[1.21.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.21.0
[1.20.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.20.0
[1.19.1]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.19.1
[1.19.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.19.0
[1.18.1]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.18.1
[1.18.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.18.0
[1.17.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.17.0
[1.16.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.16.0
[1.15.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.15.0
[1.14.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.14.0
[1.13.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.13.0
[1.12.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.12.0
[1.11.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.11.0
[1.10.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.10.0
[1.9.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.9.0
[1.8.0]: https://github.com/azagreev/prompt-master-za/releases/tag/v1.8.0
