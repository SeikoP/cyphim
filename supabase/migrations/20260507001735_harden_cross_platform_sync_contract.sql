alter table public.favorites
    add column if not exists year integer,
    add column if not exists quality text,
    add column if not exists lang text,
    add column if not exists time text,
    add column if not exists total_episodes integer;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and new.updated_at is not distinct from old.updated_at then
    new.updated_at = now();
  end if;
  return new;
end;
$$;

drop policy if exists favorites_select_own on public.favorites;
create policy favorites_select_own on public.favorites
for select using ((select auth.uid()) = user_id);

drop policy if exists favorites_insert_own on public.favorites;
create policy favorites_insert_own on public.favorites
for insert with check ((select auth.uid()) = user_id);

drop policy if exists favorites_update_own on public.favorites;
create policy favorites_update_own on public.favorites
for update using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists favorites_delete_own on public.favorites;
create policy favorites_delete_own on public.favorites
for delete using ((select auth.uid()) = user_id);

drop policy if exists user_settings_select_own on public.user_settings;
create policy user_settings_select_own on public.user_settings
for select using ((select auth.uid()) = user_id);

drop policy if exists user_settings_insert_own on public.user_settings;
create policy user_settings_insert_own on public.user_settings
for insert with check ((select auth.uid()) = user_id);

drop policy if exists user_settings_update_own on public.user_settings;
create policy user_settings_update_own on public.user_settings
for update using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists user_settings_delete_own on public.user_settings;
create policy user_settings_delete_own on public.user_settings
for delete using ((select auth.uid()) = user_id);

drop policy if exists watch_history_select_own on public.watch_history;
create policy watch_history_select_own on public.watch_history
for select using ((select auth.uid()) = user_id);

drop policy if exists watch_history_insert_own on public.watch_history;
create policy watch_history_insert_own on public.watch_history
for insert with check ((select auth.uid()) = user_id);

drop policy if exists watch_history_update_own on public.watch_history;
create policy watch_history_update_own on public.watch_history
for update using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists watch_history_delete_own on public.watch_history;
create policy watch_history_delete_own on public.watch_history
for delete using ((select auth.uid()) = user_id);

drop policy if exists watchlists_select_own on public.watchlists;
create policy watchlists_select_own on public.watchlists
for select using ((select auth.uid()) = user_id);

drop policy if exists watchlists_insert_own on public.watchlists;
create policy watchlists_insert_own on public.watchlists
for insert with check ((select auth.uid()) = user_id);

drop policy if exists watchlists_update_own on public.watchlists;
create policy watchlists_update_own on public.watchlists
for update using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists watchlists_delete_own on public.watchlists;
create policy watchlists_delete_own on public.watchlists
for delete using ((select auth.uid()) = user_id);

drop policy if exists watchlist_items_select_own on public.watchlist_items;
create policy watchlist_items_select_own on public.watchlist_items
for select using ((select auth.uid()) = user_id);

drop policy if exists watchlist_items_insert_own on public.watchlist_items;
create policy watchlist_items_insert_own on public.watchlist_items
for insert with check ((select auth.uid()) = user_id);

drop policy if exists watchlist_items_update_own on public.watchlist_items;
create policy watchlist_items_update_own on public.watchlist_items
for update using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists watchlist_items_delete_own on public.watchlist_items;
create policy watchlist_items_delete_own on public.watchlist_items
for delete using ((select auth.uid()) = user_id);

drop policy if exists notification_prefs_select_own on public.notification_prefs;
create policy notification_prefs_select_own on public.notification_prefs
for select using ((select auth.uid()) = user_id);

drop policy if exists notification_prefs_insert_own on public.notification_prefs;
create policy notification_prefs_insert_own on public.notification_prefs
for insert with check ((select auth.uid()) = user_id);

drop policy if exists notification_prefs_update_own on public.notification_prefs;
create policy notification_prefs_update_own on public.notification_prefs
for update using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists notification_prefs_delete_own on public.notification_prefs;
create policy notification_prefs_delete_own on public.notification_prefs
for delete using ((select auth.uid()) = user_id);
