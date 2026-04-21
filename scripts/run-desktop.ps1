param(
  [switch]$Dev   # Truyen -Dev de chay hot-reload dev mode thay vi release binary
)

$ErrorActionPreference = "Stop"

$projectRoot  = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$vsDevCmd     = "C:\BuildTools\Common7\Tools\VsDevCmd.bat"
$nodeScripts  = Join-Path $projectRoot ".nodeenv\Scripts"
$cargoBin     = Join-Path $env:USERPROFILE ".cargo\bin"
$releaseBin   = Join-Path $projectRoot "src-tauri\target\release\CyPhim.exe"
$nodeModules  = Join-Path $projectRoot "node_modules"

# ── Kiem tra prerequisite ────────────────────────────────────────────────────
if (-not (Test-Path $vsDevCmd)) {
  throw "Khong tim thay VsDevCmd.bat tai $vsDevCmd"
}
if (-not (Test-Path $nodeScripts)) {
  throw "Khong tim thay .nodeenv\Scripts. Hay tao nodeenv truoc."
}

# Env string dung chung cho moi buoc
$envSetup = @(
  "call `"$vsDevCmd`" -host_arch=x64 -arch=x64",
  "set PATH=$nodeScripts;$cargoBin;%PATH%",
  "cd /d $projectRoot"
)

function Invoke-Step([string[]]$extraCmds) {
  $cmd = ($envSetup + $extraCmds) -join " && "
  cmd /d /s /c $cmd
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

# ── npm install neu chua co node_modules ────────────────────────────────────
if (-not (Test-Path $nodeModules)) {
  Write-Host "[1/2] node_modules chua co, dang chay npm install..." -ForegroundColor Yellow
  Invoke-Step @("npm install")
}

# ── Dev mode: hot-reload (truyen -Dev) ───────────────────────────────────────
if ($Dev) {
  Write-Host "[run] Dev mode (hot-reload)..." -ForegroundColor Cyan
  Invoke-Step @("npm run desktop:dev")
  return
}

# ── Release mode: build neu chua co binary, roi chay thu ────────────────────
if (-not (Test-Path $releaseBin)) {
  Write-Host "[2/2] Chua co release binary, dang build..." -ForegroundColor Yellow
  Invoke-Step @("npm run desktop:build")
} else {
  Write-Host "[2/2] Release binary da ton tai, bo qua build." -ForegroundColor DarkGray
}

Write-Host "[run] Chay: $releaseBin" -ForegroundColor Green
& $releaseBin
