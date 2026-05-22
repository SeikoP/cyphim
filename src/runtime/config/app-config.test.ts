// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";
import { getAppRuntimeConfig } from "./app-config";

describe("app runtime config", () => {
  afterEach(() => {
    delete (window as Window & { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
  });

  it("marks offline downloads unavailable in web runtime", () => {
    const config = getAppRuntimeConfig();

    expect(config.offlineDownloadProvider).toBe("unavailable");
  });
});
