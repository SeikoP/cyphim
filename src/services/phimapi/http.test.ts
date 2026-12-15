import { afterEach, describe, expect, it, vi } from "vitest";
import { CyphimRuntimeError } from "../../runtime/core/errors";

const tauriMocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  isTauri: vi.fn(() => false),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => tauriMocks.invoke(...args),
  isTauri: () => tauriMocks.isTauri(),
}));

import { requestPhimApi } from "./http";

function jsonResponse(body: string): Response {
  return {
    ok: true,
    status: 200,
    text: async () => body,
  } as Response;
}

afterEach(() => {
  tauriMocks.invoke.mockReset();
  tauriMocks.isTauri.mockReset();
  tauriMocks.isTauri.mockReturnValue(false);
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

  it("uses the native Tauri request when WebView fetch is blocked", async () => {
    tauriMocks.isTauri.mockReturnValue(true);
    tauriMocks.invoke.mockResolvedValue({
      status: 200,
      statusText: "OK",
      body: { success: true, data: { items: [] } },
    });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));

    await expect(requestPhimApi("/v1/api/tim-kiem?keyword=test&page=1")).resolves.toEqual({
      success: true,
      data: { items: [] },
    });
    expect(tauriMocks.invoke).toHaveBeenCalledWith("phimapi_native_request", {
      path: "/v1/api/tim-kiem?keyword=test&page=1",
    });
  });

  it("falls back to the native request when WebView gets a blocking HTML or 403 response", async () => {
    tauriMocks.isTauri.mockReturnValue(true);
    tauriMocks.invoke.mockResolvedValue({ status: 200, statusText: "OK", body: { success: true, data: {} } });
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse("<html>blocked</html>")));

    await expect(requestPhimApi("/blocked")).resolves.toEqual({ success: true, data: {} });
    expect(tauriMocks.invoke).toHaveBeenCalledTimes(1);
  });

  it("does not use the native fallback for a genuine 404", async () => {
    tauriMocks.isTauri.mockReturnValue(true);
    tauriMocks.invoke.mockReset();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));

    await expect(requestPhimApi("/missing")).rejects.toMatchObject({ code: "phimapi-http" });
    expect(tauriMocks.invoke).not.toHaveBeenCalled();
  });

  it("rejects malformed JSON with a typed runtime error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse("not json")));

    await expect(requestPhimApi("/test")).rejects.toBeInstanceOf(CyphimRuntimeError);
    await expect(requestPhimApi("/test")).rejects.toMatchObject({ code: "phimapi-json-response" });
  });
  it("deduplicates concurrent requests for the same path", async () => {
    let resolveFetch: ((value: Response) => void) | undefined;
    const fetchSpy = vi.fn(() => new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    }));
    vi.stubGlobal("fetch", fetchSpy);

    const first = requestPhimApi("/same");
    const second = requestPhimApi("/same");
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    resolveFetch?.(jsonResponse(JSON.stringify({ success: true, data: { id: 1 } })));
    await expect(Promise.all([first, second])).resolves.toEqual([
      { success: true, data: { id: 1 } },
      { success: true, data: { id: 1 } },
    ]);
  });
});
