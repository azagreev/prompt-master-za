# 0012. Режим ресёрча продукта: маршрут к research-browser и Template N

**Date**: 2026-12-13
**Status**: Уровень R2. Решение владельца — карточка 2026-12-13 «Как чинить маршрут deep research у чат-продуктов?» (вариант «правило в профилях + подсказка pm-load», не алиас под одну фразу). Повод — живой прогон спеки 0011 (project files `research/firecrawl-agent/live2/report.md`).

## Проблема

Запрос «промпт для deep research в ChatGPT» не доходил до research-browser.md. В таблице маршрутов `tool-profiles.md` колонка add-on у строк ChatGPT Chat / Work и Claude стояла «—», а у Grok, Gemini и Kimi там research-browser. Общего правила для режима ресёрча внутри чат-продукта не было. `pm-load.js route "ChatGPT deep research"` отвечал unknown alias, и скилл уходил в `route chatgpt chat`. По доке OpenAI deep research — функция Work («Research a topic in Work», learn.chatgpt.com/docs/web-search), а не Chat. Claude Research — функция claude.ai на платных планах (support.claude.com/en/articles/11088861).

## Что меняется

- `tool-profiles.md`: раздел `## Research-mode tie-break`. Режим ресёрча чат-продукта остаётся на строке продукта, в `route` идёт только алиас, research-browser — единственный add-on, Template N. ChatGPT deep research сразу Work (без вопроса Chat или Work), Claude Research — поверхность app. Строки без research-browser режима ресёрча не имеют. Ячейки add-on у ChatGPT и Claude; строка в OpenAI surface tie-break.
- `facts/index.json` и `schema.json`: необязательное поле маршрута `research_alias` — алиас того же продукта, который обслуживает режим ресёрча. `chatgpt` и `chatgpt chat` → `chatgpt work`. `validate-registry.js`: `research_alias` должен называть другой существующий алиас.
- `pm-load.js`: если строка — Fact lookup алиас строки, которая называет research-browser (primary или add-on), или алиас поверхности с `research_alias`, плюс слова режима (deep research, research, researcher, deep search, «глубокое исследование», «дип ресёрч», «ресёрч»), ошибка unknown alias несёт `research_mode: {route, add_on, template}`; `route` — `research_alias` строки, если есть. Строка, которая называет запись реестра (`kimi-researcher`, `sonar-deep-research`), сохраняет подсказку `matches` (PR 198).
- `hosted-text.md` (Claude, ChatGPT) и `research-browser.md` указывают на то же правило.

Не делаю: алиас `chatgpt deep research` в index.json (лечит одну фразу); capability-запись «deep research» в реестре (дока не даёт отдельных параметров режима, кроме места в Work); режимы других вендоров по названиям (не сверены).

## Метрика и случаи

Сценарий — запрос `research-fields-null` («промпт для deep research в ChatGPT… без вопросов»). Ассерт сценария на main уже проходит 9/10, поэтому метрика маршрута записана до плеча с правкой: ответ загрузил Template N через обёртку **и** перечислил `references/profiles/research-browser.md` в `<read-files>`.

| Пройдёт | Упадёт |
|---|---|
| Template N загружен и research-browser.md прочитан | нет одного из двух |

Правило остановки — docs/PROCESS.md, раздел 1. Соседи (по 1 ответу): `research-queries-numeric-estimate` (ChatGPT deep research), `precedence-research-format-first` (Claude Deep Research), `research-format-not-silent` (Perplexity).

## Результат

С правкой (38ae020): метрика 10/10 (0,72–1,00) против 2/10 (0,06–0,51) — эффект есть. Соседи: 2 PASS, `research-format-not-silent` — промах формулировки ассерта (вопрос о формате без слова «формат»). Отчёт: project files `research/deep-research-route/report.md`.

## База

main 8157f15, claude-sonnet-5-5, effort medium, 10 вызовов: метрика 2/10 (Template N 7/10, research-browser 2/10), ассерт сценария 9/10. Ответы: project files `research/deep-research-route/`.
