<#
.SYNOPSIS
    Синхронно поднимает версию Prompt Master во всех источниках правды.

.DESCRIPTION
    Версия скилла живёт в нескольких файлах, которые легко рассинхронить.
    Список этих файлов имеет ровно один дом — scripts/lib/release-state.js
    (VERSION_FILES); скрипт читает его через `node scripts/lib/release-state.js
    --list` и правит всё, что там перечислено:
      1. plugins/prompt-master/.claude-plugin/plugin.json  ("version")  — канон
      2. plugins/prompt-master/.codex-plugin/plugin.json   ("version")
      3. .claude-plugin/marketplace.json (запись плагина prompt-master)
      4. CHANGELOG.md (секция ## [X.Y.Z])

    Копию №3 этот скрипт не знал до v1.51.0 — и она отставала пять релизов
    подряд. Новая копия версии добавляется в VERSION_FILES, а не сюда.

    SKILL.md намеренно не содержит version: Codex разрешает в frontmatter
    навыка только поля name и description.

    Тегирование здесь больше не живёт: тег ставится на УЖЕ СМЁРЖЕННЫЙ коммит
    отдельным шагом ./scripts/release-tag.ps1 (docs/REFRESH_CHECKLIST.md).

.PARAMETER Version
    Явная целевая версия, напр. 1.9.0. Взаимоисключима с -Bump.

.PARAMETER Bump
    Семантический шаг от текущей версии: major | minor | patch.

.PARAMETER Tag
    Больше не поддерживается: тег ставит ./scripts/release-tag.ps1 на коммите,
    в дереве которого версия уже равна X.Y.Z. Скрипт отказывается и ничего
    не меняет.

.PARAMETER NoChangelog
    Не вставлять заготовку секции в CHANGELOG.md.

.PARAMETER DryRun
    Показать, что будет сделано, ничего не записывая.

.EXAMPLE
    ./scripts/bump-version.ps1 -Bump minor
    1.8.0 -> 1.9.0, правит все VERSION_FILES и вставляет стаб в CHANGELOG.

.EXAMPLE
    ./scripts/bump-version.ps1 -Bump patch -DryRun
    Только показывает план (1.8.0 -> 1.8.1).
#>
[CmdletBinding(DefaultParameterSetName = 'Explicit')]
param(
    [Parameter(ParameterSetName = 'Explicit', Position = 0)]
    [string]$Version,

    [Parameter(ParameterSetName = 'Bump', Mandatory = $true)]
    [ValidateSet('major', 'minor', 'patch')]
    [string]$Bump,

    [switch]$Tag,
    [switch]$NoChangelog,
    [switch]$DryRun
)

$ErrorActionPreference = 'Stop'

$repoRoot       = Split-Path -Parent $PSScriptRoot
$releaseStateJs = Join-Path $PSScriptRoot 'lib/release-state.js'

function Fail($msg) { Write-Host "ERROR: $msg" -ForegroundColor Red; exit 1 }

# Тег ставится на коммит, а не на рабочее дерево. Пока это делал bump, тег
# оказывался на HEAD до коммита правок версии, то есть на дереве со старой
# версией (F01). Отказ идёт первым: ни один файл не трогается.
if ($Tag) {
    Fail "-Tag больше не поддерживается: tagging moved to scripts/release-tag.ps1. Порядок: bump -> commit -> merge -> ./scripts/release-tag.ps1"
}

if (-not (Test-Path -LiteralPath $releaseStateJs)) { Fail "Не найден файл $releaseStateJs — список файлов версии не имеет владельца" }
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Fail "Нужен node в PATH: список файлов версии читается из scripts/lib/release-state.js" }

function Invoke-ReleaseState {
    param([string[]]$Arguments)
    $output = & node $releaseStateJs @Arguments --root $repoRoot 2>&1
    if ($LASTEXITCODE -ne 0) {
        Fail "release-state.js $($Arguments -join ' ') завершился с ошибкой: $(($output | Out-String).Trim())"
    }
    return (($output | Out-String).Trim())
}

$versionFiles   = Invoke-ReleaseState @('--list') | ConvertFrom-Json
$versionPaths   = @($versionFiles | ForEach-Object { $_.path })
$changelogEntry = $versionFiles | Where-Object { $_.kind -eq 'changelog-heading' } | Select-Object -First 1
$changelogMd    = if ($changelogEntry) { Join-Path $repoRoot $changelogEntry.path } else { $null }

# --- Текущая версия (канон = первый файл в VERSION_FILES) ---
$currentMap    = Invoke-ReleaseState @('--read') | ConvertFrom-Json
$canonicalPath = $versionPaths[0]
$current       = $currentMap.$canonicalPath
if (-not $current) { Fail "Не удалось прочитать version из $canonicalPath" }
if ($current -notmatch '^(\d+)\.(\d+)\.(\d+)$') { Fail "Версия в $canonicalPath не в формате X.Y.Z: $current" }
$curMajor = [int]$Matches[1]; $curMinor = [int]$Matches[2]; $curPatch = [int]$Matches[3]

foreach ($entry in @($versionFiles | Where-Object { $_.kind -eq 'json' })) {
    $value = $currentMap.($entry.path)
    if (-not $value) { Fail "Не удалось прочитать версию из $($entry.path)" }
    if ($value -ne $current) {
        Fail "Версии рассинхронизированы ДО bump: $($entry.path)=$value, канон ($canonicalPath)=$current. Выровняй и повтори"
    }
}
if ($changelogEntry) {
    $clCurrent = $currentMap.($changelogEntry.path)
    if ($clCurrent -and $clCurrent -ne $current) {
        Write-Host "  -- CHANGELOG heading = $clCurrent при каноне $current" -ForegroundColor DarkYellow
    }
}

# --- Новая версия ---
if ($PSCmdlet.ParameterSetName -eq 'Bump') {
    switch ($Bump) {
        'major' { $new = "$($curMajor + 1).0.0" }
        'minor' { $new = "$curMajor.$($curMinor + 1).0" }
        'patch' { $new = "$curMajor.$curMinor.$($curPatch + 1)" }
    }
}
else {
    if (-not $Version) { Fail "Укажи -Version X.Y.Z или -Bump major|minor|patch" }
    if ($Version -notmatch '^\d+\.\d+\.\d+$') { Fail "Версия должна быть в формате X.Y.Z, получено: $Version" }
    $new = $Version
}

# Сравнение: новая должна быть строго больше текущей
$curParts = $current.Split('.') | ForEach-Object { [int]$_ }
$newParts = $new.Split('.')     | ForEach-Object { [int]$_ }
$isGreater = $false
for ($i = 0; $i -lt 3; $i++) {
    if ($newParts[$i] -gt $curParts[$i]) { $isGreater = $true; break }
    if ($newParts[$i] -lt $curParts[$i]) { break }
}
if (-not $isGreater) { Fail "Новая версия ($new) не больше текущей ($current)" }

Write-Host "Bump: $current -> $new" -ForegroundColor Cyan

if ($DryRun) {
    Write-Host "`n[DryRun] Будут изменены:" -ForegroundColor Yellow
    foreach ($entry in $versionFiles) {
        if ($entry.kind -eq 'changelog-heading' -and $NoChangelog) { continue }
        Write-Host "  - $($entry.path)  ($($entry.key))"
    }
    exit 0
}

# --- Запись машинных копий версии: один список, один писатель ---
$writeResult = Invoke-ReleaseState @('--write', $new) | ConvertFrom-Json
foreach ($written in $writeResult.written) { Write-Host "  ok $($written.path)" -ForegroundColor Green }
foreach ($manual in $writeResult.manual) {
    if ($manual.kind -ne 'changelog-heading') {
        Fail "release-state.js не умеет писать $($manual.path) ($($manual.kind)), а bump-version.ps1 не знает как: добавь writer в VERSION_FILES"
    }
}

# Запись строго UTF-8 БЕЗ BOM: Set-Content -Encoding utf8 в Windows PowerShell 5.1
# пишет BOM (EF BB BF), который ломают строгие парсеры.
$utf8NoBom = [System.Text.UTF8Encoding]::new($false)

# --- 3. CHANGELOG.md: дата-стаб секции + footer-ссылка на GitHub release ---
if (-not $NoChangelog -and $changelogMd) {
    if (Test-Path -LiteralPath $changelogMd) {
        $clText = Get-Content -Raw -LiteralPath $changelogMd -Encoding UTF8
        if ($clText -match "(?m)^##\s*\[$([regex]::Escape($new))\]") {
            Write-Host "  -- CHANGELOG: секция [$new] уже есть, пропуск" -ForegroundColor DarkYellow
        }
        else {
            # 3a. Заготовка секции с датой перед первой ## [
            $today = (Get-Date).ToString('yyyy-MM-dd')
            $stub  = "## [$new] - $today`n`n### Added`n- `n`n### Changed`n- `n`n"
            $m = [regex]::Match($clText, '(?m)^##\s*\[')
            if ($m.Success) { $clText = $clText.Insert($m.Index, $stub) }
            else            { $clText = $clText.TrimEnd() + "`n`n" + $stub }

            # 3b. Footer-ссылка [X.Y.Z]: <homepage>/compare/vPREV...vX.Y.Z (newest сверху).
            # Источник URL — поле homepage в plugin.json (публикуемый манифест), а не
            # remote.origin.url: в клонах и worktree origin — локальный путь, и до
            # v1.51.0 каждый релиз получал ложный footer, который правили руками.
            $repoUrl = $null
            try {
                $pluginJson = Get-Content -LiteralPath (Join-Path $repoRoot 'plugins/prompt-master/.claude-plugin/plugin.json') -Raw | ConvertFrom-Json
                if ($pluginJson.homepage) { $repoUrl = ([string]$pluginJson.homepage).Trim().TrimEnd('/') }
            } catch { $repoUrl = $null }
            if ($repoUrl) {
                $footer  = "[$new]: $repoUrl/compare/v$current...v$new"
                if ($clText -notmatch "(?m)^\[$([regex]::Escape($new))\]:") {
                    $fm = [regex]::Match($clText, '(?m)^\[\d+\.\d+\.\d+\]:\s')
                    if ($fm.Success) { $clText = $clText.Insert($fm.Index, "$footer`n") }
                    else             { $clText = $clText.TrimEnd() + "`n`n$footer`n" }
                }
            }
            else {
                Write-Host "  -- remote.origin.url не найден, footer-ссылка пропущена" -ForegroundColor DarkYellow
            }

            [System.IO.File]::WriteAllText($changelogMd, $clText, $utf8NoBom)
            Write-Host "  ok CHANGELOG.md (заполни секцию [$new])" -ForegroundColor Green
        }
    }
    else {
        Write-Host "  -- CHANGELOG.md не найден, пропуск" -ForegroundColor DarkYellow
    }
}

# --- Итог ---
Write-Host "`nГотово. Дальше:" -ForegroundColor Cyan
if (-not $NoChangelog) { Write-Host "  1. Заполни секцию ## [$new] в CHANGELOG.md" }
Write-Host "  2. git add $($versionPaths -join ' ')"
Write-Host "     git commit -m `"chore: bump to v$new`"      # никогда git add -A"
Write-Host "  3. git push origin HEAD, PR, merge"
Write-Host "  4. ./scripts/release-tag.ps1                  # на смёрженном коммите: тег v$new"
Write-Host "  5. git push origin v$new"
Write-Host "  6. gh release create v$new --title `"v$new`" --notes `"<changelog>`""
Write-Host "  7. ./scripts/package-skill.ps1 -Upload        # ZIP сверяется с деревом тега"
