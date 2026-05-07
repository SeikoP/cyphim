alter table public.watch_history
    add column if not exists episode_key text,
    add column if not exists device_id text,
    add column if not exists session_id text,
    add column if not exists progress_version bigint not null default 0,
    add column if not exists last_checkpoint_at timestamptz,
    add column if not exists completed_at timestamptz;

update public.watch_history
set
    episode_key = coalesce(nullif(episode_slug, ''), episode_name),
    last_checkpoint_at = coalesce(last_checkpoint_at, updated_at)
where episode_key is null
   or episode_key = ''
   or last_checkpoint_at is null;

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
    alter column episode_key set not null;

alter table public.watch_history
    drop constraint if exists watch_history_user_id_movie_slug_episode_name_key;

drop index if exists public.idx_watch_history_user_movie_episode_key_unique;

create unique index if not exists idx_watch_history_user_movie_episode_key_unique
    on public.watch_history (user_id, movie_slug, episode_key);

create index if not exists idx_watch_history_user_last_checkpoint
    on public.watch_history (user_id, last_checkpoint_at desc);

create index if not exists idx_watch_history_session
    on public.watch_history (session_id);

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
