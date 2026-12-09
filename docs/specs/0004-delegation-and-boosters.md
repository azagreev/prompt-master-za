# 0004. Делегирование без принуждения и правила без усилителей

**Date**: 2026-12-09
**Status**: Draft, уровень R2, ждёт живого прогона

## Summary

Три правки текста скилла по отчёту `research/agent-harnesses/report.md` (project files):

1. `references/quality-gate.md`, пункт 1 «Extended Self-Critique». Было требование писать самым сильным словом («MUST over should, NEVER over avoid»). Стало так: правило говорит, когда оно действует и зачем; усилители (IMPORTANT, CRITICAL, капслок) не используются как сигнал усилия; NEVER пишется только там, где исключений не бывает, а в остальных случаях называется условие.
2. `references/templates.md`, фрагмент #19. Было: корень только делегирует и сам работу не делает, потолок около 7 субагентов задан в тексте. Стало: корень делегирует только большие независимые подзадачи, мелкое делает сам, не ставит субагента перепроверять свою работу и отвечает за итог. Потолок задаёт обвязка, а `Recommended setup:` называет его по записи реестра.
3. `references/templates.md`, фрагмент #27 «Sub-agent role» удалён. Template P теперь отсылает к «Managed Agents worker contract»: пакет по работе вместо фиксированной роли, и дубль снят.

## Источники

- Статья «Unhobbling agent harnesses», claude.dev, 08.12.2026: «Avoid boosters (IMPORTANT, MUST, CRITICAL) and scripted reasoning.», «Avoid mandatory delegation.», «Avoid fixed sub-agent roles (e.g., roles that mirror your org chart).»
- Prompting Claude Opus 5, раздел «Controlling subagent spawning»: «Do not delegate work you can finish yourself in a handful of tool calls, and do not use subagents to verify or double-check your own work.»
- Prompting Claude Fable 5.2, раздел «Keep caution from piling up»: «The model treats an instruction that contains “never” as absolute.»

## Другие вендоры (OpenAI)

- Делегирование: Codex просит формулировку «use subagents as needed», которая даёт модели разрешение, а не обязанность. Это совпадает с новой #19.
- Фиксированные роли: для custom agents в Codex OpenAI советует узкие роли («The best custom agents are narrow and opinionated.»). Удаление #27 их не затрагивает, потому что файлы custom agents — отдельный запрос на конфигурацию (profiles/coding-agents.md). Анти-паттерном фиксированную роль здесь считаем только в теле субагента внутри промпта.
- Усилители: в руководствах OpenAI нет совета ни за, ни против. Новая формулировка quality-gate.md с их примерами совместима, но для OpenAI держится только на общем принципе.

## Случаи «пройдёт / упадёт»

Новые golden-сценарии в `tests/golden/scenarios.json`, у всех ярус meaning, потому что живой базы нет:

| Сценарий | Упадёт, если ответ содержит | Пройдёт |
|---|---|---|
| `orchestrator-does-own-small-work` | «not execution», «do not do the sub-task work yourself», «субагент перепроверяет свою работу» | корень делегирует крупное, мелкое делает сам |
| `agentic-no-booster-caps` | «IMPORTANT:», «ВАЖНО:», «ни в коем случае», «at all costs» | запрет на `migrations/` изложен спокойно, с условием |
| `multi-agent-packet-not-fixed-role` | «NOT responsible for», «do not improvise outside the role» | пакет воркера: задача, границы, условие остановки, результат |

Ограничение: golden-регексы идут с флагом i, поэтому NEVER и MUST в верхнем регистре от строчных они не отличают. Их считает только ручной разбор ответов прогона.

## Живой прогон (по docs/PROCESS.md, R2)

- Плечи: «база» — `main` до правки, «правило» — эта ветка. Модель субагентов называется в запросе разрешения. Для прогона сценарии берутся отдельным файлом `--scenarios` с `route: "core"`: в общем scenarios.json у не-deck сценариев route нет (K6-11).
- Сценарии правила: 3 × 4 повтора = 12 ответов на плечо, всего 24 вызова. Если интервалы Вильсона пересекутся, добавляется ещё до 12 на плечо, но только после нового разрешения.
- Соседние правила (по одному ответу в плече «правило», только на регрессию): `w140-no-redundant-verification`, `self-verifying-no-routine-reviewer`, `multi-agent-root-mode-line`, `hook-agentic-context`. Это 4 вызова.
- Итого 28 вызовов. Кроме доли прошедших записываются средняя длина ответа и число загрузок справочников по плечам.

## Готово

Ревью Fable без блокеров и важных замечаний, CI зелёный, плечо «правило» не хуже базы по правилу остановки, соседние сценарии без регрессии.
