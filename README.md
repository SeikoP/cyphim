# CyPhim

CyPhim là ứng dụng xem phim xây trên `Tauri + React + TypeScript + TailwindCSS`, dùng chung lõi giao diện và playback cho:
- Desktop Windows
- Android qua Tauri Mobile
- Web UI trong quá trình phát triển

## Tính năng chính

- Giao diện dark cinema style, tối ưu cho desktop và Android compact
- Phát `HLS (m3u8)`, `media` trực tiếp, `MPEG-TS`, và `embed`
- Runtime playback thống nhất cho desktop và Android
- Lưu tiến trình xem, tiếp tục xem, lịch sử xem, yêu thích
- Hỗ trợ đổi tập, đổi server, autoplay tập tiếp theo
- Tải file Android theo luồng offline hiện có
- Đồng bộ cloud qua Supabase cho các phần dữ liệu hỗ trợ

## Công nghệ dùng

- Frontend: `React 18`, `TypeScript`, `React Router`, `TailwindCSS`, `Vite`
- Player: `hls.js`, `mpegts.js`
- Desktop/Mobile shell: `Tauri 2`
- Cloud: `Supabase`
- Test: `Vitest`

## Cấu trúc thư mục

- `src/`: giao diện React, pages, services, runtime client
- `src/pages/player-runtime/`: runtime playback mới
- `src/services/`: API, library, cloud, settings
- `src-tauri/`: phần native Tauri bằng Rust
- `scripts/`: script hỗ trợ build, Android signing, offline resolver
- `.github/workflows/`: CI, staging, release

## Repo hygiene

Repo chỉ giữ `source-of-truth` và một phần nhỏ vendor runtime bắt buộc.

Generated hoặc artifact không được track:
- `dist/`
- `.tmp/`
- `src-tauri/target/`
- `src-tauri/gen/android/`
- bugreport zip, log dev/debug, screenshot tạm

Hiện tại `src-tauri/android-jniLibs/` vẫn được giữ trong repo vì Android offline/remux đang phụ thuộc `libffmpeg_exec.so` được đóng gói sẵn lúc build.
`src-tauri/gen/schemas/` vẫn được giữ vì capability/config hiện tham chiếu trực tiếp tới các file schema này.

## Yêu cầu môi trường

Tối thiểu cần:
- `Node.js 20+`
- `npm`
- `Rust` qua `rustup`

Nếu làm Android thêm:
- `Android Studio`
- `Android SDK`
- `Android NDK`
- `Java 17`

## Cài đặt

```bash
npm install
```

## Biến môi trường local

Repo chỉ giữ file mẫu:

```bash
npm run env:local:init
```

Lệnh trên sẽ tạo `.env.local` từ `.env.example`.

Điền các giá trị cần thiết trong `.env.local`:

```env
VITE_OPHIM_BASE_URL=https://ophim1.com
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
VITE_TMDB_TOKEN=your-tmdb-read-token
VITE_OFFLINE_RESOLVER_URL=http://127.0.0.1:4319
```

Lưu ý:
- `.env`, `.env.local` và `.env.production` không còn được track trong repo
- local dev nên dùng `.env.local`
- Staging/production trên GitHub Actions dùng `Repository variables` và `Repository secrets`

## Chạy dự án

### Web/dev UI

```bash
npm run vite:dev
```

### Desktop dev

```bash
npm run desktop:dev
```

Hoặc dùng script Windows:

```bash
npm run run:desktop
```

### Build desktop

```bash
npm run desktop:build
```

### Khởi tạo Android lần đầu

```bash
npm run android:init
```

Lệnh này sẽ:
- regenerate `src-tauri/gen/android/`
- đồng bộ Android launcher icons từ `src-tauri/icons/android/`

### Chạy Android dev

```bash
npm run android:dev
```

Lưu ý:
- Nếu đang cắm đúng 1 điện thoại Android qua USB, `npm run android:dev` sẽ tự chọn thiết bị đó và không cần `Android Studio`.
- Nếu không có thiết bị USB, Tauri có thể rơi sang luồng mở `Android Studio`.
- `npm run android:dev` chủ yếu hiển thị build/watch log phía máy tính. Log runtime của app Android nằm trên thiết bị qua `adb logcat`.
- Nếu cần xem log runtime Android, mở terminal khác và chạy `npm run android:logs`.
- Nếu terminal render lỗi hoặc bị nhảy tab, log build/dev mới nhất luôn được ghi tại `.tmp/logs/android-dev.latest.log`.
- Nếu gặp lỗi ở bước `Opening Android Studio`, chạy `powershell -ExecutionPolicy Bypass -File .\scripts\setup-android.ps1 -CheckOnly` để kiểm tra môi trường.

### Build Android

```bash
npm run android:build
```

### Build Android release APK

```bash
npm run android:build:release
```

## Script hữu ích

- `npm run typecheck`: kiểm tra TypeScript
- `npm run lint`: chạy ESLint
- `npm run test`: chạy test
- `npm run vite:build`: build frontend
- `npm run android:prepare`: đảm bảo Android generated project đã tồn tại và icon đã sync
- `npm run version:sync -- <x.y.z>`: đồng bộ version cho app
- `npm run android:signing:setup`: setup signing Android release
- `npm run android:icons:sync`: đồng bộ icon Android
- `npm run android:ffmpeg:build:wsl -- <abi> [ffmpeg-version]`: rebuild `libffmpeg_exec.so` cho Android bằng script WSL
- `npm run offline:resolver`: chạy offline resolver local
- `npm run offline:resolver:lan`: chạy offline resolver qua PowerShell

## Offline và Android

Luồng Android hiện tại ưu tiên:
- tải file về máy
- phát từ nguồn phù hợp khi có `mediaUrl` hoặc `mpegtsUrl`

Tài liệu liên quan:
- [docs/android-offline-resolver.md](docs/android-offline-resolver.md)

### Android generated project

- `src-tauri/gen/android/` là generated tree, không còn được track.
- Khi thư mục này chưa tồn tại, dùng `npm run android:prepare` hoặc `npm run android:init`.
- `npm run android:init` dùng khi muốn regenerate sạch toàn bộ Android project files.

### Android ffmpeg vendor binary

- Nguồn vendor binary nằm ở `src-tauri/android-jniLibs/<abi>/libffmpeg_exec.so`
- Các file này hiện được build từ script `scripts/build-android-ffmpeg-wsl.sh`
- Script tải FFmpeg chính thức, cross-compile theo ABI, rồi xuất ra `src-tauri/android-jniLibs/`
- Chỉ rebuild khi:
  - thay đổi pipeline remux/offline native
  - cần thêm ABI
  - cần nâng version FFmpeg
  - binary hiện tại không còn chạy ổn trên Android target

## CI/CD

Repo hiện có 3 workflow:

- [ci.yml](.github/workflows/ci.yml)
  - chạy trên `push main/develop` và `pull_request`
  - gồm `typecheck`, `lint`, `test`, `vite build`, `cargo check`

- [staging.yml](.github/workflows/staging.yml)
  - chạy khi `push main`
  - build Windows desktop và Android APK
  - chỉ upload artifact nội bộ, không tạo release

- [release.yml](.github/workflows/release.yml)
  - chạy thủ công qua `workflow_dispatch`
  - tự bump `patch/minor/major`
  - tạo tag desktop + Android
  - build production
  - tạo GitHub Releases
  - mirror sang repo public nếu có cấu hình
  - gửi thông báo Discord

### GitHub Actions cần cấu hình

`Repository variables`
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `VITE_TMDB_TOKEN`
- `PUBLIC_RELEASES_REPOSITORY`
- optional `VITE_OPHIM_BASE_URL`
- optional `VITE_OFFLINE_RESOLVER_URL`

`Repository secrets`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`
- `ANDROID_KEYSTORE_BASE64`
- `DISCORD_RELEASE_WEBHOOK`
- `PUBLIC_RELEASES_TOKEN`

`Environment`
- `production`

## Test và kiểm tra nhanh

```bash
npm run typecheck
npm run test
```

Nếu cần kiểm tra build frontend:

```bash
npm run vite:build
```

## Ghi chú

- Ứng dụng dùng route phù hợp cho static bundle/Tauri
- Player hiện đã tách phần runtime playback ra khỏi `PlayerPage` để giảm lỗi resume/fullscreen/source lifecycle
- Một số luồng release phụ thuộc vào secrets thật trên GitHub, không thể kiểm chứng hoàn toàn trong local
