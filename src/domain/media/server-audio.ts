import type { PlayerServer } from "./playback-sources";

export type ServerAudioKind = "dub" | "sub" | "unknown";

export function normalizeServerName(name: string): string {
  return String(name || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

// Phân loại server theo loại tiếng: lồng tiếng/thuyết minh (dub) hay Vietsub/phụ đề (sub).
export function getServerAudioKind(name: string): ServerAudioKind {
  const normalized = normalizeServerName(name);
  const isDub = /long tieng|thuyet minh|dubbed|\bdub\b/.test(normalized);
  const isSub = /vietsub|phu de|\bsub\b/.test(normalized);
  if (isDub === isSub) return "unknown";
  return isDub ? "dub" : "sub";
}

export function isSameServerName(left: string, right: string): boolean {
  return normalizeServerName(left) === normalizeServerName(right);
}

// Hai server có thể thay thế nhau mà không đổi loại tiếng ngoài ý muốn người xem.
export function isAudioCompatible(currentName: string, candidateName: string): boolean {
  const current = getServerAudioKind(currentName);
  const candidate = getServerAudioKind(candidateName);
  return current === "unknown" || candidate === "unknown" || current === candidate;
}

export function findServerByName(servers: PlayerServer[], name: string): PlayerServer | undefined {
  if (!name) return undefined;
  return servers.find((server) => server.name === name)
    || servers.find((server) => isSameServerName(server.name, name));
}
