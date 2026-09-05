import { afterEach, describe, expect, it, vi } from "vitest";
import { CyphimRuntimeError } from "../../runtime/core/errors";
import { requestPhimApi } from "./http";

function jsonResponse(body: string): Response {
  return {
    ok: true,
    status: 200,
    text: async () => body,
  } as Response;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("requestPhimApi response envelopes", () => {
  it.each([
    { body: { status: false, msg: "hmmm!" }, code: "phimapi-status-error" },
    { body: { status: "error" }, code: "phimapi-status-error" },
    { body: { success: false, status_code: 404 }, code: "phimapi-status-error" },
  ])("rejects $code envelopes", async ({ body, code }) => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(JSON.stringify(body))));

    await expect(requestPhimApi("/test")).rejects.toMatchObject({ code });
  });

  it("resolves successful envelopes", async () => {
    const body = { success: true, data: {} };
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(JSON.stringify(body))));

    await expect(requestPhimApi("/test")).resolves.toEqual(body);
  });

  it("rejects malformed JSON with a typed runtime error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse("not json")));

    await expect(requestPhimApi("/test")).rejects.toBeInstanceOf(CyphimRuntimeError);
    await expect(requestPhimApi("/test")).rejects.toMatchObject({ code: "phimapi-json-response" });
  });
});
