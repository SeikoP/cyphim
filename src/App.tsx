import { Component, Suspense, lazy, useEffect, useState, type ErrorInfo, type ReactNode } from "react";
import { HashRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { AuthProvider } from "./contexts/AuthContext";
import { SettingsProvider } from "./contexts/SettingsContext";
import { RouteRecoveryBoundary } from "./components/RouteRecoveryBoundary";
import { RouteRecoveryPanel } from "./components/RouteRecoveryPanel";
import { AppUpdatePrompt } from "./components/AppUpdatePrompt";
import { isAndroidDesignSystemRoute } from "./features/android-design-system/android-design-scope";
import { REQUIRED_APP_ENV_KEYS } from "./lib/env";
import { importWithRetry } from "./lib/lazy-with-retry";
import { getAppChromeRouteState } from "./lib/app-chrome";
import { startAppRuntimeServices } from "./runtime/bootstrap/app-bootstrap";
import { runtimeLogger } from "./runtime/core/logger";
import { useRuntimeStatus } from "./runtime/status/runtime-status";
import { RouteScrollRestoration } from "./runtime/navigation/RouteScrollRestoration";

const Header = lazy(() => importWithRetry("Header", () => import("./components/Header")).then((module) => ({ default: module.Header })));
const HomePage = lazy(() => importWithRetry("HomePage", () => import("./pages/HomePage")).then((module) => ({ default: module.HomePage })));
const CatalogPage = lazy(() => importWithRetry("CatalogPage", () => import("./pages/CatalogPage")).then((module) => ({ default: module.CatalogPage })));
const ActorPage = lazy(() => importWithRetry("ActorPage", () => import("./pages/ActorPage")).then((module) => ({ default: module.ActorPage })));
const MovieDetailPage = lazy(() => importWithRetry("MovieDetailPage", () => import("./pages/MovieDetailPage")).then((module) => ({ default: module.MovieDetailPage })));
const PlayerPage = lazy(() => importWithRetry("PlayerPage", () => import("./pages/PlayerPage")).then((module) => ({ default: module.PlayerPage })));
const DownloadsPage = lazy(() => importWithRetry("DownloadsPage", () => import("./pages/DownloadsPage")).then((module) => ({ default: module.DownloadsPage })));
const HistoryPage = lazy(() => importWithRetry("HistoryPage", () => import("./pages/HistoryPage")).then((module) => ({ default: module.HistoryPage })));
const WatchlistPage = lazy(() => importWithRetry("WatchlistPage", () => import("./pages/WatchlistPage")).then((module) => ({ default: module.WatchlistPage })));
const SearchPage = lazy(() => importWithRetry("SearchPage", () => import("./pages/SearchPage")).then((module) => ({ default: module.SearchPage })));
const KeywordPage = lazy(() => importWithRetry("KeywordPage", () => import("./pages/KeywordPage")).then((module) => ({ default: module.KeywordPage })));
const SettingsPage = lazy(() => importWithRetry("SettingsPage", () => import("./pages/SettingsPage")).then((module) => ({ default: module.SettingsPage })));
const AccountHubPage = lazy(() => importWithRetry("AccountHubPage", () => import("./pages/AccountHubPage")).then((module) => ({ default: module.AccountHubPage })));
const CategoryPage = lazy(() => importWithRetry("CategoryPage", () => import("./pages/CategoryPage")).then((module) => ({ default: module.CategoryPage })));
const AuthPage = lazy(() => importWithRetry("AuthPage", () => import("./pages/AuthPage")).then((module) => ({ default: module.AuthPage })));
const RankingPage = lazy(() => importWithRetry("RankingPage", () => import("./pages/RankingPage")).then((module) => ({ default: module.RankingPage })));
const AdminDashboardPage = lazy(() => importWithRetry("AdminDashboardPage", () => import("./pages/AdminDashboardPage")).then((module) => ({ default: module.AdminDashboardPage })));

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
    runtimeLogger.error("app.error-boundary", error, {
      area: "app-shell",
      componentStack: info.componentStack,
    });
  }

  render() {
    if (this.state.errorMessage) {
      return (
        <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, background: "#070b14", color: "#e5e7eb", fontFamily: "system-ui,-apple-system,'Segoe UI',sans-serif" }}>
          <div style={{ maxWidth: 760, width: "100%", background: "rgba(15,23,42,.82)", border: "1px solid rgba(148,163,184,.28)", borderRadius: 14, padding: 22, boxShadow: "0 12px 30px rgba(2,6,23,.45)" }}>
            <h1 style={{ margin: "0 0 10px", fontSize: 22, lineHeight: 1.3, color: "#f87171" }}>CyPhim gặp lỗi runtime</h1>
            <p style={{ margin: "0 0 8px", color: "#cbd5e1" }}>Ứng dụng gặp lỗi nghiêm trọng ngay ở tầng shell hoặc bootstrap.</p>
            <p style={{ margin: 0, color: "#94a3b8", wordBreak: "break-word" }}>{this.state.errorMessage}</p>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

declare global {
  interface Window {
    __CYPHIM_APP_READY__?: boolean;
  }
}

type RuntimeErrorEventDetail = {
  message: string;
};

function RouteFallback() {
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-8">
      <div className="cp-detail-section p-5 text-sm text-slate-300">Đang tải giao diện...</div>
    </div>
  );
}

export function AppShell() {
  const navigate = useNavigate();
  const [routeRecoveryNonce, setRouteRecoveryNonce] = useState(0);
  const [routeRecoveryMessage, setRouteRecoveryMessage] = useState<string | null>(null);
  const bootstrapWarning =
    typeof window !== "undefined" ? window.__CYPHIM_BOOTSTRAP_WARNING__ : undefined;
  const runtimeStatus = useRuntimeStatus();
  const location = useLocation();
  const isAndroidCompact = runtimeStatus?.config.uiProfile === "android-compact";
  const routeChrome = getAppChromeRouteState(location.pathname);
  const showBottomNav = isAndroidCompact && routeChrome.showBottomNav;
  const showHeader = !routeChrome.hideHeader || (!isAndroidCompact && routeChrome.showDesktopTitlebar);
  const useAndroidDesignSystem = isAndroidCompact && isAndroidDesignSystemRoute(location.pathname);
  const shellStyle = isAndroidCompact
    ? {
        ["--cp-android-header-offset" as string]: routeChrome.showAndroidStickySearch ? "8.15rem" : "4.85rem",
      }
    : undefined;

  useEffect(() => {
    window.__CYPHIM_APP_READY__ = true;
    return startAppRuntimeServices();
  }, []);

  useEffect(() => {
    const onRuntimeError = (event: Event) => {
      const detail = (event as CustomEvent<RuntimeErrorEventDetail>).detail;
      setRouteRecoveryMessage(detail?.message || "Màn hình hiện tại vừa gặp lỗi runtime.");
    };

    window.addEventListener("cyphim:runtime-error", onRuntimeError as EventListener);
    return () => {
      window.removeEventListener("cyphim:runtime-error", onRuntimeError as EventListener);
      window.__CYPHIM_APP_READY__ = false;
    };
  }, []);

  const routeRecoveryResetKey = `${location.pathname}${location.search}:${routeRecoveryNonce}`;
  const routeRenderKey = location.pathname === "/player"
    ? `${location.pathname}:${routeRecoveryNonce}`
    : routeRecoveryResetKey;
  const handleRouteRecoveryError = (message: string) => {
    setRouteRecoveryMessage(message);
  };
  const retryCurrentRoute = () => {
    setRouteRecoveryMessage(null);
    setRouteRecoveryNonce((value) => value + 1);
  };
  const recoverToHome = () => {
    setRouteRecoveryMessage(null);
    setRouteRecoveryNonce((value) => value + 1);
    navigate("/");
  };

  const withRouteRecovery = (element: ReactNode) => (
    <RouteRecoveryBoundary
      resetKey={routeRecoveryResetKey}
      onError={({ message }) => handleRouteRecoveryError(message)}
    >
      {element}
    </RouteRecoveryBoundary>
  );

  return (
    <div
      className={`min-h-screen bg-transparent ${isAndroidCompact ? "cp-app-shell cp-app-shell--android" : "cp-app-shell cp-app-shell--desktop"} ${useAndroidDesignSystem ? "cp-app-shell--android-design" : ""} ${showBottomNav ? "cp-app-shell--bottom-nav" : ""}`}
      style={shellStyle}
    >
      <RouteScrollRestoration />
      {bootstrapWarning ? (
        <div style={{ padding: "10px 16px", background: "rgba(92,51,24,.82)", color: "#f8ddb0", borderBottom: "1px solid rgba(216,162,76,.25)", fontSize: 13 }}>
          {bootstrapWarning} Cần có đầy đủ các biến: {REQUIRED_APP_ENV_KEYS.join(", ")}
        </div>
      ) : null}
      {showHeader && (
        <Suspense fallback={<div className="h-16" />}>
          <Header />
        </Suspense>
      )}
      <AppUpdatePrompt />
      <main className={showBottomNav ? "cp-app-shell__content cp-app-shell__content--with-bottom-nav" : "cp-app-shell__content"}>
        {routeRecoveryMessage ? (
          <RouteRecoveryPanel
            message={routeRecoveryMessage}
            onRetry={retryCurrentRoute}
            onGoHome={recoverToHome}
          />
        ) : (
          <Suspense fallback={<RouteFallback />}>
            <Routes key={routeRenderKey}>
              <Route path="/" element={withRouteRecovery(<HomePage />)} />
              <Route path="/danh-sach/:slug" element={withRouteRecovery(<CatalogPage />)} />
              <Route path="/dien-vien/:name" element={withRouteRecovery(<ActorPage />)} />
              <Route path="/phim/:slug" element={withRouteRecovery(<MovieDetailPage />)} />
              <Route path="/player" element={withRouteRecovery(<PlayerPage />)} />
              <Route path="/tai-xuong" element={withRouteRecovery(<DownloadsPage />)} />
              <Route path="/lich-su" element={withRouteRecovery(<HistoryPage />)} />
              <Route path="/danh-sach-xem" element={withRouteRecovery(<WatchlistPage />)} />
              <Route path="/tim-kiem" element={withRouteRecovery(<SearchPage />)} />
              <Route path="/tu-khoa/:keyword" element={withRouteRecovery(<KeywordPage />)} />
              <Route path="/cai-dat" element={withRouteRecovery(<SettingsPage />)} />
              <Route path="/tai-khoan" element={withRouteRecovery(<AccountHubPage />)} />
              <Route path="/the-loai/:slug" element={withRouteRecovery(<CategoryPage type="the-loai" />)} />
              <Route path="/quoc-gia/:slug" element={withRouteRecovery(<CategoryPage type="quoc-gia" />)} />
              <Route path="/auth" element={withRouteRecovery(<AuthPage />)} />
              <Route path="/xep-hang" element={withRouteRecovery(<RankingPage />)} />
              <Route path="/admin/*" element={withRouteRecovery(<AdminDashboardPage />)} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        )}
      </main>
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
