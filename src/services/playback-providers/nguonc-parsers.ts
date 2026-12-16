import type { PlayerServer } from "../../domain/media/playback-sources";
import type { ProviderMovieIdentity } from "../../domain/media/provider-movie-match";
import type { EpisodeItem } from "../../types/movie";

export interface NguoncMovieSummary extends ProviderMovieIdentity {
  slug: string;
}

export interface NguoncMovieDetail extends NguoncMovieSummary {
  servers: PlayerServer[];
}

type RawRecord = Record<string, unknown>;

function asRecord(value: unknown): RawRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as RawRecord) : {};
}

function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";
}

function asPositiveInt(value: unknown): number | undefined {
  const parsed = Number.parseInt(asString(value), 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}

// NguonC để năm trong nhóm danh mục "Năm" thay vì trường year riêng.
function readYear(raw: RawRecord): number | undefined {
  const direct = asPositiveInt(raw.year);
  if (direct) return direct;
  for (const group of Object.values(asRecord(raw.category))) {
    const entry = asRecord(group);
    const groupName = asString(asRecord(entry.group).name).toLowerCase();
    if (!groupName.includes("năm")) continue;
    const list = Array.isArray(entry.list) ? entry.list : [];
    const year = asPositiveInt(asRecord(list[0]).name);
    if (year) return year;
  }
  return undefined;
}

// Nguồn bên thứ ba: chỉ nhận http(s), chặn javascript:/data: lọt vào iframe hoặc trình phát.
function asHttpUrl(value: unknown): string {
  const text = asString(value);
  return /^https?:\/\//i.test(text) ? text : "";
}

function toSummary(raw: RawRecord): NguoncMovieSummary | null {
  const slug = asString(raw.slug);
  const name = asString(raw.name);
  if (!slug || !name) return null;
  return {
    slug,
    name,
    originName: asString(raw.original_name || raw.origin_name) || undefined,
    year: readYear(raw),
    totalEpisodes: asPositiveInt(raw.total_episodes),
  };
}

export function parseNguoncSearch(payload: unknown): NguoncMovieSummary[] {
  const items = asRecord(payload).items;
  if (!Array.isArray(items)) return [];
  return items.map((item) => toSummary(asRecord(item))).filter((item): item is NguoncMovieSummary => item !== null);
}

function parseEpisode(raw: RawRecord): EpisodeItem | null {
  const name = asString(raw.name);
  const m3u8 = asHttpUrl(raw.m3u8 || raw.link_m3u8);
  const embed = asHttpUrl(raw.embed || raw.link_embed);
  if (!name || (!m3u8 && !embed)) return null;
  return { name, slug: asString(raw.slug) || undefined, link_m3u8: m3u8, link_embed: embed, source: "nguonc" };
}

export function parseNguoncDetail(payload: unknown): NguoncMovieDetail | null {
  const movie = asRecord(asRecord(payload).movie);
  const summary = toSummary(movie);
  if (!summary) return null;
  const rawServers = Array.isArray(movie.episodes) ? movie.episodes : [];
  const servers = rawServers
    .map((server, index) => {
      const record = asRecord(server);
      const rawItems = Array.isArray(record.items) ? record.items : Array.isArray(record.server_data) ? record.server_data : [];
      return {
        name: asString(record.server_name) || `Server ${index + 1}`,
        items: rawItems.map((item) => parseEpisode(asRecord(item))).filter((item): item is EpisodeItem => item !== null),
      };
    })
    .filter((server) => server.items.length > 0);
  return { ...summary, servers };
}
