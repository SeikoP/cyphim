import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { WatchlistMovieCard } from "../components/WatchlistMovieCard";
import { useAuth } from "../contexts/AuthContext";
import { UI_CLASSNAMES } from "../lib/ui-config";
import { buildResumePlayerLink } from "./player-route";
import { getEpisodeTrackerEntry, useEpisodeTrackerSnapshot } from "../runtime/content/episode-tracker";
import { useRuntimeStatus } from "../runtime/status/runtime-status";
import { decodeUnicode } from "../services/api";
import { cloudRemoveWatchHistory } from "../services/cloud";
import { isContinueCompleted } from "../services/continue-progress";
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
type WorkspaceMode = "browse" | "organize";
type WorkspaceSort = "manual" | "recent" | "title" | "year" | "progress";
type BannerTone = "success" | "warning";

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

interface ResumeInsight {
  continueItem: ContinueWatchingItem;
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
  if (isContinueCompleted(item)) return "Hoàn thành";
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
  let ctaHref = `/phim/${item.movie_slug}`;
  if (hasNewEpisode) {
    ctaLabel = "Xem tập mới";
  } else if (latestContinueItem) {
    ctaLabel = isContinueCompleted(latestContinueItem) ? "Xem lại" : "Xem tiếp";
    ctaHref = buildResumePlayerLink(latestContinueItem);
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

function buildResumeInsight(item: ContinueWatchingItem): ResumeInsight {
  const tracker = getEpisodeTrackerEntry(item.movieSlug);
  const hasNewEpisode = Boolean(tracker?.hasNewEpisode);
  const latestEpisodeLabel = tracker?.lastKnownEpisode ? formatEpisodeLabel(tracker.lastKnownEpisode) : "";

  return {
    continueItem: item,
    hasNewEpisode,
    latestEpisodeLabel,
    latestActivityLabel: formatRelativeDate(new Date(item.updatedAt).toISOString()),
    ctaLabel: hasNewEpisode ? "Xem tập mới" : isContinueCompleted(item) ? "Xem lại" : "Xem tiếp",
    ctaHref: buildResumePlayerLink(item),
    priorityScore: (hasNewEpisode ? 300 : 0) + 220,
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
  const [viewMode] = useState<ViewMode>("list");
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>("browse");
  const [workspaceSearch, setWorkspaceSearch] = useState("");
  const [workspaceSort] = useState<WorkspaceSort>("recent");
  const [selectedMovieSlugs, setSelectedMovieSlugs] = useState<string[]>([]);
  const [bulkTargetWatchlistId, setBulkTargetWatchlistId] = useState("");
  const [createName, setCreateName] = useState("");
  const [createDescription, setCreateDescription] = useState("");
  const [createIcon, setCreateIcon] = useState(WATCHLIST_ICONS[0]);
  const [createAccent, setCreateAccent] = useState(WATCHLIST_ACCENTS[0]);
  const [createPrivate, setCreatePrivate] = useState(false);
  const [createCollectionOpen, setCreateCollectionOpen] = useState(false);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editPrivacy, setEditPrivacy] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ tone: BannerTone; text: string } | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      await syncWatchlistsWithCloud();
      setStatusBanner((current) => (current?.tone === "warning" ? null : current));
    } catch {
      // Giữ trải nghiệm local-first: nếu cloud sync lỗi thì màn này vẫn render từ cache hiện có.
      setStatusBanner({
        tone: "warning",
        text: "Cloud đang gặp trục trặc, trang hiện dùng dữ liệu cục bộ gần nhất.",
      });
    }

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
    setWorkspaceMode("browse");
    setSelectedMovieSlugs([]);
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
    () =>
      new Set(
        [...allUniqueItems.map((item) => item.movie_slug), ...continueItems.map((item) => item.movieSlug)].filter((slug) =>
          Boolean(getEpisodeTrackerEntry(slug)?.hasNewEpisode)
        )
      ).size,
    [allUniqueItems, continueItems]
  );

  const allInsights = useMemo(
    () => allUniqueItems.map((item) => buildInsight(item, continueItems)),
    [allUniqueItems, continueItems]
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
      return matchesQuery;
    });

    next = [...next].sort((left, right) => {
      if (workspaceSort === "recent") {
        return (right.item.saved_at || right.item.added_at || right.item.updated_at || "").localeCompare(
          left.item.saved_at || left.item.added_at || left.item.updated_at || ""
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
  }, [collectionInsights, workspaceSearch, workspaceSort]);

  const nextUpInsights = useMemo(
    () =>
      [...allInsights]
        .filter((entry) => entry.hasNewEpisode || Boolean(entry.continueItem))
        .sort((left, right) => right.priorityScore - left.priorityScore)
        .slice(0, isAndroidCompact ? 3 : 4),
    [allInsights, isAndroidCompact]
  );

  const resumeFallbackInsights = useMemo(() => {
    const watchlistSlugs = new Set(allUniqueItems.map((item) => item.movie_slug));
    return continueItems
      .filter((item) => !watchlistSlugs.has(item.movieSlug))
      .map((item) => buildResumeInsight(item))
      .sort((left, right) => right.priorityScore - left.priorityScore)
      .slice(0, isAndroidCompact ? 3 : 4);
  }, [allUniqueItems, continueItems, isAndroidCompact]);

  const needsAttentionInsights = useMemo(
    () =>
      [...allInsights]
        .filter((entry) => entry.hasNewEpisode)
        .sort((left, right) => right.priorityScore - left.priorityScore)
        .slice(0, isAndroidCompact ? 2 : 3),
    [allInsights, isAndroidCompact]
  );

  const recentlySavedInsights = useMemo(
    () =>
      [...allInsights]
        .sort((left, right) => (right.item.saved_at || right.item.added_at || "").localeCompare(left.item.saved_at || left.item.added_at || ""))
        .slice(0, isAndroidCompact ? 2 : 3),
    [allInsights, isAndroidCompact]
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
    setCreateCollectionOpen(false);
    setStatusBanner({ tone: "success", text: `Đã tạo danh sách "${finalName}".` });
    await reload();
  };

  const onApplyCollectionEdit = async () => {
    if (!activeWatchlist || activeWatchlist.list_type === "system") return;
    await updateWatchlist(activeWatchlist.id, {
      name: clampValue(editName) || activeWatchlist.name,
      description: clampValue(editDescription),
      is_private: editPrivacy,
    });
    setStatusBanner({ tone: "success", text: "Đã cập nhật thông tin danh sách." });
    await reload();
  };

  const onDeleteWatchlist = async () => {
    if (!activeWatchlist || activeWatchlist.list_type === "system") return;
    await cloudDeleteWatchlist(activeWatchlist.id);
    setActiveWatchlistId("");
    setStatusBanner({ tone: "success", text: "Đã xóa danh sách đang chọn." });
    await reload();
  };

  const onShareWatchlist = async (watchlist: Watchlist) => {
    const shareUrl = `${window.location.origin}/danh-sach-xem?list=${encodeURIComponent(watchlist.id)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setStatusBanner({ tone: "success", text: "Đã sao chép liên kết chia sẻ danh sách." });
    } catch {
      setStatusBanner({ tone: "warning", text: "Không thể sao chép liên kết chia sẻ trên thiết bị này." });
    }
  };

  const onMarkWatched = (movieSlug: string) => {
    const relatedItem = continueItems.find((item) => item.movieSlug === movieSlug);
    if (!relatedItem) return;
    removeContinueWatching(relatedItem.movieSlug, relatedItem.episodeName, relatedItem.episodeSlug);
    void cloudRemoveWatchHistory(relatedItem.movieSlug, relatedItem.episodeName, relatedItem.episodeSlug).catch(() => {});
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
    setStatusBanner({
      tone: "success",
      text: copy ? "Đã sao chép các phim đã chọn sang danh sách đích." : "Đã chuyển các phim đã chọn sang danh sách đích.",
    });
    await reload();
  };

  const onBulkRemove = async () => {
    if (!activeWatchlist || selectedMovieSlugs.length === 0) return;
    await removeWatchlistItems(activeWatchlist.id, selectedMovieSlugs);
    clearSelection();
    setStatusBanner({ tone: "success", text: "Đã bỏ các phim đã chọn khỏi danh sách." });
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
    setStatusBanner({ tone: "success", text: `Đã lưu "${decodeUnicode(entry.item.movie_name)}" vào Muốn xem sau.` });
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

  if (isAndroidCompact) {
    const androidNextUpItems = nextUpInsights.length > 0 ? nextUpInsights : [];
    const androidResumeItems = androidNextUpItems.length > 0 ? [] : resumeFallbackInsights;

    return (
      <section className="mx-auto w-full max-w-3xl space-y-3 px-3 py-3">
        <div className={`cp-reveal overflow-hidden p-4 ${UI_CLASSNAMES.sectionPanel}`}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="cp-title-page">Danh sách xem</h1>
              <p className="mt-1 line-clamp-1 text-sm text-slate-400">
                Mở nhanh phim đang chờ, tập mới và list đang dùng.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCreateCollectionOpen((prev) => !prev)}
              className="cp-btn cp-btn-primary shrink-0 whitespace-nowrap text-xs"
            >
              {createCollectionOpen ? "Đóng" : "Tạo"}
            </button>
          </div>
          <div className="mt-3 grid grid-cols-4 gap-2">
            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-2">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">List</p>
              <p className="mt-1 text-lg font-black text-white">{watchlists.length}</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-2">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Phim</p>
              <p className="mt-1 text-lg font-black text-white">{totalItems}</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-2">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Xem</p>
              <p className="mt-1 text-lg font-black text-white">{totalContinueMovies}</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-2">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Mới</p>
              <p className="mt-1 text-lg font-black text-white">{totalNewEpisodes}</p>
            </div>
          </div>
        </div>

        {statusBanner && (
          <div
            className={`cp-panel cp-reveal p-3 text-sm ${
              statusBanner.tone === "warning"
                ? "border border-amber-400/25 bg-amber-500/10 text-amber-100"
                : "border border-emerald-400/25 bg-emerald-500/10 text-emerald-100"
            }`}
          >
            {statusBanner.text}
          </div>
        )}

        <div className={`cp-reveal overflow-hidden p-4 ${UI_CLASSNAMES.sectionPanel}`} style={{ animationDelay: "30ms" }}>
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="cp-eyebrow">Next Up</p>
              <h2 className="cp-title-section mt-1">Nên xem tiếp</h2>
            </div>
            <span className="cp-chip">{androidNextUpItems.length || androidResumeItems.length}</span>
          </div>
          <div className="mt-3 space-y-2">
            {androidNextUpItems.length > 0 ? (
              androidNextUpItems.map((entry) => (
                <Link
                  key={`android-next-up-${entry.item.movie_slug}`}
                  to={entry.ctaHref}
                  className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-2.5"
                >
                  <div className="h-16 w-11 shrink-0 overflow-hidden rounded-xl bg-slate-900">
                    {entry.item.poster_url || entry.item.thumb_url ? (
                      <img src={entry.item.poster_url || entry.item.thumb_url} alt={decodeUnicode(entry.item.movie_name)} className="h-full w-full object-cover" loading="lazy" />
                    ) : null}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-1 text-sm font-semibold text-white">{decodeUnicode(entry.item.movie_name)}</p>
                    <p className="mt-1 truncate text-xs text-slate-400">
                      {entry.hasNewEpisode && entry.latestEpisodeLabel
                        ? `Có ${entry.latestEpisodeLabel} mới`
                        : entry.continueItem
                          ? formatResumeLabel(entry.continueItem)
                          : `Lưu ${formatRelativeDate(entry.item.saved_at || entry.item.added_at)}`}
                    </p>
                  </div>
                  <span className="cp-btn cp-btn-primary shrink-0 px-3 py-2 text-xs">{entry.ctaLabel}</span>
                </Link>
              ))
            ) : androidResumeItems.length > 0 ? (
              androidResumeItems.map((entry) => (
                <Link
                  key={`android-resume-${entry.continueItem.movieSlug}`}
                  to={entry.ctaHref}
                  className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-2.5"
                >
                  <div className="h-16 w-11 shrink-0 overflow-hidden rounded-xl bg-slate-900">
                    {entry.continueItem.posterUrl ? (
                      <img src={entry.continueItem.posterUrl} alt={decodeUnicode(entry.continueItem.movieName)} className="h-full w-full object-cover" loading="lazy" />
                    ) : null}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-1 text-sm font-semibold text-white">{decodeUnicode(entry.continueItem.movieName)}</p>
                    <p className="mt-1 truncate text-xs text-slate-400">
                      {entry.hasNewEpisode && entry.latestEpisodeLabel
                        ? `Có ${entry.latestEpisodeLabel} mới`
                        : `${formatEpisodeLabel(entry.continueItem.episodeName)} · ${formatResumeLabel(entry.continueItem)}`}
                    </p>
                  </div>
                  <span className="cp-btn cp-btn-primary shrink-0 px-3 py-2 text-xs">{entry.ctaLabel}</span>
                </Link>
              ))
            ) : (
              <p className="rounded-2xl border border-dashed border-white/10 bg-white/[0.03] p-4 text-sm text-slate-400">
                Chưa có phim nào đủ tín hiệu để ưu tiên ngay.
              </p>
            )}
          </div>
        </div>

        {createCollectionOpen && (
          <div className={`cp-reveal p-4 ${UI_CLASSNAMES.sectionPanel}`} style={{ animationDelay: "45ms" }}>
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="cp-eyebrow">Tạo nhanh</p>
                <h2 className="cp-title-section mt-1">Danh sách mới</h2>
              </div>
              <span className={`inline-flex h-10 w-10 items-center justify-center rounded-2xl border ${getWatchlistAccentClass(createAccent)}`}>
                {createIcon}
              </span>
            </div>
            <div className="mt-3 space-y-2">
              <input value={createName} onChange={(event) => setCreateName(event.target.value)} placeholder="Tên danh sách" className="cp-input h-11 px-3 text-sm" />
              <input value={createDescription} onChange={(event) => setCreateDescription(event.target.value)} placeholder="Mô tả ngắn" className="cp-input h-11 px-3 text-sm" />
              <div className="cp-android-chip-row">
                {WATCHLIST_ICONS.slice(0, 6).map((icon) => (
                  <button
                    key={icon}
                    type="button"
                    onClick={() => setCreateIcon(icon)}
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border text-lg transition ${
                      createIcon === icon ? "border-cinema-accent/60 bg-cinema-accent/12 text-white" : "border-white/10 bg-white/[0.03] text-slate-300"
                    }`}
                  >
                    {icon}
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => void onCreateWatchlist()} className="cp-btn cp-btn-primary min-h-11 w-full justify-center text-sm">
                Tạo danh sách
              </button>
            </div>
          </div>
        )}

        <div className={`cp-reveal p-4 ${UI_CLASSNAMES.sectionPanel}`} style={{ animationDelay: "60ms" }}>
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="cp-eyebrow">Collections</p>
              <h2 className="cp-title-section mt-1">Chọn list</h2>
            </div>
            <span className="cp-chip">{watchlists.length}</span>
          </div>
          <div className="cp-android-chip-row mt-3">
            {watchlists.map((watchlist, index) => {
              const active = activeWatchlist?.id === watchlist.id;
              const itemCount = itemsByList[watchlist.id]?.length || 0;
              return (
                <button
                  key={watchlist.id}
                  type="button"
                  onClick={() => {
                    setActiveWatchlistId(watchlist.id);
                    setSearchParams((prev) => {
                      const next = new URLSearchParams(prev);
                      next.set("list", watchlist.id);
                      return next;
                    });
                  }}
                  className={`min-w-[180px] rounded-2xl border p-3 text-left transition ${
                    active ? "border-cinema-accent/45 bg-cinema-accent/10" : "border-white/10 bg-white/[0.03]"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span className={`flex h-9 w-9 items-center justify-center rounded-xl border ${getWatchlistAccentClass(watchlist.accent)}`}>
                      {getWatchlistDisplayIcon(watchlist, index)}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-white">{watchlist.name}</span>
                      <span className="block text-xs text-slate-400">{itemCount} phim</span>
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {activeWatchlist && (
          <div className={`cp-reveal p-4 ${UI_CLASSNAMES.sectionPanel}`} style={{ animationDelay: "90ms" }}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border ${getWatchlistAccentClass(activeWatchlist.accent)}`}>
                    {activeWatchlist.icon || "🎬"}
                  </span>
                  <div className="min-w-0">
                    <h2 className="truncate text-lg font-semibold text-white">{activeWatchlist.name}</h2>
                    <p className="mt-0.5 truncate text-xs text-slate-400">{activeItems.length} phim · {activeWatchlist.is_private ? "Riêng tư" : "Có thể chia sẻ"}</p>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setWorkspaceMode((mode) => (mode === "organize" ? "browse" : "organize"))}
                className={`cp-btn whitespace-nowrap text-xs ${workspaceMode === "organize" ? "cp-btn-primary" : "cp-btn-ghost"}`}
              >
                {workspaceMode === "organize" ? "Xem" : "Quản lý"}
              </button>
            </div>

            <div className="mt-3 flex items-center gap-2">
              <input
                value={workspaceSearch}
                onChange={(event) => setWorkspaceSearch(event.target.value)}
                placeholder="Tìm trong list..."
                className="cp-input h-11 min-w-0 flex-1 px-3 text-sm"
              />
              <button type="button" onClick={() => void onShareWatchlist(activeWatchlist)} className="cp-btn cp-btn-ghost h-11 shrink-0 px-3 text-xs">
                Chia sẻ
              </button>
            </div>

            {workspaceMode === "organize" && (
              <div className="mt-3 space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
                {activeWatchlist.list_type !== "system" && (
                  <div className="grid gap-2">
                    <input value={editName} onChange={(event) => setEditName(event.target.value)} className="cp-input h-10 px-3 text-sm" aria-label="Tên collection" />
                    <input value={editDescription} onChange={(event) => setEditDescription(event.target.value)} className="cp-input h-10 px-3 text-sm" aria-label="Mô tả collection" />
                    <button type="button" onClick={() => void onApplyCollectionEdit()} className="cp-btn cp-btn-primary min-h-10 justify-center text-xs">
                      Lưu thông tin
                    </button>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="cp-chip">{selectedMovieSlugs.length} mục đang chọn</span>
                  <select value={bulkTargetWatchlistId} onChange={(event) => setBulkTargetWatchlistId(event.target.value)} className="cp-select min-h-10 flex-1 text-sm">
                    <option value="">Collection đích</option>
                    {watchlists.filter((watchlist) => watchlist.id !== activeWatchlist.id).map((watchlist) => (
                      <option key={watchlist.id} value={watchlist.id}>{watchlist.name}</option>
                    ))}
                  </select>
                  <button type="button" onClick={() => void onBulkMove(false)} className="cp-btn cp-btn-primary text-xs" disabled={!bulkTargetWatchlistId || selectedMovieSlugs.length === 0}>
                    Chuyển
                  </button>
                  <button type="button" onClick={() => void onBulkRemove()} className="cp-btn cp-btn-ghost text-xs" disabled={selectedMovieSlugs.length === 0}>
                    Bỏ
                  </button>
                </div>
              </div>
            )}

            {loading ? (
              <div className="mt-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-sm text-slate-300">Đang tải...</div>
            ) : visibleInsights.length === 0 ? (
              <div className="mt-3 rounded-2xl border border-dashed border-white/10 bg-white/[0.03] p-4 text-sm text-slate-400">
                Danh sách này chưa có phim phù hợp với bộ lọc hiện tại.
              </div>
            ) : (
              <div className="mt-3 grid grid-cols-2 gap-3">
                {visibleInsights.map((entry, index) => {
                  const title = decodeUnicode(entry.item.movie_name);
                  const poster = entry.item.poster_url || entry.item.thumb_url;
                  const activeSelection = selectedMovieSlugs.includes(entry.item.movie_slug);
                  return (
                    <div key={entry.item.id} className="relative">
                      <Link
                        to={entry.ctaHref}
                        className="group block overflow-hidden rounded-2xl border border-white/10 bg-slate-950"
                        style={{ animationDelay: `${120 + index * 20}ms` }}
                        aria-label={title}
                      >
                        <div className="relative aspect-[2/3]">
                          {poster ? (
                            <img src={poster} alt={title} className="h-full w-full object-cover transition duration-300 group-hover:scale-105" loading="lazy" />
                          ) : (
                            <div className="h-full w-full bg-white/[0.04]" />
                          )}
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent p-2.5">
                            <p className="line-clamp-2 text-sm font-semibold leading-snug text-white">{title}</p>
                            <p className="mt-1 truncate text-[11px] text-slate-300">
                              {entry.hasNewEpisode && entry.latestEpisodeLabel
                                ? entry.latestEpisodeLabel
                                : entry.continueItem
                                  ? formatResumeLabel(entry.continueItem)
                                  : formatRelativeDate(entry.item.saved_at || entry.item.added_at)}
                            </p>
                          </div>
                        </div>
                      </Link>
                      {workspaceMode === "organize" && (
                        <button
                          type="button"
                          onClick={() => toggleSelectedMovie(entry.item.movie_slug)}
                          className={`absolute right-2 top-2 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                            activeSelection ? "border-cinema-accent/60 bg-cinema-accent text-white" : "border-white/20 bg-black/70 text-white"
                          }`}
                        >
                          {activeSelection ? "Đã chọn" : "Chọn"}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="mx-auto w-full max-w-7xl space-y-5 px-4 py-6 sm:px-8">
      <div className={`cp-reveal overflow-hidden p-5 sm:p-6 ${UI_CLASSNAMES.sectionPanel}`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <p className="cp-eyebrow">Watchlist Hub</p>
            <h1 className="cp-title-page">Danh sách xem</h1>
            <p className="cp-subtitle mt-2">
              Chọn nhanh phim nên xem tiếp, theo dõi tập mới và chỉ mở công cụ quản lý khi thật sự cần.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="cp-chip">{watchlists.length} danh sách</span>
            <span className="cp-chip">{totalItems} phim đã lưu</span>
            <span className="cp-chip">{totalContinueMovies} phim đang xem</span>
            <span className="cp-chip">{totalNewEpisodes} phim có tập mới</span>
          </div>
        </div>
      </div>

      {statusBanner && (
        <div
          className={`cp-panel cp-reveal p-3 text-sm ${
            statusBanner.tone === "warning"
              ? "border border-amber-400/25 bg-amber-500/10 text-amber-100"
              : "border border-emerald-400/25 bg-emerald-500/10 text-emerald-100"
          }`}
        >
          {statusBanner.text}
        </div>
      )}

      <div className={`cp-reveal overflow-hidden p-4 sm:p-5 ${UI_CLASSNAMES.sectionPanel}`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <p className="cp-eyebrow">Next Up</p>
            <h2 className="cp-title-section !text-xl">Mở trang là thấy ngay phim nên xem tiếp</h2>
            <p className="cp-subtitle mt-2">
              Tín hiệu từ tiến trình xem, tập mới và phim mới lưu được gom lại để bạn quyết định ngay mà không phải lướt từng list.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {activeWatchlist && (
              <button type="button" onClick={() => void onShareWatchlist(activeWatchlist)} className="cp-btn cp-btn-ghost text-xs">
                Chia sẻ danh sách đang chọn
              </button>
            )}
            <button
              type="button"
              onClick={() => setCreateCollectionOpen((prev) => !prev)}
              className="cp-btn cp-btn-primary text-xs"
            >
              {createCollectionOpen ? "Ẩn tạo danh sách" : "Tạo danh sách"}
            </button>
          </div>
        </div>

        <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.65fr)]">
          <article className="rounded-[1.2rem] border border-white/10 bg-white/[0.04] p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Nên mở ngay</p>
                <p className="mt-1 text-base font-semibold text-white">Next up cho toàn bộ watchlist</p>
              </div>
              <span className="cp-chip">{nextUpInsights.length || resumeFallbackInsights.length}</span>
            </div>
            <div className="mt-4 space-y-3">
              {nextUpInsights.length > 0 ? (
                nextUpInsights.map((entry) => (
                  <div key={`next-up-${entry.item.movie_slug}`} className="rounded-[1rem] border border-white/10 bg-black/20 p-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-white">{decodeUnicode(entry.item.movie_name)}</p>
                        <p className="mt-1 text-xs text-slate-400">
                          {entry.hasNewEpisode && entry.latestEpisodeLabel
                            ? `Có ${entry.latestEpisodeLabel} mới`
                            : entry.continueItem
                              ? formatResumeLabel(entry.continueItem)
                              : `Lưu ${formatRelativeDate(entry.item.saved_at || entry.item.added_at)}`}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-2 text-xs">
                          <span className="cp-chip">{entry.continueItem ? "Đang xem dở" : "Sẵn sàng mở"}</span>
                          {entry.item.note ? <span className="cp-chip">Note: {entry.item.note}</span> : null}
                        </div>
                      </div>
                      <Link to={entry.ctaHref} className="cp-btn cp-btn-primary shrink-0 text-xs">
                        {entry.ctaLabel}
                      </Link>
                    </div>
                  </div>
                ))
              ) : resumeFallbackInsights.length > 0 ? (
                resumeFallbackInsights.map((entry) => (
                  <div
                    key={`next-up-resume-${entry.continueItem.movieSlug}`}
                    className="rounded-[1rem] border border-white/10 bg-black/20 p-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-white">{decodeUnicode(entry.continueItem.movieName)}</p>
                        <p className="mt-1 text-xs text-slate-400">
                          {entry.hasNewEpisode && entry.latestEpisodeLabel
                            ? `Có ${entry.latestEpisodeLabel} mới`
                            : `${formatEpisodeLabel(entry.continueItem.episodeName)} • ${formatResumeLabel(entry.continueItem)}`}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-2 text-xs">
                          <span className="cp-chip">Đang xem dở</span>
                          <span className="cp-chip">Lần chạm gần nhất {entry.latestActivityLabel}</span>
                        </div>
                      </div>
                      <Link to={entry.ctaHref} className="cp-btn cp-btn-primary shrink-0 text-xs">
                        {entry.ctaLabel}
                      </Link>
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-sm text-slate-400">Chưa có phim nào đủ tín hiệu để ưu tiên ngay.</p>
              )}
            </div>
          </article>

          <div className="grid gap-3">
            <InsightCluster title="Cần bắt kịp" entries={needsAttentionInsights} empty="Chưa có phim nào cần bắt kịp tập mới." />
            <InsightCluster title="Mới thêm gần đây" entries={recentlySavedInsights} empty="Chưa có phim mới được lưu gần đây." />
          </div>
        </div>

        {createCollectionOpen && (
          <div className="mt-4 rounded-[1.2rem] border border-white/10 bg-white/[0.03] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-white">Tạo danh sách mới</p>
                <p className="mt-1 text-xs text-slate-400">Chỉ mở khu này khi bạn muốn thêm một workflow mới cho bộ sưu tập.</p>
              </div>
              <span className={`inline-flex h-11 w-11 items-center justify-center rounded-2xl border ${getWatchlistAccentClass(createAccent)}`}>
                {createIcon}
              </span>
            </div>
            <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_320px]">
              <div className="grid gap-3">
                <input value={createName} onChange={(event) => setCreateName(event.target.value)} placeholder="Tên danh sách" className="cp-input" />
                <input value={createDescription} onChange={(event) => setCreateDescription(event.target.value)} placeholder="Mô tả ngắn" className="cp-input" />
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
                  Danh sách riêng tư
                </label>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => void onCreateWatchlist()} className="cp-btn cp-btn-primary text-xs">
                    Tạo danh sách
                  </button>
                  <button type="button" onClick={() => setCreateCollectionOpen(false)} className="cp-btn cp-btn-ghost text-xs">
                    Đóng
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Template gợi ý</p>
                {WATCHLIST_TEMPLATES.map((template) => {
                  const exists = watchlists.some((item) => item.name.toLowerCase() === template.name.toLowerCase());
                  return (
                    <button
                      key={template.name}
                      type="button"
                      disabled={exists}
                      onClick={() => void onQuickAddTemplateToCollection(template)}
                      className={`flex w-full items-start gap-3 rounded-[1rem] border p-3 text-left transition ${
                        exists ? "cursor-not-allowed border-white/10 bg-white/[0.03] text-slate-500" : "border-white/10 bg-white/[0.04] hover:border-white/20"
                      }`}
                    >
                      <span className={`flex h-10 w-10 items-center justify-center rounded-2xl border ${getWatchlistAccentClass(template.accent)}`}>
                        {template.icon}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-white">{template.name}</span>
                        <span className="mt-1 block text-xs text-slate-400">{template.description}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      <div className={`grid gap-5 ${isAndroidCompact ? "" : "xl:grid-cols-[300px_minmax(0,1fr)]"}`}>
        <aside className="space-y-5">
          <div className="cp-panel cp-reveal p-4 sm:p-5" style={{ animationDelay: "60ms" }}>
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="cp-eyebrow">Collections</p>
                <p className="mt-1 text-sm font-semibold text-white">Chọn danh sách để xem hoặc quản lý sâu hơn</p>
                <p className="mt-1 text-xs text-slate-400">Phần này giữ gọn và chỉ tập trung vào các list bạn đang có.</p>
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
                    className={`${isAndroidCompact ? "min-w-[220px]" : "w-full"} rounded-[1.2rem] border p-3 transition ${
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
                        <div className="flex items-center gap-3">
                          <span className={`flex h-10 w-10 items-center justify-center rounded-2xl border ${getWatchlistAccentClass(watchlist.accent)}`}>
                            {getWatchlistDisplayIcon(watchlist, index)}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-white">{watchlist.name}</p>
                            <p className="mt-1 text-xs text-slate-400">{itemCount} phim · {formatRelativeDate(watchlist.updated_at)}</p>
                          </div>
                        </div>
                      </button>
                      {!isAndroidCompact && watchlist.list_type !== "system" && (
                        <div className="flex flex-col gap-1">
                          <button type="button" onClick={(event) => { event.stopPropagation(); void onQuickMoveCollection(watchlist.id, -1); }} className="cp-btn cp-btn-ghost px-2 py-1 text-[11px]">↑</button>
                          <button type="button" onClick={(event) => { event.stopPropagation(); void onQuickMoveCollection(watchlist.id, 1); }} className="cp-btn cp-btn-ghost px-2 py-1 text-[11px]">↓</button>
                        </div>
                      )}
                    </div>
                    {!isAndroidCompact && (
                      <p className="mt-2 line-clamp-2 text-xs text-slate-400">
                        {watchlist.description || (watchlist.list_type === "system" ? "Danh sách hệ thống luôn sẵn sàng để mở lại nhanh." : "Danh sách tùy biến cho workflow xem của bạn.")}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </aside>

        <div className="space-y-5">
          {activeWatchlist && (
            <div className="cp-panel cp-reveal p-4 sm:p-5" style={{ animationDelay: "100ms" }}>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-3">
                    <span className={`flex h-12 w-12 items-center justify-center rounded-2xl border text-xl ${getWatchlistAccentClass(activeWatchlist.accent)}`}>
                      {activeWatchlist.icon || "🎬"}
                    </span>
                    <div className="min-w-0">
                      <p className="cp-eyebrow">Collection Workspace</p>
                      <h2 className="mt-1 truncate text-xl font-semibold text-white">{activeWatchlist.name}</h2>
                      <p className="mt-1 text-sm text-slate-400">
                        {activeWatchlist.description || "Mở danh sách đang chọn để xem tiếp, lọc nhanh hoặc quản lý khi cần."}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2 text-xs">
                    <span className="cp-chip">{activeItems.length} phim</span>
                    <span className="cp-chip">{activeWatchlist.is_private ? "Riêng tư" : "Có thể chia sẻ"}</span>
                    <span className="cp-chip">Cập nhật {formatRelativeDate(activeWatchlist.updated_at)}</span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setWorkspaceMode("browse");
                      clearSelection();
                    }}
                    className={`cp-btn text-xs ${workspaceMode === "browse" ? "cp-btn-primary" : "cp-btn-ghost"}`}
                  >
                    Xem danh sách
                  </button>
                  <button
                    type="button"
                    onClick={() => setWorkspaceMode("organize")}
                    className={`cp-btn text-xs ${workspaceMode === "organize" ? "cp-btn-primary" : "cp-btn-ghost"}`}
                  >
                    Quản lý collection
                  </button>
                  <button type="button" onClick={() => void onShareWatchlist(activeWatchlist)} className="cp-btn cp-btn-ghost text-xs">
                    Chia sẻ
                  </button>
                  {activeWatchlist.list_type !== "system" && (
                    <button type="button" onClick={() => void onDeleteWatchlist()} className="cp-btn cp-btn-ghost text-xs">
                      Xóa
                    </button>
                  )}
                </div>
              </div>

                <div className="mt-5 space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={workspaceSearch}
                    onChange={(event) => setWorkspaceSearch(event.target.value)}
                    placeholder="Tìm trong danh sách đang mở..."
                    className="cp-input min-w-[220px] flex-1"
                  />
                </div>

                {workspaceMode === "organize" && (
                  <div className="grid gap-3 rounded-[1.2rem] border border-white/10 bg-white/[0.03] p-3">
                    {activeWatchlist.list_type !== "system" && (
                      <div className="grid gap-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
                        <input value={editName} onChange={(event) => setEditName(event.target.value)} className="cp-input" aria-label="Tên collection" />
                        <input value={editDescription} onChange={(event) => setEditDescription(event.target.value)} className="cp-input" aria-label="Mô tả collection" />
                        <button type="button" onClick={() => void onApplyCollectionEdit()} className="cp-btn cp-btn-primary text-xs">
                          Lưu thông tin
                        </button>
                      </div>
                    )}
                    {activeWatchlist.list_type !== "system" && (
                      <label className="inline-flex items-center gap-2 text-xs text-slate-300">
                        <input type="checkbox" checked={editPrivacy} onChange={(event) => setEditPrivacy(event.target.checked)} />
                        Danh sách riêng tư
                      </label>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="cp-chip">{selectedMovieSlugs.length} mục đang chọn</span>
                      <select value={bulkTargetWatchlistId} onChange={(event) => setBulkTargetWatchlistId(event.target.value)} className="cp-select min-w-[180px]">
                        <option value="">Chọn collection đích</option>
                        {watchlists.filter((watchlist) => watchlist.id !== activeWatchlist.id).map((watchlist) => (
                          <option key={watchlist.id} value={watchlist.id}>{watchlist.name}</option>
                        ))}
                      </select>
                      <button type="button" onClick={() => void onBulkMove(false)} className="cp-btn cp-btn-primary text-xs" disabled={!bulkTargetWatchlistId || selectedMovieSlugs.length === 0}>
                        Chuyển
                      </button>
                      <button type="button" onClick={() => void onBulkMove(true)} className="cp-btn cp-btn-ghost text-xs" disabled={!bulkTargetWatchlistId || selectedMovieSlugs.length === 0}>
                        Sao chép
                      </button>
                      <button type="button" onClick={() => void onBulkRemove()} className="cp-btn cp-btn-ghost text-xs" disabled={selectedMovieSlugs.length === 0}>
                        Bỏ khỏi danh sách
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
                    Danh sách này chưa có phim phù hợp với bộ lọc hiện tại.
                  </div>
                ) : (
                  <div
                    className={
                      workspaceMode === "browse"
                        ? "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
                        : viewMode === "grid"
                          ? "grid grid-cols-1 gap-3 xl:grid-cols-2"
                          : "space-y-3"
                    }
                  >
                    {visibleInsights.map((entry, index) => {
                      const activeSelection = selectedMovieSlugs.includes(entry.item.movie_slug);
                      const movie = toMovieFromItem(entry.item);
                      return (
                        <div
                          key={entry.item.id}
                          style={{ animationDelay: `${140 + index * 20}ms` }}
                        >
                          <WatchlistMovieCard
                            entry={entry}
                            movie={movie}
                            viewMode={viewMode}
                            workspaceMode={workspaceMode}
                            activeSelection={activeSelection}
                            activeWatchlistName={activeWatchlist.name}
                            resumeLabel={formatResumeLabel(entry.continueItem)}
                            onToggleSelected={toggleSelectedMovie}
                            onMarkWatched={onMarkWatched}
                            onSaveForLater={() => void onSaveItemForLater(entry)}
                            onRemove={() =>
                              void removeMovieFromWatchlist(activeWatchlist.id, entry.item.movie_slug).then(async () => {
                                setStatusBanner({ tone: "success", text: "Đã bỏ phim khỏi danh sách đang chọn." });
                                await reload();
                              })
                            }
                            onMoveUp={
                              workspaceMode === "organize" && workspaceSort === "manual"
                                ? () => void onPriorityMoveItem(entry.item.movie_slug, -1)
                                : undefined
                            }
                            onMoveDown={
                              workspaceMode === "organize" && workspaceSort === "manual"
                                ? () => void onPriorityMoveItem(entry.item.movie_slug, 1)
                                : undefined
                            }
                          />
                        </div>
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
                        ? isContinueCompleted(entry.continueItem)
                          ? "Hoàn thành"
                          : `Resume tại ${Math.floor(Math.max(entry.continueItem.resumeTime ?? entry.continueItem.currentTime, 0))} giây`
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
