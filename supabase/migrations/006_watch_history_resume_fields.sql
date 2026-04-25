alter table public.watch_history
    add column if not exists episode_slug text,
    add column if not exists embed_url text,
    add column if not exists resume_time_seconds numeric not null default 0;

create index if not exists idx_watch_history_user_movie_episode_slug
    on public.watch_history (user_id, movie_slug, episode_slug);
