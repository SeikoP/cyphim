import { Component, Suspense, lazy, useEffect, type ErrorInfo, type ReactNode } from "react";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./contexts/AuthContext";
import { SettingsProvider } from "./contexts/SettingsContext";
import { REQUIRED_APP_ENV_KEYS } from "./lib/env";
import { startAppRuntimeServices } from "./runtime/bootstrap/app-bootstrap";

const Header = lazy(() => import("./components/Header").then((module) => ({ default: module.Header })));
const HomePage = lazy(() => import("./pages/HomePage").then((module) => ({ default: module.HomePage })));
const CatalogPage = lazy(() => import("./pages/CatalogPage").then((module) => ({ default: module.CatalogPage })));
const ActorPage = lazy(() => import("./pages/ActorPage").then((module) => ({ default: module.ActorPage })));
const MovieDetailPage = lazy(() => import("./pages/MovieDetailPage").then((module) => ({ default: module.MovieDetailPage })));
const PlayerPage = lazy(() => import("./pages/PlayerPage").then((module) => ({ default: module.PlayerPage })));
const DownloadsPage = lazy(() => import("./pages/DownloadsPage").then((module) => ({ default: module.DownloadsPage })));
const HistoryPage = lazy(() => import("./pages/HistoryPage").then((module) => ({ default: module.HistoryPage })));
const WatchlistPage = lazy(() => import("./pages/WatchlistPage").then((module) => ({ default: module.WatchlistPage })));
const SearchPage = lazy(() => import("./pages/SearchPage").then((module) => ({ default: module.SearchPage })));
const KeywordPage = lazy(() => import("./pages/KeywordPage").then((module) => ({ default: module.KeywordPage })));
const SettingsPage = lazy(() => import("./pages/SettingsPage").then((module) => ({ default: module.SettingsPage })));
const CategoryPage = lazy(() => import("./pages/CategoryPage").then((module) => ({ default: module.CategoryPage })));
const AuthPage = lazy(() => import("./pages/AuthPage").then((module) => ({ default: module.AuthPage })));
const RankingPage = lazy(() => import("./pages/RankingPage").then((module) => ({ default: module.RankingPage })));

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

function RouteFallback() {
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-8">
      <div className="cp-detail-section p-5 text-sm text-slate-300">Đang tải giao diện...</div>
    </div>
  );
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
        <div style={{ padding: "10px 16px", background: "rgba(92,51,24,.82)", color: "#f8ddb0", borderBottom: "1px solid rgba(216,162,76,.25)", fontSize: 13 }}>
          {bootstrapWarning} Cần có đầy đủ các biến: {REQUIRED_APP_ENV_KEYS.join(", ")}
        </div>
      ) : null}
      <Suspense fallback={<div className="h-16" />}>
        <Header />
      </Suspense>
      <Suspense fallback={<RouteFallback />}>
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
      </Suspense>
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
