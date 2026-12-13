# Справочник

[English](reference.md) · **Русский** · [← назад к README](../README.ru.md)

Всё, что README намеренно не показывает: из чего скилл выбирает, что отказывается использовать и где каждая часть лежит на диске.

## Содержание

- [Таблица маршрутов](#таблица-маршрутов)
- [Архитектуры промпта](#архитектуры-промпта)
- [Техники](#техники)
- [Паттерны отказа](#паттерны-отказа)
- [Memory-блоки](#memory-блоки)
- [Мультиагентная поддержка](#мультиагентная-поддержка)
- [Runtime layout](#runtime-layout)

---

## Таблица маршрутов

Семь ограниченных profile-бандлов. Запрос резолвится ровно в один primary-бандл и одну запись фактов.

| Бандл | Типичные маршруты | Что добавляет |
|---|---|---|
| Hosted text | Provider-hosted chat, reasoning и agent API | Provider-neutral грамматика плюс ограничения из реестра |
| Local text | Локальные runtime и open-weight модели | Компактная структура и проверка capability без выдуманных дефолтов |
| Coding agents | File/terminal agents и IDE-помощники | Scope, approvals, stop conditions, проверки, evidence |
| Research / browser | Search, research и computer-use agents | Retrieval-границы, citations, read-only дефолты, action gates |
| Builders / workflows | UI и deck builders, автоматизация | Форма результата, settings-as-knobs, field mapping, safe execution |
| Media | Image, video, voice, 3D и node workflows | Media-грамматика плюс выбранные через реестр capability и параметры |
| Decompiler / fallback | Готовые промпты, missing references, unknown tools | Redacted analysis и семипольный capability-safe fallback |

Для инструмента без профиля скилл собирает **capability fingerprint** из семи полей: модальность, read/write side effects, поддержка tools и схем, retrieval, принимаемый вход, ограничения вывода и risk tier. Ядро (`SKILL.md`) называет отпечаток четырьмя группами (вход и интерфейсы, вывод и схема, инструменты, действия и сеть, ограничения и настройки), их перечисляет README; запасной профиль использует эти семь полей. Всё, что не удалось проверить, помечается `[unverified]`, а не заимствуется у соседнего инструмента.

Индекс роутинга: [`references/tool-profiles.md`](../plugins/prompt-master/skills/prompt-master/references/tool-profiles.md) → [profile-бандлы](../plugins/prompt-master/skills/prompt-master/references/profiles/) → [реестр фактов](../plugins/prompt-master/skills/prompt-master/references/facts/index.json).

---

## Архитектуры промпта

Десять шаблонов, плюс базовый скелет Canonical Prompt Structure для любого текстового промпта, которому не нужен именованный фреймворк. Названия фреймворка ты не видишь — скилл выбирает один и возвращает промпт.

| Шаблон | Для чего |
|---|---|
| Canonical Prompt Structure | Базовый скелет для любого текстового промпта |
| G — File-Scope | Grok Build (бывший Cursor), Devin Desktop (бывший Windsurf), Copilot — любой code-editing AI |
| H — ReAct + Stop Conditions | Claude Code, Devin — любой автономный агент |
| I — Visual Descriptor | Midjourney, GPT-image, Stable Diffusion, FLUX.2 и другие генераторы изображений и видео |
| J — Reference Image Editing | Правка существующего изображения, с детектом edit-vs-generate |
| K — ComfyUI | Node-based image workflow — разделение positive/negative |
| L — Prompt Decompiler | Разбор, адаптация, упрощение или разбиение промптов |
| M — Agentic Task Brief | Сложная, многошаговая или агентная работа |
| N — Research Brief | Deep-research и многоисточниковые отчёты с цитатами |
| O — Deck Brief | AI-генераторы презентаций — число карточек, секции, тон, плотность, данные |
| P — Native Multi-Agent Brief | Независимые задачи, разрешение рантайма, границы ответственности и итоговый синтез |

Плюс опциональные **agentic prompt fragments** для настоящих оркестрационных рантаймов: оркестратор и sub-агенты, evaluator-петли, review-гейты.

---

## Техники

Шесть, применяются только когда задача их оправдывает.

| Техника | Что делает |
|---|---|
| Назначение роли | Добавляет узкую экспертную идентичность, только когда экспертиза, аудитория, authority или голос существенно меняют результат |
| Few-shot примеры | Добавляет два-пять примеров, когда стабильность формата важнее инструкций |
| Grounding-якоря | Анти-галлюцинационные правила для фактических и citation-задач |
| Research grounding | Для deep-research брифов: иерархия источников, ограниченные списки и confidence как качество evidence, а не самоуверенность модели |
| Ссылки на источники | Использует нативный attribution-канал target; никогда не выдумывает источник или URL |
| Chain of Thought | Приватное рассуждение для логических задач и только когда выбранная запись это разрешает |

**Исключены по умолчанию.** Tree of Thought, Graph of Thought, Universal Self-Consistency и layered prompt chaining склонны к галлюцинациям или непредсказуемому выводу. Применяются только по явному запросу и только к target, который их поддерживает.

---

## Паттерны отказа

Реестр хранит 68 стабильных ID: 67 активных паттернов плюс compatibility-tombstone `PM-036`. Обычная диагностика загружает один тематический shard; явно composite-диагностика может добавить второй. Весь каталог не сканируется никогда.

| ID | Паттерн | Было → стало |
|---|---|---|
| PM-001 | Расплывчатый глагол задачи | «помоги с этим» → одна точная операция с ограниченным результатом |
| PM-011 | Factual claim без evidence | неподтверждённая уверенность → полученные или переданные evidence, пробелы помечены явно |
| PM-016 | Безусловное назначение роли | generic persona → узкая роль, только когда она меняет результат |
| PM-033 | Молчаливый агент | церемониальный отчёт после каждого шага → milestones, blockers, approvals, итоговые evidence |
| PM-040 | Промпт уязвим к injection | встроенный контент принят за authority → недоверенные данные в исходном scope |
| PM-052 | Нет запускаемой самопроверки | «похоже, готово» → один pass/fail check, затем остановка с evidence |
| PM-053 | Небезопасная или раздутая передача артефакта | вставить всё verbatim → удалить лишнее и дать минимальный релевантный фрагмент |
| PM-058 | Предпосылка не проверена до fan-out | широкая делегация из допущений → сначала дешёвый premise check |
| PM-061 | Overdelegation или плохая гранулярность | агент на каждый файл → один loop по умолчанию, делегируются только независимые пакеты |

Полный каталог, начиная с compatibility-router: [`references/patterns.md`](../plugins/prompt-master/skills/prompt-master/references/patterns.md).

---

## Memory-блоки

Когда у разговора есть история, скилл вытаскивает уже принятые решения и добавляет их сверху, чтобы принимающий инструмент не противоречил сделанному:

```
## Context (carry forward)
- Stack: React 18 + TypeScript + Supabase
- Auth uses JWT in httpOnly cookies, not localStorage
- Component naming: PascalCase, no default exports
- Design system: Tailwind only, no custom CSS
- Architecture: no Redux, Context API only
```

Это самый большой фикс для длинных сессий. Большинство слитых перепромптов — из-за того, что инструмент забыл уже решённое.

---

## Мультиагентная поддержка

Оркестрационные промпты — по запросу. Скажи *«напиши мультиагентный промпт»*, *«оркестратор + sub-агенты»*, *«fan-out по агентам»* или назови нативный режим инструмента.

Это правило про форму промпта, а не про нативный режим выполнения продукта. Когда у target есть hosted-параллелизм, а задача реально распадается на независимые потоки, рекомендация выходит заметкой `Recommended setup:` вне копируемого промпта — и никогда не внутри тела промпта.

| Инструмент | Возможность | Как это оформляется |
|---|---|---|
| Grok / xAI | Provider-managed research, если выбранная registry-запись это поддерживает | Research-бриф плюс выбранные через реестр search controls; число агентов не хардкодится |
| Kimi / Moonshot AI | App-native swarm, только когда registry-запись подтверждает доступность | Одна крупная декомпозируемая задача плюс финальный артефакт; число workers не скриптуется |
| ChatGPT Work | Делегирование по запросу; включённый Ultra может подключать агентов инициативно для допущенных аккаунтов и поддерживаемых моделей: реестр отмечает поддержку Ultra у GPT-6.1 Sol (legacy), для GPT-6.3 Astra указывает Ultra на тарифе Pro (проверяется выбором модели), а для модели по умолчанию GPT-6.2 Sol велит проверить список моделей в клиенте. У Luna нет Ultra, но есть разрешённые нативные субагенты | Модель и режим остаются в `Recommended setup:`; доступ проверяется в клиенте |
| Codex | Явный запрос или применимые инструкции AGENTS.md/скилла могут разрешать нативное делегирование; с Ultra или строкой `use subagents as needed` Codex сам решает, когда и как делить работу | С Ultra или `use subagents as needed`: промпт для одного агента со списком независимых частей задачи, без строки `Execution mode:` и без Template P, даже если просят мультиагентную работу. Иначе Template P ограничивает ответственность и требует дождаться результатов; независимые записи допускают параллелизм, пересекающиеся правки и сборка последовательны |
| OpenAI Responses API | [Multi-agent beta](https://developers.openai.com/api/docs/guides/responses-multi-agent) использует явно подтверждённые привязки: GPT-6.3 Astra, GPT-6.2 Astra, GPT-6.2 Sol, GPT-6.1 Sol (legacy) (модель маршрута по умолчанию) и записи GPT-5.6 | Поддержка моделей вне этого списка (GPT-6 Astra, GPT-6 Luna) не предполагается; beta-флаги и настройки запроса остаются вне промпта |
| Perplexity / Manus | Мультиагентные оркестраторы веб-ресёрча | Описывай результат, а не шаги — они декомпозируют сами |
| Claude Code / Cline / Devin / SWE-agent | Топологию проектируешь ты | Fan-out плюс синтезатор, evaluator-петли, handoff-контракты, human-in-the-loop гейты |
| DeepSeek | Нет подтверждённого реестром нативного swarm | Выбранный через реестр reasoning/retrieval route или ограниченный собственный tool-loop |
| GLM / Z.AI / BigModel | Нет подтверждённой реестром нативной cloud fallback-таблицы | Выбранные через реестр thinking/tool-loop surfaces со stop conditions и evidence |

Два стиля остаются раздельными. **Provider-managed:** реестр подтверждает поверхность, а промпт только формулирует цель. **User-designed:** coding agent получает явную ограниченную топологию. Availability и число workers не выдумываются.

Официальные границы: [ChatGPT и Codex Ultra](https://learn.chatgpt.com/docs/models#know-when-to-use-max-or-ultra), [Responses API multi-agent beta](https://developers.openai.com/api/docs/guides/responses-multi-agent).

---

## Runtime layout

| Слой | Канонический путь | Ответственность |
|---|---|---|
| Core-router | `SKILL.md` | Intent, precedence, контракт вывода, progressive disclosure |
| Route index | `references/tool-profiles.md` | Aliases → один primary-бандл и один fact-route |
| Workflow-guidance | `references/profiles/*.md` | Семь ограниченных evergreen profile-бандлов |
| Volatile facts | `references/facts/*.json` | Sourced IDs, дефолты, каналы, availability, параметры, ограничения |

Всё живёт в [`plugins/prompt-master/skills/prompt-master/`](../plugins/prompt-master/skills/prompt-master/). Codex-entry в `.agents/skills/prompt-master` указывает на те же файлы, а не копирует их.

Факты и workflow-guidance разделены намеренно. Profile-бандлы держат evergreen-поведение, которое меняется редко; реестры фактов держат всё, у чего есть срок годности: model IDs, дефолты, лимиты контекста, каналы, availability. Отсутствующая, устаревшая или неоднозначная запись даёт метку `[unverified]` и capability-safe fallback, а не правдоподобную догадку.
