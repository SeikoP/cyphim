const OPHIM_BASE = (process.env.VITE_OPHIM_BASE_URL || "https://ophim1.com").replace(/\/+$/, "");
const DEFAULT_SAMPLE_SLUGS = ["lat-nguoc-cuoc-doi", "thien-quan-tu-phuc"];

function detectKind(url) {
  const normalized = String(url || "").trim().toLowerCase();
  if (!normalized) return "missing";
  if (/\.(mp4|webm|mkv|mov)(\?|$)/i.test(normalized)) return "media-direct";
  if (/\.m3u8(\?|$)/i.test(normalized)) return "hls-m3u8";
  return "other";
}

async function fetchJson(url) {
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "CyPhim-Probe/1.0",
    },
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  return response.json();
}

async function fetchText(url) {
  const response = await fetch(url, {
    headers: {
      "User-Agent": "CyPhim-Probe/1.0",
    },
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  return response.text();
}

function resolveEmbedUrl(embedUrl, html) {
  const patterns = [
    /(?:const|let|var)\s+url\s*=\s*["']([^"']+)["']/i,
    /(?:const|let|var)\s+src\s*=\s*["']([^"']+)["']/i,
    /file\s*:\s*["']([^"']+)["']/i,
  ];

  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (!match) continue;
    const candidate = match[1]?.trim();
    if (!candidate) continue;
    return candidate.startsWith("http") ? candidate : new URL(candidate, embedUrl).toString();
  }

  return "";
}

async function probeEpisodeSource(episode) {
  const result = {
    episode: episode.name || "",
    embedUrl: episode.link_embed || "",
    m3u8Url: episode.link_m3u8 || "",
    rawM3u8Kind: detectKind(episode.link_m3u8 || ""),
    resolvedUrl: "",
    resolvedKind: "missing",
    androidDirectSupported: false,
  };

  if (!episode.link_embed) {
    result.androidDirectSupported = result.rawM3u8Kind === "media-direct";
    return result;
  }

  try {
    const html = await fetchText(episode.link_embed);
    const resolved = resolveEmbedUrl(episode.link_embed, html);
    result.resolvedUrl = resolved;
    result.resolvedKind = detectKind(resolved);
    result.androidDirectSupported = result.resolvedKind === "media-direct";
    return result;
  } catch (error) {
    result.resolvedKind = `embed-error:${error instanceof Error ? error.message : String(error)}`;
    return result;
  }
}

async function probeMovieSlug(slug) {
  const detail = await fetchJson(`${OPHIM_BASE}/v1/api/phim/${slug}`);
  const episodes = [];

  for (const server of detail?.data?.item?.episodes || []) {
    for (const episode of server?.server_data || []) {
      if (episode?.link_embed || episode?.link_m3u8) {
        episodes.push({
          server: server.server_name || "",
          ...episode,
        });
      }
    }
  }

  const sampleEpisodes = episodes.slice(0, 3);
  const probes = [];
  for (const episode of sampleEpisodes) {
    probes.push({
      server: episode.server,
      ...(await probeEpisodeSource(episode)),
    });
  }

  return {
    slug,
    totalPlayableEpisodes: episodes.length,
    sampleCount: probes.length,
    probes,
  };
}

async function main() {
  const args = process.argv.slice(2).filter(Boolean);
  const slugs = args.length > 0 ? args : DEFAULT_SAMPLE_SLUGS;
  const reports = [];

  for (const slug of slugs) {
    try {
      reports.push(await probeMovieSlug(slug));
    } catch (error) {
      reports.push({
        slug,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  const supportedCount = reports
    .flatMap((report) => report.probes || [])
    .filter((probe) => probe.androidDirectSupported).length;
  const totalSamples = reports.flatMap((report) => report.probes || []).length;

  console.log(JSON.stringify({
    ophimBase: OPHIM_BASE,
    totalSamples,
    androidDirectSupportedSamples: supportedCount,
    reports,
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
