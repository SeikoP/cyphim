import { afterEach, describe, expect, it, vi } from "vitest";

describe("isSupabaseConfigured", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("is true when url and anon key are set", async () => {
    vi.resetModules();
    expect((await import("./supabase-config")).isSupabaseConfigured).toBe(true);
  });

  it("is false when either value is missing", async () => {
    vi.stubEnv("VITE_SUPABASE_URL", "");
    vi.resetModules();
    expect((await import("./supabase-config")).isSupabaseConfigured).toBe(false);
  });
});
