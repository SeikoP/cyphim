import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { SettingsPanel } from "../components/SettingsPanel";
import { useAuth } from "../contexts/AuthContext";
import { useSettings } from "../contexts/SettingsContext";
import { clearRuntimeCacheScope, type RuntimeCacheScope } from "../runtime/cache/cache-scopes";
import { resetOperationRecoveryState, useOperationRecoveryStatus } from "../runtime/recovery/operation-recovery";
import { getPlaybackRecoverySnapshot, resetPlaybackRecoveryState } from "../runtime/recovery/playback-recovery";
import { useSchedulerStatus } from "../runtime/scheduler/use-scheduler-status";
import { STORAGE_POLICY } from "../runtime/storage/storage-policy";
import { useRuntimeStatus } from "../runtime/status/runtime-status";
import { decodeUnicode, getTaxonomyOptions, type OPhimSortField, type OPhimSortType, type TaxonomyOption } from "../services/api";
import { clearPlaybackCaches } from "../services/cache-manager";
import { syncCloudLibrary } from "../services/cloud";
import { buildCatalogBrowseHref, CATALOG_LIST_TYPE_LABELS } from "../services/personalization";
import type { AppTone } from "../types/movie";

type SettingsTab = "playback" | "browse" | "notifications" | "device" | "advanced";

const SETTINGS_TABS: Array<{ id: SettingsTab; label: string; desc: string }> = [
  { id: "playback", label: "Phát lại", desc: "Chất lượng, âm lượng, resume và autoplay." },
  { id: "browse", label: "Khám phá", desc: "Cá nhân hóa Home và điểm vào thư viện phim." },
  { id: "notifications", label: "Tài khoản & Đồng bộ", desc: "Đăng nhập, danh sách xem và cloud sync." },
  { id: "device", label: "Dữ liệu & Thiết bị", desc: "Cache, tải xuống và trạng thái thiết bị." },
  { id: "advanced", label: "Nâng cao", desc: "Runtime, recovery, scheduler và storage." },
];

const SORT_OPTIONS: Array<{ value: `${OPhimSortField}:${OPhimSortType}`; label: string }> = [
  { value: "modified.time:desc", label: "Mới cập nhật" },
  { value: "_id:desc", label: "Mới thêm" },
  { value: "year:desc", label: "Năm mới nhất" },
  { value: "year:asc", label: "Năm cũ nhất" },
];

const APP_TONE_OPTIONS: Array<{ value: AppTone; label: string; description: string }> = [
  { value: "ember", label: "Đỏ điện ảnh", description: "Tông mặc định, ấm và gần tinh thần streaming hiện tại." },
  { value: "gold", label: "Hổ phách", description: "Sang hơn, dịu hơn, hợp kiểu thư viện phim cổ điển." },
  { value: "ocean", label: "Xanh lam", description: "Mát hơn, sáng rõ hơn ở các điểm nhấn và nút chính." },
  { value: "jade", label: "Ngọc lục", description: "Êm hơn, hiện đại hơn, giảm cảm giác đỏ gắt toàn trang." },
];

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
}: {
  title: string;
  eyebrow?: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="cp-detail-section cp-reveal p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          {eyebrow && <p className="cp-eyebrow">{eyebrow}</p>}
          <h2 className="cp-title-section mt-1">{title}</h2>
        </div>
        {action}
      </div>
      <div className="mt-4">{children}</div>
    </div>
  );
}

export function SettingsPage({ initialTab = "playback" }: { initialTab?: SettingsTab }) {
  const { user } = useAuth();
  const { settings, loading, updateAppTone, updateHomeSpotlightSource, updateHomePreviewDensity, updateCatalogDefaultListType, updateCatalogDefaultSort, updateCatalogDefaultCountry, updateCatalogDefaultCategory } = useSettings();
  const runtimeStatus = useRuntimeStatus();
  const schedulerTasks = useSchedulerStatus();
  const recoveryStates = useOperationRecoveryStatus();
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

  const handleManualSync = async () => {
    if (!user) {
      setSyncMessage("Bạn cần đăng nhập để sync dữ liệu");
      return;
    }

    setSyncing(true);
    setSyncMessage("Đang đồng bộ...");

    try {
      await syncCloudLibrary();
      setSyncMessage("✓ Đồng bộ thành công!");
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
      ophim: "OPhim",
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
          user ? "Sync thủ công" : "Chưa liên kết tài khoản",
        ];
      case "device":
        return [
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
  }, [activeTab, countryOptions, recoveryEntries.length, runtimeStatus, schedulerTasks.length, settings, user]);

  const activeTabMeta = SETTINGS_TABS.find((tab) => tab.id === activeTab) ?? SETTINGS_TABS[0];

  const renderPlaybackTab = () => (
    <SettingsSection title="Tùy chọn phát lại" eyebrow="Phát lại">
      <div className="mb-4 rounded-2xl border border-white/10 bg-white/[0.03] p-3 text-sm text-slate-300">
        Các cài đặt này tác động trực tiếp tới cách player mở phim, tiếp tục từ mốc cũ và tự chuyển tập kế tiếp.
      </div>
      <SettingsPanel compact={Boolean(isAndroidCompact)} />
    </SettingsSection>
  );

  const renderBrowseTab = () => (
    <div className="space-y-4">
      <SettingsSection title="Tông màu ứng dụng" eyebrow="Giao diện">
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

      <SettingsSection
        title="Điểm vào Khám phá mặc định"
        eyebrow="Duyệt phim"
        action={
          <Link to={defaultCatalogHref} className="cp-btn cp-btn-ghost text-sm">
            Mở đúng cấu hình này
          </Link>
        }
      >
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-2">
            <label htmlFor="catalog-default-list" className="block text-sm font-medium text-slate-200">
              Danh sách mặc định
            </label>
            <select
              id="catalog-default-list"
              value={settings.catalog_default_list_type}
              onChange={(event) => void updateCatalogDefaultListType(event.target.value as keyof typeof CATALOG_LIST_TYPE_LABELS)}
              className="cp-select"
            >
              {Object.entries(CATALOG_LIST_TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <label htmlFor="catalog-default-sort" className="block text-sm font-medium text-slate-200">
              Sắp xếp mặc định
            </label>
            <select
              id="catalog-default-sort"
              value={`${settings.catalog_default_sort_field}:${settings.catalog_default_sort_type}`}
              onChange={(event) => {
                const [sortField, sortType] = event.target.value.split(":") as [OPhimSortField, OPhimSortType];
                void updateCatalogDefaultSort(sortField, sortType);
              }}
              className="cp-select"
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <label htmlFor="catalog-default-country" className="block text-sm font-medium text-slate-200">
              Quốc gia ưu tiên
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

          <div className="space-y-2">
            <label htmlFor="catalog-default-category" className="block text-sm font-medium text-slate-200">
              Thể loại ưu tiên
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

        <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.03] p-3 text-sm text-slate-300">
          Route khám phá mặc định hiện tại:
          <span className="mt-2 block font-mono text-xs text-slate-400">{defaultCatalogHref}</span>
        </div>
      </SettingsSection>
    </div>
  );

  const renderNotificationsTab = () => (
    <div className="space-y-4">
      <SettingsSection title="Đồng bộ Cloud" eyebrow="Tài khoản">
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          {user ? (
            <>
              <p className="text-sm text-slate-300">
                Đăng nhập: <span className="text-white">{user.email}</span>
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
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
          {syncMessage && (
            <p className={`mt-3 text-sm ${syncMessage.startsWith("✓") ? "text-emerald-400" : syncMessage.startsWith("✗") ? "text-red-400" : "text-amber-400"}`}>
              {syncMessage}
            </p>
          )}
        </div>
      </SettingsSection>
    </div>
  );

  const renderDeviceTab = () => (
    <div className="space-y-4">
      <SettingsSection title="Thiết bị hiện tại" eyebrow="Runtime gọn">
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="cp-chip">Mode: {runtimeStatus?.config.mode || "unknown"}</span>
          <span className="cp-chip">Device: {runtimeStatus?.config.device || "unknown"}</span>
          <span className="cp-chip">Cloud: {runtimeStatus?.config.cloudEnabled ? "Bật" : "Suy giảm"}</span>
          <span className="cp-chip">Offline: {runtimeStatus?.capabilities.offlineDownload ? "Có" : "Không"}</span>
          <span className="cp-chip">Provider: {runtimeStatus?.config.offlineDownloadProvider || "none"}</span>
        </div>
        {runtimeStatus?.config.device === "android" && (
          <div className="mt-3 rounded-lg border border-sky-500/20 bg-sky-500/10 px-3 py-2 text-sm text-sky-100">
            Android offline ổn định nhất với nguồn HLS/m3u8 có thể remux ra file media. Các nguồn chỉ có embed có thể chưa tải offline ổn định.
          </div>
        )}
      </SettingsSection>

      <SettingsSection title="Cache phát video" eyebrow="Dữ liệu cục bộ">
        <p className="mb-3 text-sm text-slate-400">
          Dùng khi mục xem tiếp hoặc lịch sử mở lại bằng nguồn cũ và phát lỗi. Tác vụ này sẽ xóa cache nguồn phát đã lưu và buộc app lấy link mới từ API.
        </p>
        <button type="button" onClick={handleClearPlaybackCache} className="cp-btn cp-btn-ghost text-sm">
          Xóa cache phát video
        </button>
        {cacheMessage && <p className="mt-2 text-sm text-emerald-400">{cacheMessage}</p>}
      </SettingsSection>

      <SettingsSection title="Quản trị cache runtime" eyebrow="Dữ liệu cục bộ">
        <p className="mb-3 text-sm text-slate-400">
          Xóa cache theo từng vùng dữ liệu khi TMDB, OPhim hoặc dữ liệu tổng hợp bị stale. Phần này không đụng vào lịch sử xem tiếp trừ khi bạn dùng mục cache phát video ở trên.
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => handleClearRuntimeCacheScope("tmdb")} className="cp-btn cp-btn-ghost text-sm">
            Xóa cache TMDB
          </button>
          <button type="button" onClick={() => handleClearRuntimeCacheScope("ophim")} className="cp-btn cp-btn-ghost text-sm">
            Xóa cache OPhim
          </button>
          <button type="button" onClick={() => handleClearRuntimeCacheScope("all")} className="cp-btn cp-btn-ghost text-sm">
            Xóa toàn bộ cache runtime
          </button>
        </div>
        {cacheMessage && <p className="mt-2 text-sm text-emerald-400">{cacheMessage}</p>}
      </SettingsSection>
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
          <p className="mt-3 text-sm text-slate-400">
            OPhim API: <span className="text-slate-200">{runtimeStatus.config.ophimBaseUrl}</span>
          </p>
          <p className="mt-2 text-sm text-slate-400">
            Offline Resolver: <span className="text-slate-200">{runtimeStatus.config.offlineResolverUrl || "Chưa cấu hình"}</span>
          </p>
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
    <section className="mx-auto w-full max-w-7xl space-y-4 px-4 py-6 sm:px-8">
      <div className="cp-detail-section cp-reveal p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="cp-title-page">Cài đặt</h1>
            <p className="cp-subtitle mt-1">
              Tinh chỉnh trải nghiệm phát lại, cá nhân hóa cách duyệt phim và gom toàn bộ công cụ nâng cao vào một nơi gọn gàng hơn.
            </p>
          </div>
          {runtimeStatus && (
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

      <div className="cp-detail-section cp-reveal p-3 sm:p-4" style={{ animationDelay: "15ms" }}>
        <div role="tablist" aria-label="Nhóm cài đặt" className="flex gap-2 overflow-x-auto pb-1">
          {SETTINGS_TABS.map((tab) => (
            <button
              key={tab.id}
              role="tab"
              aria-selected={activeTab === tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`cp-btn shrink-0 text-sm ${activeTab === tab.id ? "cp-btn-primary" : "cp-btn-ghost"}`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="cp-detail-section cp-reveal p-4 sm:p-5" style={{ animationDelay: "20ms" }}>
        <p className="cp-eyebrow">Tab hiện tại</p>
        <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-white">{activeTabMeta.label}</h2>
            <p className="mt-1 text-sm text-slate-400">{activeTabMeta.desc}</p>
          </div>
          {!loading && (
            <div className="flex flex-wrap gap-2">
              {summaryChips.map((chip) => (
                <span key={chip} className="cp-chip">{chip}</span>
              ))}
            </div>
          )}
        </div>
      </div>

      {renderActiveTab()}
    </section>
  );
}
