# Thiết lập đồng bộ Cloud (Supabase)

Tài liệu này mô tả cấu hình để đồng bộ đa thiết bị cho CyPhim theo hướng local-first + cloud sync.

## 1) Bảng đã dùng sẵn

- `watch_history`: đã có trong dự án (tiến độ xem, lịch sử xem).

## 2) Tạo bảng favorites để đồng bộ phim yêu thích

Chạy SQL sau trong Supabase SQL Editor:

```sql
create table if not exists public.favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  movie_slug text not null,
  movie_name text not null,
  origin_name text,
  poster_url text,
  thumb_url text,
  current_episode text,
  episode_current text,
  updated_at timestamptz not null default now(),
  unique (user_id, movie_slug)
);

alter table public.favorites enable row level security;

create policy if not exists "favorites_select_own"
on public.favorites
for select
using (auth.uid() = user_id);

create policy if not exists "favorites_insert_own"
on public.favorites
for insert
with check (auth.uid() = user_id);

create policy if not exists "favorites_update_own"
on public.favorites
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy if not exists "favorites_delete_own"
on public.favorites
for delete
using (auth.uid() = user_id);

create or replace function public.touch_favorites_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_touch_favorites_updated_at on public.favorites;
create trigger trg_touch_favorites_updated_at
before update on public.favorites
for each row
execute function public.touch_favorites_updated_at();
```

## 3) Luồng đồng bộ hiện tại trong app

- Login thành công: gọi sync tổng `syncCloudLibrary()`.
- `watch_history`: merge local + cloud, push phần local mới hơn.
- `favorites`: merge local + cloud theo `movie_slug`, push phần local chưa có trên cloud.
- Toggle yêu thích: ghi local ngay, sau đó upsert/delete cloud bất đồng bộ.
- Xóa lịch sử: xóa local ngay, sau đó xóa cloud bất đồng bộ.

## 4) Pattern cho tính năng mới (đồng bộ toàn bộ về sau)

Khi thêm một tính năng mới cần sync cloud:

1. Tạo bảng Supabase + RLS + unique key theo `user_id`.
2. Trong code tạo 4 hàm: `cloudGetX`, `cloudUpsertX`, `cloudRemoveX`, `syncXWithCloud`.
3. Thêm `syncXWithCloud()` vào `syncCloudLibrary()` để tự đồng bộ sau login.
4. Ở UI, luôn ghi local trước để UX mượt; cloud chạy nền với `.catch()`.

Pattern này giữ được: app không bị block khi cloud lỗi, vẫn dùng được offline, và tự hòa dữ liệu khi đăng nhập lại trên máy khác.
