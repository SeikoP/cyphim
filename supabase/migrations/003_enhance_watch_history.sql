-- Phase 1.2: Enhanced watch history metadata

alter table public.watch_history
add column if not exists subtitle_lang_used text,
add column if not exists quality_watched text,
add column if not exists device_name text;

-- Optional index for analytics queries by device/quality
create index if not exists idx_watch_history_device_name on public.watch_history (device_name);

create index if not exists idx_watch_history_quality_watched on public.watch_history (quality_watched);