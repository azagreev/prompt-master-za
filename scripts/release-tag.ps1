<#
.SYNOPSIS
    Ставит релизный тег vX.Y.Z на коммит, дерево которого уже несёт X.Y.Z.

.DESCRIPTION
    Отдельный шаг вместо флага bump-version.ps1 -Tag (решение Q1 плана
    2026-09-06). Тег именует КОММИТ; пока его ставил bump, тег оказывался на
    HEAD до того, как правки версии были закоммичены, и `git show vX:plugin.json`
    показывал предыдущую версию. Все теги v1.45.1…v1.50.0 фактически ставились
    руками на смёрженные squash-коммиты — этот скрипт делает ровно это, но с
    проверками.

    Отказывает и НЕ создаёт ничего, если:
      * release-inputs не закоммичены (VERSION_FILES + дерево навыка + runtime
        manifest);
      * копии версии расходятся между собой;
      * запрошенная -Version не равна закоммиченной;
      * тег vX.Y.Z уже существует;
      * дерево HEAD не несёт эту версию.

    Состояние читается только через scripts/lib/release-state.js, то есть из
    git: `git status --porcelain`, `git rev-parse`, `git show HEAD:<file>`.

.PARAMETER Version
    Ожидаемая версия X.Y.Z. Необязательна: без неё берётся закоммиченная.
    С ней — страховка от «тегирую не то, что думаю».

.EXAMPLE
    ./scripts/release-tag.ps1
    Ставит тег на HEAD, если HEAD — это релизный коммит.

.EXAMPLE
    ./scripts/release-tag.ps1 -Version 1.51.0
    То же, но откажется, если дерево закоммичено не на 1.51.0.
#>
param(
    [Parameter(Position = 0)]
    [string]$Version
)

$ErrorActionPreference = 'Stop'

$repoRoot       = Split-Path -Parent $PSScriptRoot
$releaseStateJs = Join-Path $PSScriptRoot 'lib/release-state.js'

function Fail($msg) { Write-Host "ERROR: $msg" -ForegroundColor Red; exit 1 }

if (-not (Test-Path -LiteralPath $releaseStateJs)) { Fail "Не найден файл $releaseStateJs — состояние релиза читать нечем" }
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Fail "Нужен node в PATH: проверки релиза живут в scripts/lib/release-state.js" }
if (-not (Get-Command git -ErrorAction SilentlyContinue)) { Fail "Нужен git в PATH" }
if ($Version -and $Version -notmatch '^\d+\.\d+\.\d+$') { Fail "Версия должна быть в формате X.Y.Z, получено: $Version" }

# --- Преflight: одна проверка, все отказы сразу ---
$preArgs = @('--preflight')
if ($Version) { $preArgs += $Version }
$preflightRaw  = & node $releaseStateJs @preArgs --root $repoRoot 2>&1
$preflightText = ($preflightRaw | Out-String).Trim()
try { $preflight = $preflightText | ConvertFrom-Json }
catch { Fail "Не удалось разобрать ответ release-state.js --preflight: $preflightText" }

if (-not $preflight.ok) {
    Write-Host "Тег не поставлен. Причины:" -ForegroundColor Red
    foreach ($refusal in @($preflight.refusals)) { Write-Host "  REFUSED: $refusal" -ForegroundColor Red }
    exit 1
}

$version = $preflight.version
$tag     = $preflight.tag
$head    = $preflight.head

Write-Host "Release tag: $tag -> $head" -ForegroundColor Cyan
foreach ($property in $preflight.versions.PSObject.Properties) {
    Write-Host "  $($property.Name) = $($property.Value)"
}

# --- Тег ---
# tag.gpgSign=true заставляет `git tag -a` подписать тег сам; -s не форсируем,
# иначе на машине без ключа релиз становится невозможным.
$tagArgs = @()
$signKey = (& git -C $repoRoot config --get user.signingkey 2>$null)
if ($signKey -and $signKey -match '^/mnt/([a-zA-Z])/(.*)$') {
    $winKey = "$($Matches[1].ToUpper()):/$($Matches[2])"
    Write-Host "  -- signingkey WSL-путь сконвертирован: $winKey" -ForegroundColor DarkGray
    $tagArgs += @('-c', "user.signingkey=$winKey")
}

& git -C $repoRoot @tagArgs tag -a $tag -m $tag
if ($LASTEXITCODE -ne 0) { Fail "git tag завершился с ошибкой; тег $tag не создан" }

$signSetting = (& git -C $repoRoot config --get tag.gpgSign 2>$null)
if ($signSetting -and $signSetting.Trim().ToLowerInvariant() -eq 'true') {
    & git -C $repoRoot tag -v $tag *> $null
    if ($LASTEXITCODE -ne 0) {
        & git -C $repoRoot tag -d $tag *> $null
        Fail "Подпись тега $tag не прошла проверку; тег удалён, ничего не опубликовано"
    }
    Write-Host "  ok подпись $tag проверена" -ForegroundColor Green
}

$tagSha = (& git -C $repoRoot rev-parse "$tag^{commit}")
if ($LASTEXITCODE -ne 0) { Fail "Тег $tag создан, но не резолвится" }
$tagSha = $tagSha.Trim()

Write-Host "  ok $tag = $tagSha" -ForegroundColor Green
Write-Host "     сертифицирует версию $version во всех VERSION_FILES" -ForegroundColor DarkGray

Write-Host "`nДальше:" -ForegroundColor Cyan
Write-Host "  1. git push origin $tag"
Write-Host "  2. gh release create $tag --title `"$tag`" --notes `"<changelog>`""
Write-Host "  3. ./scripts/package-skill.ps1 -Upload   # ZIP сверяется с деревом $tag"
