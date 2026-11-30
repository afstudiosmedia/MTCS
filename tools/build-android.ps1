param(
    [Parameter(Mandatory)][string]$Sdk,
    [Parameter(Mandatory)][string]$Keystore,
    [string]$Alias = 'mtcs-release',
    [string]$BuildTools = '35.0.1',
    [string]$Output = 'build/MTCS-0.1.4-alpha.apk',
    [string]$PreviousApk
)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
if (-not $env:MTCS_SIGNING_PASSWORD) { throw 'Set MTCS_SIGNING_PASSWORD privately for the existing MTCS key.' }
if (-not (Test-Path -LiteralPath $Keystore)) { throw 'The existing MTCS release keystore is required.' }
$env:ANDROID_HOME = $Sdk
$env:MTCS_KEYSTORE = (Resolve-Path -LiteralPath $Keystore).Path
$env:MTCS_KEY_ALIAS = $Alias
Push-Location $root
try {
    & "$root/gradlew.bat" ':app:assembleRelease' ':app:testReleaseUnitTest'
    if ($LASTEXITCODE -ne 0) { throw 'Gradle build or tests failed.' }
    $built = Join-Path $root 'app/build/outputs/apk/release/app-release.apk'
    $target = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Output)
    New-Item -ItemType Directory -Force (Split-Path $target -Parent) | Out-Null
    Copy-Item -LiteralPath $built -Destination $target
    & "$Sdk/build-tools/$BuildTools/apksigner.bat" verify --verbose --print-certs $target
    if ($LASTEXITCODE -ne 0) { throw 'APK signature verification failed.' }
    & "$Sdk/build-tools/$BuildTools/aapt2.exe" dump badging $target
    if ($LASTEXITCODE -ne 0) { throw 'APK metadata verification failed.' }
    Get-FileHash -LiteralPath $target -Algorithm SHA256
    if ($PreviousApk) {
        python "$root/tools/verify-update.py" --sdk $Sdk --previous $PreviousApk --candidate $target --build-tools $BuildTools
        if ($LASTEXITCODE -ne 0) { throw 'APK update compatibility verification failed.' }
    }
} finally { Pop-Location }
