[CmdletBinding()]
param(
    [ValidateSet('Patch','Quick','Full')][string]$Scope = 'Quick',
    [string]$Base,
    [switch]$DryRun
)
$ErrorActionPreference = 'Stop'
$flowVerifyRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $flowVerifyRoot
# Use Windows Python even when the terminal already has the MSYS toolchain.
$flowPython = (Get-Command python.exe -All | Where-Object { $_.Source -notlike '*\msys64\*' } | Select-Object -First 1).Source
if (!$flowPython) { throw 'Install Windows Python before verification.' }
if ($Scope -ne 'Patch' -and ($Base -or $DryRun)) { throw 'Base and DryRun apply only to Patch.' }
. "$PSScriptRoot/Enter-FlowBuild.ps1"
if ($Scope -eq 'Patch') {
    $patchArgs = @('-X','utf8','build/patch_check.py')
    if ($Base) { $patchArgs += "--base=$Base" }
    if ($DryRun) { $patchArgs += '--dry-run' }
    & $flowPython @patchArgs
    if ($LASTEXITCODE) { throw 'Local patch checks failed.' }
    return
}
$flowVerifyOutput = Join-Path $flowVerifyRoot ('_out/verification/' + [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssfff'))
[void](New-Item -ItemType Directory -Path $flowVerifyOutput)
$flowVerifySteps = [Collections.Generic.List[object]]::new()
$flowVerifyReceipt = [ordered]@{
    schema_version = 1; scope = $Scope; passed = $false
    source = (& git rev-parse HEAD).Trim()
    modified = [bool](& git status --porcelain)
    started_at = [DateTime]::UtcNow.ToString('o')
    go_version = (& go version); steps = $flowVerifySteps
    field_acceptance = 'Controlled checks only; phone and public-swarm acceptance remain separate.'
}
function Invoke-FlowVerificationStep {
    param([string]$Name, [string]$Program, [string[]]$Arguments, [string]$Directory = $flowVerifyRoot)
    $flowStepTimer = [Diagnostics.Stopwatch]::StartNew()
    $flowStepLog = Join-Path $flowVerifyOutput ($Name + '.log')
    Push-Location -LiteralPath $Directory
    try {
        & $Program @Arguments *> $flowStepLog
        $flowStepExit = $LASTEXITCODE
    } finally { Pop-Location }
    $flowVerifySteps.Add([ordered]@{name=$Name;exit_code=$flowStepExit;elapsed_ms=$flowStepTimer.ElapsedMilliseconds;log=[IO.Path]::GetFileName($flowStepLog)})
    if ($flowStepExit -ne 0) { throw "$Name failed; see $flowStepLog" }
    Write-Host ("{0}: passed ({1:N1}s)" -f $Name,$flowStepTimer.Elapsed.TotalSeconds)
}
try {
    $flowNodeVersion = (Get-Content -LiteralPath (Join-Path $flowVerifyRoot '.node-version') -Raw).Trim()
    $flowNode = Join-Path $flowVerifyRoot ".tools/node-v$flowNodeVersion-win-x64/node.exe"
    if (!(Test-Path -LiteralPath $flowNode)) { $flowNode = (Get-Command node.exe -ErrorAction Stop).Source }
    $flowActualNodeVersion = (& $flowNode --version).Trim()
    if ($LASTEXITCODE -or $flowActualNodeVersion -ne "v$flowNodeVersion") {
        throw "Use Node $flowNodeVersion from .node-version; found $flowActualNodeVersion. See build/README.md."
    }
    $env:PATH = (Split-Path -Parent $flowNode) + ';' + $env:PATH
    $flowLocalBrowsers = Join-Path $flowVerifyRoot '.tools/playwright-browsers'
    if (!$env:PLAYWRIGHT_BROWSERS_PATH -and (Test-Path -LiteralPath $flowLocalBrowsers)) {
        $env:PLAYWRIGHT_BROWSERS_PATH = $flowLocalBrowsers
    }
    $flowVerifyReceipt.node_version = $flowActualNodeVersion
    $flowGo = (Get-Command go.exe -ErrorAction Stop).Source
    $flowWeb = Join-Path $flowVerifyRoot 'web'
    if (!(Test-Path -LiteralPath (Join-Path $flowWeb 'node_modules/typescript/bin/tsc'))) { throw 'Install locked web dependencies with yarn install --frozen-lockfile first.' }
    Invoke-FlowVerificationStep 'package-inventory' $flowPython @('-X','utf8','build/test_packages.py')
    Invoke-FlowVerificationStep 'harness-tests' $flowPython @('-X','utf8','-m','unittest','discover','-s','build','-p','*_test.py')
    Invoke-FlowVerificationStep 'web-lint' $flowNode @('node_modules/eslint/bin/eslint.js','src') $flowWeb
    Invoke-FlowVerificationStep 'web-tooling-contract' $flowNode @('--test','scripts/linter-glob-compat.test.mjs','scripts/continuity.test.mjs') $flowWeb
    # Bound local worker creation so a busy desktop does not turn worker-start
    # timeouts into misleading component failures. All test files still run.
    Invoke-FlowVerificationStep 'web-tests' $flowNode @('node_modules/vitest/vitest.mjs','run','--pool=threads','--maxWorkers=1') $flowWeb
    Invoke-FlowVerificationStep 'web-typecheck' $flowNode @('node_modules/typescript/bin/tsc','--noEmit') $flowWeb
    Invoke-FlowVerificationStep 'web-theme-sync' $flowNode @('scripts/theme.mjs','--check') $flowWeb
    Invoke-FlowVerificationStep 'web-prepaint' $flowNode @('--test','scripts/appearance.test.mjs','scripts/worker.test.mjs') $flowWeb
    Invoke-FlowVerificationStep 'web-build' $flowNode @('node_modules/vite/bin/vite.js','build') $flowWeb
    Invoke-FlowVerificationStep 'web-notices' $flowNode @('scripts/notices.mjs') $flowWeb
    Invoke-FlowVerificationStep 'web-offline' $flowNode @('scripts/offline.mjs') $flowWeb
    Invoke-FlowVerificationStep 'embedding-tests' $flowGo @('test','gen_web.go','gen_web_test.go')
    Invoke-FlowVerificationStep 'web-embedding' $flowGo @('run','gen_web.go')
    Invoke-FlowVerificationStep 'native-build' (Join-Path $flowVerifyRoot '.tools/msys64/usr/bin/bash.exe') @('-lc','JOBS=4 bash build/windows-native.sh')
    # The native build may have replaced its static archive. Refresh CGo's
    # cache stamp before unit tests consume the verified installation.
    . "$PSScriptRoot/Enter-FlowBuild.ps1"
    $flowPackages = (& $flowPython -X utf8 build/test_packages.py --list native).Split(' ')
    if ($LASTEXITCODE) { throw 'Package inventory changed during verification' }
    Invoke-FlowVerificationStep 'native-unit' $flowGo (@('test','-p','2','-json','-count=1','-timeout','180s')+$flowPackages) (Join-Path $flowVerifyRoot 'server')
    Invoke-FlowVerificationStep 'native-vet' $flowGo (@('vet')+$flowPackages) (Join-Path $flowVerifyRoot 'server')
    if ($Scope -eq 'Full') {
        Invoke-FlowVerificationStep 'native-race' $flowGo (@('test','-p','2','-race','-count=1','-timeout','180s')+$flowPackages) (Join-Path $flowVerifyRoot 'server')
        $flowPreviousCI = $env:CI
        try {
            $env:CI = '1' # Never reuse another project's listener for acceptance.
            Invoke-FlowVerificationStep 'browser' $flowNode @('node_modules/@playwright/test/cli.js','test') $flowWeb
            Invoke-FlowVerificationStep 'cross-browser' $flowNode @('node_modules/@playwright/test/cli.js','test','--config','playwright.critical.config.ts') $flowWeb
            Invoke-FlowVerificationStep 'interface-lab' $flowNode @('node_modules/@playwright/test/cli.js','test','--config','playwright.lab.config.ts') $flowWeb
        } finally { $env:CI = $flowPreviousCI }
    }
    $flowNativeReceipt = Join-Path $flowDeps '.flow-native-receipt.json'
    Copy-Item -LiteralPath $flowNativeReceipt -Destination (Join-Path $flowVerifyOutput 'native-toolchain.json')
    $flowVerifyReceipt.native_receipt_sha256 = (Get-FileHash -LiteralPath $flowNativeReceipt -Algorithm SHA256).Hash.ToLowerInvariant()
    $flowVerifyReceipt.passed = $true
} finally {
    $flowVerifyReceipt.finished_at = [DateTime]::UtcNow.ToString('o')
    $flowVerifyReceipt | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath (Join-Path $flowVerifyOutput 'receipt.json') -Encoding utf8
    Write-Host "Verification receipt: $flowVerifyOutput/receipt.json"
}
