# CyPhim — Copilot Instructions

## Nền tảng mục tiêu
Dự án **chỉ hỗ trợ Desktop (Tauri) và Android (Tauri Android)**. Không có web app, không có SSR, không có browser-only deploy. Mọi code, API, tính năng đều phải tương thích với Tauri desktop và Tauri Android.

## Ngôn ngữ
- **Tất cả UI, thông báo lỗi, placeholder, tooltip, label** phải bằng **tiếng Việt**.
- Comment trong code viết bằng tiếng Việt hoặc tiếng Anh đều được.
- Tên biến/hàm/file dùng tiếng Anh (camelCase / kebab-case).

## Tech stack
- **Frontend**: React 18 + TypeScript + TailwindCSS + Vite
- **Desktop & Android shell**: Tauri v2 (`src-tauri/`)
- **Auth & Cloud DB**: Supabase (`@supabase/supabase-js` browser client — NOT `@supabase/ssr`)
- **Video**: hls.js (m3u8 streaming) — xem [`PlayerPage.tsx`](src/pages/PlayerPage.tsx)
- **Routing**: React Router v6 — **luôn dùng `HashRouter`**, không dùng `BrowserRouter`
- **State**: React Context + hooks — không dùng Redux

## Lệnh dev & kiểm tra
| Mục tiêu | Lệnh |
|---|---|
| Desktop | `pnpm run desktop:dev` |
| Android | `pnpm run android:dev` |
| Build desktop | `pnpm run desktop:build` |
| Build Android | `pnpm run android:build` |
| TypeScript check | `pnpm run typecheck` |
| Lint | `pnpm run lint` |
| Test (once) | `pnpm run test` |
| Test (watch) | `pnpm run test:watch` |

> `pnpm run frontend:dev` (web-only) đã bị **xóa**. Không dùng lại.

## Cấu trúc thư mục quan trọng
```
src/
  pages/          # Các trang: HomePage, MovieDetailPage, PlayerPage, SearchPage,
                  #   CategoryPage, HistoryPage, RankingPage, AuthPage
  components/     # Header, MovieCard, ContinueCard, TrendingSection, LoadingSkeleton
  services/
    api.ts        # Fetch catalog, tìm kiếm và chi tiết phim từ PhimAPI
    library.ts    # localStorage: favorites (cyphim_favorites_v1), lịch sử (cyphim_continue_v1)
    cloud.ts      # Supabase sync lịch sử xem (bảng watch_history)
    trending.ts   # Trending engine (Hacker News score, 7 ngày, key: cyphim_view_events_v2)
  contexts/
    AuthContext.tsx  # signInWithEmail, signUpWithEmail, signInWithGoogle, signOut
  lib/
    supabase.ts   # createClient với VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY
    env.ts        # validateAppEnv() — throw nếu thiếu biến môi trường
  types/
    movie.ts      # Movie, EpisodeItem, MovieDetail, PaginatedResponse
  hooks/
    useDebouncedValue.ts
src-tauri/
  tauri.conf.json  # App ID: com.cyphim.app, CSP cho media/embed
```

## Routes
| Route | File |
|---|---|
| `/` | `HomePage.tsx` |
| `/phim/:slug` | `MovieDetailPage.tsx` |
| `/player` | `PlayerPage.tsx` (query params: `embedUrl`, `movieSlug`, `episodeName`, `resumeAt`, ...) |
| `/tim-kiem` | `SearchPage.tsx` |
| `/the-loai/:slug` | `CategoryPage.tsx` |
| `/quoc-gia/:slug` | `CategoryPage.tsx` |
| `/lich-su` | `HistoryPage.tsx` |
| `/xep-hang` | `RankingPage.tsx` |
| `/auth` | `AuthPage.tsx` |

## Biến môi trường (bắt buộc)
```
VITE_SUPABASE_URL=   # Supabase project URL
VITE_SUPABASE_ANON_KEY=  # Supabase anon/publishable key
```
**Tùy chọn:**
```
VITE_PHIMAPI_BASE_URL=https://phimapi.com   # PhimAPI base
```
Đọc từ `import.meta.env.VITE_*` — không hardcode.

## Supabase — bảng `watch_history`
Các cột: `id`, `user_id`, `movie_slug`, `movie_name`, `poster_url`, `episode_name`, `m3u8_url`, `current_time`, `duration`, `progress_source`, `updated_at`.  
Unique constraint: `(user_id, movie_slug, episode_name)` — dùng upsert.

## Quy tắc bắt buộc
1. **Không tạo web-only code** (không dùng `next/headers`, `cookies()`, server components, SSR).
2. **HashRouter** — luôn dùng `HashRouter`, không dùng `BrowserRouter`.
3. **Tất cả text hiển thị** ra UI phải bằng tiếng Việt.
4. **Supabase Auth** — dùng `@supabase/supabase-js`, KHÔNG dùng `@supabase/ssr`.
5. **Tauri API** — khi cần native feature (file system, dialog, notification) dùng `@tauri-apps/api` / plugins.
6. **Bảo mật**: không hardcode credentials, luôn đọc từ `import.meta.env.VITE_*`.
7. **Error resilience**: tất cả cloud/API call phải có `.catch()` — không để lỗi cloud chặn UX.
8. **Taxonomy cache**: genres & countries được cache 12h trong localStorage — không fetch lại không cần thiết.

## UI system & anti-hardcode
- Ưu tiên tái sử dụng semantic class trong `src/index.css` và shared constant trong `src/lib/ui-config.ts` trước khi thêm style mới.
- Không hardcode trực tiếp trong page/component các giá trị arbitrary dùng cho màu, surface, border, radius, shadow, spacing nếu pattern đó có thể tái sử dụng; hãy đưa chúng vào design system tập trung trước.
- Các mảng UI lặp lại như quick links, tabs, chips, menu items, section presets phải được đặt trong shared config/module thay vì nhúng rải rác trong component.
- Chỉ giữ one-off local value khi việc tập trung hóa thực sự làm code khó hiểu hơn; nếu một pattern xuất hiện từ 2 nơi trở lên thì phải được trích ra dùng chung.

## Patterns & conventions
- **API nguồn**: danh mục, tìm kiếm, chi tiết và danh tính lịch sử xem chỉ dùng PhimAPI (`https://phimapi.com`, override qua `VITE_PHIMAPI_BASE_URL`). Nguồn phụ (`src/services/playback-providers/`, hiện là NguonC qua `VITE_NGUONC_BASE_URL`) chỉ bổ sung server dự phòng trong player, tải nền và lỗi thì bỏ qua.
- **Image URL PhimAPI**: ưu tiên URL tuyệt đối hoặc `APP_DOMAIN_CDN_IMAGE` từ response list; `phimApiImageUrl()` trong `api.ts` chuẩn hóa đường dẫn tương đối.
- **Episode format**: PhimAPI trả `episodes[].server_data[]`; `normalizeEpisodes()` chuẩn hóa dữ liệu trước khi đưa vào player.
- **Taxonomy**: `getTaxonomyOptions()` gọi trực tiếp `/the-loai` và `/quoc-gia`; không suy diễn taxonomy từ danh sách phim.
- **Progress tracking**: PlayerPage lưu tiến độ mỗi 5 giây vào localStorage + Supabase; key `progress_{movieSlug}_{episodeName}`.
- **Merge logic**: `mergeContinueWatching(local, cloud)` — timestamp mới hơn thắng, giữ URL.
- **Retry**: dùng `withRetry()` trong `cloud.ts` (2 lần, backoff 300ms→600ms) cho Supabase calls.
- **Trending score**: Hacker News style `Σ 1/(age_hours+2)^1.8`, cửa sổ 7 ngày.
- **Không dùng Redux** — chỉ dùng `AuthContext` + local `useState`/`useEffect`.

## Trạng thái build
- [ ] Desktop build — cần MSVC linker (`link.exe`) — cài Visual Studio Build Tools
- [ ] Android build — cần Android SDK + NDK
- [x] Supabase Auth tích hợp (email + Google OAuth)
- [x] Cloud watch history sync (bi-directional)
- [x] Local favorites + continue watching
- [x] Search với ranking Vietnamese-aware
- [x] Trending/Ranking (localStorage-based)

