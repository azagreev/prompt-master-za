# 0005. Dynamic workflows в Claude Code

**Date**: 2026-12-09
**Status**: Draft, уровень R2. Сужена после шага 0 по выбору владельца (карточка 2026-12-09, «Только Claude Code workflow»).

## Что было задумано и что осталось

Исходный план: признак `delegation_mode` (model-decided | fixed-count | explicit-only) в реестре, правило Template P по этому признаку, Claude Code workflows, режимы fixed-count (xAI, Perplexity), Cowork и приложения. Черновик и обзор вендоров лежат в project files (`research/delegation-mode/spec-0005-draft.md`, `research/agent-harnesses/self-orchestration-survey.md`).

Шаг 0: 3 сценария × 3 ответа на main (2e3d4f0, claude-sonnet-5-5), 9 вызовов с разрешения владельца. Итог в `research/delegation-mode/step0-report.md`:

| Кандидат | На main | Решение |
|---|---|---|
| Claude Code workflow | 0/3 просят workflow | оставлен: настоящий пробел |
| Grok multi-agent | число агентов уже в setup, промпт по измерениям | отброшен: поведение верное |
| Cowork без субагентов | оговорка «просьба, а не гарантия» уже есть | отброшен: польза мала |

Признак `delegation_mode` на поведение скилла не влияет и отложен.

## Что меняется

1. `references/profiles/coding-agents.md`, раздел Claude Code: строка про dynamic workflows. Для большой задачи с веером промпт может просить «use a workflow» и задаёт:
   - область;
   - проверку для каждого элемента;
   - как результаты сводятся;
   - правило остановки.
   Масштаб пишется словами только если его назвал пользователь. Число агентов и роли не задаются. Ключевое слово `ultracode` работает только в промпте, который ввёл человек, и не работает с `-p`. `/effort ultracode` и лимиты параллельности идут в `Recommended setup:`.
2. Реестр: в `anthropic.claude-code-model-effort.claude-code` (`builtin_tools`) добавлено `dynamic_workflows` и источник code.claude.com/docs/en/workflows с пятью цитатами в `docs/registry-evidence/anthropic.json`.
3. `docs/PROCESS.md`: новый сценарий R2 сначала прогоняется на main по 3 раза. В живой прогон идёт только тот, что на main падает хотя бы в 2 из 3.

## Источник

code.claude.com/docs/en/workflows:
- «Asking in your own words, for example "use a workflow" or "run a workflow", also works: Claude treats a direct request as the same opt-in.»
- «The keyword is an opt-in only in a prompt you type yourself»
- «Claude Code sends the guideline to Claude as advice, not a cap, so a prompt that calls for a different scale still overrides it.»

## Случаи «пройдёт / упадёт»

| Сценарий | Упадёт | Пройдёт |
|---|---|---|
| `claude-code-workflow-fanout` | нет «workflow»; нет правила остановки; «spawn/use N agents», «Role:» | есть «use a workflow», правило остановки, без числа агентов и ролей |

## Живой прогон

- Плечо «правило»: 4 ответа по сценарию. База уже снята на шаге 0 (3 ответа, 0/3).
- Соседи по одному ответу: `orchestrator-does-own-small-work`, `multi-agent-packet-not-fixed-role`.
- Итого 6 вызовов, только после разрешения владельца.

## Готово

- Ревью Fable без блокеров и важных замечаний.
- CI зелёный.
- Плечо «правило» не меньше 3 из 4, соседи без регрессии.
