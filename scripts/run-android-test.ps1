param(
  [string]$MaestroFlow = ".maestro/smoke.yaml",
  [switch]$KeepPhoneScreenOn,
  [switch]$Rebuild
)

$ErrorActionPreference = "Stop"
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
. (Join-Path $PSScriptRoot "android-test-device.ps1")

$androidHome = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA "Android\Sdk" }
$adb = Join-Path $androidHome "platform-tools\adb.exe"
if (-not (Test-Path $adb)) { throw "Khong tim thay adb.exe tai $adb" }
$device = Resolve-AndroidTestDevice -AdbExecutable $adb
$env:ANDROID_SERIAL = $device
$debugPackage = "com.cyphim.app.dev"
$installed = [bool](@(& $adb -s $device shell pm path $debugPackage) -match '^package:')
$launchMode = Select-AndroidTestLaunchMode -Installed $installed -Rebuild:$Rebuild
$env:CY_PHIM_REUSE_VITE = "1"
$env:CY_PHIM_ANDROID_EXPECT_HMR = "1"
$env:CY_PHIM_VITE_HMR_HOST = "127.0.0.1"
$env:CY_PHIM_VITE_HMR_PORT = "1421"
Push-Location $projectRoot
try {
  node .\scripts\ensure-vite-dev.mjs
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} finally {
  Pop-Location
}

$scrcpy = Resolve-AndroidTestTool -Name "scrcpy" -InstallHint "winget install --exact Genymobile.scrcpy" -Candidates @(
  (Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Links\scrcpy.exe"),
  (Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Packages\Genymobile.scrcpy_*\scrcpy-*\scrcpy.exe")
)
$maestro = Resolve-AndroidTestTool -Name "maestro" -InstallHint "https://docs.maestro.dev/maestro-cli/how-to-install-maestro-cli" -Candidates @(
  (Join-Path $env:LOCALAPPDATA "CyPhim\tools\maestro\maestro\bin\maestro.bat")
)

$logDir = Join-Path $projectRoot ".tmp\logs"
New-Item -ItemType Directory -Path $logDir -Force | Out-Null
$logPath = Join-Path $logDir "android-test.log"
$logErrorPath = Join-Path $logDir "android-test.error.log"
& $adb -s $device logcat -c
Start-Process -FilePath $adb -ArgumentList @("-s", $device, "logcat", "-v", "time") -WindowStyle Hidden -RedirectStandardOutput $logPath -RedirectStandardError $logErrorPath | Out-Null
$scrcpyArgs = @("-s", $device, "--stay-awake")
if (-not $KeepPhoneScreenOn) { $scrcpyArgs += "--turn-screen-off" }
Start-Process -FilePath $scrcpy -ArgumentList $scrcpyArgs | Out-Null
& $adb -s $device shell am force-stop $debugPackage

$flowPath = (Resolve-Path (Join-Path $projectRoot $MaestroFlow)).Path
$waiter = Join-Path $PSScriptRoot "run-maestro-when-ready.ps1"
Start-Process powershell -ArgumentList @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", $waiter, "-Adb", $adb, "-Device", $device, "-Maestro", $maestro, "-Flow", $flowPath) -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logDir "maestro.log") -RedirectStandardError (Join-Path $logDir "maestro.error.log") | Out-Null

Write-Host "Device: $device | scrcpy: opened | logcat: $logPath | Maestro: queued" -ForegroundColor Green
if ($launchMode -eq "reuse") {
  & $adb -s $device reverse tcp:1420 tcp:1420 | Out-Null
  & $adb -s $device reverse tcp:1421 tcp:1421 | Out-Null
  & $adb -s $device shell am start -n "$debugPackage/com.cyphim.app.MainActivity" | Out-Null
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  Write-Host "Reused installed debug app; frontend hot-reload enabled." -ForegroundColor Green
  exit 0
}
& (Join-Path $PSScriptRoot "run-android.ps1")
exit $LASTEXITCODE
