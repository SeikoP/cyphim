$ErrorActionPreference = "Stop"

function Resolve-AndroidStudioExecutable {
  $candidates = @(
    (Join-Path $env:ProgramFiles "Android\Android Studio\bin\studio64.exe"),
    (Join-Path $env:ProgramFiles "Android\Android Studio\bin\studio.exe"),
    (Join-Path $env:LOCALAPPDATA "Programs\Android Studio\bin\studio64.exe"),
    (Join-Path $env:LOCALAPPDATA "Programs\Android Studio\bin\studio.exe")
  )

  foreach ($candidate in $candidates) {
    if ($candidate -and (Test-Path $candidate)) {
      return $candidate
    }
  }

  $toolboxRoot = Join-Path $env:LOCALAPPDATA "JetBrains\Toolbox\apps\AndroidStudio"
  if (Test-Path $toolboxRoot) {
    $toolboxStudio = Get-ChildItem $toolboxRoot -Directory -Recurse -ErrorAction SilentlyContinue |
      Where-Object { $_.Name -match '^\d+\.\d+\.\d+(\.\d+)?$' } |
      Sort-Object FullName -Descending |
      ForEach-Object { Join-Path $_.FullName "bin\studio64.exe" } |
      Where-Object { Test-Path $_ } |
      Select-Object -First 1

    if ($toolboxStudio) {
      return $toolboxStudio
    }
  }

  $registryRoots = @(
    "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*",
    "HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*",
    "HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*"
  )

  foreach ($registryRoot in $registryRoots) {
    $installLocation = Get-ItemProperty $registryRoot -ErrorAction SilentlyContinue |
      Where-Object { $_.DisplayName -like "Android Studio*" } |
      Select-Object -ExpandProperty InstallLocation -First 1

    if ($installLocation) {
      foreach ($exeName in @("studio64.exe", "studio.exe")) {
        $candidate = Join-Path $installLocation "bin\$exeName"
        if (Test-Path $candidate) {
          return $candidate
        }
      }
    }
  }

  return $null
}

function Resolve-ConnectedAndroidDevice {
  param(
    [string]$AdbExecutable
  )

  if (-not (Test-Path $AdbExecutable)) {
    return $null
  }

  $deviceLines = & $AdbExecutable devices | Select-String "`tdevice$"
  if (-not $deviceLines) {
    return $null
  }

  $devices = @($deviceLines | ForEach-Object { $_.ToString().Split("`t")[0].Trim() } | Where-Object { $_ })
  if ($devices.Count -eq 0) {
    return $null
  }

  if ($env:ANDROID_SERIAL) {
    if ($devices -contains $env:ANDROID_SERIAL) {
      return $env:ANDROID_SERIAL
    }

    throw "ANDROID_SERIAL='$env:ANDROID_SERIAL' khong nam trong danh sach thiet bi dang ket noi: $($devices -join ', ')"
  }

  $physicalDevices = @($devices | Where-Object { $_ -notmatch '^emulator-' })
  if ($physicalDevices.Count -eq 1) {
    return $physicalDevices[0]
  }

  if ($physicalDevices.Count -gt 1) {
    throw "Tim thay nhieu dien thoai dang ket noi qua USB: $($physicalDevices -join ', '). Hay dat ANDROID_SERIAL de chon thiet bi."
  }

  if ($devices.Count -eq 1) {
    return $devices[0]
  }

  throw "Tim thay nhieu thiet bi Android: $($devices -join ', '). Hay dat ANDROID_SERIAL de chon thiet bi."
}

function Assert-AndroidDeviceReady {
  param(
    [string]$AdbExecutable,
    [string]$DeviceSerial
  )

  if (-not (Test-Path $AdbExecutable)) {
    throw "Khong tim thay adb.exe tai: $AdbExecutable"
  }

  & $AdbExecutable version | Out-Null
  if ($LASTEXITCODE -ne 0) {
    throw "adb.exe khong chay duoc. Hay kiem tra Android SDK platform-tools."
  }

  $state = (& $AdbExecutable -s $DeviceSerial get-state 2>$null | Out-String).Trim()
  if ($LASTEXITCODE -ne 0 -or $state -ne "device") {
    throw "Thiet bi USB '$DeviceSerial' chua san sang. Ket qua adb get-state: '$state'"
  }
}

function Get-ListeningProcessIdForPort {
  param(
    [int]$Port
  )

  $matches = netstat -ano | Select-String ":$Port\s+.*LISTENING\s+(\d+)\s*$"
  if (-not $matches) {
    return $null
  }

  $line = $matches[0].ToString()
  if ($line -match 'LISTENING\s+(\d+)\s*$') {
    return [int]$Matches[1]
  }

  return $null
}

function Stop-StaleProjectViteServer {
  param(
    [string]$ProjectRoot,
    [int]$Port = 1420
  )

  $listeningPid = Get-ListeningProcessIdForPort -Port $Port
  if (-not $listeningPid) {
    return $false
  }

  $staleProcess = Get-CimInstance Win32_Process -Filter "ProcessId = $listeningPid" -ErrorAction SilentlyContinue
  if (-not $staleProcess) {
    return $false
  }

  $commandLine = $staleProcess.CommandLine
  if (-not $commandLine) {
    return $false
  }

  $normalizedCommandLine = $commandLine.ToLowerInvariant()
  $normalizedProjectRoot = $ProjectRoot.ToLowerInvariant()
  $looksLikeProjectVite =
    $normalizedCommandLine.Contains($normalizedProjectRoot) -and
    (
      $normalizedCommandLine.Contains("vite") -or
      $normalizedCommandLine.Contains("ensure-vite-dev")
    )

  if (-not $looksLikeProjectVite) {
    return $false
  }

  Stop-Process -Id $listeningPid -Force -ErrorAction SilentlyContinue
  Start-Sleep -Milliseconds 300
  return $true
}

function Ensure-AdbReversePort {
  param(
    [string]$AdbExecutable,
    [string]$DeviceSerial,
    [int]$Port
  )

  try {
    & $AdbExecutable -s $DeviceSerial reverse --remove "tcp:$Port" 2>$null | Out-Null
  } catch {
    # Rule may not exist yet on a fresh device session.
  }
  & $AdbExecutable -s $DeviceSerial reverse "tcp:$Port" "tcp:$Port" | Out-Null
  if ($LASTEXITCODE -ne 0) {
    throw "Khong the thiet lap adb reverse cho tcp:$Port tren thiet bi $DeviceSerial"
  }

  $reverseList = & $AdbExecutable -s $DeviceSerial reverse --list 2>$null
  if ($LASTEXITCODE -ne 0) {
    throw "Khong the kiem tra adb reverse --list tren thiet bi $DeviceSerial"
  }

  $expectedRuleTail = "tcp:$Port tcp:$Port"
  $ruleExists = @($reverseList) | Where-Object { $_.ToString().Trim().EndsWith($expectedRuleTail) }
  if (-not $ruleExists) {
    throw "Da reverse tcp:$Port nhung khong xac minh duoc rule trong adb reverse --list"
  }

  return ($ruleExists | Select-Object -First 1).ToString().Trim()
}

function Clear-StaleAndroidDebugPackageOutputs {
  param(
    [string]$ProjectRoot
  )

  $androidAppBuildRoot = Join-Path $ProjectRoot "src-tauri\gen\android\app\build"
  if (-not (Test-Path $androidAppBuildRoot)) {
    return 0
  }

  $stalePaths = @(
    "outputs\apk\arm64\debug",
    "intermediates\apk_ide_redirect_file\arm64Debug",
    "intermediates\packageArm64Debug",
    "intermediates\merged_native_libs\arm64Debug",
    "intermediates\stripped_native_libs\arm64Debug"
  )

  $removedCount = 0
  foreach ($relativePath in $stalePaths) {
    $targetPath = Join-Path $androidAppBuildRoot $relativePath
    if (Test-Path $targetPath) {
      Remove-Item -LiteralPath $targetPath -Recurse -Force
      $removedCount += 1
    }
  }

  return $removedCount
}

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$nodeScripts = Join-Path $projectRoot ".nodeenv\Scripts"
$nodeModulesBin = Join-Path $projectRoot "node_modules\.bin"
$cargoBin = Join-Path $env:USERPROFILE ".cargo\bin"
$tauriCmd = Join-Path $nodeModulesBin "tauri.cmd"
$systemNodeExecutable = (Get-Command node.exe -ErrorAction Stop).Source
$logDir = Join-Path $projectRoot ".tmp\logs"
New-Item -ItemType Directory -Path $logDir -Force | Out-Null
$logStamp = Get-Date -Format "yyyyMMdd-HHmmss"
$androidDevLog = Join-Path $logDir "android-dev-$logStamp.log"
$androidDevLatestLog = Join-Path $logDir "android-dev.latest.log"

function Update-LatestAndroidDevLog {
  param(
    [scriptblock]$Operation
  )

  try {
    & $Operation
  } catch {
    Write-Warning "Khong the cap nhat file log latest: $androidDevLatestLog"
  }
}

function Write-LogMirror {
  param(
    [string]$Message
  )

  [Console]::Out.WriteLine($Message)
  Add-Content -Path $androidDevLog -Value $Message
  Update-LatestAndroidDevLog {
    Add-Content -Path $androidDevLatestLog -Value $Message
  }
}

function Write-AndroidDevLogLine {
  param(
    [string]$Message
  )

  Write-LogMirror -Message $Message
}

function Format-AndroidDevOutputLine {
  param(
    [string]$Line
  )

  if ($Line -match 'vite:dev|VITE v|^\s*➜|localhost:1420|Network:') {
    return "[phase:vite] $Line"
  }

  if ($Line -match 'cargo_mobile2|tauri_cli|Finished `dev` profile|Running `|Installing|symlinking lib|requires shared lib|Opening Android Studio') {
    return "[phase:tauri] $Line"
  }

  return $Line
}

$initialLogLines = @(
  "[android:dev] Started at $(Get-Date -Format s)"
  "[android:dev] Project root: $projectRoot"
)

Set-Content -Path $androidDevLog -Value $initialLogLines -Encoding utf8
Update-LatestAndroidDevLog {
  Set-Content -Path $androidDevLatestLog -Value $initialLogLines -Encoding utf8
}

if (-not (Test-Path $nodeScripts) -and -not (Test-Path $nodeModulesBin)) {
  throw "Khong tim thay .nodeenv\\Scripts hoac node_modules\\.bin. Hay cai dependencies truoc."
}
if (-not (Test-Path $tauriCmd)) {
  throw "Khong tim thay node_modules\\.bin\\tauri.cmd. Hay chay pnpm install truoc."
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

$realAdbPath = Join-Path $androidHome "platform-tools\adb.exe"
$connectedDevice = Resolve-ConnectedAndroidDevice -AdbExecutable $realAdbPath

if (-not $connectedDevice) {
  throw @"
Khong tim thay dung 1 thiet bi Android qua USB.
Lenh pnpm run android:dev hien duoc khoa o che do USB-only de tranh Tauri fallback sang Android Studio.

Hay kiem tra:
  1. Dien thoai da bat USB debugging
  2. adb devices hien serial o trang thai 'device'
  3. Neu co nhieu thiet bi, dat ANDROID_SERIAL de chon 1 thiet bi

Lenh goi y:
  $realAdbPath devices
"@
}

function New-AndroidSdkProxy {
  param(
    [string]$RealSdkRoot
  )

  $proxyRoot = Join-Path $env:TEMP "cyphim-android-sdk-proxy-dev-v2"
  $lockedProxyAdbExe = Join-Path $proxyRoot "platform-tools\adb.exe"
  if (Test-Path $lockedProxyAdbExe) {
    try {
      Remove-Item $lockedProxyAdbExe -Force -ErrorAction Stop
    } catch {
      $proxyRoot = Join-Path $env:TEMP "cyphim-android-sdk-proxy-dev-$([guid]::NewGuid().ToString('N'))"
    }
  }

  New-Item -ItemType Directory -Path $proxyRoot -Force | Out-Null

  Get-ChildItem $RealSdkRoot -Force | ForEach-Object {
    if ($_.Name -ieq "platform-tools") {
      return
    }

    $targetPath = Join-Path $proxyRoot $_.Name
    if (Test-Path $targetPath) {
      return
    }

    if ($_.PSIsContainer) {
      cmd /c mklink /J "$targetPath" "$($_.FullName)" | Out-Null
      return
    }

    Copy-Item $_.FullName $targetPath -Force
  }

  $platformToolsProxy = Join-Path $proxyRoot "platform-tools"
  New-Item -ItemType Directory -Path $platformToolsProxy -Force | Out-Null
  $realAdbPath = Join-Path $RealSdkRoot "platform-tools\adb.exe"
  $proxyAdbPath = Join-Path $platformToolsProxy "adb.exe"
  $proxyRealAdbPath = Join-Path $platformToolsProxy "adb-real.exe"
  $staleProxyAdbExe = Join-Path $platformToolsProxy "adb.exe"
  if (Test-Path $staleProxyAdbExe) {
    Remove-Item $staleProxyAdbExe -Force -ErrorAction Stop
  }

  Get-ChildItem (Join-Path $RealSdkRoot "platform-tools") -Force | ForEach-Object {
    if ($_.Name -ieq "adb.exe") {
      return
    }

    $destination = Join-Path $platformToolsProxy $_.Name
    if (Test-Path $destination) {
      return
    }

    if ($_.PSIsContainer) {
      cmd /c mklink /J "$destination" "$($_.FullName)" | Out-Null
      return
    }

    Copy-Item $_.FullName $destination -Force
  }

  Copy-Item $realAdbPath $proxyRealAdbPath -Force

  $adbWrapper = @"
@echo off
setlocal
set "REAL_ADB=$proxyRealAdbPath"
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

  Set-Content -Path (Join-Path $proxyRoot "adb.cmd") -Value $adbWrapper -Encoding ascii
  Set-Content -Path (Join-Path $platformToolsProxy "adb.cmd") -Value $adbWrapper -Encoding ascii

  $wrapperBuildRoot = Join-Path $projectRoot ".tmp\android-adb-wrapper"
  $wrapperSource = Join-Path $wrapperBuildRoot "adb-wrapper.rs"
  $wrapperExe = Join-Path $wrapperBuildRoot "adb.exe"
  New-Item -ItemType Directory -Path $wrapperBuildRoot -Force | Out-Null
  $wrapperRustSource = @'
use std::env;
use std::process::Command;

fn same(left: &str, right: &str) -> bool {
    left.eq_ignore_ascii_case(right)
}

fn main() {
    let mut args: Vec<String> = env::args().skip(1).collect();

    if args.len() >= 7
        && same(&args[0], "-s")
        && same(&args[2], "shell")
        && same(&args[3], "am")
        && same(&args[4], "start")
        && same(&args[5], "-n")
        && same(&args[6], "com.cyphim.app/.MainActivity")
    {
        args[6] = "com.cyphim.app.dev/com.cyphim.app.MainActivity".to_string();
    } else if args.len() >= 5
        && same(&args[0], "shell")
        && same(&args[1], "am")
        && same(&args[2], "start")
        && same(&args[3], "-n")
        && same(&args[4], "com.cyphim.app/.MainActivity")
    {
        args[4] = "com.cyphim.app.dev/com.cyphim.app.MainActivity".to_string();
    }

    let real_adb = env::current_exe()
        .ok()
        .and_then(|path| path.parent().map(|parent| parent.join("adb-real.exe")))
        .unwrap_or_else(|| "adb-real.exe".into());

    let status = Command::new(real_adb)
        .args(&args)
        .status()
        .unwrap_or_else(|error| {
            eprintln!("failed to run adb-real.exe: {error}");
            std::process::exit(1);
        });

    std::process::exit(status.code().unwrap_or(1));
}
'@
  Set-Content -Path $wrapperSource -Value $wrapperRustSource -Encoding utf8
  $rustc = Join-Path $env:USERPROFILE ".cargo\bin\rustc.exe"
  if (-not (Test-Path $rustc)) {
    throw "Khong tim thay rustc.exe tai: $rustc"
  }
  & $rustc $wrapperSource -O -o $wrapperExe
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path $wrapperExe)) {
    throw "Khong build duoc adb.exe wrapper bang rustc."
  }
  Copy-Item $wrapperExe $proxyAdbPath -Force

  return @{
    ProxyRoot = $proxyRoot
    ProxyAdbPath = $proxyAdbPath
  }
}

$androidSdkProxyInfo = New-AndroidSdkProxy -RealSdkRoot $androidHome
$androidSdkProxy = $androidSdkProxyInfo.ProxyRoot
$proxyAdbPath = $androidSdkProxyInfo.ProxyAdbPath

Assert-AndroidDeviceReady -AdbExecutable $realAdbPath -DeviceSerial $connectedDevice
Assert-AndroidDeviceReady -AdbExecutable $proxyAdbPath -DeviceSerial $connectedDevice

$env:JAVA_HOME = $javaHome
$env:ANDROID_HOME = $androidSdkProxy
$env:ANDROID_SDK_ROOT = $androidSdkProxy
$env:NDK_HOME = $ndkHome
$env:ANDROID_NDK_HOME = $ndkHome
$env:CY_PHIM_REQUIRE_EXISTING_VITE = "0"
$env:TAURI_DEV_HOST = "127.0.0.1"
$env:CY_PHIM_VITE_HOST = "127.0.0.1"
$env:CY_PHIM_VITE_PORT = "1420"
$env:CY_PHIM_VITE_URL = "http://127.0.0.1:1420/"
$env:CY_PHIM_VITE_HMR_HOST = "127.0.0.1"
$env:CY_PHIM_VITE_HMR_PORT = "1421"
$env:CY_PHIM_ANDROID_EXPECT_HMR = "1"
$env:CY_PHIM_VITE_READY_TIMEOUT_MS = "90000"
$env:CY_PHIM_NODE_EXECUTABLE = $systemNodeExecutable
$ndkToolchainBin = Join-Path $ndkHome "toolchains\llvm\prebuilt\windows-x86_64\bin"
$env:PATHEXT = ".CMD;.BAT;.EXE;$($env:PATHEXT)"
$env:PATH = "$androidSdkProxy;$javaHome\bin;$androidSdkProxy\platform-tools;$cmdlineToolsBin;$ndkToolchainBin;$nodeScripts;$nodeModulesBin;$cargoBin;$env:PATH"

Push-Location $projectRoot
try {
  Write-AndroidDevLogLine "[phase:bootstrap] Android USB fail-fast mode is ON"
  Write-AndroidDevLogLine "[android:dev] Log file: $androidDevLog"
  Write-AndroidDevLogLine "[phase:bootstrap] Connected USB device: $connectedDevice"
  Write-AndroidDevLogLine "[phase:bootstrap] adb get-state: device"
  Write-AndroidDevLogLine "[phase:bootstrap] Frontend devUrl: $env:CY_PHIM_VITE_URL"
  Write-AndroidDevLogLine "[phase:bootstrap] HMR websocket: ws://$env:CY_PHIM_VITE_HMR_HOST`:$env:CY_PHIM_VITE_HMR_PORT"
  Write-AndroidDevLogLine "[phase:bootstrap] Frontend changes = hot-reload, script/Tauri/native changes = can restart android:dev"
  $staleViteStopped = Stop-StaleProjectViteServer -ProjectRoot $projectRoot -Port 1420
  if ($staleViteStopped) {
    Write-AndroidDevLogLine "[phase:bootstrap] Da dung vite cu cua project tren port 1420 de khoi dong lai sach"
  } else {
    Write-AndroidDevLogLine "[phase:bootstrap] Neu chua co vite, beforeDevCommand se tu khoi dong dev server"
  }

  node .\scripts\ensure-android-generated.mjs
  if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
  }

  $clearedDebugOutputs = Clear-StaleAndroidDebugPackageOutputs -ProjectRoot $projectRoot
  if ($clearedDebugOutputs -gt 0) {
    Write-AndroidDevLogLine "[phase:bootstrap] Da don $clearedDebugOutputs Android debug package output cu de buoc package/install dung native lib moi"
  }

  $env:ANDROID_SERIAL = $connectedDevice
  $reverse1420 = Ensure-AdbReversePort -AdbExecutable $proxyAdbPath -DeviceSerial $connectedDevice -Port 1420
  $reverse1421 = Ensure-AdbReversePort -AdbExecutable $proxyAdbPath -DeviceSerial $connectedDevice -Port 1421
  $tauriArgs = @(
    "android",
    "dev",
    "--host",
    "127.0.0.1",
    "--no-dev-server-wait",
    "-v"
  )
  Write-AndroidDevLogLine "[phase:bootstrap] Device serial selected: $connectedDevice"
  Write-AndroidDevLogLine "[phase:bootstrap] adb reverse ok: $reverse1420"
  Write-AndroidDevLogLine "[phase:bootstrap] adb reverse ok: $reverse1421"
  Write-AndroidDevLogLine "[phase:bootstrap] Runtime mode: frontend hot-reload enabled via devUrl + HMR reverse"
  Write-AndroidDevLogLine "[phase:bootstrap] Neu can xem runtime log cua app tren dien thoai, mo terminal khac va chay: pnpm run android:logs"
  Write-AndroidDevLogLine "[phase:tauri] Running: $tauriCmd $($tauriArgs -join ' ') (ANDROID_SERIAL=$connectedDevice)"
  Write-AndroidDevLogLine "[phase:bootstrap] Proxy adb path: $proxyAdbPath"
  Write-AndroidDevLogLine "[phase:bootstrap] Phase 1 = bootstrap, Phase 2 = tauri android dev, Phase 3 = beforeDevCommand/Vite"
  Write-AndroidDevLogLine "[phase:tauri] Streaming stdout/stderr truc tiep ra terminal de tranh che prompt interactive"

  $staleTauriProcesses = Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue |
    Where-Object {
      $_.ProcessId -ne $PID -and
      $_.CommandLine -and
      $_.CommandLine -like "*$projectRoot*" -and
      $_.CommandLine -match 'tauri\.js"\s+android\s+dev'
    }
  if ($staleTauriProcesses) {
    $stalePids = @($staleTauriProcesses | ForEach-Object { $_.ProcessId })
    Write-AndroidDevLogLine "[phase:bootstrap] Dong tien trinh tauri android dev cu: $($stalePids -join ', ')"
    foreach ($staleProcess in $staleTauriProcesses) {
      Stop-Process -Id $staleProcess.ProcessId -Force -ErrorAction SilentlyContinue
    }
  }

  # Khong pipe output qua PowerShell pipeline de khong vo hieu hoa prompt interactive cua Tauri CLI.
  & $tauriCmd @tauriArgs
  $tauriExitCode = $LASTEXITCODE
  Write-AndroidDevLogLine "[android:dev] Exit code: $tauriExitCode"
  if ($tauriExitCode -ne 0) {
    exit $tauriExitCode
  }
} catch {
  $errorText = $_ | Out-String
  Add-Content -Path $androidDevLog -Value $errorText
  Update-LatestAndroidDevLog {
    Add-Content -Path $androidDevLatestLog -Value $errorText
  }
  throw
} finally {
  Pop-Location
}
