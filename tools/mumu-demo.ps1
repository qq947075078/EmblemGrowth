# Run after mumu-check on a dedicated Chinese 960x540 MuMu test instance.
# The only permitted import is a new export of the sole built-in demo.
param([switch]$ConfirmDemo,[string]$Adb='')
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.Encoding]::UTF8
if(!$Adb){$Adb=Join-Path (Split-Path (Get-Process MuMuNxMain|Select-Object -First 1).Path) 'adb.exe'}
$app='studio.emblem.growth'
$picker='com.android.documentsui'
function Invoke-DemoAdb {
    $result=& $Adb -s 127.0.0.1:16384 @args
    if($LASTEXITCODE){throw 'MuMu command failed'}
    $result
}
function Read-DemoScreen($package){
    # Never persist dumps of the system file list.
    for($i=0;$i -lt 3;$i++){
        Start-Sleep -Milliseconds 450
        $raw=(Invoke-DemoAdb exec-out uiautomator dump /dev/tty) -join ''
        if($raw -match '<hierarchy.*</hierarchy>'){
            $tree=[xml]$Matches[0]
            $nodes=@($tree.SelectNodes("//node[@package='$package']"))
            if($nodes.Count -gt 2){$script:screen=$nodes;return}
        }
    }
    throw "Unexpected screen, expected $package"
}
function Press-DemoLabel($label){
    $found=@($script:screen | Where-Object {$_.text -ceq $label -and $_.enabled -eq 'true' -and $_.bounds -ne '[0,0][0,0]'})
    if($found.Count -ne 1 -or $found[0].bounds -notmatch '^\[(\d+),(\d+)\]\[(\d+),(\d+)\]$'){throw "Missing or ambiguous control: $label"}
    $x=[int](([int]$Matches[1]+[int]$Matches[3])/2)
    $y=[int](([int]$Matches[2]+[int]$Matches[4])/2)
    if($x -le 0 -or $x -ge 960 -or $y -le 24 -or $y -ge 540){throw 'Invalid tap bounds'}
    Invoke-DemoAdb shell input tap $x $y
}
function Assert-DemoOnly {
    $labels=$script:screen.text
    if($labels -notcontains '迪托利希 · 示例' -or $labels -notcontains '剑客　Lv.14　6 次观测' -or
       $labels -notcontains '当前档案 迪托利希' -or $labels -contains '删除当前档案' -or
       ($labels -match '^打开档案 ').Count -gt 0){throw 'Only an untouched sole demo is allowed'}
}

Read-DemoScreen $app
if($screen.text -notcontains '迪托利希 Lv. 14' -or !($screen.text -match '示例档案')){throw 'Expected demo home'}
# wm size describes the device's natural orientation. Taps use the rotated app coordinates.
if(!($screen.bounds -match '^\[0,(0|24)\]\[960,540\]$')){throw 'Expected a 960x540 landscape app window'}
Press-DemoLabel '档案'
Read-DemoScreen $app
Assert-DemoOnly
Invoke-DemoAdb shell input swipe 480 414 480 86 380
Read-DemoScreen $app
Assert-DemoOnly
if($screen.text -notcontains '纹章助手　0.4.2'){throw 'Wrong build'}
Press-DemoLabel '查看快照与恢复已删档案'
Read-DemoScreen $app
if(($screen.text -eq '查看').Count -ne 1 -or $screen.text -notcontains '旧版迁移前'){throw 'Expected just the migration snapshot'}
Write-Output 'PASS sole demo, Lv.14, 6 observations, legacy snapshot'
Press-DemoLabel '导出备份'
Read-DemoScreen $picker
$names=@($screen | Where-Object {$_.class -eq 'android.widget.EditText' -and $_.text -match '^纹章助手存档-\d{8}-\d{6}\.json$'})
if($names.Count -ne 1 -or $screen.text -notcontains 'Download 中的文件'){throw 'Expected a new JSON in Download'}
$name=$names[0].text
if(($screen.text -eq $name).Count -ne 1){throw 'Duplicate export name'}
Press-DemoLabel '保存'
Read-DemoScreen $app
Assert-DemoOnly
if($screen.text -notcontains '备份已导出'){throw 'Export was not acknowledged'}
Write-Output "Export returned to app: $name"
Press-DemoLabel '导入备份'
Read-DemoScreen $picker
if($screen.text -notcontains 'Download 中的文件'){throw 'Not the original Download folder'}
Press-DemoLabel $name
Read-DemoScreen $app
if($screen.text -notcontains '导入备份？' -or !($screen.text -match '^共 1 份档案，当前为「迪托利希」Lv\. 14。.*重新核对种子。$')){throw 'Wrong preview'}
Write-Output 'PASS selected this exact export and checked single demo import preview'
if($ConfirmDemo){
    Press-DemoLabel '确认'
    Read-DemoScreen $app
    Assert-DemoOnly
    if($screen.text -notcontains '导入备份成功'){throw 'No import success indication'}
    Write-Output 'PASS confirmed re-import of same demo'
}else{
    Press-DemoLabel '取消'
    Read-DemoScreen $app
    Assert-DemoOnly
    Write-Output 'PASS canceled preview'
}
Press-DemoLabel '记录'
Read-DemoScreen $app
if($screen.text -notcontains '迪托利希 Lv. 14' -or !($screen.text -match '已载入 6 级示例')){throw 'Missing demo after round trip'}
Write-Output 'PASS demo records after round trip'

