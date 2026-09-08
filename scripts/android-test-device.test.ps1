$ErrorActionPreference = "Stop"

. (Join-Path $PSScriptRoot "android-test-device.ps1")

function Assert-Equal {
  param([object]$Actual, [object]$Expected, [string]$Message)

  if ($Actual -ne $Expected) {
    throw "$Message Expected '$Expected', got '$Actual'."
  }
}

function Assert-Throws {
  param([scriptblock]$Action, [string]$Message)

  try { & $Action } catch { return }
  throw $Message
}

Assert-Equal (Select-AndroidTestDevice -Devices @("usb-1", "192.168.1.20:37123")) "usb-1" "USB must be preferred."
Assert-Equal (Select-AndroidTestDevice -Devices @("usb-1")) "usb-1" "USB must be the fallback."
Assert-Equal (Select-AndroidTestDevice -Devices @("usb-1", "192.168.1.20:37123") -PreferredSerial "usb-1") "usb-1" "ANDROID_SERIAL must select exactly."
Assert-Throws { Select-AndroidTestDevice -Devices @("192.168.1.20:37123") } "Wi-Fi-only input must be rejected."
Assert-Equal (Select-AndroidTestLaunchMode -Installed $true) "reuse" "Installed debug app must use hot reload."
Assert-Equal (Select-AndroidTestLaunchMode -Installed $false) "rebuild" "Missing debug app must rebuild."
Assert-Equal (Select-AndroidTestLaunchMode -Installed $true -Rebuild) "rebuild" "Explicit rebuild must win."

Write-Host "android-test-device tests passed"
