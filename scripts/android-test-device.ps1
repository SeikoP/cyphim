function Select-AndroidTestDevice {
  param(
    [string[]]$Devices,
    [string]$PreferredSerial
  )

  $physicalDevices = @($Devices | Where-Object { $_ -and $_ -notmatch '^emulator-' -and $_ -notmatch ':\d+$' -and $_ -notmatch '_adb-tls-connect' })
  if ($PreferredSerial) {
    if ($physicalDevices -contains $PreferredSerial) { return $PreferredSerial }
    throw "ANDROID_SERIAL='$PreferredSerial' khong san sang: $($physicalDevices -join ', ')"
  }

  if ($physicalDevices.Count -eq 1) { return $physicalDevices[0] }
  if ($physicalDevices.Count -gt 1) {
    throw "Co nhieu thiet bi USB: $($physicalDevices -join ', '). Hay dat ANDROID_SERIAL."
  }
  throw "Khong tim thay dien thoai qua USB."
}

function Select-AndroidTestLaunchMode {
  param([bool]$Installed, [switch]$Rebuild)

  if ($Rebuild -or -not $Installed) { return "rebuild" }
  return "reuse"
}

function Resolve-AndroidTestDevice {
  param([string]$AdbExecutable)

  $devices = @(& $AdbExecutable devices | Select-String "`tdevice$" | ForEach-Object {
    $_.ToString().Split("`t")[0].Trim()
  })
  return Select-AndroidTestDevice -Devices $devices -PreferredSerial $env:ANDROID_SERIAL
}

function Resolve-AndroidTestTool {
  param([string]$Name, [string]$InstallHint, [string[]]$Candidates = @())

  $command = Get-Command $Name -ErrorAction SilentlyContinue
  if ($command) { return $command.Source }
  foreach ($candidate in $Candidates) {
    if ($candidate -and (Test-Path $candidate)) { return (Resolve-Path $candidate).Path }
  }
  throw "Khong tim thay $Name. Cai bang: $InstallHint"
}
