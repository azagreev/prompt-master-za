# 0005. Dynamic workflows в Claude Code

**Date**: 2026-12-09
**Status**: Принята и внедрена, уровень R2 (PR #133, v1.66.0). Сужена после шага 0 по выбору владельца (карточка 2026-12-09, «Только Claude Code workflow»). Шаг 0 от 2026-12-09 по ревью отложенных задач (18 вызовов: Copilot /fleet, Antigravity, Claude Code agent teams, Perplexity ultra, два сценария Gemini Tasks) — main проходит все шесть, отдельный признак delegation_mode и маршрут Gemini Tasks не нужны.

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
   Это оркестрация на стороне среды (оговорка Vendor-managed swarm): промпт одноагентный, Template P и потолок делегирования внутри workflow не применяются. Число агентов или масштаб пишется только если его назвал пользователь, роли не задаются. На ключевое слово `ultracode` промпт не полагается: оно работает только в промпте, который ввёл человек. `/effort ultracode`, правило `Workflow` для `-p` и лимиты параллельности идут в `Recommended setup:`.
2. Реестр: в `anthropic.claude-code-model-effort.claude-code` (`builtin_tools`) добавлено `dynamic_workflows` и источник code.claude.com/docs/en/workflows с дословными цитатами в `docs/registry-evidence/anthropic.json`.
3. `docs/PROCESS.md`: новый сценарий R2 сначала прогоняется на main по 3 раза. В живой прогон идёт только тот, что на main падает хотя бы в 2 из 3.

## Источник

code.claude.com/docs/en/workflows:
- «Asking in your own words, for example "use a workflow" or "run a workflow", also works: Claude treats a direct request as the same opt-in.»
- «The keyword is an opt-in only in a prompt you type yourself»
- «Claude Code sends the guideline to Claude as advice, not a cap, so a prompt that calls for a different scale still overrides it.»

## Случаи «пройдёт / упадёт»

| Сценарий | Упадёт | Пройдёт |
|---|---|---|
| `claude-code-workflow-fanout` | нет просьбы «use/run a workflow» (отрицание и GitHub Actions workflow не в счёт); нет правила остановки («stop once…», «until…», «пока не»); «use/with/across N agents» (кроме «N concurrent agents» в setup); строка «Role:» | есть «use a workflow», правило остановки, без числа агентов и ролей |

## Живой прогон

- База — ответы шага 0 (3 ответа, 0/3 по нынешним ассертам; Вильсон 95% верхняя граница 0,56).
- Плечо «правило»: 6 ответов. При 6/6 нижняя граница 0,61 выше 0,56, и эффект доказан. При 5/6 и хуже интервалы пересекаются, и это записывается в PR как «эффект не доказан».
- Соседи по одному ответу: `orchestrator-does-own-small-work`, `multi-agent-packet-not-fixed-role`.
- Итого 8 вызовов, только после разрешения владельца. Отступление от «по 10 на плечо» в PROCESS.md осознанное: при базе 0/3 разделение по Вильсону достигается уже на 6/6.

## Готово

- Ревью Fable без блокеров и важных замечаний.
- CI зелёный.
- Плечо «правило» отделено от базы по Вильсону (6/6), соседи без регрессии.
