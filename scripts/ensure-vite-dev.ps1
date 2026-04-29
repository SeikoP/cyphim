$ErrorActionPreference = "Stop"

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$viteUrl = "http://127.0.0.1:1420/"

try {
  $response = Invoke-WebRequest -Uri $viteUrl -Method Head -TimeoutSec 2 -UseBasicParsing
  if ($response.StatusCode -ge 200 -and $response.StatusCode -lt 500) {
    Write-Host "[vite] Reusing existing dev server at $viteUrl"
    exit 0
  }
} catch {
  # No existing dev server responding on the expected port.
}

if ($env:CY_PHIM_REQUIRE_EXISTING_VITE -eq "1") {
  throw @"
[vite] Khong tim thay dev server dang chay tai $viteUrl
android:dev hien duoc cau hinh o che do reuse-only, nen ban can mo Vite truoc o terminal/tab rieng:

  npm run vite:dev

Sau khi thay dong '[vite] Reusing existing dev server at $viteUrl', moi chay tiep:

  npm run android:dev
"@
}

Push-Location $projectRoot
try {
  npm run vite:dev
  if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
  }
} finally {
  Pop-Location
}
