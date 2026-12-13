[CmdletBinding()]
param([string]$Serial)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

$sdkLine = Get-Content -LiteralPath 'local.properties' -ErrorAction SilentlyContinue |
    Where-Object { $_ -match '^sdk\.dir=' } | Select-Object -First 1
$sdk = if ($sdkLine) { ($sdkLine -replace '^sdk\.dir=', '').Replace('\:', ':').Replace('\\', '\') } else { $env:ANDROID_HOME }
$adb = if ($sdk -and (Test-Path (Join-Path $sdk 'platform-tools\adb.exe'))) {
    Join-Path $sdk 'platform-tools\adb.exe'
} else {
    (Get-Command adb.exe -ErrorAction Stop).Source
}

if (!$env:JAVA_HOME -and !(Get-Command java.exe -ErrorAction SilentlyContinue)) {
    $studioJbr = Get-ChildItem -LiteralPath "$env:ProgramFiles\Android" -Directory -ErrorAction SilentlyContinue |
        ForEach-Object { Join-Path $_.FullName 'jbr' } |
        Where-Object { Test-Path (Join-Path $_ 'bin\java.exe') } |
        Select-Object -First 1
    if (!$studioJbr) { throw 'Set JAVA_HOME to the Java runtime used by Android Studio.' }
    $env:JAVA_HOME = $studioJbr
}

$androidCli = Get-Command android -ErrorAction SilentlyContinue
$mirror = Join-Path $PSScriptRoot 'mobileapp'
$assets = Join-Path $PSScriptRoot 'app\src\main\assets\mobileapp'
$apk = Join-Path $PSScriptRoot 'app\build\outputs\apk\debug\app-debug.apk'
$buildFiles = @('build.gradle', 'settings.gradle', 'gradle.properties', 'app\build.gradle', 'app\proguard-rules.pro', 'local.properties')

function Get-FileStamp($File) {
    '{0}:{1}' -f $File.LastWriteTimeUtc.Ticks, $File.Length
}

function Get-ProjectFiles {
    $files = @{}
    foreach ($file in (Get-ChildItem -LiteralPath 'app\src','mobileapp','gradle' -File -Recurse)) {
        $files[$file.FullName] = Get-FileStamp $file
    }
    foreach ($path in $buildFiles) {
        $file = Get-Item -LiteralPath $path -ErrorAction SilentlyContinue
        if ($file) { $files[$file.FullName] = Get-FileStamp $file }
    }
    $files
}

function Find-Changes($Before, $After) {
    foreach ($path in $After.Keys) {
        if ($After[$path] -ne $Before[$path]) { $path }
    }
    foreach ($path in $Before.Keys) {
        if (!$After.ContainsKey($path)) { $path }
    }
}

Write-Host 'Watching Android source, Gradle files, and mobileapp. Press Ctrl+C to stop.'
$previous = Get-ProjectFiles
$needsBuild = $true
$needsDeploy = $false
$lastDeviceMessage = ''

while ($true) {
    $current = Get-ProjectFiles
    $changes = @(Find-Changes $previous $current)
    if ($changes.Count) {
        Start-Sleep -Milliseconds 750
        $current = Get-ProjectFiles
        $changes = @(Find-Changes $previous $current)

        foreach ($path in $changes) {
            if (!$path.StartsWith($mirror + '\', [StringComparison]::OrdinalIgnoreCase)) { continue }
            if (!$current.ContainsKey($path)) {
                Write-Warning "Removed from mobileapp only: $path. Remove the packaged copy too if intended."
                continue
            }
            $target = Join-Path $assets ($path.Substring($mirror.Length + 1))
            if ($changes -contains $target) {
                if (!$current.ContainsKey($target) -or (Get-FileHash -LiteralPath $path).Hash -ne (Get-FileHash -LiteralPath $target).Hash) {
                    Write-Warning "Both copies changed. Using the Android asset: $target"
                }
                continue
            }
            $parent = Split-Path -Parent $target
            if (!(Test-Path -LiteralPath $parent)) { New-Item -Path $parent -ItemType Directory | Out-Null }
            Copy-Item -LiteralPath $path -Destination $target
            $current[$target] = Get-FileStamp (Get-Item -LiteralPath $target)
        }
        $previous = $current
        $needsBuild = $needsBuild -or ($changes.Count -gt 0)
    }

    if ($needsBuild) {
        $needsBuild = $false
        Write-Host 'Building PROTECT debug APK...'
        & .\gradlew.bat :app:assembleDebug
        $needsDeploy = ($LASTEXITCODE -eq 0)
        if (!$needsDeploy) { Write-Warning 'Build failed. Waiting for the next saved change.' }
    }

    if ($needsDeploy) {
        $devices = @(& $adb devices | ForEach-Object {
            if ($_ -match '^(\S+)\s+device$') { $Matches[1] }
        })
        if (!$Serial -and $devices.Count -eq 1) { $Serial = $devices[0] }
        if ($Serial -and $devices -contains $Serial) {
            Write-Host "Deploying PROTECT to $Serial..."
            if ($androidCli) {
                & $androidCli.Source run --apks $apk --device $Serial --activity ph.protect.mobile.MainActivity
            } else {
                & $adb -s $Serial install -r $apk
                if ($LASTEXITCODE -eq 0) {
                    & $adb -s $Serial shell am start -S -n 'ph.protect.mobile/.MainActivity'
                }
            }
            $lastDeviceMessage = ''
            $needsDeploy = $false
            if ($LASTEXITCODE -eq 0) { Write-Host 'PROTECT relaunched. Watching for changes.' }
            else { Write-Warning 'Deployment failed. Waiting for the next saved change.' }
        } else {
            $message = if (!$Serial -and $devices.Count -gt 1) {
                'Multiple devices are connected. Restart with -Serial to select one.'
            } elseif ($Serial) { "Waiting for device $Serial." }
            else { 'Waiting for an Android emulator or USB-debugging device.' }
            if ($lastDeviceMessage -ne $message) { Write-Host $message; $lastDeviceMessage = $message }
        }
    }
    Start-Sleep -Milliseconds 1000
}
