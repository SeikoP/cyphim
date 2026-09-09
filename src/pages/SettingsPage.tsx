import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { SettingsPanel } from "../components/SettingsPanel";
import { AppVersionSection } from "../components/AppVersionSection";
import { useAuth } from "../contexts/AuthContext";
import { useSettings } from "../contexts/SettingsContext";
import { clearRuntimeCacheScope, type RuntimeCacheScope } from "../runtime/cache/cache-scopes";
import { resetOperationRecoveryState, useOperationRecoveryStatus } from "../runtime/recovery/operation-recovery";
import { getPlaybackRecoverySnapshot, resetPlaybackRecoveryState } from "../runtime/recovery/playback-recovery";
import { useSchedulerStatus } from "../runtime/scheduler/use-scheduler-status";
import { STORAGE_POLICY } from "../runtime/storage/storage-policy";
import { useRuntimeStatus } from "../runtime/status/runtime-status";
import { decodeUnicode } from "../services/text";
import { clearPlaybackCaches } from "../services/cache-manager";
import { syncCloudLibrary } from "../services/cloud";
import { useCloudSyncStatus } from "../services/cloud-sync-status";
import { getTaxonomyOptions } from "../services/phimapi/catalog";
import { buildCatalogBrowseHref, CATALOG_LIST_TYPE_LABELS } from "../services/personalization";
import { useWatchHistorySyncStatus } from "../services/watch-history-sync-status";
import type { AppTone } from "../types/movie";
import type { CatalogSortField, CatalogSortType, TaxonomyOption } from "../types/phimapi";

type SettingsTab = "playback" | "browse" | "notifications" | "device" | "advanced";

const SETTINGS_TABS: Array<{ id: SettingsTab; label: string; desc: string }> = [
  { id: "playback", label: "Phát lại", desc: "Chất lượng, âm lượng, resume và autoplay." },
  { id: "browse", label: "Khám phá", desc: "Cá nhân hóa Home và điểm vào thư viện phim." },
  { id: "notifications", label: "Tài khoản & Đồng bộ", desc: "Đăng nhập, danh sách xem và cloud sync." },
  { id: "device", label: "Dữ liệu & Thiết bị", desc: "Cache, tải xuống và trạng thái thiết bị." },
  { id: "advanced", label: "Nâng cao", desc: "Runtime, recovery, scheduler và storage." },
];

const ANDROID_SETTINGS_TABS: Array<{ id: SettingsTab; label: string; desc: string }> = [
  { id: "playback", label: "Phát lại", desc: "Chất lượng, âm lượng, resume và autoplay." },
  { id: "browse", label: "Giao diện & preset", desc: "Chọn tông màu và điểm vào Khám phá mặc định." },
  { id: "device", label: "Tải xuống", desc: "Quản lý cache phát lại và tải xuống trên thiết bị này." },
  { id: "notifications", label: "Tài khoản", desc: "Đăng nhập và đồng bộ thư viện cá nhân." },
];

const TAB_ICONS: Record<SettingsTab, string> = {
  playback: "play_circle",
  browse: "palette",
  device: "download",
  notifications: "person",
  advanced: "settings",
};

const SORT_OPTIONS: Array<{ value: `${CatalogSortField}:${CatalogSortType}`; label: string }> = [
  { value: "modified.time:desc", label: "Mới cập nhật" },
  { value: "_id:desc", label: "Mới thêm" },
  { value: "year:desc", label: "Năm mới nhất" },
  { value: "year:asc", label: "Năm cũ nhất" },
];

const APP_TONE_OPTIONS: Array<{ value: AppTone; label: string; description: string }> = [
  { value: "ember", label: "Lục bảo điện ảnh", description: "Tông mặc định OLED với điểm nhấn xanh lục bảo." },
  { value: "gold", label: "Hổ phách", description: "Sang hơn, dịu hơn, hợp kiểu thư viện phim cổ điển." },
  { value: "ocean", label: "Xanh lam", description: "Mát hơn, sáng rõ hơn ở các điểm nhấn và nút chính." },
  { value: "jade", label: "Ngọc lục", description: "Êm hơn, hiện đại hơn, giảm cảm giác đỏ gắt toàn trang." },
  { value: "violet", label: "Tím điện ảnh", description: "Tím sâu với điểm sáng dịu cho cảm giác màn ảnh đêm." },
  { value: "wine", label: "Đỏ rượu vang", description: "Đỏ trầm, ấm và đậm chất phòng chiếu cổ điển." },
  { value: "mono", label: "Trắng đen OLED", description: "Tối giản đơn sắc, tương phản rõ trên màn hình OLED." },
];

const FEATURED_BROWSE_COUNTRY_SLUGS = ["han-quoc", "trung-quoc", "nhat-ban", "au-my", "thai-lan", "viet-nam"];
const FEATURED_BROWSE_CATEGORY_SLUGS = ["hanh-dong", "tinh-cam", "co-trang", "kinh-di", "hoat-hinh", "vien-tuong"];

function formatCloudSyncDomainLabel(domain: string): string {
  if (domain === "watchHistory") return "lịch sử";
  if (domain === "favorites") return "yêu thích";
  if (domain === "userSettings") return "cài đặt";
  if (domain === "notificationPrefs") return "thông báo";
  if (domain === "watchlists") return "watchlist";
  return domain;
}

function getCatalogSortLabel(sortField: CatalogSortField, sortType: CatalogSortType): string {
  if (sortField === "modified.time") return "Mới cập nhật";
  if (sortField === "_id") return "Mới thêm";
  return sortType === "desc" ? "Năm mới nhất" : "Năm cũ nhất";
}

function PreferencePill({
  active,
  label,
  description,
  onClick,
}: {
  active: boolean;
  label: string;
  description: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-2xl border px-3 py-3 text-left transition ${
        active
          ? "border-cinema-accent/50 bg-cinema-accent/12 text-white"
          : "border-white/10 bg-white/[0.03] text-slate-200 hover:border-white/20 hover:bg-white/[0.05]"
      }`}
    >
      <p className="text-sm font-semibold">{label}</p>
      <p className="mt-1 text-xs text-slate-400">{description}</p>
    </button>
  );
}

function SettingsSection({
  title,
  eyebrow,
  children,
  action,
  sectionId,
  compact,
}: {
  title: string;
  eyebrow?: string;
  children: ReactNode;
  action?: ReactNode;
  sectionId?: string;
  compact?: boolean;
}) {
  return (
    <div
      id={sectionId}
      className={compact ? "rounded-[1.35rem] border border-white/10 bg-white/[0.03] p-4" : "cp-detail-section cp-reveal p-4 sm:p-5"}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          {eyebrow && <p className="cp-eyebrow">{eyebrow}</p>}
          <h2 className={compact ? "mt-1 text-base font-semibold text-white" : "cp-title-section mt-1"}>{title}</h2>
        </div>
        {action}
      </div>
      <div className="mt-4">{children}</div>
    </div>
  );
}

export function SettingsPage({ initialTab = "playback" }: { initialTab?: SettingsTab }) {
  const location = useLocation();
  const { user } = useAuth();
  const { settings, loading, updateAppTone, updateHomeSpotlightSource, updateHomePreviewDensity, updateCatalogDefaultListType, updateCatalogDefaultSort, updateCatalogDefaultCountry, updateCatalogDefaultCategory } = useSettings();
  const runtimeStatus = useRuntimeStatus();
  const schedulerTasks = useSchedulerStatus();
  const recoveryStates = useOperationRecoveryStatus();
  const watchHistorySyncStatus = useWatchHistorySyncStatus();
  const cloudSyncStatus = useCloudSyncStatus();
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState("");
  const [cacheMessage, setCacheMessage] = useState("");
  const [recoveryMessage, setRecoveryMessage] = useState("");
  const [operationRecoveryMessage, setOperationRecoveryMessage] = useState("");
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [categoryOptions, setCategoryOptions] = useState<TaxonomyOption[]>([]);
  const [countryOptions, setCountryOptions] = useState<TaxonomyOption[]>([]);
  const recoveryEntries = Object.entries(getPlaybackRecoverySnapshot());
  const isAndroidCompact = runtimeStatus?.config.uiProfile === "android-compact";
  const isAndroidCloudAuthoritative = Boolean(isAndroidCompact && user && runtimeStatus?.config.cloudEnabled);
  const watchHistorySyncLabel = !user
    ? "Lịch sử chỉ lưu trên thiết bị"
    : watchHistorySyncStatus.phase === "error"
      ? "Lỗi ghi watch_history"
      : watchHistorySyncStatus.pendingCount > 0
        ? `${watchHistorySyncStatus.pendingCount} mục chờ ghi DB`
        : watchHistorySyncStatus.lastSuccessfulSyncAt
          ? "watch_history đã đồng bộ"
          : "watch_history chưa có mốc sync";
  const watchHistorySyncTone = watchHistorySyncStatus.phase === "error"
    ? "text-red-300"
    : watchHistorySyncStatus.pendingCount > 0
      ? "text-amber-300"
      : user && watchHistorySyncStatus.lastSuccessfulSyncAt
        ? "text-emerald-300"
        : "text-slate-300";
  const failedCloudDomainLabels = useMemo(
    () => cloudSyncStatus.failedDomains.map((domain) => formatCloudSyncDomainLabel(domain)),
    [cloudSyncStatus.failedDomains]
  );
  const pendingCloudDomainLabels = useMemo(
    () => cloudSyncStatus.pendingDomains.map((domain) => formatCloudSyncDomainLabel(domain)),
    [cloudSyncStatus.pendingDomains]
  );
  const cloudSyncLabel = !user
    ? "Chưa có tổng trạng thái cloud"
    : failedCloudDomainLabels.length > 0
      ? `${failedCloudDomainLabels.length} miền cloud lỗi`
      : pendingCloudDomainLabels.length > 0
        ? `${pendingCloudDomainLabels.length} miền chờ sync`
        : cloudSyncStatus.lastSuccessfulSyncAt
          ? "Tất cả miền cloud ổn"
          : "Cloud chưa có mốc sync";
  const cloudSyncTone = failedCloudDomainLabels.length > 0
    ? "text-red-300"
    : pendingCloudDomainLabels.length > 0
      ? "text-amber-300"
      : user && cloudSyncStatus.lastSuccessfulSyncAt
        ? "text-emerald-300"
        : "text-slate-300";
  const visibleTabs = isAndroidCompact ? ANDROID_SETTINGS_TABS : SETTINGS_TABS;
  const settingsSearchParams = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const requestedTab = settingsSearchParams.get("tab");
  const requestedSection = settingsSearchParams.get("section");

  useEffect(() => {
    if (!requestedTab) return;
    if (visibleTabs.some((tab) => tab.id === requestedTab)) {
      setActiveTab(requestedTab as SettingsTab);
    }
  }, [requestedTab, visibleTabs]);

  useEffect(() => {
    if (!requestedSection) return;
    const timer = window.setTimeout(() => {
      document.getElementById(requestedSection)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [activeTab, requestedSection]);

  useEffect(() => {
    let cancelled = false;

    async function loadTaxonomy() {
      try {
        const { categories, countries } = await getTaxonomyOptions();
        if (cancelled) return;
        setCategoryOptions(categories);
        setCountryOptions(countries);
      } catch {
        if (!cancelled) {
          setCategoryOptions([]);
          setCountryOptions([]);
        }
      }
    }

    void loadTaxonomy();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (visibleTabs.some((tab) => tab.id === activeTab)) return;
    setActiveTab(visibleTabs[0]?.id ?? "playback");
  }, [activeTab, visibleTabs]);

  const defaultCatalogHref = useMemo(() => buildCatalogBrowseHref({
    listType: settings.catalog_default_list_type,
    sortField: settings.catalog_default_sort_field,
    sortType: settings.catalog_default_sort_type,
    country: settings.catalog_default_country,
    category: settings.catalog_default_category,
  }), [
    settings.catalog_default_category,
    settings.catalog_default_country,
    settings.catalog_default_list_type,
    settings.catalog_default_sort_field,
    settings.catalog_default_sort_type,
  ]);

  const defaultCountryLabel = useMemo(
    () => countryOptions.find((item) => item.slug === settings.catalog_default_country)?.name || settings.catalog_default_country,
    [countryOptions, settings.catalog_default_country]
  );
  const defaultCategoryLabel = useMemo(
    () => categoryOptions.find((item) => item.slug === settings.catalog_default_category)?.name || settings.catalog_default_category,
    [categoryOptions, settings.catalog_default_category]
  );
  const defaultCatalogSortLabel = useMemo(
    () => getCatalogSortLabel(settings.catalog_default_sort_field, settings.catalog_default_sort_type),
    [settings.catalog_default_sort_field, settings.catalog_default_sort_type]
  );
  const defaultBrowseTitle = useMemo(() => {
    const listLabel = CATALOG_LIST_TYPE_LABELS[settings.catalog_default_list_type];
    if (defaultCountryLabel) return `${listLabel} · ${defaultCountryLabel}`;
    if (defaultCategoryLabel) return `${listLabel} · ${defaultCategoryLabel}`;
    return listLabel;
  }, [defaultCategoryLabel, defaultCountryLabel, settings.catalog_default_list_type]);
  const defaultBrowseSummary = useMemo(() => {
    const scopeLabel = defaultCountryLabel || defaultCategoryLabel || "không khóa quốc gia hay thể loại";
    return `Preset Đi thẳng hiện sẽ mở ${CATALOG_LIST_TYPE_LABELS[settings.catalog_default_list_type].toLowerCase()}, ưu tiên ${scopeLabel} và giữ nhịp sắp xếp ${defaultCatalogSortLabel.toLowerCase()}.`;
  }, [defaultCatalogSortLabel, defaultCategoryLabel, defaultCountryLabel, settings.catalog_default_list_type]);
  const browseSyncChips = useMemo(() => {
    const chips = [isAndroidCompact && user ? "Cache thiết bị" : "Lưu cục bộ ngay"];
    if (isAndroidCloudAuthoritative) chips.push("Đã đồng bộ");
    else if (user && runtimeStatus?.config.cloudEnabled) chips.push("Sync cloud tự động");
    else if (user) chips.push("Đang dùng cache thiết bị");
    else chips.push("Đăng nhập để sync cloud");
    return chips;
  }, [isAndroidCloudAuthoritative, isAndroidCompact, runtimeStatus?.config.cloudEnabled, user]);
  const featuredBrowseCountries = useMemo(
    () => countryOptions.filter((item) => FEATURED_BROWSE_COUNTRY_SLUGS.includes(item.slug)).slice(0, 6),
    [countryOptions]
  );
  const featuredBrowseCategories = useMemo(
    () => categoryOptions.filter((item) => FEATURED_BROWSE_CATEGORY_SLUGS.includes(item.slug)).slice(0, 6),
    [categoryOptions]
  );

  const handleManualSync = async () => {
    if (!user) {
      setSyncMessage("Bạn cần đăng nhập để sync dữ liệu");
      return;
    }

    setSyncing(true);
    setSyncMessage("Đang đồng bộ...");

    try {
      const result = await syncCloudLibrary();
      const syncedCount = Object.values(result.domains).filter((entry) => entry.status === "synced").length;
      const failedCount = Object.values(result.domains).filter((entry) => entry.status === "failed").length;
      setSyncMessage(
        failedCount > 0
          ? `✗ Đồng bộ một phần: ${syncedCount} miền ổn định, ${failedCount} miền cần retry.`
          : `✓ Đồng bộ thành công: ${syncedCount} miền cloud ổn định.`
      );
    } catch (error) {
      setSyncMessage("✗ Đồng bộ thất bại: " + (error instanceof Error ? error.message : "Unknown error"));
    } finally {
      setSyncing(false);
      setTimeout(() => setSyncMessage(""), 3000);
    }
  };

  const handleClearPlaybackCache = () => {
    if (!window.confirm("Xóa cache nguồn phát cũ và làm mới dữ liệu xem tiếp?")) {
      return;
    }

    clearPlaybackCaches();
    setCacheMessage("Đã xóa cache phát video. Những lần xem lại tiếp theo sẽ lấy nguồn mới từ API.");
    window.setTimeout(() => setCacheMessage(""), 4000);
  };

  const handleResetPlaybackRecovery = () => {
    resetPlaybackRecoveryState();
    setRecoveryMessage("Đã xóa trạng thái recovery của player.");
    window.setTimeout(() => setRecoveryMessage(""), 4000);
  };

  const handleClearRuntimeCacheScope = (scope: RuntimeCacheScope) => {
    const scopeLabels: Record<RuntimeCacheScope, string> = {
      playback: "playback",
      tmdb: "TMDB",
      all: "toàn bộ",
    };
    clearRuntimeCacheScope(scope);
    setCacheMessage(`Đã xóa cache ${scopeLabels[scope]}. Dữ liệu sẽ được nạp lại ở lần truy cập tiếp theo.`);
    window.setTimeout(() => setCacheMessage(""), 4000);
  };

  const handleResetOperationRecovery = () => {
    resetOperationRecoveryState();
    setOperationRecoveryMessage("Đã xóa trạng thái recovery của cloud sync và offline download.");
    window.setTimeout(() => setOperationRecoveryMessage(""), 4000);
  };

  const summaryChips = useMemo(() => {
    switch (activeTab) {
      case "playback":
        return [
          `Quality ${settings.quality}`,
          settings.resume_behavior === "auto" ? "Tự resume" : "Luôn phát từ đầu",
          settings.autoplay ? `Autoplay ${settings.autoplay_countdown_seconds}s` : "Autoplay tắt",
          `Âm lượng ${settings.volume}%`,
        ];
      case "browse":
        return [
          `Tông ${APP_TONE_OPTIONS.find((item) => item.value === settings.app_tone)?.label || settings.app_tone}`,
          settings.home_spotlight_source === "continue" ? "Home ưu tiên xem tiếp" : "Home ưu tiên yêu thích",
          settings.home_preview_density === "compact" ? "Preview gọn" : "Preview thoáng",
          `Khám phá mặc định: ${CATALOG_LIST_TYPE_LABELS[settings.catalog_default_list_type]}`,
          settings.catalog_default_country ? `Quốc gia: ${countryOptions.find((item) => item.slug === settings.catalog_default_country)?.name || settings.catalog_default_country}` : "Không khóa quốc gia",
        ];
      case "notifications":
        return [
          user ? decodeUnicode(user.email || "") : "Chưa đăng nhập",
          runtimeStatus?.config.cloudEnabled ? "Cloud bật" : "Cloud suy giảm",
          cloudSyncLabel,
          user ? "Sync thủ công" : "Chưa liên kết tài khoản",
        ];
      case "device":
        return isAndroidCompact
          ? [
              runtimeStatus?.capabilities.offlineDownload ? "Tải xuống sẵn sàng" : "Tải xuống chưa sẵn sàng",
              "Quản lý cache phát lại",
              "Thiết bị hiện tại",
            ]
          : [
              `Thiết bị ${runtimeStatus?.config.device || "unknown"}`,
              runtimeStatus?.capabilities.offlineDownload ? "Offline sẵn sàng" : "Offline chưa sẵn sàng",
              runtimeStatus?.config.offlineDownloadProvider ? `Provider ${runtimeStatus.config.offlineDownloadProvider}` : "Chưa có provider",
            ];
      case "advanced":
        return [
          `Runtime issues ${runtimeStatus?.issues.length ?? 0}`,
          `Recovery ${recoveryEntries.length}`,
          `Scheduler ${schedulerTasks.length}`,
        ];
      default:
        return [];
    }
  }, [
    activeTab,
    countryOptions,
    isAndroidCompact,
    recoveryEntries.length,
    runtimeStatus,
    schedulerTasks.length,
    settings,
    user,
    cloudSyncLabel,
  ]);

  const activeTabMeta = visibleTabs.find((tab) => tab.id === activeTab) ?? visibleTabs[0];

  const renderPlaybackTab = () => (
    <SettingsSection compact={isAndroidCompact} title="Tùy chọn phát lại" eyebrow="Phát lại">
      <div className="mb-4 rounded-2xl border border-white/10 bg-white/[0.03] p-3 text-sm text-slate-300">
        Các cài đặt này tác động trực tiếp tới cách player mở phim, tiếp tục từ mốc cũ và tự chuyển tập kế tiếp.
      </div>
      <SettingsPanel compact={Boolean(isAndroidCompact)} />
    </SettingsSection>
  );

  const renderBrowseTab = () => (
    <div className="space-y-4">
      <SettingsSection compact={isAndroidCompact} title="Tông màu ứng dụng" eyebrow="Giao diện">
        <div className="grid gap-3 lg:grid-cols-2">
          {APP_TONE_OPTIONS.map((option) => (
            <PreferencePill
              key={option.value}
              active={settings.app_tone === option.value}
              label={option.label}
              description={option.description}
              onClick={() => void updateAppTone(option.value)}
            />
          ))}
        </div>
      </SettingsSection>

      {!isAndroidCompact && (
      <SettingsSection title="Trang chủ cho riêng bạn" eyebrow="Cá nhân hóa">
        <div className="grid gap-3 lg:grid-cols-2">
          <PreferencePill
            active={settings.home_spotlight_source === "continue"}
            label="Ưu tiên Xem tiếp"
            description="Hero đầu trang sẽ tập trung vào thứ bạn đang xem dở."
            onClick={() => void updateHomeSpotlightSource("continue")}
          />
          <PreferencePill
            active={settings.home_spotlight_source === "favorites"}
            label="Ưu tiên Yêu thích"
            description="Hero đầu trang sẽ xoay quanh phim bạn đã lưu lại."
            onClick={() => void updateHomeSpotlightSource("favorites")}
          />
          <PreferencePill
            active={settings.home_preview_density === "compact"}
            label="Preview gọn"
            description="Ít item hơn, khoảng thở lớn hơn, phù hợp màn hình nhỏ."
            onClick={() => void updateHomePreviewDensity("compact")}
          />
          <PreferencePill
            active={settings.home_preview_density === "comfortable"}
            label="Preview thoáng"
            description="Hiển thị nhiều item hơn như cách duyệt mặc định hiện tại."
            onClick={() => void updateHomePreviewDensity("comfortable")}
          />
        </div>
      </SettingsSection>
      )}

      <SettingsSection
        title="Điểm vào Khám phá mặc định"
        eyebrow="Duyệt phim"
        sectionId="catalog-defaults"
        compact={isAndroidCompact}
      >
        <div className="grid gap-4 xl:grid-cols-[1.15fr_0.85fr]">
          <article className="rounded-[1.45rem] border border-cinema-accent/20 bg-[linear-gradient(145deg,rgba(229,9,20,0.14),rgba(15,23,42,0.9)_58%,rgba(15,23,42,0.98))] p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="cp-eyebrow">Preset Đi thẳng</p>
                <h3 className="mt-2 text-xl font-semibold text-white sm:text-[1.65rem]">{defaultBrowseTitle}</h3>
                <p className="mt-2 max-w-2xl text-sm text-slate-300">{defaultBrowseSummary}</p>
              </div>
              <span className="cp-chip cp-chip-active">Theo cài đặt</span>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <span className="cp-chip cp-chip-active">{CATALOG_LIST_TYPE_LABELS[settings.catalog_default_list_type]}</span>
              <span className="cp-chip">{defaultCatalogSortLabel}</span>
              {defaultCountryLabel && <span className="cp-chip">{defaultCountryLabel}</span>}
              {defaultCategoryLabel && <span className="cp-chip">{defaultCategoryLabel}</span>}
              {!defaultCountryLabel && !defaultCategoryLabel && <span className="cp-chip cp-chip-soft">Không khóa thêm</span>}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link to={defaultCatalogHref} className="cp-btn cp-btn-primary text-sm">
                Mở preset này
              </Link>
              <Link to={`${location.pathname}?tab=browse&section=catalog-defaults`} className="cp-btn cp-btn-ghost text-sm">
                Chỉnh ngay bên dưới
              </Link>
            </div>
          </article>

          <div className="rounded-[1.35rem] border border-white/10 bg-white/[0.03] p-4">
            <p className="text-sm font-semibold text-white">Lưu & đồng bộ</p>
            <p className="mt-2 text-sm text-slate-300">
              Đây là lối mở mặc định của riêng bạn. Chỉ cần chỉnh một lần, app sẽ nhớ đúng nhịp duyệt phim ở những lần sau.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {browseSyncChips.map((chip) => (
                <span key={chip} className="cp-chip">{chip}</span>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {user ? (
                <button
                  type="button"
                  onClick={handleManualSync}
                  disabled={syncing || Boolean(runtimeStatus && !runtimeStatus.config.cloudEnabled)}
                  className="cp-btn cp-btn-ghost text-sm"
                >
                  {syncing ? "Đang sync..." : "Đồng bộ cài đặt"}
                </button>
              ) : (
                <Link to="/auth" className="cp-btn cp-btn-ghost text-sm">
                  Đăng nhập để sync
                </Link>
              )}
            </div>
            {syncMessage && (
              <p className={`mt-3 text-sm ${syncMessage.startsWith("✓") ? "text-emerald-400" : syncMessage.startsWith("✗") ? "text-red-400" : "text-amber-400"}`}>
                {syncMessage}
              </p>
            )}
          </div>
        </div>

        <div className="mt-5 grid gap-4 xl:grid-cols-2">
          <div className="rounded-[1.35rem] border border-white/10 bg-white/[0.03] p-4">
            <p className="text-sm font-semibold text-white">Bắt đầu từ đâu</p>
            <p className="mt-1 text-xs text-slate-400">Chọn loại danh sách sẽ mở ra đầu tiên khi bạn bấm Đi thẳng.</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {Object.entries(CATALOG_LIST_TYPE_LABELS).map(([value, label]) => {
                const isActive = settings.catalog_default_list_type === value;
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => void updateCatalogDefaultListType(value as keyof typeof CATALOG_LIST_TYPE_LABELS)}
                    className={`rounded-2xl border px-3 py-3 text-left transition ${
                      isActive
                        ? "border-cinema-accent/45 bg-cinema-accent/10 text-white"
                        : "border-white/10 bg-white/[0.03] text-slate-200 hover:border-white/20 hover:bg-white/[0.05]"
                    }`}
                  >
                    <span className="text-sm font-semibold">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-[1.35rem] border border-white/10 bg-white/[0.03] p-4">
            <p className="text-sm font-semibold text-white">Xếp phim theo nhịp nào</p>
            <p className="mt-1 text-xs text-slate-400">Ưu tiên cảm giác mới cập nhật, mới thêm, hay lọc theo năm.</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {SORT_OPTIONS.map((option) => {
                const active = `${settings.catalog_default_sort_field}:${settings.catalog_default_sort_type}` === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => {
                      const [sortField, sortType] = option.value.split(":") as [CatalogSortField, CatalogSortType];
                      void updateCatalogDefaultSort(sortField, sortType);
                    }}
                    className={`rounded-2xl border px-3 py-3 text-left transition ${
                      active
                        ? "border-cinema-accent/45 bg-cinema-accent/10 text-white"
                        : "border-white/10 bg-white/[0.03] text-slate-200 hover:border-white/20 hover:bg-white/[0.05]"
                    }`}
                  >
                    <span className="text-sm font-semibold">{option.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-[1.35rem] border border-white/10 bg-white/[0.03] p-4">
            <p className="text-sm font-semibold text-white">Quốc gia ưu tiên</p>
            <p className="mt-1 text-xs text-slate-400">Không bắt buộc. Dùng khi bạn thường bắt đầu từ một khu vực quen thuộc.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void updateCatalogDefaultCountry("")}
                className={`cp-chip ${settings.catalog_default_country ? "cp-chip-soft" : "cp-chip-active"}`}
              >
                Không khóa quốc gia
              </button>
              {featuredBrowseCountries.map((item) => (
                <button
                  key={item.slug}
                  type="button"
                  onClick={() => void updateCatalogDefaultCountry(item.slug)}
                  className={`cp-chip ${settings.catalog_default_country === item.slug ? "cp-chip-active" : "cp-chip-soft"}`}
                >
                  {item.name}
                </button>
              ))}
            </div>
            <div className="mt-3 space-y-2">
              <label htmlFor="catalog-default-country" className="block text-sm font-medium text-slate-200">
                Chọn từ toàn bộ quốc gia
              </label>
              <select
                id="catalog-default-country"
                value={settings.catalog_default_country}
                onChange={(event) => void updateCatalogDefaultCountry(event.target.value)}
                className="cp-select"
              >
                <option value="">Không khóa quốc gia</option>
                {countryOptions.map((item) => (
                  <option key={item.slug} value={item.slug}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="rounded-[1.35rem] border border-white/10 bg-white/[0.03] p-4">
            <p className="text-sm font-semibold text-white">Thể loại ưu tiên</p>
            <p className="mt-1 text-xs text-slate-400">Dùng khi bạn muốn mở thẳng đúng vibe quen thuộc thay vì quét toàn thư viện.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void updateCatalogDefaultCategory("")}
                className={`cp-chip ${settings.catalog_default_category ? "cp-chip-soft" : "cp-chip-active"}`}
              >
                Không khóa thể loại
              </button>
              {featuredBrowseCategories.map((item) => (
                <button
                  key={item.slug}
                  type="button"
                  onClick={() => void updateCatalogDefaultCategory(item.slug)}
                  className={`cp-chip ${settings.catalog_default_category === item.slug ? "cp-chip-active" : "cp-chip-soft"}`}
                >
                  {item.name}
                </button>
              ))}
            </div>
            <div className="mt-3 space-y-2">
              <label htmlFor="catalog-default-category" className="block text-sm font-medium text-slate-200">
                Chọn từ toàn bộ thể loại
              </label>
              <select
                id="catalog-default-category"
                value={settings.catalog_default_category}
                onChange={(event) => void updateCatalogDefaultCategory(event.target.value)}
                className="cp-select"
              >
                <option value="">Không khóa thể loại</option>
                {categoryOptions.map((item) => (
                  <option key={item.slug} value={item.slug}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-sm text-slate-300">
          <p className="text-sm font-semibold text-white">App sẽ mở đúng route này</p>
          <p className="mt-1 text-xs text-slate-400">Đây là đường dẫn hiện tại mà preset Đi thẳng sẽ dùng khi bạn mở Khám phá theo mặc định.</p>
          <span className="mt-3 block overflow-x-auto font-mono text-xs text-slate-400">{defaultCatalogHref}</span>
        </div>
      </SettingsSection>
    </div>
  );

  const renderNotificationsTab = () => (
    <div className="space-y-4">
      <SettingsSection compact={isAndroidCompact} title={isAndroidCompact ? "Tài khoản hiện tại" : "Đồng bộ Cloud"} eyebrow="Tài khoản">
        {isAndroidCompact ? (
          <div className="space-y-3">
            <div className="cp-settings-account-card relative overflow-hidden rounded-2xl border border-white/10 bg-cinema-surface p-4 shadow-panel">
              <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-cinema-accent/15 blur-3xl" />
              <div className="relative flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="cp-settings-account-avatar flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-cinema-amber via-cinema-accent to-white/70 p-[2px]">
                    <span className="flex h-full w-full items-center justify-center rounded-full bg-cinema-bg text-xl font-black text-white">
                      {user?.email?.[0]?.toUpperCase() || "C"}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-lg font-bold text-white">
                      {user ? decodeUnicode(user.email || "Đã đăng nhập") : "Chưa đăng nhập"}
                    </p>
                    <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-cinema-amber/15 px-2 py-0.5 text-[11px] font-semibold text-amber-100">
                      <span aria-hidden="true" className="material-symbols-outlined text-[12px]">workspace_premium</span>
                      {user ? "Đã đăng nhập" : "Khách"}
                    </p>
                    <p className="mt-1.5 truncate text-xs text-cinema-muted">
                      {user
                        ? isAndroidCloudAuthoritative ? "Dữ liệu cá nhân đang đồng bộ qua cloud" : "Đang dùng cache trên thiết bị"
                        : "Dữ liệu chỉ được lưu trên thiết bị này"}
                    </p>
                  </div>
                </div>
                {user && (
                  <button
                    type="button"
                    onClick={handleManualSync}
                    disabled={syncing || (runtimeStatus ? !runtimeStatus.config.cloudEnabled : false)}
                    aria-label="Đồng bộ tài khoản"
                    className="cp-btn cp-btn-ghost min-h-9 min-w-9 shrink-0 rounded-full p-0"
                  >
                    <span aria-hidden="true" className={`material-symbols-outlined text-[18px] ${syncing ? "animate-spin" : ""}`}>sync</span>
                  </button>
                )}
              </div>
            </div>

            <div className="rounded-[1.35rem] border border-white/10 bg-white/[0.03] p-4">
              <p className="text-sm font-semibold text-white">Trạng thái kết nối</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <span className={`cp-chip ${user ? "cp-chip-active" : "cp-chip-soft"}`}>
                  {user ? "Đã liên kết tài khoản" : "Chưa liên kết"}
                </span>
                <span className={`cp-chip ${runtimeStatus?.config.cloudEnabled ? "cp-chip-active" : "cp-chip-soft"}`}>
                  {isAndroidCloudAuthoritative ? "Đã đồng bộ" : runtimeStatus?.config.cloudEnabled ? "Cloud đang kết nối" : "Cloud đang suy giảm"}
                </span>
                <span className="cp-chip">
                  {isAndroidCloudAuthoritative ? "Cache thiết bị dự phòng" : user && runtimeStatus?.config.cloudEnabled ? "Có thể đồng bộ đa thiết bị" : "Chỉ lưu trên thiết bị này"}
                </span>
                <span className={`cp-chip ${failedCloudDomainLabels.length > 0 || pendingCloudDomainLabels.length > 0 ? "cp-chip-soft" : "cp-chip-active"}`}>
                  {cloudSyncLabel}
                </span>
                <span className={`cp-chip ${watchHistorySyncStatus.phase === "error" || watchHistorySyncStatus.pendingCount > 0 ? "cp-chip-soft" : "cp-chip-active"}`}>
                  {watchHistorySyncLabel}
                </span>
              </div>
              <p className="mt-3 text-sm text-slate-300">
                {user
                  ? isAndroidCloudAuthoritative
                    ? "Lịch sử xem, yêu thích, cài đặt và watchlist trên Android được cập nhật sau mỗi lần đồng bộ thành công."
                    : runtimeStatus?.config.cloudEnabled
                    ? "Lịch sử xem, yêu thích và cài đặt sẽ được giữ đồng bộ khi bạn dùng cùng tài khoản trên thiết bị khác."
                    : "Tài khoản vẫn còn đăng nhập, nhưng kết nối cloud hiện không ổn định nên Android đang dùng cache thiết bị và chờ đồng bộ lại."
                  : "Đăng nhập để xem rõ bạn đang dùng tài khoản nào và mang dữ liệu cá nhân sang thiết bị khác."}
              </p>
              {user && (watchHistorySyncStatus.lastError || watchHistorySyncStatus.pendingCount > 0) && (
                <p className={`mt-2 text-xs leading-5 ${watchHistorySyncTone}`}>
                  {watchHistorySyncStatus.lastError || "Tiến trình xem đang được giữ trong hàng chờ local và sẽ retry khi cloud nhận ghi."}
                </p>
              )}
              {user && (failedCloudDomainLabels.length > 0 || pendingCloudDomainLabels.length > 0) && (
                <p className={`mt-2 text-xs leading-5 ${cloudSyncTone}`}>
                  {failedCloudDomainLabels.length > 0
                    ? `Lỗi ở ${failedCloudDomainLabels.join(", ")}.`
                    : `Đang chờ đồng bộ ${pendingCloudDomainLabels.join(", ")}.`}
                </p>
              )}
            </div>

            <div className="rounded-[1.35rem] border border-white/10 bg-white/[0.03] p-4">
              <p className="text-sm font-semibold text-white">Hành động nhanh</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {user ? (
                  <>
                    <button
                      type="button"
                      onClick={handleManualSync}
                      disabled={syncing || (runtimeStatus ? !runtimeStatus.config.cloudEnabled : false)}
                      className="cp-btn cp-btn-primary text-sm"
                    >
                      {syncing ? "Đang đồng bộ..." : "Đồng bộ ngay"}
                    </button>
                    <Link to="/danh-sach-xem" className="cp-btn cp-btn-ghost text-sm">
                      Mở danh sách xem
                    </Link>
                  </>
                ) : (
                  <Link to="/auth" className="cp-btn cp-btn-primary text-sm">
                    Đăng nhập để đồng bộ
                  </Link>
                )}
              </div>
              {syncMessage && (
                <p className={`mt-3 text-sm ${syncMessage.startsWith("✓") ? "text-emerald-400" : syncMessage.startsWith("✗") ? "text-red-400" : "text-amber-400"}`}>
                  {syncMessage}
                </p>
              )}
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            {user ? (
              <>
                <p className="text-sm text-slate-300">
                  Đăng nhập: <span className="text-white">{user.email}</span>
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <span className={`cp-chip ${failedCloudDomainLabels.length > 0 || pendingCloudDomainLabels.length > 0 ? "cp-chip-soft" : "cp-chip-active"}`}>
                    {cloudSyncLabel}
                  </span>
                  <span className={`cp-chip ${watchHistorySyncStatus.phase === "error" || watchHistorySyncStatus.pendingCount > 0 ? "cp-chip-soft" : "cp-chip-active"}`}>
                    {watchHistorySyncLabel}
                  </span>
                  <button
                    type="button"
                    onClick={handleManualSync}
                    disabled={syncing || (runtimeStatus ? !runtimeStatus.config.cloudEnabled : false)}
                    className="cp-btn cp-btn-primary text-sm"
                  >
                    {syncing ? "Đang đồng bộ..." : "Đồng bộ ngay"}
                  </button>
                  <Link to="/danh-sach-xem" className="cp-btn cp-btn-ghost text-sm">
                    Mở danh sách xem
                  </Link>
                </div>
              </>
            ) : (
              <>
                <p className="text-sm text-slate-300">
                  Bạn chưa đăng nhập. Đăng nhập để đồng bộ lịch sử xem, yêu thích và cài đặt giữa nhiều thiết bị.
                </p>
                <Link to="/auth" className="cp-btn cp-btn-primary mt-3 text-sm">
                  Đăng nhập để đồng bộ
                </Link>
              </>
            )}
            {user && (watchHistorySyncStatus.lastError || watchHistorySyncStatus.pendingCount > 0) && (
              <p className={`mt-3 text-sm ${watchHistorySyncTone}`}>
                {watchHistorySyncStatus.lastError || "Tiến trình xem đang nằm trong hàng chờ local và sẽ thử ghi lại lên Supabase."}
              </p>
            )}
            {user && (failedCloudDomainLabels.length > 0 || pendingCloudDomainLabels.length > 0) && (
              <p className={`mt-3 text-sm ${cloudSyncTone}`}>
                {failedCloudDomainLabels.length > 0
                  ? `Lỗi ở ${failedCloudDomainLabels.join(", ")}.`
                  : `Đang chờ đồng bộ ${pendingCloudDomainLabels.join(", ")}.`}
              </p>
            )}
            {syncMessage && (
              <p className={`mt-3 text-sm ${syncMessage.startsWith("✓") ? "text-emerald-400" : syncMessage.startsWith("✗") ? "text-red-400" : "text-amber-400"}`}>
                {syncMessage}
              </p>
            )}
          </div>
        )}
      </SettingsSection>
    </div>
  );

  const renderDeviceTab = () => (
    <div className="space-y-4">
      <SettingsSection compact={isAndroidCompact} title={isAndroidCompact ? "Tải xuống trên thiết bị này" : "Thiết bị hiện tại"} eyebrow={isAndroidCompact ? "Tải xuống" : "Runtime gọn"}>
        {isAndroidCompact ? (
          <div className="space-y-3">
            <p className="text-sm text-slate-300">
              Quản lý phần phát lại và tải xuống ngay trên thiết bị này. Các công cụ runtime nâng cao chỉ còn trên desktop.
            </p>
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="cp-chip">Thiết bị {runtimeStatus?.config.device || "unknown"}</span>
              <span className="cp-chip">{runtimeStatus?.capabilities.offlineDownload ? "Tải xuống sẵn sàng" : "Tải xuống chưa sẵn sàng"}</span>
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="cp-chip">Mode: {runtimeStatus?.config.mode || "unknown"}</span>
              <span className="cp-chip">Device: {runtimeStatus?.config.device || "unknown"}</span>
              <span className="cp-chip">Cloud: {runtimeStatus?.config.cloudEnabled ? "Bật" : "Suy giảm"}</span>
              <span className="cp-chip">Offline: {runtimeStatus?.capabilities.offlineDownload ? "Có" : "Không"}</span>
              <span className="cp-chip">Provider: {runtimeStatus?.config.offlineDownloadProvider || "none"}</span>
            </div>
            {runtimeStatus?.config.device === "android" && (
              <div className="mt-3 rounded-lg border border-sky-500/20 bg-sky-500/10 px-3 py-2 text-sm text-sky-100">
                Offline chỉ hỗ trợ nguồn HLS/m3u8 và phát lại trực tiếp trong ứng dụng. Nguồn chỉ có embed không hỗ trợ tải.
              </div>
            )}
          </>
        )}
      </SettingsSection>

      <SettingsSection compact={isAndroidCompact} title="Cập nhật ứng dụng" eyebrow="Phiên bản">
        <AppVersionSection />
      </SettingsSection>

      <SettingsSection compact={isAndroidCompact} title="Cache phát video" eyebrow="Dữ liệu cục bộ">
        <p className="mb-3 text-sm text-slate-400">
          Dùng khi mục xem tiếp hoặc lịch sử mở lại bằng nguồn cũ và phát lỗi. Tác vụ này sẽ xóa cache nguồn phát đã lưu và buộc app lấy link mới từ API.
        </p>
        <button type="button" onClick={handleClearPlaybackCache} className="cp-btn cp-btn-ghost text-sm">
          Xóa cache phát video
        </button>
        {cacheMessage && <p className="mt-2 text-sm text-emerald-400">{cacheMessage}</p>}
      </SettingsSection>

      {!isAndroidCompact && (
        <SettingsSection title="Quản trị cache runtime" eyebrow="Dữ liệu cục bộ">
          <p className="mb-3 text-sm text-slate-400">
            Xóa cache TMDB hoặc toàn bộ dữ liệu runtime khi nội dung bị stale. Phần này không đụng vào lịch sử xem tiếp trừ khi bạn dùng mục cache phát video ở trên.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => handleClearRuntimeCacheScope("tmdb")} className="cp-btn cp-btn-ghost text-sm">
              Xóa cache TMDB
            </button>
            <button type="button" onClick={() => handleClearRuntimeCacheScope("all")} className="cp-btn cp-btn-ghost text-sm">
              Xóa toàn bộ cache runtime
            </button>
          </div>
          {cacheMessage && <p className="mt-2 text-sm text-emerald-400">{cacheMessage}</p>}
        </SettingsSection>
      )}
    </div>
  );

  const renderAdvancedTab = () => (
    <div className="space-y-4">
      {runtimeStatus && (
        <SettingsSection title="Runtime" eyebrow="Nâng cao">
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="cp-chip">Mode: {runtimeStatus.config.mode}</span>
            <span className="cp-chip">Device: {runtimeStatus.config.device}</span>
            <span className="cp-chip">Cloud: {runtimeStatus.config.cloudEnabled ? "Bật" : "Suy giảm"}</span>
            <span className="cp-chip">TMDB: {runtimeStatus.config.tmdbEnabled ? "Bật" : "Tắt"}</span>
            <span className="cp-chip">Offline: {runtimeStatus.capabilities.offlineDownload ? "Có" : "Không"}</span>
            <span className="cp-chip">Offline Provider: {runtimeStatus.config.offlineDownloadProvider}</span>
            <span className="cp-chip">HLS: {runtimeStatus.capabilities.directHls || runtimeStatus.capabilities.nativeHls ? "Có" : "Không"}</span>
          </div>
          {runtimeStatus.issues.length > 0 ? (
            <div className="mt-3 space-y-2">
              {runtimeStatus.issues.map((issue) => (
                <div
                  key={issue.code}
                  className={`rounded-lg border px-3 py-2 text-sm ${
                    issue.severity === "error"
                      ? "border-red-500/30 bg-red-500/10 text-red-200"
                      : "border-amber-500/30 bg-amber-500/10 text-amber-100"
                  }`}
                >
                  {issue.message}
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-3 text-sm text-emerald-400">Runtime đang ở trạng thái ổn định.</p>
          )}
        </SettingsSection>
      )}

      <SettingsSection title="Playback Recovery" eyebrow="Nâng cao">
        <p className="mb-3 text-sm text-slate-400">
          Runtime sẽ tự theo dõi các lỗi phát lặp lại theo từng tập/server. Khi vượt ngưỡng, app sẽ tự xóa cache phát video để ép lấy nguồn mới.
        </p>
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="cp-chip">Bản ghi lỗi: {recoveryEntries.length}</span>
        </div>
        {recoveryEntries.length > 0 ? (
          <div className="mt-3 space-y-2">
            {recoveryEntries.slice(0, 5).map(([key, entry]) => (
              <div key={key} className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-slate-200">
                <p className="break-all font-medium">{key}</p>
                <p className="mt-1 text-xs text-slate-400">
                  {entry.count} lỗi • {new Date(entry.lastFailureAt).toLocaleString("vi-VN")} • {entry.lastReason}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-sm text-slate-400">Chưa có bản ghi recovery nào.</p>
        )}
        <button type="button" onClick={handleResetPlaybackRecovery} className="cp-btn cp-btn-ghost mt-3 text-sm">
          Xóa trạng thái recovery
        </button>
        {recoveryMessage && <p className="mt-2 text-sm text-emerald-400">{recoveryMessage}</p>}
      </SettingsSection>

      <SettingsSection title="Operation Recovery" eyebrow="Nâng cao">
        <div className="space-y-2">
          {recoveryStates.map((entry) => (
            <div key={entry.operation} className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="cp-chip">{entry.operation}</span>
                <span className="cp-chip">failures: {entry.failures}</span>
              </div>
              <p className="mt-2 text-sm text-slate-400">
                {entry.lastError ? `Lỗi gần nhất: ${entry.lastError}` : "Không có lỗi gần đây."}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {entry.lastFailureAt ? `Failure: ${new Date(entry.lastFailureAt).toLocaleString("vi-VN")}` : "Failure: chưa có"}
                {" • "}
                {entry.lastRecoveredAt ? `Recovered: ${new Date(entry.lastRecoveredAt).toLocaleString("vi-VN")}` : "Recovered: chưa có"}
              </p>
            </div>
          ))}
        </div>
        <button type="button" onClick={handleResetOperationRecovery} className="cp-btn cp-btn-ghost mt-3 text-sm">
          Xóa trạng thái operation recovery
        </button>
        {operationRecoveryMessage && <p className="mt-2 text-sm text-emerald-400">{operationRecoveryMessage}</p>}
      </SettingsSection>

      <SettingsSection title="Scheduler" eyebrow="Nâng cao">
        <p className="mb-3 text-sm text-slate-400">
          Các task nền đang được runtime scheduler quản lý theo namespace để tránh trùng timer và giúp quan sát vòng đời service.
        </p>
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="cp-chip">Task đang chạy: {schedulerTasks.length}</span>
        </div>
        {schedulerTasks.length > 0 ? (
          <div className="mt-3 space-y-2">
            {schedulerTasks.map((task) => (
              <div key={task.id} className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-slate-200">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="cp-chip">{task.namespace}</span>
                  <span className="cp-chip">{task.kind}</span>
                  <span className="font-mono text-slate-400">{task.id}</span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Tạo lúc: {new Date(task.createdAt).toLocaleString("vi-VN")}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-sm text-slate-400">Không có task nền nào đang chạy.</p>
        )}
      </SettingsSection>

      <SettingsSection title="Storage Policy" eyebrow="Nâng cao">
        <p className="mb-3 text-sm text-slate-400">
          Các key local chính của app đã được phân loại theo phạm vi sử dụng để runtime quản lý cache, sync cloud và migration nhất quán hơn.
        </p>
        <div className="space-y-2">
          {STORAGE_POLICY.map((entry) => (
            <div key={entry.key} className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="cp-chip">{entry.scope}</span>
                <span className="font-mono text-slate-300">{entry.key}</span>
                {typeof entry.ttlMs === "number" && (
                  <span className="cp-chip">TTL {Math.round(entry.ttlMs / 60000)}m</span>
                )}
              </div>
              <p className="mt-2 text-sm text-slate-400">{entry.description}</p>
            </div>
          ))}
        </div>
      </SettingsSection>
    </div>
  );

  const renderActiveTab = () => {
    switch (activeTab) {
      case "playback":
        return renderPlaybackTab();
      case "browse":
        return renderBrowseTab();
      case "notifications":
        return renderNotificationsTab();
      case "device":
        return renderDeviceTab();
      case "advanced":
        return renderAdvancedTab();
      default:
        return null;
    }
  };

  return (
    <section className={`mx-auto w-full max-w-7xl space-y-4 sm:px-8 ${isAndroidCompact ? "px-3 py-4" : "px-4 py-6"}`}>
      <div className={isAndroidCompact ? "rounded-2xl border border-white/10 bg-white/[0.03] p-4" : "cp-detail-section cp-reveal p-5 sm:p-6"}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className={isAndroidCompact ? "font-sora text-xl font-bold text-white" : "cp-title-page"}>Cài đặt</h1>
            <p className={isAndroidCompact ? "mt-1 text-sm text-cinema-muted" : "cp-subtitle mt-1"}>
              Tinh chỉnh trải nghiệm phát lại, cá nhân hóa cách duyệt phim và gom toàn bộ công cụ nâng cao vào một nơi gọn gàng hơn.
            </p>
          </div>
          {runtimeStatus && !isAndroidCompact && (
            <div className="cp-stat-grid min-w-[280px]">
              <article className="cp-stat-card">
                <p className="cp-stat-label">Cloud</p>
                <p className="cp-stat-value">{runtimeStatus.config.cloudEnabled ? "On" : "Off"}</p>
              </article>
              <article className="cp-stat-card">
                <p className="cp-stat-label">Offline</p>
                <p className="cp-stat-value">{runtimeStatus.capabilities.offlineDownload ? "Ready" : "No"}</p>
              </article>
              <article className="cp-stat-card">
                <p className="cp-stat-label">Issues</p>
                <p className="cp-stat-value">{runtimeStatus.issues.length}</p>
              </article>
            </div>
          )}
        </div>
      </div>

      <div className={isAndroidCompact ? "rounded-2xl border border-white/10 bg-white/[0.03] p-2" : "cp-detail-section cp-reveal p-3 sm:p-4"} style={{ animationDelay: "15ms" }}>
        <div role="tablist" aria-label="Nhóm cài đặt" className={isAndroidCompact ? "grid grid-cols-4 gap-1.5" : "flex gap-2"}>
          {visibleTabs.map((tab) => (
            <button
              key={tab.id}
              role="tab"
              aria-selected={activeTab === tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={isAndroidCompact
                ? `flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2 text-center text-[11px] font-semibold transition ${activeTab === tab.id ? "border-white/15 bg-white/[0.12] text-white" : "border-white/10 bg-white/[0.03] text-cinema-muted hover:border-white/20 hover:bg-white/[0.06]"}`
                : `cp-btn min-w-0 flex-1 text-sm text-center ${activeTab === tab.id ? "cp-btn-primary" : "cp-btn-ghost"}`}
            >
              {isAndroidCompact && (
                <span aria-hidden="true" className={`material-symbols-outlined text-[16px] leading-none ${activeTab === tab.id ? "text-white" : "text-cinema-muted"}`}>{TAB_ICONS[tab.id]}</span>
              )}
              <span className="truncate">{tab.label}</span>
            </button>
          ))}
        </div>
        {isAndroidCompact && (
          <p className="mt-2 px-1 text-xs leading-5 text-cinema-muted">{activeTabMeta.desc}</p>
        )}
      </div>

      {!isAndroidCompact && <div className="cp-detail-section cp-reveal p-4 sm:p-5" style={{ animationDelay: "20ms" }}>
        <p className="cp-eyebrow">Tab hiện tại</p>
        <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-white">{activeTabMeta.label}</h2>
            <p className="cp-helper-text mt-1 text-sm text-slate-400">{activeTabMeta.desc}</p>
          </div>
          {!loading && (
            <div className="flex flex-wrap gap-2">
              {summaryChips.map((chip) => (
                <span key={chip} className="cp-chip">{chip}</span>
              ))}
            </div>
          )}
        </div>
      </div>}

      {renderActiveTab()}
    </section>
  );
}
