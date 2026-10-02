alter table public.watch_history
  add column if not exists canonical_movie_key text,
  add column if not exists season_number integer;

create index if not exists idx_watch_history_user_canonical_movie
  on public.watch_history (user_id, canonical_movie_key)
  where canonical_movie_key is not null;
