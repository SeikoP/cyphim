-- Phase 1.3: Watchlists (custom collections)

create table if not exists public.watchlists (
    id uuid primary key default gen_random_uuid (),
    user_id uuid not null references auth.users (id) on delete cascade,
    name text not null,
    description text,
    is_private boolean not null default false,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (user_id, name)
);

create table if not exists public.watchlist_items (
    id uuid primary key default gen_random_uuid (),
    user_id uuid not null references auth.users (id) on delete cascade,
    watchlist_id uuid not null references public.watchlists (id) on delete cascade,
    movie_slug text not null,
    movie_name text not null,
    poster_url text,
    origin_name text,
    added_at timestamptz not null default now(),
    unique (watchlist_id, movie_slug)
);

create index if not exists idx_watchlist_items_user_id on public.watchlist_items (user_id);

create index if not exists idx_watchlist_items_watchlist_id on public.watchlist_items (watchlist_id);

alter table public.watchlists enable row level security;

alter table public.watchlist_items enable row level security;

drop policy if exists watchlists_select_own on public.watchlists;

create policy watchlists_select_own on public.watchlists for
select using (auth.uid () = user_id);

drop policy if exists watchlists_insert_own on public.watchlists;

create policy watchlists_insert_own on public.watchlists for insert
with
    check (auth.uid () = user_id);

drop policy if exists watchlists_update_own on public.watchlists;

create policy watchlists_update_own on public.watchlists
for update
    using (auth.uid () = user_id)
with
    check (auth.uid () = user_id);

drop policy if exists watchlists_delete_own on public.watchlists;

create policy watchlists_delete_own on public.watchlists for delete using (auth.uid () = user_id);

drop policy if exists watchlist_items_select_own on public.watchlist_items;

create policy watchlist_items_select_own on public.watchlist_items for
select using (auth.uid () = user_id);

drop policy if exists watchlist_items_insert_own on public.watchlist_items;

create policy watchlist_items_insert_own on public.watchlist_items for insert
with
    check (auth.uid () = user_id);

drop policy if exists watchlist_items_update_own on public.watchlist_items;

create policy watchlist_items_update_own on public.watchlist_items
for update
    using (auth.uid () = user_id)
with
    check (auth.uid () = user_id);

drop policy if exists watchlist_items_delete_own on public.watchlist_items;

create policy watchlist_items_delete_own on public.watchlist_items for delete using (auth.uid () = user_id);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists watchlists_set_updated_at on public.watchlists;

create trigger watchlists_set_updated_at
before update on public.watchlists
for each row execute function public.set_updated_at();