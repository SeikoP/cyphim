alter table public.user_settings
    add column if not exists resume_behavior text not null default 'auto',
    add column if not exists autoplay_countdown_seconds integer not null default 15 check (autoplay_countdown_seconds in (5, 10, 15)),
    add column if not exists home_spotlight_source text not null default 'continue',
    add column if not exists home_preview_density text not null default 'comfortable',
    add column if not exists catalog_default_list_type text not null default 'phim-moi-cap-nhat',
    add column if not exists catalog_default_sort_field text not null default 'modified.time',
    add column if not exists catalog_default_sort_type text not null default 'desc',
    add column if not exists catalog_default_country text not null default '',
    add column if not exists catalog_default_category text not null default '';

do $$
begin
    if not exists (
        select 1
        from pg_constraint
        where conname = 'user_settings_resume_behavior_check'
    ) then
        alter table public.user_settings
            add constraint user_settings_resume_behavior_check
            check (resume_behavior in ('auto', 'restart'));
    end if;

    if not exists (
        select 1
        from pg_constraint
        where conname = 'user_settings_home_spotlight_source_check'
    ) then
        alter table public.user_settings
            add constraint user_settings_home_spotlight_source_check
            check (home_spotlight_source in ('continue', 'favorites'));
    end if;

    if not exists (
        select 1
        from pg_constraint
        where conname = 'user_settings_home_preview_density_check'
    ) then
        alter table public.user_settings
            add constraint user_settings_home_preview_density_check
            check (home_preview_density in ('compact', 'comfortable'));
    end if;

    if not exists (
        select 1
        from pg_constraint
        where conname = 'user_settings_catalog_default_list_type_check'
    ) then
        alter table public.user_settings
            add constraint user_settings_catalog_default_list_type_check
            check (catalog_default_list_type in ('phim-moi-cap-nhat', 'phim-bo', 'phim-le', 'hoat-hinh', 'tv-shows', 'subteam'));
    end if;

    if not exists (
        select 1
        from pg_constraint
        where conname = 'user_settings_catalog_default_sort_field_check'
    ) then
        alter table public.user_settings
            add constraint user_settings_catalog_default_sort_field_check
            check (catalog_default_sort_field in ('modified.time', '_id', 'year'));
    end if;

    if not exists (
        select 1
        from pg_constraint
        where conname = 'user_settings_catalog_default_sort_type_check'
    ) then
        alter table public.user_settings
            add constraint user_settings_catalog_default_sort_type_check
            check (catalog_default_sort_type in ('asc', 'desc'));
    end if;
end $$;
