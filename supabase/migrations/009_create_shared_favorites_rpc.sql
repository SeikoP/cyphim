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
    favorite_stats as (
        select
            favorites.movie_slug,
            count(*)::bigint as favorite_count,
            max(coalesce(favorites.updated_at, favorites.created_at)) as latest_favorited_at
        from public.favorites as favorites
        group by favorites.movie_slug
    ),
    latest_metadata as (
        select distinct on (favorites.movie_slug)
            favorites.movie_slug,
            favorites.movie_name,
            favorites.origin_name,
            favorites.poster_url,
            favorites.thumb_url,
            favorites.current_episode,
            favorites.episode_current
        from public.favorites as favorites
        order by favorites.movie_slug, coalesce(favorites.updated_at, favorites.created_at) desc, favorites.id desc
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
