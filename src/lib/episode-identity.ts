const SPECIAL_EPISODE_KEYS = ["trailer", "ova", "special", "sp", "full"] as const;

function normalizeIdentityText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function normalizeEpisodeKeyPart(value: string): string {
  const normalized = normalizeIdentityText(value);
  if (!normalized) return "";

  const numberedEpisode = normalized.match(/(?:^|-)tap-(\d+)(?:-(\d+))?(?:-(extra|ova|special|sp|trailer|full))?(?:-|$)/)
    || normalized.match(/(?:^|-)ep(?:isode)?-(\d+)(?:-(\d+))?(?:-(extra|ova|special|sp|trailer|full))?(?:-|$)/)
    || normalized.match(/^(\d+)(?:-(\d+))?(?:-(extra|ova|special|sp|trailer|full))?$/);
  if (numberedEpisode) {
    const [, episodeNumber, decimalPart, suffix] = numberedEpisode;
    const parts = [`tap-${Number(episodeNumber)}`];
    if (decimalPart) parts.push(String(Number(decimalPart)));
    if (suffix) parts.push(suffix);
    return parts.join("-");
  }

  const special = SPECIAL_EPISODE_KEYS.find((key) => normalized === key || normalized.includes(`-${key}`) || normalized.includes(`${key}-`));
  if (special) return special === "sp" ? "special" : special;

  const genericNumber = normalized.match(/(\d+)(?:-(\d+))?(?:-(extra|ova|special|sp|trailer|full))?/);
  if (genericNumber) {
    const [, episodeNumber, decimalPart, suffix] = genericNumber;
    const parts = [`tap-${Number(episodeNumber)}`];
    if (decimalPart) parts.push(String(Number(decimalPart)));
    if (suffix) parts.push(suffix === "sp" ? "special" : suffix);
    return parts.join("-");
  }

  return normalized;
}

export function normalizeEpisodeKey(name?: string, slug?: string): string {
  return normalizeEpisodeKeyPart(slug || "") || normalizeEpisodeKeyPart(name || "");
}


export function resolveSeasonEpisodeKey(name?: string, slug?: string, seasonNumber?: number): string {
  const episodeKey = normalizeEpisodeKey(name, slug);
  if (!episodeKey) return "";
  if (!Number.isInteger(seasonNumber) || (seasonNumber ?? -1) < 0) return episodeKey;
  return `season-${seasonNumber}:${episodeKey}`;
}
