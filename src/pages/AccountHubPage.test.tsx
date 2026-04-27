// @vitest-environment jsdom

import { MemoryRouter } from "react-router-dom";
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccountHubPage } from "./AccountHubPage";

const authState = {
  user: null as { id: string; email: string } | null,
};

const sharedFavoritesSpy = vi.fn();
const syncCloudLibrarySpy = vi.fn();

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
  formatEpisodeLabel: (value: string) => value,
}));

describe("AccountHubPage", () => {
  beforeEach(() => {
    authState.user = null;
    sharedFavoritesSpy.mockReset();
    syncCloudLibrarySpy.mockReset();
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
  });

  it("renders the guest state and the shared collection", async () => {
    render(
      <MemoryRouter>
        <AccountHubPage />
      </MemoryRouter>
    );

    expect(screen.getByText("Đăng nhập để đồng bộ")).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByText("Shared Movie")).toBeTruthy();
    });

    expect(screen.getByText("12 lượt yêu thích")).toBeTruthy();
  });

  it("renders the logged-in state with sync controls", async () => {
    authState.user = { id: "user-1", email: "user@example.com" };

    render(
      <MemoryRouter>
        <AccountHubPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Đồng bộ ngay" })).toBeTruthy();
    });

    expect(screen.queryByText("Đăng nhập để đồng bộ")).toBeNull();
    expect(screen.getByText("Shared Movie")).toBeTruthy();
  });
});
