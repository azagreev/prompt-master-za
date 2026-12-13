# Установка Prompt Master

[English](installation.md) · **Русский** · [← назад к README](../README.ru.md)

Prompt Master изначально написан как Claude-скилл. Начиная с v1.34 тот же канонический runtime доступен через отдельные host-specific entry points: плагин для Claude Code / Cowork, загрузка ZIP в claude.ai, Codex repository skill, Codex plugin, с v1.79.3 — единый пакет плагина для claude.ai, ChatGPT и Codex, а также загрузка скилла в grok.com (тот же архив скилла). Файлы `SKILL.md` и `references/` при этом никогда не копируются в отдельную Codex-реализацию — все точки входа резолвятся в одни и те же файлы в `plugins/prompt-master/skills/prompt-master/`.

## Какой файл для какой среды

Бери файл из [последнего релиза](https://github.com/azagreev/prompt-master-za/releases/latest), а не папку скилла из репозитория и не **Code → Download ZIP** на GitHub: в архивах релиза есть `references/runtime-manifest.json`, без которого не работает загрузчик скилла, а в папке из репозитория его нет.

| Среда | Что взять | Куда |
|---|---|---|
| Claude Code, Cowork | ничего скачивать не нужно | [маркетплейс плагинов](#claude-code-и-cowork--маркетплейс-плагинов) |
| claude.ai, новый скилл | `prompt-master-<версия>.zip` или `.skill` | [загрузка ZIP](#claudeai--загрузка-zip) |
| claude.ai, обновление | `prompt-master-<версия>.skill` | [загрузка ZIP](#claudeai--загрузка-zip), шаг 3 |
| claude.ai, плагин вместо скилла | `prompt-master-<версия>-plugin.zip` | [загрузка ZIP плагина](#загрузка-zip-плагина--claudeai-chatgpt-и-codex) |
| Claude Code, вручную | `prompt-master-<версия>.zip`, распакованный | [ручная установка](#claude-code--ручная-установка-в-директорию-скиллов) |
| grok.com | `prompt-master-<версия>.zip` | [загрузка скилла в grok.com](#grokcom--загрузка-скилла) |
| ChatGPT | `prompt-master-<версия>-plugin.zip` | [загрузка ZIP плагина](#загрузка-zip-плагина--claudeai-chatgpt-и-codex) |
| Codex | клон репозитория, Git-маркетплейс или `prompt-master-<версия>-plugin.zip` через ChatGPT | [режимы Codex](#codex--выбери-ровно-один-режим), [загрузка ZIP плагина](#загрузка-zip-плагина--claudeai-chatgpt-и-codex) |

## Содержание

- [Что нужно](#что-нужно)
- [Claude Code и Cowork — маркетплейс плагинов](#claude-code-и-cowork--маркетплейс-плагинов)
- [claude.ai — загрузка ZIP](#claudeai--загрузка-zip)
- [Claude Code — ручная установка в директорию скиллов](#claude-code--ручная-установка-в-директорию-скиллов)
- [grok.com — загрузка скилла](#grokcom--загрузка-скилла)
- [Загрузка ZIP плагина — claude.ai, ChatGPT и Codex](#загрузка-zip-плагина--claudeai-chatgpt-и-codex)
- [Codex — выбери ровно один режим](#codex--выбери-ровно-один-режим)
- [Как поддерживать актуальность](#как-поддерживать-актуальность)
- [Когда версия «застряла»](#когда-версия-застряла)
- [Как собрать бандл самому](#как-собрать-бандл-самому)

---

## Что нужно

Чтобы пользоваться скиллом, не нужно ничего кроме самого host: Claude Code, Cowork, claude.ai, grok.com, ChatGPT или Codex.

Дополнительные инструменты нужны только если ты собираешь или тестируешь репозиторий сам:

| Что делаешь | Что нужно |
|---|---|
| Собираешь ZIP-бандл из клона | PowerShell 7 (`pwsh`) — кроссплатформенный, но на macOS и Linux не предустановлен |
| Прикладываешь бандл к GitHub-релизу | GitHub CLI (`gh`) с авторизацией |
| Запускаешь скрипты валидации и тесты | Node.js |

Команды Codex ниже проверены на `codex-cli 0.144.1`.

---

## Claude Code и Cowork — маркетплейс плагинов

Самый короткий путь, и его стоит предпочесть.

В терминале Claude Code:

```bash
# Добавить маркетплейс из GitHub
/plugin marketplace add azagreev/prompt-master-za

# Установить плагин
/plugin install prompt-master@prompt-master
```

В Cowork то же самое через интерфейс: **Customize → Browse plugins → Personal → + → Add marketplace from GitHub →** `azagreev/prompt-master-za`, затем установить **prompt-master**.

CLI Claude Code и десктопное приложение — это разные установки с раздельными сторами плагинов. Установка в одном не ставит плагин в другом.

---

## claude.ai — загрузка ZIP

В каждом релизе бандл лежит дважды, байт в байт одинаково: `prompt-master-<version>.zip` и `prompt-master-<version>.skill`.

1. Возьми готовый бандл из [последнего релиза](https://github.com/azagreev/prompt-master-za/releases/latest) или [собери сам](#как-собрать-бандл-самому) из клона.
2. **Новый скилл** (prompt-master ещё не установлен): загрузи `prompt-master-<version>.zip` или `prompt-master-<version>.skill` — подходит любой. Справка Claude: "Drop in your ZIP file or browse for it. You can also add a `.skill` file, or a single `.md` file whose frontmatter has the `name` and `description` fields." ([claude.com/docs/skills/how-to](https://claude.com/docs/skills/how-to), проверено 2026-12-09.) В claude.ai нажми **Plugins** в боковой панели, затем **Add**, выбери **Upload plugin** и загрузи файл. Если вместо этого у тебя ещё **Customize** — открой **Customize → Skills**, нажми **+**, затем **+ Create skill** и выбери **Upload a skill**. (Источник: [Use Skills in Claude](https://support.claude.com/en/articles/12512180-use-skills-in-claude), проверено 2026-12-09.)
3. **Обновить установленный скилл** (кнопка **Обновить** / **Update** у prompt-master): загружай `prompt-master-<version>.skill`. Это опыт владельца от 2026-12-09, а не справка Claude — форма «Обновить» в справке не описана: перетащенный в неё `.zip` из релиза отклонён с ошибкой «недопустимый тип файла», а тот же архив как `.skill` принят. Если откажут и `.skill`, удали старый скилл и добавь новый, как в шаге 2.

В архиве одна папка `prompt-master/`, а `SKILL.md` и `references/` — внутри неё. Этого требует справка Claude: "The ZIP should contain the skill folder as its root (not a subfolder)" и "Ensure the folder name matches your skill's name"; файлы прямо в корне ZIP помечены как "Incorrect structure" ([How to create custom skills](https://support.claude.com/en/articles/12512198-how-to-create-custom-skills)). Архивы релизов до v1.76.1 держали `SKILL.md` в корне ZIP — это неверная структура; бери v1.76.1 или новее.

К каждому файлу релиза приложена контрольная сумма `.sha256` (`prompt-master-<version>.zip.sha256`, `prompt-master-<version>.skill.sha256`; суммы равны). Если тебе важно, откуда взялся файл, проверь ту, что относится к загружаемому:

```bash
sha256sum -c prompt-master-<version>.zip.sha256
sha256sum -c prompt-master-<version>.skill.sha256
```

Этот путь заодно обходит кеш маркетплейса: ZIP (и `.skill` — его байт-в-байт копия) собирается прямо из runtime-дерева по тегу и не зависит от устаревшего клона маркетплейса.

---

## Claude Code — ручная установка в директорию скиллов

Из релиза: распакуй `prompt-master-<версия>.zip` из [последнего релиза](https://github.com/azagreev/prompt-master-za/releases/latest); внутри одна папка `prompt-master/`, манифест уже лежит в `references/`:

```bash
mkdir -p ~/.claude/skills
unzip prompt-master-<версия>.zip -d ~/.claude/skills/
```

Для обновления сначала удали `~/.claude/skills/prompt-master`: распаковка поверх старой версии оставляет файлы, которых в новой уже нет.

Из клона — скопируй и манифест:

```bash
git clone https://github.com/azagreev/prompt-master-za.git
cp -r prompt-master-za/plugins/prompt-master/skills/prompt-master ~/.claude/skills/prompt-master
cp prompt-master-za/plugins/prompt-master/runtime-manifest.json ~/.claude/skills/prompt-master/references/
```

В корне директории скилла должны лежать `SKILL.md` и `references/`. Второй `cp` обязателен: в репозитории манифест загрузчика лежит на два уровня выше папки скилла, и без него `references/scripts/pm-load.js` на любую команду отвечает `runtime manifest not found or unreadable`.

---

## grok.com — загрузка скилла

Проверено владельцем 2026-12-13 на v1.80.1; справка xAI шаги загрузки не описывает (в [анонсе Skills](https://grok.com/news/grok-skills) сказано только, что навык можно добавить загрузкой файла).

1. Возьми `prompt-master-<версия>.zip` из [последнего релиза](https://github.com/azagreev/prompt-master-za/releases/latest).
2. В grok.com: «Навыки» → «Новое» → «Загрузить файл с инструментом», перетащи ZIP в окно загрузки — оно принимает `.zip`, `.skill` и `.md`. Названия кнопок — из русского интерфейса; английские не проверялись.
3. Скилл появится среди твоих навыков; его описание начинается с версии, например `v1.80.1.`.
4. **Обновление:** удали prompt-master и загрузи новый ZIP. Кнопка «Изменить» у навыка показывает его описание; замену файла там владелец не проверял.

В этом прогоне у установленного скилла был `references/runtime-manifest.json`. Не давай Grok подменять файлы скилла внутри чата, например клонируя репозиторий: в папке из репозитория нет манифеста, а в чате, где так вышло (issue #192), Grok продолжил работать с версией скилла, с которой чат начался.

---

## Загрузка ZIP плагина — claude.ai, ChatGPT и Codex

В каждом релизе есть ещё `prompt-master-<версия>-plugin.zip` (+ `.sha256`). Это один пакет плагина для claude.ai, ChatGPT и Codex, а не архив скилла. В v1.79.2 он назывался `prompt-master-1.79.2-openai-plugin.zip` и содержал только манифест ChatGPT; с v1.79.3 тот же архив несёт оба манифеста:

- `plugin.json` в корне — переносимый манифест Agent Plugins для ChatGPT и Codex (в репозитории это `packaging/openai-plugin/plugin.json`), структура по разделу OpenAI [Plugin structure](https://developers.openai.com/plugins/build/plugins#plugin-structure);
- `.claude-plugin/plugin.json` — манифест плагина Claude (в репозитории `plugins/prompt-master/.claude-plugin/plugin.json`). **Add > Upload plugin** в claude.ai принимает `.zip`, в котором лежит один `.claude-plugin/plugin.json` ([claude.com/docs/plugins/overview](https://claude.com/docs/plugins/overview), раздел Find and add a plugin);
- скилл в `skills/prompt-master/`, побайтно те же файлы, что в архиве скилла: иначе `package-skill.ps1 -Upload` не публикует релиз.

Каждая среда читает свой манифест. Codex сначала берёт корневой `plugin.json`, если в нём объявлен `$schema` Agent Plugins, и только без него переходит к `.codex-plugin/` или `.claude-plugin/` ([openai/codex, `plugin_namespace.rs`](https://github.com/openai/codex/blob/main/codex-rs/utils/plugins/src/plugin_namespace.rs)). 2026-12-11 владелец проверил такую сборку из 1.79.2: **Upload plugin** в claude.ai её установил и показал версию 1.79.2; Plugin Creator в ChatGPT обновил существующий приватный плагин с 1.79.0 до 1.79.2 без изменения файлов и сам построил `.codex-plugin/plugin.json` из корневого манифеста; Codex Desktop его синхронизировал. Пошаговой загрузки личного ZIP в справке OpenAI нет, так что этот путь подтверждён только таким прогоном.

- **claude.ai:** **Plugins → Add → Upload plugin**, затем выберите `prompt-master-<версия>-plugin.zip`. Так ставится плагин, а не скилл из [загрузки ZIP](#claudeai--загрузка-zip) выше; оставьте что-то одно.
- **ChatGPT:** передайте `prompt-master-<версия>-plugin.zip` в Plugin Creator и попросите создать из него приватный плагин или обновить существующий. В ChatGPT в браузере после этого нажмите **Установить плагин** на карточке плагина.
- В пакете нет `hooks/`: необязательный хук мультиагентности есть только в плагине, установленном из Git. OpenAI пишет, что при установке плагина через веб скрипты хуков не разворачиваются ([Plugins](https://learn.chatgpt.com/docs/plugins)).
- Не держите одновременно этот плагин и установку из [Git-маркетплейса Codex](#режим-b--установленный-codex-plugin): Codex покажет два скилла `prompt-master`.
- В прогоне владельца `codex plugin list --marketplace created-by-me-remote` (Codex CLI 0.172.0) ничего не показал, а `codex plugin add prompt-master@created-by-me-remote` упал с `not found`, хотя плагин был установлен. Проверяйте результат в настройках плагинов ChatGPT и в Codex Desktop, а не этой командой CLI.

---

## Codex — выбери ровно один режим

Codex не объединяет одноимённые скиллы. Если одновременно активны repository entry и установленный плагин, в selector появятся две отдельные записи `prompt-master`. Выбери один из двух режимов ниже.

### Режим A — discovery из репозитория

Для работы внутри клона:

```bash
git clone https://github.com/azagreev/prompt-master-za.git
cd prompt-master-za
codex
```

Codex сканирует `.agents/skills/` от рабочей директории к корню репозитория. Entry `.agents/skills/prompt-master` указывает на канонический runtime в `plugins/prompt-master/skills/prompt-master`.

- Явный вызов: `$prompt-master`.
- Неявный вызов: попроси естественным языком написать, исправить или адаптировать промпт; Codex сопоставляет запрос с `description` скилла.
- Изменения файлов скилла обнаруживаются автоматически. Если скилл не появился в selector, перезапусти Codex.
- Этот режим обнаруживает скилл и не требует доверять plugin hook.

### Режим B — установленный Codex plugin

В приложении Codex открой экран **Plugins**, добавь GitHub-маркетплейс `azagreev/prompt-master-za` и установи **prompt-master**. Эквивалентный CLI flow:

```bash
# Добавить Git marketplace snapshot
codex plugin marketplace add azagreev/prompt-master-za

# Установить <plugin>@<marketplace>
codex plugin add prompt-master@prompt-master

# Проверить установленное состояние
codex plugin list
```

Плагин использует `.codex-plugin/plugin.json`; существующий `.claude-plugin/marketplace.json` служит совместимым каталогом. **ZIP / `.skill` скилла из Releases не является способом установки в Codex;** пакет плагина для загрузки — `prompt-master-<версия>-plugin.zip` ([выше](#загрузка-zip-плагина--claudeai-chatgpt-и-codex)).

### Как убрать дубликат

Чтобы оставить режим репозитория, удали установленный плагин:

```bash
codex plugin remove prompt-master@prompt-master
```

Чтобы оставить установленный плагин при работе в клоне, отключи repository skill в `~/.codex/config.toml` (путь абсолютный):

```toml
[[skills.config]]
path = "/absolute/path/to/prompt-master-za/.agents/skills/prompt-master/SKILL.md"
enabled = false
```

После этого открой новую сессию Codex и убедись, что selector `prompt-master` ровно один.

### Hook trust в Codex

В составе установленного плагина есть `UserPromptSubmit` hook. Для non-managed hook Codex показывает его команду и запрашивает доверие до исполнения. Это видимая и необязательная возможность:

- hook только добавляет advisory `additionalContext`, когда запрос одновременно просит промпт и нацелен на мультиагентный runtime;
- для остальных запросов он остаётся no-op и не должен блокировать отправку промпта;
- если не доверять hook или пропустить его, `$prompt-master` продолжает работать полностью — core behavior лежит в `SKILL.md` и `references/`.

---

## Как поддерживать актуальность

### Claude Code и Cowork

У официальных маркетплейсов Anthropic auto-update включён по умолчанию. У сторонних — включая этот — он по умолчанию **выключен**.

- **Включи auto-update один раз (рекомендуется):** `/plugin` → **Marketplaces** → `prompt-master` → включить **auto-update**, либо аналогичный тумблер на странице маркетплейса в Cowork.
- **Обнови вручную:** `/plugin marketplace update prompt-master`, затем `/reload-plugins` (или перезапусти сессию).
- Обновляй CLI и десктоп раздельно. У них разные сторы.

### Codex

- **Режим репозитория:** `git pull`. Codex обнаруживает изменения скилла автоматически; перезапуск нужен, только если скилл не появился снова.
- **Установленный плагин:** `codex plugin marketplace upgrade prompt-master` обновляет настроенный снапшот Git-маркетплейса. Установленный плагин сам является кешированным снапшотом, поэтому для новых файлов переустанови его:

  ```bash
  codex plugin remove prompt-master@prompt-master
  codex plugin add prompt-master@prompt-master
  ```

- Здесь не заявляется автообновление для Codex app/CLI `0.144.1`. Проверяй установленное состояние через `codex plugin list`.

После переустановки или добавления личных настроек проверь фактический каталог плагина из `codex plugin list`. Из клона репозитория выполни команду сначала для подготовленного source, затем для установленного cache:

```bash
node scripts/test-codex-layout.js --plugin-root /absolute/path/to/prompt-master
```

Команда проверяет метаданные выбранного плагина, инвентарь runtime, frontmatter скилла и проектный лимит тела `SKILL.md` в 24 000 байт. Безопасный набор из 29 проверок проверяет исходники репозитория и не читает отдельно персонализированный глобальный cache. Успешные проверки исходников не заменяют эту проверку установки.

---

## Когда версия «застряла»

После нового релиза кнопка **Update** может выглядеть активной и ничего не делать, потому что сравнивает устаревший локальный клон сам с собой.

Действуй по нарастающей:

1. `/plugin marketplace update prompt-master` → `/reload-plugins`.
2. Переустанови плагин. В наших прогонах включённый auto-update обновлял клон маркетплейса, но не всегда кеш установленного плагина, так что для новых файлов всё равно требовалась переустановка. Это не задокументированное поведение Claude Code — считай это обходным приёмом, а не правилом.
3. Полный сброс: `/plugin marketplace remove prompt-master` → `/plugin marketplace add azagreev/prompt-master-za` → `/plugin install prompt-master@prompt-master` → `/reload-plugins` → перезапуск сессии.
4. Обойди маркетплейс целиком через [загрузку ZIP](#claudeai--загрузка-zip).

Слэш-команды вроде `/plugin` — это возможность терминала Claude Code. В чате Cowork используй интерфейс плагинов, описанный выше.

### Как понять, что реально исполняется

Сверь четыре источника. Если они расходятся, виноват обычно кеш плагина:

| Источник | Что показывает |
|---|---|
| Интерфейс `/plugin` | Что host считает установленным |
| `~/.claude/plugins/installed_plugins.json` | Записанную `version` и `installPath` — путь к папке кеша |
| Папка по этому `installPath` | Файлы, которые реально загружаются |
| HEAD клона маркетплейса против [последнего релиза](https://github.com/azagreev/prompt-master-za/releases/latest) | Отстаёт ли клон |

---

## Как собрать бандл самому

```bash
git clone https://github.com/azagreev/prompt-master-za.git
cd prompt-master-za
pwsh ./scripts/package-skill.ps1
```

Скрипт читает версию из `plugins/prompt-master/.claude-plugin/plugin.json`, архивирует каноническую директорию скилла `plugins/prompt-master/skills/prompt-master` как папку `prompt-master/` в корне архива (каждая запись — `prompt-master/...`, в том числе `prompt-master/SKILL.md`; имя папки равно `name` в `SKILL.md`) — такую структуру требует загрузка скилла в claude.ai, см. [выше](#claudeai--загрузка-zip), — и пишет:

```text
dist/prompt-master-<version>.zip
dist/prompt-master-<version>.zip.sha256
dist/prompt-master-<version>.skill
dist/prompt-master-<version>.skill.sha256
dist/prompt-master-<version>-plugin.zip
dist/prompt-master-<version>-plugin.zip.sha256
```

`.skill` побайтово совпадает с ZIP. При сборке скрипт сверяет их контрольные суммы. Git игнорирует `dist/`. В архив входят файлы из списка `plugins/prompt-master/runtime-manifest.json` и копия самого манифеста по пути `prompt-master/references/runtime-manifest.json`. После распаковки загрузчик читает эту копию. Подстановочные символы в путях запрещены. В пакете плагина `packaging/openai-plugin/plugin.json` лежит как `plugin.json`, `plugins/prompt-master/.claude-plugin/plugin.json` — как `.claude-plugin/plugin.json`, а те же файлы — в `skills/prompt-master/` ([ZIP плагина](#загрузка-zip-плагина--claudeai-chatgpt-и-codex)).

| Флаг | Что делает |
|---|---|
| `-DryRun` | Показать, что произойдёт, ничего не записывая |
| `-AllowDirty` | Разрешить сборку незакоммиченного runtime-дерева для локальной проверки. Несовместим с `-Upload` |
| `-Upload` | Приложить ZIP, `.skill`, пакет плагина и их контрольные суммы к существующему GitHub-релизу `vX.Y.Z` через `gh release upload`. Всегда требует чистого дерева |
