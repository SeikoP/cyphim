// @vitest-environment jsdom

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WatchlistPage } from "./WatchlistPage";

const state = vi.hoisted(() => ({
  watchlists: [
    {
      id: "favorites",
      name: "Yêu thích",
      description: "Danh sách hệ thống",
      list_type: "system" as const,
      icon: "❤",
      accent: "rose",
      is_private: false,
      sort_order: -1000,
      updated_at: "2026-04-29T09:00:00.000Z",
    },
    {
      id: "weekend",
      name: "Xem cuối tuần",
      description: "Collection custom",
      list_type: "custom" as const,
      icon: "🌙",
      accent: "ember",
      is_private: false,
      sort_order: 1,
      updated_at: "2026-04-29T10:00:00.000Z",
    },
  ],
  items: [
    {
      id: "favorites-movie-1",
      watchlist_id: "favorites",
      movie_slug: "movie-1",
      movie_name: "Movie One",
      poster_url: "poster.jpg",
      saved_at: "2026-04-28T10:00:00.000Z",
      updated_at: "2026-04-28T10:00:00.000Z",
      sort_order: 1,
    },
    {
      id: "weekend-movie-2",
      watchlist_id: "weekend",
      movie_slug: "movie-2",
      movie_name: "Movie Two",
      origin_name: "Original Two",
      poster_url: "poster-2.jpg",
      saved_at: "2026-04-28T11:00:00.000Z",
      updated_at: "2026-04-28T11:00:00.000Z",
      sort_order: 1,
      note: "Priority",
    },
  ],
}));

vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { email: "user@example.com" },
  }),
}));

vi.mock("../runtime/status/runtime-status", () => ({
  useRuntimeStatus: () => ({
    config: {
      uiProfile: "default",
    },
  }),
}));

vi.mock("../runtime/content/episode-tracker", () => ({
  useEpisodeTrackerSnapshot: () => {},
  getEpisodeTrackerEntry: (slug: string) =>
    slug === "movie-2"
      ? { hasNewEpisode: true, lastKnownEpisode: "Tập 9" }
      : null,
}));

vi.mock("../services/api", () => ({
  decodeUnicode: (value: string) => value,
}));

vi.mock("../services/cloud", () => ({
  cloudRemoveFavorite: vi.fn(),
  cloudRemoveWatchHistory: vi.fn(),
}));

vi.mock("../services/library", () => ({
  getContinueWatching: () => [
    {
      movieSlug: "movie-2",
      movieName: "Movie Two",
      posterUrl: "poster-2.jpg",
      episodeName: "Tập 8",
      currentTime: 120,
      resumeTime: 120,
      duration: 1200,
      updatedAt: 1714384800000,
    },
  ],
  onLibraryUpdated: () => () => {},
  removeContinueWatching: vi.fn(),
}));

vi.mock("../services/text", () => ({
  formatEpisodeLabel: (value: string) => value,
}));

vi.mock("../services/watchlists", () => ({
  syncWatchlistsWithCloud: vi.fn(async () => {}),
  getLocalWatchlistsState: () => ({
    watchlists: state.watchlists,
    items: state.items,
  }),
  cloudCreateWatchlist: vi.fn(async () => null),
  cloudDeleteWatchlist: vi.fn(async () => {}),
  addMovieToWatchlist: vi.fn(async () => {}),
  moveWatchlistItems: vi.fn(async () => {}),
  copyWatchlistItems: vi.fn(async () => {}),
  removeMovieFromWatchlist: vi.fn(async () => {}),
  removeWatchlistItems: vi.fn(async () => {}),
  reorderWatchlistItems: vi.fn(async () => {}),
  reorderWatchlists: vi.fn(async () => {}),
  updateWatchlist: vi.fn(async () => {}),
}));

describe("WatchlistPage hub", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("renders overview plus an active collection workspace", async () => {
    render(
      <MemoryRouter initialEntries={["/danh-sach-xem?list=weekend"]}>
        <Routes>
          <Route path="/danh-sach-xem" element={<WatchlistPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Hub ưu tiên quyết định xem gì tiếp theo")).toBeTruthy();
    });

    expect(screen.getByText("Collections")).toBeTruthy();
    expect(screen.getAllByText("Xem cuối tuần").length).toBeGreaterThan(0);
    expect(screen.getByText("Collection Workspace")).toBeTruthy();
    expect(screen.getAllByText("Movie Two").length).toBeGreaterThan(0);
    expect(screen.queryByText("Movie One")).toBeNull();
  });

  it("shows organize selection controls for the active workspace", async () => {
    render(
      <MemoryRouter initialEntries={["/danh-sach-xem?list=weekend"]}>
        <Routes>
          <Route path="/danh-sach-xem" element={<WatchlistPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getAllByText("Movie Two").length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByRole("button", { name: "Organize" }));
    expect(screen.getByText("0 mục đang chọn")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Chọn" }));
    expect(screen.getByText("1 mục đang chọn")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Clear selection" })).toBeTruthy();
  });
});
