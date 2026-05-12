create or replace function public.get_shared_favorites(p_limit integer default 20)
returns table (
    movie_slug text,
    movie_name text,
    origin_name text,
    poster_url text,
    thumb_url text,
    current_episode text,
    episode_current text,
    favorite_count bigint,
    latest_favorited_at timestamptz
)
language sql
security definer
set search_path = public
as $$
    with limited_input as (
        select greatest(1, least(coalesce(p_limit, 20), 50)) as limit_value
    ),
    active_favorites as (
        select *
        from public.favorites
        where deleted_at is null
    ),
    favorite_stats as (
        select
            active_favorites.movie_slug,
            count(*)::bigint as favorite_count,
            max(coalesce(active_favorites.updated_at, active_favorites.created_at)) as latest_favorited_at
        from active_favorites
        group by active_favorites.movie_slug
    ),
    latest_metadata as (
        select distinct on (active_favorites.movie_slug)
            active_favorites.movie_slug,
            active_favorites.movie_name,
            active_favorites.origin_name,
            active_favorites.poster_url,
            active_favorites.thumb_url,
            active_favorites.current_episode,
            active_favorites.episode_current
        from active_favorites
        order by active_favorites.movie_slug, coalesce(active_favorites.updated_at, active_favorites.created_at) desc, active_favorites.id desc
    )
    select
        favorite_stats.movie_slug,
        latest_metadata.movie_name,
        latest_metadata.origin_name,
        latest_metadata.poster_url,
        latest_metadata.thumb_url,
        latest_metadata.current_episode,
        latest_metadata.episode_current,
        favorite_stats.favorite_count,
        favorite_stats.latest_favorited_at
    from favorite_stats
    join latest_metadata on latest_metadata.movie_slug = favorite_stats.movie_slug
    order by favorite_stats.favorite_count desc, favorite_stats.latest_favorited_at desc
    limit (select limit_value from limited_input);
$$;

revoke all on function public.get_shared_favorites(integer) from public;
grant execute on function public.get_shared_favorites(integer) to anon, authenticated;
