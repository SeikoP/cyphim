// @vitest-environment jsdom

import { MemoryRouter } from "react-router-dom";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Header } from "./Header";

vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => ({
    user: null,
    signOut: vi.fn(),
  }),
}));

vi.mock("../contexts/SettingsContext", () => ({
  useSettings: () => ({
    settings: {
      catalog_default_list_type: "phim-moi-cap-nhat",
      catalog_default_sort_field: "modified.time",
      catalog_default_sort_type: "desc",
      catalog_default_country: "",
      catalog_default_category: "",
    },
  }),
}));

vi.mock("../runtime/status/runtime-status", () => ({
  useRuntimeStatus: () => ({
    config: {
      uiProfile: "android-compact",
      device: "android",
    },
    capabilities: {},
  }),
}));

vi.mock("../runtime/content/episode-tracker", () => ({
  getTrackedNewEpisodeEntries: () => [],
  useEpisodeTrackerSnapshot: () => {},
}));

vi.mock("../services/personalization", () => ({
  buildCatalogBrowseHref: () => "/danh-sach/phim-moi-cap-nhat",
}));

vi.mock("../services/app-notifications", () => ({
  getAppNotifications: () => [],
  markAllAppNotificationsRead: vi.fn(),
  markAppNotificationRead: vi.fn(),
  markAppNotificationsRead: vi.fn(),
  onAppNotificationsUpdated: () => () => {},
}));

vi.mock("../services/library", () => ({
  getContinueWatching: () => [],
  getFavorites: () => [],
  onLibraryUpdated: () => () => {},
}));

vi.mock("../services/offline-downloads", () => ({
  getOfflineDownloads: () => [],
  onOfflineDownloadsUpdated: () => () => {},
}));

vi.mock("../services/api", () => ({
  decodeUnicode: (value: string) => value,
  getPosterUrl: () => "",
}));

vi.mock("../services/text", () => ({
  formatEpisodeLabel: (value: string) => value,
}));

describe("Header android shell", () => {
  it("renders bottom navigation and removes desktop keyboard hints", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Header />
      </MemoryRouter>
    );

    expect(screen.getByText("Trang chủ")).toBeTruthy();
    expect(screen.getAllByText("Khám phá").length).toBeGreaterThan(0);
    expect(screen.getByText("Tìm kiếm")).toBeTruthy();
    expect(screen.getByText("Thư viện")).toBeTruthy();
    expect(screen.getByText("Tìm phim, diễn viên hoặc thể loại")).toBeTruthy();
    expect(screen.queryByText("Ctrl K")).toBeNull();
  });
});
