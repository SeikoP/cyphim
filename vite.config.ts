import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { lookup, Resolver, type LookupAddress, type LookupOptions } from "node:dns";
import https from "node:https";

const tauriDevHost = process.env.TAURI_DEV_HOST;
const viteHost = tauriDevHost || process.env.CY_PHIM_VITE_HOST || "0.0.0.0";
const vitePort = Number(process.env.CY_PHIM_VITE_PORT || 1420);
const hmrHost = process.env.CY_PHIM_VITE_HMR_HOST || tauriDevHost;
const hmrPort = Number(process.env.CY_PHIM_VITE_HMR_PORT || 1421);
const tmdbResolver = new Resolver();
tmdbResolver.setServers((process.env.CY_PHIM_TMDB_DNS_SERVERS || "8.8.8.8,1.1.1.1")
  .split(",")
  .map((server) => server.trim())
  .filter(Boolean));

const tmdbProxyAgent = new https.Agent({
  lookup: (hostname, options, callback) => {
    if (hostname !== "api.themoviedb.org") {
      lookup(hostname, options as LookupOptions, callback);
      return;
    }

    tmdbResolver.resolve4(hostname, (error, addresses) => {
      if (error || addresses.length === 0) {
        lookup(hostname, options as LookupOptions, callback);
        return;
      }

      if (typeof options === "object" && options.all) {
        callback(null, addresses.map((address) => ({ address, family: 4 }) satisfies LookupAddress));
        return;
      }

      callback(null, addresses[0], 4);
    });
  },
});

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/react") || id.includes("node_modules/react-dom") || id.includes("node_modules/react-router-dom")) {
            return "react-vendor";
          }
          if (id.includes("node_modules/@supabase/supabase-js")) {
            return "supabase-vendor";
          }
          if (id.includes("node_modules/hls.js")) {
            return "hls-vendor";
          }
          if (id.includes("node_modules/mpegts.js")) {
            return "mpegts-vendor";
          }
          return undefined;
        },
      },
    },
  },
  server: {
    host: viteHost,
    port: vitePort,
    strictPort: true,
    proxy: {
      "/__cyphim_tmdb": {
        target: "https://api.themoviedb.org",
        changeOrigin: true,
        agent: tmdbProxyAgent,
        rewrite: (path) => path.replace(/^\/__cyphim_tmdb/, "/3"),
      },
    },
    hmr: hmrHost
      ? {
          protocol: "ws",
          host: hmrHost,
          port: hmrPort,
          clientPort: hmrPort,
        }
      : undefined,
  },
  envPrefix: ["VITE_", "TAURI_", "CY_PHIM_"],
});
