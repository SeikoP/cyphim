// @vitest-environment jsdom

import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Header } from "./Header";

const state = vi.hoisted(() => ({
  trackedEntries: [
    {
      movieSlug: "movie-completed",
      lastKnownEpisode: "Tập 22",
      lastSeenEpisode: "Tập 21",
      updatedAt: 300,
      hasNewEpisode: true,
    },
  ],
  notifications: [
    {
      id: "episode-1",
      type: "episode",
      title: "Có tập mới",
      message: "Tin mới",
      movieSlug: "movie-fallback-slug",
      episodeName: "",
      movieName: "",
      posterUrl: "",
      actionHref: "/phim/movie-fallback-slug",
      contextLabel: "Theo dõi phim bộ",
      createdAt: 500,
      read: false,
    },
    {
      id: "episode-2",
      type: "episode",
      title: "Có tập mới",
      message: "Đã hoàn thành nhưng vẫn báo mới",
      movieSlug: "movie-completed",
      episodeName: "Tập 22",
      movieName: "",
      posterUrl: "",
      actionHref: "/phim/movie-completed",
      contextLabel: "Theo dõi phim bộ",
      createdAt: 400,
      read: false,
    },
    {
      id: "episode-3",
      type: "episode",
      title: "Có tập mới",
      message: "Không còn trong yêu thích",
      movieSlug: "movie-not-favorite",
      episodeName: "Tập 9",
      movieName: "Movie Not Favorite",
      posterUrl: "",
      actionHref: "/phim/movie-not-favorite",
      contextLabel: "Theo dõi phim bộ",
      createdAt: 600,
      read: false,
    },
  ],
  favorites: [
    {
      slug: "movie-fallback-slug",
      name: "",
      current_episode: "Tập 3",
      episode_current: "Tập 3",
    },
    {
      slug: "movie-completed",
      name: "Movie Completed",
      current_episode: "Full",
      episode_current: "Full",
    },
  ],
  authUser: { email: "user@example.com" } as { email: string; app_metadata?: Record<string, string> } | null,
  windowControls: {
    closeAppWindow: vi.fn(),
    minimizeAppWindow: vi.fn(),
    startDraggingAppWindow: vi.fn(),
    startResizeDraggingAppWindow: vi.fn(),
    toggleMaximizeAppWindow: vi.fn(),
  },
}));

vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => ({
    user: state.authUser,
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
      uiProfile: "default",
      device: "desktop",
      cloudEnabled: true,
    },
    capabilities: {},
  }),
}));

vi.mock("../runtime/window-controls", () => ({
  closeAppWindow: state.windowControls.closeAppWindow,
  minimizeAppWindow: state.windowControls.minimizeAppWindow,
  startDraggingAppWindow: state.windowControls.startDraggingAppWindow,
  startResizeDraggingAppWindow: state.windowControls.startResizeDraggingAppWindow,
  toggleMaximizeAppWindow: state.windowControls.toggleMaximizeAppWindow,
}));

vi.mock("../runtime/content/episode-tracker", () => ({
  getTrackedNewEpisodeEntries: () => state.trackedEntries,
  useEpisodeTrackerSnapshot: () => {},
}));

vi.mock("../services/personalization", () => ({
  buildCatalogBrowseHref: () => "/danh-sach/phim-moi-cap-nhat",
}));

vi.mock("../services/app-notifications", () => ({
  getAppNotifications: () => state.notifications,
  markAllAppNotificationsRead: vi.fn(),
  markAppNotificationRead: vi.fn(),
  markAppNotificationsRead: vi.fn(),
  onAppNotificationsUpdated: () => () => {},
}));

vi.mock("../services/library", () => ({
  getContinueWatching: () => [],
  getFavorites: () => state.favorites,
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

describe("Header notifications", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    state.authUser = { email: "user@example.com" };
    Object.values(state.windowControls).forEach((mock) => mock.mockClear());
  });

  it("falls back to a readable slug title and hides completed new-episode items", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Header />
      </MemoryRouter>
    );

    const notificationButton = screen.getByLabelText("Mở thông báo và tiến trình tải");
    expect(notificationButton.textContent).toContain("1");

    fireEvent.click(notificationButton);

    expect(screen.getAllByText("movie fallback slug").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Tin mới").length).toBeGreaterThan(0);
    expect(screen.queryByText("• Tin mới")).toBeNull();
    expect(screen.queryByText("Movie Completed")).toBeNull();
    expect(screen.queryByText("Đã hoàn thành nhưng vẫn báo mới")).toBeNull();
    expect(screen.queryByText("Movie Not Favorite")).toBeNull();
    expect(screen.queryByText("Không còn trong yêu thích")).toBeNull();
  });

  it("ignores malformed keyboard events without crashing route recovery", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Header />
      </MemoryRouter>
    );

    const event = new KeyboardEvent("keydown", { ctrlKey: true });
    Object.defineProperty(event, "key", { value: undefined });

    expect(() => document.dispatchEvent(event)).not.toThrow();
  });

  it("hides the desktop admin shortcut for regular accounts", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Header />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: /user@example.com/ }));

    expect(screen.queryByRole("link", { name: "Bảng admin" })).toBeNull();
  });

  it("shows the desktop admin shortcut for admin accounts", () => {
    state.authUser = { email: "admin@example.com", app_metadata: { role: "admin" } };

    render(
      <MemoryRouter initialEntries={["/"]}>
        <Header />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: /admin@example.com/ }));

    const adminLink = screen.getByRole("link", { name: "Bảng admin" });
    expect(adminLink.getAttribute("href")).toBe("/admin");
  });

  it("renders desktop navigation inside a compact draggable titlebar", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Header />
      </MemoryRouter>
    );

    const header = screen.getByRole("banner");
    const desktopNav = within(within(header).getByRole("navigation"));
    expect(header.className).toContain("cp-desktop-titlebar-shell");
    expect(header.querySelector("[data-tauri-drag-region]")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Mở tìm kiếm nhanh" }).textContent).toContain("Tìm kiếm");
    expect(screen.getByRole("link", { name: "Cy Phim Cinema Library" }).getAttribute("href")).toBe("/");
    expect(desktopNav.queryByRole("link", { name: "Trang chủ" })).toBeNull();
    expect(desktopNav.getByRole("link", { name: "Khám phá" }).getAttribute("href")).toBe("/danh-sach/phim-moi-cap-nhat");
    expect(desktopNav.getByRole("link", { name: "Danh sách xem" }).getAttribute("href")).toBe("/danh-sach-xem");
    expect(desktopNav.queryByRole("link", { name: "Tải xuống" })).toBeNull();
  });

  it("renders custom desktop window controls in the app titlebar", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Header />
      </MemoryRouter>
    );

    expect(screen.getByRole("button", { name: "Thu nhỏ cửa sổ" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Phóng to hoặc khôi phục cửa sổ" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Đóng cửa sổ" })).toBeTruthy();
  });

  it("routes desktop titlebar gestures to native window actions", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Header />
      </MemoryRouter>
    );

    const titlebarRow = document.querySelector(".cp-desktop-titlebar__row") as HTMLElement;
    fireEvent.click(screen.getByRole("button", { name: "Thu nhỏ cửa sổ" }));
    fireEvent.click(screen.getByRole("button", { name: "Phóng to hoặc khôi phục cửa sổ" }));
    fireEvent.click(screen.getByRole("button", { name: "Đóng cửa sổ" }));
    fireEvent.pointerDown(titlebarRow, { button: 0, detail: 2 });
    fireEvent.doubleClick(titlebarRow);

    expect(state.windowControls.minimizeAppWindow).toHaveBeenCalledTimes(1);
    expect(state.windowControls.toggleMaximizeAppWindow).toHaveBeenCalledTimes(1);
    expect(state.windowControls.closeAppWindow).toHaveBeenCalledTimes(1);
    expect(state.windowControls.startDraggingAppWindow).not.toHaveBeenCalled();
  });

  it("gives desktop guests a menu with settings, downloads and ranking", () => {
    state.authUser = null;
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Header />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: "Mở menu" }));

    expect(screen.getByRole("link", { name: "Cài đặt" }).getAttribute("href")).toBe("/cai-dat");
    expect(screen.getByRole("link", { name: "Phim đã tải" }).getAttribute("href")).toBe("/tai-xuong");
    expect(screen.getByRole("link", { name: "Bảng xếp hạng quốc tế" }).getAttribute("href")).toBe("/xep-hang");
    expect(screen.queryByRole("button", { name: "Đăng xuất" })).toBeNull();
    expect(screen.getByRole("link", { name: "Đăng nhập" })).toBeTruthy();

    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("link", { name: "Cài đặt" })).toBeNull();
  });

  it("keeps window resize handles outside the blurred header", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Header />
      </MemoryRouter>
    );

    const south = document.querySelector(".cp-desktop-resize-handle--south") as HTMLElement;
    expect(screen.getByRole("banner").contains(south)).toBe(false);
    // jsdom chưa có PointerEvent nên dùng MouseEvent để giữ được `button`.
    fireEvent(south, new MouseEvent("pointerdown", { bubbles: true, button: 0 }));
    expect(state.windowControls.startResizeDraggingAppWindow).toHaveBeenCalledWith("South");
  });

  it("shows only one header panel at a time", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Header />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: /user@example.com/ }));
    fireEvent.keyDown(document.body, { key: "n" });
    expect(screen.queryByRole("link", { name: "Bảng xếp hạng quốc tế" })).toBeNull();
    expect(screen.getAllByRole("dialog", { name: "Trung tâm thông báo" }).length).toBeGreaterThan(0);

    fireEvent.keyDown(document.body, { key: "?", shiftKey: true });
    expect(screen.queryByRole("dialog", { name: "Trung tâm thông báo" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("dialog", { name: "Phím tắt desktop" }));

    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("closes the narrow-screen menu when notifications open", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Header />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: "Mở menu điều hướng" }));
    fireEvent.keyDown(document.body, { key: "n" });
    expect(screen.getByRole("button", { name: "Mở menu điều hướng" }).getAttribute("aria-expanded")).toBe("false");
  });
});
