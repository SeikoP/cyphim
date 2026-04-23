# GitHub Actions CI/CD Setup

## Tổng quan

Project có 2 workflows:

1. **build-dev.yml** - Build tự động khi push code (dev builds)
2. **build-release.yml** - Build release khi tạo tag version

## Setup GitHub Secrets / Variables

Vào repository → `Settings` → `Secrets and variables` → `Actions`

Repo hiện hỗ trợ đọc các giá trị này theo thứ tự:

1. `Repository secrets`
2. `Repository variables`

Thêm **ít nhất một trong hai loại** cho các key sau:

- `VITE_API_BASE_URL`
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `VITE_TMDB_TOKEN`

Ví dụ giá trị:

```
VITE_API_BASE_URL=https://your-api-domain.com/api
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
VITE_TMDB_TOKEN=your-tmdb-bearer-token
```

## Lưu ý quan trọng về GitHub Environment

Nếu bạn lưu các giá trị ở `Settings` → `Environments` → `<environment name>` thì workflow **sẽ không tự nhìn thấy** chúng, trừ khi job có khai báo:

```yaml
environment: <environment name>
```

Workflow hiện tại đang đọc `repository secrets` hoặc `repository variables`. Nếu log hiển thị:

```text
VITE_API_BASE_URL:
VITE_SUPABASE_URL:
```

thì thường là một trong các nguyên nhân sau:

1. Bạn tạo ở `Variables` nhưng workflow chỉ đọc `secrets` cũ.
2. Bạn tạo ở `Environment secrets`, không phải `Repository secrets`.
3. Tên key bị lệch, ví dụ thừa dấu cách hoặc sai chính tả.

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
