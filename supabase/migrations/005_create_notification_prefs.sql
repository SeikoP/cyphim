-- Phase 1.4: Notification preferences

create table if not exists public.notification_prefs (
    id bigserial primary key,
    user_id uuid not null unique references auth.users (id) on delete cascade,
    new_episodes boolean not null default true,
    trending_picks boolean not null default true,
    email_digest boolean not null default false,
    push_enabled boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.notification_prefs enable row level security;

drop policy if exists notification_prefs_select_own on public.notification_prefs;

create policy notification_prefs_select_own on public.notification_prefs for
select using (auth.uid () = user_id);

drop policy if exists notification_prefs_insert_own on public.notification_prefs;

create policy notification_prefs_insert_own on public.notification_prefs for insert
with
    check (auth.uid () = user_id);

drop policy if exists notification_prefs_update_own on public.notification_prefs;

create policy notification_prefs_update_own on public.notification_prefs
for update
    using (auth.uid () = user_id)
with
    check (auth.uid () = user_id);

drop policy if exists notification_prefs_delete_own on public.notification_prefs;

create policy notification_prefs_delete_own on public.notification_prefs for delete using (auth.uid () = user_id);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists notification_prefs_set_updated_at on public.notification_prefs;

create trigger notification_prefs_set_updated_at
before update on public.notification_prefs
for each row execute function public.set_updated_at();