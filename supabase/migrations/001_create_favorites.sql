-- Phase 1.0: Favorites cloud sync table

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

drop policy if exists favorites_select_own on public.favorites;

create policy favorites_select_own on public.favorites for
select using (auth.uid () = user_id);

drop policy if exists favorites_insert_own on public.favorites;

create policy favorites_insert_own on public.favorites for insert
with
    check (auth.uid () = user_id);

drop policy if exists favorites_update_own on public.favorites;

create policy favorites_update_own on public.favorites
for update
    using (auth.uid () = user_id)
with
    check (auth.uid () = user_id);

drop policy if exists favorites_delete_own on public.favorites;

create policy favorites_delete_own on public.favorites for delete using (auth.uid () = user_id);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists favorites_set_updated_at on public.favorites;

create trigger favorites_set_updated_at
before update on public.favorites
for each row execute function public.set_updated_at();