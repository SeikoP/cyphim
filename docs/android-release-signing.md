# Android Release Signing

CyPhim dùng Tauri Android signing theo hướng chính thức của Tauri: keystore riêng, `keystore.properties` được tạo trong CI, và `build.gradle.kts` được patch để release APK luôn ký đúng.

Nguồn tham chiếu: [Tauri Android Code Signing](https://v2.tauri.app/distribute/sign/android/)

## 1. Tạo keystore riêng

Trên Windows:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\create-android-keystore.ps1 -Password "your-strong-password"
```

Script sẽ tạo:

- `android-upload-keystore.jks`
- `android-upload-keystore.jks.base64.txt`

## 2. Tạo GitHub Secrets

Trong repo GitHub, tạo các `Actions secrets` sau:

- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`
- `ANDROID_KEYSTORE_BASE64`

Giá trị:

- `ANDROID_KEY_ALIAS`: alias dùng khi tạo keystore, mặc định là `upload`
- `ANDROID_KEY_PASSWORD`: mật khẩu keystore
- `ANDROID_KEYSTORE_BASE64`: nội dung file `.base64.txt`

## 3. Workflow build release

Workflow `Release` sẽ:

1. chạy `pnpm run android:init`
2. chạy `node ./scripts/setup-android-release-signing.mjs`
3. tạo `src-tauri/gen/android/keystore.properties`
4. patch `src-tauri/gen/android/app/build.gradle.kts`
5. build signed release APK

## 4. Versioning Android

Workflow tự tăng:

- `versionName` theo tag, ví dụ `0.0.13`
- `versionCode` theo công thức:

```text
major * 10000 + minor * 100 + patch
```

Ví dụ:

- `v0.0.13` -> `13`
- `v0.1.0` -> `100`
- `v1.2.3` -> `10203`

Điều này giúp `versionCode` tăng đều giữa các release và tránh lỗi `INSTALL_FAILED_VERSION_DOWNGRADE`.

## 5. Local release build

Nếu muốn build release trên máy local sau khi đã tạo Android project:

```powershell
$env:ANDROID_KEY_ALIAS="upload"
$env:ANDROID_KEY_PASSWORD="your-strong-password"
$env:ANDROID_KEYSTORE_PATH="C:\path\to\android-upload-keystore.jks"
$env:ANDROID_VERSION_CODE="13"
$env:ANDROID_VERSION_NAME="0.0.13"
pnpm run android:init
node .\scripts\setup-android-release-signing.mjs
pnpm run tauri -- android build --apk --release --target aarch64 --target armv7
```

## 6. Lưu ý

- Không commit `.jks` hoặc `keystore.properties` vào repo public.
- Giữ cố định cùng một keystore cho mọi bản release sau này.
- Nếu máy đã cài app bằng keystore khác, cần gỡ app cũ trước khi cài bản release mới.
