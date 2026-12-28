param(
    [string]$AndroidSdk='', [string]$JavaSdk=$env:JAVA_HOME, [string]$LocalFeed='',
    [ValidateSet('universal','arm64','x64')][string]$Abi='universal',
    [switch]$WithAI, [switch]$InProcessLinker
)
$ErrorActionPreference='Stop'
. "$PSScriptRoot/environment.ps1"
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    $suffix = if ($WithAI) { '-ai' } else { '' }
    $expectedAbis = switch ($Abi) {
        'arm64' { @('arm64-v8a') }
        'x64' { @('x86_64') }
        default { @('arm64-v8a','x86_64') }
    }
    $options=@('-c','Release','-t:SignAndroidPackage','-p:UseSharedCompilation=false','-p:AndroidUseAapt2Daemon=false')
    $options+="-p:WithAI=$($WithAI.IsPresent)"
    # For restricted shells where MSBuild's task host cannot start (MSB4216).
    if($InProcessLinker){
        $options+=@('-m:1','-p:BuildInParallel=false',"-p:CustomAfterMicrosoftCommonTargets=$PSScriptRoot/InProcessLinker.targets")
    }
    if($Abi -ne 'universal'){ $options+="-p:TargetAbi=$Abi" }
    if($LocalFeed){$feedArgs=@("-p:RestoreSources=$LocalFeed")}
    if(!$AndroidSdk) {
        $AndroidSdk=if(Test-Path "$toolRoot\android\platforms\android-36"){"$toolRoot\android"}else{$env:ANDROID_HOME}
    }
    if($AndroidSdk){ $options+="-p:AndroidSdkDirectory=$AndroidSdk" }
    if($JavaSdk){ $options+="-p:JavaSdkDirectory=$JavaSdk" }
    if(Test-Path "$toolRoot\home"){
        $ks="$toolRoot\home\eg-debug.keystore"
        $options+=(
            "-p:_ApkDebugKeyStore=$ks",
            '-p:AndroidKeyStore=true',
            "-p:AndroidSigningKeyStore=$ks",
            '-p:AndroidSigningKeyAlias=androiddebugkey',
            '-p:AndroidSigningKeyPass=android',
            '-p:AndroidSigningStorePass=android'
        )
    }
    & $dotnetExe build src/App/EmblemGrowth.csproj @options @feedArgs
    if($LASTEXITCODE){throw 'Android build failed'}
    $apk=Get-Item -LiteralPath "src/App/bin/Release$suffix/net10.0-android/studio.emblem.growth-Signed.apk" -ErrorAction SilentlyContinue
    if(!$apk){throw 'Signed APK missing'}
    $bt=Join-Path $AndroidSdk 'build-tools\36.0.0'
    $sigInfo=& "$bt\apksigner.bat" verify --verbose --print-certs $apk.FullName
    if($LASTEXITCODE){throw 'APK signature invalid'}
    if(!($sigInfo -match 'b9d19003c2751b06a6722dceed74ae142ab1d1623da3f0088fa3315befa829df')){throw 'APK certificate fingerprint mismatch'}
    & "$bt\zipalign.exe" -c -P 16 4 $apk.FullName
    if($LASTEXITCODE){throw 'APK alignment invalid'}
    $manifest=& "$bt\aapt.exe" dump badging $apk.FullName
    if($LASTEXITCODE -or !($manifest -match '^launchable-activity')){throw 'Check manifest'}
    if($manifest -match 'android\.permission\.ACCESS_NETWORK_STATE\b'){throw 'ACCESS_NETWORK_STATE is forbidden'}
    if($manifest -match 'android\.permission\.(READ_MEDIA_(IMAGES|VISUAL_USER_SELECTED)|READ_EXTERNAL_STORAGE|WRITE_EXTERNAL_STORAGE|MANAGE_EXTERNAL_STORAGE)\b'){
        throw 'Photo import must use per-item grants only'
    }
    if($WithAI){
        if(!($manifest -match "^uses-permission: name='android\.permission\.INTERNET'")){throw 'AI APK requires INTERNET'}
    } elseif($manifest -match 'android\.permission\.INTERNET\b'){throw 'Offline APK must not request INTERNET'}
    $tree=& "$bt\aapt.exe" dump xmltree $apk.FullName AndroidManifest.xml
    if($LASTEXITCODE){throw 'Cannot read packaged manifest'}
    foreach($attribute in 'allowBackup','usesCleartextTraffic'){
        if(!($tree -match "android:$attribute\(0x[0-9a-f]+\)=\(type 0x12\)0x0+\s*$")){throw "Expected android:$attribute=false"}
    }
    $props=([xml](Get-Content src/App/EmblemGrowth.csproj -Raw -Encoding UTF8)).Project.PropertyGroup
    $version=$props.ApplicationDisplayVersion
    if(!($manifest -like "package: name='$($props.ApplicationId)' versionCode='$($props.ApplicationVersion)' versionName='$version'*")){throw 'Wrong package or version'}
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $archive=[IO.Compression.ZipFile]::OpenRead($apk.FullName)
    try {
        foreach($abiName in $expectedAbis){
            foreach($file in 'libmonodroid.so','libmonosgen-2.0.so',"libassemblies.$abiName.blob.so",'libaot-Core.dll.so','libaot-EmblemGrowth.dll.so'){
                if($archive.GetEntry("lib/$abiName/$file").Length -le 0){throw "Missing $abiName runtime or app library: $file"}
            }
        }
        foreach($density in 'mdpi','hdpi','xhdpi','xxhdpi','xxxhdpi'){
            foreach($layer in 'appicon.png','appicon_fg.png','appicon_bg.png'){
                $item=$archive.GetEntry("res/mipmap-$density-v4/$layer")
                if(!$item -or !$item.Length){throw "Missing $density launcher resource $layer"}
            }
        }
        foreach($iconApi in 26,33){
            if(!$archive.GetEntry("res/mipmap-anydpi-v$iconApi/appicon.xml")){throw "Missing API $iconApi adaptive icon"}
        }
        $icons=Get-Content src/Core/ClassIcons.json -Raw -Encoding UTF8 | ConvertFrom-Json
        if($icons.Count -ne 59 -or @($archive.Entries | Where-Object FullName -like 'assets/classicons/*.webp').Count -ne 59){throw 'Expected 59 class icons'}
        foreach($entry in $icons){
            $icon=$archive.GetEntry("assets/classicons/$($entry.file)")
            if(!$icon){throw "Missing class icon $($entry.code)"}
            $stream=$icon.Open()
            try {
                if((Get-FileHash -InputStream $stream -Algorithm SHA256).Hash -ne $entry.sha256){throw "Class icon mismatch $($entry.code)"}
            } finally {$stream.Dispose()}
        }
        # Fail packaging if the local portrait files are missing or changed.
        $portraits=Get-Content docs/头像来源.json -Raw -Encoding UTF8 | ConvertFrom-Json
        if($portraits.Count -ne 64 -or @($archive.Entries | Where-Object FullName -like 'assets/portraits/*.png').Count -ne 64){throw 'Expected 64 portraits'}
        foreach($entry in $portraits){
            $image=$archive.GetEntry("assets/portraits/$($entry.key).png")
            if(!$image){throw "Missing portrait $($entry.key)"}
            $stream=$image.Open()
            try {
                if((Get-FileHash -InputStream $stream -Algorithm SHA256).Hash -ne $entry.sha256){throw "Portrait mismatch $($entry.key)"}
            } finally {$stream.Dispose()}
        }
    } finally { $archive.Dispose() }
    New-Item out -ItemType Directory -Force | Out-Null
    $outName="out/EmblemGrowth-$version$suffix-$Abi.apk"
    Copy-Item $apk.FullName $outName
    Get-FileHash $outName -Algorithm SHA256
} finally { Pop-Location }
