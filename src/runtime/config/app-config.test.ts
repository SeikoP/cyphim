// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { getAppRuntimeConfig } from "./app-config";

describe("app runtime config", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    delete (window as Window & { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
  });

  it("does not enable server-assisted offline downloads from resolver env", () => {
    vi.stubEnv("VITE_OFFLINE_RESOLVER_URL", "http://127.0.0.1:4319");

    const config = getAppRuntimeConfig();

    expect(config.offlineDownloadProvider).toBe("unavailable");
    expect(config).not.toHaveProperty("offlineResolverUrl");
  });
});
