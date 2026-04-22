-- Phase 1.1: User settings cloud sync table

create table if not exists public.user_settings (
    id bigserial primary key,
    user_id uuid not null unique references auth.users (id) on delete cascade,
    quality text not null default 'auto',
    language text not null default 'vi',
    subtitle_lang text not null default 'vi',
    autoplay boolean not null default true,
    theme text not null default 'auto',
    volume integer not null default 100 check (
        volume >= 0
        and volume <= 100
    ),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.user_settings enable row level security;

drop policy if exists user_settings_select_own on public.user_settings;

create policy user_settings_select_own on public.user_settings for
select using (auth.uid () = user_id);

drop policy if exists user_settings_insert_own on public.user_settings;

create policy user_settings_insert_own on public.user_settings for insert
with
    check (auth.uid () = user_id);

drop policy if exists user_settings_update_own on public.user_settings;

create policy user_settings_update_own on public.user_settings
for update
    using (auth.uid () = user_id)
with
    check (auth.uid () = user_id);

drop policy if exists user_settings_delete_own on public.user_settings;

create policy user_settings_delete_own on public.user_settings for delete using (auth.uid () = user_id);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists user_settings_set_updated_at on public.user_settings;

create trigger user_settings_set_updated_at
before update on public.user_settings
for each row execute function public.set_updated_at();