import { invoke } from "@tauri-apps/api/core";
import type {
  HlsConfig,
  Loader,
  LoaderCallbacks,
  LoaderConfiguration,
  LoaderContext,
  LoaderResponse,
  LoaderStats,
} from "hls.js";

interface RuntimeFetchHlsResponse {
  status: number;
  finalUrl: string;
  contentType: string;
  text?: string;
  base64Data?: string;
}

function nowMs(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function createEmptyStats(): LoaderStats {
  const now = nowMs();
  return {
    aborted: false,
    loaded: 0,
    retry: 0,
    total: 0,
    chunkCount: 0,
    bwEstimate: 0,
    loading: { start: now, first: now, end: now },
    parsing: { start: now, end: now },
    buffering: { start: now, first: now, end: now },
  };
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export class TauriHlsLoader implements Loader<LoaderContext> {
  context: LoaderContext | null = null;
  stats: LoaderStats = createEmptyStats();
  private callbacks: LoaderCallbacks<LoaderContext> | null = null;
  private aborted = false;

  constructor(_config: HlsConfig) {}

  destroy(): void {
    this.abort();
    this.context = null;
    this.callbacks = null;
  }

  abort(): void {
    this.aborted = true;
    this.stats.aborted = true;
  }

  load(
    context: LoaderContext,
    _config: LoaderConfiguration,
    callbacks: LoaderCallbacks<LoaderContext>
  ): void {
    this.context = context;
    this.callbacks = callbacks;
    this.aborted = false;
    this.stats = createEmptyStats();
    this.stats.loading.start = nowMs();

    void invoke<RuntimeFetchHlsResponse>("runtime_fetch_hls", {
      request: {
        url: context.url,
        responseType: context.responseType,
        headers: context.headers,
        rangeStart: context.rangeStart,
        rangeEnd: context.rangeEnd,
      },
    })
      .then((result) => {
        if (!this.callbacks || !this.context) return;
        if (this.aborted) {
          this.callbacks.onAbort?.(this.stats, this.context, null);
          return;
        }

        if (result.status >= 400) {
          const reason = (result.text || "").trim().slice(0, 300);
          const text = reason ? `HTTP ${result.status}: ${reason}` : `HTTP ${result.status}`;
          this.stats.loading.end = nowMs();
          this.callbacks.onError({ code: result.status, text }, this.context, null, this.stats);
          return;
        }

        this.stats.loading.first = this.stats.loading.first || nowMs();
        this.stats.loading.end = nowMs();

        let data: string | ArrayBuffer = result.text || "";
        if (context.responseType === "arraybuffer") {
          data = base64ToArrayBuffer(result.base64Data || "");
          this.stats.loaded = data.byteLength;
          this.stats.total = data.byteLength;
        } else {
          this.stats.loaded = data.length;
          this.stats.total = data.length;
        }

        const response: LoaderResponse = {
          url: result.finalUrl || context.url,
          data,
          code: result.status,
        };
        this.callbacks.onSuccess(response, this.stats, this.context, null);
      })
      .catch((error) => {
        if (!this.callbacks || !this.context) return;
        if (this.aborted) {
          this.callbacks.onAbort?.(this.stats, this.context, null);
          return;
        }
        const text = error instanceof Error ? error.message : String(error);
        this.stats.loading.end = nowMs();
        this.callbacks.onError({ code: 0, text }, this.context, null, this.stats);
      });
  }

  getCacheAge(): number | null {
    return null;
  }

  getResponseHeader(_name: string): string | null {
    return null;
  }
}
