# Exercise the isolated P25 QA build only. Abort if that application already exists.
param([Parameter(Mandatory=$true)][string]$Sha256,[string]$Adb='')
$ErrorActionPreference='Stop'
$package='studio.emblem.growth.p25qa'
$serial='127.0.0.1:16384'
$root=Split-Path -Parent $PSScriptRoot
$apk=Join-Path $root 'out/qa250/out/EmblemGrowth-1.15.0-x64.apk'
$log=Join-Path $root 'out/p25-qa.txt'
if((Get-FileHash -LiteralPath $apk -Algorithm SHA256).Hash -ne $Sha256){throw 'Wrong QA APK hash'}
if(!$Adb){
    $sdkAdb='E:\workspace\eg-sdk\android\platform-tools\adb.exe'
    $mumuProc=Get-Process MuMuNxMain -ErrorAction SilentlyContinue | Select-Object -First 1
    $Adb=if($mumuProc){Join-Path (Split-Path $mumuProc.Path) 'adb.exe'}elseif(Test-Path $sdkAdb){$sdkAdb}else{'adb'}
}
function Write-Run($msg){$msg|Out-File -FilePath $log -Encoding utf8 -Append;Write-Output $msg}
function Invoke-QADevice {
    $result=& $Adb -s $serial @args
    if($LASTEXITCODE){throw 'MuMu command failed'}
    $result
}
Write-Run ("MuMu P25 QA " + (Get-Date -Format s) + " " + $Sha256)
Write-Run (& $Adb connect $serial)
if((Invoke-QADevice get-state) -ne 'device'){throw 'No device'}
if((Invoke-QADevice shell pm list packages -u $package) -contains "package:$package"){throw 'Test package already present'}
$install=Invoke-QADevice install $apk
if(!($install -match 'Success')){throw 'QA installation failed'}
try {
    $meta=Invoke-QADevice shell dumpsys package $package | Select-String 'versionCode=|primaryCpuAbi=|versionName='
    if(!($meta -match 'versionName=1\.15\.0$') -or !($meta -match 'primaryCpuAbi=x86_64')){throw 'Unexpected QA build'}
    Write-Run $meta
    $component=(Invoke-QADevice shell cmd package resolve-activity --brief $package |Select-Object -Last 1).Trim()
    foreach($expected in 'P25-QA-WORKSHOP','P25-QA-RESTART'){
        Write-Run (Invoke-QADevice shell am start -S -W -n $component)
        $ok=$false
        for($i=0;$i -lt 25;$i++){
            Start-Sleep -Seconds 2
            $ui=(Invoke-QADevice exec-out uiautomator dump /dev/tty) -join ''
            if($ui -notmatch 'package="studio\.emblem\.growth\.p25qa"'){continue}
            if($ui -match 'P25-FAIL-[^"]+'){Write-Run $Matches[0];throw 'QA assertion failed'}
            if($ui.Contains($expected)){$ok=$true;break}
        }
        if(!$ok){throw "Missing $expected"}
        $shot=Join-Path $root ("out\" + $expected.ToLower() + ".png")
        & $Adb -s $serial exec-out screencap -p > $shot
        Write-Run "PASS $expected (screenshot: $shot)"
    }
} finally {
    Write-Run (Invoke-QADevice uninstall studio.emblem.growth.p25qa)
    if((Invoke-QADevice shell pm list packages $package) -contains "package:$package"){throw 'QA package still installed'}
    Write-Run 'QA package removed'
}
