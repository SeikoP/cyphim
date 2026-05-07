alter table public.watch_history
    add column if not exists episode_slug text,
    add column if not exists embed_url text,
    add column if not exists m3u8_url text,
    add column if not exists resume_time_seconds numeric not null default 0,
    add column if not exists thumb_url text,
    add column if not exists origin_name text,
    add column if not exists year integer,
    add column if not exists current_episode text,
    add column if not exists episode_current text,
    add column if not exists media_url text,
    add column if not exists mpegts_url text,
    add column if not exists episode_key text,
    add column if not exists device_id text,
    add column if not exists session_id text,
    add column if not exists progress_version bigint not null default 0,
    add column if not exists last_checkpoint_at timestamptz,
    add column if not exists completed_at timestamptz;

alter table public.watch_history
    alter column current_time_seconds set default 0,
    alter column duration_seconds set default 0,
    alter column resume_time_seconds set default 0,
    alter column progress_version set default 0;

update public.watch_history
set
    movie_name = coalesce(nullif(movie_name, ''), movie_slug),
    episode_key = coalesce(nullif(episode_key, ''), nullif(episode_slug, ''), episode_name),
    current_time_seconds = coalesce(current_time_seconds, 0),
    resume_time_seconds = coalesce(resume_time_seconds, current_time_seconds, 0),
    duration_seconds = coalesce(duration_seconds, 0),
    progress_version = coalesce(progress_version, 0),
    last_checkpoint_at = coalesce(last_checkpoint_at, updated_at, created_at, now());

with ranked as (
    select
        id,
        row_number() over (
            partition by user_id, movie_slug, episode_key
            order by
                greatest(
                    coalesce(resume_time_seconds, 0),
                    coalesce(current_time_seconds, 0)
                ) desc,
                coalesce(last_checkpoint_at, updated_at, created_at) desc,
                id desc
        ) as row_rank
    from public.watch_history
)
delete from public.watch_history as target
using ranked
where target.id = ranked.id
  and ranked.row_rank > 1;

alter table public.watch_history
    alter column movie_name set not null,
    alter column episode_name set not null,
    alter column episode_key set not null,
    alter column current_time_seconds set not null,
    alter column duration_seconds set not null,
    alter column resume_time_seconds set not null,
    alter column progress_version set not null,
    alter column created_at set not null,
    alter column updated_at set not null;

alter table public.watch_history
    drop constraint if exists watch_history_user_id_movie_slug_episode_name_key;

drop index if exists public.idx_watch_history_user_movie_episode_key_unique;

create unique index idx_watch_history_user_movie_episode_key_unique
    on public.watch_history (user_id, movie_slug, episode_key);

create index if not exists idx_watch_history_user_updated
    on public.watch_history (user_id, updated_at desc);

create index if not exists idx_watch_history_user_movie_episode_slug
    on public.watch_history (user_id, movie_slug, episode_slug);

create index if not exists idx_watch_history_user_last_checkpoint
    on public.watch_history (user_id, last_checkpoint_at desc);

create index if not exists idx_watch_history_session
    on public.watch_history (session_id);

create index if not exists idx_watch_history_device_name
    on public.watch_history (device_name);

create index if not exists idx_watch_history_quality_watched
    on public.watch_history (quality_watched);

alter table public.watch_history enable row level security;

drop policy if exists watch_history_select_own on public.watch_history;
create policy watch_history_select_own on public.watch_history
for select using (auth.uid() = user_id);

drop policy if exists watch_history_insert_own on public.watch_history;
create policy watch_history_insert_own on public.watch_history
for insert with check (auth.uid() = user_id);

drop policy if exists watch_history_update_own on public.watch_history;
create policy watch_history_update_own on public.watch_history
for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists watch_history_delete_own on public.watch_history;
create policy watch_history_delete_own on public.watch_history
for delete using (auth.uid() = user_id);

alter table public.watch_history replica identity full;

do $$
begin
    if exists (
        select 1
        from pg_publication
        where pubname = 'supabase_realtime'
    ) and not exists (
        select 1
        from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = 'watch_history'
    ) then
        execute 'alter publication supabase_realtime add table public.watch_history';
    end if;
end $$;

do $$
declare
    missing_columns text;
begin
    select string_agg(expected.column_name, ', ' order by expected.column_name)
    into missing_columns
    from (
        values
            ('completed_at'),
            ('current_episode'),
            ('current_time_seconds'),
            ('device_id'),
            ('device_name'),
            ('duration_seconds'),
            ('embed_url'),
            ('episode_current'),
            ('episode_key'),
            ('episode_name'),
            ('episode_slug'),
            ('last_checkpoint_at'),
            ('m3u8_url'),
            ('media_url'),
            ('movie_name'),
            ('movie_slug'),
            ('mpegts_url'),
            ('origin_name'),
            ('poster_url'),
            ('progress_source'),
            ('progress_version'),
            ('quality_watched'),
            ('resume_time_seconds'),
            ('session_id'),
            ('subtitle_lang_used'),
            ('thumb_url'),
            ('updated_at'),
            ('user_id'),
            ('year')
    ) as expected(column_name)
    left join information_schema.columns as actual
      on actual.table_schema = 'public'
     and actual.table_name = 'watch_history'
     and actual.column_name = expected.column_name
    where actual.column_name is null;

    if missing_columns is not null then
        raise exception 'watch_history schema contract is missing columns: %', missing_columns;
    end if;

    if exists (
        select 1
        from information_schema.table_constraints
        where table_schema = 'public'
          and table_name = 'watch_history'
          and constraint_name = 'watch_history_user_id_movie_slug_episode_name_key'
    ) then
        raise exception 'watch_history still has legacy unique constraint on user_id,movie_slug,episode_name';
    end if;

    if not exists (
        select 1
        from pg_indexes
        where schemaname = 'public'
          and tablename = 'watch_history'
          and indexname = 'idx_watch_history_user_movie_episode_key_unique'
          and indexdef ilike '%unique index%'
          and indexdef ilike '%(user_id, movie_slug, episode_key)%'
    ) then
        raise exception 'watch_history is missing unique index on user_id,movie_slug,episode_key';
    end if;
end $$;
