<p align="center">
  <img src="./assets/readme/hero.ru.svg" width="100%"
       alt="Prompt Master спрашивает две-три вещи, которые ему нужны, и пишет один промпт вместо четырёх. Расплывчатый запрос «сравни кофемолки» превращается в три вопроса, а затем в задание для Perplexity, где заданы колонки таблицы и требуется источник для каждой цены.">
</p>

<p align="center">
  <a href="https://github.com/azagreev/prompt-master-za/releases/latest"><img alt="Последний релиз" src="https://img.shields.io/badge/release-latest-E9A63C?style=flat-square&labelColor=15181C"></a>
  <a href="LICENSE"><img alt="Лицензия MIT" src="https://img.shields.io/badge/licence-MIT-868E97?style=flat-square&labelColor=15181C"></a>
</p>

# Prompt Master

> Спрашивает две-три вещи, которые ему нужны. И пишет один промпт вместо четырёх.

[English](README.md) · **Русский**

Ты знаешь, что тебе нужно. Модель — нет, и обычно выясняется это на третьей попытке. Prompt Master закрывает разрыв до того, как что-то сгенерировано: спрашивает ровно то, что меняет результат, определяет, какой инструмент получит промпт, и отдаёт один блок, который ты вставляешь. Всё, что вне этого блока, частью промпта не является.

**Где запускать скилл:** Claude Code, Cowork, claude.ai, grok.com, ChatGPT или Codex.
**Для чего писать промпты:** ChatGPT, Claude, Gemini, Grok, Kimi, Z.AI, Grok Build (Cursor),
Perplexity, Midjourney и другие текстовые, кодовые, поисковые и медиаинструменты.

**Ещё:** задания для презентаций — главная мысль, заголовки-утверждения,
плотность текста под живой доклад или под чтение без докладчика и список того,
что проверить в готовых слайдах. См. [Презентации](#презентации); все изменения —
в [журнале изменений](CHANGELOG.md).

---

## Шесть режимов

Ниже — шесть вещей, которые он делает. Первый режим показан целиком по настоящему прогону, со снимками экрана. Остальные пять собраны по описанию из `SKILL.md`: они соответствуют тому, что он выдаёт, но это не стенограммы.

### 1. Сначала спрашивает, потом пишет

*Три вопроса сейчас вместо трёх переделок потом.*

**Ты пишешь**

```
напиши промпт для Perplexity сравни кофемолки
```

**Он спрашивает — и не пишет ничего, пока не ответишь**

<p align="center">
  <img src="./assets/readme/questions.ru.png" width="88%"
       alt="Навык отвечает: «Соберу промпт под Perplexity. Три быстрых уточнения — от них зависит, какие мельницы вообще попадут в сравнение и по каким критериям». Дальше три вопроса с выбранными ответами: способ заваривания — фильтр (пуровер, кемекс, аэропресс); бюджет — 150–400 долларов; вид ответа — таблица сравнения плюс вердикт.">
</p>

Обрати внимание: «куда это пойдёт» он не спросил. Perplexity был назван в запросе, поэтому цель уже определена — вопросы уходят на то, что действительно не задано.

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
**Открытые развилки:** рынок и валюта заданы как США/USD — под другой рынок меняется одна строка. Для Sonar API промпт другой: указания про ссылки в тексте убираются, ссылки берутся из полей ответа.

Заметки под блоком приведены дословно, как их печатает сам навык, — поэтому подписи в них английские. Всё, что после блока, — заметки, а не часть промпта. Не нужны вопросы? Скажи `no questions` — получишь ноль вопросов и все допущения выписанными, чтобы можно было проверить.

### 2. Пишет с нуля

*Режим по умолчанию. Ты описываешь результат, он выбирает построение.*

**Ты пишешь**

```
Напиши Midjourney-промпт: реалистичный самурай под дождём ночью
```

**Ты получаешь**

```
lone samurai standing in heavy rain at night, traditional armor,
neon reflections on wet cobblestone street, cinematic lighting,
dramatic shadows, fog, ultra detailed, photorealistic,
shallow depth of field --ar 16:9
--no blurry, low quality, watermark, cartoon, anime, extra limbs
```

🎯 **Target:** Midjourney · 💡 описания через запятую вместо связного текста, свет и настроение закреплены в начале, соотношение сторон зафиксировано, запреты вынесены во флаг `--no`, который модель действительно читает, а не в прозаический блок negative.
**Assumed settings:** соотношение сторон 16:9 — меняется в хвосте промпта. Флага `--v` нет: в реестре фактов нет текущей версии Midjourney по умолчанию, и скилл её не выбирает.

Сам промпт английский намеренно: модели изображений учились в основном на английских подписях, и на русском результат заметно хуже.

<details>
<summary><b>Пример подлиннее — как «сделай как в Notion» превращается в то, что можно собрать</b></summary>

<br/>

**Ты пишешь**

```
Собери промпт для Claude Code: лендинг для бизнес-дашборда,
который выглядит и ощущается точь-в-точь как Notion — плавные анимации, чистый вид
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

🎯 **Target:** Claude Code · 💡 каждый расплывчатый намёк на «вид как в Notion» переведён в точные цвета и пиксели, чтобы помощник не угадал неправильно; анимации привязаны к способу, событию и длительности; блок Done When говорит, когда остановиться.

Промпты для кода тоже английские: имена файлов, команды и сообщения об ошибках всё равно английские, и смешивать языки в одном задании хуже, чем писать целиком на одном.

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

🎯 **Target:** ChatGPT · 💡 «сделай хорошо и увлекательно» не задаёт ничего, поэтому заменено на аудиторию, жёсткий порядок разделов, список запрещённых оборотов и одно правило, которое делает основную работу: нет числа — режь утверждение.

### 4. Перекладывает промпт под другой инструмент

*Та же задача, другой язык — потому что инструменты устроены по-разному.*

**Ты пишешь**

```
Возьми мой промпт для Claude Code и сделай, чтобы он работал в Agents Window у Grok Build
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

Done when:
`npm run typecheck` passes and no file outside the scope list has been modified.
```

🎯 **Target:** Grok Build (Agents Window, бывший Cursor) · 💡 версия для Claude Code разрешала агенту самому ходить по проекту и решать, что править. Для Grok Build скилл привязывает каждую правку к пути, поэтому та же задача переписана как жёсткий список файлов, явная граница «не трогать» и условие готовности с одной командой, которая доказывает результат. Модель выбирается в самом Agents Window, а не в промпте.

### 5. Разбивает работу, которая не влезает в один промпт

*Когда один промпт кончится на полпути вместе с памятью.*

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

🎯 **Target:** Claude Code · 💡 три промпта, а не один: у каждого своё условие готовности, каждый следующий явно опирается на предыдущий и не переписывает его. Один большой промпт здесь уплыл бы где-то на второй трети и тихо пересобрал схему заново.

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

🎯 **Target:** Claude Code · 💡 раздел «чего не делать» весит больше, чем описание стека. Помощники редко забывают то, что уже есть, — они ошибаются, добавляя то, чего никто не просил.

---

## Забрать

В терминале Claude Code:

```bash
/plugin marketplace add azagreev/prompt-master-za
/plugin install prompt-master@prompt-master
```

В Cowork то же самое через интерфейс: **Customize → Browse plugins → Personal → + → Add marketplace from GitHub →** `azagreev/prompt-master-za`, затем установить **prompt-master**.

Codex, загрузка скилла в claude.ai и grok.com, пакет плагина для claude.ai, ChatGPT и Codex, установка вручную и как всё это поддерживать в актуальном состоянии: **[руководство по установке](docs/installation.ru.md)**, оно начинается с таблицы «какой файл релиза куда». Для загрузки бери файл из релиза, а не папку скилла из этого репозитория: в папке нет манифеста загрузчика.

Дальше проси своими словами — он срабатывает на смысл, а не на команду:

```
Напиши промпт для Cursor, чтобы отрефакторить мой модуль авторизации
Вот плохой промпт, исправь его: [вставь его]
Дай 3 направления промпта для Claude Code: чем отличаются и когда что выбирать
Нужен промпт для поиска со ссылками — спроси, что тебе нужно знать
```

Или вызывай явно: `$prompt-master` в Codex, `/prompt-master:prompt-master` в Claude Code.

<p align="center">
  <img src="./assets/readme/demo.ru.png" width="88%"
       alt="Строка ввода в Claude: команда /prompt-master и следом обычный запрос своими словами — «напиши промпт для Perplexity сравни кофемолки».">
</p>

---

## Как он решает

<p align="center">
  <img src="./assets/readme/routing.ru.svg" width="100%"
       alt="Запрос с названным инструментом попадает в SKILL.md, который сначала определяет, куда пойдёт промпт, разбирает задачу по десяти измерениям и задаёт вопросы, по умолчанию не больше трёх, плюс один раунд по развилкам, которые открыли ответы. Он берёт один профиль инструмента и одну запись из реестра фактов и возвращает один блок с промптом, строку цели и стратегии и развилки. Если записи нет или она устарела, маршрут помечается как непроверенный и откатывается к подтверждённому.">
</p>

1. **Сначала определяется инструмент.** Семейство моделей, размазанное по нескольким продуктам, — это ещё не ответ: ChatGPT Chat, ChatGPT Work, Codex и Responses API требуют разных промптов.
2. **Задача разбирается по десяти измерениям** — ради чего, что сделать, куда пойдёт, в каком виде нужен ответ, ограничения, по чему судить об успехе, исходные данные, обстоятельства, для кого, примеры. Цель — результат, которому служит задача, поэтому даже запрос, где назван только шаг, получает промпт, нацеленный на результат.
3. **Пробелы закрываются заранее.** По умолчанию не больше трёх вопросов, и только те, чей ответ меняет результат. Если твои ответы открыли новую развилку или противоречат друг другу в том, что меняет инструмент, его поверхность или форму промпта, он спросит ещё один раз, только об этом; всё остальное запишет как допущение. Попросишь спрашивать, пока не станет ясно, — будет спрашивать дольше; скажешь `no questions` — не спросит ни одного. Если его вызвал агент или скрипт, он тоже не спрашивает: возвращает промпт и список открытых развилок. Поручая ему задачу, передай цель и целевой инструмент, скажи, в каком виде вернуть результат, если его читает программа, а развилки отдай своему человеку, если он есть. Спросить твоего человека до того, как промпт написан, скилл не может: развилки приходят вместе с промптом, а уточнённый запрос даёт уточнённый промпт.
4. **Выбирается одно построение, молча.** Один шаблон, один профиль инструмента. Названия приёма ты не видишь.
5. **Приёмы применяются только там, где себя оправдывают.** Роль — лишь когда экспертиза или манера речи меняют результат; примеры — лишь когда стабильность формата важнее объяснений.
6. **Результат проходит проверку на лишнее**, и всё, что не изменило бы вывод, удаляется.

Умеет писать под облачные и локальные языковые модели, под помощников для кода и редакторы, под поисковых и браузерных агентов, под конструкторы презентаций и сценариев, под генераторы изображений, видео, голоса и трёхмерных сцен. Полная таблица — в [справочнике](docs/reference.ru.md); всё, для чего нет профиля, идёт по безопасному запасному маршруту, а не по догадке.

Факты и правила работы разведены намеренно. Профили инструментов держат то, что меняется редко: границы работы, порядок согласований, правила цитирования, грамматику медиа. Реестр фактов держит то, что быстро устаревает: названия моделей, настройки по умолчанию, лимиты памяти, доступность. Когда записи нет, она устарела или неоднозначна, маршрут помечается `[unverified]` и откатывается к тому, что подтверждено, а не выдумывает правдоподобное.

---

## Поддерживаемые инструменты

Среда запуска скилла и инструмент, который получит промпт, — разные вещи.
Можно запустить Prompt Master в Claude Code и попросить промпт для Gemini или Midjourney.

| Что нужно сделать | Примеры получателей промпта | Что адаптирует скилл |
| --- | --- | --- |
| Текст и анализ | ChatGPT, Claude, Gemini, Grok, Kimi, Z.AI, DeepSeek | Структуру, настройки рассуждения, формат ответа и цитирование |
| Код и работу с репозиторием | Codex, Claude Code, Grok Build (бывший Cursor), Devin Desktop (Windsurf), Kimi Code | Границы файлов, права, остановку и исполняемые проверки |
| Исследование и браузерную задачу | Perplexity, Sonar, Manus, браузерные агенты | Правила источников, границы поиска и действий |
| Изображения, видео, голос и 3D | Midjourney, FLUX, Stable Diffusion, Veo, Kling, Runway, ElevenLabs, Meshy | Медиаформат, референсы, параметры и ограничения результата |
| Презентацию | Gamma или любая текстовая модель, у которой просят слайды | Главную мысль, заголовки-утверждения, плотность, что в настройки, а что в текст |
| Интерфейс и автоматизацию | Bolt, v0, Lovable, Zapier, Make, n8n | Структуру результата, настройки и сопоставление полей |
| Работу с локальной моделью | Ollama, Llama, Mistral и локальный Qwen | Компактность промпта и проверку доступных возможностей |

Это получатели промптов; перечень не означает нативную установку скилла или живое
тестирование в каждом продукте. Названия моделей, значения по умолчанию и лимиты
берутся из реестра фактов ([`references/facts/`](plugins/prompt-master/skills/prompt-master/references/facts/index.json)),
а он — из документации самих вендоров ([источники](docs/sources.md)).
Полная таблица маршрутов — в [справочнике](docs/reference.ru.md).

**Одно семейство, несколько продуктов.** ChatGPT Chat, ChatGPT Work, Codex и
OpenAI API получают каждый свой промпт и свою модель по умолчанию из реестра;
одного названия модели для промпта мало.

## Презентации

Попроси презентацию, колоду, слайды, питч-дек или `.pptx` — и скилл напишет
задание на презентацию, каким бы инструментом её ни собирали. Gamma выбирается,
только если ты её назвал; «сделай презентацию для совета» получит обычный вопрос
про инструмент, а презентация для Claude остаётся промптом для Claude.

В задании есть:

- **Главная мысль** — одно предложение с твоей позицией и ставкой.
- **Заголовки-утверждения** — заголовок каждого слайда — законченное утверждение («Выручка за 3-й квартал выросла на 18% на тарифе Pro», а не «Выручка за 3-й квартал»), под ним доказательство.
- **Сюжет** — структура под тип презентации (решение, статус, питч инвесторам, продажа, обучение, результаты исследования, стратегия) или твой собственный порядок.
- **Подача** — живой доклад, чтение без докладчика или и то и другое; от неё зависит, сколько текста на слайде.
- **Финал** — последний слайд просит то действие, ради которого презентация.
- **Данные** — твои настоящие цифры или явные `[placeholder]` вместо выдуманных чисел.

Над промптом у презентации примерно от шести слайдов или с просьбой о решении
стоит одна строка `What you'll get:`. Под промптом — короткий список «что проверить
после генерации»: число слайдов против цели, каждое число против источника и каждое
число на своём месте (метрика, период, валюта, проценты против процентных пунктов).
Сам скилл презентацию не рендерит.

Для Gamma 5 API настройки вроде числа карточек, формата и темы уходят в запрос,
остальное — в текст промпта; число карточек — цель, а не гарантия. Другие инструменты
получают то же задание текстом. Правила и их источники:
[`references/presentations.md`](plugins/prompt-master/skills/prompt-master/references/presentations.md).

## Границы

- **Для нескольких агентов нужно реальное разделение работы.** Template P требует хотя бы двух независимых ограниченных задач и разрешённого нативного механизма. Пересекающиеся правки и итоговая сборка выполняются последовательно; если делегирование недоступно, работает один агент. Выбор модели не даёт дополнительных прав и доступа.
- **Возможности не выдумывает.** Для инструмента без профиля он собирает карту возможностей: что принимает на вход и через какие интерфейсы, что и в какой схеме отдаёт, какие инструменты, действия и сеть ему доступны, чем он ограничен и какие у него настройки. Всё, что не удалось подтвердить, помечается `[unverified]`, а не берётся у похожего инструмента.
- **Ненадёжные приёмы отключены по умолчанию.** Mixture of Experts, Tree of Thought, Graph of Thought, Universal Self-Consistency и многослойные цепочки применяются только по явной просьбе и только к инструменту, который их поддерживает.
- **Claude Desktop на сторонних платформах.** Со сканированием скиллов эта сборка принимает скилл до 400 KB, а если в списке моделей есть Opus 5.5 или Sonnet 5.5, то до 1 MB. Prompt Master весит около 720 KB, поэтому там нужна одна из этих двух моделей. Остальные пределы общего набора требований к скиллам (имя, описание, тело, размер файла, число файлов) проверяет `scripts/lint.js`.
- **Это не модель.** Он пишет промпт, работу делает то, куда ты его вставил. Точный промпт к слабой модели всё равно даст слабый результат.

---

## Справочник

- **Как он устроен внутри** — шаблоны, приёмы, реестр типовых ошибок, блоки памяти, устройство файлов, работа с несколькими агентами: [docs/reference.ru.md](docs/reference.ru.md)
- **Установка и обновление, все способы:** [docs/installation.ru.md](docs/installation.ru.md)
- **Изменения:** [CHANGELOG.md](CHANGELOG.md) · **Лицензия:** MIT, см. [LICENSE](LICENSE)
- **Вопросы и идеи:** [заведи обсуждение](https://github.com/azagreev/prompt-master-za/issues). Полезнее всего те, где есть инструмент-получатель, что именно ты просил и что вернулось.

### Для участников

- Скилл — это [`SKILL.md`](plugins/prompt-master/skills/prompt-master/SKILL.md) и [`references/`](plugins/prompt-master/skills/prompt-master/references/) (профили, шаблоны, типовые ошибки, реестр фактов); все способы установки ведут к этим файлам. Проверки лежат в `scripts/`, их данные — в `tests/`.
- Офлайн-проверки: `node scripts/test-safe.js --strict` запускает все; CI делит их на группы `fast`, `provers` и `release` на Ubuntu и Windows, три самых долгих прувера на Windows (K4, K5, v151) идут ночью ([ci.yml](.github/workflows/ci.yml)). Ни одна проверка не вызывает живую модель.
- PR с фичей сам поднимает версию. После зелёного CI на `main` [release.yml](.github/workflows/release.yml) ставит тег и публикует релиз, если у этой версии ещё нет тега.
- Уровни риска, ревью и остальной процесс: [docs/PROCESS.md](docs/PROCESS.md).
