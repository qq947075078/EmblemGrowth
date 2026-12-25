# Exercise the isolated QA build only. Abort if that application already exists.
param([Parameter(Mandatory=$true)][string]$Sha256,[string]$Adb='')
$ErrorActionPreference='Stop'
$package='studio.emblem.growth.p6qa'
$serial='127.0.0.1:16384'
$root=Split-Path -Parent $PSScriptRoot
$apk=Join-Path $root 'out/qa060/out/EmblemGrowth-0.6.0-universal.apk'
$log=Join-Path $root 'out/p6-qa.txt'
if((Get-FileHash -LiteralPath $apk -Algorithm SHA256).Hash -ne $Sha256){throw 'Wrong QA APK hash'}
if(!$Adb){$Adb=Join-Path (Split-Path (Get-Process MuMuNxMain|Select-Object -First 1).Path) 'adb.exe'}
function Write-Run($msg){$msg|Out-File -FilePath $log -Encoding utf8 -Append;Write-Output $msg}
function Invoke-QADevice {
    $result=& $Adb -s $serial @args
    if($LASTEXITCODE){throw 'MuMu command failed'}
    $result
}
Write-Run ("MuMu QA " + (Get-Date -Format s) + " " + $Sha256)
Write-Run (& $Adb connect $serial)
if((Invoke-QADevice get-state) -ne 'device'){throw 'No device'}
if((Invoke-QADevice shell pm list packages -u $package) -contains "package:$package"){throw 'Test package already present'}
$install=Invoke-QADevice install $apk
if(!($install -match 'Success')){throw 'QA installation failed'}
try {
    $meta=Invoke-QADevice shell dumpsys package $package | Select-String 'versionCode=|primaryCpuAbi=|versionName='
    if(!($meta -match 'versionName=0\.6\.0$') -or !($meta -match 'primaryCpuAbi=x86_64')){throw 'Unexpected QA build'}
    Write-Run $meta
    $component=(Invoke-QADevice shell cmd package resolve-activity --brief $package |Select-Object -Last 1).Trim()
    if(!$component.StartsWith("$package/")){throw 'Unexpected launcher'}
    foreach($expected in 'P6-QA-EXAM-7','P6-QA-UNDO-LOCK'){
        Write-Run (Invoke-QADevice shell am start -S -W -n $component)
        $ok=$false
        for($i=0;$i -lt 8;$i++){
            Start-Sleep -Seconds 2
            $ui=(Invoke-QADevice exec-out uiautomator dump /dev/tty) -join ''
            if($ui -notmatch 'package="studio\.emblem\.growth\.p6qa"'){continue}
            if($ui -match 'P6-FAIL-[^"]+'){Write-Run $Matches[0];throw 'QA assertion failed'}
            if($ui.Contains($expected)){$ok=$true;break}
        }
        if(!$ok){throw "Missing $expected"}
        Write-Run "PASS $expected"
    }
} finally {
    Write-Run (Invoke-QADevice uninstall studio.emblem.growth.p6qa)
    if((Invoke-QADevice shell pm list packages $package) -contains "package:$package"){throw 'QA package still installed'}
    Write-Run 'QA package removed'
}
