# Исследование: Claude Opus 5 + правила context engineering → план изменений prompt-master-za

**Дата:** 2026-08-04 · **Тип:** research-only (репозиторий не изменялся, кроме этого файла) · **Аномалии:** внедрённых директив в загруженном контенте не обнаружено; спорные утверждения из HN помечены как community.

---

## 1. Executive summary

1. Opus 5 (`claude-opus-5`, релиз 2026-07-24) вышел уже после последней верификации реестра (2026-07-08) — записи для него в `anthropic.json` нет, а маршруты `claude` / `anthropic` / `claude-code` до сих пор дефолтятся на `claude-opus-4-8`, который в официальной таблице моделей уже перемещён в раздел Legacy.
2. Пять поведенческих дельт против Opus 4.8 требуют правок в prompt-master: длиннее ответы, больше нарратива в агентных сессиях, длиннее письменные артефакты, самопроверка «из коробки» и более охотная делегация сабагентам.
3. Главный конфликт: официальная рекомендация **удалять** из промптов инструкции вида «добавь финальный шаг верификации» / «используй сабагента для проверки» / «перепроверь ответ» — а именно такие формулировки живут в PM-052, профиле Claude Code и (что важнее) в собственной Recency Zone `SKILL.md`.
4. `effort` больше **не** управляет длиной видимого ответа — длину надо задавать промптом; это ломает неявное допущение «поставь low effort → получишь короче».
5. Breaking change API: `thinking: {"type":"disabled"}` при effort `xhigh`/`max` даёт 400; thinking включён по умолчанию.
6. Новая полная лестница усилий `low|medium|high|xhigh|max`, дефолт `high`; рекомендация для Opus 5 — **начинать с `high`**, а не с `xhigh` (как для 4.7/4.8).
7. Правила context engineering не «новые», а уплотнились: attention budget / context rot → три первичных механизма (compaction, tool-result clearing, memory) + прогрессивная загрузка инструментов и контекста.
8. Отдельно: официальный блог claude.com прямо рекомендует **сокращать** системные промпты для поколения Claude 5 (−80 % без потери качества) и переносить верификацию в отдельные скиллы — это прямо релевантно объёму `SKILL.md`.
9. Схема реестра (`facts/schema.json`) закрытыми enum'ами не даёт записать часть новых фактов (минимум кэша 512 токенов, поддержка task budgets, «не добавлять верификацию») — нужна либо правка схемы, либо трактовка через существующий тег `outcome_first`.
10. Предлагается 15 изменений в 11 файлах; 3 из них — P0 (реестр + маршрутизация), остальные — P1/P2.

---

## 2. Дельты промптинга Opus 5

Источник по умолчанию для всего раздела: [Prompting Claude Opus 5](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5) (дата обновления на странице не указана; открыто 2026-08-04). Дополнительные источники указаны отдельно.

### 2.1 Многословность видимого ответа

**Изменение vs 4.8:** дефолтные пользовательские ответы Opus 5 длиннее, чем у предыдущих Opus. Ключевое: `effort` управляет **объёмом размышления, а не длиной видимого текста** — снижение effort надёжно не укорачивает ответ.

**Рекомендованный паттерн** (точный сниппет из доки):

```text
Keep responses focused, brief, and concise. Keep disclaimers and caveats short, and spend most of the response on the main answer. When asked to explain something, give a high-level summary unless an in-depth explanation is specifically requested.
```

Для длинного системного промпта — продублировать напоминание ближе к концу:

```text
<tone_preference>
Keep outputs reasonably concise.
</tone_preference>
```

**Подтверждение:** [Prompting best practices → Communication style and verbosity](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices) — «Claude Opus 5 is an exception on verbosity»; [Effort](https://platform.claude.com/docs/en/build-with-claude/effort) — «Effort controls thinking volume, not visible response length».

### 2.2 Нарратив прогресса в агентных сессиях

**Изменение:** Opus 5 охотно комментирует свои действия, объём сообщения за шаг в агентных сессиях больше, чем у предыдущих моделей.

**Паттерн (снижение нарратива):**

```text
Before your first tool call, say in one sentence what you're about to do. While working, give a brief update only when you find something important or change direction. When you finish, lead with the outcome: your first sentence should answer "what happened" or "what did you find," with supporting detail after it for readers who want it.
```

Дока отдельно отмечает: положительные примеры желаемого стиля работают лучше, чем запреты («не делай X»).

### 2.3 Длина письменных артефактов

**Изменение:** файлы, которые модель пишет на диск (отчёты, Markdown, саммари), часто длиннее, чем у предыдущих моделей. Это отдельная ось от разговорной многословности.

**Паттерн:**

```text
Match the length of written documents to what the task needs: cover the substance, but do not pad with filler sections, redundant summaries, or boilerplate.
```

### 2.4 Границы задачи и избыточная верификация

**Изменение (наиболее значимое для репозитория):** Opus 5 проверяет собственную работу без указаний. Прямая цитата-инструкция доки: если промпт содержит явные указания на верификацию («include a final verification step for any non-trivial task», «use a subagent to verify») — **удалить их**; они вызывают over-verification, а их удаление снижает расход токенов без потери качества. То же относится к «legacy harness scaffolding that adds separate verification steps».

Второе изменение: Opus 5 может **расширять область задачи**, добавляя незапрошенные шаги.

**Паттерн (фиксация scope):**

```text
Deliver what was asked, at the scope intended. Make routine judgment calls yourself, and check in only when different readings of the request would lead to materially different work. If the request seems mistaken or a better approach exists, say so in a sentence and continue with the task as asked rather than quietly narrowing, widening, or transforming it. Finish the whole task, and stop short of actions that are clearly beyond what was asked.
```

**Подтверждение:** [What's new in Claude Opus 5](https://platform.claude.com/docs/en/about-claude/models/whats-new-opus-5) → «remove verification instructions carried over from earlier models … they cause over-verification»; [Migration guide](https://platform.claude.com/docs/en/about-claude/models/migration-guide) → чек-лист миграции содержит пункт «Remove verification and self-check instructions from prompts».

### 2.5 Спавн сабагентов

**Изменение:** делегирует охотнее предыдущих моделей; делегирование окупается на действительно независимых крупных треках и удорожает работу на мелких задачах. При этом координация команд сабагентов у Opus 5 сильная (writer-verifier паттерны, мало взаимной перезаписи).

**Паттерн (демпфирование):**

```text
Delegate to a subagent only for large tasks that are genuinely independent and parallelizable, such as a wide multi-file investigation. Do not delegate work you can finish yourself in a handful of tool calls, and do not use subagents to verify or double-check your own work. If one subagent can complete the task, use one rather than several, and keep spawn counts low.
```

Альтернатива промпту — детерминированный потолок на число агентов в харнессе.

### 2.6 Самокоррекция и её проговаривание

**Изменение:** ловит и чинит свои ошибки без подсказок → инструкции «double-check your answer», «re-verify before responding» **избыточны** и дорожают ответ. Отдельно: модель чаще предыдущих проговаривает исправления собственных ранних утверждений.

**Паттерн:**

```text
Only correct an earlier statement when the error would change the user's code, conclusions, or decisions. State corrections plainly and briefly, then continue the task. For slips that change nothing for the user, make the fix and move on without noting it.
```

### 2.7 Effort vs thinking

| Факт | Значение | Источник |
|---|---|---|
| Лестница усилий | `low`, `medium`, `high`, `xhigh`, `max` | [Effort](https://platform.claude.com/docs/en/build-with-claude/effort) |
| Дефолт | `high` (Claude API и Claude Code) | [Models overview](https://platform.claude.com/docs/en/about-claude/models/overview) |
| Рекомендация для Opus 5 | Начинать с дефолтного `high`; вверх до `xhigh` для тяжёлого кодинга/агентики, до `max` — когда задача оправдывает неограниченный расход; `low`/`medium` использовать **щедро** как основной рычаг стоимости и латентности | [Effort](https://platform.claude.com/docs/en/build-with-claude/effort) |
| Отличие от 4.7/4.8 | Для 4.7/4.8 рекомендация была «Start with `xhigh` for coding and agentic use cases»; для Opus 5 — стартовать с `high` и прогнать свежий effort-sweep, а не переносить настройки со старой модели | там же |
| Thinking | Включён по умолчанию; `thinking: {"type":"adaptive"}` эквивалентен дефолту | [What's new](https://platform.claude.com/docs/en/about-claude/models/whats-new-opus-5) |
| **Breaking change** | `thinking: {"type":"disabled"}` принимается **только** при effort `high` и ниже; с `xhigh`/`max` → HTTP 400, проверка на каждом запросе | [What's new](https://platform.claude.com/docs/en/about-claude/models/whats-new-opus-5), [Migration guide](https://platform.claude.com/docs/en/about-claude/models/migration-guide) |
| `budget_tokens` | На Claude 4.7 и позже возвращает 400 — фиксированный бюджет размышления запрещён | [Prompting best practices](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices) |
| `max_tokens` при `xhigh`/`max` | Ставить большой (старт от 64k) | [Effort](https://platform.claude.com/docs/en/build-with-claude/effort) |
| Task budgets | Beta, заголовок `task-budgets-2026-03-13`, минимум 20 000 токенов, **advisory, не hard cap**; не поддерживается на Claude Code и Cowork | [Task budgets](https://platform.claude.com/docs/en/build-with-claude/task-budgets) |

Предупреждение из доки task budgets, полезное для наших паттернов стоимости: слишком маленький бюджет вызывает refusal-подобное поведение — модель может отказаться начинать работу или агрессивно урезать scope.

### 2.8 Артефакты при выключенном thinking

Два наблюдаемых артефакта, оба — только при `thinking: disabled`:

1. **Tool call как текст.** Модель иногда пишет вызов инструмента в пользовательский текст вместо структурированного блока `tool_use`. Ход завершается нормально, вызов не исполняется, а в агентном цикле «утёкший» текст остаётся в истории и влияет на последующие ходы. Чаще всего — на tool-heavy нагрузках вроде поиска.
2. **Внутренние XML-теги в выводе.** Может выдать `<thinking>` или другие внутренние теги. Если в системном промпте есть правило «не думай / не рассуждай» — **его надо убрать**, оно увеличивает утечку тегов.

**Первичная митигация — не выключать thinking**, а управлять стоимостью через понижение effort: «for most tasks, thinking enabled at `low` effort performs better than thinking disabled at similar cost».

Комбинированный сниппет для интеграций, которым выключенный thinking обязателен:

```text
When you use a tool, you may say a brief sentence first. If no tool can express what the user asked for, say so instead of guessing. Do not include internal or system XML tags in your response.
```

Отдельно: инструкции, называющие теги по имени, работают **хуже** общей формулировки.

### 2.9 Vision

Сильные результаты на графиках, документах, диаграммах, а также на визуальном воспроизведении UI/фронтенда. Прямая рекомендация: **перепроверить промпт-сайд обходные приёмы для vision, настроенные под прежние модели, — они могут быть больше не нужны.** Производительность максимальна, когда у модели есть инструменты для итеративного анализа, кропа и визуальной проверки; tool use здесь — более экономичный рычаг, чем thinking. ([Опубликованный рецепт crop-tool](https://platform.claude.com/cookbook/multimodal-crop-tool) — из Prompting best practices.)

### 2.10 Контекст 1M и связанные факты

| Факт | Значение | Источник |
|---|---|---|
| Контекстное окно | 1M токенов — **и дефолт, и максимум**; меньшего варианта нет; beta-заголовок не нужен, биллинг по стандартной цене | [Context windows](https://platform.claude.com/docs/en/build-with-claude/context-windows), [What's new](https://platform.claude.com/docs/en/about-claude/models/whats-new-opus-5) |
| Max output | 128k токенов (до 300k на Batch API с заголовком `output-300k-2026-03-24`) | [Models overview](https://platform.claude.com/docs/en/about-claude/models/overview) |
| Качество по окну | Instruction following, tool calling и рассуждение остаются согласованными на всей длине окна | [Prompting Claude Opus 5](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5) |
| **Context awareness** | Opus 5 её **не получает** — инжектируемые теги `<budget:token_budget>` / `<system_warning>` идут только Sonnet 5 / Sonnet 4.6 / Sonnet 4.5 / Haiku 4.5. Для Opus 4.7+ явный бюджет задаётся через task budgets (beta) | [Context windows → Context awareness](https://platform.claude.com/docs/en/build-with-claude/context-windows) |
| Thinking-блоки | На Opus 4.5+ API **сохраняет** предыдущие thinking-блоки по умолчанию, и они считаются во входных токенах | там же |
| Изображения/PDF | До 600 изображений или страниц PDF на запрос (для моделей с окном 1M) | там же |

### 2.11 Прочие релевантные дельты

- **Code review:** высокая точность и полнота, качество держится и на низком effort. Прямое предупреждение: формулировки вида «only report high-severity issues» или «be conservative» **исполняются буквально** и снижают отдачу — надо просить отчитаться обо всём и фильтровать отдельным проходом.
- **Полнота выполнения:** завершает задачи целиком, не оставляя заглушек и placeholder'ов; работает лучше всего, когда получает **полную спецификацию задачи сразу** и его оставляют работать.
- **Минимум кэшируемого промпта:** 512 токенов (было 1024 на Opus 4.8).
- **Mid-conversation tool changes (beta):** заголовок `mid-conversation-tool-changes-2026-07-01` — можно добавлять/удалять инструменты между ходами, не теряя prompt cache.
- **Fallbacks `"default"` (beta):** заголовок `server-side-fallback-2026-07-01`; Opus 5 поставляется с классификаторами кибербезопасности, миграционный чек-лист требует обрабатывать `stop_reason: "refusal"`.

### 2.12 Вторичные наблюдения (community, не подтверждено официально)

- HN-тред «Claude Code has a hardcoded instruction telling Opus 5 not to use subagents» (≈2026-07-26 [uncertain] — HN отдаёт относительную дату): исходное утверждение **опровергается** в комментариях (двое сообщают, что Opus 5 сам поднимал сабагентов на первых же задачах). Итог: `[uncertain]`, не использовать как факт. [Ссылка](https://news.ycombinator.com/item?id=49056022)
- HN-тред по блогу claude.com о context engineering (≈2026-07-26 [uncertain], 463 очка / 405 комментариев): практики жалуются на узнаваемые речевые обороты и на склонность модели проговаривать «объясню, почему я ошибся» — это **согласуется** с официальной дельтой 2.6 (нарратив самокоррекции). [Ссылка](https://news.ycombinator.com/item?id=49051361)
- Практика по сабагентам: сабагенты дают «намного более многословный» результат (два агента → 6–8 крупных markdown-документов), и добавление ролевого описания в основной промпт оказывается почти столь же эффективным. `[uncertain]`, но согласуется с 2.3 + 2.5.

---

## 3. Правила context engineering (актуальные)

### 3.1 Attention budget и context rot

- Контекст — **конечный ресурс с убывающей отдачей**: у моделей ограниченный «бюджет внимания», каждый новый токен его расходует. Деградация точности при росте окна называется **context rot** и объясняется, среди прочего, n² попарными связями токенов в трансформере и распределением обучающих данных в пользу коротких последовательностей. — [Effective context engineering for AI agents](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents), 2025-09-29.
- Официальная доковая формулировка: «more context isn't automatically better … As token count grows, accuracy and recall degrade, a phenomenon known as *context rot*. This makes curating what's in context just as important as how much space is available.» — [Context windows](https://platform.claude.com/docs/en/build-with-claude/context-windows).
- Руководящий принцип: **найти наименьший набор высокосигнальных токенов**, максимизирующий вероятность нужного исхода.

### 3.2 «Правильная высота» системного промпта

Между двумя крайностями — жёстко зашитой сложной логикой (хрупкость, стоимость поддержки) и слишком общими указаниями (нет конкретного сигнала, ложное допущение об общем контексте). Целевое состояние: «specific enough to guide behavior effectively, yet flexible enough to provide the model with strong heuristics». Структурировать секциями через XML-теги или Markdown-заголовки (`<background_information>`, `<instructions>`, `## Tool guidance`, `## Output description`). — тот же источник.

### 3.3 Сокращение промпта под поколение Claude 5

[The new rules of context engineering for Claude 5 generation models](https://www.claude.com/blog/the-new-rules-of-context-engineering-for-claude-5-generation-models) (2026-07-24):

1. **«Unhobbling»** — снимать чрезмерно конкретные правила, конфликтующие с намерением пользователя; системный промпт под Opus 5 и Fable 5 сокращён **на 80 % без потери качества**.
2. **Суждение вместо правил.** Было: «Default to writing no comments. Never write multi-paragraph docstrings». Стало: «Write code that reads like the surrounding code: match its comment density».
3. **Дизайн интерфейса инструмента вместо примеров использования** — выразительные параметры схемы (перечисления подсказывают намерение) сильнее, чем блок примеров в промпте.
4. **Прогрессивное раскрытие** — грузить контекст в момент нужды: выносить верификацию и code review в отдельные скиллы, использовать deferred loading для инструментов, организовывать `CLAUDE.md` деревом, загружаемым по мере надобности.
5. **Не дублировать инструкции** между системным промптом и описаниями инструментов — оставлять их только в описаниях инструментов.
6. **Rich references вместо простых спецификаций** — ссылаться на HTML-артефакты, код, тест-сьюты и рубрики, а не на plain-markdown спеки.

### 3.4 Три первичных механизма управления контекстом

Источник: [Context engineering: memory, compaction, and tool clearing](https://platform.claude.com/cookbook/tool-use-context-engineering-context-engineering-tools) (Claude Cookbook, 2026-03-20).

| Механизм | Идентификатор / заголовок | Что решает | Триггер по умолчанию | Стоимость | Потери |
|---|---|---|---|---|---|
| Compaction | `compact_20260112`, beta `compact-2026-01-12` | Рост диалога, рассуждений и истории решений | 150k токенов (минимум 50k) | Inference (модель суммирует) | Сохраняет решения и высокоуровневые факты; теряет частности и дословность |
| Tool-result clearing | `clear_tool_uses_20250919`, beta `context-management-2025-06-27` | Пере-загружаемые результаты инструментов (чтения файлов, ответы API) | 100k токенов; `keep` = 3 последних | Нет (механическая правка), но инвалидирует кэш-префикс | Формально без потерь — контент перезапрашивается |
| Memory | `memory_20250818` (не beta) | Персистентность между сессиями | Управляется моделью | Нет (клиентское хранилище) | Нет |

**Диагностическая рамка «чем именно забито окно»:** файлы/API/поиск → clearing; диалог и рассуждения → compaction; работа охватывает несколько сессий → memory; смешанный случай → всё три сразу, с `exclude_tools: ["memory"]`, чтобы clearing не стирал записи памяти.

Замеренный эффект в кейсе из cookbook (корпус ~329k токенов, окно 1M): baseline 335k пик и попадание в context rot → clearing 173k пик; compaction 169k пик; memory сокращает начальный ресёрч второй сессии на ~60 %.

Ключевая практическая заметка: **clearing — самый дешёвый примитив** (без inference), compaction — самый универсальный (качество зависит от кастомных `instructions`), memory — единственный кросс-сессионный.

Для серверной компакции есть отдельная документированная опция: [server-side compaction](https://platform.claude.com/docs/en/build-with-claude/compaction) — beta для Claude 4.6+ ([Context windows](https://platform.claude.com/docs/en/build-with-claude/context-windows)).

### 3.5 Бюджет схем инструментов

[Manage tool context](https://platform.claude.com/docs/en/agents-and-tools/tool-use/manage-tool-context):

- Определения инструментов и накопленные `tool_result` едят окно; четыре разных рычага на разных стадиях: **tool search** (определения грузятся по требованию), **programmatic tool calling** (цепочка вызовов схлопывается в один скрипт в песочнице, промежуточные результаты не попадают в историю), **prompt caching** (не уменьшает токены, уменьшает цену), **context editing** (вычищает устаревшие `tool_result`).
- Численный порог: **tool search имеет смысл, когда набор перевалил примерно за 20 инструментов**.
- Порядок внедрения для высоконагруженного агента: prompt caching на определениях с первого дня (наценка на запись кэша 25 %, окупается со второго попадания) → tool search после ~20 инструментов → context editing, когда отдельные диалоги становятся длинными → programmatic tool calling при повторяющихся цепочках мелких вызовов.
- Из engineering-блога: раздутый набор инструментов создаёт неоднозначные точки решения; если инженер не может однозначно сказать, какой инструмент применим в ситуации, агент тем более не сможет.

### 3.6 Retrieval «точно в срок» vs предзагрузка

- **Just-in-time:** агент держит лёгкие идентификаторы (пути, запросы, ссылки) и подгружает данные в рантайме; метаданные (имя файла, размер, timestamp) сами по себе несут сигнал. Плюсы — прогрессивное раскрытие и экономия рабочей памяти; минус — рантайм-разведка медленнее предвычисленного поиска.
- **Гибрид:** часть ключевых данных загружается заранее ради скорости, остальное исследуется автономно; оптимум зависит от задачи.
- **Примеры вместо перечня правил:** курировать разнообразные канонические примеры («картинки, стоящие тысячи слов»), а не запихивать в промпт крайние случаи.
- **Sub-agent architectures:** специализированные сабагенты работают с чистым окном, могут потратить десятки тысяч токенов на исследование и возвращают сжатую сводку на 1000–2000 токенов; координатор занимается высокоуровневым планированием. — [Effective context engineering](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents).
- Выбор по типу задачи: compaction — для длинных диалогов; note-taking — для итеративной разработки с чёткими вехами; сабагенты — для сложного исследования с выигрышем от параллелизма.

### 3.7 Многооконные рабочие процессы

Из [Prompting best practices → Agentic systems](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices):

- Разный промпт для **первого** окна (поставить каркас: тесты, скрипты запуска) и последующих (итерации по todo-списку).
- Структурированное состояние (`tests.json`) — в JSON; заметки о прогрессе — свободным текстом; git — как журнал и точки восстановления.
- «Starting fresh versus compacting»: при очистке окна часто **лучше начать новое окно, а не компактить**, — актуальные модели очень хорошо восстанавливают состояние из файловой системы. Быть предписывающим в стартовых указаниях («Call pwd…», «Review progress.txt, tests.json, and the git logs»).
- Указание для харнессов с автокомпакцией — сообщить модели об этом явно, иначе она будет сворачивать работу при приближении к лимиту.

---

## 4. Черновик записи реестра (не записывать в реестр)

Черновик, соответствующий структуре `references/facts/schema.json` (`$defs.record`). **Проверено вручную:** `id` соответствует паттерну трёх kebab-сегментов; `vendor` ∈ enum; `surface`/`channel`/`availability.status` ∈ enum; `routing_default_for` пуст (maxItems 0); все `recommended_for` и `prompting_constraints` — из enum; все `claim.key` — из `claim_key` enum; все `source.url` начинаются с `https://`; все `source.supports` соответствуют regex.

```json
{
  "id": "anthropic.claude-opus-5.api",
  "vendor": "anthropic",
  "model_id": "claude-opus-5",
  "surface": "api",
  "channel": "production",
  "availability": {
    "status": "public",
    "scope": ["api"],
    "regions": ["global"],
    "sunset_on": null
  },
  "recommended_for": ["frontier", "general", "coding", "agentic", "long_context", "multimodal"],
  "routing_default_for": [],
  "prompting_constraints": [
    "no_cot",
    "adaptive_thinking",
    "fixed_thinking_budget_forbidden",
    "outcome_first"
  ],
  "claims": [
    { "key": "version_released_on", "value": "2026-07-24" },
    { "key": "context_window_tokens", "value": 1000000 },
    { "key": "max_output_tokens", "value": 128000 },
    { "key": "modalities", "value": ["text-in", "image-in", "text-out"] },
    { "key": "knowledge_cutoff", "value": "2026-05" },
    { "key": "thinking_mode", "value": "adaptive thinking on by default; thinking:{type:disabled} accepted only at effort high or below, otherwise HTTP 400" },
    { "key": "effort_levels", "value": ["low", "medium", "high", "xhigh", "max"] },
    { "key": "default_reasoning_effort", "value": "high" },
    { "key": "refusal_stop_reasons", "value": ["refusal"] },
    { "key": "beta_header", "value": [
      "mid-conversation-tool-changes-2026-07-01",
      "server-side-fallback-2026-07-01",
      "task-budgets-2026-03-13",
      "output-300k-2026-03-24"
    ] },
    { "key": "pricing_snapshot", "value": {
      "as_of": "2026-07-24",
      "input_per_mtok_usd": 5,
      "output_per_mtok_usd": 25,
      "fast_mode_input_per_mtok_usd": 10,
      "fast_mode_output_per_mtok_usd": 50
    } },
    { "key": "platforms_supported", "value": ["Claude API", "Amazon Bedrock", "Google Cloud", "Microsoft Foundry"] },
    { "key": "platforms_unsupported", "value": [
      "fast mode on Amazon Bedrock",
      "fast mode on Google Cloud",
      "fast mode on Microsoft Foundry"
    ] },
    { "key": "builtin_tools", "value": {
      "task_budgets": "beta via task-budgets-2026-03-13; advisory not enforced; minimum total 20000 tokens; unsupported on Claude Code and Cowork",
      "context_awareness": "not injected on Opus 4.7 and later Opus models — no <budget:token_budget> or <system_warning> tags"
    } }
  ],
  "last_verified": "2026-08-04",
  "source": [
    {
      "url": "https://platform.claude.com/docs/en/about-claude/models/whats-new-opus-5",
      "kind": "official_docs",
      "supports": ["model_id", "channel", "availability", "claims.context_window_tokens", "claims.max_output_tokens", "claims.thinking_mode", "claims.effort_levels", "claims.pricing_snapshot", "claims.beta_header", "claims.platforms_supported", "claims.platforms_unsupported"]
    },
    {
      "url": "https://platform.claude.com/docs/en/about-claude/models/overview",
      "kind": "official_docs",
      "supports": ["model_id", "recommended_for", "claims.context_window_tokens", "claims.max_output_tokens", "claims.knowledge_cutoff", "claims.modalities", "claims.default_reasoning_effort", "claims.pricing_snapshot", "claims.beta_header"]
    },
    {
      "url": "https://platform.claude.com/docs/en/build-with-claude/effort",
      "kind": "official_docs",
      "supports": ["prompting_constraints", "claims.effort_levels", "claims.default_reasoning_effort", "claims.thinking_mode"]
    },
    {
      "url": "https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5",
      "kind": "official_docs",
      "supports": ["recommended_for", "prompting_constraints", "claims.thinking_mode", "claims.context_window_tokens"]
    },
    {
      "url": "https://platform.claude.com/docs/en/about-claude/models/migration-guide",
      "kind": "official_docs",
      "supports": ["model_id", "prompting_constraints", "claims.thinking_mode", "claims.refusal_stop_reasons", "claims.beta_header"]
    },
    {
      "url": "https://platform.claude.com/docs/en/build-with-claude/context-windows",
      "kind": "official_docs",
      "supports": ["claims.context_window_tokens", "claims.builtin_tools"]
    },
    {
      "url": "https://platform.claude.com/docs/en/build-with-claude/task-budgets",
      "kind": "official_docs",
      "supports": ["claims.builtin_tools"]
    },
    {
      "url": "https://www.anthropic.com/news/claude-opus-5",
      "kind": "official_announcement",
      "supports": ["model_id", "availability", "claims.version_released_on", "claims.pricing_snapshot"]
    }
  ]
}
```

Запись для surface `app` (доказательства слабее — см. §6):

```json
{
  "id": "anthropic.claude-opus-5.app",
  "vendor": "anthropic",
  "model_id": "claude-opus-5",
  "surface": "app",
  "channel": "production",
  "availability": {
    "status": "account_gated",
    "scope": ["app", "claude-ai", "claude-code", "cowork"],
    "regions": ["global"],
    "sunset_on": null
  },
  "recommended_for": ["frontier", "general", "coding", "agentic"],
  "routing_default_for": [],
  "prompting_constraints": [
    "no_cot",
    "adaptive_thinking",
    "fixed_thinking_budget_forbidden",
    "outcome_first",
    "surface_specific"
  ],
  "claims": [
    { "key": "version_released_on", "value": "2026-07-24" },
    { "key": "eligibility", "value": ["Claude Max — default model", "Claude Pro — strongest available model"] },
    { "key": "effort_levels", "value": ["low", "medium", "high", "xhigh", "max"] },
    { "key": "default_reasoning_effort", "value": "high (Claude Code; claude.ai default not documented)" },
    { "key": "app_modes", "value": {
      "fast_mode": "research preview; approx 2.5x default speed; pricing documented for the Claude API only ($10/$50 per MTok)"
    } },
    { "key": "platforms_unsupported", "value": ["task budgets on Claude Code", "task budgets on Cowork"] }
  ],
  "last_verified": "2026-08-04",
  "source": [
    {
      "url": "https://www.anthropic.com/news/claude-opus-5",
      "kind": "official_announcement",
      "supports": ["model_id", "surface", "availability", "claims.version_released_on", "claims.eligibility", "claims.app_modes"]
    },
    {
      "url": "https://platform.claude.com/docs/en/about-claude/models/overview",
      "kind": "official_docs",
      "supports": ["claims.default_reasoning_effort", "claims.effort_levels"]
    },
    {
      "url": "https://platform.claude.com/docs/en/build-with-claude/task-budgets",
      "kind": "official_docs",
      "supports": ["claims.platforms_unsupported"]
    },
    {
      "url": "https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5",
      "kind": "official_docs",
      "supports": ["prompting_constraints"]
    }
  ]
}
```

**Поля, которые не удалось засорсить и оставлены отсутствующими** (см. §6): eligibility для Free / Team / Enterprise, `excluded_access`, `minimum_client_version`, дефолт effort на claude.ai, `sunset_on` для Opus 4.8/4.7.

**Факты, для которых в схеме нет ключа** и которые поэтому не попали в `claims` (кроме как через `builtin_tools`): минимум кэшируемого промпта 512 токенов; поддержка/несовместимости task budgets; отсутствие context awareness; лимит 600 изображений на запрос.

---

## 5. План изменений в репозитории

Приоритеты: **P0** — routing/факты, без чего скилл выдаёт устаревший дефолт; **P1** — прямые конфликты с задокументированным поведением Opus 5; **P2** — расширение каталога паттернов и служебные файлы.

| # | P | Файл | Точное изменение | Обоснование (§) | Риск |
|---|---|---|---|---|---|
| 1 | P0 | `plugins/prompt-master/skills/prompt-master/references/facts/anthropic.json` | Добавить записи `anthropic.claude-opus-5.api` и `anthropic.claude-opus-5.app` из §4 | §2.7, §2.10, §4 | Низкий. Часть claims упирается в enum схемы — либо урезать claims, либо сначала №4 |
| 2 | P0 | `references/facts/index.json` | Переставить `default_record_id` на `anthropic.claude-opus-5.api` для алиасов `anthropic`, `claude`, `claude code`, `claude-code`; добавить `anthropic.claude-opus-5.api` первым в их `candidate_record_ids`; добавить `anthropic.claude-opus-5.app` в кандидаты `claude` и `claude code`/`claude-code`; добавить алиасы `opus`, `opus 5`, `claude opus 5`, `claude-opus-5` | §2 целиком; Opus 4.8 переведён в Legacy в официальной таблице моделей | **Средний.** Меняет дефолтную маршрутизацию всего Claude-семейства → требует обновления `tests/golden/`. Делать одним PR с №1 и №3 |
| 3 | P0 | `references/facts/anthropic.json` | `channel` записей `claude-opus-4-8.api` и `claude-opus-4-7.api` → `"legacy"`; `last_verified` → `2026-08-04` | Официальная таблица моделей перенесла 4.8/4.7 в аккордеон «Legacy models» | **Средний.** По правилу SKILL.md непроизводственная запись перестаёт быть допустимым дефолтом → ломает маршрут, если №2 не поедет одновременно |
| 4 | P0/fork | `references/facts/schema.json` | Расширить `prompting_constraint_tag`: `verification_instructions_forbidden`, `explicit_length_control_required`, `subagent_spawn_cap_required`, `narration_cadence_control_required`, `thinking_disabled_artifacts`. Расширить `claim_key`: `prompt_cache_min_tokens`, `context_awareness`, `task_budget_support` | §2.1, §2.4, §2.5, §2.8, §2.10, §2.11 — нет способа записать эти факты в текущих enum | **Высокий.** Схема — контракт всех шардов и офлайн-валидатора; нужен полный прогон гейта. Дешёвая альтернатива в §6 (фork A) |
| 5 | P1 | `plugins/prompt-master/skills/prompt-master/SKILL.md`, RECENCY ZONE | Пересмотреть «Before delivering, run ONE structured self-critique pass»: это ровно та инструкция «re-verify before responding», которую дока Opus 5 велит удалять. Минимальная правка — обусловить проход выбранной записью реестра (не выполнять отдельный проход, когда запись несёт `outcome_first`) | §2.4, §2.6 | **Высокий.** Это ядро контроля качества скилла; удалять целиком нельзя, нужен eval до/после на golden-сценариях |
| 6 | P1 | `SKILL.md`, «Model-fit failures» в Diagnostic Checklist | Добавить строки: (а) запись несёт `outcome_first` → удалить из промпта отдельный шаг верификации и указание «использовать сабагента для проверки»; (б) запись требует явного контроля длины → добавить измеримую длину/лаконичность вместо расчёта на effort | §2.1, §2.4 | Низкий |
| 7 | P1 | `references/templates.md`, Template M | (а) В `## Acceptance Criteria` оставить runnable-проверку (это definition of done, а не ритуал), но добавить оговорку «не добавлять отдельный проверочный шаг и не выделять сабагента на перепроверку»; (б) в `## Progress` задать каденцию (одна фраза до первого вызова инструмента, апдейт только при находке или смене направления, финал начинается с исхода); (в) добавить строку калибровки длины письменных артефактов | §2.2, §2.3, §2.4 | Низкий |
| 8 | P1 | `references/agentic.md:212` | Строку Routing Map «Claude Opus 4.7/4.8 complex or agentic task» сделать версионно-нейтральной: «Сложная/агентная задача Claude — модель резолвится через реестр» | PM-038 (запрет хардкода модели) + релиз Opus 5 | Низкий |
| 9 | P1 | `README.md:344` | Строку таблицы шаблонов «**M — Opus 4.7 / 4.8 Task Brief**» → «**M — Agentic Task Brief**» | То же | Нулевой |
| 10 | P1 | `references/profiles/coding-agents.md`, секция «Claude Code» | (а) «Escalate verification by stakes: … then a fresh correctness-only reviewer» — добавить страж: когда выбранная запись несёт `outcome_first`, рутинный проход рецензента и рецензент-сабагент не добавляются; независимый ревьюер остаётся только на границе последствий; (б) добавить правило потолка делегирования (§2.5); (в) добавить каденцию нарратива (§2.2); (г) добавить калибровку длины письменных артефактов (§2.3) | §2.2–§2.6 | Средний. Меняет давнее правило профиля; нужно свериться с golden-фикстурами по Claude Code |
| 11 | P1 | `references/profiles/hosted-text.md`, секция «Claude (claude.ai and Claude API)» | Заменить/дополнить «Let the runtime select effort/depth»: указать, что при записи с явным контролем длины видимая длина задаётся промптом, а не effort; добавить формулировку верности scope из §2.4 | §2.1, §2.4, §2.7 | Низкий |
| 12 | P2 | `references/patterns/evaluation-review.md` | PM-052 — расширить «Do not apply when»: не добавлять отдельный шаг верификации, когда выбранная запись документирует самопроверку; требование доказательства из runnable-проверки сохраняется. PM-055 — добавить примечание: формулировки «only report high-severity» исполняются буквально и снижают отдачу; просить полный список и фильтровать вторым проходом | §2.4, §2.11 | Средний — §6, форк B |
| 13 | P2 | `references/patterns/orchestration.md` | PM-061 — в Repair добавить детерминированный потолок числа агентов и запрет на сабагента-верификатора | §2.5 | Низкий |
| 14 | P2 | `references/patterns/*` + `patterns/index.json` + `patterns.md` | Три новых ID: **PM-064** «Redundant verification or re-check instruction» (family `evaluation-review`), **PM-065** «Unbounded agent narration and correction commentary» (family `agentic-execution`, инверсия PM-033), **PM-066** «Uncalibrated written-deliverable length» (family `prompt-design`). Обновить счётчики «63 stable IDs» в `patterns.md` и CHANGELOG | §2.2, §2.3, §2.4, §2.6 | Средний — расширяет каталог, требует golden-сценариев |
| 15 | P2 | `references/facts/anthropic.json`, запись `anthropic.claude-code-model-effort.claude-code` | Обновить claim `builtin_tools.default_effort`: на Opus 5 и Sonnet 5 effort документированно дефолтится в `high` на Claude API и Claude Code; бампнуть `last_verified` | [Models overview](https://platform.claude.com/docs/en/about-claude/models/overview) | Низкий |
| 16 | P2 | `docs/REFRESH_CHECKLIST.md` | Внести Opus 5 в список перепроверки; отметить, что beta-заголовки (`task-budgets-2026-03-13`, `mid-conversation-tool-changes-2026-07-01`, `server-side-fallback-2026-07-01`) требуют реверификации по правилу «preview/beta старше 14 дней» | Политика свежести реестра | Низкий |
| 17 | P2 | `CHANGELOG.md` | Секция релиза с записью Opus 5, сменой дефолтов и новыми паттернами | Процесс | Нулевой |

**Явно не трогать:**

- `tests/fixtures/registry/v1.32-to-v1.33-migration-map.json` — исторический артефакт миграции, ссылки на `claude-opus-4-8` там корректны как запись прошлого состояния.
- `references/facts/perplexity.json` → claim `model_variants` содержит `anthropic/claude-opus-4-8` в списке моделей Perplexity. Это факт **о Perplexity**, а не о Anthropic; обновлять только по источнику Perplexity, отдельной задачей.

---

## 6. Противоречия и открытые вопросы

**Форки для мейнтейнера**

- **Форк A — расширять ли `facts/schema.json`.** Вариант 1: добавить enum-значения (№4) — факты становятся машинно-проверяемыми, но правится контракт всех шардов и офлайн-валидатора. Вариант 2: обойтись существующим `outcome_first` (он уже триггерит в SKILL.md правило «strip inherited process scaffolds») и вынести остальное в прозу профилей. Вариант 2 дешевле и не ломает гейт, но оставляет «не добавлять верификацию», «явно задавать длину» и «ограничивать сабагентов» непроверяемыми машиной. Рекомендация: начать с варианта 2, схему расширять отдельным релизом.
- **Форк B — PM-055 vs официальное указание по code review.** PM-055 требует «bound scope and finding count, define material severity». Дока Opus 5 прямо предупреждает, что формулировки «only report high-severity issues» / «be conservative» исполняются буквально и снижают полноту, и рекомендует просить всё и фильтровать вторым проходом. Это не полное противоречие (PM-055 борется с неограниченным ревью, дока — с недоотчётностью), но репейр PM-055 в текущей формулировке толкает ровно к вредной фразе. Решение мейнтейнера: (а) переписать репейр в «полный отчёт + отдельный фильтрующий проход с порогом», (б) оставить как есть и добавить исключение для записей с самопроверкой, (в) развести на два паттерна.
- **Форк C — насколько трогать Recency Zone `SKILL.md`.** Скилл сам исполняется на Claude и всё чаще — на Opus 5. Его собственный обязательный self-critique pass и «Default verdict is NEEDS REVISION» — это ровно категория «re-verify before responding», которую дока велит убирать. Но это же — механизм качества скилла. Варианты: (а) обусловить проход выбранной записью реестра; (б) сохранить проход, но убрать формулировки, требующие повторной проверки уже проверенного; (в) не трогать до A/B-прогона на golden-сьюте. Без замера рекомендуется (в) → затем (а).
- **Форк D — что делать с объёмом `SKILL.md`.** Официальный блог утверждает −80 % системного промпта для Opus 5 / Fable 5 без потери качества и рекомендует прогрессивное раскрытие. `SKILL.md` уже вырос настолько, что в v1.39 пришлось переводить golden-харнесс на `--append-system-prompt-file` из-за лимита длины командной строки Windows. Это сильный сигнал в пользу сокращения, но «−80 %» относится к системному промпту Anthropic, не к нашему скиллу, и переносить цифру напрямую нельзя. Нужен собственный замер.

**Открытые вопросы / неисточённые факты**

- **Доступность Opus 5 по планам.** Официально засорсено только: «новая модель по умолчанию на Claude Max» и «сильнейшая модель на Claude Pro». Free / Team / Enterprise, а также `excluded_access` и `minimum_client_version` — не подтверждены ни одним разрешённым источником; в черновике записи `.app` эти поля отсутствуют.
- **Дефолт effort на claude.ai для Opus 5.** Доки фиксируют `high` для Claude API и Claude Code; для claude.ai — только для Opus 4.8. Для Opus 5 не задокументировано. Оставлено в claim строкой-оговоркой.
- **`no_visible_reasoning` для Opus 5.** У всех текущих Anthropic-записей репозитория этот тег стоит, но прямого источника именно для Opus 5 найти не удалось (категория `reasoning_extraction` задокументирована для Fable 5 / Mythos 5). В черновике тег **не** проставлен. Требуется решение: наследовать по прецеденту семейства или дождаться источника.
- **`sunset_on` для Opus 4.8 / 4.7.** Обе модели «remain available», дат вывода нет. У Opus 4.1 дата есть (2026-08-05), но этой записи в реестре нет.
- **Даты обновления страниц platform.claude.com.** Ни одна из открытых страниц не отдаёт видимую дату last-updated. Все факты из них датированы датой обращения (2026-08-04) и якорятся на дату релиза 2026-07-24.
- **Утверждение о hardcoded-запрете сабагентов в Claude Code.** Опровергнуто в комментариях того же треда; в план изменений не заводилось. `[uncertain]`
- **Отсутствие context awareness у Opus 5** зафиксировано в доке контекстных окон, но неясно, как это должно влиять на паттерны PM-037 / PM-025: для Sonnet-маршрутов модель сама видит остаток бюджета, для Opus — нет. Возможно, нужен surface-зависимый репейр. Не проработано.

---

## 7. Источники

**Официальная документация (platform.claude.com — дата обновления на страницах не отображается; все открыты 2026-08-04)**

1. [Prompting Claude Opus 5](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5)
2. [What's new in Claude Opus 5](https://platform.claude.com/docs/en/about-claude/models/whats-new-opus-5)
3. [Migration guide → Migrating from Claude Opus 4.8 to Claude Opus 5](https://platform.claude.com/docs/en/about-claude/models/migration-guide)
4. [Effort](https://platform.claude.com/docs/en/build-with-claude/effort)
5. [Prompting best practices](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices)
6. [Models overview](https://platform.claude.com/docs/en/about-claude/models/overview)
7. [Context windows](https://platform.claude.com/docs/en/build-with-claude/context-windows)
8. [Task budgets](https://platform.claude.com/docs/en/build-with-claude/task-budgets)
9. [Manage tool context](https://platform.claude.com/docs/en/agents-and-tools/tool-use/manage-tool-context)

**Официальные анонсы и инженерный блог**

10. [Claude Opus 5 (anthropic.com/news)](https://www.anthropic.com/news/claude-opus-5) — 2026-07-24
11. [The new rules of context engineering for Claude 5 generation models (claude.com/blog)](https://www.claude.com/blog/the-new-rules-of-context-engineering-for-claude-5-generation-models) — 2026-07-24
12. [Effective context engineering for AI agents (anthropic.com/engineering)](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) — 2025-09-29

**Claude Cookbook**

13. [Context engineering: memory, compaction, and tool clearing](https://platform.claude.com/cookbook/tool-use-context-engineering-context-engineering-tools) — 2026-03-20

**Вторичные (community, только как подтверждение/опровержение; отмечены `[uncertain]`)**

14. [HN 49056022 — «Claude Code has a hardcoded instruction telling Opus 5 not to use subagents»](https://news.ycombinator.com/item?id=49056022) — ≈2026-07-26 `[uncertain: HN отдаёт относительную дату]`; утверждение опровергается в комментариях
15. [HN 49051361 — обсуждение блога о context engineering для Claude 5](https://news.ycombinator.com/item?id=49051361) — ≈2026-07-26 `[uncertain]`

**Не открывалось / не использовалось:** reddit.com (домен недоступен для агента поиска — практические отчёты оттуда в отчёт не попали).
