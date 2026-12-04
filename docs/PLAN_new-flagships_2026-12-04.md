# План: новые флагманы в реестре (волна после refresh 2026-12-04)

Refresh v1.54.0 (PR #33) подтвердил старые записи, но не добавил модели, которые вендоры
выпустили после прошлой волны. Из-за этого дефолты нескольких алиасов указывают на
предыдущее поколение, а две записи GPT-6.1 Sol истекают 2026-12-14 без цитат.

## Объём

| Вендор | Добавить записи | Сменить дефолт |
|---|---|---|
| Anthropic | Claude Sonnet 5.5, Haiku 5.5 (api); Mythos 5.2 (api, verification); Fable 5.2 (app) | нет: вендор по-прежнему рекомендует Opus 5.5 |
| OpenAI | GPT-6.2 Astra, GPT-6.2 Sol (api, app, codex); GPT-6.1 Terra (api, codex); gpt-image-2.6-sunburst / -flare | `chatgpt work`, `codex`, `openai-*`, `gpt-image` — на то, что рекомендует вендор |
| Google | Gemini 3.8 Flash; Gemini 4 (линейка из каталога: hydrogen, neon, carbon); Nano Banana 2.1 | `gemini`, `google`, `antigravity`, `nano banana` |
| xAI | Grok 4.7; Grok Imagine Image 2.0; Grok Imagine Video 1.5 Lite | `grok`, `xai` |
| Z.AI | GLM-5.4 (api, coding plan); GLM-5.3-FlashX | `glm`, `zai`, `bigmodel`, `z.ai`, `zhipu` |
| Moonshot | Kimi K3.1 Pro (+ highspeed) | `kimi`, `moonshot` |
| Gamma | Gamma 5 Agent API | по рекомендации вендора |
| Медиа | FLUX 3 Image / Klein / Video; Seedance 2.5 (+ flash), Seedream 5.5; Kling 4.0 (+ flash); Luma Uni-1 | только где старый дефолт больше не рекомендуется |

Вне объёма (записать как осознанный пробел): TTS, live/realtime, voice, embeddings, transcribe,
robotics, cyber-модели, Genie, Lyria, Stable Audio, сторонние модели в каталогах Runway/Perplexity.

Записи GPT-6.1 Sol app/codex: подтвердить заново или, если 6.2 Sol стал дефолтом Work/Codex и
страницы больше не подтверждают их claims, перевести в legacy с цитатой.

## Как

1. Параллельно по группам вендоров (субагенты), источники в порядке: MCP документации вендора →
   WebFetch с дословными выдержками → Firecrawl. Anthropic — `.md`-двойники через curl.
2. Каждая новая запись строится по образцу ближайшей записи того же вендора и поверхности,
   но каждое значение берётся из страницы именно этой модели. Ключи claims — только из enum
   `facts/schema.json`. ID записей новые, старые не переименовываются.
3. Для каждой записи сразу пишутся цитаты в `docs/registry-evidence/<vendor>.json`.
4. Роутинг (`facts/index.json`), закрепления дефолтов в `scripts/test-registry.js`,
   `docs/sources.md`, `CHANGELOG.md` сводит интегратор.

## Критерии приёмки

1. **Доказательность.** У каждой новой записи есть цитата для каждого URL в `source[]`, и цитаты
   вместе покрывают все поля `supports`. `check-registry-sources.js` — 0 ошибок; у новых записей
   нет предупреждений о непокрытых источниках. `last_verified` = дата сверки.
2. **Идентификаторы.** `model_id` подтверждён каталогом моделей, API-справочником или прайсом,
   а не только гайдом по фичам. Ни одно значение не взято у соседней модели.
3. **Каналы.** `channel` и `availability` записаны так, как их называет вендор (preview,
   verification required, account gated). Дефолт алиаса — только production + public.
4. **Роутинг.** Каждая новая запись достижима из `index.json`. Дефолт каждого затронутого
   алиаса — модель, которую вендор сейчас рекомендует, с цитатой; все дефолты закреплены в
   `PINNED_DEFAULTS`.
5. **Свежесть.** `validate-registry.js --horizon 14`: 0 ошибок и ни одного предупреждения у
   production-записей (в том числе GPT-6.1 Sol больше не истекает 2026-12-14 без цитат).
6. **Тесты.** `test-safe.js` зелёный (локально без трёх pwsh-проверок), CI зелёный на PR.
   Паритет семейств (T-14) не ослаблен: различия внутри семьи — только через
   `FAMILY_CLAIM_EXCEPTIONS` с конкретной причиной со страницы.
7. **Документация.** `docs/sources.md`: что добавлено, какие страницы цитируются, что осталось
   пробелом и почему. Запись в `CHANGELOG.md` (Unreleased). Релиз и тег — только по отдельной просьбе.
8. **Ревью.** Находки Codex по PR #33 и по новому PR разобраны: исправлены или отвечены.
