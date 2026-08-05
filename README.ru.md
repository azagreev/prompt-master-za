<p align="center">
  <img src="./assets/readme/hero.ru.svg" width="100%"
       alt="Prompt Master спрашивает две-три вещи, которые ему нужны, и пишет один промпт вместо четырёх. Расплывчатый запрос «сравни кофемолки» превращается в три вопроса, а затем в бриф для Perplexity, где заданы колонки таблицы и требуется источник для каждой цены.">
</p>

<p align="center">
  <a href="https://github.com/azagreev/prompt-master-za/releases/latest"><img alt="Последний релиз" src="https://img.shields.io/github/v/release/azagreev/prompt-master-za?style=flat-square&labelColor=15181C&color=E9A63C"></a>
  <a href="https://github.com/azagreev/prompt-master-za/actions/workflows/ci.yml"><img alt="Статус CI" src="https://img.shields.io/github/actions/workflow/status/azagreev/prompt-master-za/ci.yml?style=flat-square&label=ci&labelColor=15181C&color=E9A63C"></a>
  <a href="LICENSE"><img alt="Лицензия MIT" src="https://img.shields.io/badge/licence-MIT-868E97?style=flat-square&labelColor=15181C"></a>
</p>

# Prompt Master

> Спрашивает две-три вещи, которые ему нужны. И пишет один промпт вместо четырёх.

[English](README.md) · **Русский**

Ты знаешь, что тебе нужно. Модель — нет, и обычно выясняется это на третьей попытке. Prompt Master закрывает разрыв до того, как что-то сгенерировано: спрашивает ровно то, что меняет результат, определяет, какой инструмент получит промпт, и отдаёт один блок, который ты вставляешь. Всё, что вне этого блока, частью промпта не является.

Работает как скилл внутри Claude Code, Cowork, claude.ai и Codex.

---

## Шесть режимов

Ниже — шесть вещей, которые он делает. Первый режим показан целиком по настоящему прогону, со скриншотами. Остальные пять реконструированы по контракту из `SKILL.md`: они соответствуют тому, что он выдаёт, но это не стенограммы. Примеры с Midjourney и Claude Code идут в комплекте с проектом.

### 1. Сначала спрашивает, потом пишет

*Три вопроса сейчас вместо трёх переделок потом.*

**Ты пишешь**

```
напиши промпт для Perplexity сравни кофемолки
```

**Он спрашивает — и не пишет ничего, пока не ответишь**

<p align="center">
  <img src="./assets/readme/questions.ru.png" width="88%"
       alt="Скилл отвечает: «Соберу промпт под Perplexity. Три быстрых уточнения — от них зависит, какие мельницы вообще попадут в сравнение и по каким критериям». Дальше три вопроса с выбранными ответами: способ заваривания — фильтр (пуровер, кемекс, аэропресс); бюджет — 150–400 долларов; вид ответа — таблица сравнения плюс вердикт.">
</p>

Обрати внимание: «куда это пойдёт» он не спросил. Perplexity был назван в запросе, поэтому цель уже разрешена — вопросы уходят на то, что действительно не определено.

**Ты получаешь**

```
Роль: независимый обозреватель кофейного оборудования, который опирается на измерения
и долгосрочные отзывы владельцев, а не на маркетинг производителей.

Задача: сравнить кофемолки для фильтр-методов (пуровер, кемекс, аэропресс)
в диапазоне $150–400 и помочь выбрать одну.
Рынок: США, цены в USD, актуальность — 2026 год. Отвечай по-русски.

Отбор кандидатов:
- 5–7 моделей, которые реально продаются сейчас. Снятые с производства включай
  только если их всё ещё легко купить новыми.
- Основной фокус — электрические. Добавь максимум 2 ручные мельницы и только если
  в этом бюджете они объективно дают лучшую равномерность помола; помечай их отдельно.
- Не включай эспрессо-ориентированные модели, которые плохо работают на грубом помоле.

Сравни в одной таблице (модели — строки, параметры — колонки):
- Тип и диаметр жерновов (конические/плоские, мм)
- Равномерность помола на фильтр-настройках: данные измерений распределения частиц,
  доля мелочи (fines) и крупных фракций (boulders)
- Регулировка: шаговая/бесступенчатая, размер шага, есть ли микрорегулировка
  именно в фильтр-диапазоне
- Ретенция, статика, комкование
- Скорость (г/сек) и шум
- Известные проблемы конструкции: соосность жерновов, «попкорнинг» на грубом помоле, люфт вала
- Обслуживание: разборка и чистка, доступность запчастей и сменных жерновов, гарантия
- Актуальная цена в USD и на каком уровне она реально держится

После таблицы дай:
1. Вердикт (до 200 слов): лучший общий выбор, лучшее соотношение цены и качества,
   «возьми эту, если…» — по одному кандидату на каждую строку с причиной.
2. Что НЕ брать в этом бюджете и почему — до 3 моделей, по 1–2 предложения.
3. Data gaps & confidence: чего не удалось найти; для каждого ключевого вывода — на чём
   он держится (независимый тест / отзывы владельцев / спецификация производителя),
   где источники расходятся и насколько данные свежие.

Правила по источникам:
- Приоритет: независимые тесты и измерения > долгосрочные отчёты владельцев
  (профильные форумы, r/coffee) > спецификации и обзоры от производителя или магазина.
- Каждое неочевидное утверждение — со ссылкой на источник, который ты действительно открыл.
- Не выдумывай характеристики, цены и ссылки. Если параметр или цена не подтверждены
  источником — ставь [uncertain], а не оценку «на глаз».
- Утверждения из маркетинговых материалов явно помечай как заявление производителя.
- Каждая ячейка таблицы — не больше 2 коротких фраз. Списки всегда top-N, не «все модели».
```

🎯 **Target:** Perplexity (веб/приложение) · 💡 запрос переписан как исследовательское задание с жёсткой рамкой отбора, приоритетом независимых измерений над маркетингом и обязательным разделом о пробелах в данных — иначе Perplexity сводит такие сравнения к пересказу магазинных описаний.
⚙️ **Recommended setup:** режим Research — нужен многошаговый поиск по тестам и форумам; обычный Search даст 2–3 обзорные статьи.
**Assumed settings:** источники Web + Social включены, Academic выключен — форумные отчёты владельцев здесь ценны для оценки долговечности и ретенции.
**Открытые развилки:** рынок и валюта заданы как США/USD — под другой рынок меняется одна строка. Для Sonar API промпт другой: инструкции про ссылки в тексте убираются, ссылки берутся из полей ответа.

Всё, что после блока, — заметки, а не часть промпта. Не нужны вопросы? Скажи `no questions` — получишь ноль вопросов и все допущения выписанными, чтобы можно было проверить.

### 2. Пишет с нуля

*Режим по умолчанию. Ты описываешь результат, он выбирает архитектуру.*

**Ты пишешь**

```
Напиши Midjourney-промпт: реалистичный самурай под дождём ночью
```

**Ты получаешь**

```
lone samurai standing in heavy rain at night, traditional armor,
neon reflections on wet cobblestone street, cinematic lighting,
dramatic shadows, fog, ultra detailed, photorealistic,
shallow depth of field --ar 16:9 --v 8.1 --raw

negative: blurry, low quality, watermark, cartoon, anime, extra limbs
```

🎯 **Target:** Midjourney · 💡 дескрипторы через запятую вместо прозы, свет и настроение закреплены в начале, соотношение сторон и версия зафиксированы, негатив-промпт против дрейфа стиля.
**Assumed settings:** соотношение сторон 16:9 и версия 8.1 — меняются в суффиксе промпта.

<details>
<summary><b>Пример подлиннее — как «сделай как в Notion» превращается в то, что можно собрать</b></summary>

<br/>

**Ты пишешь**

```
Собери промпт для Claude Code: лендинг для бизнес-дашборда,
который выглядит и ощущается точь-в-точь как Notion — плавные анимации, чистый UI
```

**Ты получаешь**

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

🎯 **Target:** Claude Code · 💡 каждый расплывчатый намёк на «эстетику Notion» переведён в точные hex и пиксели, чтобы агент не угадал неправильно; анимации привязаны к методу, триггеру и длительности; блок Done When говорит агенту, когда остановиться.

</details>

### 3. Чинит промпт, который у тебя уже есть

*Вставь тот, который стабильно разочаровывает.*

**Ты пишешь**

```
Исправь для ChatGPT: "write a blog post about AI agents,
make it good and engaging, around 1500 words"
```

**Ты получаешь**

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

🎯 **Target:** ChatGPT · 💡 `good and engaging` не задаёт ничего, поэтому заменено на аудиторию, фиксированный порядок разделов, список запрещённых оборотов и одно правило, которое делает основную работу: нет числа — режь утверждение.

### 4. Перекладывает промпт под другой инструмент

*Тот же интент, другая грамматика — потому что инструменты устроены по-разному.*

**Ты пишешь**

```
Возьми мой промпт для Claude Code и сделай, чтобы он работал в Cursor
```

**Ты получаешь**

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

🎯 **Target:** Cursor · 💡 у версии для Claude Code был ReAct-цикл со стоп-условиями и правом ходить по репозиторию. Cursor так не работает — он правит то, что ему открыли, — поэтому та же задача переписана как жёсткий список файлов, явная граница «не трогать» и одна команда, которая доказывает результат.

### 5. Разбивает работу, которая не влезает в один промпт

*Когда один промпт кончится на полпути вместе с контекстом.*

**Ты пишешь**

```
Нужен промпт для Claude Code, чтобы собрать систему бронирования целиком
```

**Ты получаешь**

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

🎯 **Target:** Claude Code · 💡 три промпта, а не один: у каждого своё Done when, каждый следующий явно опирается на предыдущий и не переписывает его. Один большой промпт здесь уплыл бы где-то на второй трети и тихо пересобрал схему заново.

### 6. Собирает файл памяти проекта

*Файл памяти — это тоже промпт, просто он отрабатывает каждый раз.*

**Ты пишешь**

```
Создай CLAUDE.md для этого проекта
```

**Ты получаешь**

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

🎯 **Target:** Claude Code · 💡 раздел **Do not** весит больше, чем описание стека. Агенты редко забывают то, что уже есть, — они ошибаются, добавляя то, чего никто не просил.

---

## Забрать

В терминале Claude Code:

```bash
/plugin marketplace add azagreev/prompt-master-za
/plugin install prompt-master@prompt-master
```

В Cowork то же самое через интерфейс: **Customize → Browse plugins → Personal → + → Add marketplace from GitHub →** `azagreev/prompt-master-za`, затем установить **prompt-master**.

Codex, загрузка ZIP в claude.ai, ручная установка и как всё это поддерживать в актуальном состоянии: **[руководство по установке](docs/installation.ru.md)**.

Дальше проси своими словами — он срабатывает на намерение, а не на команду:

```
Напиши промпт для Cursor, чтобы отрефакторить мой модуль авторизации
Вот плохой промпт, исправь его: [вставь его]
Дай 3 направления промпта для Claude Code: компромиссы и когда что выбирать
Нужен промпт для ресёрча со ссылками — спроси, что тебе нужно знать
```

Или вызывай явно: `$prompt-master` в Codex, `/prompt-master:prompt-master` в Claude Code.

<p align="center">
  <img src="./assets/readme/demo.ru.png" width="88%"
       alt="Композер Claude: команда /prompt-master и следом обычный запрос своими словами — «напиши промпт для Perplexity сравни кофемолки».">
</p>

---

## Как он решает

<p align="center">
  <img src="./assets/readme/routing.svg" width="100%"
       alt="Запрос с названным инструментом попадает в SKILL.md, который определяет принимающую поверхность до модели, извлекает девять измерений намерения и задаёт максимум три вопроса. Он загружает один evergreen profile-бандл и одну запись из реестров фактов и возвращает один fenced-промпт со строкой target и стратегии. Отсутствующая или устаревшая запись помечается unverified и откатывается к проверенным capabilities.">
</p>

1. **Сначала определяется целевая поверхность.** Семейство моделей, размазанное по нескольким продуктам, — это ещё не ответ: ChatGPT Chat, ChatGPT Work, Codex и Responses API требуют разных промптов.
2. **Извлекаются девять измерений намерения** — задача, целевая поверхность, формат вывода, ограничения, вход, контекст, аудитория, критерии успеха, примеры.
3. **Пробелы закрываются детерминированно.** Максимум три вопроса, и только те, чей ответ меняет результат.
4. **Выбирается одна архитектура, молча.** Один шаблон, один профиль инструмента. Названия фреймворка ты не видишь.
5. **Техники применяются только там, где себя оправдывают.** Роль — лишь когда экспертиза или голос меняют результат; примеры — лишь когда стабильность формата важнее инструкций.
6. **Результат проходит аудит на мёртвый вес**, и всё, что не изменило бы вывод, удаляется.

Роутит под hosted и local text-модели, coding-агентов и IDE, research/browser-агентов, presentation/workflow builders и image/video/voice/3D-инструменты. Полная таблица маршрутов — в [справочнике](docs/reference.ru.md); всё, для чего нет профиля, проходит через capability-safe fallback, а не через догадку.

Факты и workflow-guidance разведены намеренно. Profile-бандлы держат evergreen-поведение: scope, approvals, контракты цитирования, media-грамматику. Реестры фактов держат всё, у чего есть срок годности: model IDs, дефолты, лимиты контекста, availability. Когда запись отсутствует, устарела или неоднозначна, маршрут помечается `[unverified]` и откатывается к проверенным capabilities, а не выдумывает правдоподобную.

---

## Границы

- **Мультиагентные промпты не пишет, пока не попросишь.** Лишняя оркестрация жжёт токены, поэтому по умолчанию — один агентный цикл. Скажи *«мультиагентный»*, *«оркестратор и sub-агенты»* или назови нативный режим инструмента — получишь.
- **Возможности не выдумывает.** Для инструмента без профиля он собирает capability fingerprint — модальность, side effects, поддержка tools, retrieval, вход, ограничения вывода, risk tier — и помечает всё непроверяемое, а не заимствует у похожего инструмента.
- **Ненадёжные техники исключены по умолчанию.** Tree of Thought, Graph of Thought, Universal Self-Consistency и layered chaining применяются только по явному запросу к target, который их поддерживает.
- **Это не модель.** Он пишет промпт, работу делает то, куда ты его вставил. Точный промпт к слабой модели всё равно даст слабый результат.

---

## Справочник

- **Как он устроен внутри** — шаблоны, техники, реестр паттернов отказа, memory-блоки, runtime layout, нативная мультиагентная поддержка: [docs/reference.ru.md](docs/reference.ru.md)
- **Установка и обновление, все хосты:** [docs/installation.ru.md](docs/installation.ru.md)
- **Изменения:** [CHANGELOG.md](CHANGELOG.md) · **Лицензия:** MIT, см. [LICENSE](LICENSE)
- **Issues и идеи:** [заведи issue](https://github.com/azagreev/prompt-master-za/issues). Полезны те, где есть target-инструмент, что именно ты просил и что вернулось.
