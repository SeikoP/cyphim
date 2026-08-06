# Script hướng dẫn setup môi trường Android build cho Tauri
param(
    [switch]$CheckOnly  # Chỉ kiểm tra, không cài đặt
)

$ErrorActionPreference = "Stop"

function Resolve-AndroidStudioExecutable {
    $candidates = @(
        (Join-Path $env:ProgramFiles "Android\Android Studio\bin\studio64.exe"),
        (Join-Path $env:ProgramFiles "Android\Android Studio\bin\studio.exe"),
        (Join-Path $env:LOCALAPPDATA "Programs\Android Studio\bin\studio64.exe"),
        (Join-Path $env:LOCALAPPDATA "Programs\Android Studio\bin\studio.exe")
    )

    foreach ($candidate in $candidates) {
        if ($candidate -and (Test-Path $candidate)) {
            return $candidate
        }
    }

    $toolboxRoot = Join-Path $env:LOCALAPPDATA "JetBrains\Toolbox\apps\AndroidStudio"
    if (Test-Path $toolboxRoot) {
        $toolboxStudio = Get-ChildItem $toolboxRoot -Directory -Recurse -ErrorAction SilentlyContinue |
            Where-Object { $_.Name -match '^\d+\.\d+\.\d+(\.\d+)?$' } |
            Sort-Object FullName -Descending |
            ForEach-Object { Join-Path $_.FullName "bin\studio64.exe" } |
            Where-Object { Test-Path $_ } |
            Select-Object -First 1

        if ($toolboxStudio) {
            return $toolboxStudio
        }
    }

    $registryRoots = @(
        "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*",
        "HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*",
        "HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*"
    )

    foreach ($registryRoot in $registryRoots) {
        $installLocation = Get-ItemProperty $registryRoot -ErrorAction SilentlyContinue |
            Where-Object { $_.DisplayName -like "Android Studio*" } |
            Select-Object -ExpandProperty InstallLocation -First 1

        if ($installLocation) {
            foreach ($exeName in @("studio64.exe", "studio.exe")) {
                $candidate = Join-Path $installLocation "bin\$exeName"
                if (Test-Path $candidate) {
                    return $candidate
                }
            }
        }
    }

    return $null
}

function Get-ConnectedAndroidDevices {
    param(
        [string]$AdbExecutable
    )

    if (-not (Test-Path $AdbExecutable)) {
        return @()
    }

    $deviceLines = & $AdbExecutable devices | Select-String "`tdevice$"
    if (-not $deviceLines) {
        return @()
    }

    return @($deviceLines | ForEach-Object { $_.ToString().Split("`t")[0].Trim() } | Where-Object { $_ })
}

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
$androidStudioExecutable = Resolve-AndroidStudioExecutable
if ($androidStudioExecutable) {
    Write-Host "✓ Android Studio: $androidStudioExecutable" -ForegroundColor Green
}
else {
    Write-Host "✗ Khong tim thay Android Studio executable!" -ForegroundColor Red
    Write-Host "  Neu co dung 1 thiet bi Android dang cam USB, ban van co the dung pnpm run android:dev ma khong can Android Studio." -ForegroundColor Yellow
    Write-Host "  Neu khong co thiet bi USB, Tauri co the can Android Studio de mo Android project." -ForegroundColor Yellow
    Write-Host "  Cai tai: https://developer.android.com/studio" -ForegroundColor Yellow
}

# ── 3. Kiểm tra Android SDK & NDK ───────────────────────────────────────────
Write-Host "`n[3/4] Kiểm tra Android SDK & NDK..." -ForegroundColor Yellow
$androidHome = $env:ANDROID_HOME
if (-not $androidHome) {
    $androidHome = $env:ANDROID_SDK_ROOT
}

if ($androidHome -and (Test-Path $androidHome)) {
    Write-Host "✓ ANDROID_HOME: $androidHome" -ForegroundColor Green
}
else {
    Write-Host "✗ ANDROID_HOME chưa được set!" -ForegroundColor Red
    Write-Host "  1. Mở Android Studio > Settings > Android SDK" -ForegroundColor Yellow
    Write-Host "  2. Cài SDK Platform 33+ và NDK" -ForegroundColor Yellow
    Write-Host "  3. Set biến môi trường ANDROID_HOME" -ForegroundColor Yellow
    if (-not $CheckOnly) { exit 1 }
}

if ($androidHome) {
    $sdkManager = Join-Path $androidHome "cmdline-tools\latest\bin\sdkmanager.bat"
    $ndkPath = Join-Path $androidHome "ndk"
    $adbPath = Join-Path $androidHome "platform-tools\adb.exe"
  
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

    $connectedDevices = Get-ConnectedAndroidDevices -AdbExecutable $adbPath
    if ($connectedDevices.Count -gt 0) {
        Write-Host "✓ Thiet bi Android dang ket noi: $($connectedDevices -join ', ')" -ForegroundColor Green
        if (-not $androidStudioExecutable) {
            Write-Host "  Co the dung pnpm run android:dev ma khong can Android Studio vi da co thiet bi USB." -ForegroundColor Green
        }
    }
    elseif (-not $androidStudioExecutable) {
        Write-Host "  Khong co thiet bi USB dang ket noi, luc nay Android Studio se can thiet cho luong tauri android dev." -ForegroundColor Yellow
        if (-not $CheckOnly) { exit 1 }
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
Write-Host "  pnpm run android:init   # Lần đầu tiên" -ForegroundColor White
Write-Host "  pnpm run android:build  # Build APK" -ForegroundColor White
Write-Host "`nAPK sẽ nằm trong:" -ForegroundColor Green
Write-Host "  src-tauri\gen\android\app\build\outputs\apk\universal\debug\" -ForegroundColor White
Write-Host "`nĐể test trên điện thoại:" -ForegroundColor Green
Write-Host "  1. Bật Developer Options + USB Debugging trên điện thoại" -ForegroundColor White
Write-Host "  2. Kết nối USB" -ForegroundColor White
Write-Host "  3. Chạy: pnpm run android:dev" -ForegroundColor White
