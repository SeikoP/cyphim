# CyPhim TMDB Proxy

The Worker keeps the TMDB bearer token out of the CyPhim application bundle.

1. Authenticate Cloudflare: `pnpm dlx wrangler login`
2. Set the production secret: `pnpm dlx wrangler secret put TMDB_TOKEN`
3. Deploy the Worker: `pnpm dlx wrangler deploy`
4. Set `VITE_TMDB_PROXY_URL` to the deployed Worker origin when building CyPhim. Do not include `/3` and do not place `TMDB_TOKEN` in a Vite environment file.
