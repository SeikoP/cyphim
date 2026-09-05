export interface Env {
  TMDB_TOKEN: string;
  TMDB_RATE_LIMITER?: RateLimitBinding;
  SCHEDULE_RATE_LIMITER?: RateLimitBinding;
}

interface RateLimitBinding {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

const TMDB_ORIGIN = "https://api.themoviedb.org";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};
const scheduleCacheHeaders = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
  Pragma: "no-cache",
  Expires: "0",
};

interface TmdbEpisode {
  episode_number?: number;
  season_number?: number;
  air_date?: string;
}

interface TmdbTvDetails {
  id?: number;
  name?: string;
  next_episode_to_air?: TmdbEpisode | null;
  last_episode_to_air?: TmdbEpisode | null;
}

function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  Object.entries(corsHeaders).forEach(([name, value]) => headers.set(name, value));
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function normalizeEpisode(episode?: TmdbEpisode | null) {
  if (!episode?.air_date || !episode.episode_number || !episode.season_number) return null;
  return {
    episodeNumber: episode.episode_number,
    seasonNumber: episode.season_number,
    airDate: episode.air_date,
  };
}

async function getSchedule(requestUrl: URL, env: Env): Promise<Response> {
  const ids = Array.from(new Set(
    (requestUrl.searchParams.get("ids") || "")
      .split(",")
      .map((id) => Number(id))
      .filter((id) => Number.isSafeInteger(id) && id > 0),
  )).slice(0, 20);
  if (ids.length === 0) {
    return withCors(new Response("At least one TMDB TV id is required", { status: 400 }));
  }

  const language = /^[a-z]{2}-[A-Z]{2}$/.test(requestUrl.searchParams.get("language") || "")
    ? requestUrl.searchParams.get("language")!
    : "vi-VN";
  const results = await Promise.all(ids.map(async (id) => {
    const upstream = await fetch(`${TMDB_ORIGIN}/3/tv/${id}?language=${language}`, {
      headers: { Accept: "application/json", Authorization: `Bearer ${env.TMDB_TOKEN}` },
    });
    if (!upstream.ok) return null;
    const details = await upstream.json<TmdbTvDetails>();
    if (details.id !== id || !details.name) return null;
    return {
      id: details.id,
      name: details.name,
      nextEpisode: normalizeEpisode(details.next_episode_to_air),
      lastEpisode: normalizeEpisode(details.last_episode_to_air),
    };
  }));

  return withCors(Response.json({ results: results.filter(Boolean) }, { headers: scheduleCacheHeaders }));
}

async function enforceRateLimit(
  request: Request,
  limiter: RateLimitBinding | undefined,
  scope: string,
): Promise<Response | null> {
  if (!limiter) {
    return withCors(new Response("TMDB proxy rate limiter is not configured", { status: 503 }));
  }
  const clientIp = request.headers.get("CF-Connecting-IP") || "unknown";
  const { success } = await limiter.limit({ key: `${scope}:${clientIp}` });
  if (success) return null;
  return withCors(new Response("Too Many Requests", {
    status: 429,
    headers: { "Retry-After": "60" },
  }));
}

const worker = {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }
    if (request.method !== "GET") {
      return withCors(new Response("Method Not Allowed", { status: 405 }));
    }

    const requestUrl = new URL(request.url);
    try {
      const isSchedule = requestUrl.pathname === "/schedule";
      const isTmdbPath = requestUrl.pathname.startsWith("/3/");
      if (!isSchedule && !isTmdbPath) {
        return withCors(new Response("TMDB v3 path required", { status: 400 }));
      }

      const rateLimitResponse = await enforceRateLimit(
        request,
        isSchedule ? env.SCHEDULE_RATE_LIMITER : env.TMDB_RATE_LIMITER,
        isSchedule ? "schedule" : "tmdb",
      );
      if (rateLimitResponse) return rateLimitResponse;
      if (!env.TMDB_TOKEN) {
        return withCors(new Response("TMDB proxy is not configured", { status: 500 }));
      }

      if (isSchedule) {
        return await getSchedule(requestUrl, env);
      }
      const upstream = await fetch(`${TMDB_ORIGIN}${requestUrl.pathname}${requestUrl.search}`, {
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${env.TMDB_TOKEN}`,
        },
      });
      return withCors(upstream);
    } catch {
      return withCors(new Response("TMDB upstream unavailable", { status: 502 }));
    }
  },
};

export default worker;
