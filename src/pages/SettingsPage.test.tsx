import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { SettingsPage } from "./SettingsPage";

vi.mock("../components/SettingsPanel", () => ({
  SettingsPanel: () => <div>Mock Settings Panel</div>,
}));

vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { email: "user@example.com", id: "user-1" },
  }),
}));

vi.mock("../contexts/SettingsContext", () => ({
  useSettings: () => ({
    settings: {
      quality: "auto",
      language: "vi",
      subtitle_lang: "vi",
      autoplay: true,
      resume_behavior: "auto",
      autoplay_countdown_seconds: 15,
      theme: "dark",
      app_tone: "ember",
      volume: 100,
      home_spotlight_source: "continue",
      home_preview_density: "comfortable",
      catalog_default_list_type: "phim-moi-cap-nhat",
      catalog_default_sort_field: "modified.time",
      catalog_default_sort_type: "desc",
      catalog_default_country: "",
      catalog_default_category: "",
    },
    loading: false,
    updateAppTone: vi.fn(),
    updateHomeSpotlightSource: vi.fn(),
    updateHomePreviewDensity: vi.fn(),
    updateCatalogDefaultListType: vi.fn(),
    updateCatalogDefaultSort: vi.fn(),
    updateCatalogDefaultCountry: vi.fn(),
    updateCatalogDefaultCategory: vi.fn(),
  }),
}));

vi.mock("../runtime/status/runtime-status", () => ({
  useRuntimeStatus: () => ({
    config: {
      uiProfile: "android-compact",
      mode: "tauri",
      device: "android",
      cloudEnabled: true,
      tmdbEnabled: true,
      offlineDownloadProvider: "hls-local",
    },
    capabilities: {
      offlineDownload: true,
      directHls: true,
      nativeHls: true,
    },
    issues: [],
  }),
}));

vi.mock("../runtime/scheduler/use-scheduler-status", () => ({
  useSchedulerStatus: () => [],
}));

vi.mock("../runtime/recovery/operation-recovery", () => ({
  resetOperationRecoveryState: vi.fn(),
  useOperationRecoveryStatus: () => [],
}));

vi.mock("../runtime/recovery/playback-recovery", () => ({
  getPlaybackRecoverySnapshot: () => ({}),
  resetPlaybackRecoveryState: vi.fn(),
}));

vi.mock("../runtime/cache/cache-scopes", () => ({
  clearRuntimeCacheScope: vi.fn(),
}));

vi.mock("../runtime/storage/storage-policy", () => ({
  STORAGE_POLICY: [],
}));

vi.mock("../services/api", () => ({
  decodeUnicode: (value: string) => value,
  getTaxonomyOptions: vi.fn().mockResolvedValue({ categories: [], countries: [] }),
}));

vi.mock("../services/cache-manager", () => ({
  clearPlaybackCaches: vi.fn(),
}));

vi.mock("../services/cloud", () => ({
  syncCloudLibrary: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../services/watch-history-sync-status", () => ({
  useWatchHistorySyncStatus: () => ({
    phase: "synced",
    lastSuccessfulSyncAt: new Date("2026-04-28T11:00:00.000Z").getTime(),
    lastAttemptAt: new Date("2026-04-28T11:00:00.000Z").getTime(),
    lastError: null,
    pendingCount: 0,
    enrichingKeys: [],
    cloudUserId: "user-1",
    cloudEnabled: true,
  }),
}));

describe("SettingsPage", () => {
  const renderPage = (initialTab?: ComponentProps<typeof SettingsPage>["initialTab"]) =>
    renderToStaticMarkup(
      <MemoryRouter>
        <SettingsPage initialTab={initialTab} />
      </MemoryRouter>
    );

  it("renders only the consumer-facing android tabs", () => {
    const html = renderPage();

    expect(html).toContain("Phát lại");
    expect(html).toContain("Giao diện &amp; preset");
    expect(html).toContain("Tải xuống");
    expect(html).toContain("Tài khoản");
    expect(html).not.toContain("Nâng cao");
    expect(html).toContain("grid-cols-4");
    expect(html).not.toContain("cp-stat-grid");
  });

  it("renders theme and discovery preset settings in the Android appearance tab", () => {
    const html = renderPage("browse");

    expect(html).toContain("Tông màu ứng dụng");
    expect(html).toContain("Lục bảo điện ảnh");
    expect(html).toContain("Hổ phách");
    expect(html).toContain("Xanh lam");
    expect(html).toContain("Ngọc lục");
    expect(html).toContain("Tím điện ảnh");
    expect(html).toContain("Đỏ rượu vang");
    expect(html).toContain("Trắng đen OLED");
    expect(html).toContain("Điểm vào Khám phá mặc định");
    expect(html).toContain("Bắt đầu từ đâu");
    expect(html).not.toContain("Trang chủ cho riêng bạn");
  });

  it("renders the correct content for notifications and playback tabs", () => {
    const notificationHtml = renderPage("notifications");
    const deviceHtml = renderPage("device");

    expect(notificationHtml).toContain("Tài khoản hiện tại");
    expect(notificationHtml).toContain("user@example.com");
    expect(notificationHtml).toContain("Đã đồng bộ");
    expect(notificationHtml).toContain("Cache thiết bị dự phòng");
    expect(notificationHtml).toContain("cp-settings-account-card");
    expect(notificationHtml).toContain("cp-settings-account-avatar");
    expect(notificationHtml).toContain('aria-label="Đồng bộ tài khoản"');
    expect(deviceHtml).toContain("Tải xuống trên thiết bị này");
    expect(deviceHtml).toContain("Cập nhật ứng dụng");
    expect(deviceHtml).not.toContain("Quản trị cache runtime");
    expect(renderPage("playback")).toContain("Mock Settings Panel");
  });
});
