# Kế hoạch cải tiến CyPhim

## Giai đoạn 1: Cloud Infrastructure (2 tuần)
### Cao độ ưu tiên
Mục tiêu: Tất cả dữ liệu user đồng bộ cloud, offline-first local caching.

#### 1.1 User Settings Sync (Cloud)
**Supabase table: `user_settings`**
- Columns: `user_id`, `quality`, `language`, `subtitle_lang`, `autoplay`, `theme`, `updated_at`
- Unique: `(user_id)`
- RLS: CRUD owner only
- Trigger: auto `updated_at`

**App changes:**
- New service: `src/services/user-settings.ts`
  - `cloudGetUserSettings()` → fetch user prefs
  - `cloudUpsertUserSettings(prefs)` → save to cloud
  - `syncUserSettings()` → add to `syncCloudLibrary()`
- New context: `src/contexts/SettingsContext.tsx`
  - Expose `quality`, `language`, `subtitle`, `autoplay`, `theme` + setters
  - Load on app startup + auth
- PlayerPage consume from SettingsContext, save picks back to cloud

**Impact:** Chọn chất lượng lần này → device khác nhớ ngay; ưu tiên multi-device experience

---

#### 1.2 Enhanced Watch History (Cloud)
**Expand `watch_history` table:**
- Add: `poster_url`, `movie_name`, `subtitle_lang_used`, `quality_watched`, `device_name`

**App changes:**
- PlayerPage send thêm metadata khi sync
- HistoryPage hiển thị quality/subtitle dùng ngày hôm đó

**Impact:** Lịch sử chi tiết → có thể trace lại xem lúc nào chất lượng gì

---

#### 1.3 User Watchlist (Custom Collections)
**Supabase table: `watchlists`**
- Columns: `id`, `user_id`, `name`, `description`, `is_private`, `created_at`, `updated_at`
- Columns: `watchlist_items` → pivot table với `watchlist_id`, `movie_slug`, `added_at`

**App changes:**
- New page: `/danh-sach-xem` → list user's watchlists, manage items
- Expand MovieDetailPage: "Thêm vào danh sách" dropdown (favorites + custom lists)
- Move favorites → first default list `"Yêu thích"`

**Impact:** User tổ chức phim (plan to watch, binge-worthy, educational, ...)

---

#### 1.4 Notifications Settings (Cloud)
**Supabase table: `notification_prefs`**
- Columns: `user_id`, `new_episodes`, `trending_picks`, `email_digest`, `push_enabled`, `updated_at`

**App changes:**
- NewSettingsPanel: toggle notifications
- (Backend future) Queue email/push service

**Impact:** User control over communication

---

### Cách làm:
1. Tạo SQL schema cho từng table (RLS, triggers)
2. Code cloud services (`cloudGetX`, `cloudUpsertX`, sync vào `syncCloudLibrary()`)
3. UI components consume từ context/hooks
4. Test sync trên 2 devices

---

## Giai đoạn 2: UI/UX Refactor (1 tuần)

### 2.1 Header Navigation Redesign
**Hiện tại:** Search bar phức tạp, category/country filter ở Header
**Mới:** 
- Header: Simple layout - Logo | Quick search bar | User menu
- Search page: Dedicated `/tim-kiem?keyword=...&category=...&country=...`
  - Sidebar filter (category, country, year, quality, status)
  - Sort options (popularity, rating, newest)
  - Save search
- Header chỉ có: Search input (minimal) + Link to /tim-kiem

**Component changes:**
- NewSearchPage: extract filter logic từ Header
- Header: SimplifiedVersion (search redirect only)
- SessionContext chứa selected filters (reusable)

---

### 2.2 Navigation Sidebar / Bottom Tab (Mobile)
**Mục tiêu:** Clear navigation structure
- **DESKTOP:** Left sticky sidebar (Home, Search, Category, History, Ranking, ...)
- **MOBILE:** Bottom nav bar (Home, Search, Favorites, History, Profile)
- Adapt layout responsive

**Components:**
- `src/components/Sidebar.tsx` 
- `src/components/BottomNav.tsx`
- Wrap App layout với these

---

### 2.3 Movie Card / Detail Page Improvements
**MovieCard:**
- Thêm: Quality badge (HD/4K), Episode count, Rating overlay on hover
- Hover effect: Poster enlarge + show quick preview

**MovieDetailPage:**
- Layout: Poster left | Info right (desktop); stacked (mobile)
- Tabs: Overview | Episodes | Cast & Crew | Reviews | Comments
- Episode selector: grid view (seasons + episodes)
- Quality/Subtitle selector inline (before play)

---

### 2.4 PlayerPage Controls Enhancement
**Target:** Netflix-like player controls
- Progress bar: seekable thump + time tooltip
- Control buttons: Play/Pause, Volume, Subtitle toggle + select, Quality selector, Fullscreen
- Keyboard shortcuts: space=play/pause, F=fullscreen, M=mute, arrow=seek, S=subtitle, Q=quality
- Subtitle display: customizable position & size
- Double-tap: pause/resume (mobile)
- Pip (picture-in-picture) button

**Services:**
- `src/services/keyboard-shortcuts.ts` → handle key binds
- Update PlayerPage add controls + state management

---

### 2.5 Theming System
**Implement:**
- System theme detect (OS dark/light)
- User override (dark/light/auto)
- Store in cloud user_settings
- App load theme on startup (from SettingsContext)

**CSS:** TailwindCSS dark mode + custom theme colors

---

## Giai đoạn 3: Advanced Features (2-3 tuần)

### 3.1 Personal Recommendations (Local + Cloud Hybrid)
**Algorithm:**
- Local: trending + top-viewed in last 30 days
- Cloud: collaborative filtering (future - need user rating system)
- WeightedScore = (rating_by_user * 0.3 + trend_score * 0.4 + collab_score * 0.3)

**UI:** 
- HomePage: New section "Gợi ý cho bạn"
- Based on watch history categories + ratings

---

### 3.2 Episode Tracking (Cloud Sync)
**Per-episode status:** unwatched | watching | watched | bookmarked
- Store in cloud `episode_progress` table

**UI:**
- MovieDetailPage episodes: status badges
- Filter by status (only unwatched for series)
- Browse series: "Continue where you left off"

---

### 3.3 Reviews & Ratings (Cloud)
**Supabase table: `movie_reviews`**
- Columns: `id`, `user_id`, `movie_slug`, `rating` (1-10), `review_text`, `upvotes`, `created_at`
- RLS: User can CRUD own reviews, read all

**UI:**
- MovieDetailPage: Reviews section (load top reviews, write own)
- Nested replies future

---

### 3.4 Social Features (Cloud)
**Share features:**
- Share watchlist link: `cyphim.app/lists/:listId`
- Share movie: `cyphim.app/phim/:slug?shared_by=:userId`
- Social media embed buttons (Twitter, Reddit, ...)

**Follow system (future):**
- Follow users → see their watchlists/reviews
- Notifications when friend watches same movie

---

### 3.5 Download for Offline (Tauri-specific)  
**Target:** Desktop app can cache episodes
- Download manager: queue + progress
- Store video in `$APPDATA/cyphim/cache`
- PlayerPage auto-detect cached files
- LRU cache cleanup (configurable limit)

**Service:** `src-tauri/src/download.rs` (Tauri command)

---

### 3.6 Cast & Crew Database
**Fetch:** TMDB cast/crew API on MovieDetailPage
- Store local: actor photo + bio
- Link: director/actor pages (filmography)

**UI:**
- MovieDetailPage: Cast section (scrollable grid)
- Click actor → `/actor/:tmdbId` page (shows filmography)

---

## Giai đoạn 4: Analytics & Optimization (ongoing)

### 4.1 App Performance
- Code-split routes (lazy load pages)
- Image optimization (lazy, responsive sizes)
- Virtualized lists for ranking/search results
- Service Worker: PWA cache strategy

### 4.2 Privacy & Export
- GDPR: User data export (JSON)
- Account deletion cascade delete cloud data
- Clear history/cache controls

---

## Tóm tắt Ưu tiên

**Ngay cần (Sprint 1-2):**
1. User Settings Cloud Sync ← **HIGHEST** (nhiều features depend on)
2. Watchlist system ← **HIGH** (expand favorites → collections)
3. Header/Search Page refactor ← **HIGH** (UX)
4. PlayerPage controls + keyboard shortcuts ← **HIGH** (UX)

**Tiếp theo (Sprint 3-4):**
5. Enhanced Watch History metadata
6. Recommendations engine
7. Theming system
8. Episode status tracking
9. Reviews & ratings

**Có thể delay (Sprint 5+):**
10. Download offline
11. Cast/crew database
12. Social features
13. Advanced PWA

---

## Validation Checklist Mỗi Feature

- [ ] Cloud table created + RLS
- [ ] Service functions: cloudGetX, cloudUpsertX, cloudRemoveX
- [ ] Add to syncCloudLibrary()
- [ ] UI component created
- [ ] Local state management (Context/hooks)
- [ ] TypeScript pass
- [ ] Test 2 devices
- [ ] Error handling (network timeout, quota exceeded)
- [ ] Performance audit (if list > 100 items)
