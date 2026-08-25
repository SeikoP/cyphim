# GitHub Actions CI/CD Setup

## Tổng quan

Project có 2 workflows:

1. **build-dev.yml** - Build tự động khi push code (dev builds)
2. **build-release.yml** - Build release khi tạo tag version

## Setup Build Env File

Workflow release hiện đọc trực tiếp file `.env.production` từ source code sau khi `checkout`.

Đảm bảo file này có trong repo với các key:

- `VITE_PHIMAPI_BASE_URL` (tùy chọn, mặc định nếu thiếu là `https://phimapi.com`)
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `VITE_TMDB_TOKEN`
- `VITE_CYPHIM_ANDROID_UPDATE_MANIFEST_URL` (CI release tự sinh từ `PUBLIC_RELEASES_REPOSITORY`)
- `VITE_CYPHIM_RELEASE_PAGE_URL` (CI release tự sinh từ `PUBLIC_RELEASES_REPOSITORY`)

Ví dụ:

```
VITE_PHIMAPI_BASE_URL=https://phimapi.com
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
VITE_TMDB_TOKEN=your-tmdb-bearer-token
VITE_CYPHIM_ANDROID_UPDATE_MANIFEST_URL=https://github.com/owner/cyphim-releases/releases/latest/download/android-latest.json
VITE_CYPHIM_RELEASE_PAGE_URL=https://github.com/owner/cyphim-releases/releases/latest
```

## Updater Release Secrets

Release production cần thêm cấu hình để app kiểm tra và tải bản mới từ public GitHub Releases mirror:

- Repository variable `PUBLIC_RELEASES_REPOSITORY`, ví dụ `owner/cyphim-releases`.
- Secret `CYPHIM_UPDATER_PUBLIC_KEY`, lấy từ Tauri signer public key.
- Secret `TAURI_SIGNING_PRIVATE_KEY`.
- Secret `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.

Workflow sẽ fail trước khi tạo tag nếu thiếu các giá trị này. Desktop dùng `latest.json` cho Tauri updater, Android dùng `android-latest.json` để mở link APK.

## Lưu ý

Nếu workflow báo:

```text
Missing .env.production in repository
```

thì branch trên GitHub chưa có file `.env.production`.

## Cách sử dụng

### Development Builds (Tự động)

Mỗi khi push code lên `main` hoặc `develop`:

```bash
git add .
git commit -m "feat: new feature"
git push origin main
```

GitHub Actions sẽ tự động:
1. ✓ Run tests & lint
2. ✓ Build Windows desktop app
3. ✓ Build Android APK (debug)
4. ✓ Upload artifacts (giữ 7 ngày)

Tải artifacts tại: Actions tab → Click workflow run → Artifacts

### Release Builds (Manual)

Khi muốn release version mới:

```bash
# Tạo tag version
git tag v1.0.0
git push origin v1.0.0
```

GitHub Actions sẽ build:
- ✓ Windows (x64)
- ✓ Linux (x64)
- ✓ macOS (x64 + ARM64)
- ✓ Android APK (universal)

Và tự động tạo GitHub Release với tất cả files.

### Manual Trigger

Có thể trigger build thủ công:

1. Vào Actions tab
2. Chọn "Build Release"
3. Click "Run workflow"
4. Nhập version (e.g., v1.0.0)
5. Click "Run workflow"

## Build Outputs

### Desktop
- **Windows**: `CyPhim.exe` (~10-15 MB)
- **Linux**: `cyphim` binary
- **macOS**: `CyPhim.app` bundle

### Android
- **Debug APK**: `app-universal-debug.apk` (~20-30 MB)
- **Release APK**: `app-universal-release.apk` (nếu signed)

## Troubleshooting

### Build fails với "Missing secrets"
→ Check GitHub Secrets đã setup đúng chưa

### Android build fails
→ Có thể do NDK version, thử update trong workflow:
```yaml
sdkmanager "ndk;27.0.12077973"  # Version mới hơn
```

### macOS build fails
→ Có thể cần Apple Developer certificate để sign app

### Build quá lâu
→ GitHub Actions free tier: 2000 phút/tháng
→ Mỗi build ~10-20 phút

## Optimization

Để build nhanh hơn:

1. **Cache dependencies**:
   - Node modules: ✓ Đã enable
   - Rust cache: Có thể thêm `Swatinem/rust-cache@v2`

2. **Parallel builds**:
   - Desktop platforms build song song
   - Android build riêng

3. **Skip unnecessary builds**:
   - Chỉ build Android khi có thay đổi trong `src-tauri/`
   - Chỉ build desktop khi có thay đổi frontend

## Advanced: Code Signing

### Windows
Thêm certificate vào secrets và sign trong workflow:
```yaml
- name: Sign Windows executable
  run: signtool sign /f cert.pfx /p ${{ secrets.CERT_PASSWORD }} CyPhim.exe
```

### Android
Tạo keystore và thêm vào secrets:
```yaml
- name: Sign Android APK
  run: jarsigner -keystore release.keystore app-release-unsigned.apk alias_name
```

### macOS
Cần Apple Developer account và certificate:
```yaml
- name: Sign macOS app
  run: codesign --deep --force --verify --verbose --sign "Developer ID" CyPhim.app
```
