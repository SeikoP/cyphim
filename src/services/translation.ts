import { fetchWithTimeout } from "../lib/fetch-timeout";
import { readRuntimeCache, writeRuntimeCache } from "../runtime/cache/runtime-cache";
import { looksLikeEnglishText, normalizeDescription } from "./text";

const TRANSLATION_CACHE_PREFIX = "translate_basic_v1_";
const TRANSLATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface TranslationCacheEntry {
  translatedText: string;
  sourceLang: string;
}

function buildTranslationCacheKey(text: string, targetLang: string): string {
  const normalized = normalizeDescription(text).toLowerCase();
  let hash = 0;
  for (let index = 0; index < normalized.length; index += 1) {
    hash = ((hash << 5) - hash + normalized.charCodeAt(index)) | 0;
  }
  return `${TRANSLATION_CACHE_PREFIX}${targetLang}_${Math.abs(hash)}`;
}

function parseGoogleTranslateResponse(payload: unknown): string {
  if (!Array.isArray(payload) || !Array.isArray(payload[0])) {
    throw new Error("Phản hồi translate không hợp lệ.");
  }

  const chunks = payload[0] as unknown[];
  const text = chunks
    .map((chunk) => (Array.isArray(chunk) && typeof chunk[0] === "string" ? chunk[0] : ""))
    .join("")
    .trim();

  if (!text) {
    throw new Error("Không nhận được nội dung dịch.");
  }

  return text;
}

export async function translateToVietnamese(text: string): Promise<string> {
  const normalized = normalizeDescription(text);
  if (!normalized) return "";
  if (!looksLikeEnglishText(normalized)) return normalized;

  const cacheKey = buildTranslationCacheKey(normalized, "vi");
  const cached = readRuntimeCache<TranslationCacheEntry | null>(cacheKey, TRANSLATION_TTL_MS);
  if (cached?.translatedText) {
    return cached.translatedText;
  }

  const url = new URL("https://translate.googleapis.com/translate_a/single");
  url.searchParams.set("client", "gtx");
  url.searchParams.set("sl", "auto");
  url.searchParams.set("tl", "vi");
  url.searchParams.set("dt", "t");
  url.searchParams.set("q", normalized);

  const response = await fetchWithTimeout(url.toString(), {
    headers: {
      Accept: "application/json, text/plain, */*",
    },
  });

  if (!response.ok) {
    throw new Error(`Translate API lỗi ${response.status}`);
  }

  const payload = (await response.json()) as unknown;
  const translatedText = parseGoogleTranslateResponse(payload);

  writeRuntimeCache(cacheKey, {
    translatedText,
    sourceLang: "auto",
  } satisfies TranslationCacheEntry);

  return translatedText;
}
