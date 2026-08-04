# Матрица трассируемости — v1.40.0

Правила: §4 плана ([PLAN_opus5_2026-08-04.md](../../PLAN_opus5_2026-08-04.md)). Тип доказательства: **П** = поведенческое (live golden-сценарий + офлайн-фикстура), **С** = структурное (офлайн-валидатор/проверка). Строки `deferred`/`dropped`/`waiver` — по правилам §3/§9.2-1.

## Активные позиции

| ID | Находка | Файлы | Критерий приёмки | Тест (доказательство) | Коммит |
|---|---|---|---|---|---|
| O5-01 | отчёт §2.7/2.10/§4 | facts/anthropic.json | W1-1..6 | С: validate-registry (112 записей), test-registry 56/56; каждый source-URL открыт в сессии | 84cf31e |
| O5-02 | отчёт §5 №2 | facts/index.json | W1-2/4/5 | С: блок anthropic-opus5-routing (8 алиасов default+candidate), мутация legacy-routing-default | 84cf31e |
| O5-03 | отчёт §5 №3 | facts/anthropic.json | W1-5/6 | С: ассерции channel=legacy + not-a-default; overview-источник для channel | 84cf31e |
| O5-06 | отчёт §2.4/2.1 | SKILL.md (Model-fit) | W3-2/3/5/6 | П: live w140-no-redundant-verification PASS 99.6s + фикстуры; M-VERIFY отклоняется | 1c5d2da |
| O5-07 | отчёт §2.2/2.3/2.4 | templates.md (Template M) | W3-2/3/6 | П: M-NARR/M-LEN + w140-explicit-length-control PASS 53.6s | 1c5d2da |
| O5-08 | PM-038 | references/agentic.md | `! grep -q "Opus 4\.7/4\.8"` → exit 0 | С: grep-критерий | fddcd31 |
| O5-09 | PM-038 | README.md, README.ru.md | `! grep -q "Opus 4.7 / 4.8"` → exit 0 | С: grep-критерий (ru включён как та же точка касания) | fddcd31 |
| O5-10 | отчёт §2.2–2.6 | profiles/coding-agents.md | W3-2/3/6 | П: EVAL-PP-01 ассерты + live w140-* | 1c5d2da |
| O5-11 | отчёт §2.1/2.4 | profiles/hosted-text.md | W3-6 | П: EVAL-PP-01 + M-LEN | 1c5d2da |
| O5-12 | отчёт §2.4/2.11 + D3 | patterns/evaluation-review.md | W5-1/2 | С: validate-patterns, contracts 10/10; семантические контракты PM-052/055 | 312bf3f |
| O5-13 | отчёт §2.5 | patterns/orchestration.md | W5-1/2 | С: pattern-тесты; контракт PM-061 | 4709af1 |
| O5-14 | отчёт §2.2/2.3/2.4 | 15 файлов (PM-064/065/066) | W5-1..5 | С: 50/50 тестов, 66==66 счётчики, related двусторонни (PM-033↔065), 3 мутации new-id-* | d5a1b7b |
| O5-15 | models-overview (effort note) | facts/anthropic.json | W1-6 | С: validate-registry; источник overview добавлен | 84cf31e |
| O5-16 | процесс | docs/REFRESH_CHECKLIST.md | контент-ревью (санкционированное «глазами», §5.1) | С: секция Opus 5 + beta-заголовки с 14-дневным правилом | W6 |
| O5-17 | процесс | CHANGELOG.md, plugin.json ×2, release-evidence | lint version-consistency → 0 errors | С: lint | W6 |
| O5-18 | ревью F2 (вне исследования) | scripts/test-registry.js | W1-2/4 | С: 56/56 incl. блок ассерций; dev-чек «сломай дефолт → падает» пройден при создании | 84cf31e |
| O5-19 | ревью F5 (вне исследования) | tests/skill-evals/*, scripts/skill-eval-core.js, test-skill-evals.js | W3-2 | С+П: 8 cases/13 мутаций; семантический dev-чек (M-VERIFY позитивной → suite падает именно на chk_pp01_a1) | 9f82746 |
| O5-20 | ревью F3 (вне исследования) | tests/golden/offline-fixtures.json | W3-4 | С: test-golden-regex 107/107; CC-подмножество 23/23, missing:[] | 9f82746 |
| O5-21 | требование 9 (вне исследования) | scripts/test-safe.js, test-safe-self.js | W2-1..6 | С: критерии 1–4,6 PASS (3× подряд jobs-4; self 17/17; дефолт байт-в-байт по diff). **Критерий 5 — WAIVER**: измеренный потолок хоста 1.48× (2 vCPU) < требуемых 1.67× — недостижим любой реализацией; флаг в гейтах релиза не используется; информационно: jobs-4 на carrier = 19/19 за 45s | c4e3cdc, 46cde70 |
| O5-22 | ревью R4 (вне исследования) | tests/golden/scenarios.json | W1-9 | С: **закрыт no-op** — список (б) инвентаризации пуст, ни один сценарий не ассертил старый дефолт; доказательство golden-inventory.json | — (no-op) |

## Отложенные

| ID | Статус | Основание |
|---|---|---|
| O5-04 | deferred:D2 | правка facts/schema.json отложена решением D2; волны не имеет |
| O5-05 | deferred:D4 | Recency Zone не тронута (проверено: `git diff 09834c2 HEAD -- SKILL.md` — 0 совпадений по зоне) |

## Пред-волна W0.5 (Refs: D-001)

13 протухших записей ре-верифицированы по источникам: 2 содержательных дрифта исправлено (deepseek effort values; managed-agents availability+delegation), 3 неподтверждаемых claim удалено (advisor platforms ×2, openai tool_type), 1 запись retired (dall-e-2 variations), 10 подтверждено (включая дословную цитату SD 3.0 из рендер-фетча SPA). Коммиты: 4385fc8, ab5653d, aef6790. Гейт: 18/19 → 19/19.

## Инциденты и девиации

- D-001..D-008c — [defects.jsonl](defects.jsonl) + [root-cause.md](root-cause.md); все закрыты или переведены в follow-ups.
- DEV-001..005 — [loop-state](../../loop-state_opus5-plan.json): инлайн-исполнение W0d/W0.5/W1/W4 обосновано PM-061 (один последовательный пакет), W2/W3/W5 исполнены worktree-агентами по плану.
- Внезоновые правки агентов W5 (6 файлов) и W3 (schemas/counters, Session Strategy) раскрыты в их отчётах и приняты оркестратором: механические следствия критериев либо прецедент W1-8.

## Признанный долг (вне релизного гейта)

- **Фикстуры:** 31 из 86 golden-сценариев без офлайн-фикстуры (все вне Claude-Code-подмножества; список — в defects/evidence). CC-подмножество и все изменённые сценарии покрыты.
- **F-001:** deepseek-chat/deepseek-reasoner исчезли из API-референса — записи deepseek[2,3] формально свежи, фактически стухли; ждёт решения владельца.
- **F-002:** run-golden.js:214 классифицирует ENV_ERROR только по stderr, «Not logged in» уходит в stdout → маскируется под MODEL_ERROR (предложение: O5-23).
- **F-003:** wall-clock-ассерт suiteTimeout-кейса в test-run-golden-safe.js (D-008c) — кандидат на событийную закалку по образцу фикса D-007.
- **A2, версионный путь CLI:** живой раннер прибит к `claude-code\2.1.219` в MSIX LocalCache — перерезолвить после обновления Claude Desktop.
