# Независимое ревью Astra Max — исходный снимок

Ревьюер: новый `/root/astra_cleanup_review`; `gpt-6-astra`, effort `max`, `fork_turns: none`. Агент получил требования, пути и diff без истории обсуждения и предыдущих выводов. Ревью read-only; реальный Claude не запускался.

Итог: два замечания P2 к новым регрессиям. В текущем runtime ослабления защитных правил не обнаружено.

## P2-1: Проверять approval boundary в загружаемой секции

В `scripts/test-contracts.js:235` checker искал полный approval paragraph во всём `agentic.md`. Мутация переноса абзаца `Executor models cannot self-approve ... Gate exactly there.` из Risk Ladder в новый `## Unselected Appendix` принималась. Реальный loader секции Risk Ladder после переноса уже не возвращал этот абзац.

Требуемое исправление: извлечь Risk Ladder, проверять абзац в нём и добавить регрессию перемещения между разделами.

## P2-2: Проверять фактические цели указателей

Проверки около строк 267 и 313 принимали:

- `section references/agentic.md "Canonical Trust Boundary"` → `section references/quality-gate.md "Canonical Trust Boundary"`;
- `also load [references/agentic.md](references/agentic.md)` → `also load [references/agentic.md](references/templates.md)`.

Требуемое исправление: проверять файл и заголовок команды, действительный Markdown href, обязательность загрузки, а также независимые мутации каждой цели.

## Проверки ревьюера

- `node scripts/test-contracts.js`: 16/16, 38 встроенных мутаций отклонены.
- `node scripts/test-codex-layout.js --plugin-root plugins/prompt-master`: 51 файл, body 23 187/24 000.
- Read-only Node/VM: три подмены принимались checker; настоящие scanMarkdown/sliceSection и section подтверждали потерю загрузки.
- Facts и profiles: 27/27 файлов побайтно совпали с e6008711c677646fffc1963d36c9fd4fff8ead4f.
- Других actionable findings в установленном-каталоге validator и документации не найдено.

Эта версия отчёта фиксирует исходные находки. Окончательный статус исправлений и повторного независимого ревью хранится в core-cleanup-verification.json.
