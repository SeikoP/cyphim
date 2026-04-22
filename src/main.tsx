import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
import { REQUIRED_APP_ENV_KEYS, validateAppEnv } from "./lib/env";

function showBootstrapError(message: string): void {
  const root = document.getElementById("root");
  if (!root) return;

  root.innerHTML = `
    <div style="min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:#070b14;color:#e5e7eb;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;">
      <div style="max-width:680px;width:100%;background:rgba(15,23,42,.82);border:1px solid rgba(148,163,184,.28);border-radius:14px;padding:22px;box-shadow:0 12px 30px rgba(2,6,23,.45);">
        <h1 style="margin:0 0 10px;font-size:22px;line-height:1.3;color:#f87171;">Không thể khởi động CyPhim</h1>
        <p style="margin:0 0 8px;color:#cbd5e1;">Ứng dụng gặp lỗi cấu hình môi trường.</p>
        <p style="margin:0 0 8px;color:#94a3b8;word-break:break-word;">${message}</p>
        <p style="margin:0;color:#94a3b8;">Cần có đầy đủ các biến: ${REQUIRED_APP_ENV_KEYS.join(", ")}</p>
      </div>
    </div>
  `;
}

try {
  validateAppEnv();
} catch (error) {
  const message = error instanceof Error ? error.message : "Lỗi khởi động không xác định.";
  console.error("[bootstrap]", message, error);
  showBootstrapError(message);
  throw error;
}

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
