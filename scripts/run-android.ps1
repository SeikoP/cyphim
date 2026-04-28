$ErrorActionPreference = "Stop"

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$nodeScripts = Join-Path $projectRoot ".nodeenv\Scripts"
$nodeModulesBin = Join-Path $projectRoot "node_modules\.bin"
$cargoBin = Join-Path $env:USERPROFILE ".cargo\bin"
$tauriCmd = Join-Path $nodeModulesBin "tauri.cmd"

if (-not (Test-Path $nodeScripts) -and -not (Test-Path $nodeModulesBin)) {
  throw "Khong tim thay .nodeenv\\Scripts hoac node_modules\\.bin. Hay cai dependencies truoc."
}
if (-not (Test-Path $tauriCmd)) {
  throw "Khong tim thay node_modules\\.bin\\tauri.cmd. Hay chay npm install truoc."
}

$javaHome = $env:JAVA_HOME
if (-not $javaHome -or -not (Test-Path $javaHome)) {
  $androidStudioJbr = "C:\Program Files\Android\Android Studio\jbr"
  if (Test-Path $androidStudioJbr) {
    $javaHome = $androidStudioJbr
  }
}

if (-not $javaHome -or -not (Test-Path $javaHome)) {
  $adoptiumDir = "C:\Program Files\Eclipse Adoptium"
  if (Test-Path $adoptiumDir) {
    $javaHome = (Get-ChildItem $adoptiumDir -Directory | Sort-Object Name -Descending | Select-Object -First 1).FullName
  }
}

if (-not $javaHome -or -not (Test-Path $javaHome)) {
  throw "Khong tim thay JDK. Dat JAVA_HOME hoac cai Android Studio / Eclipse Adoptium."
}

$androidHome = $env:ANDROID_HOME
if (-not $androidHome -or -not (Test-Path $androidHome)) {
  $candidate = Join-Path $env:LOCALAPPDATA "Android\Sdk"
  if (Test-Path $candidate) {
    $androidHome = $candidate
  }
}

if (-not $androidHome -or -not (Test-Path $androidHome)) {
  throw "Khong tim thay Android SDK. Dat ANDROID_HOME hoac cai Android Studio SDK."
}

$cmdlineToolsRoot = Join-Path $androidHome "cmdline-tools"
$cmdlineToolsLatest = Join-Path $cmdlineToolsRoot "latest"
if (-not (Test-Path $cmdlineToolsLatest) -and (Test-Path $cmdlineToolsRoot)) {
  $legacyCmdlineEntries = Get-ChildItem $cmdlineToolsRoot -Force | Where-Object { $_.Name -ne "latest" }
  if ($legacyCmdlineEntries.Count -gt 0) {
    New-Item -ItemType Directory -Path $cmdlineToolsLatest | Out-Null
    foreach ($entry in $legacyCmdlineEntries) {
      Move-Item -LiteralPath $entry.FullName -Destination $cmdlineToolsLatest
    }
  }
}

$cmdlineToolsBin = Join-Path $androidHome "cmdline-tools\latest\bin"
if (-not (Test-Path $cmdlineToolsBin)) {
  $fallbackCmdlineToolsBin = Join-Path $androidHome "cmdline-tools\bin"
  if (Test-Path $fallbackCmdlineToolsBin) {
    $cmdlineToolsBin = $fallbackCmdlineToolsBin
  } else {
    throw "Khong tim thay Android cmdline-tools. Can cai Android SDK Command-line Tools."
  }
}

$ndkHome = Join-Path $androidHome "ndk-bundle"
if (-not (Test-Path $ndkHome)) {
  $ndkRoot = Join-Path $androidHome "ndk"
  if (Test-Path $ndkRoot) {
    $latestNdk = Get-ChildItem $ndkRoot -Directory | Sort-Object Name -Descending | Select-Object -First 1
    if ($latestNdk) {
      $ndkHome = $latestNdk.FullName
    }
  }
}

if (-not (Test-Path $ndkHome)) {
  throw "Khong tim thay Android NDK. Hay cai NDK trong Android SDK."
}

function New-AndroidSdkProxy {
  param(
    [string]$RealSdkRoot
  )

  $proxyRoot = Join-Path $env:TEMP "cyphim-android-sdk-proxy"
  if (Test-Path $proxyRoot) {
    Remove-Item $proxyRoot -Recurse -Force
  }

  New-Item -ItemType Directory -Path $proxyRoot | Out-Null

  Get-ChildItem $RealSdkRoot -Force | ForEach-Object {
    $targetPath = Join-Path $proxyRoot $_.Name
    if ($_.PSIsContainer) {
      if ($_.Name -eq "platform-tools") {
        return
      }

      cmd /c mklink /J "$targetPath" "$($_.FullName)" | Out-Null
      return
    }

    Copy-Item $_.FullName $targetPath -Force
  }

  $platformToolsProxy = Join-Path $proxyRoot "platform-tools"
  New-Item -ItemType Directory -Path $platformToolsProxy | Out-Null
  $realAdbPath = Join-Path $RealSdkRoot "platform-tools\adb.exe"
  $adbWrapperPath = Join-Path $platformToolsProxy "adb.cmd"

  $adbWrapper = @"
@echo off
setlocal
set "REAL_ADB=$realAdbPath"
if /I "%~1"=="-s" if /I "%~3"=="shell" if /I "%~4"=="am" if /I "%~5"=="start" if /I "%~6"=="-n" if /I "%~7"=="com.cyphim.app/.MainActivity" (
  "%REAL_ADB%" -s "%~2" shell am start -n com.cyphim.app.dev/com.cyphim.app.MainActivity
  exit /b %errorlevel%
)
if /I "%~1"=="shell" if /I "%~2"=="am" if /I "%~3"=="start" if /I "%~4"=="-n" if /I "%~5"=="com.cyphim.app/.MainActivity" (
  "%REAL_ADB%" shell am start -n com.cyphim.app.dev/com.cyphim.app.MainActivity
  exit /b %errorlevel%
)
"%REAL_ADB%" %*
exit /b %errorlevel%
"@

  Set-Content -Path $adbWrapperPath -Value $adbWrapper -Encoding ascii
  return $proxyRoot
}

$androidSdkProxy = New-AndroidSdkProxy -RealSdkRoot $androidHome

$env:JAVA_HOME = $javaHome
$env:ANDROID_HOME = $androidSdkProxy
$env:ANDROID_SDK_ROOT = $androidSdkProxy
$env:NDK_HOME = $ndkHome
$env:ANDROID_NDK_HOME = $ndkHome
$ndkToolchainBin = Join-Path $ndkHome "toolchains\llvm\prebuilt\windows-x86_64\bin"
$env:PATH = "$javaHome\bin;$androidSdkProxy\platform-tools;$cmdlineToolsBin;$ndkToolchainBin;$nodeScripts;$nodeModulesBin;$cargoBin;$env:PATH"

Push-Location $projectRoot
try {
  node .\scripts\ensure-android-generated.mjs
  if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
  }

  $androidDevLog = Join-Path $env:TEMP "cyphim-android-dev.log"
  if (Test-Path $androidDevLog) {
    Remove-Item $androidDevLog -Force
  }

  $tauriCmdForCmd = $tauriCmd.Replace('"', '""')
  $tauriDevCommand = """$tauriCmdForCmd"" android dev 2>&1"
  & cmd.exe /d /c $tauriDevCommand | Tee-Object -FilePath $androidDevLog

  $tauriExitCode = $LASTEXITCODE
  if ($tauriExitCode -ne 0) {
    exit $tauriExitCode
  }
} finally {
  if (Test-Path $androidSdkProxy) {
    Remove-Item $androidSdkProxy -Recurse -Force -ErrorAction SilentlyContinue
  }
  Pop-Location
}
