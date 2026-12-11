<#
.SYNOPSIS
    Собирает self-contained скилл-бандл (ZIP) для загрузки в Claude.ai / ручной установки.

.DESCRIPTION
    Берёт версию из plugin.json (канон) и архивирует папку навыка
    plugins/prompt-master/skills/prompt-master так, что корень архива —
    папка prompt-master/ (SKILL.md и references/ внутри неё). Справка Claude
    (How to create custom skills): "The ZIP should contain the skill folder as
    its root (not a subfolder)" и "Ensure the folder name matches your skill's
    name"; файлы прямо в корне ZIP — "Incorrect structure" (#149). Имя папки =
    последний сегмент root из runtime manifest = name из SKILL.md.

    Артефакты: dist/prompt-master-<version>.zip и dist/prompt-master-<version>.skill,
    плюс dist/prompt-master-<version>-plugin.zip (один плагин для claude.ai,
    ChatGPT и Codex: packaging/openai-plugin/plugin.json в корне,
    .claude-plugin/plugin.json для claude.ai и навык в skills/prompt-master/),
    каждый с .sha256 (dist/ в .gitignore — в репо не коммитим). .skill — те же байты,
    что ZIP: у владельца форма «Обновить» скилла в claude.ai приняла .skill и
    отклонила .zip; справка для нового скилла называет оба ("You can also add a
    `.skill` file"). Байты сравниваются при сборке и в проверке тега (-Upload).

    Этот ZIP — обход кэша маркетплейса: его можно приложить к GitHub-релизу
    (`-Upload`) и затем скачать/залить напрямую, минуя сторонний-маркетплейс кэш
    (Claude Code / Cowork / claude.ai не авто-обновляют сторонние маркетплейсы).

.PARAMETER Upload
    После сборки приложить артефакт к GitHub-релизу vX.Y.Z через `gh release upload`
    (релиз с этим тегом должен уже существовать).

    -Upload требует, чтобы публикуемые байты были байтами тега:
      * тег vX.Y.Z существует и HEAD — ровно его коммит;
      * каждая запись ZIP совпадает с блобом дерева тега, а .skill — байт в байт
        ZIP (scripts/validate-provenance.js --tag vX.Y.Z --asset <zip> --twin <skill>).
    До v1.51.0 проверялось только «рабочее дерево чистое», и коммит после тега
    молча уезжал в релизный ассет (F02).

.PARAMETER DryRun
    Показать, что будет сделано, без записи.

.PARAMETER AllowDirty
    Разрешить локальную сборку незакоммиченного runtime-дерева для проверки.
    Не совместим с -Upload; release-upload всегда требует чистое дерево.

.EXAMPLE
    ./scripts/package-skill.ps1
    Собирает dist/prompt-master-<version>.zip и .skill (те же байты) с .sha256.

.EXAMPLE
    ./scripts/package-skill.ps1 -Upload
    Собирает бандл и прикладывает его к релизу vX.Y.Z на GitHub.
#>
param(
    [switch]$Upload,
    [switch]$DryRun,
    [switch]$AllowDirty
)

$ErrorActionPreference = 'Stop'

$repoRoot   = Split-Path -Parent $PSScriptRoot
$releaseStateJs = Join-Path $PSScriptRoot 'lib/release-state.js'
$provenanceJs   = Join-Path $PSScriptRoot 'validate-provenance.js'
$pluginJson = Join-Path $repoRoot 'plugins/prompt-master/.claude-plugin/plugin.json'
$runtimeManifest = Join-Path $repoRoot 'plugins/prompt-master/runtime-manifest.json'
$skillDir   = Join-Path $repoRoot 'plugins/prompt-master/skills/prompt-master'
$distDir    = Join-Path $repoRoot 'dist'

function Fail($m) { Write-Host "ERROR: $m" -ForegroundColor Red; exit 1 }

if (-not (Test-Path -LiteralPath $releaseStateJs)) { Fail "Не найден файл $releaseStateJs — список release-inputs не имеет владельца" }
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Fail "Нужен node в PATH: список release-inputs читается из scripts/lib/release-state.js" }
if (-not (Test-Path $pluginJson)) { Fail "Не найден plugin.json: $pluginJson" }
if (-not (Test-Path (Join-Path $skillDir 'SKILL.md'))) { Fail "Не найден SKILL.md в $skillDir" }
if (-not (Test-Path $runtimeManifest -PathType Leaf)) { Fail "Не найден runtime manifest: $runtimeManifest" }

# --- Версия (канон = plugin.json) ---
$pluginText = Get-Content -Raw -LiteralPath $pluginJson -Encoding UTF8
if ($pluginText -notmatch '"version"\s*:\s*"(\d+\.\d+\.\d+)"') { Fail "Не удалось прочитать version из plugin.json" }
$version = $Matches[1]

$zipName = "prompt-master-$version.zip"
$zipPath = Join-Path $distDir $zipName
$shaName = "$zipName.sha256"
$shaPath = Join-Path $distDir $shaName
# #149: .skill — те же байты, что ZIP (форма «Обновить» в claude.ai приняла .skill, не .zip).
$skillName    = "prompt-master-$version.skill"
$skillPath    = Join-Path $distDir $skillName
$skillShaName = "$skillName.sha256"
$skillShaPath = Join-Path $distDir $skillShaName
$tag     = "v$version"
# Plugin ZIP for claude.ai (Add > Upload plugin), ChatGPT (Plugin Creator) and
# Codex: plugin.json at the root in the portable Agent Plugins layout
# (developers.openai.com/plugins/build/plugins, Plugin structure), plus
# .claude-plugin/plugin.json — claude.ai needs exactly one in the archive
# (claude.com/docs/plugins/overview, Find and add a plugin). Codex reads the root
# plugin.json first when it declares the Agent Plugins $schema (openai/codex,
# plugin_namespace.rs), so the Claude manifest does not shadow it. Both hosts
# took this layout, built from 1.79.2, in the owner's test of 2026-12-11. The skill ZIP
# above has no plugin manifest, so it is not a plugin.
$openaiManifest = Join-Path $repoRoot 'packaging/openai-plugin/plugin.json'
$pluginZipName  = "prompt-master-$version-plugin.zip"
$pluginZipPath  = Join-Path $distDir $pluginZipName
$pluginShaName  = "$pluginZipName.sha256"
$pluginShaPath  = Join-Path $distDir $pluginShaName

# The tracked manifest lists the skill's source files. The archive also ships
# that manifest at the path pm-load.js reads in a standalone installation.
try {
    $manifest = Get-Content -Raw -LiteralPath $runtimeManifest -Encoding UTF8 | ConvertFrom-Json
} catch {
    Fail "Runtime manifest не является валидным JSON: $($_.Exception.Message)"
}
$manifestKeys = @($manifest.PSObject.Properties.Name)
if (@(Compare-Object -ReferenceObject @('schema_version', 'root', 'files') -DifferenceObject $manifestKeys).Count -gt 0) {
    Fail "Runtime manifest должен содержать только schema_version, root, files"
}
if ($manifest.schema_version -ne '1.0.0') { Fail "Неподдерживаемая schema_version runtime manifest" }
if ($manifest.root -ne 'plugins/prompt-master/skills/prompt-master') { Fail "Runtime manifest содержит неверный root" }
$runtimeFiles = @($manifest.files)
if ($runtimeFiles.Count -eq 0) { Fail "Runtime manifest не содержит files" }
# #149: все записи ZIP лежат под папкой скилла; её имя обязано совпадать с name в SKILL.md.
$skillFolder = Split-Path -Leaf $manifest.root
$skillMdText = Get-Content -Raw -LiteralPath (Join-Path $skillDir 'SKILL.md') -Encoding UTF8
if ($skillMdText -notmatch '(?s)^\uFEFF?---\r?\n(.*?)\r?\n---' -or $Matches[1] -notmatch '(?m)^name:\s*(\S+)\s*$') {
    Fail "SKILL.md не содержит name во frontmatter"
}
if ($Matches[1] -cne $skillFolder) { Fail "Папка ZIP '$skillFolder' не совпадает с name '$($Matches[1])' в SKILL.md" }
$safeRelativePath = '^[A-Za-z0-9._-]+(?:/[A-Za-z0-9._-]+)*$'
foreach ($relativePath in $runtimeFiles) {
    if ($relativePath -isnot [string] -or $relativePath -notmatch $safeRelativePath -or
        $relativePath.Contains('..') -or $relativePath.Contains('*') -or $relativePath.Contains('?')) {
        Fail "Runtime manifest содержит небезопасный или wildcard path: $relativePath"
    }
}
if (@($runtimeFiles | Sort-Object -Unique).Count -ne $runtimeFiles.Count) { Fail "Runtime manifest содержит дубликаты" }
$ordinalSorted = [System.Collections.Generic.List[string]]::new()
foreach ($relativePath in $runtimeFiles) { $ordinalSorted.Add($relativePath) }
$ordinalSorted.Sort([System.StringComparer]::Ordinal)
$expectedFiles = @($ordinalSorted)
if (($expectedFiles -join "`n") -cne ($runtimeFiles -join "`n")) {
    Fail "Runtime manifest files должны быть отсортированы"
}

$actualFiles = @(
    Get-ChildItem -LiteralPath $skillDir -File -Recurse |
        ForEach-Object {
            $_.FullName.Substring($skillDir.Length).TrimStart([char[]]'\\/') -replace '\\', '/'
        } |
        Sort-Object
)
$layoutDiff = @(Compare-Object -ReferenceObject $expectedFiles -DifferenceObject $actualFiles)
if ($layoutDiff.Count -gt 0) {
    $details = ($layoutDiff | ForEach-Object { "$($_.SideIndicator) $($_.InputObject)" }) -join '; '
    Fail "Runtime-файлы не совпадают с tracked manifest: $details"
}

# Keep the entry order and the byte source identical for writing and checking.
$archiveSources = [ordered]@{}
foreach ($relativePath in $runtimeFiles) {
    $archiveSources.Add($relativePath, (Join-Path $skillDir $relativePath))
}
$archiveSources.Add('references/runtime-manifest.json', $runtimeManifest)

# Plugin ZIP: the same skill bytes under skills/<folder>/, plus both manifests.
if (-not (Test-Path -LiteralPath $openaiManifest -PathType Leaf)) { Fail "Не найден манифест плагина OpenAI: $openaiManifest" }
try { $openaiPlugin = Get-Content -Raw -LiteralPath $openaiManifest -Encoding UTF8 | ConvertFrom-Json }
catch { Fail "packaging/openai-plugin/plugin.json не является валидным JSON: $($_.Exception.Message)" }
if ($openaiPlugin.name -cne $skillFolder) { Fail "name в packaging/openai-plugin/plugin.json ('$($openaiPlugin.name)') должен быть '$skillFolder'" }
if ($openaiPlugin.version -cne $version) { Fail "version в packaging/openai-plugin/plugin.json ($($openaiPlugin.version)) не равна $version" }
try { $claudePlugin = $pluginText | ConvertFrom-Json }
catch { Fail "plugins/prompt-master/.claude-plugin/plugin.json не является валидным JSON: $($_.Exception.Message)" }
if ($claudePlugin.name -cne $skillFolder) { Fail "name в .claude-plugin/plugin.json ('$($claudePlugin.name)') должен быть '$skillFolder'" }
$pluginSources = [ordered]@{ 'plugin.json' = $openaiManifest; '.claude-plugin/plugin.json' = $pluginJson }
foreach ($relativePath in $archiveSources.Keys) {
    $pluginSources.Add("skills/$skillFolder/$relativePath", $archiveSources[$relativePath])
}

# Release inputs = упакованные байты И все копии версии. Раньше проверялось
# только дерево навыка, и незакоммиченный bump уезжал в релиз незамеченным.
$versionFilesRaw = & node $releaseStateJs --list --root $repoRoot 2>&1
if ($LASTEXITCODE -ne 0) { Fail "release-state.js --list завершился с ошибкой: $(($versionFilesRaw | Out-String).Trim())" }
$versionFiles  = ($versionFilesRaw | Out-String) | ConvertFrom-Json
$skillPathspec = 'plugins/prompt-master/skills/prompt-master'
$manifestPathspec = 'plugins/prompt-master/runtime-manifest.json'
$releasePathspecs = @($skillPathspec, $manifestPathspec) + @($versionFiles | ForEach-Object { $_.path })
$dirtyLines = @(& git -C $repoRoot status --porcelain=v1 --untracked-files=all -- $releasePathspecs)
if ($LASTEXITCODE -ne 0) { Fail "Не удалось проверить git status для runtime-файлов" }
$dirtyLines = @($dirtyLines | Where-Object { $_ })
if ($Upload -and $AllowDirty) { Fail "-Upload несовместим с -AllowDirty" }
if ($dirtyLines.Count -gt 0 -and -not $AllowDirty) {
    Fail "Runtime-дерево содержит незакоммиченные изменения. Проверь и зафиксируй их либо используй -AllowDirty только для локальной проверки: $($dirtyLines -join '; ')"
}

# Публиковать можно только байты тега, поэтому HEAD должен БЫТЬ его коммитом.
# Проверяем до сборки: незачем собирать архив, который нельзя приложить.
if ($Upload -and -not $DryRun) {
    $tagShaRaw = & node $releaseStateJs --tag-sha $tag --root $repoRoot 2>&1
    $tagShaExit = $LASTEXITCODE
    $tagSha = ($tagShaRaw | Out-String).Trim()
    if ($tagShaExit -eq 3 -or -not $tagSha) {
        Fail "Тег $tag не существует — сначала ./scripts/release-tag.ps1 на релизном коммите"
    }
    if ($tagShaExit -ne 0) { Fail "Не удалось разрешить тег $tag`: $tagSha" }

    $headShaRaw = & node $releaseStateJs --head-sha --root $repoRoot 2>&1
    if ($LASTEXITCODE -ne 0) { Fail "Не удалось разрешить HEAD: $(($headShaRaw | Out-String).Trim())" }
    $headSha = ($headShaRaw | Out-String).Trim()

    if ($headSha -ne $tagSha) {
        Fail "HEAD is not the commit tagged $tag (HEAD=$headSha, $tag=$tagSha). Релизный ассет собирается только на коммите тега"
    }
    Write-Host "  ok HEAD = $tag ($tagSha)" -ForegroundColor Green
}

Write-Host "Package: prompt-master $version -> dist/$zipName" -ForegroundColor Cyan

if ($DryRun) {
    Write-Host "`n[DryRun] Файлов в архиве с манифестом: $($archiveSources.Count) ($zipPath)"
    Write-Host "[DryRun] Будет записана сумма: $shaPath"
    Write-Host "[DryRun] Копия ZIP как .skill: $skillPath (+ $skillShaName)"
    Write-Host "[DryRun] Плагин claude.ai/ChatGPT/Codex: $pluginZipPath (+ $pluginShaName), файлов: $($pluginSources.Count)"
    if ($dirtyLines.Count -gt 0) { Write-Host "[DryRun] Runtime-дерево dirty; разрешено явным -AllowDirty" -ForegroundColor DarkYellow }
    if ($Upload) { Write-Host "[DryRun] ZIP, .skill, ZIP плагина и их SHA-256 будут приложены к релизу $tag" }
    exit 0
}

# --- Сборка ZIP из точного tracked manifest ---
if (-not (Test-Path $distDir)) { New-Item -ItemType Directory -Path $distDir | Out-Null }
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
if (Test-Path $shaPath) { Remove-Item $shaPath -Force }
if (Test-Path $skillPath) { Remove-Item $skillPath -Force }
if (Test-Path $skillShaPath) { Remove-Item $skillShaPath -Force }
if (Test-Path $pluginZipPath) { Remove-Item $pluginZipPath -Force }
if (Test-Path $pluginShaPath) { Remove-Item $pluginShaPath -Force }

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

# One writer and one checker for both archives: fixed timestamps, the entry
# order of $Sources, and every entry byte-identical to its source.
function Write-Archive([string]$Path, $Sources) {
    $stream = [System.IO.File]::Open($Path, [System.IO.FileMode]::CreateNew)
    $zipArchive = [System.IO.Compression.ZipArchive]::new($stream, [System.IO.Compression.ZipArchiveMode]::Create, $false)
    try {
        foreach ($entryName in $Sources.Keys) {
            $entry = $zipArchive.CreateEntry($entryName, [System.IO.Compression.CompressionLevel]::Optimal)
            $entry.LastWriteTime = [DateTimeOffset]::new(1980, 1, 1, 0, 0, 0, [TimeSpan]::Zero)
            $source = [System.IO.File]::OpenRead($Sources[$entryName])
            $destination = $entry.Open()
            try { $source.CopyTo($destination) }
            finally {
                $destination.Dispose()
                $source.Dispose()
            }
        }
    }
    finally {
        $zipArchive.Dispose()
        $stream.Dispose()
    }
}

function Assert-ArchiveParity([string]$Path, $Sources, [string]$Label) {
    $zipFile = [System.IO.Compression.ZipFile]::OpenRead($Path)
    try {
        $names = @($zipFile.Entries.FullName | Sort-Object)
        $expectedNames = @($Sources.Keys | Sort-Object)
        if (@(Compare-Object -ReferenceObject $expectedNames -DifferenceObject $names -CaseSensitive).Count -gt 0) {
            Fail "Содержимое $Label не совпадает с ожидаемым списком файлов"
        }
        foreach ($entryName in $Sources.Keys) {
            $entry = $zipFile.GetEntry($entryName)
            if ($null -eq $entry) { Fail "$Label`: нет записи $entryName" }
            $entryStream = $entry.Open()
            $sourceStream = [System.IO.File]::OpenRead($Sources[$entryName])
            $entryHasher = [System.Security.Cryptography.SHA256]::Create()
            $sourceHasher = [System.Security.Cryptography.SHA256]::Create()
            try {
                $entryHash = -join ($entryHasher.ComputeHash($entryStream) | ForEach-Object { $_.ToString('x2') })
                $sourceHash = -join ($sourceHasher.ComputeHash($sourceStream) | ForEach-Object { $_.ToString('x2') })
                if ($entryHash -ne $sourceHash) { Fail "$Label`: ZIP/source parity mismatch: $entryName" }
            } finally {
                $entryHasher.Dispose()
                $sourceHasher.Dispose()
                $entryStream.Dispose()
                $sourceStream.Dispose()
            }
        }
    } finally {
        $zipFile.Dispose()
    }
}

function Write-Sha256File([string]$Path, [string]$Name, [string]$ShaPath) {
    $algorithm = [System.Security.Cryptography.SHA256]::Create()
    $stream = [System.IO.File]::OpenRead($Path)
    try { $bytes = $algorithm.ComputeHash($stream) }
    finally {
        $stream.Dispose()
        $algorithm.Dispose()
    }
    $hex = -join ($bytes | ForEach-Object { $_.ToString('x2') })
    [System.IO.File]::WriteAllText($ShaPath, "$hex  $Name`n", [System.Text.Encoding]::ASCII)
    return $hex
}

$skillEntries = [ordered]@{}
foreach ($relativePath in $archiveSources.Keys) { $skillEntries.Add("$skillFolder/$relativePath", $archiveSources[$relativePath]) }
Write-Archive $zipPath $skillEntries
Write-Host "  ok $zipPath" -ForegroundColor Green

# --- Санити-проверка: ZIP содержит ровно manifest под $skillFolder/ и byte-identical sources ---
# ZipArchive закрывается внутри Assert-ArchiveParity, иначе открытый handle живёт
# до конца сессии и повторный запуск падает на Remove-Item ("file in use").
Assert-ArchiveParity $zipPath $skillEntries $zipName
$zipCheck = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
try { $writtenNames = @($zipCheck.Entries.FullName) } finally { $zipCheck.Dispose() }
$outside = @($writtenNames | Where-Object { -not $_.StartsWith("$skillFolder/", [System.StringComparison]::Ordinal) })
if ($outside.Count -gt 0) { Fail "Записи ZIP вне папки $skillFolder/: $($outside -join ', ')" }
Write-Host "  корень архива: $skillFolder/" -ForegroundColor DarkGray

$sha256 = Write-Sha256File $zipPath $zipName $shaPath
Write-Host "  sha256 $sha256" -ForegroundColor Green

# --- .skill: те же байты, что ZIP, под другим именем (#149) ---
[System.IO.File]::Copy($zipPath, $skillPath, $true)
$skillSha256 = Write-Sha256File $skillPath $skillName $skillShaPath
if ($skillSha256 -ne $sha256) { Fail "$skillName отличается от $zipName ($skillSha256 vs $sha256)" }
Write-Host "  ok $skillPath (= ZIP)" -ForegroundColor Green

# --- ZIP плагина: plugin.json + .claude-plugin/plugin.json + skills/<folder>/ (те же байты навыка) ---
Write-Archive $pluginZipPath $pluginSources
Assert-ArchiveParity $pluginZipPath $pluginSources $pluginZipName
$pluginSha256 = Write-Sha256File $pluginZipPath $pluginZipName $pluginShaPath
Write-Host "  ok $pluginZipPath (sha256 $pluginSha256)" -ForegroundColor Green

# --- Опциональная заливка в релиз ---
if ($Upload) {
    # Обобщённая проверка провенанса: каждая запись ZIP — блоб дерева тега.
    # Тот же алгоритм, что зафиксировал исторический ассет v1.29.0, только
    # тег теперь параметр, а не константа.
    $parity = & node $provenanceJs --tag $tag --asset $zipPath --twin $skillPath --plugin-asset $pluginZipPath --repo-root $repoRoot 2>&1
    if ($LASTEXITCODE -ne 0) {
        Fail "ZIP не совпадает с деревом тега $tag`: $(($parity | Out-String).Trim())"
    }
    Write-Host "  $(($parity | Out-String).Trim())" -ForegroundColor Green

    & gh release view $tag *> $null
    if ($LASTEXITCODE -ne 0) { Fail "Релиз $tag не найден — сначала создай его (gh release create $tag)" }
    & gh release upload $tag $zipPath $shaPath $skillPath $skillShaPath $pluginZipPath $pluginShaPath --clobber
    if ($LASTEXITCODE -ne 0) { Fail "gh release upload завершился с ошибкой" }
    Write-Host "  ok приложено к релизу $tag" -ForegroundColor Green
}

Write-Host "`nГотово: $zipPath" -ForegroundColor Cyan
Write-Host "SHA-256: $shaPath" -ForegroundColor Cyan
Write-Host ".skill:  $skillPath (+ $skillShaName)" -ForegroundColor Cyan
Write-Host "Плагин:  $pluginZipPath (+ $pluginShaName)" -ForegroundColor Cyan
if (-not $Upload) { Write-Host "  Приложить к релизу: ./scripts/package-skill.ps1 -Upload" }
