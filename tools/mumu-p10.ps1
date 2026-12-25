# Exercise the isolated P10 QA build only (includes abrupt am force-stop crash recovery + memory dump).
param([Parameter(Mandatory=$true)][string]$Sha256,[string]$Adb='')
$ErrorActionPreference='Stop'
$package='studio.emblem.growth.p10qa'
$serial='127.0.0.1:16384'
$root=Split-Path -Parent $PSScriptRoot
$apk=Join-Path $root 'out/qa100/out/EmblemGrowth-1.0.0-universal.apk'
$log=Join-Path $root 'out/p10-qa.txt'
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
Write-Run ("MuMu P10 QA " + (Get-Date -Format s) + " " + $Sha256)
Write-Run (& $Adb connect $serial)
if((Invoke-QADevice get-state) -ne 'device'){throw 'No device'}
if((Invoke-QADevice shell pm list packages -u $package) -contains "package:$package"){throw 'Test package already present'}
$install=Invoke-QADevice install $apk
if(!($install -match 'Success')){throw 'QA installation failed'}
try {
    $meta=Invoke-QADevice shell dumpsys package $package | Select-String 'versionCode=|primaryCpuAbi=|versionName='
    if(!($meta -match 'versionName=1\.0\.0$') -or !($meta -match 'primaryCpuAbi=x86_64')){throw 'Unexpected QA build'}
    Write-Run $meta
    $component=(Invoke-QADevice shell cmd package resolve-activity --brief $package |Select-Object -Last 1).Trim()
    foreach($expected in 'P10-QA-STRESS-OK','P10-QA-RECOVER-OK'){
        Write-Run (Invoke-QADevice shell am start -S -W -n $component)
        $ok=$false
        for($i=0;$i -lt 10;$i++){
            Start-Sleep -Seconds 2
            $ui=(Invoke-QADevice exec-out uiautomator dump /dev/tty) -join ''
            if($ui -notmatch 'package="studio\.emblem\.growth\.p10qa"'){continue}
            if($ui -match 'P10-FAIL-[^"]+'){Write-Run $Matches[0];throw 'QA assertion failed'}
            if($ui.Contains($expected)){$ok=$true;break}
        }
        if(!$ok){throw "Missing $expected"}
        Write-Run "PASS $expected"
        if($expected -eq 'P10-QA-STRESS-OK'){
            $mem=(Invoke-QADevice shell dumpsys meminfo $package | Select-String 'TOTAL PSS:|TOTAL:')
            Write-Run ("MEMINFO " + ($mem -join ' | '))
            Invoke-QADevice shell am force-stop $package | Out-Null
            Write-Run 'Simulated abrupt force-stop'
        }
    }
} finally {
    Write-Run (Invoke-QADevice uninstall studio.emblem.growth.p10qa)
    if((Invoke-QADevice shell pm list packages $package) -contains "package:$package"){throw 'QA package still installed'}
    Write-Run 'QA package removed'
}
