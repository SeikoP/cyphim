$ErrorActionPreference = "Stop"

function Resolve-AdbExecutable {
  $candidates = @()
  if ($env:ANDROID_HOME) {
    $candidates += (Join-Path $env:ANDROID_HOME "platform-tools\adb.exe")
  }
  if ($env:ANDROID_SDK_ROOT) {
    $candidates += (Join-Path $env:ANDROID_SDK_ROOT "platform-tools\adb.exe")
  }
  if ($env:LOCALAPPDATA) {
    $candidates += (Join-Path $env:LOCALAPPDATA "Android\Sdk\platform-tools\adb.exe")
  }
  $candidates += "adb.exe"

  foreach ($candidate in $candidates) {
    if (-not $candidate) {
      continue
    }

    $command = Get-Command $candidate -ErrorAction SilentlyContinue
    if ($command) {
      return $command.Source
    }

    if (Test-Path $candidate) {
      return (Resolve-Path $candidate).Path
    }
  }

  throw "Khong tim thay adb.exe. Hay cai Android SDK platform-tools hoac dat ANDROID_HOME."
}

function Resolve-ConnectedAndroidDevice {
  param(
    [string]$AdbExecutable
  )

  $deviceLines = & $AdbExecutable devices | Select-String "`tdevice$"
  if (-not $deviceLines) {
    throw "Khong tim thay Android device san sang. Hay ket noi USB va chap nhan USB debugging."
  }

  $devices = @($deviceLines | ForEach-Object { $_.ToString().Split("`t")[0].Trim() } | Where-Object { $_ })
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
    throw "Tim thay nhieu dien thoai USB: $($physicalDevices -join ', '). Hay dat ANDROID_SERIAL de chon 1 thiet bi."
  }

  if ($devices.Count -eq 1) {
    return $devices[0]
  }

  throw "Tim thay nhieu thiet bi Android: $($devices -join ', '). Hay dat ANDROID_SERIAL de chon 1 thiet bi."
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
    # Fresh sessions may not have an existing reverse rule.
  }

  & $AdbExecutable -s $DeviceSerial reverse "tcp:$Port" "tcp:$Port" | Out-Null
  if ($LASTEXITCODE -ne 0) {
    throw "Khong the thiet lap adb reverse cho tcp:$Port tren thiet bi $DeviceSerial"
  }

  $reverseList = & $AdbExecutable -s $DeviceSerial reverse --list 2>$null
  $expectedRuleTail = "tcp:$Port tcp:$Port"
  $ruleExists = @($reverseList) | Where-Object { $_.ToString().Trim().EndsWith($expectedRuleTail) }
  if (-not $ruleExists) {
    throw "Da reverse tcp:$Port nhung khong xac minh duoc rule trong adb reverse --list"
  }

  return ($ruleExists | Select-Object -First 1).ToString().Trim()
}

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$adb = Resolve-AdbExecutable
$device = Resolve-ConnectedAndroidDevice -AdbExecutable $adb

Write-Host "[android:fast] Device serial selected: $device"
Write-Host "[android:fast] Ensuring Vite dev server is ready..."

Push-Location $projectRoot
try {
  node .\scripts\ensure-vite-dev.mjs
  if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
  }
} finally {
  Pop-Location
}

$reverse1420 = Ensure-AdbReversePort -AdbExecutable $adb -DeviceSerial $device -Port 1420
$reverse1421 = Ensure-AdbReversePort -AdbExecutable $adb -DeviceSerial $device -Port 1421

Write-Host "[android:fast] adb reverse ok: $reverse1420"
Write-Host "[android:fast] adb reverse ok: $reverse1421"

$clientResponse = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:1420/@vite/client" -Method Head -TimeoutSec 5
Write-Host "[android:fast] Vite @client HTTP $($clientResponse.StatusCode)"

Write-Host "[android:fast] Ready. Keep the APK session started by android:dev; use android:dev again if the app is not already running."
