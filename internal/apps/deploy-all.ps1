# Deploys the Apps Script backend of every app under internal/apps in one go.
# Finds every gas folder (and sub-book like ledger/gas/phx) that has a deploy.js next to a deploy.json,
# and runs `node deploy.js` in it. That pushes the script files and moves the web app to a new version,
# keeping the same /exec URL (see google-sheet/deploy.js). An app whose code is already live is skipped (--force deploys anyway). A new app is picked up as soon as it has those two files.
#
# Usage: double-click deploy-all.bat, or from PowerShell:
#   .\deploy-all.ps1              push and deploy every app
#   .\deploy-all.ps1 --dry-run    show what would change, change nothing
#   .\deploy-all.ps1 --force      deploy a new version even for apps with no changes
#   .\deploy-all.ps1 status       show each app's deployed version
# One-time setup: Node 18+, and `node deploy.js login` once in any app's gas folder (see maintenance/SETUP.md).

$root = $PSScriptRoot
$passArgs = $args

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host "Node.js is not installed (or not on PATH). Install it from https://nodejs.org and try again." -ForegroundColor Red
    exit 1
}

$scripts = Get-ChildItem -Path $root -Recurse -Filter deploy.js -File |
    Where-Object { $_.FullName -notmatch '\\node_modules\\' } |
    Where-Object { Test-Path (Join-Path $_.DirectoryName 'deploy.json') } |
    Sort-Object FullName

if (-not $scripts) {
    Write-Host "No apps found (looking for a deploy.js next to a deploy.json under $root)." -ForegroundColor Yellow
    exit 1
}

$results = @()
foreach ($s in $scripts) {
    $name = $s.DirectoryName.Substring($root.Length).TrimStart('\') -replace '\\gas$', '' -replace '\\gas\\', '/'
    Write-Host ""
    Write-Host "===== $name =====" -ForegroundColor Cyan
    Push-Location $s.DirectoryName
    & node deploy.js @passArgs
    $code = $LASTEXITCODE
    Pop-Location
    $state = switch ($code) { 0 { 'OK' } 2 { 'DEPLOYED, CHECK FAILED' } default { 'FAILED' } }
    $results += [pscustomobject]@{ App = $name; Result = $state }
}

Write-Host ""
Write-Host "===== Summary =====" -ForegroundColor Cyan
foreach ($r in $results) {
    $color = if ($r.Result -eq 'OK') { 'Green' } elseif ($r.Result -eq 'FAILED') { 'Red' } else { 'Yellow' }
    Write-Host ("{0,-22} {1}" -f $r.App, $r.Result) -ForegroundColor $color
}

if ($results | Where-Object { $_.Result -ne 'OK' }) { exit 1 }
exit 0
