import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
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
      catalog_default_list_type: "phim-bo",
      catalog_default_sort_field: "modified.time",
      catalog_default_sort_type: "desc",
      catalog_default_country: "han-quoc",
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
      uiProfile: "desktop",
      mode: "web",
      device: "desktop",
      cloudEnabled: true,
      tmdbEnabled: true,
      offlineDownloadProvider: "unavailable",
    },
    capabilities: {
      offlineDownload: false,
      directHls: true,
      nativeHls: false,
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
  getTaxonomyOptions: vi.fn().mockResolvedValue({
    categories: [],
    countries: [{ slug: "han-quoc", name: "Hàn Quốc" }],
  }),
}));

vi.mock("../services/phimapi/catalog", () => ({
  getTaxonomyOptions: vi.fn().mockResolvedValue({
    categories: [],
    countries: [{ slug: "han-quoc", name: "Hàn Quốc" }],
  }),
}));

vi.mock("../services/cache-manager", () => ({
  clearPlaybackCaches: vi.fn(),
}));

vi.mock("../services/cloud", () => ({
  syncCloudLibrary: vi.fn().mockResolvedValue(undefined),
}));

describe("SettingsPage browse tab", () => {
  it("renders compact browse defaults without the old intent presets", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <SettingsPage initialTab="browse" />
      </MemoryRouter>
    );

    expect(html).toContain("Preset Đi thẳng");
    expect(html).toContain("Mở preset này");
    expect(html).toContain("Lưu cục bộ ngay");
    expect(html).toContain("Sync cloud tự động");
    expect(html).toContain("Bắt đầu từ đâu");
    expect(html).toContain("Xếp phim theo nhịp nào");
    expect(html).toContain("Quốc gia ưu tiên");
    expect(html).toContain("Thể loại ưu tiên");
    expect(html).not.toContain("Chọn theo ý định xem");
  });
});
