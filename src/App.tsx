import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./contexts/AuthContext";
import { Header } from "./components/Header";
import { CategoryPage } from "./pages/CategoryPage";
import { HomePage } from "./pages/HomePage";
import { MovieDetailPage } from "./pages/MovieDetailPage";
import { PlayerPage } from "./pages/PlayerPage";
import { SearchPage } from "./pages/SearchPage";
import { AuthPage } from "./pages/AuthPage";
import { HistoryPage } from "./pages/HistoryPage";
import { RankingPage } from "./pages/RankingPage";

function AppShell() {
  return (
    <div className="min-h-screen bg-transparent">
      <Header />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/phim/:slug" element={<MovieDetailPage />} />
        <Route path="/player" element={<PlayerPage />} />
        <Route path="/lich-su" element={<HistoryPage />} />
        <Route path="/tim-kiem" element={<SearchPage />} />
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
      <HashRouter>
        <AppShell />
      </HashRouter>
    </AuthProvider>
  );
}

export default App;
