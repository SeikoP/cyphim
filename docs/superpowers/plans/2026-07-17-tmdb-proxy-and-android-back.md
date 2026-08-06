# TMDB Proxy And Android Back Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Android system Back exit player fullscreen once and keep homepage/ranking TMDB data available through a configurable Cloudflare Worker proxy.

**Architecture:** Remove duplicate native Back dispatch so the WebView player handler remains the single owner of fullscreen exit. Add a standalone Worker that holds the TMDB bearer token and forwards only TMDB v3 GET requests; extend the existing TMDB client to try the configured proxy after direct TMDB access fails and before its native fallback.

**Tech Stack:** React 18, TypeScript, Vitest, Tauri 2, Kotlin, Rust, Cloudflare Workers, Wrangler.

## Global Constraints

- Do not expose `TMDB_TOKEN` to the frontend; only the Worker runtime reads it.
- Keep `VITE_TMDB_PROXY_URL` optional and preserve direct TMDB access where it works.
- The Worker accepts only `GET` and `OPTIONS`; it proxies only paths beginning with `/3/`.
- Preserve query strings and upstream HTTP status/body.
- Use one Android native Back dispatch path only.
- Do not edit `src-tauri/gen/android` as the durable source; edit `src-tauri/android`.
- Keep local cache behavior unchanged when all network options fail.

---

### Task 1: Prevent duplicate Android Back dispatch

**Files:**
- Modify: `src-tauri/android/java/com/cyphim/app/MainActivity.kt:3-148`
- Modify: `src/android-main-activity.test.ts:4-21`
- Modify: `src/pages/PlayerPage.android-controls.test.tsx:302-318`

**Interfaces:**
- Consumes: WebView callback `window.__CP_HANDLE_ANDROID_BACK__(): boolean` registered by `useAndroidBackHandler`.
- Produces: one physical Back event calls `dispatchBackToWebView()` once; fullscreen exits through `PlayerPage.handleAndroidBack()`.

- [ ] **Step 1: Write the failing regression assertions**

Update `src/android-main-activity.test.ts` to require only the dispatcher callback to forward Back and to reject the duplicate hardware-key override:

```ts
expect(source).toContain("override fun handleOnBackPressed()")
expect(source).toContain("if (dispatchBackToWebView())")
expect(source).not.toContain("override fun onKeyUp(keyCode: Int, event: KeyEvent)")
expect(source.match(/dispatchBackToWebView\(\)/g)).toHaveLength(1)
```

The single occurrence is the callback call; the function declaration does not include a call expression. This locks out an additional event path.

Extend the fullscreen control test to invoke the registered handler once and assert a single fullscreen action:

```ts
expect(window.__CP_HANDLE_ANDROID_BACK__?.()).toBe(true)
expect(runtimeMock.value?.actions.onToggleFullscreen).toHaveBeenCalledTimes(1)
```

- [ ] **Step 2: Run the tests to verify the Android-native assertion fails**

Run: `pnpm test -- --run src/android-main-activity.test.ts src/pages/PlayerPage.android-controls.test.tsx`

Expected: FAIL because `MainActivity.kt` still contains `onKeyUp`.

- [ ] **Step 3: Remove the duplicate key-up route**

In `src-tauri/android/java/com/cyphim/app/MainActivity.kt`, remove the `android.view.KeyEvent` import and this entire override:

```kotlin
override fun onKeyUp(keyCode: Int, event: KeyEvent): Boolean {
  if (keyCode == KeyEvent.KEYCODE_BACK && dispatchBackToWebView()) {
    return true
  }
  return super.onKeyUp(keyCode, event)
}
```

Keep `webViewBackCallback.handleOnBackPressed()` as:

```kotlin
  if (dispatchBackToWebView()) {
    return
  }

  this.isEnabled = false
  onBackPressedDispatcher.onBackPressed()
  this.isEnabled = true
}
```

- [ ] **Step 4: Run the focused regression tests**

Run: `pnpm test -- --run src/android-main-activity.test.ts src/pages/PlayerPage.android-controls.test.tsx`

Expected: PASS; a physical Android Back has one native dispatch route and the React fullscreen action is called once.

- [ ] **Step 5: Regenerate the Android overlay and validate it**

Run: `pnpm run android:prepare`

Expected: exit code `0`; `src-tauri/gen/android/app/src/main/java/com/cyphim/app/MainActivity.kt` matches the overlay without an `onKeyUp` override.

- [ ] **Step 6: Commit the focused native fix**

```bash
git add src-tauri/android/java/com/cyphim/app/MainActivity.kt src/android-main-activity.test.ts src/pages/PlayerPage.android-controls.test.tsx
git commit -m "fix: dispatch Android back once"
```

### Task 2: Add a secure Cloudflare TMDB proxy

**Files:**
- Create: `workers/tmdb-proxy/src/index.ts`
- Create: `workers/tmdb-proxy/wrangler.toml`
- Create: `workers/tmdb-proxy/package.json`
- Create: `workers/tmdb-proxy/src/index.test.ts`
- Create: `workers/tmdb-proxy/README.md`

**Interfaces:**
- Consumes: Worker binding `env.TMDB_TOKEN: string`; incoming path `/3/<endpoint>?<query>`.
- Produces: `worker.fetch(request, env): Promise<Response>` with proxied JSON/status and CORS headers.

- [ ] **Step 1: Write failing Worker tests**

Create `workers/tmdb-proxy/src/index.test.ts` to import `worker` and cover path validation, query forwarding, upstream auth, and CORS:

```ts
import { describe, expect, it, vi } from "vitest";
import worker from "./index";

const env = { TMDB_TOKEN: "server-only-token" };

describe("TMDB proxy worker", () => {
  it("forwards an allowed TMDB v3 GET with its query and server token", async () => {
    const upstream = vi.fn().mockResolvedValue(new Response('{"results":[]}', { status: 200 }));
    vi.stubGlobal("fetch", upstream);

    const response = await worker.fetch(
      new Request("https://proxy.example/3/trending/all/week?language=vi-VN"),
      env,
    );

    expect(upstream).toHaveBeenCalledWith(
      "https://api.themoviedb.org/3/trending/all/week?language=vi-VN",
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: "Bearer server-only-token" }) }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
  });

  it("rejects non-GET methods and non-v3 paths", async () => {
    await expect(worker.fetch(new Request("https://proxy.example/3/trending/all/week", { method: "POST" }), env)).resolves.toMatchObject({ status: 405 });
    await expect(worker.fetch(new Request("https://proxy.example/not-tmdb"), env)).resolves.toMatchObject({ status: 400 });
  });
});
```

- [ ] **Step 2: Run the Worker test to verify it fails**

Run: `pnpm test -- --run workers/tmdb-proxy/src/index.test.ts`

Expected: FAIL because the Worker module does not exist.

- [ ] **Step 3: Implement the Worker**

Create `workers/tmdb-proxy/src/index.ts`:

```ts
export interface Env {
  TMDB_TOKEN: string;
}

const TMDB_ORIGIN = "https://api.themoviedb.org";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  Object.entries(corsHeaders).forEach(([name, value]) => headers.set(name, value));
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
    if (request.method !== "GET") return withCors(new Response("Method Not Allowed", { status: 405 }));

    const requestUrl = new URL(request.url);
    if (!requestUrl.pathname.startsWith("/3/")) {
      return withCors(new Response("TMDB v3 path required", { status: 400 }));
    }
    if (!env.TMDB_TOKEN) return withCors(new Response("TMDB proxy is not configured", { status: 500 }));

    const upstream = await fetch(`${TMDB_ORIGIN}${requestUrl.pathname}${requestUrl.search}`, {
      headers: { Accept: "application/json", Authorization: `Bearer ${env.TMDB_TOKEN}` },
    });
    return withCors(upstream);
  },
} satisfies ExportedHandler<Env>;
```

Create `workers/tmdb-proxy/wrangler.toml`:

```toml
name = "cyphim-tmdb-proxy"
main = "src/index.ts"
compatibility_date = "2026-07-17"
```

Create `workers/tmdb-proxy/package.json`:

```json
{
  "name": "cyphim-tmdb-proxy",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "vitest run src/index.test.ts",
    "deploy": "wrangler deploy"
  },
  "devDependencies": {
    "@cloudflare/workers-types": "^4.20260717.0",
    "vitest": "^4.1.6",
    "wrangler": "^4.25.0"
  }
}
```

- [ ] **Step 4: Document deployment and secrets**

Create `workers/tmdb-proxy/README.md` with:

```markdown
# CyPhim TMDB Proxy

Install dependencies with `pnpm install` in this directory. Authenticate using `pnpm dlx wrangler login`, then store the TMDB bearer token outside source control:

```bash
pnpm dlx wrangler secret put TMDB_TOKEN
pnpm dlx wrangler deploy
```

Set `VITE_TMDB_PROXY_URL` to the deployed Worker origin in the CyPhim build environment. Do not add a path suffix and do not add `TMDB_TOKEN` to a Vite environment file.
```

- [ ] **Step 5: Run the Worker test**

Run: `pnpm test -- --run workers/tmdb-proxy/src/index.test.ts`

Expected: PASS.

- [ ] **Step 6: Commit the Worker**

```bash
git add workers/tmdb-proxy
git commit -m "feat: add TMDB proxy worker"
```

### Task 3: Use the configured proxy from the app

**Files:**
- Modify: `src/services/tmdb-client.ts:5-114`
- Modify: `src/services/tmdb-client.test.ts:13-52`
- Modify: `.env.example`

**Interfaces:**
- Consumes: optional `VITE_TMDB_PROXY_URL` containing a Worker origin without `/3`.
- Produces: `requestTmdb<T>(path: string): Promise<T>` attempts direct TMDB, then the Worker URL, then the Tauri command.

- [ ] **Step 1: Write failing client tests for proxy selection**

Add a test after the native fallback test:

```ts
it("uses the configured Worker proxy before the native fallback", async () => {
  vi.stubEnv("VITE_TMDB_TOKEN", "bundle-token");
  vi.stubEnv("VITE_TMDB_PROXY_URL", "https://tmdb-proxy.example/");
  vi.stubGlobal("window", { location: new URL("tauri://localhost/xep-hang") });
  vi.spyOn(globalThis, "fetch")
    .mockRejectedValueOnce(new TypeError("TMDB blocked"))
    .mockResolvedValueOnce({ ok: true, json: async () => ({ results: [{ id: 1 }] }) } as Response);

  await expect(requestTmdb<{ results: Array<{ id: number }> }>("/trending/all/week?language=vi-VN"))
    .resolves.toEqual({ results: [{ id: 1 }] });

  expect(fetch).toHaveBeenNthCalledWith(2, "https://tmdb-proxy.example/3/trending/all/week?language=vi-VN", expect.any(Object));
  expect(tauriMocks.invoke).not.toHaveBeenCalled();
});
```

Add a test with an empty `VITE_TMDB_PROXY_URL` that asserts the native fallback is still used.

- [ ] **Step 2: Run the client test to verify it fails**

Run: `pnpm test -- --run src/services/tmdb-client.test.ts`

Expected: FAIL because `requestTmdb` does not yet request the configured Worker URL.

- [ ] **Step 3: Implement proxy URL normalization and fallback**

In `src/services/tmdb-client.ts`, add:

```ts
function getTmdbProxyUrl(path: string): string | null {
  const origin = getOptionalEnv("VITE_TMDB_PROXY_URL")?.trim().replace(/\/+$/, "");
  if (!origin) return null;
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${origin}/3${normalizedPath}`;
}
```

After the existing dev-proxy attempt and before `requestTmdbNative`, add:

```ts
const proxyUrl = getTmdbProxyUrl(path);
if (proxyUrl) {
  try {
    return await fetchTmdb(proxyUrl);
  } catch (proxyError) {
    if (proxyError instanceof CyphimRuntimeError) throw proxyError;
  }
}
```

Retain the existing `requestTmdbNative<T>(path, token)` attempt afterward. The frontend token is retained temporarily for direct and native requests; the Worker never receives it because `fetchTmdb` must accept an optional headers argument. Change it to:

```ts
const fetchTmdb = async (url: string, headers = requestHeaders) => {
  const response = await fetch(url, { headers });
  if (!response.ok) throw createTmdbHttpError(path, response.status, response.statusText);
  return response.json() as Promise<T>;
};
```

Call the Worker using `fetchTmdb(proxyUrl, { Accept: "application/json" })` so the TMDB bearer token is not forwarded to the proxy.

- [ ] **Step 4: Document the optional app configuration**

Add this entry to `.env.example` next to `VITE_TMDB_TOKEN`:

```text
# Optional Worker origin used when TMDB is unreachable directly. Do not include /3.
VITE_TMDB_PROXY_URL=
```

- [ ] **Step 5: Run client and ranking regression tests**

Run: `pnpm test -- --run src/services/tmdb-client.test.ts src/services/tmdb-ranking.test.ts`

Expected: PASS; current direct/dev/native fallback tests retain their behavior and the new proxy test passes.

- [ ] **Step 6: Run type checking and commit**

Run: `pnpm run typecheck`

Expected: exit code `0`.

```bash
git add src/services/tmdb-client.ts src/services/tmdb-client.test.ts .env.example
git commit -m "fix: route blocked TMDB through proxy"
```

### Task 4: Verify the complete behavior

**Files:**
- Modify: none unless a verification failure requires its focused fix.

**Interfaces:**
- Consumes: completed native Back, Worker, and client tasks.
- Produces: verified source tree ready for a Worker deployment and Android test device validation.

- [ ] **Step 1: Run all affected frontend tests**

Run: `pnpm test -- --run src/android-main-activity.test.ts src/pages/PlayerPage.android-controls.test.tsx src/services/tmdb-client.test.ts src/services/tmdb-ranking.test.ts workers/tmdb-proxy/src/index.test.ts`

Expected: PASS.

- [ ] **Step 2: Run static verification**

Run: `pnpm run typecheck`

Expected: exit code `0`.

- [ ] **Step 3: Review affected scope before final commit**

Run: `git diff --check && git status --short`

Expected: no whitespace errors and only the intended Android, TMDB client, Worker, environment-example, and test files.

- [ ] **Step 4: Deploy the Worker after user supplies Cloudflare authentication**

Run from `workers/tmdb-proxy`: `pnpm dlx wrangler secret put TMDB_TOKEN`, then `pnpm dlx wrangler deploy`.

Expected: Wrangler prints the Worker URL. Set that origin as `VITE_TMDB_PROXY_URL` in the build environment and rebuild the app.
