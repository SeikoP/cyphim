import type { PlayerServer } from "../../domain/media/playback-sources";
import { hasMatchingTitle, pickSameMovie, type ProviderMovieIdentity } from "../../domain/media/provider-movie-match";
import { alignSupplementalServers } from "../../domain/media/supplemental-servers";
import type { MovieDetail } from "../../types/movie";
import { getNguoncMovieDetail, searchNguoncMovies } from "./nguonc-client";

// Nhãn hiển thị cạnh tên server lấy từ nguồn phụ.
export const SUPPLEMENTAL_SOURCE_LABEL = "Nguồn 2";
const MAX_DETAIL_LOOKUPS = 3;
const cache = new Map<string, Promise<PlayerServer[]>>();

function toIdentity(detail: MovieDetail): ProviderMovieIdentity {
  const movie = detail.movie;
  return {
    name: movie.name,
    originName: movie.origin_name || movie.original_name,
    year: movie.year,
    totalEpisodes: Number(movie.total_episodes) || undefined,
  };
}

async function findNguoncServers(identity: ProviderMovieIdentity): Promise<PlayerServer[]> {
  const keyword = identity.originName || identity.name;
  if (!keyword) return [];
  const candidates = (await searchNguoncMovies(keyword)).filter((item) => hasMatchingTitle(identity, item));
  const details = await Promise.all(
    candidates.slice(0, MAX_DETAIL_LOOKUPS).map((item) => getNguoncMovieDetail(item.slug).catch(() => null)),
  );
  const match = pickSameMovie(identity, details.filter((item) => item !== null));
  return match?.servers ?? [];
}

// Server dự phòng từ nguồn phụ cho một phim PhimAPI. Không bao giờ ném lỗi: nguồn phụ hỏng thì trả rỗng.
export function loadSupplementalServers(movieSlug: string, detail: MovieDetail, primaryServers: PlayerServer[]): Promise<PlayerServer[]> {
  const cached = cache.get(movieSlug);
  if (cached) return cached;
  const request = findNguoncServers(toIdentity(detail))
    .then((servers) => alignSupplementalServers(primaryServers, servers, SUPPLEMENTAL_SOURCE_LABEL))
    .catch(() => {
      cache.delete(movieSlug);
      return [] as PlayerServer[];
    });
  cache.set(movieSlug, request);
  return request;
}

export function clearSupplementalSourceCache(): void {
  cache.clear();
}
