param(
    [string]$OutputPath = "",
    [string]$Alias = "upload",
    [string]$Password = "",
    [string]$DistinguishedName = "CN=CyPhim, OU=Mobile, O=CyPhim, L=Ho Chi Minh City, S=Ho Chi Minh City, C=VN"
)

$ErrorActionPreference = "Stop"

function Resolve-Keytool {
    if ($env:JAVA_HOME -and (Test-Path (Join-Path $env:JAVA_HOME "bin\keytool.exe"))) {
        return (Join-Path $env:JAVA_HOME "bin\keytool.exe")
    }

    $androidStudioKeytool = "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe"
    if (Test-Path $androidStudioKeytool) {
        return $androidStudioKeytool
    }

    $cmd = Get-Command keytool -ErrorAction SilentlyContinue
    if ($cmd) {
        return $cmd.Source
    }

    throw "Không tìm thấy keytool. Hãy cài JDK 17+ hoặc Android Studio."
}

if (-not $OutputPath) {
    $OutputPath = Join-Path $PWD "android-upload-keystore.jks"
}

if (-not $Password) {
    throw "Cần truyền -Password để tạo keystore."
}

$keytool = Resolve-Keytool

Write-Host "Tạo Android keystore tại: $OutputPath" -ForegroundColor Cyan

& $keytool `
    -genkey `
    -v `
    -keystore $OutputPath `
    -storetype JKS `
    -keyalg RSA `
    -keysize 2048 `
    -validity 10000 `
    -alias $Alias `
    -storepass $Password `
    -keypass $Password `
    -dname $DistinguishedName

if ($LASTEXITCODE -ne 0) {
    throw "Tạo keystore thất bại."
}

$base64Path = "$OutputPath.base64.txt"
[Convert]::ToBase64String([IO.File]::ReadAllBytes($OutputPath)) | Set-Content -Path $base64Path -NoNewline

Write-Host "Đã tạo keystore thành công." -ForegroundColor Green
Write-Host "Keystore: $OutputPath" -ForegroundColor White
Write-Host "Base64:   $base64Path" -ForegroundColor White
Write-Host ""
Write-Host "GitHub Secrets cần tạo:" -ForegroundColor Yellow
Write-Host "  ANDROID_KEY_ALIAS=$Alias" -ForegroundColor White
Write-Host "  ANDROID_KEY_PASSWORD=<mật khẩu bạn vừa dùng>" -ForegroundColor White
Write-Host "  ANDROID_KEYSTORE_BASE64=<nội dung file .base64.txt>" -ForegroundColor White
