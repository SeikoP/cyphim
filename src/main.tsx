import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
import "./features/android-design-system/android-design-system.css";
import type { BootstrapSnapshot } from "./runtime/bootstrap/app-bootstrap";
import { getRequiredEnvSummary, initializeAppBootstrap } from "./runtime/bootstrap/app-bootstrap";

let bootstrapSnapshot: BootstrapSnapshot | null = null;

function getOrCreateBootstrapOverlay(): HTMLDivElement {
  let overlay = document.getElementById("cyphim-bootstrap-overlay") as HTMLDivElement | null;
  if (overlay) {
    return overlay;
  }

  overlay = document.createElement("div");
  overlay.id = "cyphim-bootstrap-overlay";
  overlay.style.position = "fixed";
  overlay.style.inset = "0";
  overlay.style.zIndex = "99999";
  overlay.style.display = "none";
  document.body.appendChild(overlay);
  return overlay;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function showBootstrapError(message: string): void {
  const overlay = getOrCreateBootstrapOverlay();
  const envWarning = bootstrapSnapshot?.warningMessage;

  overlay.innerHTML = `
    <div style="min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:#070b14;color:#e5e7eb;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;">
      <div style="max-width:760px;width:100%;background:rgba(15,23,42,.9);border:1px solid rgba(148,163,184,.28);border-radius:14px;padding:22px;box-shadow:0 12px 30px rgba(2,6,23,.45);">
        <h1 style="margin:0 0 10px;font-size:22px;line-height:1.3;color:#f87171;">CyPhim gặp lỗi runtime</h1>
        <p style="margin:0 0 8px;color:#cbd5e1;">Bootstrap đã bắt được lỗi, nhưng nguyên nhân gốc không nhất thiết là cấu hình môi trường.</p>
        <p style="margin:0 0 8px;color:#94a3b8;word-break:break-word;">${escapeHtml(message)}</p>
        ${envWarning ? `<p style="margin:0 0 8px;color:#fbbf24;word-break:break-word;">${escapeHtml(envWarning)}</p>` : ""}
        <p style="margin:0;color:#94a3b8;">Biến bắt buộc cho cloud: ${getRequiredEnvSummary()}</p>
      </div>
    </div>
  `;
  overlay.style.display = "block";
}

bootstrapSnapshot = initializeAppBootstrap({ showFatalError: showBootstrapError });

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
