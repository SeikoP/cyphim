$ErrorActionPreference = "Stop"

function Resolve-ConnectedAndroidDevice {
  param(
    [string]$AdbExecutable
  )

  if (-not (Test-Path $AdbExecutable)) {
    throw "Khong tim thay adb.exe."
  }

  $deviceLines = & $AdbExecutable devices | Select-String "`tdevice$"
  if (-not $deviceLines) {
    throw "Khong tim thay thiet bi Android dang ket noi."
  }

  $devices = @($deviceLines | ForEach-Object { $_.ToString().Split("`t")[0].Trim() } | Where-Object { $_ })
  if ($devices.Count -eq 0) {
    throw "Khong tim thay thiet bi Android dang ket noi."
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

$androidHome = $env:ANDROID_HOME
if (-not $androidHome -or -not (Test-Path $androidHome)) {
  $candidate = Join-Path $env:LOCALAPPDATA "Android\Sdk"
  if (Test-Path $candidate) {
    $androidHome = $candidate
  }
}

if (-not $androidHome -or -not (Test-Path $androidHome)) {
  throw "Khong tim thay Android SDK. Dat ANDROID_HOME hoac cai Android SDK."
}

$adbPath = Join-Path $androidHome "platform-tools\adb.exe"
$device = Resolve-ConnectedAndroidDevice -AdbExecutable $adbPath

Write-Host "Dang stream Android logcat tu thiet bi: $device" -ForegroundColor Green
Write-Host "Nhan Ctrl+C de dung." -ForegroundColor Yellow

& $adbPath -s $device logcat -v time @args
