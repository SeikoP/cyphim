// @vitest-environment jsdom

import { MemoryRouter } from "react-router-dom";
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccountHubPage } from "./AccountHubPage";

const authState = {
  user: null as { id: string; email: string; app_metadata?: Record<string, string> } | null,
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

const sharedFavoritesSpy = vi.fn();
const syncCloudLibrarySpy = vi.fn();
const userSettingsSubscribers = new Set<(result: { userId: string; localUpdatedAt: string | null; cloudUpdatedAt: string | null }) => void>();

vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => authState,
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
  getContinueWatching: () => [{ movieSlug: "movie-1" }],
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

  it("renders the guest state and the shared collection", async () => {
    render(
      <MemoryRouter>
        <AccountHubPage />
      </MemoryRouter>
    );

    expect(screen.getByRole("link", { name: "Đăng nhập" }).getAttribute("href")).toBe("/auth");
    expect(screen.getByText("Thư viện của bạn")).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByText("Shared Movie")).toBeTruthy();
    });

    expect(screen.getByText("12 lượt yêu thích")).toBeTruthy();
  });

  it("places Android app updates immediately after quick access", async () => {
    render(
      <MemoryRouter>
        <AccountHubPage />
      </MemoryRouter>
    );

    const quickAccess = screen.getByText("Thư viện của bạn").closest(".cp-detail-section");
    const updater = screen.getByTestId("android-app-version-section").closest(".cp-detail-section");

    expect(quickAccess).toBeTruthy();
    expect(updater).toBeTruthy();
    expect(quickAccess?.nextElementSibling).toBe(updater);
  });

  it("renders the logged-in state with sync controls", async () => {
    authState.user = { id: "user-1", email: "user@example.com" };

    render(
      <MemoryRouter>
        <AccountHubPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Đồng bộ" })).toBeTruthy();
    });

    expect(screen.queryByRole("link", { name: "Đăng nhập" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Admin" })).toBeNull();
    expect(screen.getByText("Shared Movie")).toBeTruthy();
    expect(screen.getByText("Tài khoản")).toBeTruthy();
    expect(screen.getByText("user@example.com")).toBeTruthy();
    expect(screen.getAllByText("Đã đồng bộ").length).toBeGreaterThan(0);
    expect(screen.getByText("Thư viện của bạn")).toBeTruthy();
  });

  it("shows the admin shortcut only for admin accounts", async () => {
    authState.user = { id: "admin-1", email: "admin@example.com", app_metadata: { role: "admin" } };

    render(
      <MemoryRouter>
        <AccountHubPage />
      </MemoryRouter>
    );

    const adminLink = await screen.findByRole("link", { name: "Admin" });
    expect(adminLink.getAttribute("href")).toBe("/admin");
  });

  it("keeps the watch-history cloud badge stable during transient pending sync", async () => {
    authState.user = { id: "user-1", email: "user@example.com" };
    watchHistorySyncState.status = {
      phase: "pending",
      lastSuccessfulSyncAt: new Date("2026-04-28T11:00:00.000Z").getTime(),
      lastAttemptAt: new Date("2026-04-28T11:00:10.000Z").getTime(),
      lastError: null,
      pendingCount: 1,
      enrichingKeys: [],
      cloudUserId: "user-1",
      cloudEnabled: true,
    };

    render(
      <MemoryRouter>
        <AccountHubPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Lịch sử đã lên cloud")).toBeTruthy();
    });
    expect(screen.queryByText("1 mục chờ ghi DB")).toBeNull();
  });
});
