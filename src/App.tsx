import { Component, useEffect, type ErrorInfo, type ReactNode } from "react";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { Header } from "./components/Header";
import { AuthProvider } from "./contexts/AuthContext";
import { SettingsProvider } from "./contexts/SettingsContext";
import { REQUIRED_APP_ENV_KEYS } from "./lib/env";
import { AuthPage } from "./pages/AuthPage";
import { ActorPage } from "./pages/ActorPage";
import { CategoryPage } from "./pages/CategoryPage";
import { CatalogPage } from "./pages/CatalogPage";
import { DownloadsPage } from "./pages/DownloadsPage";
import { HistoryPage } from "./pages/HistoryPage";
import { HomePage } from "./pages/HomePage";
import { MovieDetailPage } from "./pages/MovieDetailPage";
import { PlayerPage } from "./pages/PlayerPage";
import { KeywordPage } from "./pages/KeywordPage";
import { RankingPage } from "./pages/RankingPage";
import { SearchPage } from "./pages/SearchPage";
import { SettingsPage } from "./pages/SettingsPage";
import { WatchlistPage } from "./pages/WatchlistPage";
import { startAppRuntimeServices } from "./runtime/bootstrap/app-bootstrap";

class AppErrorBoundary extends Component<{ children: ReactNode }, { errorMessage: string | null }> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { errorMessage: null };
  }

  static getDerivedStateFromError(error: unknown) {
    const message = error instanceof Error ? error.message : "Lỗi runtime không xác định.";
    return { errorMessage: message };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error("[app-error-boundary]", error, info);
  }

  render() {
    if (this.state.errorMessage) {
      return (
        <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, background: "#070b14", color: "#e5e7eb", fontFamily: "system-ui,-apple-system,'Segoe UI',sans-serif" }}>
          <div style={{ maxWidth: 760, width: "100%", background: "rgba(15,23,42,.82)", border: "1px solid rgba(148,163,184,.28)", borderRadius: 14, padding: 22, boxShadow: "0 12px 30px rgba(2,6,23,.45)" }}>
            <h1 style={{ margin: "0 0 10px", fontSize: 22, lineHeight: 1.3, color: "#f87171" }}>CyPhim gặp lỗi runtime</h1>
            <p style={{ margin: "0 0 8px", color: "#cbd5e1" }}>Ứng dụng đã khởi động nhưng bị lỗi trong lúc render hoặc mount.</p>
            <p style={{ margin: 0, color: "#94a3b8", wordBreak: "break-word" }}>{this.state.errorMessage}</p>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

function AppShell() {
  const bootstrapWarning =
    typeof window !== "undefined" ? window.__CYPHIM_BOOTSTRAP_WARNING__ : undefined;

  useEffect(() => {
    return startAppRuntimeServices();
  }, []);

  return (
    <div className="min-h-screen bg-transparent">
      {bootstrapWarning ? (
        <div style={{ padding: "10px 16px", background: "rgba(120,53,15,.82)", color: "#fde68a", borderBottom: "1px solid rgba(251,191,36,.25)", fontSize: 13 }}>
          {bootstrapWarning} Cần có đầy đủ các biến: {REQUIRED_APP_ENV_KEYS.join(", ")}
        </div>
      ) : null}
      <Header />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/danh-sach/:slug" element={<CatalogPage />} />
        <Route path="/dien-vien/:name" element={<ActorPage />} />
        <Route path="/phim/:slug" element={<MovieDetailPage />} />
        <Route path="/player" element={<PlayerPage />} />
        <Route path="/tai-xuong" element={<DownloadsPage />} />
        <Route path="/lich-su" element={<HistoryPage />} />
        <Route path="/danh-sach-xem" element={<WatchlistPage />} />
        <Route path="/tim-kiem" element={<SearchPage />} />
        <Route path="/tu-khoa/:keyword" element={<KeywordPage />} />
        <Route path="/cai-dat" element={<SettingsPage />} />
        <Route path="/the-loai/:slug" element={<CategoryPage type="the-loai" />} />
        <Route path="/quoc-gia/:slug" element={<CategoryPage type="quoc-gia" />} />
        <Route path="/auth" element={<AuthPage />} />
        <Route path="/xep-hang" element={<RankingPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  );
}

function App() {
  return (
    <AppErrorBoundary>
      <AuthProvider>
        <SettingsProvider>
          <HashRouter>
            <AppShell />
          </HashRouter>
        </SettingsProvider>
      </AuthProvider>
    </AppErrorBoundary>
  );
}

export default App;
