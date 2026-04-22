# Script hướng dẫn setup môi trường Android build cho Tauri
param(
    [switch]$CheckOnly  # Chỉ kiểm tra, không cài đặt
)

$ErrorActionPreference = "Stop"

Write-Host "`n=== SETUP ANDROID BUILD ENVIRONMENT ===" -ForegroundColor Cyan

# ── 1. Kiểm tra Java JDK ────────────────────────────────────────────────────
Write-Host "`n[1/4] Kiểm tra Java JDK..." -ForegroundColor Yellow
try {
    $javaVersion = java -version 2>&1 | Select-String "version" | Out-String
    Write-Host "✓ Java đã cài: $javaVersion" -ForegroundColor Green
}
catch {
    Write-Host "✗ Java JDK chưa cài đặt!" -ForegroundColor Red
    Write-Host "  Tải tại: https://adoptium.net/ (JDK 17 hoặc 21)" -ForegroundColor Yellow
    if (-not $CheckOnly) { exit 1 }
}

# ── 2. Kiểm tra Android Studio ──────────────────────────────────────────────
Write-Host "`n[2/4] Kiểm tra Android Studio..." -ForegroundColor Yellow
$androidHome = $env:ANDROID_HOME
if (-not $androidHome) {
    $androidHome = $env:ANDROID_SDK_ROOT
}

if ($androidHome -and (Test-Path $androidHome)) {
    Write-Host "✓ ANDROID_HOME: $androidHome" -ForegroundColor Green
}
else {
    Write-Host "✗ ANDROID_HOME chưa được set!" -ForegroundColor Red
    Write-Host "  1. Cài Android Studio: https://developer.android.com/studio" -ForegroundColor Yellow
    Write-Host "  2. Mở Android Studio > Settings > Android SDK" -ForegroundColor Yellow
    Write-Host "  3. Cài SDK Platform 33+ và NDK" -ForegroundColor Yellow
    Write-Host "  4. Set biến môi trường ANDROID_HOME" -ForegroundColor Yellow
    if (-not $CheckOnly) { exit 1 }
}

# ── 3. Kiểm tra Android SDK & NDK ───────────────────────────────────────────
Write-Host "`n[3/4] Kiểm tra Android SDK & NDK..." -ForegroundColor Yellow
if ($androidHome) {
    $sdkManager = Join-Path $androidHome "cmdline-tools\latest\bin\sdkmanager.bat"
    $ndkPath = Join-Path $androidHome "ndk"
  
    if (Test-Path $sdkManager) {
        Write-Host "✓ SDK Manager tìm thấy" -ForegroundColor Green
    }
    else {
        Write-Host "✗ SDK Manager không tìm thấy" -ForegroundColor Red
        Write-Host "  Cài qua Android Studio > SDK Manager > SDK Tools > Android SDK Command-line Tools" -ForegroundColor Yellow
    }
  
    if (Test-Path $ndkPath) {
        Write-Host "✓ NDK đã cài: $ndkPath" -ForegroundColor Green
    }
    else {
        Write-Host "✗ NDK chưa cài" -ForegroundColor Red
        Write-Host "  Cài qua Android Studio > SDK Manager > SDK Tools > NDK" -ForegroundColor Yellow
    }
}

# ── 4. Kiểm tra Rust Android targets ────────────────────────────────────────
Write-Host "`n[4/4] Kiểm tra Rust Android targets..." -ForegroundColor Yellow
$targets = @("aarch64-linux-android", "armv7-linux-androideabi", "i686-linux-android", "x86_64-linux-android")
$missingTargets = @()

foreach ($target in $targets) {
    $installed = rustup target list --installed | Select-String $target
    if ($installed) {
        Write-Host "✓ $target" -ForegroundColor Green
    }
    else {
        Write-Host "✗ $target chưa cài" -ForegroundColor Red
        $missingTargets += $target
    }
}

if ($missingTargets.Count -gt 0 -and -not $CheckOnly) {
    Write-Host "`nCài đặt Rust Android targets..." -ForegroundColor Yellow
    foreach ($target in $missingTargets) {
        rustup target add $target
    }
}

# ── Tóm tắt ─────────────────────────────────────────────────────────────────
Write-Host "`n=== TÓM TẮT ===" -ForegroundColor Cyan
Write-Host "Nếu tất cả đều ✓, chạy lệnh sau để build APK:" -ForegroundColor Green
Write-Host "  npm run android:init   # Lần đầu tiên" -ForegroundColor White
Write-Host "  npm run android:build  # Build APK" -ForegroundColor White
Write-Host "`nAPK sẽ nằm trong:" -ForegroundColor Green
Write-Host "  src-tauri\gen\android\app\build\outputs\apk\universal\debug\" -ForegroundColor White
Write-Host "`nĐể test trên điện thoại:" -ForegroundColor Green
Write-Host "  1. Bật Developer Options + USB Debugging trên điện thoại" -ForegroundColor White
Write-Host "  2. Kết nối USB" -ForegroundColor White
Write-Host "  3. Chạy: npm run android:dev" -ForegroundColor White
