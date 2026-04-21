import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
import { validateAppEnv } from "./lib/env";

validateAppEnv();

// Xóa cache TMDB cũ (v1, v2) để tránh phục vụ dữ liệu stale
(function purgeStaleTmdbCache() {
  try {
    const stalePatterns = ["tmdb_trending_v1", "tmdb_trending_section_v2_", "tmdb_ranking_v1_", "tmdb_ranking_v2_"];
    const toDelete: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && stalePatterns.some((p) => key.startsWith(p))) toDelete.push(key);
    }
    toDelete.forEach((k) => localStorage.removeItem(k));
  } catch { /* bỏ qua nếu localStorage không khả dụng */ }
})();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
