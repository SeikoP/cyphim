alter table public.user_settings
    add column if not exists app_tone text not null default 'ember';

do $$
begin
    if not exists (
        select 1
        from pg_constraint
        where conname = 'user_settings_app_tone_check'
    ) then
        alter table public.user_settings
            add constraint user_settings_app_tone_check
            check (app_tone in ('ember', 'gold', 'ocean', 'jade'));
    end if;
end $$;
