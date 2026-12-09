# 0007. Claude Managed Agents: системный промпт агента и маршрут

**Date**: 2026-12-09
**Status**: Принята, уровень R2. Выбор владельца: карточка 2026-12-09 «Сверить с докой и починить». Черновик, ревью Fable (1 раунд) и шаг 0: project files `research/managed-agents/`.

## Проблема

1. Маршрут `managed-agents` ничего не выбирал: единственный кандидат — бета-запись среды, а дефолтом может быть только production (SKILL.md, раздел о маршрутах). `pm-load.js route managed-agents` давал `selected: null`, и промпт для CMA шёл без записи модели.
2. Скилл противоречил сам себе. tool-profiles.md называл CMA средой, где «the templates forbid scripting a topology», а hosted-text.md и agentic.md вели CMA через Template P.

## Документация (multiagent-orchestration и overview, 2026-12-09)

- «You decide which of these the agent can use, and the agent determines when to use them. To guide that choice, tell the agent in its system prompt when to use a workflow run.»
- Пример системного промпта координатора: «You coordinate engineering work. Delegate code review to the reviewer agent and test writing to the test agent.» Разводить работу по своим агентам в промпте можно, поэтому «шаблоны запрещают топологию» для CMA неверно.
- Predefined agent «uses its own configuration: model, system prompt, tools, MCP servers, and skills». «To limit an agent’s access, declare only the servers it needs in its agent definition. You can’t limit an inline agent this way.»
- supportedModels страницы перечисляет все текущие модели Claude, в том числе все API-записи маршрута `claude`.

## Шаг 0 (main 8b6a312, 6 вызовов)

Когда делегировать и кому из своих агентов что отдавать, main пишет верно (3/3 и 3/3 по чтению ответов). Промахи: запись маршрута не выбрана (в 3 из 6 ответов это сказано прямо), workflow run в теле промпта не назван (3 из 3), пакет для своих агентов перечисляет инструменты (2 из 3). Отчёт: `research/managed-agents/step0-report.md`.

## Решение

1. Маршрут по образцу `openai-multi-agent`: дефолт `anthropic.claude-opus-5-5.api`, кандидаты — API-записи маршрута `claude`, запись среды в `capability_record_ids`. Пин в test-registry.js, контракт в test-contracts.js.
2. hosted-text.md, раздел CMA, три пункта: промпт — `system` агента сессии; при типе `multiagent_20261001` он называет задачи для workflow run и мелкие задачи, которые агент делает сам, без пакетов на агентов run. Своим агентам из `subagents.predefined_agents` работа идёт прямым делегированием, run берёт только `workflows.predefined_agents` или inline. Пакет для своего агента без allowed-tools (его определение и есть ограничение, в `Recommended setup:`), пакет inline-агента строку инструментов сохраняет.
3. templates.md: в Template P и у Managed Agents worker contract — для своих (predefined) агентов CMA без **Allowed tools**; в carve-out vendor-managed — фраза, что CMA под него не подпадает.
4. tool-profiles.md и причина в v142-binding-audit.js: CMA — среда агента, а не репозиторий; когда делегировать или запускать run, решает агент, системный промпт говорит, когда нужен run.

Не меняется: agentic.md (режим `multi-agent root` остаётся верным), 8 старых CMA-сценариев, SKILL.md.

Ревью Fable раунд 2 (по диффу PR): блокеров нет; 5 важных (inline-агент без своего промпта, условия run, узость правила Allowed tools, contract воркера, carve-out) исправлены после живого прогона уточнением текста.

## Сценарии

- `cma-when-to-run`: промпт называет запуск workflow run и работу «сам». На main 0/3 по первому ассерту.
- `cma-predefined-specialists`: нет строки `Allowed tools:` / `Инструменты:` в пакетах. На main нарушено 2/3.
- Соседи (по 1 ответу): plan-big-execute-small, worker-contract-mirror, delegation-granularity, multi-agent-root-mode-line, advisor-cost-knobs.

## Живой прогон (39 вызовов, sonnet-5-5)

- cma-when-to-run: 10/10 против 0/10 в базе, интервалы Вильсона не пересекаются.
- cma-predefined-specialists: 10/10 против 5/10, интервалы пересекаются (0,72–1,00 и 0,24–0,76), эффект по правилу остановки не доказан; мерж не блокирует.
- Строка `Recommended setup:` 20/20 против 9/14. Ответы на 6% короче.
- Соседи: 1 PASS, 4 падения хрупких ассертов при верном поведении (отчёт `research/managed-agents/live-report.md`).

## Открыто

- Маршруты `advisor` и `advisor tool` тоже дают `selected: null` (то же устройство, отдельная работа).
