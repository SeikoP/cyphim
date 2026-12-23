import { Link } from "react-router-dom";
import { getContinueProgressPercent } from "../../services/continue-progress";
import type { ContinueWatchingItem } from "../../services/library";
import type { OfflineDownloadItem } from "../../services/offline-downloads";
import { getPosterUrl } from "../../services/poster";
import { decodeUnicode, formatEpisodeLabel } from "../../services/text";
import type { Movie } from "../../types/movie";
import { buildResumePlayerLink } from "../player-route";

export type ActiveLibraryTab = "favorites" | "downloads" | "history";

interface AccountHubCompactProfileProps {
  isLoggedIn: boolean;
  isAdminUser: boolean;
  accountIdentity: string;
  accountInitial: string;
  lastSyncLabel: string;
  syncing: boolean;
  syncMessage: string;
  onManualSync: () => void;
  cloudStatusLabel: string;
  cloudStatusClassName: string;
  cloudSyncHealthLabel: string;
  cloudSyncHealthClassName: string;
  watchHistorySyncLabel: string;
  watchHistorySyncClassName: string;
  favorites: Movie[];
  downloads: OfflineDownloadItem[];
  continueItems: ContinueWatchingItem[];
  activeLibraryTab: ActiveLibraryTab;
  onActiveLibraryTabChange: (tab: ActiveLibraryTab) => void;
  onRemoveFavorite: (movie: Movie) => void;
  onSignOut: () => void;
}

export default function AccountHubCompactProfile({
  isLoggedIn,
  isAdminUser,
  accountIdentity,
  accountInitial,
  lastSyncLabel,
  syncing,
  syncMessage,
  onManualSync,
  cloudStatusLabel,
  cloudStatusClassName,
  cloudSyncHealthLabel,
  cloudSyncHealthClassName,
  watchHistorySyncLabel,
  watchHistorySyncClassName,
  favorites,
  downloads,
  continueItems,
  activeLibraryTab,
  onActiveLibraryTabChange,
  onRemoveFavorite,
  onSignOut,
}: AccountHubCompactProfileProps) {
  const downloadCount = downloads.length;
  const completedDownloadPercent =
    downloadCount === 0
      ? 0
      : Math.round(
          (downloads.filter((item) => item.status === "completed").length / downloadCount) * 100
        );

  return (
    <section className="mx-auto w-full max-w-3xl px-3 pb-6 pt-3 font-jakarta">
      <div className="cp-reveal relative overflow-hidden rounded-2xl border border-white/10 bg-cinema-surface shadow-panel">
        <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-cinema-accent/15 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-8 -left-12 h-32 w-32 rounded-full bg-cinema-amber/15 blur-2xl" />
        <div className="relative p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="relative shrink-0">
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-tr from-cinema-amber via-cinema-accent to-white/70 p-[2px] shadow-[0_8px_24px_-4px_rgba(229,9,20,0.35)]">
                  <div className="flex h-full w-full items-center justify-center rounded-full bg-cinema-bg text-xl font-black text-white">
                    {accountInitial}
                  </div>
                </div>
                <span className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-cinema-amber text-[10px] text-black shadow-sm">
                  <span aria-hidden="true" className="material-symbols-outlined text-[12px]" style={{ fontVariationSettings: "'FILL' 1" }}>stars</span>
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <h1 className="truncate font-sora text-lg font-bold text-white">{accountIdentity}</h1>
                  {isLoggedIn && <span aria-hidden="true" className="material-symbols-outlined text-cinema-accent text-[18px]" style={{ fontVariationSettings: "'FILL' 1" }}>verified</span>}
                </div>
                <p className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${isLoggedIn ? "bg-cinema-amber/15 text-amber-100" : "bg-white/[0.08] text-slate-200"}`}>
                  <span aria-hidden="true" className="material-symbols-outlined text-[12px]" style={{ fontVariationSettings: "'FILL' 1" }}>workspace_premium</span>
                  {isLoggedIn ? "Đã đăng nhập" : "Khách"}
                </p>
                <p className="mt-1.5 truncate text-xs text-cinema-muted">{lastSyncLabel}</p>
              </div>
            </div>
            {isLoggedIn ? (
              <button
                type="button"
                onClick={onManualSync}
                disabled={syncing}
                aria-label="Đồng bộ thư viện"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-white transition active:scale-95 disabled:opacity-50"
              >
                <span aria-hidden="true" className={`material-symbols-outlined text-[18px] ${syncing ? "animate-spin" : ""}`}>sync</span>
              </button>
            ) : (
              <Link to="/auth" className="cp-btn cp-btn-primary min-h-9 shrink-0 px-3 text-xs">Đăng nhập</Link>
            )}
          </div>
          {syncMessage && <p className="mt-3 text-xs text-slate-200">{syncMessage}</p>}
        </div>
      </div>

      <div className="mt-3 rounded-xl border border-white/10 bg-cinema-surface p-2.5">
        <div className="flex items-center justify-between px-1 pb-1.5">
          <span className="text-[11px] font-semibold text-cinema-muted">Trạng thái tài khoản</span>
          <span className="font-badge-tech text-[10px] uppercase tracking-wider text-cinema-accent">
            {isLoggedIn ? "Đã đăng nhập" : "Khách"}
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <span className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${cloudStatusClassName}`}>{cloudStatusLabel}</span>
          <span className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${cloudSyncHealthClassName}`}>{cloudSyncHealthLabel}</span>
          <span className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${watchHistorySyncClassName}`}>{watchHistorySyncLabel}</span>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2">
        <Link to="/danh-sach-xem" className="group relative flex flex-col justify-between rounded-xl border border-white/10 bg-cinema-surface p-2.5 transition active:scale-[0.98]">
          <div className="flex items-center justify-between text-cinema-muted">
            <span aria-hidden="true" className="material-symbols-outlined text-cinema-accent text-[18px]" style={{ fontVariationSettings: "'FILL' 1" }}>favorite</span>
            <span className="font-badge-tech text-[10px] text-amber-100">{favorites.length}</span>
          </div>
          <div className="mt-1.5">
            <p className="text-xl font-bold text-white">{favorites.length}</p>
            <p className="truncate text-[11px] text-cinema-muted">Phim yêu thích</p>
          </div>
        </Link>
        <Link to="/tai-xuong" className="group relative flex flex-col justify-between rounded-xl border border-white/10 bg-cinema-surface p-2.5 transition active:scale-[0.98]">
          <div className="flex items-center justify-between text-cinema-muted">
            <span aria-hidden="true" className="material-symbols-outlined text-cinema-amber text-[18px]">download_for_offline</span>
            <span className="font-badge-tech text-[10px] text-amber-100">{completedDownloadPercent}%</span>
          </div>
          <div className="mt-1.5">
            <p className="text-xl font-bold text-white">{downloadCount}</p>
            <p className="truncate text-[11px] text-cinema-muted">Đã tải xuống</p>
          </div>
          <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-white/[0.1]">
            <div className="h-full rounded-full bg-cinema-accent" style={{ width: `${completedDownloadPercent}%` }} />
          </div>
        </Link>
        <Link to="/lich-su" className="group relative flex flex-col justify-between rounded-xl border border-white/10 bg-cinema-surface p-2.5 transition active:scale-[0.98]">
          <div className="flex items-center justify-between text-cinema-muted">
            <span aria-hidden="true" className="material-symbols-outlined text-[18px] text-white" style={{ fontVariationSettings: "'FILL' 1" }}>history</span>
            <span className="font-badge-tech text-[10px] text-amber-100">{continueItems.length}</span>
          </div>
          <div className="mt-1.5">
            <p className="text-xl font-bold text-white">{continueItems.length}</p>
            <p className="truncate text-[11px] text-cinema-muted">Lịch sử xem</p>
          </div>
        </Link>
      </div>

      <section className="mt-4">
        <div className="flex items-center justify-between gap-3 px-1">
          <h2 className="font-sora text-[15px] font-semibold text-white">Thư viện của bạn</h2>
          <Link
            to={activeLibraryTab === "favorites" ? "/danh-sach-xem" : activeLibraryTab === "downloads" ? "/tai-xuong" : "/lich-su"}
            className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full px-2 text-[11px] font-semibold text-cinema-accent active:opacity-75"
          >
            Xem tất cả
            <span aria-hidden="true" className="material-symbols-outlined text-[15px]">arrow_forward</span>
          </Link>
        </div>
        <div className="mt-2 grid w-full grid-cols-3 gap-1 rounded-xl border border-white/10 bg-black/25 p-1" role="tablist" aria-label="Thư viện">
            <button type="button" role="tab" aria-selected={activeLibraryTab === "favorites"} onClick={() => onActiveLibraryTabChange("favorites")} className={`flex min-h-10 min-w-0 items-center justify-center gap-1 rounded-lg px-2 text-center text-[11px] font-semibold leading-tight transition ${activeLibraryTab === "favorites" ? "bg-white/[0.12] text-white shadow-sm" : "text-cinema-muted"}`}>
              Danh sách của tôi
              <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-cinema-accent px-1 font-badge-tech text-[9px] text-white">{favorites.length}</span>
            </button>
            <button type="button" role="tab" aria-selected={activeLibraryTab === "downloads"} onClick={() => onActiveLibraryTabChange("downloads")} className={`flex min-h-10 min-w-0 items-center justify-center gap-1 rounded-lg px-2 text-center text-[11px] font-semibold leading-tight transition ${activeLibraryTab === "downloads" ? "bg-white/[0.12] text-white shadow-sm" : "text-cinema-muted"}`}>
              Đã tải xuống
              <span className="font-badge-tech text-[10px] text-cinema-muted">{downloadCount}</span>
            </button>
            <button type="button" role="tab" aria-selected={activeLibraryTab === "history"} onClick={() => onActiveLibraryTabChange("history")} className={`min-h-10 min-w-0 rounded-lg px-2 text-center text-[11px] font-semibold leading-tight transition ${activeLibraryTab === "history" ? "bg-white/[0.12] text-white shadow-sm" : "text-cinema-muted"}`}>
              Lịch sử xem
            </button>
        </div>

        {activeLibraryTab === "favorites" && (
          favorites.length === 0 ? (
            <div className="mt-3 rounded-2xl border border-dashed border-white/10 bg-white/[0.03] p-6 text-center">
              <p className="text-sm text-slate-400">Chưa có phim yêu thích nào.</p>
              <Link to="/danh-sach/phim-moi-cap-nhat" className="cp-btn cp-btn-primary mt-4 text-xs">Khám phá phim ngay</Link>
            </div>
          ) : (
            <div className="mt-3 grid grid-cols-2 gap-3">
              {favorites.slice(0, 6).map((movie) => {
                const title = decodeUnicode(movie.name || movie.origin_name || movie.slug);
                const rating = movie.imdb?.vote_average ?? movie.tmdb?.vote_average;
                const meta = [movie.year, movie.quality ? decodeUnicode(movie.quality) : "", movie.current_episode ? formatEpisodeLabel(movie.current_episode) : ""]
                  .filter(Boolean)
                  .join(" • ");
                return (
                  <div key={movie.slug} className="group relative">
                    <Link to={`/phim/${movie.slug}`} className="block overflow-hidden rounded-xl border border-white/10 bg-cinema-bg">
                      <div className="relative aspect-[2/3]">
                        {getPosterUrl(movie) ? (
                          <img src={getPosterUrl(movie)} alt={title} loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
                        ) : (
                          <div className="h-full w-full bg-white/[0.04]" />
                        )}
                        <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/20" />
                        <div className="absolute left-2 top-2 flex flex-col items-start gap-1">
                          {movie.quality && <span className="rounded bg-black/60 px-1.5 py-0.5 font-badge-tech text-[9px] uppercase text-white backdrop-blur-md">{decodeUnicode(movie.quality)}</span>}
                          {movie.lang && <span className="rounded bg-cinema-accent px-1.5 py-0.5 font-badge-tech text-[9px] uppercase text-white">{decodeUnicode(movie.lang)}</span>}
                        </div>
                        <div className="absolute inset-x-2 bottom-2">
                          <span className="flex w-full items-center justify-center gap-1 rounded-full bg-cinema-accent px-2 py-1.5 text-[11px] font-semibold text-white shadow-[0_4px_16px_rgba(229,9,20,0.35)]">
                            <span aria-hidden="true" className="material-symbols-outlined text-[14px]" style={{ fontVariationSettings: "'FILL' 1" }}>play_arrow</span>
                            Xem ngay
                          </span>
                        </div>
                      </div>
                    </Link>
                    <button
                      type="button"
                      onClick={() => onRemoveFavorite(movie)}
                      aria-label={`Bỏ yêu thích ${title}`}
                      className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white/70 backdrop-blur-md transition hover:text-red-300 active:scale-90"
                    >
                      <span aria-hidden="true" className="material-symbols-outlined text-[14px]">close</span>
                    </button>
                    <div className="mt-2">
                      <h3 className="line-clamp-2 text-[13px] font-semibold leading-snug text-white">{title}</h3>
                      <div className="mt-1 flex items-center gap-1.5">
                        {rating != null && (
                          <span className="shrink-0 rounded bg-cinema-amber px-1.5 py-0.5 font-badge-tech text-[10px] font-bold text-black">{rating.toFixed(1)}</span>
                        )}
                        <span className="truncate text-[10px] text-cinema-muted">{meta}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        )}

        {activeLibraryTab === "downloads" && (
          downloads.length === 0 ? (
            <p className="mt-3 rounded-2xl border border-dashed border-white/10 bg-white/[0.03] p-6 text-center text-sm text-slate-400">Chưa có phim nào được tải xuống.</p>
          ) : (
            <div className="mt-3 space-y-2">
              {downloads.slice(0, 5).map((item) => {
                const statusLabel = item.status === "completed" ? "Đã tải" : item.status === "failed" ? "Lỗi" : item.progressPercent != null ? `Đang tải ${item.progressPercent}%` : "Đang tải";
                const statusTone = item.status === "completed"
                  ? "border-emerald-400/25 bg-emerald-500/10 text-emerald-200"
                  : item.status === "failed"
                    ? "border-red-400/25 bg-red-500/10 text-red-200"
                    : "border-amber-400/25 bg-amber-500/10 text-amber-200";
                return (
                  <div key={item.id} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-2.5">
                    <div className="h-14 w-10 shrink-0 overflow-hidden rounded-lg bg-slate-900">
                      {item.posterUrl ? <img src={item.posterUrl} alt="" loading="lazy" className="h-full w-full object-cover" /> : null}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-semibold text-white">{decodeUnicode(item.movieName)}</p>
                      <p className="truncate text-xs text-cinema-muted">{formatEpisodeLabel(item.episodeName)}</p>
                    </div>
                    <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusTone}`}>{statusLabel}</span>
                  </div>
                );
              })}
            </div>
          )
        )}

        {activeLibraryTab === "history" && (
          continueItems.length === 0 ? (
            <p className="mt-3 rounded-2xl border border-dashed border-white/10 bg-white/[0.03] p-6 text-center text-sm text-slate-400">Chưa có mốc xem nào để tiếp tục.</p>
          ) : (
            <div className="mt-3 space-y-2">
              {continueItems.slice(0, 5).map((item) => {
                const percent = getContinueProgressPercent(item);
                const poster = item.posterUrl || item.thumbUrl || "";
                return (
                  <Link
                    key={`${item.movieSlug}-${item.episodeName}`}
                    to={buildResumePlayerLink(item)}
                    className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-2.5 transition hover:border-white/20"
                  >
                    <div className="h-14 w-10 shrink-0 overflow-hidden rounded-lg bg-slate-900">
                      {poster ? <img src={poster} alt="" loading="lazy" className="h-full w-full object-cover" /> : null}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-semibold text-white">{decodeUnicode(item.movieName)}</p>
                      <p className="truncate text-xs text-cinema-muted">{formatEpisodeLabel(item.episodeName)}</p>
                      {percent != null && (
                        <div className="mt-1 h-0.5 w-full overflow-hidden rounded-full bg-white/[0.1]">
                          <div className="h-full rounded-full bg-cinema-accent" style={{ width: `${percent}%` }} />
                        </div>
                      )}
                    </div>
                    <span aria-hidden="true" className="material-symbols-outlined text-[18px] text-cinema-muted">chevron_right</span>
                  </Link>
                );
              })}
            </div>
          )
        )}
      </section>

      <section className="mt-4">
        <h2 className="px-1 font-sora text-[15px] font-semibold text-white">Tùy chọn & Hệ thống</h2>
        <div className="mt-2 overflow-hidden rounded-2xl border border-white/10 bg-cinema-surface">
          <Link to="/cai-dat?tab=playback" className="flex items-center justify-between gap-3 p-3 transition hover:bg-white/[0.04]">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/[0.07] text-cinema-accent">
                <span aria-hidden="true" className="material-symbols-outlined text-[20px]">tune</span>
              </div>
              <div className="min-w-0">
                <p className="truncate text-[13px] font-semibold text-white">Cài đặt phát & âm thanh</p>
                <p className="truncate text-xs text-cinema-muted">Tự động phát, nguồn phát, chất lượng</p>
              </div>
            </div>
            <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-cinema-muted">chevron_right</span>
          </Link>
          <div className="mx-3 h-px bg-white/[0.08]" />
          <Link to="/cai-dat" className="flex items-center justify-between gap-3 p-3 transition hover:bg-white/[0.04]">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/[0.07] text-sky-300">
                <span aria-hidden="true" className="material-symbols-outlined text-[20px]">settings</span>
              </div>
              <div className="min-w-0">
                <p className="truncate text-[13px] font-semibold text-white">Cài đặt ứng dụng</p>
                <p className="truncate text-xs text-cinema-muted">Thông báo phim mới, giao diện</p>
              </div>
            </div>
            <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-cinema-muted">chevron_right</span>
          </Link>
          <div className="mx-3 h-px bg-white/[0.08]" />
          <Link to="/xep-hang" className="flex items-center justify-between gap-3 p-3 transition hover:bg-white/[0.04]">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/[0.07] text-cinema-amber">
                <span aria-hidden="true" className="material-symbols-outlined text-[20px]">leaderboard</span>
              </div>
              <div className="min-w-0">
                <p className="truncate text-[13px] font-semibold text-white">Bảng xếp hạng</p>
                <p className="truncate text-xs text-cinema-muted">IMDb & xu hướng phim</p>
              </div>
            </div>
            <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-cinema-muted">chevron_right</span>
          </Link>
          {isAdminUser && (
            <>
              <div className="mx-3 h-px bg-white/[0.08]" />
              <Link to="/admin" className="flex items-center justify-between gap-3 p-3 transition hover:bg-white/[0.04]">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/[0.07] text-emerald-300">
                    <span aria-hidden="true" className="material-symbols-outlined text-[20px]">admin_panel_settings</span>
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-semibold text-white">Quản trị</p>
                    <p className="truncate text-xs text-cinema-muted">Diagnostics & charts</p>
                  </div>
                </div>
                <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-cinema-muted">chevron_right</span>
              </Link>
            </>
          )}
        </div>
        {isLoggedIn && (
          <button
            type="button"
            onClick={onSignOut}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl border border-red-500/30 bg-red-500/10 py-3 text-sm font-semibold text-red-200 transition active:scale-[0.99]"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[20px]">logout</span>
            Đăng xuất tài khoản
          </button>
        )}
      </section>
    </section>
  );
}
