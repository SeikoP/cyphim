import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AppVersionSection } from "../components/AppVersionSection";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { useAuth } from "../contexts/AuthContext";
import { hasBrowserHistoryEntry, useAndroidBackHandler } from "../lib/android-navigation";
import { useRuntimeStatus } from "../runtime/status/runtime-status";
import { decodeUnicode } from "../services/text";
import { syncCloudLibrary } from "../services/cloud";
import { useCloudSyncStatus } from "../services/cloud-sync-status";
import { getContinueWatching, getFavorites, onLibraryUpdated } from "../services/library";
import { getOfflineDownloads, onOfflineDownloadsUpdated } from "../services/offline-downloads";
import { getSharedFavorites } from "../services/shared-favorites";
import { formatEpisodeLabel } from "../services/text";
import { subscribeToUserSettingsSync } from "../services/user-settings";
import { useWatchHistorySyncStatus } from "../services/watch-history-sync-status";
import type { SharedFavoriteMovie } from "../types/movie";

function formatRelativeTime(value?: string): string {
  if (!value) return "vừa cập nhật";
  const timestamp = new Date(value).getTime();
  if (Number.isNaN(timestamp)) return "vừa cập nhật";

  const diffMinutes = Math.max(0, Math.round((Date.now() - timestamp) / 60000));
  if (diffMinutes < 1) return "vừa cập nhật";
  if (diffMinutes < 60) return `${diffMinutes} phút trước`;
  if (diffMinutes < 24 * 60) return `${Math.floor(diffMinutes / 60)} giờ trước`;
  return `${Math.floor(diffMinutes / (24 * 60))} ngày trước`;
}

function getSharedFavoritePoster(item: SharedFavoriteMovie): string {
  return item.posterUrl || item.thumbUrl || "";
}

function formatCloudSyncDomainLabel(domain: string): string {
  if (domain === "watchHistory") return "lịch sử";
  if (domain === "favorites") return "yêu thích";
  if (domain === "userSettings") return "cài đặt";
  if (domain === "notificationPrefs") return "thông báo";
  if (domain === "watchlists") return "watchlist";
  return domain;
}

export function AccountHubPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const runtimeStatus = useRuntimeStatus();
  const watchHistorySyncStatus = useWatchHistorySyncStatus();
  const cloudSyncStatus = useCloudSyncStatus();
  const isAndroidCompact = runtimeStatus?.config.uiProfile === "android-compact";
  const isAdminUser = user?.app_metadata?.role === "admin";
  const isAndroidCloudAuthoritative = Boolean(isAndroidCompact && user && runtimeStatus?.config.cloudEnabled);
  useAndroidBackHandler(Boolean(isAndroidCompact), () => {
    if (hasBrowserHistoryEntry()) {
      navigate(-1);
      return true;
    }
    return false;
  });
  const [continueCount, setContinueCount] = useState(() => getContinueWatching().length);
  const [favoriteCount, setFavoriteCount] = useState(() => getFavorites().length);
  const [downloadCount, setDownloadCount] = useState(() => getOfflineDownloads().length);
  const [sharedFavorites, setSharedFavorites] = useState<SharedFavoriteMovie[]>([]);
  const [loadingSharedFavorites, setLoadingSharedFavorites] = useState(true);
  const [sharedFavoritesError, setSharedFavoritesError] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState("");
  const [lastSettingsSyncAt, setLastSettingsSyncAt] = useState<number | null>(null);

  useEffect(() => {
    const syncLocalState = () => {
      setContinueCount(getContinueWatching().length);
      setFavoriteCount(getFavorites().length);
    };

    syncLocalState();
    return onLibraryUpdated(syncLocalState);
  }, []);

  useEffect(() => {
    const syncDownloads = () => {
      setDownloadCount(getOfflineDownloads().length);
    };

    syncDownloads();
    return onOfflineDownloadsUpdated(syncDownloads);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadSharedFavorites() {
      setLoadingSharedFavorites(true);
      setSharedFavoritesError("");

      try {
        const items = await getSharedFavorites(isAndroidCompact ? 6 : 8);
        if (!cancelled) {
          setSharedFavorites(items);
        }
      } catch (error) {
        if (!cancelled) {
          setSharedFavorites([]);
          setSharedFavoritesError(error instanceof Error ? error.message : "Không thể tải bộ sưu tập chung.");
        }
      } finally {
        if (!cancelled) {
          setLoadingSharedFavorites(false);
        }
      }
    }

    void loadSharedFavorites();
    return () => {
      cancelled = true;
    };
  }, [isAndroidCompact]);

  useEffect(() => {
    if (!user?.id) {
      setLastSettingsSyncAt(null);
      return;
    }

    return subscribeToUserSettingsSync((result) => {
      if (result.userId !== user.id) return;
      const candidate = result.cloudUpdatedAt || result.localUpdatedAt;
      if (!candidate) return;
      const parsed = new Date(candidate).getTime();
      if (!Number.isNaN(parsed)) {
        setLastSettingsSyncAt(parsed);
      }
    });
  }, [user?.id]);

  const handleManualSync = async () => {
    if (!user) {
      setSyncMessage("Đăng nhập để đồng bộ thư viện và cập nhật đóng góp của bạn vào bộ sưu tập chung.");
      return;
    }

    setSyncing(true);
    setSyncMessage("Đang đồng bộ thư viện...");

    try {
      const result = await syncCloudLibrary({ includeUserSettings: true });
      const items = await getSharedFavorites(isAndroidCompact ? 6 : 8);
      setSharedFavorites(items);
      const syncedCount = Object.values(result.domains).filter((entry) => entry.status === "synced").length;
      const failedCount = Object.values(result.domains).filter((entry) => entry.status === "failed").length;
      setSyncMessage(
        failedCount > 0
          ? `Đồng bộ xong một phần. ${syncedCount} miền ổn định, ${failedCount} miền cần retry.`
          : `Đồng bộ xong. ${syncedCount} miền cloud đã ổn định và bộ sưu tập chung đã được làm mới.`
      );
    } catch (error) {
      setSyncMessage(error instanceof Error ? error.message : "Đồng bộ thất bại.");
    } finally {
      setSyncing(false);
    }
  };

  const heroSummary = user
    ? "Đây là hub tài khoản trên mobile: đồng bộ, thư viện cá nhân, lối tắt thiết bị và nhịp cộng đồng được gom về một chỗ."
    : "Bạn vẫn có thể lưu phim cục bộ và xem bộ sưu tập chung. Đăng nhập khi muốn đồng bộ giữa nhiều thiết bị và bật tín hiệu cá nhân trên Android.";

  const localLibrarySummary = user
    ? isAndroidCloudAuthoritative
      ? "Dữ liệu cá nhân đã đồng bộ; cache thiết bị hỗ trợ mở nhanh."
      : "Thư viện cá nhân đang dùng cache thiết bị cho tới khi cloud ổn định."
    : "Thư viện hiện tại chỉ nằm trên thiết bị này cho tới khi bạn đăng nhập và đồng bộ.";

  const accountIdentity = useMemo(() => {
    if (!user?.email) return "Khách trên thiết bị này";
    return decodeUnicode(user.email);
  }, [user]);

  const accountInitial = useMemo(() => {
    const source = user?.email?.trim() || "C";
    return source[0]?.toUpperCase() || "C";
  }, [user]);

  const cloudStatusLabel = user
    ? runtimeStatus?.config.cloudEnabled
      ? isAndroidCompact
        ? "Đã đồng bộ"
        : "Cloud đang kết nối"
      : "Đang dùng cache thiết bị"
    : "Chưa liên kết cloud";

  const cloudStatusClassName = user && runtimeStatus?.config.cloudEnabled
    ? "border-emerald-500/35 bg-emerald-500/12 text-emerald-100"
    : user
      ? "border-amber-500/35 bg-amber-500/12 text-amber-100"
      : "border-white/10 bg-white/[0.05] text-slate-200";
  const failedCloudDomainLabels = useMemo(
    () => cloudSyncStatus.failedDomains.map((domain) => formatCloudSyncDomainLabel(domain)),
    [cloudSyncStatus.failedDomains]
  );
  const pendingCloudDomainLabels = useMemo(
    () => cloudSyncStatus.pendingDomains.map((domain) => formatCloudSyncDomainLabel(domain)),
    [cloudSyncStatus.pendingDomains]
  );
  const cloudSyncHealthLabel = !user
    ? "Chưa có tổng trạng thái cloud"
    : failedCloudDomainLabels.length > 0
      ? `${failedCloudDomainLabels.length} miền cloud lỗi`
      : pendingCloudDomainLabels.length > 0
        ? `${pendingCloudDomainLabels.length} miền đang chờ sync`
        : cloudSyncStatus.lastSuccessfulSyncAt
          ? "Cloud ổn trên toàn bộ miền"
          : "Cloud chưa có mốc ổn định";
  const cloudSyncHealthClassName = failedCloudDomainLabels.length > 0
    ? "border-red-500/35 bg-red-500/12 text-red-100"
    : pendingCloudDomainLabels.length > 0
      ? "border-amber-500/35 bg-amber-500/12 text-amber-100"
      : cloudSyncStatus.lastSuccessfulSyncAt
        ? "border-emerald-500/35 bg-emerald-500/12 text-emerald-100"
        : "border-white/10 bg-white/[0.05] text-slate-200";
  const cloudSyncHealthDetail = !user
    ? ""
    : failedCloudDomainLabels.length > 0
      ? `Lỗi ở ${failedCloudDomainLabels.join(", ")}.`
      : pendingCloudDomainLabels.length > 0
        ? `Đang chờ đồng bộ ${pendingCloudDomainLabels.join(", ")}.`
        : "";
  const hasStableWatchHistorySync = Boolean(
    user && watchHistorySyncStatus.lastSuccessfulSyncAt && watchHistorySyncStatus.phase !== "error"
  );
  const watchHistorySyncLabel = !user
    ? "Lịch sử chỉ ở thiết bị"
    : watchHistorySyncStatus.phase === "error"
      ? "Lỗi đồng bộ lịch sử"
      : watchHistorySyncStatus.pendingCount > 0 && !hasStableWatchHistorySync
        ? `${watchHistorySyncStatus.pendingCount} mục chờ ghi DB`
        : (watchHistorySyncStatus.phase === "syncing" || watchHistorySyncStatus.phase === "enriching") && !hasStableWatchHistorySync
          ? "Đang ghi lịch sử"
          : hasStableWatchHistorySync
            ? "Lịch sử đã lên cloud"
            : "Lịch sử chưa ghi cloud";
  const watchHistorySyncClassName = watchHistorySyncStatus.phase === "error"
    ? "border-red-500/35 bg-red-500/12 text-red-100"
    : watchHistorySyncStatus.pendingCount > 0 && !hasStableWatchHistorySync
      ? "border-amber-500/35 bg-amber-500/12 text-amber-100"
      : hasStableWatchHistorySync
        ? "border-emerald-500/35 bg-emerald-500/12 text-emerald-100"
        : "border-white/10 bg-white/[0.05] text-slate-200";
  const watchHistorySyncDetail = user && watchHistorySyncStatus.lastError
    ? watchHistorySyncStatus.lastError
    : user && watchHistorySyncStatus.pendingCount > 0 && !hasStableWatchHistorySync
      ? "Các mốc xem đã được giữ cục bộ và sẽ thử ghi lại lên Supabase."
      : "";

  const lastSyncAt = useMemo(() => {
    const timestamps = [watchHistorySyncStatus.lastSuccessfulSyncAt, lastSettingsSyncAt, cloudSyncStatus.lastSuccessfulSyncAt].filter(
      (value): value is number => typeof value === "number" && value > 0
    );
    if (timestamps.length === 0) return null;
    return Math.max(...timestamps);
  }, [cloudSyncStatus.lastSuccessfulSyncAt, lastSettingsSyncAt, watchHistorySyncStatus.lastSuccessfulSyncAt]);

  const lastSyncLabel = user
    ? lastSyncAt
      ? `Lần đồng bộ gần nhất ${formatRelativeTime(new Date(lastSyncAt).toISOString())}`
      : runtimeStatus?.config.cloudEnabled
        ? "Chưa ghi nhận lần đồng bộ gần nhất trên thiết bị này."
        : "Cloud đang suy giảm nên chưa có mốc đồng bộ ổn định."
    : "Đăng nhập để có mốc đồng bộ giữa nhiều thiết bị.";

  const summaryChips = useMemo(() => {
    return [
      user ? "Đã đăng nhập" : "Khách",
      runtimeStatus?.config.device === "android" ? "Android" : runtimeStatus?.config.device || "Thiết bị khác",
      isAndroidCloudAuthoritative ? "Đã đồng bộ" : runtimeStatus?.config.cloudEnabled ? "Cloud bật" : "Cache thiết bị",
      cloudSyncHealthLabel,
      isAndroidCompact ? "Mobile hub" : "Hub đầy đủ",
    ];
  }, [cloudSyncHealthLabel, isAndroidCloudAuthoritative, isAndroidCompact, runtimeStatus, user]);

  if (isAndroidCompact) {
    return (
      <section className="mx-auto w-full max-w-3xl space-y-3 px-3 py-3">
        <div className="cp-detail-section cp-reveal overflow-hidden p-0">
          <div className="relative isolate overflow-hidden rounded-[inherit]">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(255,92,69,0.16),transparent_34%),radial-gradient(circle_at_bottom_right,rgba(56,189,248,0.14),transparent_28%),linear-gradient(145deg,rgba(10,13,20,0.98),rgba(16,20,30,0.9))]" aria-hidden="true" />
            <div className="relative p-4">
              <div className="flex items-center gap-3">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.06] text-xl font-black text-white">
                  {accountInitial}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-cinema-accentSoft">Tài khoản</p>
                  <h1 className="truncate text-lg font-bold text-white">{accountIdentity}</h1>
                  <p className="mt-1 truncate text-xs text-slate-400">{cloudStatusLabel}</p>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2">
                <article className="rounded-2xl border border-white/10 bg-white/[0.04] p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Xem tiếp</p>
                  <p className="mt-1 text-xl font-black text-white">{continueCount}</p>
                </article>
                <article className="rounded-2xl border border-white/10 bg-white/[0.04] p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Yêu thích</p>
                  <p className="mt-1 text-xl font-black text-white">{favoriteCount}</p>
                </article>
                <article className="rounded-2xl border border-white/10 bg-white/[0.04] p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Tải xuống</p>
                  <p className="mt-1 text-xl font-black text-white">{downloadCount}</p>
                </article>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                <span className={`cp-chip ${user ? "cp-chip-active" : "cp-chip-soft"}`}>
                  {user ? "Đã đăng nhập" : "Khách"}
                </span>
                <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${cloudStatusClassName}`}>
                  {cloudStatusLabel}
                </span>
                <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${cloudSyncHealthClassName}`}>
                  {cloudSyncHealthLabel}
                </span>
                <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${watchHistorySyncClassName}`}>
                  {watchHistorySyncLabel}
                </span>
                <span className="cp-chip">{lastSyncAt ? formatRelativeTime(new Date(lastSyncAt).toISOString()) : "Chưa đồng bộ"}</span>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2">
                {user ? (
                  <button
                    type="button"
                    onClick={() => void handleManualSync()}
                    disabled={syncing || (runtimeStatus ? !runtimeStatus.config.cloudEnabled : false)}
                    className="cp-btn cp-btn-primary min-h-11 justify-center whitespace-nowrap text-sm"
                  >
                    {syncing ? "Đang đồng bộ" : "Đồng bộ"}
                  </button>
                ) : (
                  <Link to="/auth" className="cp-btn cp-btn-primary min-h-11 justify-center whitespace-nowrap text-sm">
                    Đăng nhập
                  </Link>
                )}
                <Link to="/cai-dat" className="cp-btn cp-btn-ghost min-h-11 justify-center whitespace-nowrap text-sm">
                  Cài đặt
                </Link>
              </div>
              {syncMessage && (
                <p className={`mt-3 text-sm ${syncMessage.includes("thất bại") || syncMessage.includes("Không thể") ? "text-red-300" : "text-slate-200"}`}>
                  {syncMessage}
                </p>
              )}
              {watchHistorySyncDetail && (
                <p className="mt-2 text-xs leading-5 text-amber-200">{watchHistorySyncDetail}</p>
              )}
              {cloudSyncHealthDetail && (
                <p className={`mt-2 text-xs leading-5 ${failedCloudDomainLabels.length > 0 ? "text-red-200" : "text-amber-200"}`}>{cloudSyncHealthDetail}</p>
              )}
            </div>
          </div>
        </div>

        <div className="cp-detail-section cp-reveal p-4" style={{ animationDelay: "30ms" }}>
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="cp-eyebrow">Truy cập nhanh</p>
              <h2 className="cp-title-section mt-1">Thư viện của bạn</h2>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Link to="/lich-su" className="cp-btn cp-btn-ghost min-h-12 justify-center whitespace-nowrap text-sm">
              Lịch sử
            </Link>
            <Link to="/danh-sach-xem" className="cp-btn cp-btn-ghost min-h-12 justify-center whitespace-nowrap text-sm">
              Danh sách
            </Link>
            <Link to="/tai-xuong" className="cp-btn cp-btn-ghost min-h-12 justify-center whitespace-nowrap text-sm">
              Tải xuống
            </Link>
            <Link to="/xep-hang" className="cp-btn cp-btn-ghost min-h-12 justify-center whitespace-nowrap text-sm">
              Xếp hạng
            </Link>
            {isAdminUser && (
              <Link to="/admin" className="cp-btn cp-btn-primary min-h-12 justify-center whitespace-nowrap text-sm">
                Admin
              </Link>
            )}
          </div>
          <p className="mt-3 text-xs leading-5 text-slate-400">
            {isAndroidCloudAuthoritative
              ? "Dữ liệu cá nhân đã đồng bộ; cache thiết bị hỗ trợ mở nhanh khi cần."
              : localLibrarySummary}
          </p>
        </div>

        <div className="cp-detail-section cp-reveal p-4" style={{ animationDelay: "45ms" }}>
          <div className="mb-4">
            <p className="cp-eyebrow">Phiên bản</p>
            <h2 className="cp-title-section mt-1">Cập nhật ứng dụng</h2>
          </div>
          <AppVersionSection />
        </div>

        <div className="cp-detail-section cp-reveal p-4" style={{ animationDelay: "60ms" }}>
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="cp-eyebrow">Cộng đồng</p>
              <h2 className="cp-title-section mt-1">Phim nổi bật</h2>
            </div>
            {sharedFavorites.length > 0 && <span className="cp-chip">{sharedFavorites.length} phim</span>}
          </div>

          {loadingSharedFavorites ? (
            <LoadingSkeleton rows={3} className="mt-4" />
          ) : sharedFavoritesError ? (
            <div className="mt-4 rounded-2xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-200">
              {sharedFavoritesError}
            </div>
          ) : sharedFavorites.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-white/10 bg-white/[0.03] p-4 text-sm text-slate-400">
              Chưa có phim nổi bật trong bộ sưu tập chung.
            </div>
          ) : (
            <div className="mt-4 space-y-2">
              {sharedFavorites.slice(0, 4).map((item, index) => {
                const poster = getSharedFavoritePoster(item);
                const title = decodeUnicode(item.movieName || item.movieSlug);
                const episodeLabel = formatEpisodeLabel(item.currentEpisode || item.episodeCurrent || "");

                return (
                  <Link
                    key={`${item.movieSlug}-${index}`}
                    to={`/phim/${item.movieSlug}`}
                    className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-2.5"
                  >
                    <div className="h-16 w-11 shrink-0 overflow-hidden rounded-xl bg-slate-900">
                      {poster ? (
                        <img src={poster} alt={title} className="h-full w-full object-cover" loading="lazy" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[9px] text-slate-500">No</div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="cp-chip">#{index + 1}</span>
                        <span className="truncate text-[11px] font-semibold text-slate-400">{item.favoriteCount} lượt yêu thích</span>
                      </div>
                      <p className="mt-1 line-clamp-1 text-sm font-semibold text-white">{title}</p>
                      <p className="mt-0.5 truncate text-xs text-slate-500">{episodeLabel || formatRelativeTime(item.latestFavoritedAt)}</p>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto w-full max-w-7xl space-y-4 px-4 py-6 sm:px-8">
      <div className="cp-detail-section cp-reveal overflow-hidden p-0">
        <div className="relative isolate overflow-hidden rounded-[inherit]">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(229,9,20,0.22),transparent_36%),radial-gradient(circle_at_bottom_right,rgba(56,189,248,0.14),transparent_30%),linear-gradient(135deg,rgba(7,10,18,0.98),rgba(13,18,32,0.88))]" aria-hidden="true" />
          <div className="relative grid gap-4 p-4 sm:p-5 lg:grid-cols-[1.15fr_0.85fr]">
            <div>
              <p className="cp-eyebrow">Account Hub</p>
              <h1 className="cp-title-page mt-1">Tài khoản & cộng đồng</h1>
              <p className="cp-subtitle mt-2 max-w-2xl">{heroSummary}</p>
              <div className="mt-4 rounded-[1.35rem] border border-white/10 bg-white/[0.04] p-3 sm:p-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-cinema-accent/30 bg-cinema-accent/12 text-lg font-bold text-white">
                    {accountInitial}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-cinema-accentSoft">Tài khoản hiện tại</p>
                    <p className="truncate text-base font-semibold text-white">{accountIdentity}</p>
                    <p className="mt-1 text-xs text-slate-400">{lastSyncLabel}</p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <span className={`cp-chip ${user ? "cp-chip-active" : "cp-chip-soft"}`}>
                    {user ? "Đã liên kết tài khoản" : "Chưa đăng nhập"}
                  </span>
                  <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${cloudStatusClassName}`}>
                    {cloudStatusLabel}
                  </span>
                  <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${cloudSyncHealthClassName}`}>
                    {cloudSyncHealthLabel}
                  </span>
                  <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${watchHistorySyncClassName}`}>
                    {watchHistorySyncLabel}
                  </span>
                  <span className="cp-chip">
                    {isAndroidCloudAuthoritative ? "Đã đồng bộ" : user && runtimeStatus?.config.cloudEnabled ? "Đồng bộ đa thiết bị" : "Lưu cục bộ/cache"}
                  </span>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {summaryChips.map((chip) => (
                  <span key={chip} className="cp-chip">{chip}</span>
                ))}
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {user ? (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleManualSync()}
                      disabled={syncing || (runtimeStatus ? !runtimeStatus.config.cloudEnabled : false)}
                      className="cp-btn cp-btn-primary text-sm"
                    >
                      {syncing ? "Đang đồng bộ..." : "Đồng bộ ngay"}
                    </button>
                    <Link to="/danh-sach-xem" className="cp-btn cp-btn-ghost text-sm">
                      Danh sách xem
                    </Link>
                    <Link to="/cai-dat" className="cp-btn cp-btn-ghost text-sm">
                      Cài đặt nâng cao
                    </Link>
                  </>
                ) : (
                  <>
                    <Link to="/auth" className="cp-btn cp-btn-primary text-sm">
                      Đăng nhập để đồng bộ
                    </Link>
                    <Link to="/danh-sach/phim-moi-cap-nhat" className="cp-btn cp-btn-ghost text-sm">
                      Mở khám phá
                    </Link>
                  </>
                )}
              </div>
              {syncMessage && (
                <p className={`mt-3 text-sm ${syncMessage.includes("thất bại") || syncMessage.includes("Không thể") ? "text-red-300" : "text-slate-200"}`}>
                  {syncMessage}
                </p>
              )}
              {watchHistorySyncDetail && (
                <p className="mt-2 text-xs leading-5 text-amber-200">{watchHistorySyncDetail}</p>
              )}
              {cloudSyncHealthDetail && (
                <p className={`mt-2 text-xs leading-5 ${failedCloudDomainLabels.length > 0 ? "text-red-200" : "text-amber-200"}`}>{cloudSyncHealthDetail}</p>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <article className="cp-compact-info-card p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Trạng thái cloud</p>
                <p className="mt-1 text-lg font-bold text-white">{user ? "Đã kết nối" : "Guest mode"}</p>
                <p className={`mt-1 text-xs ${user && runtimeStatus?.config.cloudEnabled ? "text-emerald-200" : user ? "text-amber-200" : "text-slate-400"}`}>
                  {cloudStatusLabel}
                </p>
              </article>
              <article className="cp-compact-info-card p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Đồng bộ gần nhất</p>
                <p className="mt-1 text-lg font-bold text-white">{lastSyncAt ? formatRelativeTime(new Date(lastSyncAt).toISOString()) : "Chưa có"}</p>
                <p className="mt-1 text-xs text-slate-400">{user ? `${cloudSyncHealthLabel} • ${watchHistorySyncLabel}` : "Sẽ xuất hiện khi bạn đăng nhập và bắt đầu đồng bộ."}</p>
              </article>
              <article className="cp-compact-info-card p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Xem tiếp</p>
                <p className="mt-1 text-2xl font-bold text-white">{continueCount}</p>
                <p className="mt-1 text-xs text-slate-400">Tiến trình cá nhân đang lưu trên scope hiện tại</p>
              </article>
              <article className="cp-compact-info-card p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Yêu thích</p>
                <p className="mt-1 text-2xl font-bold text-white">{favoriteCount}</p>
                <p className="mt-1 text-xs text-slate-400">{localLibrarySummary}</p>
              </article>
              <article className="cp-compact-info-card p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Tải xuống</p>
                <p className="mt-1 text-2xl font-bold text-white">{downloadCount}</p>
                <p className="mt-1 text-xs text-slate-400">Các tác vụ thuần thiết bị vẫn hoạt động riêng với account</p>
              </article>
              <article className="cp-compact-info-card p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Cộng đồng</p>
                <p className="mt-1 text-2xl font-bold text-white">{sharedFavorites.length}</p>
                <p className="mt-1 text-xs text-slate-400">Phim đang nổi bật trong bộ sưu tập chung</p>
              </article>
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[0.95fr_1.05fr]">
        <div className="space-y-4">
          <div className="cp-detail-section cp-reveal p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="cp-eyebrow">Tác vụ nhanh</p>
                <h2 className="cp-title-section mt-1">Điểm vào quen thuộc</h2>
              </div>
              <Link to="/tim-kiem" className="cp-btn cp-btn-ghost text-sm">
                Tìm phim
              </Link>
            </div>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <Link to="/lich-su" className="cp-btn cp-btn-ghost min-h-12 justify-start text-sm">
                Lịch sử xem
              </Link>
              <Link to="/tai-xuong" className="cp-btn cp-btn-ghost min-h-12 justify-start text-sm">
                Phim đã tải
              </Link>
              <Link to="/danh-sach-xem" className="cp-btn cp-btn-ghost min-h-12 justify-start text-sm">
                Danh sách xem
              </Link>
              <Link to="/xep-hang" className="cp-btn cp-btn-ghost min-h-12 justify-start text-sm">
                Bảng xếp hạng
              </Link>
              <Link to="/danh-sach/phim-moi-cap-nhat" className="cp-btn cp-btn-ghost min-h-12 justify-start text-sm">
                Khám phá phim mới
              </Link>
              <Link to="/cai-dat" className="cp-btn cp-btn-ghost min-h-12 justify-start text-sm">
                Cài đặt chi tiết
              </Link>
              {isAdminUser && (
                <Link to="/admin" className="cp-btn cp-btn-primary min-h-12 justify-start text-sm">
                  Bảng admin
                </Link>
              )}
            </div>
          </div>

          <div className="cp-detail-section cp-reveal p-4 sm:p-5" style={{ animationDelay: "30ms" }}>
            <p className="cp-eyebrow">Trạng thái Android</p>
            <h2 className="cp-title-section mt-1">Tín hiệu cá nhân trên guest</h2>
            <p className="mt-2 text-sm text-slate-300">
              {!user && runtimeStatus?.config.device === "android"
                ? "Android guest chỉ giữ yêu thích cục bộ. Badge tập mới và feed phim đã lưu sẽ bật lại sau khi bạn đăng nhập."
                : isAndroidCloudAuthoritative
                  ? "Khi đã đăng nhập trên Android, lịch sử xem, yêu thích và watchlist được đồng bộ giữa các thiết bị; cache chỉ dùng để mở nhanh và fallback khi mạng lỗi."
                  : "Khi cloud suy giảm, Android vẫn đọc cache thiết bị nhưng các thay đổi cần đồng bộ lại trước khi được xem là hoàn tất."}
            </p>
            <div className="mt-4 flex flex-wrap gap-2 text-xs">
              <span className="cp-chip">Cloud {runtimeStatus?.config.cloudEnabled ? "bật" : "suy giảm"}</span>
              <span className="cp-chip">Offline {runtimeStatus?.capabilities.offlineDownload ? "sẵn sàng" : "chưa sẵn sàng"}</span>
              <span className="cp-chip">Mode {runtimeStatus?.config.mode || "unknown"}</span>
            </div>
          </div>
        </div>

        <div className="cp-detail-section cp-reveal p-4 sm:p-5" style={{ animationDelay: "45ms" }}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="cp-eyebrow">Bộ sưu tập chung</p>
              <h2 className="cp-title-section mt-1">Phim được yêu thích nhiều nhất</h2>
              <p className="mt-2 text-sm text-slate-300">
                Mục này gom từ các phim mà user đã đăng nhập thêm vào yêu thích. Guest xem được nhưng không đóng góp cho bảng chung cho tới khi đăng nhập và đồng bộ.
              </p>
            </div>
            {sharedFavorites.length > 0 && (
              <span className="cp-chip">{sharedFavorites.length} phim nổi bật</span>
            )}
          </div>

          {loadingSharedFavorites ? (
            <LoadingSkeleton rows={4} className="mt-4" />
          ) : sharedFavoritesError ? (
            <div className="mt-4 rounded-2xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-200">
              {sharedFavoritesError}
            </div>
          ) : sharedFavorites.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-white/10 bg-white/[0.03] p-4 text-sm text-slate-400">
              Chưa có phim nào đủ dữ liệu để dựng bộ sưu tập chung.
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {sharedFavorites.map((item, index) => {
                const poster = getSharedFavoritePoster(item);
                const title = decodeUnicode(item.movieName || item.movieSlug);
                const origin = decodeUnicode(item.originName || "");
                const episodeLabel = formatEpisodeLabel(item.currentEpisode || item.episodeCurrent || "");

                return (
                  <Link
                    key={`${item.movieSlug}-${index}`}
                    to={`/phim/${item.movieSlug}`}
                    className="group flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3 transition hover:border-white/20 hover:bg-white/[0.05]"
                  >
                    <div className="h-20 w-14 shrink-0 overflow-hidden rounded-xl bg-slate-900">
                      {poster ? (
                        <img src={poster} alt={title} className="h-full w-full object-cover" loading="lazy" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[10px] text-slate-500">No poster</div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="cp-chip border-cinema-accent/30 bg-cinema-accent/10 text-cinema-accentSoft">
                          #{index + 1}
                        </span>
                        <span className="cp-chip">{item.favoriteCount} lượt yêu thích</span>
                        <span className="cp-chip">{formatRelativeTime(item.latestFavoritedAt)}</span>
                      </div>
                      <h3 className="mt-2 line-clamp-2 text-sm font-semibold text-white transition group-hover:text-cinema-accentSoft">
                        {title}
                      </h3>
                      {origin && <p className="mt-1 truncate text-xs text-slate-400">{origin}</p>}
                      <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-400">
                        {episodeLabel && <span>{episodeLabel}</span>}
                        {!episodeLabel && <span>Đang nổi trong cộng đồng</span>}
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
