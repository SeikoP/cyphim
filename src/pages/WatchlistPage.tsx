import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { UI_CLASSNAMES } from "../lib/ui-config";
import { getEpisodeTrackerEntry, useEpisodeTrackerSnapshot } from "../runtime/content/episode-tracker";
import { useRuntimeStatus } from "../runtime/status/runtime-status";
import { decodeUnicode } from "../services/api";
import { cloudRemoveWatchHistory } from "../services/cloud";
import { getContinueWatching, onLibraryUpdated, removeContinueWatching, type ContinueWatchingItem } from "../services/library";
import { formatEpisodeLabel } from "../services/text";
import {
  addMovieToWatchlist,
  cloudCreateWatchlist,
  cloudDeleteWatchlist,
  copyWatchlistItems,
  getLocalWatchlistsState,
  moveWatchlistItems,
  removeMovieFromWatchlist,
  removeWatchlistItems,
  reorderWatchlistItems,
  reorderWatchlists,
  syncWatchlistsWithCloud,
  updateWatchlist,
} from "../services/watchlists";
import type { Movie, Watchlist, WatchlistItem } from "../types/movie";

type WatchlistMap = Record<string, WatchlistItem[]>;
type ViewMode = "grid" | "list";
type WorkspaceMode = "browse" | "organize" | "prioritize";
type WorkspaceFilter = "all" | "continue" | "new" | "idle";
type WorkspaceSort = "manual" | "recent" | "title" | "year" | "progress";

interface WatchlistTemplate {
  icon: string;
  accent: string;
  name: string;
  description: string;
  sortLabel: string;
}

interface CollectionInsight {
  item: WatchlistItem;
  continueItem: ContinueWatchingItem | null;
  watchedEpisodes: number;
  hasNewEpisode: boolean;
  latestEpisodeLabel: string;
  latestActivityLabel: string;
  ctaLabel: string;
  ctaHref: string;
  priorityScore: number;
}

const WATCHLIST_ICONS = ["🎬", "📺", "✨", "🔥", "💘", "⚡", "🌸", "🧭"];
const WATCHLIST_ACCENTS = ["ember", "gold", "ocean", "jade", "rose", "violet"];

const WATCHLIST_TEMPLATES: WatchlistTemplate[] = [
  { icon: "📡", accent: "jade", name: "Đang theo dõi", description: "Những series cần quay lại liên tục để bắt nhịp tập mới.", sortLabel: "Ưu tiên tập mới" },
  { icon: "🌙", accent: "ember", name: "Xem cuối tuần", description: "Danh sách thư giãn để mở nhanh mỗi tối hoặc cuối tuần.", sortLabel: "Mới thêm trước" },
  { icon: "🌸", accent: "rose", name: "Anime", description: "Tập hợp anime dài tập, dễ theo dõi và quản lý progress.", sortLabel: "Theo thứ tự tay" },
  { icon: "🏁", accent: "gold", name: "Phim dài cần cày", description: "Những phim nhiều tập cần ưu tiên tiến độ xem dở.", sortLabel: "Ưu tiên progress" },
  { icon: "🪄", accent: "ocean", name: "Muốn xem sau", description: "Kho phim save lại để quyết định xem sau mà không bị quên.", sortLabel: "A-Z" },
  { icon: "🏡", accent: "violet", name: "Xem cùng gia đình", description: "Các phim dễ chia sẻ và mở nhanh cho buổi xem chung.", sortLabel: "Mới thêm trước" },
];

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
  if (!item) return "Chưa bắt đầu";
  return `Resume ${Math.floor(Math.max(item.resumeTime ?? item.currentTime, 0))} giây`;
}

function getWatchlistDisplayIcon(watchlist: Watchlist, index: number): string {
  if (watchlist.list_type === "system") return watchlist.icon || "❤";
  return watchlist.icon || WATCHLIST_ICONS[index % WATCHLIST_ICONS.length];
}

function getWatchlistAccentClass(accent = "ember"): string {
  if (accent === "gold") return "border-amber-400/30 bg-amber-500/10 text-amber-100";
  if (accent === "ocean") return "border-sky-400/30 bg-sky-500/10 text-sky-100";
  if (accent === "jade") return "border-emerald-400/30 bg-emerald-500/10 text-emerald-100";
  if (accent === "rose") return "border-rose-400/30 bg-rose-500/10 text-rose-100";
  if (accent === "violet") return "border-fuchsia-400/30 bg-fuchsia-500/10 text-fuchsia-100";
  return "border-cinema-accent/35 bg-cinema-accent/12 text-white";
}

function toMovieFromItem(item: WatchlistItem): Movie {
  return {
    slug: item.movie_slug,
    name: item.movie_name,
    poster_url: item.poster_url,
    thumb_url: item.thumb_url,
    origin_name: item.origin_name,
    current_episode: item.current_episode,
    episode_current: item.episode_current,
    year: item.year,
  };
}

function buildInsight(item: WatchlistItem, continueItems: ContinueWatchingItem[]): CollectionInsight {
  const relatedItems = continueItems.filter((entry) => entry.movieSlug === item.movie_slug);
  const latestContinueItem = relatedItems[0] || null;
  const tracker = getEpisodeTrackerEntry(item.movie_slug);
  const hasNewEpisode = Boolean(tracker?.hasNewEpisode);
  const latestEpisodeLabel = tracker?.lastKnownEpisode ? formatEpisodeLabel(tracker.lastKnownEpisode) : "";
  const watchedEpisodes = relatedItems.length;
  const latestActivityLabel = formatRelativeDate(latestContinueItem?.updatedAt ? new Date(latestContinueItem.updatedAt).toISOString() : item.updated_at || item.saved_at || item.added_at);

  let ctaLabel = "Mở chi tiết";
  const ctaHref = `/phim/${item.movie_slug}`;
  if (hasNewEpisode) {
    ctaLabel = "Xem tập mới";
  } else if (latestContinueItem) {
    ctaLabel = "Xem tiếp";
  } else if (item.current_episode || item.episode_current) {
    ctaLabel = "Xem từ đầu";
  }

  const priorityScore =
    (hasNewEpisode ? 300 : 0) +
    (latestContinueItem ? 200 : 0) +
    Math.min(50, watchedEpisodes * 5);

  return {
    item,
    continueItem: latestContinueItem,
    watchedEpisodes,
    hasNewEpisode,
    latestEpisodeLabel,
    latestActivityLabel,
    ctaLabel,
    ctaHref,
    priorityScore,
  };
}

export function WatchlistPage() {
  useEpisodeTrackerSnapshot();
  const { user } = useAuth();
  const runtimeStatus = useRuntimeStatus();
  const isAndroidCompact = runtimeStatus?.config.uiProfile === "android-compact";
  const [searchParams, setSearchParams] = useSearchParams();
  const [watchlists, setWatchlists] = useState<Watchlist[]>([]);
  const [itemsByList, setItemsByList] = useState<WatchlistMap>({});
  const [continueItems, setContinueItems] = useState<ContinueWatchingItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeWatchlistId, setActiveWatchlistId] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>("browse");
  const [workspaceSearch, setWorkspaceSearch] = useState("");
  const [workspaceFilter, setWorkspaceFilter] = useState<WorkspaceFilter>("all");
  const [workspaceSort, setWorkspaceSort] = useState<WorkspaceSort>("manual");
  const [selectedMovieSlugs, setSelectedMovieSlugs] = useState<string[]>([]);
  const [bulkTargetWatchlistId, setBulkTargetWatchlistId] = useState("");
  const [createName, setCreateName] = useState("");
  const [createDescription, setCreateDescription] = useState("");
  const [createIcon, setCreateIcon] = useState(WATCHLIST_ICONS[0]);
  const [createAccent, setCreateAccent] = useState(WATCHLIST_ACCENTS[0]);
  const [createPrivate, setCreatePrivate] = useState(false);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editPrivacy, setEditPrivacy] = useState(false);

  const reload = useCallback(async () => {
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
    const requestedListId = searchParams.get("list") || "";
    if (requestedListId && state.watchlists.some((watchlist) => watchlist.id === requestedListId)) {
      setActiveWatchlistId(requestedListId);
    } else if (!activeWatchlistId && state.watchlists.length > 0) {
      setActiveWatchlistId(state.watchlists[0].id);
    }
    setLoading(false);
  }, [activeWatchlistId, searchParams]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    const syncLibrary = () => {
      setContinueItems(getContinueWatching());
    };
    syncLibrary();
    return onLibraryUpdated(syncLibrary);
  }, []);

  useEffect(() => {
    const requestedListId = searchParams.get("list") || "";
    if (requestedListId && watchlists.some((watchlist) => watchlist.id === requestedListId)) {
      setActiveWatchlistId(requestedListId);
      return;
    }
    if (!activeWatchlistId && watchlists.length > 0) {
      setActiveWatchlistId(watchlists[0].id);
    }
  }, [activeWatchlistId, searchParams, watchlists]);

  const activeWatchlist = useMemo(
    () => watchlists.find((watchlist) => watchlist.id === activeWatchlistId) || watchlists[0] || null,
    [activeWatchlistId, watchlists]
  );

  useEffect(() => {
    if (!activeWatchlist) return;
    setEditName(activeWatchlist.name);
    setEditDescription(activeWatchlist.description || "");
    setEditPrivacy(Boolean(activeWatchlist.is_private));
    setBulkTargetWatchlistId(
      watchlists.find((watchlist) => watchlist.id !== activeWatchlist.id && watchlist.list_type !== "system")?.id || ""
    );
  }, [activeWatchlist, watchlists]);

  const totalItems = useMemo(
    () => Object.values(itemsByList).reduce((total, list) => total + list.length, 0),
    [itemsByList]
  );

  const allUniqueItems = useMemo(() => {
    const deduped = new Map<string, WatchlistItem>();
    Object.values(itemsByList).flat().forEach((item) => {
      if (!deduped.has(item.movie_slug)) deduped.set(item.movie_slug, item);
    });
    return Array.from(deduped.values());
  }, [itemsByList]);

  const totalContinueMovies = useMemo(
    () => new Set(continueItems.map((item) => item.movieSlug)).size,
    [continueItems]
  );

  const totalNewEpisodes = useMemo(
    () => allUniqueItems.filter((item) => Boolean(getEpisodeTrackerEntry(item.movie_slug)?.hasNewEpisode)).length,
    [allUniqueItems]
  );

  const activeItems = useMemo(
    () => (activeWatchlist ? itemsByList[activeWatchlist.id] || [] : []),
    [activeWatchlist, itemsByList]
  );

  const collectionInsights = useMemo(
    () => activeItems.map((item) => buildInsight(item, continueItems)),
    [activeItems, continueItems]
  );

  const visibleInsights = useMemo(() => {
    const normalizedQuery = workspaceSearch.trim().toLowerCase();
    let next = collectionInsights.filter((entry) => {
      const matchesQuery =
        !normalizedQuery ||
        decodeUnicode(entry.item.movie_name).toLowerCase().includes(normalizedQuery) ||
        decodeUnicode(entry.item.origin_name || "").toLowerCase().includes(normalizedQuery);
      if (!matchesQuery) return false;

      if (workspaceFilter === "continue") return Boolean(entry.continueItem);
      if (workspaceFilter === "new") return entry.hasNewEpisode;
      if (workspaceFilter === "idle") return !entry.continueItem && !entry.hasNewEpisode;
      return true;
    });

    next = [...next].sort((left, right) => {
      if (workspaceSort === "recent") {
        return (right.item.updated_at || right.item.saved_at || right.item.added_at || "").localeCompare(
          left.item.updated_at || left.item.saved_at || left.item.added_at || ""
        );
      }
      if (workspaceSort === "title") {
        return decodeUnicode(left.item.movie_name).localeCompare(decodeUnicode(right.item.movie_name), "vi");
      }
      if (workspaceSort === "year") {
        return (right.item.year ?? 0) - (left.item.year ?? 0);
      }
      if (workspaceSort === "progress") {
        return right.priorityScore - left.priorityScore;
      }
      return (left.item.sort_order ?? Number.MAX_SAFE_INTEGER) - (right.item.sort_order ?? Number.MAX_SAFE_INTEGER);
    });

    return next;
  }, [collectionInsights, workspaceFilter, workspaceSearch, workspaceSort]);

  const nextUpInsights = useMemo(
    () => visibleInsights.filter((entry) => Boolean(entry.continueItem)).slice(0, isAndroidCompact ? 2 : 4),
    [isAndroidCompact, visibleInsights]
  );

  const newEpisodeInsights = useMemo(
    () => visibleInsights.filter((entry) => entry.hasNewEpisode).slice(0, isAndroidCompact ? 2 : 4),
    [isAndroidCompact, visibleInsights]
  );

  const recentlySavedInsights = useMemo(
    () =>
      [...visibleInsights]
        .sort((left, right) => (right.item.saved_at || right.item.added_at || "").localeCompare(left.item.saved_at || left.item.added_at || ""))
        .slice(0, isAndroidCompact ? 2 : 4),
    [isAndroidCompact, visibleInsights]
  );

  const abandonedInsights = useMemo(
    () =>
      visibleInsights
        .filter((entry) => !entry.hasNewEpisode && !entry.continueItem)
        .slice(0, isAndroidCompact ? 2 : 4),
    [isAndroidCompact, visibleInsights]
  );

  const onCreateWatchlist = async (template?: WatchlistTemplate) => {
    const finalName = clampValue(template?.name || createName);
    const finalDescription = clampValue(template?.description || createDescription);
    if (!finalName) return;
    await cloudCreateWatchlist(finalName, finalDescription, {
      icon: template?.icon || createIcon,
      accent: template?.accent || createAccent,
      is_private: createPrivate,
    });
    setCreateName("");
    setCreateDescription("");
    setCreatePrivate(false);
    await reload();
  };

  const onApplyCollectionEdit = async () => {
    if (!activeWatchlist || activeWatchlist.list_type === "system") return;
    await updateWatchlist(activeWatchlist.id, {
      name: clampValue(editName) || activeWatchlist.name,
      description: clampValue(editDescription),
      is_private: editPrivacy,
    });
    await reload();
  };

  const onDeleteWatchlist = async () => {
    if (!activeWatchlist || activeWatchlist.list_type === "system") return;
    await cloudDeleteWatchlist(activeWatchlist.id);
    setActiveWatchlistId("");
    await reload();
  };

  const onShareWatchlist = async (watchlist: Watchlist) => {
    const shareUrl = `${window.location.origin}/danh-sach-xem?list=${encodeURIComponent(watchlist.id)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      // no-op
    }
  };

  const onMarkWatched = (movieSlug: string) => {
    const relatedItem = continueItems.find((item) => item.movieSlug === movieSlug);
    if (!relatedItem) return;
    removeContinueWatching(relatedItem.movieSlug, relatedItem.episodeName);
    void cloudRemoveWatchHistory(relatedItem.movieSlug, relatedItem.episodeName).catch(() => {});
    setContinueItems(getContinueWatching());
  };

  const onQuickMoveCollection = async (watchlistId: string, direction: -1 | 1) => {
    const customLists = watchlists.filter((watchlist) => watchlist.list_type !== "system");
    const currentIndex = customLists.findIndex((watchlist) => watchlist.id === watchlistId);
    if (currentIndex < 0) return;
    const targetIndex = currentIndex + direction;
    if (targetIndex < 0 || targetIndex >= customLists.length) return;
    const reordered = [...customLists];
    const [moved] = reordered.splice(currentIndex, 1);
    reordered.splice(targetIndex, 0, moved);
    await reorderWatchlists(reordered.map((item) => item.id));
    await reload();
  };

  const toggleSelectedMovie = (movieSlug: string) => {
    setSelectedMovieSlugs((prev) => (prev.includes(movieSlug) ? prev.filter((value) => value !== movieSlug) : [...prev, movieSlug]));
  };

  const clearSelection = () => setSelectedMovieSlugs([]);

  const onBulkMove = async (copy = false) => {
    if (!activeWatchlist || !bulkTargetWatchlistId || selectedMovieSlugs.length === 0) return;
    if (copy) {
      await copyWatchlistItems({
        fromWatchlistId: activeWatchlist.id,
        toWatchlistId: bulkTargetWatchlistId,
        movieSlugs: selectedMovieSlugs,
        copy: true,
      });
    } else {
      await moveWatchlistItems({
        fromWatchlistId: activeWatchlist.id,
        toWatchlistId: bulkTargetWatchlistId,
        movieSlugs: selectedMovieSlugs,
      });
    }
    clearSelection();
    await reload();
  };

  const onBulkRemove = async () => {
    if (!activeWatchlist || selectedMovieSlugs.length === 0) return;
    await removeWatchlistItems(activeWatchlist.id, selectedMovieSlugs);
    clearSelection();
    await reload();
  };

  const onPriorityMoveItem = async (movieSlug: string, direction: -1 | 1) => {
    if (!activeWatchlist) return;
    const ordered = visibleInsights.map((entry) => entry.item.movie_slug);
    const currentIndex = ordered.indexOf(movieSlug);
    const targetIndex = currentIndex + direction;
    if (currentIndex < 0 || targetIndex < 0 || targetIndex >= ordered.length) return;
    const next = [...ordered];
    const [moved] = next.splice(currentIndex, 1);
    next.splice(targetIndex, 0, moved);
    await reorderWatchlistItems({ watchlistId: activeWatchlist.id, orderedMovieSlugs: next });
    await reload();
  };

  const onQuickAddTemplateToCollection = async (template: WatchlistTemplate) => {
    await onCreateWatchlist(template);
  };

  const onSaveItemForLater = async (entry: CollectionInsight) => {
    const destination = watchlists.find((watchlist) => watchlist.name === "Muốn xem sau");
    if (!destination) {
      const created = await cloudCreateWatchlist("Muốn xem sau", "Kho phim save lại để xem sau.", {
        icon: "🪄",
        accent: "ocean",
        is_private: false,
      });
      if (created) {
        await addMovieToWatchlist(created.id, toMovieFromItem(entry.item));
      }
    } else {
      await addMovieToWatchlist(destination.id, toMovieFromItem(entry.item));
    }
    await reload();
  };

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
      <div className={`cp-reveal overflow-hidden p-5 sm:p-6 ${UI_CLASSNAMES.sectionPanel}`}>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-3xl">
            <p className="cp-eyebrow">Watchlist Hub</p>
            <h1 className="cp-title-page">Danh sách xem</h1>
            <p className="cp-subtitle mt-2">
              Từ nơi lưu phim đơn giản, giờ đây phần này trở thành hub quản lý bộ sưu tập: theo dõi tiến trình, dọn backlog,
              sắp xếp collection và quyết định nhanh xem gì tiếp theo.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="cp-chip border-emerald-400/25 bg-emerald-500/10 text-emerald-200">☁ Local-first + cloud sync</span>
            <span className="cp-chip">{watchlists.length} collections</span>
            <span className="cp-chip">{totalItems} mục phim</span>
          </div>
        </div>

        <div className="mt-5 grid gap-3 md:grid-cols-4">
          <article className="cp-compact-info-card p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Collection</p>
            <p className="mt-1 text-2xl font-bold text-white">{watchlists.length}</p>
            <p className="mt-1 text-xs text-slate-400">Không gian quản lý riêng theo nhu cầu xem.</p>
          </article>
          <article className="cp-compact-info-card p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Next Up</p>
            <p className="mt-1 text-2xl font-bold text-white">{totalContinueMovies}</p>
            <p className="mt-1 text-xs text-slate-400">Phim đang có tiến trình xem dở.</p>
          </article>
          <article className="cp-compact-info-card p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Cần bắt kịp</p>
            <p className="mt-1 text-2xl font-bold text-white">{totalNewEpisodes}</p>
            <p className="mt-1 text-xs text-slate-400">Collection chứa phim có tập mới.</p>
          </article>
          <article className="cp-compact-info-card p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Trọng tâm hiện tại</p>
            <p className="mt-1 text-lg font-bold text-white">{activeWatchlist?.name || "Chưa chọn"}</p>
            <p className="mt-1 text-xs text-slate-400">Workspace chi tiết chỉ tập trung vào một collection.</p>
          </article>
        </div>
      </div>

      <div className={`grid gap-5 ${isAndroidCompact ? "" : "xl:grid-cols-[300px_minmax(0,1fr)]"}`}>
        <aside className="space-y-5">
          <div className="cp-panel cp-reveal p-4 sm:p-5" style={{ animationDelay: "40ms" }}>
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-white">Tạo collection mới</p>
                <p className="mt-1 text-xs text-slate-400">Quick-create để mở một workspace mới ngay trong hub.</p>
              </div>
              <span className={`inline-flex h-11 w-11 items-center justify-center rounded-2xl border ${getWatchlistAccentClass(createAccent)}`}>
                {createIcon}
              </span>
            </div>

            <div className="mt-4 grid gap-3">
              <input value={createName} onChange={(event) => setCreateName(event.target.value)} placeholder="Tên collection" className="cp-input" />
              <input value={createDescription} onChange={(event) => setCreateDescription(event.target.value)} placeholder="Mô tả collection" className="cp-input" />
              <div className="flex flex-wrap gap-2">
                {WATCHLIST_ICONS.map((icon) => (
                  <button
                    key={icon}
                    type="button"
                    onClick={() => setCreateIcon(icon)}
                    className={`flex h-10 w-10 items-center justify-center rounded-2xl border text-lg transition ${
                      createIcon === icon ? "border-cinema-accent/60 bg-cinema-accent/12 text-white" : "border-white/10 bg-white/[0.03] text-slate-300"
                    }`}
                  >
                    {icon}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                {WATCHLIST_ACCENTS.map((accent) => (
                  <button
                    key={accent}
                    type="button"
                    onClick={() => setCreateAccent(accent)}
                    className={`cp-chip border ${createAccent === accent ? getWatchlistAccentClass(accent) : "border-white/10"}`}
                  >
                    {accent}
                  </button>
                ))}
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-300">
                <input type="checkbox" checked={createPrivate} onChange={(event) => setCreatePrivate(event.target.checked)} />
                Collection riêng tư
              </label>
              <button type="button" onClick={() => void onCreateWatchlist()} className="cp-btn cp-btn-primary">
                Tạo collection
              </button>
            </div>
          </div>

          <div className="cp-panel cp-reveal p-4 sm:p-5" style={{ animationDelay: "60ms" }}>
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-white">Template đáng dùng</p>
                <p className="mt-1 text-xs text-slate-400">Seed nhanh collection theo workflow xem thực tế.</p>
              </div>
              <span className="cp-chip border-sky-400/25 bg-sky-500/10 text-sky-200">Curated</span>
            </div>
            <div className="mt-4 space-y-3">
              {WATCHLIST_TEMPLATES.map((template) => {
                const exists = watchlists.some((item) => item.name.toLowerCase() === template.name.toLowerCase());
                return (
                  <button
                    key={template.name}
                    type="button"
                    disabled={exists}
                    onClick={() => void onQuickAddTemplateToCollection(template)}
                    className={`flex w-full items-start gap-3 rounded-[1.2rem] border p-3 text-left transition ${
                      exists ? "cursor-not-allowed border-white/10 bg-white/[0.03] text-slate-500" : "border-white/10 bg-white/[0.04] hover:border-white/20"
                    }`}
                  >
                    <span className={`flex h-11 w-11 items-center justify-center rounded-2xl border ${getWatchlistAccentClass(template.accent)}`}>
                      {template.icon}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-white">{template.name}</span>
                      <span className="mt-1 block text-xs text-slate-400">{template.description}</span>
                      <span className="mt-2 inline-flex rounded-full border border-white/10 px-2 py-1 text-[11px] text-slate-300">
                        {template.sortLabel}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="cp-panel cp-reveal p-4 sm:p-5" style={{ animationDelay: "80ms" }}>
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-white">Collections</p>
                <p className="mt-1 text-xs text-slate-400">Chọn một collection để mở workspace quản lý sâu.</p>
              </div>
              <span className="cp-chip">{watchlists.length}</span>
            </div>

            <div className={`mt-4 ${isAndroidCompact ? "flex gap-2 overflow-x-auto pb-1" : "space-y-2"}`}>
              {watchlists.map((watchlist, index) => {
                const active = activeWatchlist?.id === watchlist.id;
                const itemCount = itemsByList[watchlist.id]?.length || 0;
                return (
                  <div
                    key={watchlist.id}
                    className={`text-left ${isAndroidCompact ? "min-w-[220px]" : "w-full"} rounded-[1.2rem] border p-3 transition ${
                      active ? "border-cinema-accent/45 bg-cinema-accent/10" : "border-white/10 bg-white/[0.03] hover:border-white/20"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <button
                        type="button"
                        aria-label={`Mở collection ${watchlist.name}`}
                        onClick={() => {
                          setActiveWatchlistId(watchlist.id);
                          setSearchParams((prev) => {
                            const next = new URLSearchParams(prev);
                            next.set("list", watchlist.id);
                            return next;
                          });
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className={`flex h-10 w-10 items-center justify-center rounded-2xl border ${getWatchlistAccentClass(watchlist.accent)}`}>
                              {getWatchlistDisplayIcon(watchlist, index)}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-white">{watchlist.name}</p>
                              <p className="mt-1 text-xs text-slate-400">{itemCount} phim · {formatRelativeDate(watchlist.updated_at)}</p>
                            </div>
                          </div>
                          {!isAndroidCompact && (
                            <p className="mt-2 line-clamp-2 text-xs text-slate-400">
                              {watchlist.description || (watchlist.list_type === "system" ? "Collection hệ thống luôn sẵn sàng để quay lại nhanh." : "Collection tùy biến cho workflow xem của bạn.")}
                            </p>
                          )}
                        </div>
                      </button>
                      {!isAndroidCompact && watchlist.list_type !== "system" && (
                        <div className="flex flex-col gap-1">
                          <button type="button" onClick={(event) => { event.stopPropagation(); void onQuickMoveCollection(watchlist.id, -1); }} className="cp-btn cp-btn-ghost px-2 py-1 text-[11px]">↑</button>
                          <button type="button" onClick={(event) => { event.stopPropagation(); void onQuickMoveCollection(watchlist.id, 1); }} className="cp-btn cp-btn-ghost px-2 py-1 text-[11px]">↓</button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </aside>

        <div className="space-y-5">
          <div className={`cp-reveal overflow-hidden p-4 sm:p-5 ${UI_CLASSNAMES.sectionPanel}`} style={{ animationDelay: "100ms" }}>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-3xl">
                <p className="cp-eyebrow">Overview</p>
                <h2 className="cp-title-section !text-xl">Hub ưu tiên quyết định xem gì tiếp theo</h2>
                <p className="cp-subtitle mt-2">
                  Trang này gom cả tín hiệu progress, tập mới, backlog và collection hiện tại để bạn không cần lướt qua từng list rời rạc.
                </p>
              </div>
              {activeWatchlist && (
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => void onShareWatchlist(activeWatchlist)} className="cp-btn cp-btn-ghost text-xs">
                    Chia sẻ collection
                  </button>
                  {activeWatchlist.list_type !== "system" && (
                    <button type="button" onClick={() => void onDeleteWatchlist()} className="cp-btn cp-btn-ghost text-xs">
                      Xóa collection
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              <InsightCluster title="Tiếp tục ngay" entries={nextUpInsights} empty="Collection này chưa có phim đang xem dở." />
              <InsightCluster title="Tập mới cần bắt kịp" entries={newEpisodeInsights} empty="Chưa có phim nào có tập mới trong phạm vi đang xem." />
              <InsightCluster title="Mới thêm vào list" entries={recentlySavedInsights} empty="Chưa có phim mới thêm vào workspace hiện tại." />
              <InsightCluster title="Đã bỏ quên" entries={abandonedInsights} empty="Backlog đang khá gọn, chưa có phim bị bỏ quên." />
            </div>
          </div>

          {activeWatchlist && (
            <div className="cp-panel cp-reveal p-4 sm:p-5" style={{ animationDelay: "120ms" }}>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-3">
                    <span className={`flex h-12 w-12 items-center justify-center rounded-2xl border text-xl ${getWatchlistAccentClass(activeWatchlist.accent)}`}>
                      {activeWatchlist.icon || "🎬"}
                    </span>
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                        Collection Workspace
                      </p>
                      <h2 className="mt-1 truncate text-xl font-semibold text-white">{activeWatchlist.name}</h2>
                      <p className="mt-1 text-sm text-slate-400">
                        {activeWatchlist.description || "Workspace để quản lý collection theo nhiều chế độ thao tác."}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2 text-xs">
                    <span className="cp-chip">{activeItems.length} phim</span>
                    <span className="cp-chip">Updated {formatRelativeDate(activeWatchlist.updated_at)}</span>
                    <span className={`cp-chip ${getWatchlistAccentClass(activeWatchlist.accent)}`}>{activeWatchlist.is_private ? "Riêng tư" : "Có thể chia sẻ"}</span>
                  </div>
                </div>

                {activeWatchlist.list_type !== "system" && (
                  <div className="grid gap-2 sm:min-w-[280px]">
                    <input value={editName} onChange={(event) => setEditName(event.target.value)} className="cp-input" aria-label="Tên collection" />
                    <input value={editDescription} onChange={(event) => setEditDescription(event.target.value)} className="cp-input" aria-label="Mô tả collection" />
                    <label className="inline-flex items-center gap-2 text-xs text-slate-300">
                      <input type="checkbox" checked={editPrivacy} onChange={(event) => setEditPrivacy(event.target.checked)} />
                      Collection riêng tư
                    </label>
                    <button type="button" onClick={() => void onApplyCollectionEdit()} className="cp-btn cp-btn-primary text-xs">
                      Lưu metadata collection
                    </button>
                  </div>
                )}
              </div>

              <div className="mt-5 space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  {(["browse", "organize", "prioritize"] as WorkspaceMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        setWorkspaceMode(mode);
                        if (mode !== "organize") clearSelection();
                      }}
                      className={`cp-btn text-xs ${workspaceMode === mode ? "cp-btn-primary" : "cp-btn-ghost"}`}
                    >
                      {mode === "browse" ? "Browse" : mode === "organize" ? "Organize" : "Prioritize"}
                    </button>
                  ))}
                  <input
                    value={workspaceSearch}
                    onChange={(event) => setWorkspaceSearch(event.target.value)}
                    placeholder="Tìm trong collection đang mở..."
                    className="cp-input min-w-[220px] flex-1"
                  />
                  <select value={workspaceFilter} onChange={(event) => setWorkspaceFilter(event.target.value as WorkspaceFilter)} className="cp-select min-w-[150px]">
                    <option value="all">Tất cả</option>
                    <option value="continue">Đang xem</option>
                    <option value="new">Tập mới</option>
                    <option value="idle">Bỏ quên</option>
                  </select>
                  <select value={workspaceSort} onChange={(event) => setWorkspaceSort(event.target.value as WorkspaceSort)} className="cp-select min-w-[170px]">
                    <option value="manual">Manual order</option>
                    <option value="recent">Mới cập nhật</option>
                    <option value="progress">Ưu tiên hành động</option>
                    <option value="title">Tên A-Z</option>
                    <option value="year">Năm phát hành</option>
                  </select>
                  <button type="button" onClick={() => setViewMode("grid")} className={`cp-btn text-xs ${viewMode === "grid" ? "cp-btn-primary" : "cp-btn-ghost"}`}>
                    Grid
                  </button>
                  <button type="button" onClick={() => setViewMode("list")} className={`cp-btn text-xs ${viewMode === "list" ? "cp-btn-primary" : "cp-btn-ghost"}`}>
                    List
                  </button>
                </div>

                {workspaceMode === "organize" && (
                  <div className="rounded-[1.2rem] border border-white/10 bg-white/[0.03] p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="cp-chip">{selectedMovieSlugs.length} mục đang chọn</span>
                      <select value={bulkTargetWatchlistId} onChange={(event) => setBulkTargetWatchlistId(event.target.value)} className="cp-select min-w-[180px]">
                        <option value="">Chọn collection đích</option>
                        {watchlists.filter((watchlist) => watchlist.id !== activeWatchlist.id).map((watchlist) => (
                          <option key={watchlist.id} value={watchlist.id}>{watchlist.name}</option>
                        ))}
                      </select>
                      <button type="button" onClick={() => void onBulkMove(false)} className="cp-btn cp-btn-primary text-xs" disabled={!bulkTargetWatchlistId || selectedMovieSlugs.length === 0}>
                        Move
                      </button>
                      <button type="button" onClick={() => void onBulkMove(true)} className="cp-btn cp-btn-ghost text-xs" disabled={!bulkTargetWatchlistId || selectedMovieSlugs.length === 0}>
                        Copy
                      </button>
                      <button type="button" onClick={() => void onBulkRemove()} className="cp-btn cp-btn-ghost text-xs" disabled={selectedMovieSlugs.length === 0}>
                        Remove
                      </button>
                      <button type="button" onClick={clearSelection} className="cp-btn cp-btn-ghost text-xs">
                        Clear selection
                      </button>
                    </div>
                  </div>
                )}

                {loading ? (
                  <div className="rounded-[1.2rem] border border-white/10 bg-white/[0.03] p-4 text-sm text-slate-300">Đang tải workspace...</div>
                ) : visibleInsights.length === 0 ? (
                  <div className="rounded-[1.2rem] border border-dashed border-white/10 bg-white/[0.03] p-4 text-sm text-slate-400">
                    Collection này chưa có phim phù hợp với search/filter hiện tại.
                  </div>
                ) : (
                  <div className={viewMode === "grid" ? "grid grid-cols-1 gap-3 xl:grid-cols-2" : "space-y-3"}>
                    {visibleInsights.map((entry, index) => {
                      const activeSelection = selectedMovieSlugs.includes(entry.item.movie_slug);
                      return (
                        <article
                          key={entry.item.id}
                          className={`cp-reveal overflow-hidden rounded-[1.3rem] border border-white/10 bg-white/[0.04] p-3 ${viewMode === "list" ? "flex gap-4" : ""}`}
                          style={{ animationDelay: `${160 + index * 20}ms` }}
                        >
                          <div className={`${viewMode === "list" ? "w-[132px] shrink-0" : ""}`}>
                            <div className={`overflow-hidden rounded-[1rem] border border-white/10 bg-slate-900/80 ${viewMode === "list" ? "aspect-[2/3]" : "aspect-[4/5]"}`}>
                              <img
                                src={entry.item.poster_url || "https://placehold.co/320x480/111827/e5e7eb?text=CyPhim"}
                                alt={decodeUnicode(entry.item.movie_name)}
                                className="h-full w-full object-cover"
                              />
                            </div>
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="line-clamp-2 text-sm font-semibold text-white">{decodeUnicode(entry.item.movie_name)}</p>
                                {entry.item.origin_name && <p className="mt-1 text-xs text-slate-400">{decodeUnicode(entry.item.origin_name)}</p>}
                              </div>
                              <div className="flex flex-wrap gap-2">
                                {entry.hasNewEpisode && entry.latestEpisodeLabel && (
                                  <span className="cp-chip border-amber-400/30 bg-amber-500/10 text-amber-200">Tập mới: {entry.latestEpisodeLabel}</span>
                                )}
                                {workspaceMode === "organize" && (
                                  <button type="button" onClick={() => toggleSelectedMovie(entry.item.movie_slug)} className={`cp-chip border ${activeSelection ? "border-cinema-accent/60 bg-cinema-accent/15 text-white" : "border-white/10"}`}>
                                    {activeSelection ? "Đã chọn" : "Chọn"}
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="mt-3 flex flex-wrap gap-2 text-xs">
                              <span className="cp-chip">{entry.continueItem ? `Đã xem ${entry.watchedEpisodes} tập` : "Chưa có tiến trình"}</span>
                              <span className="cp-chip">{formatResumeLabel(entry.continueItem)}</span>
                              <span className="cp-chip">Lần chạm gần nhất {entry.latestActivityLabel}</span>
                              <span className="cp-chip border-sky-400/25 bg-sky-500/10 text-sky-200">
                                {entry.item.note ? `Note: ${entry.item.note}` : activeWatchlist.name}
                              </span>
                            </div>

                            <div className="mt-4 flex flex-wrap gap-2">
                              <Link to={entry.ctaHref} className="cp-btn cp-btn-primary text-xs">{entry.ctaLabel}</Link>
                              <button type="button" onClick={() => onMarkWatched(entry.item.movie_slug)} className="cp-btn cp-btn-ghost text-xs">
                                Đã xem
                              </button>
                              <button type="button" onClick={() => void onSaveItemForLater(entry)} className="cp-btn cp-btn-ghost text-xs">
                                Save for later
                              </button>
                              <button type="button" onClick={() => void removeMovieFromWatchlist(activeWatchlist.id, entry.item.movie_slug).then(reload)} className="cp-btn cp-btn-ghost text-xs">
                                Bỏ khỏi collection
                              </button>
                              {workspaceMode === "prioritize" && (
                                <>
                                  <button type="button" onClick={() => void onPriorityMoveItem(entry.item.movie_slug, -1)} className="cp-btn cp-btn-ghost text-xs">↑ Ưu tiên</button>
                                  <button type="button" onClick={() => void onPriorityMoveItem(entry.item.movie_slug, 1)} className="cp-btn cp-btn-ghost text-xs">↓ Hạ xuống</button>
                                </>
                              )}
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function clampValue(value: string): string {
  return value.trim();
}

function InsightCluster({
  title,
  entries,
  empty,
}: {
  title: string;
  entries: CollectionInsight[];
  empty: string;
}) {
  return (
    <article className="rounded-[1.2rem] border border-white/10 bg-white/[0.04] p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{title}</p>
      <div className="mt-3 space-y-2">
        {entries.length === 0 ? (
          <p className="text-xs text-slate-500">{empty}</p>
        ) : (
          entries.map((entry) => (
            <div key={`${title}-${entry.item.movie_slug}`} className="rounded-[1rem] border border-white/8 bg-black/20 p-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-white">{decodeUnicode(entry.item.movie_name)}</p>
                  <p className="mt-1 text-xs text-slate-400">
                    {entry.hasNewEpisode && entry.latestEpisodeLabel
                      ? `Tập mới ${entry.latestEpisodeLabel}`
                      : entry.continueItem
                        ? `Resume tại ${Math.floor(Math.max(entry.continueItem.resumeTime ?? entry.continueItem.currentTime, 0))} giây`
                        : `Lưu ${formatRelativeDate(entry.item.saved_at || entry.item.added_at)}`}
                  </p>
                </div>
                <span className="cp-chip text-[11px]">{entry.ctaLabel}</span>
              </div>
            </div>
          ))
        )}
      </div>
    </article>
  );
}
