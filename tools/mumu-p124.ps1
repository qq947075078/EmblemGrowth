# Exercise the isolated 1.2.4 QA build on MuMu to measure real Android Mono LLVM AOT full 2^31 seed search latency.
$ErrorActionPreference='Stop'
$package='studio.emblem.growth.p124qa'
$serial='127.0.0.1:16384'
$root=Split-Path -Parent $PSScriptRoot
$apk=Join-Path $root 'out/qa124/out/EmblemGrowth-1.2.4-x64.apk'
$log=Join-Path $root 'out/p124-qa.txt'
Remove-Item $log -ErrorAction SilentlyContinue
$sdkAdb='E:\workspace\eg-sdk\android\platform-tools\adb.exe'
$mumuProc=Get-Process MuMuNxMain -ErrorAction SilentlyContinue | Select-Object -First 1
$Adb=if($mumuProc){Join-Path (Split-Path $mumuProc.Path) 'adb.exe'}elseif(Test-Path $sdkAdb){$sdkAdb}else{'adb'}
function Write-Run($msg){$msg|Out-File -FilePath $log -Encoding utf8 -Append;Write-Output $msg}
function Invoke-QADevice {
    $result=& $Adb -s $serial @args
    if($LASTEXITCODE){throw 'MuMu command failed'}
    $result
}
$sha=(Get-FileHash -LiteralPath $apk -Algorithm SHA256).Hash
Write-Run ("MuMu P124 QA " + (Get-Date -Format s) + " " + $sha)
Write-Run (& $Adb connect $serial)
if((Invoke-QADevice get-state) -ne 'device'){throw 'No device'}
if((Invoke-QADevice shell pm list packages -u $package) -contains "package:$package"){throw 'Test package already present'}
$install=Invoke-QADevice install $apk
if(!($install -match 'Success')){throw 'QA installation failed'}
try {
    $component=(Invoke-QADevice shell cmd package resolve-activity --brief $package | Select-Object -Last 1).Trim()
    Write-Run (Invoke-QADevice shell am start -S -W -n $component)
    $ok=$false
    for($i=0;$i -lt 30;$i++){
        Start-Sleep -Seconds 2
        $ui=(Invoke-QADevice exec-out uiautomator dump /dev/tty) -join ''
        if($ui -notmatch 'package="studio\.emblem\.growth\.p124qa"'){continue}
        if($ui -match 'P124-FAIL-[^"<]+'){Write-Run $Matches[0];throw 'QA assertion failed'}
        if($ui -match 'P124-QA-OK-[^"<]+'){Write-Run ("PASS " + $Matches[0]);$ok=$true;break}
    }
    if(!$ok){throw 'Timed out waiting for P124-QA-OK'}
} finally {
    Write-Run (Invoke-QADevice uninstall studio.emblem.growth.p124qa)
    Remove-Item (Join-Path $root 'out/qa124') -Recurse -Force -ErrorAction SilentlyContinue
    Write-Run 'QA package and temp dir removed'
}
