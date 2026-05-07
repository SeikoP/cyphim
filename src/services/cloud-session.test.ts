import { beforeEach, describe, expect, it, vi } from "vitest";
import { resolveCloudUserId, setCloudSessionUserId } from "./cloud-session";

const authState = vi.hoisted(() => ({
  user: null as null | { id: string },
  error: null as null | { name?: string; message: string },
}));

vi.mock("../lib/supabase", () => ({
  supabase: {
    auth: {
      getUser: vi.fn(() => Promise.resolve({
        data: { user: authState.user },
        error: authState.error,
      })),
    },
  },
}));

describe("cloud session", () => {
  beforeEach(() => {
    setCloudSessionUserId(null);
    authState.user = null;
    authState.error = null;
  });

  it("treats a missing Supabase auth session as a signed-out user", async () => {
    authState.error = { name: "AuthSessionMissingError", message: "Auth session missing!" };

    await expect(resolveCloudUserId()).resolves.toBeNull();
  });

  it("still throws unexpected auth lookup errors", async () => {
    authState.error = { message: "network failed" };

    await expect(resolveCloudUserId()).rejects.toThrow("network failed");
  });
});
