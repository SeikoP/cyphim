// @vitest-environment jsdom

import { MemoryRouter, Route, Routes } from "react-router-dom";
import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MovieDetailPage } from "./MovieDetailPage";
import { getMovieDetail } from "../services/api";

vi.mock("../components/LoadingSkeleton", () => ({
  LoadingSkeleton: () => <div>Loading</div>,
}));

vi.mock("../components/MovieCard", () => ({
  MovieCard: ({ movie }: { movie: { name: string } }) => <div>{movie.name}</div>,
}));

vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => ({
    user: null,
  }),
}));

vi.mock("../runtime", () => ({
  mediaRuntime: {
    startOfflineDownload: vi.fn(),
    openOfflineItemExternallyById: vi.fn(),
  },
}));

vi.mock("../runtime/content/episode-tracker", () => ({
  getEpisodeTrackerEntry: () => null,
  useEpisodeTrackerSnapshot: () => {},
}));

vi.mock("../runtime/status/runtime-status", () => ({
  useRuntimeStatus: () => ({
    config: {
      uiProfile: "android-compact",
      device: "android",
      androidExternalDownloadSupported: true,
      androidRequiresExternalPlayback: true,
    },
    capabilities: {
      offlineDownload: true,
    },
  }),
}));

vi.mock("../services/cloud", () => ({
  cloudRemoveFavorite: vi.fn(),
  cloudUpsertFavorite: vi.fn(),
}));

vi.mock("../services/library", () => ({
  isFavorite: () => false,
  onLibraryUpdated: () => () => {},
  toggleFavorite: vi.fn().mockReturnValue(true),
}));

vi.mock("../services/movie-status", () => ({
  getMovieStatusMeta: () => ({
    statusLabel: "Đang cập nhật",
    totalEpisodesLabel: "12 tập",
  }),
}));

vi.mock("../services/offline-downloads", () => ({
  canOpenOfflineItemExternally: () => false,
  getOfflineDownloads: () => [],
  needsOfflineRemuxRedownload: () => false,
  onOfflineDownloadsUpdated: () => () => {},
}));

vi.mock("../services/offline-source", () => ({
  chooseOfflineDownloadSource: () => ({
    sourceUrl: "https://stream.example/1.m3u8",
    kind: "hls",
    sourceType: "hls",
    status: "downloadable-hls",
    reason: "",
    downloadable: true,
  }),
}));

vi.mock("../services/text", () => ({
  decodeUnicode: (value: string) => value,
  formatEpisodeLabel: (value: string) => value,
  normalizeDescription: (value: string) => value,
}));

vi.mock("../services/trending", () => ({
  recordView: vi.fn(),
}));

vi.mock("../services/translation", () => ({
  translateToVietnamese: vi.fn().mockResolvedValue(""),
}));

vi.mock("../services/watchlists", () => ({
  addMovieToWatchlist: vi.fn(),
  getLocalWatchlistsState: () => ({ watchlists: [] }),
  syncWatchlistsWithCloud: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../services/api", () => ({
  decodeUnicode: (value: string) => value,
  getCategoryMovies: vi.fn().mockResolvedValue([]),
  getMovieDetail: vi.fn().mockResolvedValue({
    movie: {
      slug: "movie-1",
      name: "Movie One",
      origin_name: "Movie One",
      poster_url: "poster.jpg",
      thumb_url: "thumb.jpg",
      content: "Noi dung phim",
      year: 2024,
      quality: "FHD",
      current_episode: "Tập 3",
      total_episodes: 12,
      category: [],
      country: [],
    },
    episodes: [
      {
        server_name: "VIP",
        items: [
          { name: "Tập 1", slug: "tap-1", link_embed: "https://embed.example/1", link_m3u8: "https://stream.example/1.m3u8" },
          { name: "Tập 2", slug: "tap-2", link_embed: "https://embed.example/2", link_m3u8: "https://stream.example/2.m3u8" },
        ],
      },
      {
        server_name: "Backup",
        items: [
          { name: "Tập 1", slug: "tap-1", link_embed: "https://embed.example/1b", link_m3u8: "https://stream.example/1b.m3u8" },
        ],
      },
    ],
  }),
  getNewMovies: vi.fn().mockResolvedValue([]),
  getPosterUrl: () => "poster.jpg",
  searchMovies: vi.fn().mockResolvedValue([
    { slug: "related-1", _id: "r1", name: "Related One", poster_url: "related.jpg" },
  ]),
}));

describe("MovieDetailPage android compact", () => {
  it("prioritizes watching and hides batch download controls from the main surface", async () => {
    render(
      <MemoryRouter initialEntries={["/phim/movie-1"]}>
        <Routes>
          <Route path="/phim/:slug" element={<MovieDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getAllByRole("link", { name: "Xem ngay" }).length).toBeGreaterThan(0);
    });

    expect(screen.getByText("Danh sách tập")).toBeTruthy();
    expect(screen.getByRole("button", { name: "VIP 2 tập" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Backup 1 tập" })).toBeTruthy();
    expect(screen.queryByText("Chọn server: VIP")).toBeNull();
    expect(document.querySelector(".cp-android-episode-grid")).toBeTruthy();
    expect(document.querySelector("#danh-sach-tap .cp-soft-row")).toBeNull();
    expect(screen.getByRole("button", { name: "Tập" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Lưu" })).toBeTruthy();
    expect(screen.queryByText("Tải offline")).toBeNull();
    expect(screen.queryByText("Chọn tất cả tập có thể tải")).toBeNull();
  });

  it("uses the large episode navigator for very long series", async () => {
    vi.mocked(getMovieDetail).mockResolvedValueOnce({
      movie: {
        slug: "movie-2",
        name: "Movie Two",
        origin_name: "Movie Two",
        poster_url: "poster.jpg",
        thumb_url: "thumb.jpg",
        content: "Series dai tap",
        year: 2024,
        quality: "FHD",
        current_episode: "Tập 1205",
        total_episodes: 1205,
        category: [],
        country: [],
      },
      episodes: [
        {
          server_name: "VIP",
          items: Array.from({ length: 1205 }, (_, index) => ({
            name: `Tập ${index + 1}`,
            slug: `tap-${index + 1}`,
            link_embed: `https://embed.example/${index + 1}`,
            link_m3u8: `https://stream.example/${index + 1}.m3u8`,
          })),
        },
      ],
    });

    render(
      <MemoryRouter initialEntries={["/phim/movie-2"]}>
        <Routes>
          <Route path="/phim/:slug" element={<MovieDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByLabelText("Nhảy tới tập")).toBeTruthy();
    });

    expect(screen.getByText("1-100")).toBeTruthy();
    expect(screen.getByText("Đang xem cửa sổ tập 1-60 trong tổng 1205 tập.")).toBeTruthy();
    expect(screen.getByText("Tập 60")).toBeTruthy();
    expect(screen.queryByText("Tập 61")).toBeNull();
  });
});
