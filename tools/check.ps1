param([switch]$Full,[switch]$Diagnostics)
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot/environment.ps1"
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    & $dotnetExe build tests/Checks.csproj -c Release -p:UseSharedCompilation=false @feedArgs
    if($LASTEXITCODE) { throw 'Core build failed' }
    $flags = @()
    if($Full){ $flags += '--full' }
    if($Diagnostics){ $flags += '--diagnostics' }
    & $dotnetExe tests/bin/Release/net10.0/Checks.dll @flags
    if($LASTEXITCODE){ throw 'Core tests failed' }
} finally { Pop-Location }
