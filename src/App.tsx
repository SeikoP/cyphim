import { useEffect } from "react";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { Header } from "./components/Header";
import { AuthProvider } from "./contexts/AuthContext";
import { SettingsProvider } from "./contexts/SettingsContext";
import { AuthPage } from "./pages/AuthPage";
import { CategoryPage } from "./pages/CategoryPage";
import { DownloadsPage } from "./pages/DownloadsPage";
import { HistoryPage } from "./pages/HistoryPage";
import { HomePage } from "./pages/HomePage";
import { MovieDetailPage } from "./pages/MovieDetailPage";
import { PlayerPage } from "./pages/PlayerPage";
import { RankingPage } from "./pages/RankingPage";
import { SearchPage } from "./pages/SearchPage";
import { SettingsPage } from "./pages/SettingsPage";
import { WatchlistPage } from "./pages/WatchlistPage";
import { startEpisodeNotifier, stopEpisodeNotifier } from "./services/episode-notifier";

function AppShell() {
  useEffect(() => {
    startEpisodeNotifier();
    // startAutoSync(); // Tạm tắt để debug
    return () => {
      stopEpisodeNotifier();
      // stopAutoSync();
    };
  }, []);

  return (
    <div className="min-h-screen bg-transparent">
      <Header />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/phim/:slug" element={<MovieDetailPage />} />
        <Route path="/player" element={<PlayerPage />} />
        <Route path="/tai-xuong" element={<DownloadsPage />} />
        <Route path="/lich-su" element={<HistoryPage />} />
        <Route path="/danh-sach-xem" element={<WatchlistPage />} />
        <Route path="/tim-kiem" element={<SearchPage />} />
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
    <AuthProvider>
      <SettingsProvider>
        <HashRouter>
          <AppShell />
        </HashRouter>
      </SettingsProvider>
    </AuthProvider>
  );
}

export default App;
