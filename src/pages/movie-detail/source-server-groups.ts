import type { PlayerServer } from "../../domain/media/playback-sources";
import { findServerByName, getServerAudioKind, isAudioCompatible } from "../../domain/media/server-audio";

export interface SourceServerOption {
  label: string;
  server: PlayerServer;
}

export interface SourceServerGroup {
  provider: string;
  options: SourceServerOption[];
}

const SOURCE_NAME_SEPARATOR = " · ";

function isAutomaticSource(server: PlayerServer): boolean {
  return server.name.toLocaleLowerCase("vi").startsWith("tự động");
}

function parseSourceName(name: string): Pick<SourceServerGroup, "provider"> & Pick<SourceServerOption, "label"> {
  const separatorIndex = name.indexOf(SOURCE_NAME_SEPARATOR);
  if (separatorIndex < 0) return { provider: name, label: name };
  return {
    provider: name.slice(0, separatorIndex).trim(),
    label: name.slice(separatorIndex + SOURCE_NAME_SEPARATOR.length).trim(),
  };
}

export function groupSourceServers(servers: PlayerServer[]): SourceServerGroup[] {
  const groups = new Map<string, SourceServerGroup>();
  servers.filter((server) => !isAutomaticSource(server)).forEach((server) => {
    const { provider, label } = parseSourceName(server.name);
    const group = groups.get(provider) || { provider, options: [] };
    group.options.push({ label, server });
    groups.set(provider, group);
  });
  return Array.from(groups.values());
}

export function choosePreferredSourceServerName(servers: PlayerServer[], currentName: string): string {
  const manualServers = servers.filter((server) => !isAutomaticSource(server));
  const matched = findServerByName(manualServers, currentName);
  if (matched) return matched.name;
  // Giữ nguyên loại tiếng đang chọn (ví dụ lồng tiếng) trước khi rơi về Vietsub.
  const sameAudio = currentName ? manualServers.find((server) => isAudioCompatible(currentName, server.name) && server.name !== currentName) : undefined;
  if (sameAudio && currentName && getServerAudioKind(currentName) !== "unknown") return sameAudio.name;
  return manualServers.find((server) => /vietsub/i.test(server.name))?.name || manualServers[0]?.name || "";
}
