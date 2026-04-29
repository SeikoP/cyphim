-- Expand watchlists schema to match the current local-first watchlist hub model.

alter table public.watchlists
  add column if not exists icon text,
  add column if not exists accent text,
  add column if not exists sort_order integer,
  add column if not exists list_type text;

update public.watchlists
set
  icon = coalesce(
    icon,
    case
      when lower(trim(name)) = lower('Yêu thích') then '❤'
      else '🎬'
    end
  ),
  accent = coalesce(
    accent,
    case
      when lower(trim(name)) = lower('Yêu thích') then 'rose'
      else 'ember'
    end
  ),
  sort_order = coalesce(
    sort_order,
    case
      when lower(trim(name)) = lower('Yêu thích') then -1000
      else 0
    end
  ),
  list_type = coalesce(
    list_type,
    case
      when lower(trim(name)) = lower('Yêu thích') then 'system'
      else 'custom'
    end
  );

alter table public.watchlists
  alter column sort_order set default 0,
  alter column list_type set default 'custom';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'watchlists_list_type_check'
  ) then
    alter table public.watchlists
      add constraint watchlists_list_type_check
      check (list_type in ('system', 'custom'));
  end if;
end $$;

create index if not exists idx_watchlists_user_id on public.watchlists (user_id);
create index if not exists idx_watchlists_user_sort_order on public.watchlists (user_id, sort_order);

alter table public.watchlist_items
  add column if not exists thumb_url text,
  add column if not exists current_episode text,
  add column if not exists episode_current text,
  add column if not exists year integer,
  add column if not exists saved_at timestamptz,
  add column if not exists updated_at timestamptz,
  add column if not exists sort_order integer,
  add column if not exists note text;

update public.watchlist_items
set
  thumb_url = coalesce(thumb_url, poster_url),
  current_episode = coalesce(current_episode, ''),
  episode_current = coalesce(episode_current, ''),
  saved_at = coalesce(saved_at, added_at, now()),
  updated_at = coalesce(updated_at, added_at, now()),
  note = coalesce(note, '');

with ranked_items as (
  select
    id,
    row_number() over (
      partition by watchlist_id
      order by coalesce(saved_at, added_at, now()), added_at, id
    ) as computed_sort_order
  from public.watchlist_items
)
update public.watchlist_items items
set sort_order = ranked_items.computed_sort_order
from ranked_items
where items.id = ranked_items.id
  and items.sort_order is null;

alter table public.watchlist_items
  alter column saved_at set default now(),
  alter column updated_at set default now(),
  alter column note set default '';

create index if not exists idx_watchlist_items_user_saved_at on public.watchlist_items (user_id, saved_at desc);
create index if not exists idx_watchlist_items_watchlist_sort_order on public.watchlist_items (watchlist_id, sort_order);

drop trigger if exists watchlist_items_set_updated_at on public.watchlist_items;

create trigger watchlist_items_set_updated_at
before update on public.watchlist_items
for each row execute function public.set_updated_at();
