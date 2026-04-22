-- Phase 1.2: Watch history table with enhanced metadata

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