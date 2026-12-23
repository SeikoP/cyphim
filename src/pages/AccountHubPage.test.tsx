// @vitest-environment jsdom

import { MemoryRouter } from "react-router-dom";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccountHubPage } from "./AccountHubPage";

const authState = {
  user: null as { id: string; email: string; app_metadata?: Record<string, string> } | null,
  signOut: vi.fn(),
};
const watchHistorySyncState = vi.hoisted(() => ({
  status: {
    phase: "synced" as "idle" | "pending" | "syncing" | "synced" | "enriching" | "error",
    lastSuccessfulSyncAt: new Date("2026-04-28T11:00:00.000Z").getTime() as number | null,
    lastAttemptAt: new Date("2026-04-28T11:00:00.000Z").getTime() as number | null,
    lastError: null as string | null,
    pendingCount: 0,
    enrichingKeys: [] as string[],
    cloudUserId: "user-1" as string | null,
    cloudEnabled: true,
  },
}));

const settingsMocks = vi.hoisted(() => ({
  settings: { autoplay: true, quality: "auto", app_tone: "ember" },
  updateAutoplay: vi.fn(),
  updateQuality: vi.fn(),
  updateAppTone: vi.fn(),
}));
const sharedFavoritesSpy = vi.fn();
const syncCloudLibrarySpy = vi.fn();
const userSettingsSubscribers = new Set<(result: { userId: string; localUpdatedAt: string | null; cloudUpdatedAt: string | null }) => void>();

vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => authState,
}));

vi.mock("../contexts/SettingsContext", () => ({
  useSettings: () => settingsMocks,
}));

vi.mock("../runtime/status/runtime-status", () => ({
  useRuntimeStatus: () => ({
    config: {
      uiProfile: "android-compact",
      device: "android",
      cloudEnabled: true,
      mode: "tauri",
    },
    capabilities: {
      offlineDownload: true,
    },
  }),
}));

vi.mock("../services/library", () => ({
  getContinueWatching: () => [
    { movieSlug: "movie-1", movieName: "Movie 1", episodeName: "Tập 1", currentTime: 1200, duration: 1200, updatedAt: 1 },
    { movieSlug: "movie-1", movieName: "Movie 1", episodeName: "Tập 2", currentTime: 300, duration: 1200, updatedAt: 2 },
  ],
  getFavorites: () => [{ slug: "movie-1", name: "Movie 1" }],
  onLibraryUpdated: () => () => {},
}));

vi.mock("../services/offline-downloads", () => ({
  getOfflineDownloads: () => [{ id: "download-1" }],
  onOfflineDownloadsUpdated: () => () => {},
}));

vi.mock("../services/shared-favorites", () => ({
  getSharedFavorites: (...args: unknown[]) => sharedFavoritesSpy(...args),
}));

vi.mock("../services/cloud", () => ({
  syncCloudLibrary: (...args: unknown[]) => syncCloudLibrarySpy(...args),
}));

vi.mock("../services/api", () => ({
  decodeUnicode: (value: string) => value,
}));

vi.mock("../services/text", () => ({
  decodeUnicode: (value: string) => value,
  formatEpisodeLabel: (value: string) => value,
}));

vi.mock("../services/user-settings", () => ({
  subscribeToUserSettingsSync: (listener: (result: { userId: string; localUpdatedAt: string | null; cloudUpdatedAt: string | null }) => void) => {
    userSettingsSubscribers.add(listener);
    return () => userSettingsSubscribers.delete(listener);
  },
}));

vi.mock("../services/watch-history-sync-status", () => ({
  useWatchHistorySyncStatus: () => watchHistorySyncState.status,
}));

vi.mock("../components/AppVersionSection", () => ({
  AppVersionSection: () => <div data-testid="android-app-version-section">Updater</div>,
}));

describe("AccountHubPage", () => {
  beforeEach(() => {
    authState.user = null;
    authState.signOut.mockReset();
    authState.signOut.mockResolvedValue(undefined);
    sharedFavoritesSpy.mockReset();
    syncCloudLibrarySpy.mockReset();
    userSettingsSubscribers.clear();
    sharedFavoritesSpy.mockResolvedValue([
      {
        movieSlug: "shared-1",
        movieName: "Shared Movie",
        posterUrl: "poster.jpg",
        thumbUrl: "",
        currentEpisode: "Tập 5",
        episodeCurrent: "",
        favoriteCount: 12,
        latestFavoritedAt: "2026-04-27T10:00:00.000Z",
      },
    ]);
    syncCloudLibrarySpy.mockResolvedValue(undefined);
    watchHistorySyncState.status = {
      phase: "synced",
      lastSuccessfulSyncAt: new Date("2026-04-28T11:00:00.000Z").getTime(),
      lastAttemptAt: new Date("2026-04-28T11:00:00.000Z").getTime(),
      lastError: null,
      pendingCount: 0,
      enrichingKeys: [],
      cloudUserId: "user-1",
      cloudEnabled: true,
    };
  });

  it("renders a compact guest profile with the essential shortcuts", async () => {
    render(
      <MemoryRouter>
        <AccountHubPage />
      </MemoryRouter>
    );

    expect(screen.getByRole("link", { name: "Đăng nhập" }).getAttribute("href")).toBe("/auth");
    const saved = screen.getByRole("region", { name: "Phim đã lưu" });
    expect(within(saved).getByRole("link", { name: /Movie 1/ }).getAttribute("href")).toBe("/phim/movie-1");
    expect(screen.queryByRole("link", { name: /Danh sách xem/i })).toBeNull();
    expect(screen.getByRole("link", { name: /Tải xuống/i }).getAttribute("href")).toBe("/tai-xuong");
    expect(screen.getByRole("link", { name: /Lịch sử xem/i }).getAttribute("href")).toBe("/lich-su");
    expect(screen.queryByText("Phim nổi bật")).toBeNull();
    expect(screen.queryByTestId("android-app-version-section")).toBeNull();
  });

  it("lists each recent movie once with its latest episode", () => {
    render(<MemoryRouter><AccountHubPage /></MemoryRouter>);

    const recent = screen.getByRole("region", { name: "Xem gần đây" });
    expect(within(recent).getAllByText("Movie 1")).toHaveLength(1);
    expect(within(recent).getByText("Tập 2 · còn 15 phút")).toBeTruthy();
    expect(sharedFavoritesSpy).not.toHaveBeenCalled();
  });

  it("changes playback and colour settings in place", () => {
    render(<MemoryRouter><AccountHubPage /></MemoryRouter>);

    const autoplay = screen.getByRole("switch", { name: "Tự chuyển tập" });
    expect(autoplay.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(autoplay);
    expect(settingsMocks.updateAutoplay).toHaveBeenCalledWith(false);
    fireEvent.change(screen.getByLabelText("Chất lượng video"), { target: { value: "720p" } });
    expect(settingsMocks.updateQuality).toHaveBeenCalledWith("720p");
    fireEvent.change(screen.getByLabelText("Màu giao diện"), { target: { value: "ocean" } });
    expect(settingsMocks.updateAppTone).toHaveBeenCalledWith("ocean");
  });

  it("renders the logged-in profile and signs out", async () => {
    authState.user = { id: "user-1", email: "user@example.com" };

    render(
      <MemoryRouter>
        <AccountHubPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("user@example.com")).toBeTruthy();
    });

    expect(screen.queryByRole("link", { name: "Đăng nhập" })).toBeNull();
    expect(screen.getByRole("link", { name: /Danh sách xem/ }).getAttribute("href")).toBe("/danh-sach-xem");
    expect(screen.queryByRole("link", { name: "Admin" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Đăng xuất/ }));
    expect(authState.signOut).toHaveBeenCalledOnce();
  });

  it("shows the admin shortcut only for admin accounts", async () => {
    authState.user = { id: "admin-1", email: "admin@example.com", app_metadata: { role: "admin" } };

    render(
      <MemoryRouter>
        <AccountHubPage />
      </MemoryRouter>
    );

    const adminLink = await screen.findByRole("link", { name: /Quản trị/ });
    expect(adminLink.getAttribute("href")).toBe("/admin");
  });
});
