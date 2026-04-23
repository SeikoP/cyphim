export interface HlsVariant {
  uri: string;
  bandwidth?: number;
  resolution?: string;
}

export interface HlsSegment {
  uri: string;
  duration?: number;
}

export interface HlsManifestLine {
  raw: string;
  kind: "tag" | "uri" | "empty";
}

export interface HlsManifest {
  lines: HlsManifestLine[];
  variants: HlsVariant[];
  segments: HlsSegment[];
  isMasterPlaylist: boolean;
}

function parseAttributeList(input: string): Record<string, string> {
  const result: Record<string, string> = {};
  const pattern = /([A-Z0-9-]+)=(".*?"|[^,]+)/gi;
  let match: RegExpExecArray | null = null;

  while ((match = pattern.exec(input))) {
    result[match[1]] = match[2].replace(/^"|"$/g, "");
  }

  return result;
}

function replaceUriAttribute(line: string, baseUrl: string): string {
  const marker = 'URI="';
  const start = line.indexOf(marker);
  if (start === -1) return line;
  const valueStart = start + marker.length;
  const valueEnd = line.indexOf('"', valueStart);
  if (valueEnd === -1) return line;

  const original = line.slice(valueStart, valueEnd).trim();
  if (!original || /^(https?:|blob:)/i.test(original)) {
    return line;
  }

  return `${line.slice(0, valueStart)}${new URL(original, baseUrl).toString()}${line.slice(valueEnd)}`;
}

export function parseHlsManifest(content: string, baseUrl: string): HlsManifest {
  const rows = content.split(/\r?\n/);
  const lines: HlsManifestLine[] = [];
  const variants: HlsVariant[] = [];
  const segments: HlsSegment[] = [];
  let pendingStreamInf: Record<string, string> | null = null;
  let pendingSegmentDuration: number | undefined;

  for (const raw of rows) {
    const line = raw.trim();
    if (!line) {
      lines.push({ raw: "", kind: "empty" });
      continue;
    }

    if (line.startsWith("#EXT-X-STREAM-INF:")) {
      pendingStreamInf = parseAttributeList(line.slice("#EXT-X-STREAM-INF:".length));
      lines.push({ raw: line, kind: "tag" });
      continue;
    }

    if (line.startsWith("#EXTINF:")) {
      const value = Number(line.slice("#EXTINF:".length).split(",")[0]);
      pendingSegmentDuration = Number.isFinite(value) ? value : undefined;
      lines.push({ raw: line, kind: "tag" });
      continue;
    }

    if (line.startsWith("#")) {
      lines.push({ raw: line, kind: "tag" });
      continue;
    }

    if (pendingStreamInf) {
      variants.push({
        uri: new URL(line, baseUrl).toString(),
        bandwidth: pendingStreamInf.BANDWIDTH ? Number(pendingStreamInf.BANDWIDTH) : undefined,
        resolution: pendingStreamInf.RESOLUTION,
      });
      pendingStreamInf = null;
    } else {
      segments.push({
        uri: new URL(line, baseUrl).toString(),
        duration: pendingSegmentDuration,
      });
      pendingSegmentDuration = undefined;
    }

    lines.push({ raw: line, kind: "uri" });
  }

  return {
    lines,
    variants,
    segments,
    isMasterPlaylist: variants.length > 0,
  };
}

export function rewriteManifestToAbsoluteUrls(manifest: HlsManifest, baseUrl: string): string {
  return manifest.lines
    .map((line) => {
      if (line.kind === "empty") return "";
      if (line.kind === "tag") {
        return line.raw.includes('URI="') ? replaceUriAttribute(line.raw, baseUrl) : line.raw;
      }
      if (/^(https?:|blob:)/i.test(line.raw)) {
        return line.raw;
      }
      return new URL(line.raw, baseUrl).toString();
    })
    .join("\n");
}
