// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";
import { importWithRetry, RecoverableLazyImportError } from "./lazy-with-retry";

describe("importWithRetry", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it("retries once in memory without reloading the app", async () => {
    const importer = vi
      .fn()
      .mockRejectedValueOnce(new Error("Failed to fetch dynamically imported module"))
      .mockResolvedValueOnce({ default: "ok" });

    await expect(importWithRetry("player", importer)).resolves.toEqual({ default: "ok" });
    expect(importer).toHaveBeenCalledTimes(2);
  });

  it("throws a recoverable lazy import error when retry still fails", async () => {
    const importer = vi
      .fn()
      .mockRejectedValue(new Error("Failed to fetch dynamically imported module"));

    await expect(importWithRetry("detail", importer)).rejects.toBeInstanceOf(RecoverableLazyImportError);
    expect(importer).toHaveBeenCalledTimes(2);
  });
});
