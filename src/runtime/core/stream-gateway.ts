import type { HlsManifest } from "../manifest/hls-parser";
import { parseHlsManifest, rewriteManifestToAbsoluteUrls } from "../manifest/hls-parser";

export interface RuntimePreparedStream {
  streamUrl: string;
  cleanup?: () => void;
  manifest?: HlsManifest;
}

export async function prepareHlsStream(sourceUrl: string): Promise<RuntimePreparedStream> {
  if (!sourceUrl.startsWith("http://asset.localhost")) {
    return { streamUrl: sourceUrl };
  }

  const response = await fetch(sourceUrl);
  if (!response.ok) {
    throw new Error(`Không tải được manifest offline (HTTP ${response.status}).`);
  }

  const content = await response.text();
  const manifest = parseHlsManifest(content, sourceUrl);
  const rewritten = rewriteManifestToAbsoluteUrls(manifest, sourceUrl);
  const blobUrl = URL.createObjectURL(new Blob([rewritten], { type: "application/vnd.apple.mpegurl" }));

  return {
    streamUrl: blobUrl,
    manifest,
    cleanup: () => URL.revokeObjectURL(blobUrl),
  };
}
