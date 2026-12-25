# Navigation checks. Exam test is restricted to a new isolated QA package.
param([switch]$IsolatedExam,[string]$Adb='')
$package=if($IsolatedExam){'studio.emblem.growth.p5qa'}else{'studio.emblem.growth'}
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.Encoding]::UTF8
if(!$Adb){$Adb=Join-Path (Split-Path (Get-Process MuMuNxMain|Select-Object -First 1).Path) 'adb.exe'}
function Invoke-WorkshopDevice {
    $result=& $Adb -s 127.0.0.1:16384 @args
    if($LASTEXITCODE){throw 'MuMu command failed'}
    $result
}
function Read-WorkshopPage {
    for($i=0;$i -lt 3;$i++){
        Start-Sleep -Milliseconds 450
        $raw=(Invoke-WorkshopDevice exec-out uiautomator dump /dev/tty) -join ''
        if($raw -match '<hierarchy.*</hierarchy>'){
            $tree=[xml]$Matches[0]
            $nodes=@($tree.SelectNodes("//node[@package='$package']"))
            if($nodes.Count -gt 12){$script:screen=$nodes;return}
        }
    }
    throw 'Workshop screen unavailable'
}
function Assert-WorkshopPage([string]$pattern){
    if(!($screen.text -match $pattern)){throw "Missing $pattern"}
}
function Select-WorkshopTab([string]$label){
    $found=@($screen | Where-Object {$_.text -ceq $label -and $_.enabled -eq 'true' -and $_.bounds -ne '[0,0][0,0]'})
    if($found.Count -ne 1 -or $found[0].bounds -notmatch '^\[(\d+),(\d+)\]\[(\d+),(\d+)\]$'){throw "Missing or ambiguous tab: $label"}
    $x=[int](([int]$Matches[1]+[int]$Matches[3])/2)
    $y=[int](([int]$Matches[2]+[int]$Matches[4])/2)
    if($x -le 0 -or $x -ge 960 -or $y -lt 470 -or $y -ge 540){throw 'Not a bottom control'}
    Invoke-WorkshopDevice shell input tap $x $y
    Read-WorkshopPage
}
if(!((Invoke-WorkshopDevice shell dumpsys package $package) -match 'versionName=0\.5\.0$')){throw 'Wrong build'}
Read-WorkshopPage
if(!($screen.bounds -match '^\[0,(0|24)\]\[960,540\]$')){throw 'Expected landscape app'}
foreach($label in '首页','队伍','记录','凹点','更多','下一步','迪托利希','Lv\. 14','示例档案'){Assert-WorkshopPage $label}
if(!($screen | Where-Object {$_.text -match '前往反解|选择读档位置|继续反解' -and $_.bounds -ne '[0,0][0,0]'})){throw 'No first-screen demo action'}
Write-Output 'PASS home, demo Lv.14, next step, navigation'
Select-WorkshopTab '队伍'
Assert-WorkshopPage '我的队伍'
Assert-WorkshopPage '1 份档案'
Assert-WorkshopPage '示例'
if($screen.text -contains '删除当前档案'){throw 'Not the sole demo'}
Select-WorkshopTab '记录'
Assert-WorkshopPage '升级记录'
Assert-WorkshopPage '已载入 6 级示例'
Assert-WorkshopPage '清空本次'
Select-WorkshopTab '凹点'
Assert-WorkshopPage '反解成长种子'
Assert-WorkshopPage '规划'
Select-WorkshopTab '更多'
foreach($label in '显示与操作','实战常亮','操作振动','备份与恢复'){Assert-WorkshopPage $label}
Select-WorkshopTab '首页'
Assert-WorkshopPage '下一步'
Assert-WorkshopPage 'Lv\. 14'
Write-Output 'PASS team, six demo observations, search/planner tabs, preferences, backups, return home'

if(!$IsolatedExam){return}
# Only the unchanged built-in six-level sample may enter this path.
function Press-DemoStep([string]$pattern){
    $nodes=@($screen|Where-Object {$_.text -match $pattern -and $_.enabled -eq 'true' -and $_.bounds -ne '[0,0][0,0]'})
    if($nodes.Count -ne 1 -or $nodes[0].bounds -notmatch '^\[(\d+),(\d+)\]\[(\d+),(\d+)\]$'){throw "Missing or ambiguous step: $pattern"}
    $x=[int](([int]$Matches[1]+[int]$Matches[3])/2)
    $y=[int](([int]$Matches[2]+[int]$Matches[4])/2)
    if($x -le 0 -or $x -ge 960 -or $y -le 24 -or $y -ge 470){throw 'Invalid action target'}
    Invoke-WorkshopDevice shell input tap $x $y
    Read-WorkshopPage
}
function Assert-DemoCounter([int]$used,[int]$left){
    $labels=$screen.text -join ''
    if($labels -notmatch "已考\s*$used\s*次" -or $labels -notmatch "还能考\s*$left\s*次"){throw 'Wrong exam counter'}
}
# Manually enter the known demo seed to create a separate trial. No external save is imported.
Select-WorkshopTab '凹点'
Invoke-WorkshopDevice shell input swipe 445 403 445 123 360
Read-WorkshopPage
Press-DemoStep '^当前种子$'
Invoke-WorkshopDevice shell input text 1266728945
if((Invoke-WorkshopDevice shell dumpsys input_method) -match 'mInputShown=true'){Invoke-WorkshopDevice shell input keyevent BACK}
Read-WorkshopPage
Press-DemoStep '^载入并规划$'
Assert-WorkshopPage '当前种子 1266728945'
Select-WorkshopTab '首页'
Assert-WorkshopPage '第 1 次资格考试'
Assert-DemoCounter 0 4
Press-DemoStep '^确认已考试$'
Assert-DemoCounter 1 3
Assert-WorkshopPage '撤回上一步'
Write-Output 'PASS exam consumed 1 of 4'
$component=(Invoke-WorkshopDevice shell cmd package resolve-activity --brief $package |Select-Object -Last 1).Trim()
if(!$component.StartsWith("$package/")){throw 'Unexpected launcher'}
Invoke-WorkshopDevice shell am start -S -W -n $component
Start-Sleep -Seconds 4
Read-WorkshopPage
Assert-DemoCounter 1 3
Assert-WorkshopPage '撤回上一步'
Assert-WorkshopPage '迪托利希'
Assert-WorkshopPage 'Lv\. 14'
Write-Output 'PASS restarted exam counter and active action'
Press-DemoStep '^撤回上一步$'
Assert-DemoCounter 0 4
Assert-WorkshopPage '第 1 次资格考试'
Select-WorkshopTab '凹点'
Assert-WorkshopPage '当前种子 1266728945'
Write-Output 'PASS undo restored seed and ticket budget'
Select-WorkshopTab '首页'
Write-Output 'PASS isolated trial complete'


