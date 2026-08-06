$ErrorActionPreference = "Stop"

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$viteUrl = "http://127.0.0.1:1420/"
$viteClientUrl = "http://127.0.0.1:1420/@vite/client"

function Test-ViteEndpoint {
  param(
    [string]$Url
  )

  try {
    $response = Invoke-WebRequest -Uri $Url -Method Head -TimeoutSec 2 -UseBasicParsing
    return $response.StatusCode -ge 200 -and $response.StatusCode -lt 500
  } catch {
    return $false
  }
}

if ((Test-ViteEndpoint -Url $viteClientUrl) -or (Test-ViteEndpoint -Url $viteUrl)) {
  Write-Host "[vite] Reusing dev server at $viteUrl"
  exit 0
}

if ($env:CY_PHIM_REQUIRE_EXISTING_VITE -eq "1") {
  throw @"
[vite] Khong tim thay dev server dang chay tai $viteUrl
android:dev dang yeu cau mot vite server da chay san, nen ban can mo Vite truoc o terminal/tab rieng:

  pnpm run vite:dev

Sau khi thay dong '[vite] Reusing dev server at $viteUrl', moi chay tiep:

  pnpm run android:dev
"@
}

Write-Host "[vite] Khong thay Vite san sang tai $viteUrl. Dang khoi dong pnpm run vite:dev..."

Push-Location $projectRoot
try {
  pnpm run vite:dev
  if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
  }
} finally {
  Pop-Location
}
