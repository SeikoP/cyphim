alter table public.watch_history
    add column if not exists thumb_url text,
    add column if not exists origin_name text,
    add column if not exists year integer,
    add column if not exists current_episode text,
    add column if not exists episode_current text,
    add column if not exists media_url text,
    add column if not exists mpegts_url text;

create index if not exists idx_watch_history_user_last_checkpoint
    on public.watch_history (user_id, last_checkpoint_at desc);

create unique index if not exists idx_watch_history_user_movie_episode_key_unique
    on public.watch_history (user_id, movie_slug, episode_key);
