// @vitest-environment jsdom

import { MemoryRouter } from "react-router-dom";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Header } from "./Header";

const authState = {
  user: null as { email: string; app_metadata?: Record<string, string> } | null,
};

vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => ({
    user: authState.user,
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
      cloudEnabled: true,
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
  decodeUnicode: (value: string) => value,
  formatEpisodeLabel: (value: string) => value,
}));

describe("Header android shell", () => {
  it("offers search from the app bar and keeps the profile in the bottom navigation", () => {
    authState.user = null;

    render(
      <MemoryRouter initialEntries={["/"]}>
        <Header />
      </MemoryRouter>
    );

    expect(screen.getByRole("link", { name: "Tìm phim" }).getAttribute("href")).toBe("/tim-kiem");
    expect(screen.getByRole("link", { name: "Hồ sơ" }).getAttribute("href")).toBe("/tai-khoan");
  });

  it("renders the simplified task-first navigation", () => {
    authState.user = { email: "user@example.com" };

    render(
      <MemoryRouter initialEntries={["/"]}>
        <Header />
      </MemoryRouter>
    );

    expect(screen.getByText("Trang chủ")).toBeTruthy();
    expect(screen.getByText("Khám phá")).toBeTruthy();
    expect(screen.getByText("Tải xuống")).toBeTruthy();
    expect(screen.getByText("Hồ sơ")).toBeTruthy();
    expect(screen.queryByText("user")).toBeNull();
    expect(screen.queryByText("Đã đồng bộ")).toBeNull();
    expect(screen.queryByText("Cinema Library")).toBeNull();
    expect(screen.getByRole("link", { name: "Hồ sơ" }).getAttribute("href")).toBe("/tai-khoan");
    expect(screen.queryByText("Thư viện")).toBeNull();
    expect(screen.queryByText("Ctrl K")).toBeNull();
    expect(screen.queryByRole("button", { name: "Thu nhỏ cửa sổ" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Phóng to hoặc khôi phục cửa sổ" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Đóng cửa sổ" })).toBeNull();
  });

  it("opens notifications from the app bar and closes them with Android back", () => {
    authState.user = { email: "user@example.com" };
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Header />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: "Mở thông báo" }));
    expect(screen.getByRole("dialog", { name: "Trung tâm thông báo" })).toBeTruthy();

    let handled = false;
    act(() => { handled = window.__CP_HANDLE_ANDROID_BACK__?.() ?? false; });
    expect(handled).toBe(true);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
