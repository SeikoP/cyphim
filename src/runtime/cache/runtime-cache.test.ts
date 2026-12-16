// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";
import { readRuntimeCache, writeRuntimeCache } from "./runtime-cache";

// Object.keys(localStorage) không ổn định giữa jsdom, mock và localStorage của Node mới.
const storageKeys = () => Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index) ?? "");

describe("runtime cache limits", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("keeps only the newest catalog cache entries", () => {
    let now = 1_000;
    vi.spyOn(Date, "now").mockImplementation(() => now++);

    for (let index = 0; index < 45; index += 1) {
      writeRuntimeCache(`phimapi_catalog_v1_${index}`, { index });
    }

    const keys = storageKeys().filter((key) => key.startsWith("phimapi_catalog_v1_"));
    expect(keys).toHaveLength(40);
    expect(readRuntimeCache<{ index: number }>("phimapi_catalog_v1_0", 100_000)).toBeNull();
    expect(readRuntimeCache<{ index: number }>("phimapi_catalog_v1_44", 100_000)?.index).toBe(44);
  });

  it("does not trim unrelated runtime cache namespaces", () => {
    for (let index = 0; index < 45; index += 1) {
      writeRuntimeCache(`custom_runtime_cache_${index}`, index);
    }

    expect(storageKeys().filter((key) => key.startsWith("custom_runtime_cache_"))).toHaveLength(45);
  });
});
