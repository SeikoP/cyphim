import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const tauriDevHost = process.env.TAURI_DEV_HOST;
const viteHost = tauriDevHost || process.env.CY_PHIM_VITE_HOST || "0.0.0.0";
const vitePort = Number(process.env.CY_PHIM_VITE_PORT || 1420);
const hmrHost = process.env.CY_PHIM_VITE_HMR_HOST || tauriDevHost;
const hmrPort = Number(process.env.CY_PHIM_VITE_HMR_PORT || 1421);

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          "react-vendor": ["react", "react-dom", "react-router-dom"],
          "supabase-vendor": ["@supabase/supabase-js"],
          "hls-vendor": ["hls.js/light"],
          "mpegts-vendor": ["mpegts.js"],
        },
      },
    },
  },
  server: {
    host: viteHost,
    port: vitePort,
    strictPort: true,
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
