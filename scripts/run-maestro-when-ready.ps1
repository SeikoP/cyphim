param(
  [Parameter(Mandatory)][string]$Adb,
  [Parameter(Mandatory)][string]$Device,
  [Parameter(Mandatory)][string]$Maestro,
  [Parameter(Mandatory)][string]$Flow
)

$ErrorActionPreference = "Stop"
for ($attempt = 0; $attempt -lt 180; $attempt += 1) {
  $pidOfApp = (& $Adb -s $Device shell pidof com.cyphim.app.dev 2>$null | Out-String).Trim()
  if ($pidOfApp) {
    & $Maestro "--device=$Device" test $Flow
    exit $LASTEXITCODE
  }
  Start-Sleep -Seconds 1
}
throw "CyPhim debug APK khong san sang sau 180 giay."
