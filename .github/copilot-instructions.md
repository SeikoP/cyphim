# CyPhim — Copilot Instructions

## Nền tảng mục tiêu
Dự án **chỉ hỗ trợ Desktop (Tauri) và Android (Tauri Android)**. Không có web app, không có SSR, không có browser-only deploy. Mọi code, API, tính năng đều phải tương thích với Tauri desktop và Tauri Android.

## Ngôn ngữ
- **Tất cả UI, thông báo lỗi, placeholder, tooltip, label** phải bằng **tiếng Việt**.
- Comment trong code viết bằng tiếng Việt hoặc tiếng Anh đều được.
- Tên biến/hàm/file dùng tiếng Anh (camelCase / kebab-case).

## Tech stack
- **Frontend**: React 18 + TypeScript + TailwindCSS + Vite
- **Desktop & Android shell**: Tauri v2
- **Auth & Cloud DB**: Supabase (PostgreSQL, Auth built-in)
- **Video**: hls.js (m3u8 streaming)
- **Routing**: React Router v6 (HashRouter — bắt buộc cho Tauri)
- **State**: React Context + hooks (không dùng Redux)

## Lệnh dev
| Mục tiêu | Lệnh |
|---|---|
| Desktop | `npm run desktop:dev` |
| Android | `npm run android:dev` |
| Build desktop | `npm run desktop:build` |
| Build Android | `npm run android:build` |

> `npm run frontend:dev` (web-only) đã bị **xóa**. Không dùng lại.

## Cấu trúc thư mục quan trọng
- `src/` — React app (pages, components, hooks, services, contexts, lib, types)
- `src-tauri/` — Rust/Tauri shell
- `src/lib/supabase.ts` — Supabase client (dùng `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY`)
- `src/contexts/AuthContext.tsx` — Auth provider (email + Google OAuth)
- `src/services/cloud.ts` — Cloud watch history sync
- `src/services/library.ts` — Local watch history + favorites (localStorage)

## Quy tắc bắt buộc
1. **Không tạo web-only code** (không dùng `next/headers`, `cookies()`, server components, SSR).
2. **HashRouter** — luôn dùng `HashRouter`, không dùng `BrowserRouter`.
3. **Tất cả text hiển thị** ra UI phải bằng tiếng Việt.
4. **Supabase Auth** — dùng `@supabase/supabase-js` browser client, KHÔNG dùng `@supabase/ssr` server helpers.
5. **Tauri API** — khi cần native feature (file system, dialog, notification) dùng `@tauri-apps/api` / plugins.
6. **Bảo mật**: không hardcode credentials, luôn đọc từ `import.meta.env.VITE_*`.

## Trạng thái hiện tại
- [ ] Desktop build — bị chặn bởi thiếu MSVC linker (`link.exe`) — cần cài Visual Studio Build Tools
- [ ] Android build — cần Android SDK + NDK
- [x] Supabase Auth tích hợp (email + Google)
- [x] Cloud watch history sync
- [x] Local favorites + continue watching

