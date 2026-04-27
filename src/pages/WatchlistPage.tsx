import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { UI_CLASSNAMES } from "../lib/ui-config";
import { getEpisodeTrackerEntry, useEpisodeTrackerSnapshot } from "../runtime/content/episode-tracker";
import { decodeUnicode } from "../services/api";
import { cloudRemoveFavorite, cloudRemoveWatchHistory } from "../services/cloud";
import { getContinueWatching, onLibraryUpdated, removeContinueWatching, type ContinueWatchingItem } from "../services/library";
import { formatEpisodeLabel } from "../services/text";
import { cloudCreateWatchlist, cloudDeleteWatchlist, getLocalWatchlistsState, removeMovieFromWatchlist, syncWatchlistsWithCloud } from "../services/watchlists";
import type { Watchlist, WatchlistItem } from "../types/movie";

type WatchlistMap = Record<string, WatchlistItem[]>;
type ViewMode = "grid" | "list";
type StatusFilter = "all" | "watching" | "favorites" | "new";

interface SuggestedWatchlist {
  icon: string;
  name: string;
  description: string;
}

interface MovieCardState {
  continueItem: ContinueWatchingItem | null;
  watchedEpisodes: number;
  latestResumeLabel: string;
  hasNewEpisode: boolean;
  latestEpisodeLabel: string;
}

const SUGGESTED_WATCHLISTS: SuggestedWatchlist[] = [
  { icon: "⚡", name: "Hành động cuối tuần", description: "Các phim combat, tốc độ và nhịp xem cao." },
  { icon: "💘", name: "Lãng mạn chữa lành", description: "Tập hợp các phim tình cảm để xem nhẹ nhàng mỗi tối." },
  { icon: "🌸", name: "Anime đang theo dõi", description: "Gom các anime có tiến trình xem và tập mới cần bắt kịp." },
];

const WATCHLIST_ICONS = ["🎬", "📺", "✨", "🔥", "💘", "⚡", "🌸", "🧭"];

function formatRelativeDate(value?: string): string {
  if (!value) return "Vừa cập nhật";
  const timestamp = new Date(value).getTime();
  if (Number.isNaN(timestamp)) return "Vừa cập nhật";
  const diffMinutes = Math.max(0, Math.round((Date.now() - timestamp) / 60000));
  if (diffMinutes < 1) return "Vừa cập nhật";
  if (diffMinutes < 60) return `${diffMinutes} phút trước`;
  if (diffMinutes < 24 * 60) return `${Math.floor(diffMinutes / 60)} giờ trước`;
  return `${Math.floor(diffMinutes / (24 * 60))} ngày trước`;
}

function formatResumeLabel(item: ContinueWatchingItem | null): string {
  if (!item) return "Chưa xem";
  return `Resume ${Math.floor(Math.max(item.resumeTime ?? item.currentTime, 0))} giây`;
}

function getWatchlistDisplayIcon(watchlist: Watchlist, index: number): string {
  if (watchlist.name.trim().toLowerCase() === "yêu thích") return "❤";
  return WATCHLIST_ICONS[index % WATCHLIST_ICONS.length];
}

function getMovieCardState(movieSlug: string, continueItems: ContinueWatchingItem[]): MovieCardState {
  const relatedItems = continueItems.filter((item) => item.movieSlug === movieSlug);
  const latestItem = relatedItems[0] || null;
  const tracker = getEpisodeTrackerEntry(movieSlug);
  return {
    continueItem: latestItem,
    watchedEpisodes: relatedItems.length,
    latestResumeLabel: formatResumeLabel(latestItem),
    hasNewEpisode: Boolean(tracker?.hasNewEpisode),
    latestEpisodeLabel: tracker?.lastKnownEpisode ? formatEpisodeLabel(tracker.lastKnownEpisode) : "",
  };
}

export function WatchlistPage() {
  useEpisodeTrackerSnapshot();
  const { user } = useAuth();
  const [watchlists, setWatchlists] = useState<Watchlist[]>([]);
  const [itemsByList, setItemsByList] = useState<WatchlistMap>({});
  const [continueItems, setContinueItems] = useState<ContinueWatchingItem[]>([]);
  const [newName, setNewName] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [selectedIcon, setSelectedIcon] = useState(WATCHLIST_ICONS[0]);
  const [loading, setLoading] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const reload = async () => {
    setLoading(true);
    await syncWatchlistsWithCloud();
    const state = getLocalWatchlistsState();
    const grouped = state.items.reduce<WatchlistMap>((acc, item) => {
      if (!acc[item.watchlist_id]) acc[item.watchlist_id] = [];
      acc[item.watchlist_id].push(item);
      return acc;
    }, {});
    setWatchlists(state.watchlists);
    setItemsByList(grouped);
    setContinueItems(getContinueWatching());
    setLoading(false);
  };

  useEffect(() => {
    void reload();
  }, []);

  useEffect(() => {
    const syncLibrary = () => {
      setContinueItems(getContinueWatching());
    };
    syncLibrary();
    return onLibraryUpdated(syncLibrary);
  }, []);

  const totalItems = useMemo(
    () => Object.values(itemsByList).reduce((total, list) => total + list.length, 0),
    [itemsByList]
  );

  const watchingCount = useMemo(
    () => new Set(continueItems.map((item) => item.movieSlug)).size,
    [continueItems]
  );

  const newEpisodeCount = useMemo(
    () => Object.values(itemsByList)
      .flat()
      .filter((item, index, array) => array.findIndex((entry) => entry.movie_slug === item.movie_slug) === index)
      .filter((item) => Boolean(getEpisodeTrackerEntry(item.movie_slug)?.hasNewEpisode)).length,
    [itemsByList]
  );

  const onCreateWatchlist = async (nameOverride?: string, descriptionOverride?: string) => {
    const finalName = (nameOverride ?? newName).trim();
    const finalDescription = (descriptionOverride ?? newDescription).trim();
    if (!finalName) return;
    await cloudCreateWatchlist(finalName, finalDescription);
    setNewName("");
    setNewDescription("");
    await reload();
  };

  const onDeleteWatchlist = async (watchlist: Watchlist) => {
    if (watchlist.name === "Yêu thích") return;
    await cloudDeleteWatchlist(watchlist.id);
    await reload();
  };

  const onRemoveItem = async (watchlistId: string, movieSlug: string) => {
    const targetWatchlist = watchlists.find((watchlist) => watchlist.id === watchlistId);
    await removeMovieFromWatchlist(watchlistId, movieSlug);
    if (targetWatchlist?.name.trim().toLowerCase() === "yêu thích") {
      await cloudRemoveFavorite(movieSlug).catch(() => {
        // Không chặn UX nếu sync cloud tạm thời lỗi.
      });
    }
    await reload();
  };

  const onMarkWatched = (movieSlug: string) => {
    const relatedItem = continueItems.find((item) => item.movieSlug === movieSlug);
    if (!relatedItem) return;
    removeContinueWatching(relatedItem.movieSlug, relatedItem.episodeName);
    void cloudRemoveWatchHistory(relatedItem.movieSlug, relatedItem.episodeName).catch(() => {
      // Không chặn UX nếu sync cloud tạm thời lỗi.
    });
    setContinueItems(getContinueWatching());
  };

  const onShareWatchlist = async (watchlist: Watchlist) => {
    const shareUrl = `${window.location.origin}/danh-sach-xem?list=${encodeURIComponent(watchlist.id)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      // Không chặn UX nếu clipboard không khả dụng.
    }
  };

  const filteredWatchlists = useMemo(() => {
    return watchlists.map((watchlist) => {
      const allItems = itemsByList[watchlist.id] || [];
      const filteredItems = allItems.filter((item) => {
        const normalizedQuery = searchQuery.trim().toLowerCase();
        const matchesQuery =
          !normalizedQuery ||
          decodeUnicode(item.movie_name).toLowerCase().includes(normalizedQuery) ||
          decodeUnicode(item.origin_name || "").toLowerCase().includes(normalizedQuery);

        if (!matchesQuery) return false;

        const isFavoriteList = watchlist.name.trim().toLowerCase() === "yêu thích";
        const cardState = getMovieCardState(item.movie_slug, continueItems);

        switch (statusFilter) {
          case "watching":
            return Boolean(cardState.continueItem);
          case "favorites":
            return isFavoriteList;
          case "new":
            return cardState.hasNewEpisode;
          default:
            return true;
        }
      });

      return {
        watchlist,
        items: filteredItems,
        allItemsCount: allItems.length,
      };
    }).filter(({ items, allItemsCount }) => {
      if (!searchQuery.trim() && statusFilter === "all") return true;
      return items.length > 0 || allItemsCount === 0;
    });
  }, [continueItems, itemsByList, searchQuery, statusFilter, watchlists]);

  if (!user) {
    return (
      <section className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-8">
        <div className="cp-panel cp-reveal p-6 text-center">
          <p className="text-sm text-slate-300">Bạn cần đăng nhập để dùng danh sách xem đồng bộ cloud.</p>
          <Link to="/auth" className="cp-btn cp-btn-primary mt-4 inline-flex">Đăng nhập</Link>
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto w-full max-w-7xl space-y-5 px-4 py-6 sm:px-8">
      <div className={`cp-reveal p-4 sm:p-5 ${UI_CLASSNAMES.sectionPanel}`}>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="cp-eyebrow">Cloud Watchlists</p>
            <h1 className="cp-title-page">Danh sách xem</h1>
            <p className="cp-subtitle mt-1">
              Quản lý bộ sưu tập phim, tạo list theo mood hoặc thể loại, và tiếp tục xem trên nhiều thiết bị với trạng thái đồng bộ rõ ràng.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="cp-chip border-emerald-400/25 bg-emerald-500/10 text-emerald-200">☁ Đồng bộ thành công</span>
            <span className="cp-chip">{watchlists.length} danh sách · {totalItems} phim</span>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <article className="cp-compact-info-card p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Danh sách</p>
            <p className="mt-1 text-2xl font-bold text-white">{watchlists.length}</p>
            <p className="mt-1 text-xs text-slate-400">{watchlists.length} bộ sưu tập cá nhân</p>
          </article>
          <article className="cp-compact-info-card p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Đang theo dõi</p>
            <p className="mt-1 text-2xl font-bold text-white">{watchingCount}</p>
            <p className="mt-1 text-xs text-slate-400">Phim đang có tiến trình xem dở</p>
          </article>
          <article className="cp-compact-info-card p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Tập mới</p>
            <p className="mt-1 text-2xl font-bold text-white">{newEpisodeCount}</p>
            <p className="mt-1 text-xs text-slate-400">Phim có cập nhật mới trong list</p>
          </article>
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.05fr)_minmax(320px,0.95fr)]">
        <div className="cp-panel cp-reveal overflow-hidden p-4 sm:p-5" style={{ animationDelay: "40ms" }}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-white">Tạo danh sách mới</p>
              <p className="mt-1 text-xs text-slate-400">Đặt tên, gắn icon nhận diện và gom phim theo đúng ngữ cảnh xem của bạn.</p>
            </div>
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-2xl">
              {selectedIcon}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {WATCHLIST_ICONS.map((icon) => (
              <button
                key={icon}
                type="button"
                onClick={() => setSelectedIcon(icon)}
                className={`flex h-10 w-10 items-center justify-center rounded-2xl border text-lg transition ${
                  selectedIcon === icon
                    ? "border-cinema-accent/55 bg-cinema-accent/12 text-white"
                    : "border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:text-white"
                }`}
              >
                {icon}
              </button>
            ))}
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-[1.2fr_1fr]">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Ví dụ: Phim cuối tuần"
              className="cp-input"
            />
            <input
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              placeholder="Mô tả ngắn cho danh sách"
              className="cp-input"
            />
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => void onCreateWatchlist()} className="cp-btn cp-btn-primary">
              {selectedIcon} Tạo danh sách
            </button>
            <span className="text-xs text-slate-400">Danh sách sẽ đồng bộ lên cloud ngay khi tạo.</span>
          </div>
        </div>

        <div className="cp-panel cp-reveal p-4 sm:p-5" style={{ animationDelay: "80ms" }}>
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-white">Gợi ý tạo nhanh</p>
              <p className="mt-1 text-xs text-slate-400">Tạo list theo thể loại phổ biến chỉ với một chạm.</p>
            </div>
            <span className="cp-chip border-sky-400/25 bg-sky-500/10 text-sky-200">Smart</span>
          </div>

          <div className="mt-4 space-y-3">
            {SUGGESTED_WATCHLISTS.map((suggestion) => {
              const exists = watchlists.some((item) => item.name.toLowerCase() === suggestion.name.toLowerCase());
              return (
                <button
                  key={suggestion.name}
                  type="button"
                  onClick={() => void onCreateWatchlist(suggestion.name, suggestion.description)}
                  disabled={exists}
                  className={`flex w-full items-start gap-3 rounded-[1.2rem] border p-3 text-left transition ${
                    exists
                      ? "cursor-not-allowed border-white/10 bg-white/[0.03] text-slate-500"
                      : "border-white/10 bg-white/[0.04] hover:border-white/20 hover:bg-white/[0.06]"
                  }`}
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.05] text-xl">
                    {suggestion.icon}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-white">{suggestion.name}</span>
                    <span className="mt-1 block text-xs text-slate-400">{suggestion.description}</span>
                  </span>
                  <span className="cp-chip whitespace-nowrap text-[11px]">{exists ? "Đã có" : "Tạo nhanh"}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="cp-panel cp-reveal p-4 sm:p-5" style={{ animationDelay: "100ms" }}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Tìm phim trong danh sách..."
              className="cp-input min-w-[220px] sm:min-w-[280px]"
            />
            {([
              ["all", "Tất cả"],
              ["watching", "Đang xem"],
              ["favorites", "Yêu thích"],
              ["new", "Tập mới"],
            ] as Array<[StatusFilter, string]>).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`cp-chip border text-xs transition ${
                  statusFilter === key
                    ? "border-cinema-accent/60 bg-cinema-accent/15 text-white"
                    : "border-white/10 hover:border-white/30 hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              className={`cp-btn text-xs ${viewMode === "grid" ? "cp-btn-primary" : "cp-btn-ghost"}`}
            >
              Dạng lưới
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`cp-btn text-xs ${viewMode === "list" ? "cp-btn-primary" : "cp-btn-ghost"}`}
            >
              Dạng danh sách
            </button>
          </div>
        </div>
      </div>

      {loading && (
        <div className="cp-panel cp-reveal p-4 text-sm text-slate-300" style={{ animationDelay: "120ms" }}>
          Đang tải danh sách...
        </div>
      )}

      {!loading && watchlists.length === 0 && (
        <div className="cp-panel cp-reveal p-4 text-sm text-slate-300" style={{ animationDelay: "140ms" }}>
          Chưa có danh sách nào.
        </div>
      )}

      <div className="space-y-4">
        {filteredWatchlists.map(({ watchlist, items, allItemsCount }, watchlistIndex) => {
          const isFavoritesList = watchlist.name.trim().toLowerCase() === "yêu thích";
          return (
            <article key={watchlist.id} className="cp-panel cp-reveal overflow-hidden p-4 sm:p-5" style={{ animationDelay: `${160 + watchlistIndex * 55}ms` }}>
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`flex h-11 w-11 items-center justify-center rounded-2xl border text-xl ${
                      isFavoritesList
                        ? "border-rose-400/30 bg-rose-500/12 text-rose-200"
                        : "border-white/10 bg-white/[0.04] text-white"
                    }`}>
                      {getWatchlistDisplayIcon(watchlist, watchlistIndex)}
                    </span>
                    <div>
                      <h2 className={`cp-title-section !text-lg ${isFavoritesList ? "text-rose-100" : ""}`}>{watchlist.name}</h2>
                      <p className="cp-subtitle mt-1 !text-xs">
                        {watchlist.description || (isFavoritesList ? "Danh sách trái tim mặc định, ưu tiên hiển thị nổi bật." : "Bộ sưu tập phim được cá nhân hóa cho bạn.")}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                    <span className="cp-chip">{allItemsCount} phim</span>
                    <span className="cp-chip">Cập nhật {formatRelativeDate(watchlist.updated_at)}</span>
                    {isFavoritesList && <span className="cp-chip border-rose-400/30 bg-rose-500/10 text-rose-200">Danh sách nổi bật</span>}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => void onShareWatchlist(watchlist)} className="cp-btn cp-btn-ghost text-xs">
                    Chia sẻ danh sách
                  </button>
                  {watchlist.name !== "Yêu thích" && (
                    <button
                      type="button"
                      onClick={() => void onDeleteWatchlist(watchlist)}
                      className="cp-btn cp-btn-ghost text-xs"
                    >
                      Xóa danh sách
                    </button>
                  )}
                </div>
              </div>

              {items.length === 0 ? (
                <p className="text-sm text-slate-400">Danh sách này chưa có phim phù hợp với bộ lọc hiện tại.</p>
              ) : (
                <div className={viewMode === "grid" ? "grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3" : "space-y-3"}>
                  {items.map((item, itemIndex) => {
                    const cardState = getMovieCardState(item.movie_slug, continueItems);
                    const posterUrl = item.poster_url || "https://placehold.co/320x480/111827/e5e7eb?text=CyPhim";
                    const progressCopy = cardState.watchedEpisodes > 0
                      ? `Đã xem ${cardState.watchedEpisodes} tập`
                      : "Chưa có tiến trình xem";

                    return (
                      <div
                        key={item.id}
                        className={`cp-reveal overflow-hidden rounded-[1.35rem] border border-white/10 bg-white/[0.04] ${
                          viewMode === "list" ? "flex gap-4 p-3" : "p-3"
                        }`}
                        style={{ animationDelay: `${200 + itemIndex * 30}ms` }}
                      >
                        <div className={`${viewMode === "list" ? "w-[120px] shrink-0" : ""}`}>
                          <div className={`overflow-hidden rounded-[1.1rem] border border-white/10 bg-slate-900/80 ${viewMode === "list" ? "aspect-[2/3]" : "aspect-[4/5]"}`}>
                            <img src={posterUrl} alt={decodeUnicode(item.movie_name)} className="h-full w-full object-cover" />
                          </div>
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="line-clamp-2 text-sm font-semibold text-white">{decodeUnicode(item.movie_name)}</p>
                              {item.origin_name && <p className="mt-1 text-xs text-slate-400">{decodeUnicode(item.origin_name)}</p>}
                            </div>
                            {cardState.hasNewEpisode && cardState.latestEpisodeLabel && (
                              <span className="cp-chip border-amber-400/30 bg-amber-500/10 text-amber-200">
                                Tập mới: {cardState.latestEpisodeLabel}
                              </span>
                            )}
                          </div>

                          <div className="mt-3 flex flex-wrap gap-2 text-xs">
                            <span className="cp-chip">{progressCopy}</span>
                            <span className="cp-chip">{cardState.latestResumeLabel}</span>
                            <span className="cp-chip border-sky-400/25 bg-sky-500/10 text-sky-200">☁ Cloud sync</span>
                          </div>

                          <div className="mt-4 flex flex-wrap gap-2">
                            <Link to={`/phim/${item.movie_slug}`} className="cp-btn cp-btn-primary text-xs">
                              Xem tiếp
                            </Link>
                            <button type="button" onClick={() => onMarkWatched(item.movie_slug)} className="cp-btn cp-btn-ghost text-xs">
                              Đã xem
                            </button>
                            <button
                              type="button"
                              onClick={() => void onRemoveItem(watchlist.id, item.movie_slug)}
                              className="cp-btn cp-btn-ghost text-xs"
                            >
                              Bỏ lưu
                            </button>
                            <button type="button" onClick={() => void onShareWatchlist(watchlist)} className="cp-btn cp-btn-ghost text-xs">
                              Chia sẻ danh sách
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
