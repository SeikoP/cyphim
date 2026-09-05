// @vitest-environment jsdom

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WatchlistPage } from "./WatchlistPage";

const state = vi.hoisted(() => ({
  uiProfile: "default",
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
  continueItems: [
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
}));

vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { email: "user@example.com" },
  }),
}));

vi.mock("../runtime/status/runtime-status", () => ({
  useRuntimeStatus: () => ({
    config: {
      uiProfile: state.uiProfile,
    },
  }),
}));

vi.mock("../runtime/content/episode-tracker", () => ({
  useEpisodeTrackerSnapshot: () => {},
  getEpisodeTrackerEntry: (slug: string) =>
    slug === "movie-2"
      ? { hasNewEpisode: true, lastKnownEpisode: "Tập 9" }
      : null,
  hasTrackedNewEpisode: (slug: string) => slug === "movie-2",
}));

vi.mock("../services/api", () => ({
  decodeUnicode: (value: string) => value,
  getPosterUrl: (movie: { poster_url?: string; thumb_url?: string }) => movie.poster_url || movie.thumb_url || "",
}));

vi.mock("../services/cloud", () => ({
  cloudRemoveFavorite: vi.fn(),
  cloudRemoveWatchHistory: vi.fn(),
}));

vi.mock("../services/library", () => ({
  getContinueWatching: () => state.continueItems,
  onLibraryUpdated: () => () => {},
  removeContinueWatching: vi.fn(),
}));

vi.mock("../services/text", () => ({
  decodeUnicode: (value: string) => value,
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
    state.uiProfile = "default";
    state.watchlists = [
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
    ];
    state.items = [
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
    ];
    state.continueItems = [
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
    ];
  });

  it("renders an active collection workspace without the next up section", async () => {
    render(
      <MemoryRouter initialEntries={["/danh-sach-xem?list=weekend"]}>
        <Routes>
          <Route path="/danh-sach-xem" element={<WatchlistPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Collection Workspace")).toBeTruthy();
    });

    expect(screen.queryByText("Mở trang là thấy ngay phim nên xem tiếp")).toBeNull();
    expect(screen.queryByText("Next Up")).toBeNull();
    expect(screen.queryByText("Next up cho toàn bộ watchlist")).toBeNull();
    expect(screen.getByText("Collections")).toBeTruthy();
    expect(screen.getAllByText("Xem cuối tuần").length).toBeGreaterThan(0);
    await waitFor(() => {
      expect(screen.getAllByText("Movie Two").length).toBeGreaterThan(0);
    });
    expect(screen.queryByPlaceholderText("Tên danh sách")).toBeNull();
    expect(screen.queryByRole("button", { name: "List" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Grid" })).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Sắp xếp danh sách" })).toBeNull();
  });

  it("keeps create flow collapsed by default and expands on demand", async () => {
    render(
      <MemoryRouter initialEntries={["/danh-sach-xem?list=weekend"]}>
        <Routes>
          <Route path="/danh-sach-xem" element={<WatchlistPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Collection Workspace")).toBeTruthy();
    });
    await waitFor(() => {
      expect(screen.queryByText("Đang tải workspace...")).toBeNull();
    });

    expect(screen.queryByPlaceholderText("Tên danh sách")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Tạo danh sách" }));
    expect(screen.getByPlaceholderText("Tên danh sách")).toBeTruthy();
    expect(screen.getByText("Template gợi ý")).toBeTruthy();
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

    fireEvent.click(screen.getByRole("button", { name: "Quản lý collection" }));
    expect(screen.getByText("0 mục đang chọn")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Chọn" }));
    expect(screen.getByText("1 mục đang chọn")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Clear selection" })).toBeTruthy();
  });

  it("does not render continue watching as a next up fallback when watchlists are empty", async () => {
    state.watchlists = [];
    state.items = [];
    state.continueItems = [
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
    ];

    render(
      <MemoryRouter initialEntries={["/danh-sach-xem"]}>
        <Routes>
          <Route path="/danh-sach-xem" element={<WatchlistPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Collections")).toBeTruthy();
    });

    expect(screen.queryByText("Next Up")).toBeNull();
    expect(screen.queryByRole("link", { name: "Xem tập mới" })).toBeNull();
    expect(screen.queryByText("Chưa có phim nào đủ tín hiệu để ưu tiên ngay.")).toBeNull();
  });

  it("renders a compact Android hub without the desktop workspace upfront", async () => {
    state.uiProfile = "android-compact";

    render(
      <MemoryRouter initialEntries={["/danh-sach-xem?list=weekend"]}>
        <Routes>
          <Route path="/danh-sach-xem" element={<WatchlistPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Chọn list")).toBeTruthy();
    });

    expect(screen.queryByText("Next Up")).toBeNull();
    expect(screen.queryByText("Nên xem tiếp")).toBeNull();
    expect(screen.getByText("Chọn list")).toBeTruthy();
    expect(screen.getAllByText("Movie Two").length).toBeGreaterThan(0);
    expect(screen.queryByText("Collection Workspace")).toBeNull();
    expect(screen.queryByPlaceholderText("Tên danh sách")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Tạo" }));
    expect(screen.getByPlaceholderText("Tên danh sách")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Quản lý" }));
    expect(screen.getByText("0 mục đang chọn")).toBeTruthy();
  });
});
