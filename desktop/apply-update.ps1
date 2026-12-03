$ErrorActionPreference = 'Stop'
$packageRoot = Split-Path $PSScriptRoot -Parent
$installRoot = Join-Path $env:LOCALAPPDATA 'Programs\MTCS'
$manifestPath = Join-Path $packageRoot 'PACKAGE-VERIFICATION.json'
if (-not (Test-Path -LiteralPath $manifestPath)) { throw 'Extract the complete MTCS update ZIP before running the updater.' }
$manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
if ($manifest.platform -ne 'windows-x64' -or $manifest.version -ne '0.1.2-alpha') { throw 'This is not the MTCS PC 0.1.2 update package.' }
# Validate all packaged bytes before modifying the installed application.
foreach ($entry in $manifest.files.PSObject.Properties) {
    if ($entry.Name -notmatch '^[A-Za-z0-9_. /-]+$' -or $entry.Name -match '(^|[/\\])\.\.([/\\]|$)' -or [IO.Path]::IsPathRooted($entry.Name)) { throw 'Unsafe package path.' }
    $source = Join-Path $packageRoot $entry.Name
    if (-not (Test-Path -LiteralPath $source -PathType Leaf)) { throw "Missing update file: $($entry.Name)" }
    if ((Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash.ToLowerInvariant() -ne $entry.Value) { throw "Update checksum mismatch: $($entry.Name)" }
}
$installedNode = Join-Path $installRoot 'runtime\node.exe'
if (-not (Test-Path -LiteralPath $installedNode)) { throw 'An installed MTCS PC client was not found. Use Start MTCS.cmd in this extracted folder for portable operation.' }
$running = Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.Equals($installedNode,[StringComparison]::OrdinalIgnoreCase) }
if ($running) { throw 'Close the installed MTCS server window first, then run this updater again. Save any open MTCS forms before closing it.' }
foreach ($entry in $manifest.files.PSObject.Properties) {
    $source = Join-Path $packageRoot $entry.Name
    $destination = Join-Path $installRoot $entry.Name
    New-Item -ItemType Directory -Force -Path (Split-Path $destination -Parent) | Out-Null
    Copy-Item -LiteralPath $source -Destination $destination -Force
}
Copy-Item -LiteralPath $manifestPath -Destination (Join-Path $installRoot 'PACKAGE-VERIFICATION.json') -Force
Write-Host 'MTCS PC updated to 0.1.2. Your separate MTCS-PC vault, login and pairing settings were retained.'
Start-Process -FilePath (Join-Path $installRoot 'Start MTCS.cmd') -WorkingDirectory $installRoot
