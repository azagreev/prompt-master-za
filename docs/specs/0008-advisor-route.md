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

Маршруты `advisor` и `advisor tool` по образцу `managed-agents`: дефолт `anthropic.claude-sonnet-5-5.api`, кандидаты — API-записи маршрута `claude`, запись инструмента в `capability_record_ids`. Пины в test-registry.js, контракт в test-contracts.js. Текст скилла не меняется: hosted-text.md уже велит держать модели и ручки в setup.

## Сценарии

- `advisor-route-setup-tool` (русский запрос, «Advisor Tool») и `advisor-route-setup-plain` (английский, «the advisor»). form: закрытая ограда, строка `⚙️ Recommended setup:`. meaning: id модели текущего поколения, нет фразы «реестр не дал записи».
- Соседи (по 1 ответу): advisor-cost-knobs, advisor-before-substantive-work, advisor-transcript-hygiene.

## Живой прогон

Ждёт разрешения владельца на число вызовов.

## Не делается

- Находка шага 0: в Managed Agents советник задаётся в блоке `multiagent` агента, без `max_uses` и `max_tokens` (дока advisor-tool, раздел API support). В реестре этой оговорки нет. Отдельная работа.
