param(
    [string]$ProjectRoot = 'D:\valuatoinmultipleintegrations',
    [switch]$Stage
)
$ErrorActionPreference = 'Stop'
function Run-Native {
    param([string]$Executable, [string[]]$Arguments)
    & $Executable @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Executable failed (exit $LASTEXITCODE). No further steps executed." }
}
Set-Location -LiteralPath $ProjectRoot
$root = (Get-Location).Path
$package = Get-Content -LiteralPath 'package.json' -Raw | ConvertFrom-Json
$config = Get-Content -LiteralPath 'vercel.json' -Raw | ConvertFrom-Json
if ($package.name -ne 'tanstack_start_ts' -or $package.dependencies.tslib -ne '2.8.1' -or $package.scripts.build -ne 'vite build && node scripts/ensure-vercel-tslib.cjs') {
    throw 'Project package configuration does not match the verified baseline. No source changes made.'
}
if ($config.framework -ne 'tanstack-start' -or $config.services -or $config.buildCommand -ne 'npm run build' -or $config.installCommand -ne 'npm ci') {
    throw 'Unexpected Vercel configuration. No source changes made.'
}
if (!(Test-Path -LiteralPath '.vercelignore') -or !(Select-String -LiteralPath '.vercelignore' -Pattern '^services/paddle-ocr/?\s*$' -Quiet)) {
    throw 'PaddleOCR exclusion is missing. No source changes made.'
}
$dest = Join-Path $root 'scripts\ensure-vercel-tslib.cjs'
if (!(Test-Path -LiteralPath $dest)) { throw 'Previous packaging script missing. No source changes made.' }
$backup = Join-Path ([System.IO.Path]::GetTempPath()) ('VP-DEP01R-' + [guid]::NewGuid().ToString('N') + '.cjs')
Copy-Item -LiteralPath $dest -Destination $backup
$source = Join-Path $PSScriptRoot 'scripts\ensure-vercel-tslib.cjs'

if ((Resolve-Path $source).Path -ne (Resolve-Path $dest).Path) {
    Copy-Item -LiteralPath $source -Destination $dest -Force
} else {
    Write-Host "PASS: Repair script already in project folder."
}
Write-Host "Previous script backed up: $backup"
Run-Native 'node' @('--check', $dest)
Write-Host 'Link the existing adasol / app project if prompted. Do not create a new project.'
if (!(Test-Path -LiteralPath '.vercel\project.json')) { Run-Native 'npx.cmd' @('vercel','link','--scope','adasol') }
$link = Get-Content -LiteralPath '.vercel\project.json' -Raw | ConvertFrom-Json
if ($link.projectId -ne 'prj_Zphybz7TxeoNld6A9PGeS4bHuAMt' -or $link.orgId -ne 'team_ItRQSzQ2cD8BmvD026v7jmVI') {
    throw 'Wrong Vercel project linked. Run npx vercel link --scope adasol and choose existing app, then rerun this repair.'
}
Run-Native 'npx.cmd' @('vercel','pull','--yes','--environment=production')
# Remove only the old generated build, not Vercel project settings or source.
$generated = Join-Path $root '.vercel\output'
if (Test-Path -LiteralPath $generated) { Remove-Item -LiteralPath $generated -Recurse -Force }
Run-Native 'npx.cmd' @('vercel','build','--prod')
# Run again against the FINAL output of the Vercel CLI; safe to repeat.
Run-Native 'node' @('scripts/ensure-vercel-tslib.cjs')
Run-Native 'node' @('scripts/ensure-vercel-tslib.cjs','--verify-only')
Write-Host 'PASS: Final Vercel build output verified.'
if ($Stage) {
    Run-Native 'npx.cmd' @('vercel','deploy','--prebuilt','--prod','--skip-domain')
    Write-Host 'Open the new deployment URL above. Test login and app routes before promoting.'
} else {
    Write-Host 'No upload performed. To stage this exact output, run npx vercel deploy --prebuilt --prod --skip-domain'
}
Write-Host 'No Git push, production promotion, SQL migration or business source changes performed.'
