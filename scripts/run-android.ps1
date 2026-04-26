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

$env:JAVA_HOME = $javaHome
$env:ANDROID_HOME = $androidHome
$env:ANDROID_SDK_ROOT = $androidHome
$env:NDK_HOME = $ndkHome
$env:ANDROID_NDK_HOME = $ndkHome
$ndkToolchainBin = Join-Path $ndkHome "toolchains\llvm\prebuilt\windows-x86_64\bin"
$env:PATH = "$javaHome\bin;$androidHome\platform-tools;$cmdlineToolsBin;$ndkToolchainBin;$nodeScripts;$nodeModulesBin;$cargoBin;$env:PATH"

Push-Location $projectRoot
try {
  node .\scripts\ensure-android-generated.mjs
  if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
  }
  & $tauriCmd android dev
  if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
  }
} finally {
  Pop-Location
}
