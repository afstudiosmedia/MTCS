param(
    [Parameter(Mandatory)][string]$Sdk,
    [Parameter(Mandatory)][string]$Keystore,
    [string]$Alias = 'mtcs-release',
    [string]$BuildTools = '35.0.1',
    [string]$Output = 'build/MTCS-0.1.2-alpha.apk'
)

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$sdkTools = Join-Path $Sdk "build-tools/$BuildTools"
$androidJar = Join-Path $Sdk 'platforms/android-35/android.jar'
$outputPath = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Output)
$scratch = Join-Path $root ('build/android/' + [Guid]::NewGuid().ToString('N'))
$main = Join-Path $root 'app/src/main'

function Invoke-Checked([string]$Program, [string[]]$Arguments) {
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program exited with code $LASTEXITCODE" }
}

if (-not $env:MTCS_SIGNING_PASSWORD) { throw 'Set MTCS_SIGNING_PASSWORD for the MTCS keystore.' }
New-Item -ItemType Directory -Force $scratch, "$scratch/classes", (Split-Path $outputPath -Parent) | Out-Null
$sources = @(Get-ChildItem "$main/java" -Recurse -Filter '*.java' | ForEach-Object FullName)
$gradleConfig = Get-Content "$root/app/build.gradle" -Raw
$version = [regex]::Match($gradleConfig, "versionName '([^']+)'").Groups[1].Value
$versionCode = [regex]::Match($gradleConfig, 'versionCode (\d+)').Groups[1].Value
if (-not $version -or -not $versionCode) { throw 'Android build version is missing.' }

Invoke-Checked "$sdkTools/aapt2.exe" @('compile', '--dir', "$main/res", '-o', "$scratch/res.zip")
$sourceManifest = [IO.File]::ReadAllText("$main/AndroidManifest.xml")
$applicationId = [regex]::Match($gradleConfig, "applicationId '([^']+)'").Groups[1].Value
if (-not $applicationId) { throw 'Android application ID is missing.' }
[IO.File]::WriteAllText("$scratch/AndroidManifest.xml", $sourceManifest.Replace('<manifest ', "<manifest package=""$applicationId"" "))
Invoke-Checked "$sdkTools/aapt2.exe" @('link', '-I', $androidJar, '--manifest', "$scratch/AndroidManifest.xml",
    '--min-sdk-version', '26', '--target-sdk-version', '35', '--version-code', $versionCode,
    '--version-name', $version, '-A', "$root/web", '--java', "$scratch/generated",
    '-o', "$scratch/unsigned.apk", "$scratch/res.zip")
$sources += @(Get-ChildItem "$scratch/generated" -Recurse -Filter '*.java' | ForEach-Object FullName)
Invoke-Checked 'javac' (@('--release', '17', '-encoding', 'UTF-8', '-classpath', $androidJar, '-d', "$scratch/classes") + $sources)
Invoke-Checked 'jar' @('cf', "$scratch/classes.jar", '-C', "$scratch/classes", '.')
Invoke-Checked "$sdkTools/d8.bat" @('--release', '--min-api', '26', '--lib', $androidJar,
    '--output', $scratch, "$scratch/classes.jar")
Invoke-Checked 'jar' @('uf', "$scratch/unsigned.apk", '-C', $scratch, 'classes.dex')
Invoke-Checked "$sdkTools/zipalign.exe" @('-f', '4', "$scratch/unsigned.apk", "$scratch/aligned.apk")
Invoke-Checked "$sdkTools/apksigner.bat" @('sign', '--ks', $Keystore, '--ks-key-alias', $Alias,
    '--ks-pass', 'env:MTCS_SIGNING_PASSWORD', '--key-pass', 'env:MTCS_SIGNING_PASSWORD',
    '--out', $outputPath, "$scratch/aligned.apk")
Invoke-Checked "$sdkTools/zipalign.exe" @('-c', '4', $outputPath)
Invoke-Checked "$sdkTools/apksigner.bat" @('verify', '--verbose', '--print-certs', $outputPath)
Invoke-Checked "$sdkTools/aapt2.exe" @('dump', 'badging', $outputPath)
Get-FileHash -LiteralPath $outputPath -Algorithm SHA256
