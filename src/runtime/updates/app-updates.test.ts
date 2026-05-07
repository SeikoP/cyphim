import { describe, expect, it } from "vitest";
import { isNewerAppVersion, normalizeAndroidUpdateManifest } from "./app-update-version";

describe("app update version comparison", () => {
  it("detects newer semantic versions with or without a leading v", () => {
    expect(isNewerAppVersion("v0.3.0", "0.2.9")).toBe(true);
    expect(isNewerAppVersion("1.10.0", "1.9.9")).toBe(true);
    expect(isNewerAppVersion("1.0.1", "1.0.1")).toBe(false);
    expect(isNewerAppVersion("1.0.0", "1.0.1")).toBe(false);
  });
});

describe("Android update manifest", () => {
  it("normalizes release metadata from camelCase or snake_case fields", () => {
    expect(normalizeAndroidUpdateManifest({
      version: "0.3.0",
      notes: "Release notes",
      pub_date: "2026-05-07T00:00:00Z",
      release_url: "https://example.test/release",
      apk_url: "https://example.test/app.apk",
      sha256: "abc",
    })).toEqual({
      version: "0.3.0",
      notes: "Release notes",
      pubDate: "2026-05-07T00:00:00Z",
      releaseUrl: "https://example.test/release",
      apkUrl: "https://example.test/app.apk",
      sha256: "abc",
    });
  });

  it("rejects manifests without a version", () => {
    expect(normalizeAndroidUpdateManifest({ apkUrl: "https://example.test/app.apk" })).toBeNull();
    expect(normalizeAndroidUpdateManifest(null)).toBeNull();
  });
});
