alter table public.watch_history
  add column if not exists deleted_at timestamptz;

alter table public.favorites
  add column if not exists deleted_at timestamptz;

alter table public.watchlists
  add column if not exists deleted_at timestamptz;

alter table public.watchlist_items
  add column if not exists deleted_at timestamptz;

create index if not exists idx_watch_history_user_deleted
  on public.watch_history (user_id, deleted_at desc);

create index if not exists idx_favorites_user_deleted
  on public.favorites (user_id, deleted_at desc);

create index if not exists idx_watchlists_user_deleted
  on public.watchlists (user_id, deleted_at desc);

create index if not exists idx_watchlist_items_user_deleted
  on public.watchlist_items (user_id, deleted_at desc);
