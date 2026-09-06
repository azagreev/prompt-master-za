# План: GPT-6 Astra и Claude Fable 5.1 в prompt-master — 2026-09-06

**Статус 2026-09-06 (итог):** план выполнен полностью — волна A выпущена как v1.49.0 (PR #26, bc9befc; 130 записей, 73 маршрута), волна B как v1.50.0 (PR #27, main 956fb25; правил 20, сценариев 124, фикстур 250, SKILL.md 23 851 B). Живой run-golden не проводился (авторизация по AGENTS.md); follow-ups — в docs/loop-state_astra-fable51.json.

Базовая версия: v1.48.0 (main `b9c215c`). Метод исследования: три параллельных
агента (Opus 5 ×2 — веб, Sonnet — аудит репозитория), затем два планирующих
агента Opus 5 (реестр, поведение). Порядок инструментов: WebFetch/WebSearch →
firecrawl только после ошибки (сработало один раз: `openai.com` отдаёт 403).
Все цитаты — дословные подстроки страниц, снятые 2026-09-06. Исходные отчёты:
scratchpad `astra-fable/research-astra.md`, `research-fable51.md`, `audit-skill.md`.

## 0. Вердикт

1. **«Astra» — это GPT-6 Astra, `gpt-6-astra`**, а не имя для gpt-5.x.
   Официально: «For developers, GPT-6 Astra will be available in the OpenAI API
   as `gpt-6-astra`». Предшественник — GPT-5.6 Sol. OpenAI сам разводит
   поверхности (сноска 2 launch-post, про Sol): «GPT-5.6 Sol refers to the
   version available in our API, ChatGPT Codex, and ChatGPT Work. The version in
   ChatGPT Chat is slightly different.» Для Astra эта развилка NOT_DOCUMENTED.
2. **Claude Fable 5.1 — `claude-fable-5-1`**, «All customers, on the Claude API
   and partner platforms»; claude.ai — все платные планы; Claude Code ≥ 2.1.255.
   Adaptive thinking всегда включён, default effort `high`; forced tool use,
   prefill, temperature/top_p/top_k → 400. Fable 5 остаётся `legacy`
   (retirement не раньше 2027-06-09). Mythos 5.1 — только Project Glasswing.
3. **Скилл различает chat и multi-agent только через surface-вопрос и две
   секции hosted-text.md**; отдельного шаблона для developer message root-агента
   нет — ChatGPT Chat и Responses Multi-agent оба идут в Canonical Prompt
   Structure. Это и есть дефект, который закрывает волна B.
4. **Что переиспользуем из системных промптов/гайдов вендоров** — как свои
   короткие фрагменты с точечными цитатами (решение владельца): блок автономии,
   «check your last paragraph», scope с ending condition, наследование scope
   субагентами и stop-work, legibility межагентных сообщений, spawn policy,
   позитивное правило форматирования вместо анти-форматирования, anti-slop /
   «remove all mannered prose», «ask only when input would materially change the
   result», «treat can you… as an instruction», «state in the prompt when the
   tool applies», compaction-preserve список, no unrequested tests, targeted
   edits, effort re-sweep.
5. **Два релиза:** волна A (реестр) → v1.49.0; волна B (поведение) → v1.50.0.
   Волна B не зависит от GA Astra и может идти параллельно в отдельном клоне.
   Живой `run-golden.js` не планируется (AGENTS.md, прецедент O7).

## 1. Решения владельца (приняты 2026-09-06)

| # | Решение | Следствие |
|---|---|---|
| D1 | Astra становится дефолтом маршрутов OpenAI | `.api`-маршруты — законно сегодня; `.app`/`.codex` — только при появлении цитаты «available to all» (см. O1) |
| D2 | «Режим + новый шаблон» | execution mode резолвится после surface в `agentic.md`; Template P «Multi-Agent Developer Message»; chat остаётся на Canonical Prompt Structure |
| D3 | Свои короткие фрагменты + цитаты точечно | verbatim только там, где вендор даёт точную формулировку; никаких 1 200-словных блоков |
| D4 | `claude` → Opus 5; `claude-frontier` → Fable 5.1; Mythos 5.1 — gated-кандидат без маршрута | тест `test-registry.js:380-383` «frontier без дефолта» переписывается |
| D5 | Astra — дефолт `chatgpt` / `chatgpt work` / `codex` **безусловно**, даже если launch-post всё ещё говорит «limited set of organizations» | `.app`/`.codex` записываются `public` с источником `learn.chatgpt.com/docs/models` (страница перечисляет Astra без ограничивающего предложения — прецедент `test-registry.js:1082`); фраза launch-post фиксируется в sources.md как известная слабость; перепроверка 2026-09-20 |
| D6 | Sol/Terra/Luna `.app` обновляются в волне A по текущему learn.chatgpt.com | одна страница — одни значения (REFRESH_CHECKLIST:54) |
| D7 | Репарация «унаследованные hold-all-findings / анти-форматирование» — расширение Repair у PM-065 | без нового паттерна и счётчиков |
| D8 | В волну A входят выравнивание `marketplace.json` и перевод codex-конфигурации репозитория (`.codex/agents/*.toml`, `validate-codex-agents.js`, `test-codex-agents.js`) на `gpt-6-astra` | требует перезаморозки хэшей `.toml` (см. §3.6, агент A5) |

Правила сессии, действуют постоянно: субагенты не выше Opus 5; WebSearch/WebFetch
→ firecrawl только при ошибке; источники реестра — только официальные страницы
(утечка Codex-промпта в источники не допускается).

## 2. Открытые решения

Нет. O1–O5 закрыты владельцем 2026-09-06 (D5–D8). История вопросов: O1 —
дефолт chat/codex при «limited» rollout → ставить Astra (D5); O2 — дрейф
learn.chatgpt.com → обновить в волне A (D6); O3 — `marketplace.json:13` = 1.45.1
→ выровнять в волне A (D8); O4 — репарация → Repair PM-065 (D7); O5 — пин
`gpt-5.6-sol` в codex-конфигурации репозитория → перевести на Astra в волне A (D8).

## 3. Волна A (v1.49.0) — реестр

### 3.1 Живая верификация (снято 2026-09-06)

**Astra.** `developers.openai.com/api/docs/models/gpt-6-astra.md`: `Model ID:
gpt-6-astra`; «`reasoning.effort` supports `low`, `medium`, `high`, `xhigh`, and
`max`» (дефолт на карточке отсутствует — claim `default_reasoning_effort` не
пишем); `1,050,000 context window`, `Maximum input tokens: 922,000`, `128,000 max
output tokens`, `Apr 30, 2026 knowledge cutoff`; endpoints Chat Completions /
Responses / Batch — Supported; tools `web_search, file_search, image_generation,
code_interpreter, hosted_shell, apply_patch, skills, computer_use, mcp,
tool_search`; pricing `Input $10 | Cached input $1 | Cache writes $12.5 | Output
$50` за 1M, «Prompts with more than 272K input tokens are priced at 2x input and
cache rates and 1.5x output for the full request.» Availability на карточке —
ABSENT. Launch-post `## Availability`: «GPT-6 Astra is rolling out today to a
limited set of organizations and over the coming days will become available to
all ChatGPT Plus, Pro, Business, and Enterprise users, as well as through the
OpenAI API, Microsoft Azure, and AWS Bedrock.» / «Enterprise administrators can
enable Astra for their workspace; access is off by default at launch.» / «Fast
mode is available for GPT-6 Astra in the API and delivers up to 2x the speed of
Standard processing at 2x the Standard price.» `learn.chatgpt.com/docs/models`:
«Astra, for the hardest end-to-end work.» / «Choose Astra for complete workflows
across code, apps, and research that need sustained reasoning and judgment.»

**Fable 5.1.** Overview: `claude-fable-5-1`; `Adaptive (always on)`; `Default
effort | high`; `1M tokens`; `128K tokens`; `Jun 2026`; `Not sooner than
September 1, 2027`; `$10 / input MTok, $50 / output MTok`; Bedrock
`anthropic.claude-fable-5-1`; «prompt cache reads cost 10% of the base input
price (2.5% on Claude Fable 5.1 and Claude Mythos 5.1)». Fable 5 — «Legacy models
(still available)». Mythos 5.1 в таблицах overview и retirement отсутствует.
Support 15424964: «Claude Fable 5 and Claude Fable 5.1 are available on all paid
plans (Pro, Max, Team, and Enterprise).» / «In Claude Code, Fable 5 requires
version 2.1.170 or later and Fable 5.1 requires version 2.1.255 or later.» /
«Fable 5 and Fable 5.1 aren't included in your plan's usage limits.»
whats-new-fable-5-1: «Claude Fable 5.1 and Claude Mythos 5.1 don't support forced
tool use.» / «Prefilling the assistant response returns a 400 error.» /
«Non-default `temperature`, `top_p`, or `top_k` values return a 400 error.» /
«Claude Mythos 5.1 is offered only to approved customers in Project Glasswing.»
/ 30-day data retention / statistical text watermark.

**Проходит ли Astra правило дефолта сегодня.** `.api` — да: страница модели не
содержит ни одного ограничивающего доступ предложения и публикует rate-limit
таблицу Tier 1–5 — прецедент `test-registry.js:1082` («no cited page gates the
model … so it must read public»). `.app`/`.codex` — по тому же прецеденту через
`learn.chatgpt.com/docs/models` (Astra перечислена как выбираемая модель без
ограничивающего предложения); фраза launch-post «limited set of organizations»
записывается в sources.md как известная слабость (D5, R1).

### 3.2 Записи (шесть, `last_verified: "2026-09-06"`)

Эскиз `openai.gpt-6-astra.api` (все ключи claims — из enum `schema.json:65-102`):

```json
{ "id": "openai.gpt-6-astra.api", "vendor": "openai", "model_id": "gpt-6-astra",
  "surface": "api", "channel": "production",
  "availability": { "status": "public", "scope": ["api"], "regions": ["global"], "sunset_on": null },
  "recommended_for": ["general","frontier","coding","long_context","multimodal","research","structured_output","agentic"],
  "prompting_constraints": ["outcome_first","no_cot","surface_specific"],
  "claims": [
    { "key": "context_window_tokens", "value": 1050000 },
    { "key": "max_output_tokens", "value": 128000 },
    { "key": "modalities", "value": { "input": ["text","image"], "output": ["text"] } },
    { "key": "knowledge_cutoff", "value": "2026-04-30" },
    { "key": "endpoint", "value": ["responses","chat_completions","batch"] },
    { "key": "preferred_api", "value": "responses" },
    { "key": "reasoning_effort_values", "value": ["low","medium","high","xhigh","max"] },
    { "key": "structured_output", "value": true },
    { "key": "builtin_tools", "value": ["web_search","file_search","image_generation","code_interpreter","hosted_shell","apply_patch","skills","computer_use","mcp","tool_search"] },
    { "key": "pricing_snapshot", "value": "input $10 / 1M, cached input $1 / 1M, cache writes $12.5 / 1M, output $50 / 1M; prompts over 272K input tokens billed at 2x input and cache rates and 1.5x output; Fast mode 2x price" }
  ],
  "last_verified": "2026-09-06",
  "source": [
    { "url": "https://developers.openai.com/api/docs/models/gpt-6-astra", "kind": "official_model_card",
      "supports": ["model_id","surface","channel","availability","recommended_for","claims.context_window_tokens","claims.max_output_tokens","claims.modalities","claims.knowledge_cutoff","claims.endpoint","claims.reasoning_effort_values","claims.structured_output","claims.builtin_tools","claims.pricing_snapshot"] },
    { "url": "https://developers.openai.com/api/docs/guides/latest-model", "kind": "official_docs",
      "supports": ["recommended_for","prompting_constraints","claims.preferred_api"] }
  ] }
```

- `openai.gpt-6-astra.app` — зеркало `openai.json:88-103`: `surface: "app"`,
  `channel: "production"`, `availability.status "public"` (D5: источник
  `learn.chatgpt.com/docs/models` перечисляет Astra без ограничивающего
  предложения — `supports: ["availability"]`), claims `effort_levels`,
  `app_modes`, `platforms_supported`. Значения выписываются исполнителем из
  живой страницы дословно, не копируются с Sol (D6).
- `openai.gpt-6-astra.codex` — зеркало `openai.json:139-153`, тоже `public` по
  той же странице.
- Sol/Terra/Luna `.app` (`openai.json:88-135`) — `effort_levels`, `app_modes`
  переснимаются с той же страницы, `last_verified 2026-09-06` (D6).
- `anthropic.claude-fable-5-1.api` — `production` / `public` / `["api"]`;
  `prompting_constraints ["no_cot","adaptive_thinking","fixed_thinking_budget_forbidden","no_visible_reasoning","temperature_fixed","preserve_reasoning_content"]`;
  claims `context_window_tokens 1000000`, `max_output_tokens 128000`,
  `knowledge_cutoff "2026-06"`, `thinking_mode "Adaptive (always on)"`,
  `default_reasoning_effort "high"`, `effort_levels
  ["low","medium","high","xhigh","max"]`, `unsupported_parameters ["tool_choice
  forced tool use","assistant response prefill","temperature","top_p","top_k"]`,
  `watermark`, `response_retention_days 30`, `pricing_snapshot`. Источники:
  overview, whats-new-fable-5-1, prompting-claude-fable-5-1 — с раскладкой
  `supports` по полям (см. отчёт реестра).
- `anthropic.claude-fable-5-1.app` — зеркало `anthropic.json:32-53`:
  `account_gated`, scope `["app","claude-ai","claude-code","cowork"]`, claims
  `eligibility ["Pro","Max","Team","Enterprise"]`, `excluded_access`,
  `minimum_client_version { "claude-code": "2.1.255", "cowork": "latest Claude Desktop" }`;
  источник — support 15424964.
- `anthropic.claude-mythos-5-1.app` — зеркало `anthropic.json:55-73`:
  `account_gated`, `["app"]`, `regions ["global"]`, `sunset_on null`, claims
  `eligibility ["Project Glasswing participants only"]`, `thinking_mode`,
  `watermark`, `response_retention_days 30`; источник whats-new-fable-5-1.

Факты без легального claim_key (в enum отсутствуют): 922K max input, Tier-лимиты,
«Astra Pro», Fast mode, надбавка 272K, кэш 2.5 %, beta-заголовки Fable 5.1.
Fast mode / 272K / 2.5 % — внутрь строки `pricing_snapshot`; Astra Pro и заметки
Codex — в `docs/sources.md` как «зафиксировано, не записано»; Tier-лимиты —
никуда.

**Сшивка с волной B.** Chat-правила волны B tag-driven и требуют новых тегов
`prompting_constraints`: `prose_default`, `anti_slop`, `positive_formatting`,
`ask_when_material`, `implied_action`, `tool_applicability_required`. Enum
тегов — в `schema.json`; волна A добавляет теги в enum и вешает их на записи
(`gpt-6-astra.*` — первые пять; `claude-fable-5-1.*` — `prose_default`,
`positive_formatting`, `ask_when_material`, `tool_applicability_required`), а
`test-registry.js` получает guard по образцу `:388-391` (теги только на этих
записях). Без этого волна B не может ссылаться на записи, не называя модели
(`test-contracts.js:489`).

### 3.3 Маршруты (`references/facts/index.json`)

| Строка | Alias | Было | Стало |
|---|---|---|---|
| :75 | `openai-api` | `openai.gpt-5-6-sol.api` | `openai.gpt-6-astra.api` |
| :77 | `openai-reasoning` | `openai.gpt-5-6-sol.api` | `openai.gpt-6-astra.api` |
| :81 | `responses-multi-agent` | `openai.gpt-5-6-sol.api` | `openai.gpt-6-astra.api` |
| :76 | `openai-multi-agent` | `openai.gpt-5-6-sol.api` | `openai.gpt-6-astra.api` (пин `test-registry.js:468`) |
| :42 | `chatgpt` | `openai.gpt-5-6-sol.app` | `openai.gpt-6-astra.app` (D5) |
| :43 | `chatgpt work` | `openai.gpt-5-6-sol.app` | `openai.gpt-6-astra.app` |
| :44 | `codex` | `openai.gpt-5-6-sol.codex` | `openai.gpt-6-astra.codex` |
| :37 | `claude-frontier` | *(нет)* | `anthropic.claude-fable-5-1.api` |

Кандидаты: Astra `.api/.app/.codex` — во все openai-маршруты и в `gpt` (:53),
`openai` (:74); Sol/Terra/Luna остаются. `claude` (:34), `claude code` /
`claude-code` (:35-36): добавить `claude-fable-5-1.api` и `.app`, дефолт Opus 5
не трогать. `claude-frontier`: + `fable-5-1.api`, `.app`, `mythos-5-1.app`.
Новые алиасы по конвенции индекса: `astra`, `gpt-6`, `gpt-6-astra` (семейные,
без дефолта — развилка поверхностей остаётся нерешённой, `test-registry.js:342`);
расширить `fable` (:46) и `mythos` (:71). Mythos 5.1 без своего маршрута, но
достижим через `mythos` и `claude-frontier` (иначе `validate-registry.js:581`).

### 3.4 Переякорение тестов

`scripts/test-registry.js`: :321-333 — не расширять массивы GPT-5.6, добавить
блок `astraIds` с проверкой `surface` по образцу :336-338; :341-343
`openai-api`/`openai-reasoning` → `'openai.gpt-6-astra.api'` (текст ассерта
«GPT-6 Astra API»); :345-349 `chatgpt`/`chatgpt work` → Astra `.app`; :357
`multiRoute` → Astra `.api`; **:380-383** — цикл сузить до
`['fable','mythos']`, добавить `assert(routesAnthropic.get('claude-frontier')?.default_record_id === 'anthropic.claude-fable-5-1.api', …)`;
:450-451/:457/:467-469/:473 `PINNED_DEFAULTS` → Astra + строка
`'claude-frontier'`; :1084-1087 не менять (Fable 5 остаётся legacy+public),
добавить пин `channel === 'production'` для `claude-fable-5-1.api`; новый guard
тегов (§3.2).
`scripts/test-contracts.js`: :451 → Astra `.api`; :458/:461 → `.app`/`.codex`;
:468 → Astra `.api`; :453 семейные алиасы без дефолта + `'astra'`,
`'gpt-6'`, `'gpt-6-astra'`; :489 leak-regex →
`/gpt-5\.6-(?:sol|terra|luna)|gpt-6-astra/i`.
`scripts/w1-harness/*` — якорей на sol/fable/frontier нет (проверено grep);
`test-loader.js:300` остаётся валидной. `pm-load.js route claude-frontier`
сейчас печатает `default: null`; после волны — непустые `default`/`selected`/
`staleness`/`shard` (ручная сверка интегратора, автотеста нет).

### 3.5 Документация, версия

`docs/sources.md` — секция «2026-09-06 — GPT-6 Astra и Claude Fable 5.1»: URL,
403 у openai.com и снятие firecrawl, claim→citation, не записанные факты,
расхождение learn.chatgpt.com (O2), конфликт multi-agent (R2).
`docs/REFRESH_CHECKLIST.md` горячие точки: **2026-09-20** окно 14 дней у Astra
`.app`/`.codex` (GA-переход), **2026-11-05** окно 60 дней у шести новых записей,
**2027-06-09** retirement floor Fable 5, **2027-09-01** retirement floor Fable
5.1; «Mythos 5.1 отсутствует в таблицах overview/deprecations — при появлении
строки записать `sunset_on`».
`CHANGELOG.md` `## [1.49.0]`: Added — шесть записей, три алиаса, новые теги;
Changed — дефолты `.api`-маршрутов → Astra (+ app/codex при public),
`claude-frontier` впервые с дефолтом, переякорены test-registry/test-contracts,
Sol/Terra/Luna `.app` обновлены (O2); Notes — w1-harness якорей не содержит.
Версия **minor 1.49.0** (`plugin.json:3`): новая публичная поверхность и
наблюдаемое изменение резолюции голых «chatgpt»/«openai api»/`claude-frontier`.
`docs/reference(.ru).md` счётчиков записей не печатают — правок нет.

### 3.6 Агенты и гейт

| Агент | Модель | Файлы | Бриф |
|---|---|---|---|
| A1 registry-records | Sonnet | `facts/openai.json`, `facts/anthropic.json`, `facts/schema.json` (только enum тегов) | Шесть записей по эскизам §3.2; переснять learn.chatgpt.com дословно; обновить Sol/Terra/Luna `.app` (O2); добавить теги в enum |
| A2 registry-routing | Sonnet | `facts/index.json` | Таблица §3.3 с развилкой O1; `validate-registry.js` зелёный до передачи |
| A3 test-reanchor | Opus | `scripts/test-registry.js`, `scripts/test-contracts.js` | §3.4; сообщения ассертов не должны лгать; guard новых тегов |
| A4 docs-release | Sonnet | `docs/sources.md`, `docs/REFRESH_CHECKLIST.md`, `CHANGELOG.md`, `plugin.json`, `marketplace.json` (D8) | §3.5 |
| A5 codex-agents | Opus | `.codex/agents/*.toml`, `scripts/validate-codex-agents.js`, `scripts/test-codex-agents.js`, новый `docs/release-evidence/v1.49.0/orchestration/*.json` | D8: `model = "gpt-6-astra"` в toml и в валидаторе (:12,15,18,19; тест :58); `test-codex-agents` замораживает SHA-256 toml против `docs/release-evidence/v1.38.0/orchestration/g0b-smoke.json` — историческое свидетельство не трогать, добавить новый evidence-файл v1.49.0 и переключить тест на него; заодно снять устаревшие «v1.38» описания (follow-up v1.46.0) |

Последовательность A1 → A2 → (A3 ∥ A4 ∥ A5). Гейт интегратора: `node scripts/lint.js`
→ `node scripts/test-safe.js --strict` → `node scripts/validate-registry.js
--horizon 14` → `node scripts/w1-harness/t0-static-gate.js` → `node
scripts/w1-harness/t2-mutations.js` → ручная сверка `pm-load.js route
claude-frontier` и `route chatgpt`. Релиз по процедуре v1.46–v1.48 (клон на C:,
PR, squash, тег, release assets, dist/ на share, sha-сверка).

## 4. Волна B (v1.50.0) — режим исполнения, Template P, chat-правила

### 4.1 Execution mode

Резолвится **после surface и до шаблона** в новой секции `## Execution Mode`
файла `references/agentic.md` (перед `## Single-Agent Default`, agentic.md:172).
`SKILL.md:62` уже грузит `agentic.md` для промптов, которые «edit files, run
commands, browse, transact, delegate, or run asynchronously». Пятая surface не
вводится: `SKILL.md:20` «…list ChatGPT Chat, ChatGPT Work, Codex, and Responses
API as four separate choices.» остаётся дословно (пины `test-contracts.js:475-476`).

Значения: `chat` · `single-agent` · `multi-agent root`. Правило (R-016, owner
`agentic.md`), черновик: «Resolve the execution mode after the surface and before
the template: `chat` when the prompt is delivered to a human-facing conversation
with no tools, files, or delegation; `single-agent` when one loop uses tools or
edits state; `multi-agent root` only when at least two independent bounded
workstreams exist. The mode never consumes a question slot: derive it from the
resolved surface and the requested work, and with `no questions` state `Assumed
execution mode: [mode]` and list the unresolved fork.»

Строка в промпте: `Execution mode: multi-agent root` — первая строка Template P;
для `single-agent` — опционально (только когда пользователь просил
многоагентность, а скилл её отклонил); для `chat` — **никогда** (контрактное
отсутствие, пинится тестом). Снять конфликт с `hosted-text.md:103-105` («Keep
model, runtime depth, execution mode, caching, transport, and tool setup outside
it»): механизм (флаги, beta-заголовки, concurrency, effort) остаётся вне тела;
тело может нести только role contract — один цикл или root команды.

Маппинг surface → mode (таблица в `agentic.md`, по строке-указателю в профилях):
ChatGPT Chat → `chat` (hosted-text.md:111-115); ChatGPT Work → `single-agent`
(deep) / `multi-agent root` (parallel) (:120-124, переиспользует пины
`test-contracts.js:479-480`); Responses API → оба (:139-149); Codex → оба
(coding-agents.md:66-70); Claude Code / Claude frontier → оба
(coding-agents.md:93-97, hosted-text.md:57-59); claude.ai / Claude API text →
`chat` (:20-40); Claude Managed Agents → `multi-agent root` (:82-97).

### 4.2 Template P — Multi-Agent Developer Message

Буква P (занято G–O; `lint.js:335`). Заголовок `## Template P — Multi-Agent
Developer Message` (em-dash обязателен, `test-reachability.js:239`). Место — после
`## Agentic Prompt Fragments` (templates.md:420-623), до Template O (:626). Строка
ToC (`lint.js:294-318`): `| [P — Multi-Agent Developer Message](#template-p--multi-agent-developer-message) | Root/orchestrator developer message for a real multi-agent runtime |`.

Скелет в одном fence, метки-строки (не `##` — вложенные заголовки ломают
`markdownSection()`, `test-contracts.js:341-342`):

```
Execution mode: multi-agent root
Scope: [goal] — ending condition: [the state beyond which you stop and wait for a new scope]
Spawn policy: [one line — when to delegate and when not]
Subagent scope: [what every subagent inherits; changes and stop-work propagate]
Workstream packets: [one per independent stream — see the worker-contract fragment]
Legibility: [messages to other agents and the final answer are read by a human]
Evidence contract: [what each return must cite]
Final synthesis: [the root, and only the root, writes it]
Stop-work: [what halts the whole team, and who may authorize a restart]
```

Указатели (без копий): worker contract (templates.md:466-483), premise
verification (:485-492), #24 evidence-required review (:539-544), #29 HITL gates
(:534-537), Canonical Trust Boundary (agentic.md:62), Single-Agent Default как
предварительный гейт (agentic.md:172-189). ~2,1 КБ + ToC. Маршрутизация: явное
«Template P» в hosted-text.md (Responses Multi-agent, ChatGPT Work, Managed
Agents) и coding-agents.md (Codex, Claude Code) — иначе падает reachability
(`test-reachability.js:248/256`); `pm-load.js template P` заработает сам
(pm-load.js:264-278).

### 4.3 Chat-правила Astra и Fable 5.1 (tag-driven, без имён моделей)

Astra — в `## ChatGPT Chat and Work` (hosted-text.md:111-127); Fable — в
`## Claude (claude.ai and Claude API)` (:20-40). Формулировки через теги записи
(«when the selected record carries `prose_default` …», как уже сделано с
`explicit_length_required` :32-35). Черновики:

- **Prose default.** «Default to clear, concise paragraphs, each developing one
  main idea. Use lists only when the information is genuinely parallel,
  sequential, or easier to compare.»
- **Positive formatting rule.** «Do not write anti-formatting rules. State when
  formatting is appropriate instead: `Use lists and bullet points when asked to,
  or when the content is multifaceted enough that they help with clarity.`»
  (последняя фраза verbatim, Fable prompting page)
- **Anti-slop / anti-mannered.** «Ban the filler explicitly rather than asking
  for "good writing": no `Bottom Line:`, `delve`, `it's worth noting`, no `X, not
  Y` contrastive framing.» Claude-ветка: verbatim «Please remove all mannered
  prose.»
- **Ask only when it changes the result.** «Ask a clarifying question only where
  additional input could materially change the result; otherwise address the
  ambiguous reading and continue.»
- **Implied action.** «Treat `can you…`, `I want to…`, `help me…` as instructions
  to do the work, not as capability questions.»

Внутри скилла строк «hold all findings» / «no bullet points» нет (grep) —
удалять нечего. Рекомендации Fable №4/№10 идут в **репарацию**: Repair у PM-065
(patterns/agentic-execution.md:60-67) — «при переписывании чужого промпта удаляй
унаследованные hold-all-findings / анти-форматирующие строки и заменяй позитивным
правилом» (O4).

### 4.4 Агентные фрагменты (owner → `## Agentic Prompt Fragments`, если не указано иное)

Astra: spawn policy (две verbatim-опции: «Do not spawn subagents unless the user
explicitly asks for subagents, delegation, or parallel agent work.» /
«Use subagents when parallel work would materially improve speed or quality.»);
**R-017** ending condition (verbatim Model Spec: «Every scope must include an
ending condition, beyond which the assistant ceases actions until a new scope is
confirmed.»); **R-018** legibility (verbatim: «Messages that you send to other
agents and your final answer may be read by a human, so ensure they are
legible.»); **R-019** наследование scope + stop-work (перефраз, owner
`agentic.md`); audit skills/AGENTS.md (перефраз, coding-agents.md:49-56);
user > skill precedence — **только указатель** на `SKILL.md:16` (иначе
validate-rules увидит копию); effort floor / Responses API for tools — перефраз в
hosted-text.md:129-137, попадает в `Recommended setup:`.

Fable 5.1: **R-020** «state in the prompt when the tool applies» (owner
hosted-text.md, Claude); batching (verbatim «First privately list what you need
next; then request every item that doesn't depend on another's result in this one
response.»); autonomy opener (verbatim «You are operating autonomously. The user
is not watching in real time and cannot answer questions mid-task» + оговорка
вендора о снижении готовности переспрашивать); last-paragraph check (verbatim);
append-only history — API-side, в `Recommended setup:`; compaction preserve
(перефраз); no unrequested tests и targeted edits (verbatim, coding-agents.md);
effort re-sweep (перефраз, coding-agents.md:121-134). Progress updates — уже есть
(hosted-text.md:62-63, Template M Progress) — указатель.

### 4.5 Гейт

- **Правила** R-016…R-020 (15 → 20; `validate-rules 20/20`). `rules/index.json`
  редактирует только интегратор; агенты возвращают текст + owner. Блоки
  зарезервированы: B1 → R-016/R-019, B2 → R-017/R-018, B3 → R-020.
- **Decision table** — режим **не** становится колонкой: 13 полей моделируют
  вопросно-фолбэчное ядро без агентных признаков; колонка потребовала бы правки
  всех 546 строк при нулевом приросте покрытия. Обязательное: записи в
  `scenario_rows` для каждого нового сценария (test-decision-table.js:198-215).
- **Golden offline** (`tests/golden/scenarios.json` 118 → 124,
  `offline-fixtures.json` 235 → ~250): `multi-agent-root-mode-line`
  (mustMatch `Execution mode: multi-agent root`, `ending condition`, `legible`;
  mustNotMatch `multi_agent\.enabled`, `responses_multi_agent`);
  `chat-prompt-no-mode-line` (mustNotMatch `Execution mode:`, `subagent`,
  `spawn`); `chat-positive-formatting` (mustNotMatch `no bullet`, `hold all
  findings`; mustMatch `when the content is multifaceted`);
  `spawn-policy-line-present`; `tool-applies-when-stated` (mustMatch
  ``Use the `[a-z_]+` tool``; mustNotMatch `tool_choice`);
  `noquestions-assumed-execution-mode` (mustMatch `Assumed execution mode:`).
- **test-contracts.js** — новая функция `executionModeAndMultiAgentTemplateContract()`:
  Template P существует и содержит строку режима и ending condition; `agentic.md`
  содержит три значения и фразу R-016; запрет-список :481 расширен на
  `multi_agent\.enabled|max_concurrent_subagents|spawn_agent`; leak-ассерт
  `!/gpt-6-astra|claude-fable-5-1/i` над skill + profiles + templates.
- **Hook** — новых токенов не нужно; 2 фикстуры в `test-hook.js:50-86`.
- **Reachability / loader / lint** — Template P маршрутизирован из двух профилей;
  кейс в `test-loader.js` по образцу :253-262; ToC-строка.
- **Live-половина** — не запускаем (AGENTS.md). Что проверила бы: модель печатает
  строку режима для root, не печатает в chat, не протаскивает API-ручки.
  Прецедент O7 (CHANGELOG 1.47.0). Первое действие при репорте регрессии.

### 4.6 Байты

| Файл | До | После | Δ |
|---|---|---|---|
| `SKILL.md` тело | 23 763 | 23 850 | +87 |
| `templates.md` | 39 912 | ~43 300 | +3,4 K |
| `hosted-text.md` | 15 032 | ~16 500 | +1,5 K |
| `coding-agents.md` | 14 053 | ~14 750 | +0,7 K |
| `agentic.md` | 13 521 | ~14 350 | +0,8 K |
| `quality-gate.md` | 8 107 | ~8 300 | +0,2 K |
| `rules/index.json` | 5 145 | ~6 400 | +1,3 K |

Единственная правка ядра — в конец `SKILL.md:20` после «four separate choices.»:
`Then resolve the execution mode in `references/agentic.md` before choosing a
template.` (87 B; остаток 150 B; оба регекса :475-476 не растягиваются, вставка
после последнего якоря). Резерв байтов — `SKILL.md:41` про placeholders (~140 B)
после проверки пинов. Per-file бюджет в lint есть только у SKILL.md.

### 4.7 Агенты и гейт

| Агент | Модель | Файлы | Бриф |
|---|---|---|---|
| B1 mode-core | Opus | `agentic.md`, `quality-gate.md` | `## Execution Mode` перед Single-Agent Default; три значения, деривация, `Assumed execution mode:`, таблица surface→mode, propagation scope/stop-work; строка репарации в quality-gate.md:49-52; тексты R-016/R-019 в отчёте |
| B2 template-p | Opus | `templates.md` | ToC + Template P после Agentic Prompt Fragments; метки-строки; 5 новых фрагментов; ни одного model id; тексты R-017/R-018 |
| B3 profiles | Opus | `hosted-text.md`, `coding-agents.md`, `tool-profiles.md`, `patterns/agentic-execution.md` | hosted-text.md:103-105 (механизм vs role contract); mode-строки в 7 секций; chat-правила tag-driven; Codex/Claude Code → Template P, no-unrequested-tests, targeted edits, effort sweep; Repair PM-065; текст R-020 |
| B4 fixtures | Sonnet | `tests/golden/*.json`, `decision-table.json` (только `scenario_rows`), `scripts/test-hook.js` | 6 сценариев, ~15 фикстур, 6 `scenario_rows`, 2 hook-фикстуры — каждый regex матчит строку из готовых файлов B1–B3 |
| B5 integrator | Opus | `SKILL.md`, `rules/index.json`, `scripts/test-contracts.js`, `scripts/test-loader.js`, `docs/sources.md`, `CHANGELOG.md` | 87-байтовая фраза; R-016…R-020; контрактная функция; loader-кейс; источники |

Последовательность: (B1 ∥ B2 ∥ B3) → B4 → B5. Гейт: `lint` → `validate-rules`
(20/20) → `validate-registry` → `test-reachability` (51/51 при новом файле или
50/50) → `test-decision-table` → `test-golden-regex` → `test-contracts` →
`test-safe --strict` → `test-hook`. `run-golden.js` не запускать.

## 5. Риски

| # | Риск | Митигация |
|---|---|---|
| R1 | Astra `.app`/`.codex` записаны `public` при фразе launch-post «limited set of organizations» | решение владельца D5; обоснование — learn.chatgpt.com без ограничивающего предложения; фраза launch-post и «off by default at launch» (админ-переключатель Enterprise, не gating) фиксируются в sources.md; перепроверка 2026-09-20; если страница появится с явным ограничением — откат дефолта patch-релизом |
| R1b | Перезаморозка хэшей `.toml` (A5) | новый evidence-файл v1.49.0, исторический v1.38.0 не редактируется; `test-codex-agents` читает путь из константы — сменить константу, не данные |
| R2 | Multi-agent страница: «available as a beta feature with all GPT-5.6 models» vs Astra-страница | capability-запись beta не меняется и не дефолт (`test-contracts.js:465-469`); Template P и профиль не называют модель; фиксируется в sources.md; при следующем refresh — переснять |
| R3 | ChatGPT Chat-версия ≠ API-версия | три записи `.api/.app/.codex`, claims не переносятся; chat-правила tag-driven на `.app`-записи |
| R4 | Mythos 5.1 отсутствует в таблицах | `sunset_on null`, `account_gated` с цитатой Glasswing, кандидат без маршрута |
| R5 | Пин legacy у Fable 5 | overview подтверждает; запись не трогать |
| R6 | Дрейф learn.chatgpt.com | O2 — обновить Sol/Terra/Luna `.app` в волне A |
| R7 | Регексы `SKILL.md:20`, бюджет 24 000 B | вставка после последнего якоря; ядро правит только B5; остаток 150 B |
| R8 | Позиционные id правил (прецедент R-013) | блоки зарезервированы, `rules/index.json` только у B5 |
| R9 | `validate-rules` ловит непомеченную копию | verbatim-фразы в одном owner; остальное — указатели; user > skill — только указатель на SKILL.md:16 |
| R10 | Live-половина не прогоняется | запись «offline gate only» в CHANGELOG; перечень того, что проверила бы live-половина; первое действие при регрессии |
| R11 | Лимит сессии Opus (429) | узкие брифы, повтор на Sonnet для механических частей |

## 6. Даты

2026-09-16 — preview/beta записи v1.45.1 снова stale; **2026-09-20** — GA-перепроверка
Astra `.app`/`.codex`; 2026-09-24 — shutdown sora-2; 2026-10-15 — retirement
floor Haiku 4.5; **2026-11-05** — окно 60 дней у шести новых записей;
**2027-06-09** — retirement floor Fable 5; **2027-09-01** — retirement floor
Fable 5.1.

## 7. Свидетельства

- research-astra.md / research-fable51.md / audit-skill.md (scratchpad
  `astra-fable/`), отчёты планирующих агентов (transcript tasks
  `af2077d…`, `ac58cca…`).
- Страницы: developers.openai.com/api/docs/models/gpt-6-astra(.md),
  developers.openai.com/api/docs/guides/latest-model, …/guides/responses-multi-agent,
  …/guides/reasoning, openai.com/index/gpt-6-astra (403 → firecrawl),
  learn.chatgpt.com/docs/models, model-spec.openai.com/2026-08-18.html,
  platform.claude.com/docs/en/about-claude/models/overview,
  …/whats-new-fable-5-1, …/prompting-claude-fable-5-1,
  …/release-notes/system-prompts (heading «September 1, 2026»),
  support.claude.com/en/articles/15424964, anthropic.com/claude/fable.
