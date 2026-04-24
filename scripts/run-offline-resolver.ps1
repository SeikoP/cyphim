$ErrorActionPreference = "Stop"

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path

function Get-LanIPv4 {
  $candidates = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object {
      $_.IPAddress -notlike "127.*" -and
      $_.IPAddress -notlike "169.254.*" -and
      $_.PrefixOrigin -ne "WellKnown"
    } |
    Sort-Object InterfaceMetric, SkipAsSource

  return $candidates | Select-Object -First 1 -ExpandProperty IPAddress
}

$hostIp = if ($env:OFFLINE_RESOLVER_HOST_IP) {
  $env:OFFLINE_RESOLVER_HOST_IP
} else {
  Get-LanIPv4
}

if (-not $hostIp) {
  throw "Khong tim thay LAN IPv4. Dat OFFLINE_RESOLVER_HOST_IP de chi dinh dia chi public cho Android."
}

$port = if ($env:OFFLINE_RESOLVER_PORT) { $env:OFFLINE_RESOLVER_PORT } else { "4319" }
$publicUrl = if ($env:OFFLINE_RESOLVER_PUBLIC_URL) {
  $env:OFFLINE_RESOLVER_PUBLIC_URL
} else {
  "http://${hostIp}:$port"
}

Write-Host "Offline resolver public URL: $publicUrl"
Write-Host "Gan VITE_OFFLINE_RESOLVER_URL=$publicUrl vao .env cho Android."
Write-Host "Resolver bind host: 0.0.0.0"
Write-Host "Resolver port: $port"

$env:OFFLINE_RESOLVER_HOST = "0.0.0.0"
$env:OFFLINE_RESOLVER_PORT = $port
$env:OFFLINE_RESOLVER_PUBLIC_URL = $publicUrl

Set-Location $projectRoot

if ($env:OFFLINE_RESOLVER_DRY_RUN -eq "1") {
  Write-Host "Dry run mode. Khong khoi dong resolver process."
  exit 0
}

node .\scripts\offline-resolver-server.mjs
