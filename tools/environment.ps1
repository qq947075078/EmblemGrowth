# Keep the isolated toolchain scoped to the calling script. A normal .NET 10
# installation is used if there is no private workstation toolchain.
$toolRoot = if ($env:EMBLEM_TOOL_ROOT) { $env:EMBLEM_TOOL_ROOT } else { 'E:\workspace\eg-sdk' }
$dotnetExe = 'dotnet'
$feedArgs = @()
if (Test-Path "$toolRoot\dotnet\dotnet.exe") {
    $env:DOTNET_ROOT = "$toolRoot\dotnet"
    $env:DOTNET_CLI_HOME = "$toolRoot\home"
    $env:DOTNET_CLI_WORKLOAD_UPDATE_NOTIFY_DISABLE = '1'
    $env:NUGET_PACKAGES = "$toolRoot\packages"
    $dotnetExe = "$toolRoot\dotnet\dotnet.exe"
    if (Test-Path "$toolRoot\local") { $feedArgs += "-p:RestoreSources=$toolRoot\local" }
}
