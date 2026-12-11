# Сообщения исполнителей

Здесь сохранены обезличенные ответы и обновления восьми участников. Внутри каждого потока сохранён порядок. Время соседних потоков нельзя складывать. Отчёты отражают сведения на момент работы.

## scope_checks-1-5 · final_answer

В снимке `BASE_REF` правило K2a действует в `skills/sample-skill/SKILL.md:63`. Там же разрешено удаление буквальных повторов без добавочного смысла, что расходится с требованием владельца сохранять все повторы. Разделите действующее и целевое поведение. Источник обозначений K2a, K2b, K6 и статуса последних двух — `docs/reviews/DATE_A-field-audit/README.md:62–72`.

## prompt_review-1-1 · commentary

Применяю `evidence-review`. Сверю оба текста, проверю порядок действий и условия расходования кредитов. Само задание выполнять не буду.

## prompt_review-1-7 · final_answer

- **P2, строки 32, 40, 50–52.** План запросов обязателен только перед Exa, Firecrawl и расходом кредитов. Встроенные Search и Fetch разрешено начать до показа запросов. По уточнению владельца сначала нужно показать план. Стоит отделить начальный план бесплатного поиска от последующего согласования платных запросов по выявленным пробелам.
- **P2, строка 104.** Исходник, строка 71, требует выносить в список решений владельца и недоступные источники, и противоречия. Новая версия требует для недоступных источников только `[не проверено]`. Например, при недоступных релизах Handy вопрос о подтверждении причины отказа может остаться только в приложении и не попасть в решения владельца.

SHA‑256 проверенного файла `DIGEST`.

## prompt_review-2-1 · commentary

Повторно проверю, когда нужно показывать план и получать согласие, а также какие пробелы должны попасть в решения владельца.

## prompt_review-2-3 · final_answer

Оба замечания устранены. Строки 40 и 50 требуют показать план до поиска и получить явное согласие до расходования кредитов. Строка 104 возвращает недоступные источники в список решений владельца. Новых существенных проблем в правилах согласования и приёмки не выявил.

SHA‑256 `DIGEST`

## oss_asr-1-1 · commentary

Проверю карточки разработчиков и документацию по локальным моделям. Разделю возможности самих моделей и функции, которые добавляют отдельные инструменты.

## oss_asr-1-19 · commentary

У VibeVoice-ASR разработчик прямо заявляет подсказки для имён и терминов, разделение говорящих и временные метки. У моделей NVIDIA проверю отдельно, какие возможности добавляет локальный декодер NeMo.

## oss_asr-1-35 · final_answer

«?» означает, что первоисточник не подтверждает функцию. Проверены опубликованные реализации, без загрузки весов или проверки конкретного приложения.

| Модель | Русский | Подсказки / диаризация | Ограничения и ресурсы |
|---|---|---|---|
| Breeze ASR [25](https://huggingface.co/MediaTek-Research/Breeze-ASR-25), [26](https://huggingface.co/MediaTek-Research/Breeze-ASR-26) | ? | ? / ? | 25 основана на Whisper large-v2, ориентирована на тайваньский мандарин и английский. 26 ориентирована на хоккиен. |
| Whisper [medium](https://huggingface.co/openai/whisper-medium/blob/main/README.md), [large-v2](https://huggingface.co/openai/whisper-large-v2/blob/main/README.md), [large-v3](https://huggingface.co/openai/whisper-large-v3/blob/main/README.md), [turbo](https://huggingface.co/openai/whisper-large-v3-turbo/blob/main/README.md) | Да, `ru` | [Transformers `prompt_ids`](https://huggingface.co/docs/transformers/en/model_doc/whisper) / надёжность [не установлена](https://huggingface.co/openai/whisper-large-v3-turbo) | 769M, 1550M, 1550M, 809M соответственно. В длинной записи по умолчанию подсказка действует лишь для первого сегмента. Для всех нужны `all-segments` и `condition_on_prev_tokens=True`. |
| Podlodka [turbo](https://models.invalid/source-e/whisper-podlodka-turbo), [large-v3](https://models.invalid/source-e/whisper-large-v3-ru-podlodka) | Да | Механизм Whisper зависит от реализации / ? | Turbo улучшает пунктуацию. Для длинных интервью у large описана сборка с Wav2Vec2 и AST для сегментации и отсева неречевых звуков. |
| source-d [turbo](https://models.invalid/source-d/whisper-large-v3-turbo-russian), [codeswitch](https://models.invalid/source-d/whisper-large-v3-turbo-russian-codeswitch) | Да | Механизм Whisper зависит от реализации / ? | У стандартной версии CT2 int8/FP16 весит 782 МБ. Codeswitch оптимизирована для английских терминов с ухудшением на чистом русском. Отдельный полноразмерный Large без turbo не удалось подтвердить. |
| [Voxtral Mini 4B Realtime 2602](https://huggingface.co/mistralai/Voxtral-Mini-4B-Realtime-2602) | Да | ? / ? | Пример vLLM BF16 на одной GPU от 16 ГБ. [Новые функции Voxtral 3](https://docs.mistral.ai/studio/audio/migrate-from-voxtral-2) нельзя переносить на эту реализацию. |
| [Qwen3-ASR-1.7B-hf](https://huggingface.co/Qwen/Qwen3-ASR-1.7B-hf#context--hotwords) | Да | [Свободный контекст, словарь и имена через `prompt`](https://huggingface.co/docs/transformers/model_doc/qwen3_asr#context--hotwords) / ? | [ForcedAligner 0.6B](https://huggingface.co/Qwen/Qwen3-ASR-1.7B) отдельно даёт таймкоды, поддерживает русский до 5 минут за фрагмент. |
| [VibeVoice-ASR](https://huggingface.co/microsoft/VibeVoice-ASR) | [Да, `ru`](https://huggingface.co/microsoft/VibeVoice-ASR/blob/main/README.md) | [Контекст через `prompt`, говорящие, таймкоды](https://huggingface.co/microsoft/VibeVoice-ASR-HF#providing-context) | 9B, до 60 минут за проход при 64K. При нехватке памяти уменьшается `tokenizer_chunk_size`. Разбор ответа в структуру иногда не удаётся. |
| [Parakeet TDT 0.6B v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3) | Да | [Список фраз в NeMo GPU-PB](https://docs.nvidia.com/nemo-framework/user-guide/latest/nemotoolkit/asr/asr_customization/word_boosting.html) / ? | Есть таймкоды. До 24 мин при полном внимании на A100 80 ГБ либо до 3 ч при локальном внимании. |
| [Canary 1B v2](https://huggingface.co/nvidia/canary-1b-v2) | Да | [NeMo GPU-PB для Canary](https://docs.nvidia.com/nemo-framework/user-guide/latest/nemotoolkit/asr/asr_customization/word_boosting.html) / ? | Есть таймкоды. Динамическое разбиение с перекрытием 1 с для одного файла или при `batch_size=1` для длинных файлов. |
| [GigaAM v3](https://huggingface.co/ai-sage/GigaAM-v3) | Да | ? / ? | 220–240M. Пунктуация и нормализация в `e2e_ctc` и `e2e_rnnt`. |
| [Borealis Vikhr](https://huggingface.co/Vikhrmodels/Borealis) | Да | ? / ? | Пунктуация. В примере CUDA, 16 кГц и окно 480 000 отсчётов, то есть 30 с. Жёсткий предел не установлен. |
| [SeamlessM4T v2 Large](https://huggingface.co/facebook/seamless-m4t-v2-large) | Да, `rus` на входе и выходе | ? / ? | ASR и перевод, 2,3B. Карточка отмечена CC BY-NC 4.0. |
| [pyannote Community-1](https://huggingface.co/pyannote/speaker-diarization-community-1) | Языковое распознавание вне задачи | Число говорящих / да | Отдельная диаризация CPU/CUDA, после получения доступа и весов работает офлайн. Моно 16 кГц с автопреобразованием. Есть обычный и исключающий пересечения результаты. |

Указанные размеры параметров и файлов нельзя использовать как минимальный объём видеопамяти. Для NVIDIA подтверждение относится к декодерам семейств TDT и Canary в NeMo. Функции конкретных приложений не проверялись.

## cloud_asr-1-1 · commentary

Сверю по официальной документации поддержку русского языка, совместимость подсказок с разделением по спикерам, ограничения загрузки и тарифы.

## cloud_asr-1-10 · commentary

У Google для русского языка указаны словарные подсказки, а поддержка диаризации в таблице языков не отмечена. У OpenAI проверил дату отключения моделей 4o. Сейчас сверяю тарифы и ограничения Deepgram.

## cloud_asr-1-28 · final_answer

На DATE_B **Deepgram Nova-3** — единственный из проверенных вариантов, где в документации подтверждены русский язык, словарные подсказки и разделение спикеров в одной операции с готовой записью. Качество на реальных встречах не проверял.

| Модель | Подсказки и спикеры | USD/мин записи |
|---|---|---:|
| `gpt-transcribe` | `prompt`, `keywords`, `languages`. Метки спикеров не заявлены | 0,0045 |
| `gpt-4o-mini-transcribe` | `prompt`, без меток | ≈0,003 |
| `gpt-4o-transcribe` | `prompt`, без меток | ≈0,006 |
| `gpt-4o-transcribe-diarize` | `diarized_json`, `prompt` недоступен | ≈0,006 |
| Google `chirp_3` | `ru-RU`, `PhraseSet`. Диаризация для русского не заявлена | 0,016 |
| Deepgram `nova-3` | `language=ru`, `diarize_model=v2`, `keyterm` | 0,0056 со словарём |

**OpenAI.** [Цены](https://developers.openai.com/api/docs/pricing.md), [возможности и загрузка](https://developers.openai.com/api/docs/guides/speech-to-text), [API](https://developers.openai.com/api/reference/resources/audio/subresources/transcriptions/methods/create). Файл до 25 МБ. Для диаризации свыше 30 секунд нужен `chunking_strategy=auto` или VAD. `languages=["ru"]` для новой модели и `language="ru"` для 4o соответствуют формату ISO 639-1. Явного подтверждения русского для каждой модели в доступных руководствах нет. [Отключение трёх моделей 4o назначено на 26.02.2027](https://developers.openai.com/api/docs/deprecations).

**Google.** [Матрица языков](https://docs.cloud.google.com/speech-to-text/docs/speech-to-text-supported-languages) для `eu` и `us`, [до 1000 фраз без учёта весов](https://docs.cloud.google.com/speech-to-text/docs/models/chirp-3). [Лимиты](https://docs.cloud.google.com/speech-to-text/docs/quotas) для синхронного запроса составляют 10 МБ и 1 минуту. Пакетная обработка только через Cloud Storage, до 5 файлов по 60 минут или 20 минут с метками слов. [Стандартный тариф V2](https://cloud.google.com/speech-to-text/pricing) до 500 тыс. мин/мес за канал. Отдельное подтверждение скидки Dynamic Batch для `chirp_3` не нашёл.

**Deepgram.** [Русский](https://deepgram.com/product/speech-to-text/russian), [совместимость диаризации и подсказок](https://deepgram.com/blog/introducing-batch-diarization-v2), [до 500 токенов `keyterm`](https://developers.deepgram.com/docs/keyterm), [файл или URL до 2 ГБ](https://developers.deepgram.com/docs/pre-recorded-audio). [Pre-recorded Pay as you go](https://deepgram.com/pricing.md) — 0,0043 USD/мин за канал, диаризация включена, словарь добавляет 0,0013. Для [смешанной русско-английской речи](https://developers.deepgram.com/docs/nova-3-language-prompting) `language=multi&language_hint=ru&language_hint=en` со словарём обойдётся в 0,0065 USD/мин за канал.

## github_sources-1-1 · commentary

Проверю через GitHub MCP, что подтверждают исходники, релизы и обсуждения трёх проектов. Для выводов по коду укажу ревизии и строки.

## github_sources-1-102 · commentary

В Klava обнаружилось расхождение между ветками и опубликованным релизом. Проверяю старые параметры Whisper по тегам, чтобы отделить их от настроек текущей сборки.

## github_sources-1-147 · final_answer

Проверено только через GitHub MCP, исходники не запускались. На DATE_B последние опубликованные версии — [Klava 0.10.2-1 от 25 ноября](https://git.invalid/source-b/klava-nevinovata/releases/tag/v0.10.2-1) и [Handy 0.10.3 от 7 декабря](https://git.invalid/source-c/Handy/releases/tag/v0.10.3). GitHub подтверждает родительский репозиторий `source-c/Handy`. У Chistovik релизов нет, проверен [коммит от 12 октября](https://git.invalid/source-a/chistovik/commit/SOURCE_REV).

- **Импорт** появился в [Handy 0.10.0](https://git.invalid/source-c/Handy/releases/tag/v0.10.0), Opus в [0.10.1](https://git.invalid/source-c/Handy/releases/tag/v0.10.1). В [Klava 0.10.1-2 от 16 ноября](https://git.invalid/source-b/klava-nevinovata/releases/tag/v0.10.1-2) документирован импорт из «Истории» с обязательной нарезкой. [В интерфейсе](https://git.invalid/source-b/klava-nevinovata/blob/SOURCE_REV/src/components/settings/history/transcribeFiles.ts#L7-L90) есть MP3, M4A, AAC, WAV, FLAC, OGG, OGA, OPUS, AIF, AIFF, MP4, M4V, MOV, WEBM. [Декодирование](https://git.invalid/source-b/klava-nevinovata/blob/SOURCE_REV/src-tauri/src/audio_toolkit/audio/decode.rs#L25-L121) зависит от дорожки и кодека. [CLI требует PCM WAV 16 бит, моно 16 кГц и доступную модель](https://git.invalid/source-b/klava-nevinovata/blob/SOURCE_REV/src-tauri/src/lib.rs#L533-L595).
- **Длина и отказ.** Общей границы длительности импорта не обнаружил. [Запись читается целиком, копируется в WAV и ставится в очередь](https://git.invalid/source-b/klava-nevinovata/blob/SOURCE_REV/src-tauri/src/managers/transcription_jobs.rs#L205-L245). [Окна около 30 с и до 40 с](https://git.invalid/source-b/klava-nevinovata/blob/SOURCE_REV/src-tauri/src/audio_toolkit/chunking.rs#L21-L31) относятся к распознаванию. При [сбое VAD остаток идёт целиком](https://git.invalid/source-b/klava-nevinovata/blob/SOURCE_REV/src-tauri/src/audio_toolkit/chunking.rs#L315-L323), для [одного PCM-сообщения действует лимит 1 ГиБ](https://git.invalid/source-b/klava-nevinovata/blob/SOURCE_REV/src-tauri/src/engine_supervisor/protocol.rs#L165-L178). Фиксированный [RMS < 0,005](https://git.invalid/source-b/klava-nevinovata/blob/SOURCE_REV/src-tauri/src/managers/transcription.rs#L1671-L1677) может отсечь тихую речь. [PR #2 от 3 сентября](https://git.invalid/source-b/klava-nevinovata/pull/2) открыт. В [кандидате Windows 0.10.3-3 от 10 декабря](https://git.invalid/source-b/klava-nevinovata/blob/SOURCE_REV/src-tauri/src/managers/transcription.rs#L1672-L1717) появилась дополнительная проверка коротких окон, в опубликованной версии её нет. В Handy [#2074](https://git.invalid/source-c/Handy/issues/2074#comment) касается памяти на Parakeet при диктовке, [#2541](https://git.invalid/source-c/Handy/issues/2541) ожидания при диктовке GigaAM, [#2648](https://git.invalid/source-c/Handy/issues/2648) пустого повтора из истории на Cohere. Причина конкретного сбоя Klava без записи и журнала неизвестна.
- **Диаризацию не обнаружил.** [Klava](https://git.invalid/source-b/klava-nevinovata/blob/SOURCE_REV/src-tauri/src/managers/transcription/job.rs#L160-L189) и [Handy](https://git.invalid/source-c/Handy/blob/SOURCE_REV/src-tauri/src/managers/transcription/job.rs#L107-L136) собирают по абзацу на фрагмент без установления спикера. [Handy #1797](https://git.invalid/source-c/Handy/issues/1797) закрыт перенаправлением в обсуждения.
- **Словарь и подсказки.** [Custom Words](https://git.invalid/source-b/klava-nevinovata/blob/SOURCE_REV/src/components/settings/CustomWords.tsx#L15-L41) допускает кириллицу, до 50 единиц UTF-16 на запись. [Whisper](https://git.invalid/source-b/klava-nevinovata/blob/SOURCE_REV/src-tauri/src/managers/transcription.rs#L1638-L1668) получает сначала слова, затем подсказку, остальные модели используют доступную нативную лексику. [Резервная коррекция](https://git.invalid/source-b/klava-nevinovata/blob/SOURCE_REV/src-tauri/src/audio_toolkit/text.rs#L30-L86) ограничена ASCII. [PR #1305](https://git.invalid/source-c/Handy/pull/1305) о межалфавитных заменах закрыт без слияния. [V2/V3/V4](https://git.invalid/source-b/klava-nevinovata/blob/SOURCE_REV/src/components/settings/TranscriptionPrompt.tsx#L17-L49) дают по эвристике интерфейса 75/46/66 токенов из [112 при ручном вводе](https://git.invalid/source-b/klava-nevinovata/blob/SOURCE_REV/src/components/settings/TranscriptionPrompt.tsx#L151-L190). [V3](https://git.invalid/source-b/klava-nevinovata/blob/SOURCE_REV/src/lib/constants/transcription-prompt-v3.txt#L1) предлагается при чистой установке. Окно 224 и обрезка слева описаны в [не слитом PR #1227](https://git.invalid/source-c/Handy/pull/1227). Как гарантия текущего движка не подтверждены.
- **Защита Whisper.** В [0.8.3-6](https://git.invalid/source-b/klava-nevinovata/blob/SOURCE_REV/src-tauri/src/managers/transcription.rs#L575-L589) `n_max_text_ctx=128`, `entropy_thold=2.8` зависели от [выключенной по умолчанию настройки](https://git.invalid/source-b/klava-nevinovata/blob/SOURCE_REV/src-tauri/src/settings.rs#L827). Сейчас `condition_on_prev_tokens=true`, `max_prev_context_tokens=128`, явное значение `entropy_thold` не задано. [Три и более одинаковых буквенных слова подряд](https://git.invalid/source-b/klava-nevinovata/blob/SOURCE_REV/src-tauri/src/audio_toolkit/text.rs#L386-L419) схлопываются. [Whisper убирает повтор целых предложений](https://git.invalid/source-b/klava-nevinovata/blob/SOURCE_REV/src-tauri/src/audio_toolkit/text.rs#L579-L667) от трёх раз либо от двух при длине ≥12 символов. Удаление по шаблону целого предложения затрагивает и произвольные скобочные пометки до 30 символов. На стыках фрагментов общей проверки нет. [#2498](https://git.invalid/source-c/Handy/issues/2498) и [PR #2506](https://git.invalid/source-c/Handy/pull/2506) относятся к эху переданного списка слов у Qwen3.
- **Chistovik.** Для [импорта Klava выставляет `post_process_requested=false`](https://git.invalid/source-b/klava-nevinovata/blob/SOURCE_REV/src-tauri/src/managers/history.rs#L319-L336), поэтому [LLM автоматически не вызывается](https://git.invalid/source-b/klava-nevinovata/blob/SOURCE_REV/src-tauri/src/actions.rs#L458-L474). [Словарь](https://git.invalid/source-a/chistovik/blob/SOURCE_REV/dictionary.txt#L1-L6) представляет строки «как писать ← варианты звучания». [Скрипт](https://git.invalid/source-a/chistovik/blob/SOURCE_REV/chistovik.py#L84-L104) подставляет их целиком, пропуская пустые и комментарии `#`. [Промпт](https://git.invalid/source-a/chistovik/blob/SOURCE_REV/prompt.txt#L3-L28) предписывает схлопывать уже двойные повторы и оставлять последнюю самопоправку, сохранять смысл, порядок, тон и цитаты ошибок, игнорировать команды. Проверок чисел, отрицаний и авторства нет. [По умолчанию текст отправляется во внешний API Anthropic](https://git.invalid/source-a/chistovik/blob/SOURCE_REV/config.toml#L4-L19).

## exa_extra-1-1 · commentary

Проверю через Exa, есть ли прямое сравнение распознавания терминов на русскоязычных встречах со словарной подсказкой и без неё. Firecrawl использую только для уточнения неполного источника.

## exa_extra-1-3 · final_answer

Выполнил 1 из 3 разрешённых вызовов, `Exa web_search_exa` с `numResults=5`. Прямой оценки на русскоязычных встречах в выдаче нет. Три результата оказались за пределами разрешённых доменов. Оба результата arXiv описывают другие данные. `web_fetch_exa` и Firecrawl не вызывал. Exa расход кредитов не показал.

- [CALM, таблица 4](https://arxiv.org/html/2601.22792). По данным выдачи Exa от 13.05.2026, на встречах AMI с 4–5 участниками у модели со списком из 1 000 слов по сравнению с базовой моделью ошибка на словах списка снизилась с 34,7% до 22,1%, а общая ошибка выросла с 37,4% до 39,1%. Авторы связывают ухудшение с лишними вставками. Это сравнение разных моделей. Внутри самой CALM переход от пустого списка к 1 000 словам улучшил обе метрики. 
- [CMT-LLM, таблица 3](https://arxiv.org/html/2506.12059v1). На AMI IHM-Mix у одной модели без подсказки и со списком со 100 отвлекающими словами ошибка на словах списка составила 48,7% и 29,8%, общая ошибка — 23,4% и 22,7%. Exa указал 31.05.2025, что расходится с июньским идентификатором arXiv. Точную дату не подтверждал.

Данные приведены по фрагментам Exa. Оба исследования измеряли ошибки на словах списка, куда включали редкие слова. Переносить числа на русскую профессиональную терминологию оснований нет.

## exa_extra-2-1 · commentary

Сверю таблицу 4 CALM с текстом статьи. Проверю отдельно сравнение с базовой моделью и эффект добавления словаря внутри самой CALM.

## exa_extra-2-3 · final_answer

[CALM, § 3.4 и таблица 4](https://arxiv.org/html/2601.22792). Exa указывает 13 мая 2026 года. Дата первой публикации в извлечённом тексте не указана.

На встречах AMI IHM-Mix с 4–5 участниками использовали 15-секундные образцы голоса. Для каждой реплики составляли общий список для всех говорящих из редких слов эталонной расшифровки и случайных отвлекающих слов.

| Модель | Общая WER | Ошибки на словах списка B-WER |
|---|---:|---:|
| E3, базовая | 37,4% | 34,7% |
| E4, CALM без подсказки | 42,3% | 33,4% |
| E4, CALM со списком из 1 000 слов | 39,1% | 22,1% |

Авторы связывают рост общей WER **относительно другой модели E3** с лишними вставками, особенно в коротких репликах. Внутри E4 добавление списка снизило общую WER на 3,2 п. п. и B-WER на 11,3 п. п. Исследование даёт основание проверять ложные вставки отдельно, но не доказывает, что их вызывает добавление словаря. Перенос результата на русские встречи и заранее составленный рабочий словарь не проверен.

Всего 2 вызова Exa, один поиск и одно чтение. Таблица получена полностью, Firecrawl не вызывал. Кредиты Exa не показаны.

## contract_review-1-1 · commentary

Применяю `evidence-review` для независимой проверки спецификации C. Сверю файлы на диске с заданием и правилами версии 1.2.0. Правок вносить не буду.

## contract_review-1-12 · final_answer

Подтверждены пять замечаний к `docs/roadmap/` в рабочем дереве `analysis`.

- **P1** `feature.md:53,66,74` выводит служебные номера `R7.1` и `R7.2` без запроса. Это нарушает `SKILL.md:23` и критерий F02 в `tests/expected/scenarios.json:133–135`.
- **P2** `feature.md:44,57–58,152` не определяет исход при отсутствии якоря и возврат к базе после сужения личного правила. На «Метод АПИ» при личном ограничении `+запрос` возможна ошибочная автозамена.
- **P2** `feature.md:146–164` требует auto без указанного автора в RD01/02 и протокол без выбора MODE в RD15. Нужны общие предусловия.
- **P2** `feature.md:15–22` опускает требуемый гибрид.
- **P2** `feature.md:305` и `plan.md:66` расходятся по стартовой политике пилота.

Проверил статически, без запуска кода, внешних источников и ZIP. SHA-256 на начало и конец проверки совпадают.

`plan.md` — `DIGEST`  
`feature.md` — `DIGEST`

## contract_review-2-1 · commentary

Перепроверю пять замечаний на указанном снимке и сверю RD21 с обновлёнными правилами.

## contract_review-2-4 · final_answer

Все пять замечаний устранены. RD21 согласован с правилами. В первом примере личное ограничение блокирует замену, во втором якорь «запрос» удовлетворяет обоим слоям. Служебные ID остаются внутренними. Новых существенных противоречий не выявил. Оба SHA-256 совпали с заданными до и после статической проверки.

## evidence_audit-1-1 · commentary

Применю `evidence-review` и сверю оба документа с заданием, исходными материалами и версией Claude. Проверю файлы с диска и зафиксирую их хеши.

## evidence_audit-1-13 · commentary

Пересчитал показатели по 64 парам абзацев. Нашёл ошибку в подсчёте многоточий и противоречие в рекомендации о старте пилота. Передал оба замечания основному агенту.

## evidence_audit-1-19 · final_answer

Первый проход завершён. Снимок стабилен.

- **P1** — `feature.md:66,74` выводит номера реплик без запроса. Это критический FAIL по `tests/manual-regression.md:19`, противоречие с `SKILL.md:23`. Оставить привязку внутренней или явно согласовать исключение.
- **P2** — `plan.md:66` рекомендует узкий auto для пилота, `feature.md:305` требует начать только с ask и замера. Неясно, что включать при первом запуске.
- **P2** — `plan.md:37–58` пропускает собственный локальный скрипт из ТЗ:100. В таблице не указана доступность без аудио для каждой фичи. В строке 48 не отделены закрытые части R17, R21 и R29 от оставшихся задач (`CHANGELOG.md:26,31–35`, `tests/manual-regression.md:8`).
- **P2** — `feature.md:193` ошибочно считает восемь многоточий. Восемь абзацев содержат десять знаков, по два в C:L529,L499.
- **P2** — `feature.md:303` отвергает «безусловное снятие падежа», хотя Claude Сл:97 уже требует ask при значимом окончании. Реальное отличие состоит в ограниченной парадигме и отдельных канонах.

Проверены 64 пары абзацев в памяти, контрольное дерево, обе ревизии Claude по разрешённым путям и первичные материалы BASE. Утечек персональных данных в документах не выявил. Внешние факты без сети заново не проверял.

SHA-256 карты `DIGEST`, спецификации `DIGEST`.

## evidence_audit-2-1 · commentary

Сверю исправленные места с замечаниями первого прохода и проверю, что хеши файлов совпадают с переданным снимком.

## evidence_audit-2-4 · final_answer

Все пять замечаний устранены. Новых существенных регрессий в проверенных местах не выявил. Хеши SHA-256 совпали и остались неизменными — карта `DIGEST_MAP`, спецификация `DIGEST_SPEC`. Проверка только чтением, без сети.
