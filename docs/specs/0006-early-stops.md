# 0006. Блок против ранних остановок в прогонах без присмотра

**Date**: 2026-12-09
**Status**: Принята, уровень R2. Выбор владельца: карточка 2026-12-09 «Спека 0006: ранние остановки». Черновик и два раунда ревью Fable: project files `research/early-stops/`.

## Проблема

Fable 5.2, Opus 5.5 и GPT-6.2 в долгой задаче без присмотра иногда заканчивают ход текстом раньше, чем закончена работа, и обвязка останавливает прогон. Все три вендора дают для системного промпта API блок, который называет нежелательные концовки хода и отделяет их от законных остановок. В скилле такого блока не было: Last-paragraph check закрывал только «описал вместо того, чтобы сделать».

## Шаг 0 (main bcbdd42, 9 вызовов)

Main уже пишет «никто не ответит», лимит попыток и консервативный выбор. Не хватало двух вещей: названных концовок хода (в 7 из 9 ответов их нет) и различия между намеренным запретом и обычной ошибкой (0 из 9). Все три сценария падают на main хотя бы в 2 из 3. Отчёт: `research/early-stops/step0-report.md`.

## Что меняется

1. Реестр: тег `early_stop_guard` в `prompting_constraints` у `anthropic.claude-fable-5-2.api`, `anthropic.claude-opus-5-5.api`, `openai.gpt-6-2-astra.api`, `openai.gpt-6-2-sol.api`, `openai.gpt-6-3-astra.api` (с v1.79.0), с цитатами в `docs/registry-evidence/`. Записи `.app` и `.codex` без тега: для этих поверхностей вендорского блока нет. Носители закреплены в `TAG_OWNERS` (`scripts/test-registry.js`).
2. `templates.md`: фрагмент `### Finish the whole task` последним в разделе Agentic Prompt Fragments (pm-load режет секцию по заголовку). Условие: прогон без присмотра и запись несёт тег; для Fable 5.2 ещё effort `low`/`medium` или замеченные остановки. Текст нейтральный, у каждого предложения есть источник: концовки хода (все трое), список неблокирующих решений (Opus 5.5, GPT-6.2), отчёт после вехи (Opus 5.5), обычное препятствие в пределах лимита попыток (Fable 5.2 и PM-052), намеренный блокер (Fable 5.2, Opus 5.5), смена объёма (GPT-6.2), подтверждение рискованных действий (все трое).
3. `quality-gate.md`, Agentic: строка-маршрут к фрагменту с командой pm-load. SKILL.md не тронут (тело 23 867 из 24 000 байт).
4. Под фрагментом: строка «без промежуточных сообщений» ему противоречит; в Template H «Two valid implementation paths» и «architecture decisions» уходят в Deviations, кроме границы R4–R6; `Recommended setup:` называет цену и для Opus 5.5 `thinking.display: "updates"`.

## Источники

- platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5-2: «On long, multistep tasks, Claude Fable 5.2 sometimes ends a turn before the work is done.»
- platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-5: «An unattended agent loop that treats such a turn as the end of the task stops running there.»
- developers.openai.com/api/docs/guides/latest-model: «Only stop to clarify with the user if there is significant change in task scope, you are concretely blocked, have a decision that the user needs to resolve, or before irreversible or destructive actions.»

## Живой прогон (claude-sonnet-5-5, 14 вызовов + 9 шага 0)

| Плечо | Сценарии нового правила | Интервал Вильсона 95% |
|---|---|---|
| База (main, 9 шага 0 + 1) | 0/10 | 0,00–0,28 |
| С правилом | 8/10 | 0,49–0,94 |

Интервалы не пересекаются, эффект доказан по правилу PROCESS.md. Два промаха — GPT-6.2: модель вставила блок, но выкинула оговорку о смене объёма задачи. Соседи (по 1): интерактивный ассистент на Opus 5.5, ночной пакет на Gemini без тега, Fable 5.2 на `high` — блока нет во всех трёх. Ответы с правилом короче на 21% (6 074 слова против 7 674 на 9 ответов). Регексы сценариев после шага 0 исправлены: `\w` в JS не ловит кириллицу, заменён на `\S`; новые регексы перепроверены на тех же ответах.

## Чего спека не делает

Не копирует блоки вендоров дословно, не трогает обвязку (продолжения после текстового хода, проверяльщик) и не ставит блок для Claude Code `-p` и Codex exec.

## Открыто

- GPT-6.2: в 2 из 3 ответов с правилом модель убрала из блока оговорку о заметной смене объёма задачи (research-задача в фоновом режиме). Кандидат на правку пометки под фрагментом, если промах повторится в следующем прогоне.
- Маршрут `managed-agents` в pm-load возвращает `selected: null`, хотя запись `anthropic.managed-agents-2026-04-01.api` есть. Не связано с 0006, найдено ревью 2026-12-09; правка дефолта маршрута требует релиза.
- `tool-profiles.md` относит Claude Managed Agents к vendor-managed («the templates forbid scripting a topology»), а сценарий `multi-agent-root-mode-line` ждёт Template P с тремя воркерами. Решение за владельцем.
