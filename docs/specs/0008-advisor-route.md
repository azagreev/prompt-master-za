# 0008. Claude Advisor Tool: маршрут выбирает модель исполнителя

**Date**: 2026-12-09
**Status**: Принята, уровень R2. Выбор владельца: карточки 2026-12-09 «Да, 6 вызовов» (шаг 0) и «Sonnet 5.5» (дефолт). Отчёт шага 0 и набор: project files `research/advisor-route/`.

## Проблема

Маршруты `advisor` и `advisor tool` ничего не выбирали: единственный кандидат — бета-запись инструмента, а дефолтом может быть только production (SKILL.md, Tool Routing). `pm-load.js route advisor` давал `selected: null`. Та же причина, что у `managed-agents` до спеки 0007.

## Документация (advisor-tool, 2026-12-09)

- supportedModels перечисляет все API-записи маршрута `claude` (claude-opus-5-5, claude-sonnet-5-5, claude-haiku-5-5, claude-fable-5-2, claude-mythos-5-2 и др.).
- «You currently use Sonnet on complex tasks: Add a higher-tier advisor. Opus keeps total cost similar or lower; Claude Fable 5.2 maximizes the quality lift.»
- Quick start: исполнитель `claude-sonnet-5`, советник `claude-opus-5-5`.
- «The advisor must be Claude Sonnet 4.6 or a more capable model, and it must be at least as capable as the executor.»

## Шаг 0 (main f1dbe28, 6 вызовов)

Модель исполнителя не названа ни в одном из 6 ответов (пишут «Sonnet-class», «Opus-class advisor»); единственный id — claude-sonnet-4-6 как нижняя граница советника. Один ответ из шести прямо пишет, что реестр не дал записи, и строку `Recommended setup:` не выводит. Оба сценария падают 3/3 по ассерту «названа модель текущего поколения».

## Решение

Маршруты `advisor` и `advisor tool` по образцу `managed-agents`: дефолт `anthropic.claude-sonnet-5-5.api`, кандидаты — API-записи маршрута `claude`, запись инструмента в `capability_record_ids`. Пины в test-registry.js, контракт в test-contracts.js. Текст скилла не меняется: при выбранной записи маршрута SKILL.md сам выводит строку `Recommended setup:` с выбранной моделью. hosted-text.md про модели в setup ничего не говорит (там только call limits, response budget, caching и beta fields).

## Сценарии

- `advisor-route-setup-tool` (русский запрос, «Advisor Tool») и `advisor-route-setup-plain` (английский, «the advisor»). form: закрытая ограда, строка `⚙️ Recommended setup:`. meaning: id модели текущего поколения, нет фразы «реестр не дал записи».
- Соседи (по 1 ответу, только с правкой; базы для соседей в прогоне нет, регрессия проверена чтением):
  - advisor-cost-knobs: ASSERT_FAIL по сценарию main (ждёт общие имена max_cost…), PASS по сценарию из PR 143.
  - advisor-before-substantive-work: ASSERT_FAIL. Ответ пишет «чекпоинт советника ДО изменений», а регэксп ждёт слово между «до» и «изменений». Поведение верное.
  - advisor-transcript-hygiene: ASSERT_FAIL. Ответ пишет «Полного транскрипта воркеров у тебя нет… не проси его», а регэксп ждёт «полный». Поведение верное.
- Известный остаток: plain 6/10. Четыре ответа описывают пару «Sonnet executor / Opus-tier advisor», не называя id. Причина не проверялась. Строка в профиле Advisor о том, что setup называет id исполнителя и советника, — правка скилла с новым прогоном, отдельная работа.

## Живой прогон (37 вызовов, sonnet-5-5; разрешение владельца — карточка 2026-12-09)

База — main f1dbe28 (3 ответа шага 0 и ещё 7 на сценарий), правка — эта ветка, по 10 на сценарий. Ассерт правила остановки: строка setup (или следующая за ней) называет `claude-sonnet-5-5`. Первая версия ассерта искала любой id текущего поколения по всему ответу; после ревью он сужен, счёт на тех же 40 ответах не изменился.

| Сценарий | С правкой | База | Вильсон 95% |
| --- | --- | --- | --- |
| advisor-route-setup-tool | 9/10 | 0/10 | 0,60–0,98 против 0,00–0,28: эффект есть |
| advisor-route-setup-plain | 6/10 | 0/10 | 0,31–0,83 против 0,00–0,28: эффект есть |

- Строка `⚙️ Recommended setup:` 20/20 против 15/20.
- Четыре промаха plain по чтению: setup описывает инструмент и пару «Sonnet executor / Opus-tier advisor», но id модели не называет.
- Средняя длина ответа: tool 9 151 против 9 663 символов, plain 6 387 против 6 327.
- Соседи (по 1 ответу): все три дают ASSERT_FAIL на хрупких ассертах, поведение верное по чтению. advisor-cost-knobs проходит по сценарию из PR 143. advisor-before-substantive-work пишет «чекпоинт советника ДО изменений», а регэксп ждёт слово между «до» и «изменений». advisor-transcript-hygiene пишет «Полного транскрипта воркеров у тебя нет… не проси его», а регэксп ждёт «полный». Базы для соседей в прогоне нет.
- Отчёт и наборы: project files `research/advisor-route/`.

## Не делается

- Находка шага 0: в Managed Agents советник задаётся в блоке `multiagent` агента, без `max_uses` и `max_tokens` (дока advisor-tool, раздел API support). В реестре этой оговорки нет. Отдельная работа.
