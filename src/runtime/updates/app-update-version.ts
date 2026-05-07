export interface AndroidUpdateManifest {
  version: string;
  notes?: string;
  pubDate?: string;
  releaseUrl?: string;
  apkUrl?: string;
  sha256?: string;
}

function normalizeVersion(value: string): number[] {
  return value
    .trim()
    .replace(/^v/i, "")
    .split(/[.+-]/)
    .slice(0, 3)
    .map((part) => {
      const parsed = Number.parseInt(part, 10);
      return Number.isFinite(parsed) ? parsed : 0;
    });
}

export function isNewerAppVersion(candidate: string, current: string): boolean {
  const nextParts = normalizeVersion(candidate);
  const currentParts = normalizeVersion(current);
  const length = Math.max(nextParts.length, currentParts.length, 3);

  for (let index = 0; index < length; index += 1) {
    const nextValue = nextParts[index] ?? 0;
    const currentValue = currentParts[index] ?? 0;
    if (nextValue > currentValue) return true;
    if (nextValue < currentValue) return false;
  }

  return false;
}

function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function normalizeAndroidUpdateManifest(raw: unknown): AndroidUpdateManifest | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const version = asString(value.version);
  if (!version) return null;

  return {
    version,
    notes: asString(value.notes),
    pubDate: asString(value.pubDate ?? value.pub_date),
    releaseUrl: asString(value.releaseUrl ?? value.release_url),
    apkUrl: asString(value.apkUrl ?? value.apk_url),
    sha256: asString(value.sha256),
  };
}
