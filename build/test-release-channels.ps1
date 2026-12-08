# Offline channel-selection boundary regression; no executable or network use.
$ErrorActionPreference = 'Stop'
. (Join-Path (Split-Path $PSScriptRoot -Parent) 'distribution/FlowRelease.ps1')
$fixtureCommit = 'a' * 40
$fixtureLatestTag = 'MatriX.145.Flow-v0.1.0'
function Release([string]$Tag, [bool]$Preview, [bool]$Draft = $false) {
    [pscustomobject]@{tag_name=$Tag;prerelease=$Preview;draft=$Draft;assets=@([pscustomobject]@{name='release.json';browser_download_url="https://github.com/gnbk21/TorrServer-Flow/releases/download/$Tag/release.json"})}
}
$fixtureReleases = @(
    (Release 'MatriX.145.Flow-dev-unknown' $false),
    (Release 'MatriX.145.Flow-preview.999' $false),
    (Release 'MatriX.145.Flow-v1.0.0' $true),
    (Release 'MatriX.145.Flow-v99.0.0' $false $true),
    (Release 'MatriX.145.Flow-preview.2' $true),
    (Release 'MatriX.145.Flow-v0.1.0' $false)
)
function Invoke-RestMethod {
    param([string]$Uri, $Headers, $TimeoutSec)
    if ($Uri -like 'https://api.github.com/*') {
        if ($Uri -like '*/latest') { return ($fixtureReleases | Where-Object { $_.tag_name -eq $fixtureLatestTag }) }
        # Match Invoke-RestMethod's JSON-array output rather than PowerShell
        # function return enumeration, which hid the live API regression.
        Write-Output -NoEnumerate $fixtureReleases
        return
    }
    $tag = ($Uri -split '/')[-2]
    $channel = 'stable'
    if ($tag -match 'preview|alpha|beta|rc') { $channel = 'preview' }
    [pscustomobject]@{schema_version=1;repository='gnbk21/TorrServer-Flow';channel=$channel;Version=$tag;commit=$fixtureCommit}
}
if ((Get-FlowRelease stable).Version -ne 'MatriX.145.Flow-v0.1.0') { throw 'Stable selection accepted a draft, preview or development tag.' }
if ((Get-FlowRelease preview).Version -ne 'MatriX.145.Flow-preview.2') { throw 'Preview selection accepted a stable tag.' }
$fixtureReleases = @((Release 'MatriX.145.Flow-v1.0.0-rc.1' $true))
if ((Get-FlowRelease preview).Version -ne 'MatriX.145.Flow-v1.0.0-rc.1') { throw 'Versioned release candidate was rejected.' }
$fixtureReleases = @((Release 'MatriX.145.Flow-dev-unknown' $true))
$rejected = $false
try { [void](Get-FlowRelease preview) } catch { $rejected = $_.Exception.Message -like 'No published Flow*' }
if (-not $rejected) { throw 'Development-only releases were accepted as previews.' }
Write-Output 'Release channel selection passed.'
if ((Compare-FlowVersions 'MatriX.145.Flow-v1.10.0' 'MatriX.145.Flow-v1.9.9') -le 0) { throw 'Version comparison is lexical.' }
if ((Compare-FlowVersions 'MatriX.145.Flow-v1.1.0' 'MatriX.145.Flow-v1.1.0-rc.4') -le 0) { throw 'Stable did not sort above its candidate.' }
$fixtureLatestTag = 'MatriX.148.Flow-v1.2.0'
$fixtureReleases = @(
    (Release 'MatriX.145.Flow-v1.1.9' $false),
    (Release 'MatriX.148.Flow-v1.2.0' $false),
    (Release 'MatriX.148.Flow-v1.3.0' $false $true),
    (Release 'MatriX.145.Flow-v1.1.9-rc.9' $true),
    (Release 'MatriX.148.Flow-v1.2.0-rc.1' $true),
    (Release 'MatriX.148.Flow-dev-local' $true)
)
if ((Get-FlowRelease stable).Version -ne $fixtureLatestTag) { throw 'New-prefix stable release was rejected.' }
if ((Get-FlowRelease preview).Version -ne 'MatriX.148.Flow-v1.2.0-rc.1') { throw 'Mixed-prefix preview selection failed.' }
if ((Compare-FlowVersions 'MatriX.148.Flow-v1.2.0' 'MatriX.145.Flow-v1.1.9') -le 0) { throw 'Cross-prefix upgrade failed.' }
if ((Compare-FlowVersions 'MatriX.148.Flow-v1.2.0' 'MatriX.145.Flow-v1.10.0') -ge 0) { throw 'Prefix overrode Flow semantic version ordering.' }
Write-Output 'Legacy/current prefix compatibility passed.'

$fixtureLatestTag = 'MatriX.152.Flow-v1.5.0'
$fixtureReleases = @(
    (Release 'MatriX.148.Flow-v1.4.0' $false),
    (Release 'MatriX.152.Flow-v1.5.0' $false),
    (Release 'MatriX.152.Flow-v1.5.0-rc.1' $true)
)
if ((Get-FlowRelease stable).Version -ne $fixtureLatestTag) { throw '152-prefix stable release was rejected.' }
if ((Get-FlowRelease preview).Version -ne 'MatriX.152.Flow-v1.5.0-rc.1') { throw '152-prefix preview selection failed.' }
if ((Compare-FlowVersions 'MatriX.152.Flow-v1.5.0' 'MatriX.148.Flow-v1.4.0') -le 0) { throw 'Cross-prefix 148->152 upgrade failed.' }
Write-Output '152 prefix selection passed.'

# Rate-limit fallback and bearer header scoping checks
$seenApiAuth = $null
$seenAssetAuth = $null
$directChannel = 'stable'
function Invoke-RestMethod {
    param([string]$Uri, $Headers, $TimeoutSec)
    if ($Uri -like 'https://api.github.com/*') {
        $script:seenApiAuth = $Headers['Authorization']
        throw 'The remote server returned an error: (403) Forbidden.'
    }
    $script:seenAssetAuth = $Headers['Authorization']
    if ($Uri -ne 'https://github.com/gnbk21/TorrServer-Flow/releases/latest/download/release.json') {
        throw "Unexpected fallback URL: $Uri"
    }
    [pscustomobject]@{schema_version=1;repository='gnbk21/TorrServer-Flow';channel=$script:directChannel;Version='MatriX.152.Flow-v1.5.0';commit=$fixtureCommit}
}
$prevFlowTok = $env:FLOW_GITHUB_TOKEN
$prevGhTok = $env:GITHUB_TOKEN
try {
    $env:FLOW_GITHUB_TOKEN = 'test-token-value'
    $env:GITHUB_TOKEN = $null
    $fallback = Get-FlowRelease stable
    if ($fallback.Version -ne 'MatriX.152.Flow-v1.5.0') { throw 'Direct stable fallback failed.' }
    if ($seenApiAuth -ne 'Bearer test-token-value') { throw 'Bearer token was not attached to api.github.com call.' }
    if ($null -ne $seenAssetAuth) { throw 'Authorization header leaked to release asset CDN URL.' }

    $directChannel = 'preview'
    $rejectedTamper = $false
    try { [void](Get-FlowRelease stable) } catch { $rejectedTamper = $_.Exception.Message -eq 'Invalid Flow release identity or channel.' }
    if (-not $rejectedTamper) { throw 'Tampered/preview manifest from fallback URL was not rejected.' }
} finally {
    $env:FLOW_GITHUB_TOKEN = $prevFlowTok
    $env:GITHUB_TOKEN = $prevGhTok
}
Write-Output 'Rate-limit fallback and bearer header isolation passed.'
