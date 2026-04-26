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
copy .env.example .env
```

Điền các giá trị cần thiết trong `.env`:

```env
VITE_OPHIM_BASE_URL=https://ophim1.com
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
VITE_TMDB_TOKEN=your-tmdb-read-token
VITE_OFFLINE_RESOLVER_URL=http://127.0.0.1:4319
```

Lưu ý:
- `.env` và `.env.production` không còn được track trong repo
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

### Chạy Android dev

```bash
npm run android:dev
```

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
- `npm run version:sync -- <x.y.z>`: đồng bộ version cho app
- `npm run android:signing:setup`: setup signing Android release
- `npm run android:icons:sync`: đồng bộ icon Android
- `npm run offline:resolver`: chạy offline resolver local
- `npm run offline:resolver:lan`: chạy offline resolver qua PowerShell

## Offline và Android

Luồng Android hiện tại ưu tiên:
- tải file về máy
- phát từ nguồn phù hợp khi có `mediaUrl` hoặc `mpegtsUrl`

Tài liệu liên quan:
- [docs/android-offline-resolver.md](docs/android-offline-resolver.md)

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
