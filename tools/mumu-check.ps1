param(
    [Parameter(Mandatory=$true,ParameterSetName='Upgrade')][string]$Apk,
    [Parameter(Mandatory=$true,ParameterSetName='Installed')][switch]$InstalledOnly,
    [string]$Serial='127.0.0.1:16384',
    [string]$Adb='',
    [string]$Tag='mumu-test'
)
# Repeatable in-place upgrade check for the project's debug packages.
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.Encoding]::UTF8
if(!$Adb){$Adb=Join-Path (Split-Path (Get-Process MuMuNxMain|Select-Object -First 1).Path) 'adb.exe'}
if($Serial -notmatch '^127\.0\.0\.1:\d+$' -or $Tag -notmatch '^[A-Za-z0-9_-]+$'){throw 'Use a local MuMu serial and simple log name'}
$root=Split-Path $PSScriptRoot -Parent
$log=Join-Path $root "out\$Tag.txt"
$pkg='studio.emblem.growth'
if(!$InstalledOnly){
    $apkPath=(Resolve-Path -LiteralPath $Apk).Path
    if((Split-Path $apkPath) -ne (Join-Path $root 'out') -or (Split-Path $apkPath -Leaf) -notmatch '^EmblemGrowth-[\d.]+-universal\.apk$'){throw 'Expected an EmblemGrowth universal build under out'}
}
function Write-Check($msg){$msg|Out-File -FilePath $log -Encoding utf8 -Append;Write-Output $msg}
function Read-Device {& $Adb -s $Serial @args}
Write-Check ("MuMu check " + (Get-Date -Format s))
Write-Check (& $Adb connect $Serial)
if((Read-Device get-state) -ne 'device'){throw 'MuMu is not connected'}
Write-Check (Read-Device shell getprop ro.product.cpu.abilist)
$old=Read-Device shell dumpsys package $pkg | Select-String 'versionCode=|primaryCpuAbi=|versionName='
if(!$old){throw 'No existing app at that serial. Stopping.'}
Write-Check $old
if(!$InstalledOnly){
    $installed=Read-Device install -r $apkPath
    Write-Check $installed
    if($LASTEXITCODE -or !($installed -match 'Success')){throw 'Upgrade failed. Existing data retained.'}
}
$current=(Read-Device shell dumpsys package $pkg | Select-String 'versionCode=|primaryCpuAbi=|versionName=')
Write-Check $current
if(!($current -match 'primaryCpuAbi=x86_64')){throw 'Expected the x86_64 build on MuMu'}
$component=(Read-Device shell cmd package resolve-activity --brief $pkg |Select-Object -Last 1).Trim()
if(!$component.StartsWith("$pkg/")){throw 'Launcher not found'}
for($i=1;$i -le 2;$i++){
    Write-Check "Cold start $i"
    $start=Read-Device shell am start -S -W -n $component
    Write-Check $start
    Start-Sleep -Seconds 2
    $p1=(Read-Device shell pidof $pkg)
    Start-Sleep -Seconds 6
    $p2=(Read-Device shell pidof $pkg)
    Write-Check "PID after 2s / 8s = $p1 / $p2"
    $activity=Read-Device shell dumpsys activity activities |Select-String '(mResumedActivity|topResumedActivity|ResumedActivity).*studio\.emblem\.growth'
    if($activity){Write-Check $activity}
    if(!$p2 -or $p1 -ne $p2){
        $events=Read-Device logcat -d -v brief -t 1500
        $match=$events|Select-String 'Start proc (\d+):studio\.emblem\.growth/|Process: studio\.emblem\.growth, PID: (\d+)'|Select-Object -Last 1
        if($match){
            $failed=$match.Matches[0].Groups[1].Value+$match.Matches[0].Groups[2].Value
            Write-Check (Read-Device logcat -d "--pid=$failed" -t 180 |Select-String 'mono-rt|AndroidRuntime|Fatal signal' |Select-Object -Last 50)
        }
        throw 'Startup process exited or changed'
    }
    if(!$activity -or !($start -match 'Status: ok')){throw 'Main activity is not in foreground'}
    # Accessibility can briefly expose only the WebView container on first launch.
    for($attempt=1;$attempt -le 3;$attempt++){
        $ui=(Read-Device exec-out uiautomator dump /dev/tty) -join ''
        $nodes=([regex]::Matches($ui,'package="studio\.emblem\.growth"')).Count
        $oldHome=$ui -match '反解' -and $ui -match '规划'
        $newHome=$ui -match '首页' -and $ui -match '队伍' -and $ui -match '记录' -and $ui -match '凹点' -and $ui -match '更多' -and $ui -match '下一步'
        $ready=$nodes -gt 0 -and $ui -match 'android.webkit.WebView' -and ($oldHome -or $newHome)
        Write-Check "UI check $attempt, app nodes = $nodes, home ready = $ready"
        if($ready){break}
        Start-Sleep -Seconds 1
    }
    $fatal=Read-Device logcat -d "--pid=$p2" -t 300 |Select-String 'FATAL EXCEPTION|FATAL UNHANDLED EXCEPTION|Uncaught |System\.TypeLoadException'
    if($fatal){Write-Check $fatal;throw 'Exception during startup'}
    if(!$ready -or (Read-Device shell pidof $pkg) -ne $p2){throw 'Could not verify home screen in the same process'}
}
Write-Check 'Two startup and home screen checks passed'
