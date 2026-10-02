import { readRuntimeCache, writeRuntimeCache } from "../../runtime/cache/runtime-cache";
import type { Movie } from "../../types/movie";
import { calculateWordMatchPercentage, matchAbbreviation, normalizeText, VIETNAMESE_SYNONYMS } from "../fuzzySearch";
import { decodeUnicode } from "../text";
import { requestTmdb as tmdbRequest } from "../tmdb-client";
import { getMovieDetail, getMovieDetailByTmdb } from "./detail";
import { searchMoviePage } from "./catalog";
import { requestPhimApi } from "./http";
import { parsePhimApiList } from "./parsers";

interface TmdbMovie {
  id: number;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  poster_path: string | null;
  backdrop_path: string | null;
  overview: string;
  vote_average: number;
  vote_count: number;
  media_type: "movie" | "tv";
  popularity: number;
  release_date?: string;
  first_air_date?: string;
}

interface TmdbPersonSearchResult {
  id: number;
  name: string;
  original_name?: string;
  known_for_department?: string;
  popularity?: number;
  known_for?: TmdbMovie[];
}

interface TmdbPersonDetails {
  id?: number;
  name?: string;
  original_name?: string;
  also_known_as?: string[];
  known_for_department?: string;
  popularity?: number;
}

interface TmdbPersonCredit extends Omit<TmdbMovie, "media_type"> {
  media_type?: "movie" | "tv";
  character?: string;
  job?: string;
  department?: string;
}

interface PersonCreditTitleRef {
  title: string;
  alternateTitle?: string;
  year?: number;
  tmdbId?: number;
  tmdbType?: "movie" | "tv";
}

export interface SearchMoviesOptions {
  mode?: "auto" | "actor";
  personId?: number;
}

const ACTOR_SEARCH_CACHE_PREFIX = "phimapi_actor_search_v2_";
const ACTOR_SEARCH_CACHE_TTL = 6 * 60 * 60 * 1000;

function actorSearchCacheKey(keyword: string, personId?: number): string {
  const normalized = normalizeText(keyword).replace(/\s+/g, " ").trim();
  return `${ACTOR_SEARCH_CACHE_PREFIX}${personId ? `id:${personId}:` : ""}${normalized}`;
}

export async function searchMovies(keyword: string, options: SearchMoviesOptions = {}): Promise<Movie[]> {
  const trimmed = keyword.trim();
  if (!trimmed) return [];

  const actorOnly = options.mode === "actor";
  const directResults = actorOnly
    ? []
    : await searchPhimApiByVariants(trimmed, generateSearchVariants(trimmed));

  // Prefer an exact/convincing movie-title hit over speculative person lookup.
  // Explicit actor mode still forces the person-credit flow.
  const shouldTryActor = actorOnly || (
    isLikelyPersonQuery(trimmed)
    && !directResults.some((movie) => isMovieTitleMatch(movie, trimmed))
  );
  const actorResults = shouldTryActor ? await searchActorRelatedMovies(trimmed, actorOnly, options.personId) : [];

  if (actorOnly) return rankSearchResults(mergeSearchResults(actorResults), trimmed);

  const results = actorResults.length > 0
    ? [...actorResults, ...directResults.filter((movie) => isMovieTitleMatch(movie, trimmed))]
    : directResults;
  return rankSearchResults(mergeSearchResults(results), trimmed);
}

async function searchPhimApiByVariants(keyword: string, variants: string[]): Promise<Movie[]> {
  const allResults: Movie[] = [];
  const seen = new Set<string>();

  for (const variant of variants) {
    if (!variant || variant.length < 2) continue;

    try {
      const variantResults = (await searchMoviePage(variant, 1, { limit: 64 })).items ?? [];

      for (const movie of variantResults) {
        if (movie?.slug && !seen.has(movie.slug)) {
          seen.add(movie.slug);
          allResults.push(movie);
        }
      }

      // Nếu đã có đủ kết quả (>= 15), dừng lại
      if (allResults.length >= 15) break;
    } catch {
      // Bỏ qua lỗi của biến thể hiện tại để không chặn UX
    }
  }

  return rankSearchResults(allResults, keyword);
}

function mergeSearchResults(movies: Movie[]): Movie[] {
  const merged: Movie[] = [];
  const seen = new Map<string, number>();
  for (const movie of movies) {
    const tmdbId = movie.tmdb?.id ? String(movie.tmdb.id) : "";
    const season = movie.tmdb?.season;
    const key = tmdbId
      ? `tmdb:${tmdbId}${season !== undefined ? `:season:${season}` : ""}`
      : movie.slug || movie._id || `${movie.name}-${movie.origin_name}`;
    if (!key) continue;
    const existingIndex = seen.get(key);
    if (existingIndex !== undefined) {
      const existing = merged[existingIndex];
      if (movie.searchMatchKind === "actor" && existing.searchMatchKind !== "actor") {
        merged[existingIndex] = { ...existing, searchMatchKind: "actor", searchMatchedPerson: movie.searchMatchedPerson };
      }
      continue;
    }
    seen.set(key, merged.length);
    merged.push(movie);
  }
  return merged;
}

export function isLikelyPersonQuery(keyword: string): boolean {
  const words = keyword.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2 || words.length > 5) return false;
  const normalized = normalizeText(keyword);
  const titleWords = ["phim", "tap", "season", "movie", "series", "anime", "hoat hinh"];
  return !titleWords.some((word) => normalized.includes(word));
}

function getTmdbCreditTitle(credit: TmdbMovie | TmdbPersonCredit): string {
  return credit.title || credit.name || credit.original_title || credit.original_name || "";
}

function getTmdbCreditOriginalTitle(credit: TmdbMovie | TmdbPersonCredit): string {
  return credit.original_title || credit.original_name || credit.title || credit.name || "";
}

function getTmdbCreditYear(credit: TmdbMovie | TmdbPersonCredit): number | undefined {
  const value = credit.release_date || credit.first_air_date || "";
  const year = value.match(/\b(19|20)\d{2}\b/)?.[0];
  return year ? Number(year) : undefined;
}

function isSearchablePersonCredit(credit: TmdbPersonCredit): boolean {
  const role = normalizeText(credit.character || "");
  if (/\b(self|himself|herself|themselves|guest|host)\b/.test(role)) return false;
  return credit.media_type === "movie" || Boolean(role);
}

// TODO: move actor enrichment into its own service when this hotfix is no longer urgent.
function selectPersonCredits(credits: TmdbPersonCredit[]): TmdbPersonCredit[] {
  const key = (credit: TmdbPersonCredit) => `${credit.media_type ?? "title"}-${credit.id}`;
  const popular = [...credits].sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0)).slice(0, 16);
  const oldest = [...credits].sort((a, b) => (getTmdbCreditYear(a) ?? 9999) - (getTmdbCreditYear(b) ?? 9999)).slice(0, 8);
  // ponytail: cap provider fan-out; raise only if measured actor coverage requires it.
  return Array.from(new Map([...popular, ...oldest].map((credit) => [key(credit), credit])).values()).slice(0, 24);
}

function pickPersonCreditTitleRefs(input: {
  person: TmdbPersonSearchResult;
  credits: TmdbPersonCredit[];
}): PersonCreditTitleRef[] {
  const credits = selectPersonCredits([
    ...(input.person.known_for ?? []),
    ...input.credits.filter(isSearchablePersonCredit),
  ].filter((credit) => credit.media_type === "movie" || credit.media_type === "tv" || !credit.media_type));

  const refs: PersonCreditTitleRef[] = [];
  const seen = new Set<string>();
  for (const credit of credits) {
    const title = getTmdbCreditTitle(credit).trim();
    if (title.length < 2) continue;
    const originalTitle = getTmdbCreditOriginalTitle(credit).trim();
    const alternateTitle = normalizeText(originalTitle) !== normalizeText(title) ? originalTitle : undefined;
    const year = getTmdbCreditYear(credit);
    const key = credit.id ? `${credit.media_type ?? "title"}-${credit.id}` : `${normalizeText(title)}-${year ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    refs.push({ title, alternateTitle, year, tmdbId: credit.id, tmdbType: credit.media_type });
  }
  return refs;
}

function getPersonAliases(keyword: string, person: TmdbPersonSearchResult, details?: TmdbPersonDetails): string[] {
  return Array.from(new Set([
    keyword,
    person.name,
    person.original_name,
    ...(details?.also_known_as ?? []),
  ]
    .map((value) => decodeUnicode(value || "").trim())
    .filter((value) => value.length >= 2)));
}

function personCandidateScore(person: TmdbPersonSearchResult, keyword: string): number {
  const target = normalizeText(decodeUnicode(keyword)).replace(/\s+/g, " ").trim();
  const names = [person.name, person.original_name]
    .map((value) => normalizeText(decodeUnicode(value || "")).replace(/\s+/g, " ").trim())
    .filter(Boolean);

  let score = person.known_for_department === "Acting" ? 200 : 0;
  if ((person.known_for ?? []).length > 0) score += 50;
  score += Math.min(100, Math.max(0, person.popularity ?? 0));

  for (const name of names) {
    if (name === target) score += 10_000;
    else if (name.startsWith(target) || target.startsWith(name)) score += 2_000;
    else {
      const targetTokens = target.split(" ").filter(Boolean);
      const nameTokens = new Set(name.split(" ").filter(Boolean));
      const matchedTokens = targetTokens.filter((token) => nameTokens.has(token)).length;
      if (targetTokens.length > 0) score += Math.round((matchedTokens / targetTokens.length) * 1_000);
    }
  }

  return score;
}

function selectBestPersonCandidate(people: TmdbPersonSearchResult[], keyword: string): TmdbPersonSearchResult | undefined {
  const unique = Array.from(new Map(people.map((person) => [person.id, person])).values());
  return unique
    .filter((item) => item.known_for_department === "Acting" || (item.known_for ?? []).length > 0)
    .sort((left, right) => {
      const scoreDelta = personCandidateScore(right, keyword) - personCandidateScore(left, keyword);
      return scoreDelta || (right.popularity ?? 0) - (left.popularity ?? 0);
    })[0];
}

function isMovieTitleMatch(movie: Movie, creditTitle: string): boolean {
  const target = normalizeText(decodeUnicode(creditTitle)).trim();
  if (target.length < 2) return false;

  const values = [
    movie.name,
    movie.origin_name,
    movie.original_name,
  ]
    .map((value) => normalizeText(decodeUnicode(value || "")).trim())
    .filter((value) => value.length >= 2);

  return values.some((value) => value === target || value.includes(target) || target.includes(value));
}

function isMovieCreditMatch(movie: Movie, credit: PersonCreditTitleRef): boolean {
  if (credit.tmdbId && movie.tmdb?.id && String(movie.tmdb.id) === String(credit.tmdbId)) return true;
  if (!isMovieTitleMatch(movie, credit.title)) return false;
  if (!credit.year || !movie.year) return true;
  return Math.abs(movie.year - credit.year) <= 1;
}

async function searchMovieCredit(credit: PersonCreditTitleRef): Promise<Movie[]> {
  if (credit.tmdbId && credit.tmdbType) {
    const exact = await getMovieDetailByTmdb(credit.tmdbType, credit.tmdbId);
    if (exact?.movie) return [exact.movie];
  }
  const titles = [credit.title, credit.alternateTitle].filter((title): title is string => Boolean(title));
  for (const title of titles) {
    const path = `/v1/api/tim-kiem?keyword=${encodeURIComponent(title)}&page=1`;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const payload = await requestPhimApi<Record<string, unknown>>(path);
        const matches = (parsePhimApiList(payload, 1).items ?? []).filter((movie) => isMovieCreditMatch(movie, credit));
        if (matches.length > 0) return matches;
        break;
      } catch {
        if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 120));
      }
    }
  }
  return [];
}

async function mapInBatches<T, R>(items: T[], batchSize: number, mapper: (item: T) => Promise<R>): Promise<R[]> {
  const values: R[] = [];
  for (let index = 0; index < items.length; index += batchSize) {
    const settled = await Promise.allSettled(items.slice(index, index + batchSize).map(mapper));
    values.push(...settled.flatMap((result) => result.status === "fulfilled" ? [result.value] : []));
  }
  return values;
}

function hasPersonTag(movie: Movie, aliases: string[]): boolean {
  const normalizedAliases = aliases.map((alias) => normalizeText(alias)).filter((alias) => alias.length >= 2);
  const people = [
    ...(Array.isArray(movie.actor) ? movie.actor : []),
    ...(Array.isArray(movie.casts) ? movie.casts : []),
    ...(Array.isArray(movie.director) ? movie.director : typeof movie.director === "string" ? [movie.director] : []),
  ].map((value) => normalizeText(decodeUnicode(value || "")));

  return people.some((personName) => normalizedAliases.some((alias) => personName === alias));
}

async function getPhimApiMovieDetailMovie(slug: string): Promise<Movie | null> {
  try {
    const detail = await getMovieDetail(slug);
    return detail.movie;
  } catch {
    return null;
  }
}

async function searchActorTaggedMovies(aliases: string[]): Promise<Movie[]> {
  const aliasResults = await Promise.allSettled(
    aliases.slice(0, 2).map(async (alias) => {
      return searchPhimApiByVariants(alias, generateSearchVariants(alias).slice(0, 2));
    })
  );
  const candidates = mergeSearchResults(aliasResults.flatMap((result) => result.status === "fulfilled" ? result.value : []));
  const detailResults = await Promise.allSettled(
    candidates.slice(0, 8).map(async (candidate) => {
      const detailMovie = await getPhimApiMovieDetailMovie(candidate.slug);
      if (!detailMovie || !hasPersonTag(detailMovie, aliases)) return null;
      return { ...candidate, ...detailMovie };
    })
  );

  return detailResults
    .flatMap((result) => result.status === "fulfilled" && result.value ? [result.value] : []);
}

async function searchActorRelatedMovies(keyword: string, force = false, personId?: number): Promise<Movie[]> {
  if (!force && !personId && !isLikelyPersonQuery(keyword)) return [];

  const cacheKey = actorSearchCacheKey(keyword, personId);
  const cached = readRuntimeCache<Movie[]>(cacheKey, ACTOR_SEARCH_CACHE_TTL);
  if (cached?.length) return cached;

  try {
    let person: TmdbPersonSearchResult | undefined;
    let detailsResult: TmdbPersonDetails | undefined;

    if (personId) {
      detailsResult = await tmdbRequest<TmdbPersonDetails>(`/person/${personId}?language=en-US`).catch(() => undefined);
      person = {
        id: personId,
        name: detailsResult?.name || keyword,
        original_name: detailsResult?.original_name,
        known_for_department: detailsResult?.known_for_department || "Acting",
        popularity: detailsResult?.popularity,
      };
    } else {
      const personQueries = Array.from(new Set([keyword, normalizeText(keyword)]))
        .map((query) => query.trim())
        .filter((query) => query.length >= 2);
      const personPayloads = await Promise.allSettled(
        personQueries.flatMap((query) => ["vi-VN", "en-US"].map((language) => {
          const params = new URLSearchParams({
            query,
            language,
            include_adult: "false",
            page: "1",
          });
          return tmdbRequest<{ results: TmdbPersonSearchResult[] }>(`/search/person?${params.toString()}`);
        }))
      );
      const people = personPayloads.flatMap((result) => result.status === "fulfilled" ? result.value.results ?? [] : []);
      person = selectBestPersonCandidate(people, keyword);
      if (person) {
        detailsResult = await tmdbRequest<TmdbPersonDetails>(`/person/${person.id}?language=en-US`).catch(() => undefined);
      }
    }

    if (!person) return [];

    const creditsPayload = await tmdbRequest<{ cast?: TmdbPersonCredit[]; crew?: TmdbPersonCredit[] }>(
      `/person/${person.id}/combined_credits?language=vi-VN`
    );
    const aliases = getPersonAliases(keyword, person, detailsResult);
    const titleRefs = pickPersonCreditTitleRefs({
      person,
      credits: creditsPayload.cast ?? [],
    });

    const [titleResults, taggedMovies] = await Promise.all([
      mapInBatches(titleRefs, 8, searchMovieCredit),
      searchActorTaggedMovies(aliases),
    ]);
    const canonicalPersonName = detailsResult?.name || person.name || keyword;
    const results = mergeSearchResults([
      ...taggedMovies,
      ...titleResults.flat(),
    ])
      .map((movie) => ({
        ...movie,
        searchMatchKind: "actor" as const,
        searchMatchedPerson: canonicalPersonName,
        actor: Array.from(new Set([
          ...(Array.isArray(movie.actor) ? movie.actor : []),
          canonicalPersonName,
          ...aliases,
        ])),
      }));

    if (results.length > 0) writeRuntimeCache(cacheKey, results);
    return results;
  } catch {
    return [];
  }
}

function generateSearchVariants(keyword: string): string[] {
  const variants: string[] = [];
  const normalized = normalizeText(keyword);
  const words = keyword.trim().split(/\s+/).filter(Boolean);

  variants.push(keyword);

  if (normalized !== keyword.toLowerCase() && normalized.length >= 2) {
    variants.push(normalized);
  }

  if (words.length >= 2) {
    const normalizedLower = normalized.toLowerCase();
    for (const [viet, engs] of Object.entries(VIETNAMESE_SYNONYMS)) {
      if (normalizedLower.includes(viet)) {
        const eng = engs[0];
        if (eng) {
          const replaced = normalizedLower.replace(viet, eng);
          if (replaced !== normalizedLower && replaced.length >= 3) {
            variants.push(replaced);
          }
        }
        break;
      }
    }
  }

  if (words.length >= 3) {
    const longestWord = words.reduce((a, b) => a.length > b.length ? a : b);
    if (longestWord.length >= 4) {
      variants.push(longestWord);
    }
  }

  if (words.length >= 3) {
    const stopWords = ["phim", "tap", "full", "vietsub", "thuyet", "minh", "bo", "le"];
    const filtered = words.filter(w => !stopWords.includes(normalizeText(w).toLowerCase()));
    if (filtered.length > 0 && filtered.length < words.length && filtered.length >= 2) {
      variants.push(filtered.join(" "));
    }
  }

  const unique = [...new Set(variants)]
    .map(v => v.trim())
    .filter(v => v.length >= 2);

  return unique.slice(0, 5);
}

export function rankSearchResults(movies: Movie[], keyword: string): Movie[] {
  const kw = normalizeText(keyword);
  const kwParts = kw.split(/\s+/).filter(Boolean);

  function score(m: Movie): number {
    const title = normalizeText(decodeUnicode(m.name || ""));
    const origin = normalizeText(decodeUnicode(m.origin_name || m.original_name || ""));
    const actorArray = Array.isArray(m.actor) ? m.actor : (m.actor ? [m.actor] : []);
    const directorArray = Array.isArray(m.director) ? m.director : (m.director ? [m.director] : []);
    const actor = normalizeText(actorArray.join(" "));
    const director = normalizeText(directorArray.join(" "));
    let s = 0;

    if (title === kw) s += 100;
    else if (title.startsWith(kw)) s += 70;
    else if (title.includes(kw)) s += 40;
    else {
      const matchPercent = calculateWordMatchPercentage(keyword, m.name || "");
      if (matchPercent > 0) {
        s += matchPercent * 35;
      }
    }

    if (origin === kw) s += 80;
    else if (origin.startsWith(kw)) s += 55;
    else if (origin.includes(kw)) s += 30;
    else {
      const matchPercent = calculateWordMatchPercentage(keyword, m.origin_name || m.original_name || "");
      if (matchPercent > 0) {
        s += matchPercent * 25;
      }
    }

    for (const part of kwParts) {
      if (title.includes(part)) s += 15;
      if (origin.includes(part)) s += 10;
      if (actor.includes(part)) s += 12;
      if (director.includes(part)) s += 12;
    }

    if (matchAbbreviation(keyword, title) || matchAbbreviation(keyword, origin)) {
      s += 90;
    }

    if (m.year) s += Math.min((m.year - 2000) * 0.5, 15);

    return s;
  }

  return [...movies].sort((a, b) => score(b) - score(a));
}
