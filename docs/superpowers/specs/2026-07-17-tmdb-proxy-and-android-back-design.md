# TMDB Proxy And Android Back Design

## Scope

Fix Android system Back so it exits player fullscreen exactly once, matching the in-player back button. Add a Cloudflare Worker proxy so TMDB ranking and homepage trending work on networks that cannot reach TMDB directly.

## Android Back

`MainActivity` will dispatch a physical Back event to the WebView through one native pathway only. The duplicate `onKeyUp` dispatch will be removed so Android Back cannot invoke the asynchronous fullscreen exit twice. The player keeps `handleAndroidBack` as the single WebView behavior: close the episode sheet, exit fullscreen, then navigate back.

## TMDB Proxy

Add a standalone Worker under `workers/tmdb-proxy`.

- The Worker accepts only `GET` and `OPTIONS` requests.
- It allows only paths under TMDB API v3 and forwards the path and query string to `https://api.themoviedb.org/3`.
- It reads the upstream bearer token from the Worker `TMDB_TOKEN` secret; no TMDB token is sent by the application.
- It forwards upstream status, JSON body, and safe response headers, with CORS enabled for desktop and Android WebViews.
- Invalid methods and paths return `405` and `400`; missing configuration returns `500`.

The client adds optional `VITE_TMDB_PROXY_URL`. Request order is direct TMDB, configured Worker proxy, then the existing Tauri native request. This preserves direct operation where TMDB is reachable and allows the proxy to bypass local DNS/network blocks. If all sources fail, existing ranking cache and error handling remain unchanged.

## Configuration And Deployment

Document local setup and deployment:

```text
cd workers/tmdb-proxy
pnpm dlx wrangler secret put TMDB_TOKEN
pnpm dlx wrangler deploy
```

Set the resulting Worker origin in the app build environment:

```text
VITE_TMDB_PROXY_URL=https://<worker-name>.<account-subdomain>.workers.dev
```

## Tests

- Unit-test the client request order and proxy URL construction.
- Unit-test the Worker for rejected methods/paths, token forwarding, query preservation, and CORS headers.
- Add a regression test that verifies one Android Back event results in one WebView dispatch and one fullscreen-exit action.
- Run targeted Vitest tests, TypeScript checking, and the Android generation preparation step because the native Android overlay changes.
