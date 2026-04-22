# Supabase Database Setup

## ⚠️ HÀNH ĐỘNG CẦN LÀM NGAY

Bạn cần chạy 5 migrations trong Supabase Dashboard để tạo tables. Làm theo các bước sau:

1. Mở https://supabase.com/dashboard
2. Chọn project của bạn
3. Click "SQL Editor" ở menu bên trái
4. Copy từng đoạn SQL dưới đây và click "Run"
5. Sau khi chạy xong cả 5 migrations, vào Settings trong app và click "Đồng bộ ngay"

---

## Vấn đề hiện tại

Bạn đang gặp lỗi: **Không sync được dữ liệu vì Supabase chưa có tables**.

### Tại sao không có dữ liệu?

Khi bạn nhấn nút "Đồng bộ ngay" trong Settings, app cố gắng đọc/ghi dữ liệu vào các bảng trong Supabase:
- `favorites` - Phim yêu thích
- `watch_history` - Lịch sử xem phim
- `user_settings` - Cài đặt người dùng
- `watchlists` - Danh sách phim
- `notification_prefs` - Tùy chọn thông báo

Nhưng vì các bảng này chưa được tạo trong database, nên sync sẽ thất bại im lặng (không báo lỗi) và không có dữ liệu nào được lưu.

## Giải pháp: Chạy migrations để tạo tables

### Cách 1: Sử dụng Supabase Dashboard (Đơn giản nhất)

1. **Truy cập Supabase Dashboard**: https://supabase.com/dashboard
2. **Chọn project** của bạn
3. **Vào SQL Editor** (menu bên trái)
4. **Chạy từng file migration** theo thứ tự:

#### Migration 1: Create Favorites Table

```sql
-- supabase/migrations/001_create_favorites.sql
create table if not exists public.favorites (
    id bigserial primary key,
    user_id uuid not null references auth.users (id) on delete cascade,
    movie_slug text not null,
    movie_name text not null,
    origin_name text,
    poster_url text,
    thumb_url text,
    current_episode text,
    episode_current text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (user_id, movie_slug)
);

alter table public.favorites enable row level security;

create policy favorites_select_own on public.favorites for select using (auth.uid() = user_id);
create policy favorites_insert_own on public.favorites for insert with check (auth.uid() = user_id);
create policy favorites_update_own on public.favorites for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy favorites_delete_own on public.favorites for delete using (auth.uid() = user_id);

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger favorites_set_updated_at
before update on public.favorites
for each row execute function public.set_updated_at();
```

#### Migration 2: Create User Settings Table

```sql
-- supabase/migrations/002_create_user_settings.sql
create table if not exists public.user_settings (
    id bigserial primary key,
    user_id uuid not null references auth.users (id) on delete cascade unique,
    auto_play boolean default true,
    auto_next boolean default true,
    default_quality text default 'auto',
    default_subtitle_lang text default 'vi',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.user_settings enable row level security;

create policy user_settings_select_own on public.user_settings for select using (auth.uid() = user_id);
create policy user_settings_insert_own on public.user_settings for insert with check (auth.uid() = user_id);
create policy user_settings_update_own on public.user_settings for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy user_settings_delete_own on public.user_settings for delete using (auth.uid() = user_id);

create trigger user_settings_set_updated_at
before update on public.user_settings
for each row execute function public.set_updated_at();
```

#### Migration 3: Create Watch History Table

```sql
-- supabase/migrations/003_enhance_watch_history.sql
create table if not exists public.watch_history (
    id bigserial primary key,
    user_id uuid not null references auth.users (id) on delete cascade,
    movie_slug text not null,
    movie_name text not null,
    poster_url text,
    episode_name text not null,
    episode_slug text,
    embed_url text,
    m3u8_url text,
    current_time_seconds numeric not null default 0,
    duration_seconds numeric not null default 0,
    progress_source text,
    subtitle_lang_used text,
    quality_watched text,
    device_name text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (user_id, movie_slug, episode_name)
);

alter table public.watch_history enable row level security;

create policy watch_history_select_own on public.watch_history for select using (auth.uid() = user_id);
create policy watch_history_insert_own on public.watch_history for insert with check (auth.uid() = user_id);
create policy watch_history_update_own on public.watch_history for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy watch_history_delete_own on public.watch_history for delete using (auth.uid() = user_id);

create index if not exists idx_watch_history_user_updated on public.watch_history (user_id, updated_at desc);
create index if not exists idx_watch_history_device_name on public.watch_history (device_name);
create index if not exists idx_watch_history_quality_watched on public.watch_history (quality_watched);

create trigger watch_history_set_updated_at
before update on public.watch_history
for each row execute function public.set_updated_at();
```

#### Migration 4: Create Watchlists Table

```sql
-- supabase/migrations/004_create_watchlists.sql
create table if not exists public.watchlists (
    id bigserial primary key,
    user_id uuid not null references auth.users (id) on delete cascade,
    name text not null,
    description text,
    is_public boolean default false,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (user_id, name)
);

create table if not exists public.watchlist_items (
    id bigserial primary key,
    watchlist_id bigint not null references public.watchlists (id) on delete cascade,
    movie_slug text not null,
    movie_name text not null,
    poster_url text,
    added_at timestamptz not null default now(),
    unique (watchlist_id, movie_slug)
);

alter table public.watchlists enable row level security;
alter table public.watchlist_items enable row level security;

create policy watchlists_select_own on public.watchlists for select using (auth.uid() = user_id or is_public = true);
create policy watchlists_insert_own on public.watchlists for insert with check (auth.uid() = user_id);
create policy watchlists_update_own on public.watchlists for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy watchlists_delete_own on public.watchlists for delete using (auth.uid() = user_id);

create policy watchlist_items_select_own on public.watchlist_items for select using (
    exists (select 1 from public.watchlists where id = watchlist_id and (user_id = auth.uid() or is_public = true))
);
create policy watchlist_items_insert_own on public.watchlist_items for insert with check (
    exists (select 1 from public.watchlists where id = watchlist_id and user_id = auth.uid())
);
create policy watchlist_items_delete_own on public.watchlist_items for delete using (
    exists (select 1 from public.watchlists where id = watchlist_id and user_id = auth.uid())
);

create trigger watchlists_set_updated_at
before update on public.watchlists
for each row execute function public.set_updated_at();
```

#### Migration 5: Create Notification Preferences Table

```sql
-- supabase/migrations/005_create_notification_prefs.sql
create table if not exists public.notification_prefs (
    id bigserial primary key,
    user_id uuid not null references auth.users (id) on delete cascade unique,
    new_episodes boolean default true,
    watchlist_updates boolean default true,
    system_announcements boolean default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.notification_prefs enable row level security;

create policy notification_prefs_select_own on public.notification_prefs for select using (auth.uid() = user_id);
create policy notification_prefs_insert_own on public.notification_prefs for insert with check (auth.uid() = user_id);
create policy notification_prefs_update_own on public.notification_prefs for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy notification_prefs_delete_own on public.notification_prefs for delete using (auth.uid() = user_id);

create trigger notification_prefs_set_updated_at
before update on public.notification_prefs
for each row execute function public.set_updated_at();
```

5. **Click "Run"** sau mỗi migration
6. **Verify**: Vào "Table Editor" để xem tables đã được tạo

### Cách 2: Sử dụng Supabase CLI (Advanced)

```bash
# Cài Supabase CLI
npm install -g supabase

# Login
supabase login

# Link project
supabase link --project-ref your-project-ref

# Chạy migrations
supabase db push
```

## Verify Setup

Sau khi chạy migrations, check trong Supabase Dashboard:

1. **Table Editor** → Bạn sẽ thấy 5 tables:
   - `favorites` (phim yêu thích)
   - `user_settings` (cài đặt)
   - `watch_history` (lịch sử xem)
   - `watchlists` (danh sách phim)
   - `watchlist_items` (các phim trong danh sách)
   - `notification_prefs` (tùy chọn thông báo)

2. **Test sync trong app**: 
   - Mở app desktop hoặc web
   - Đăng nhập với tài khoản đã dùng
   - Vào Settings → Click "Đồng bộ ngay"
   - Nếu thành công sẽ hiện: "✓ Đồng bộ thành công!"

3. **Kiểm tra dữ liệu trong Supabase**:
   - Vào Table Editor → `favorites` → Sẽ thấy các phim bạn đã yêu thích
   - Vào Table Editor → `watch_history` → Sẽ thấy lịch sử xem phim
   - Mỗi record sẽ có `user_id` khớp với tài khoản của bạn

4. **Test sync giữa devices**:
   - Thêm phim yêu thích trên desktop app
   - Mở web app với cùng tài khoản
   - Phim yêu thích sẽ tự động hiện (sync mỗi 30 giây hoặc khi đăng nhập)

## Troubleshooting

### Lỗi "permission denied"
→ Check RLS policies đã được tạo chưa

### Lỗi "relation does not exist"
→ Table chưa được tạo, chạy lại migration

### Sync thành công nhưng không thấy dữ liệu
→ Check `user_id` trong table có khớp với `auth.users.id` không

## Next Steps

Sau khi setup xong, app sẽ tự động sync:
- ✓ Khi đăng nhập
- ✓ Mỗi 30 giây (nếu đã đăng nhập)
- ✓ Khi thêm/xóa yêu thích
- ✓ Khi xem phim (lưu tiến trình)
