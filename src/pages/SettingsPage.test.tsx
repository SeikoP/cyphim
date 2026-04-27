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
      offlineDownloadProvider: "android-native",
      ophimBaseUrl: "https://ophim.test",
      offlineResolverUrl: "",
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

describe("SettingsPage", () => {
  const renderPage = (initialTab?: ComponentProps<typeof SettingsPage>["initialTab"]) =>
    renderToStaticMarkup(
      <MemoryRouter>
        <SettingsPage initialTab={initialTab} />
      </MemoryRouter>
    );

  it("renders the new user-first tabs and removes the old android split toggles", () => {
    const html = renderPage();

    expect(html).toContain("Phát lại");
    expect(html).toContain("Khám phá");
    expect(html).toContain("Tài khoản &amp; Đồng bộ");
    expect(html).toContain("Dữ liệu &amp; Thiết bị");
    expect(html).toContain("Nâng cao");
    expect(html).not.toContain("Thiết bị &amp; tải xuống");
    expect(html).not.toContain("Tài khoản &amp; dữ liệu");
  });

  it("renders the correct content for browse and notifications tabs", () => {
    const browseHtml = renderPage("browse");
    const notificationHtml = renderPage("notifications");

    expect(browseHtml).toContain("Điểm vào Khám phá mặc định");
    expect(notificationHtml).toContain("Đồng bộ Cloud");
    expect(notificationHtml).not.toContain("Thông báo cá nhân hóa");
    expect(renderPage("playback")).toContain("Mock Settings Panel");
  });
});
