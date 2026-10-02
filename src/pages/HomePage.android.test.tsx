// @vitest-environment jsdom

import { MemoryRouter, useLocation } from "react-router-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HomePage } from "./HomePage";

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location-probe">{location.pathname}{location.search}</div>;
}

const cacheMocks = vi.hoisted(() => ({
  readRuntimeCache: vi.fn(),
  writeRuntimeCache: vi.fn(),
}));

const apiMocks = vi.hoisted(() => ({
  getTmdbTrending: vi.fn(),
  getMovieGallery: vi.fn(),
  getMovieDetail: vi.fn(),
}));

const libraryMocks = vi.hoisted(() => ({
  getContinueWatching: vi.fn(),
  getLatestContinueWatchingByMovie: vi.fn(),
}));

const scheduleMocks = vi.hoisted(() => ({
  getPersonalSchedule: vi.fn(),
}));

vi.mock("../contexts/SettingsContext", () => ({
  useSettings: () => ({
    settings: {
      home_preview_density: "compact",
      home_spotlight_source: "continue",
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
      tmdbEnabled: true,
    },
  }),
}));

vi.mock("../runtime/content/episode-tracker", () => ({
  getEpisodeTrackerEntry: () => null,
  useEpisodeTrackerSnapshot: () => {},
}));

vi.mock("../runtime/cache/runtime-cache", () => ({
  readRuntimeCache: (...args: unknown[]) => cacheMocks.readRuntimeCache(...args),
  writeRuntimeCache: (...args: unknown[]) => cacheMocks.writeRuntimeCache(...args),
}));

vi.mock("../services/cloud", () => ({
  cloudUpsertFavorite: vi.fn(),
  cloudRemoveFavorite: vi.fn(),
}));

vi.mock("../services/cloud-sync-scheduler", () => ({
  syncCloudLibraryWhenStale: vi.fn(() => new Promise(() => {})),
}));

vi.mock("../services/library", () => ({
  getContinueWatching: (...args: unknown[]) => libraryMocks.getContinueWatching(...args),
  getLatestContinueWatchingByMovie: (...args: unknown[]) => libraryMocks.getLatestContinueWatchingByMovie(...args),
  getFavorites: () => [],
  onLibraryUpdated: () => () => {},
  setFavorites: vi.fn(),
  toggleFavorite: vi.fn(),
}));

vi.mock("../services/personal-schedule", () => ({
  getPersonalSchedule: (...args: unknown[]) => scheduleMocks.getPersonalSchedule(...args),
}));

vi.mock("../services/personalization", () => ({
  buildCatalogBrowseHref: () => "/danh-sach/phim-moi-cap-nhat",
  getHomePreviewLimit: () => 4,
  pickHomeSpotlightSource: () => "continue",
}));

vi.mock("../services/tmdb-ranking", () => ({
  getTmdbPosterUrl: (path: string) => `tmdb-poster:${path}`,
  getTmdbTitle: (movie: { title?: string; name?: string }) => movie.title || movie.name || "Trending",
  getTmdbTrending: (...args: unknown[]) => apiMocks.getTmdbTrending(...args),
  TMDB_REGIONS: [
    { code: "", label: "Quốc tế" },
    { code: "VN", label: "Việt Nam" },
    { code: "KR", label: "Hàn Quốc" },
  ],
}));

vi.mock("../services/movie-gallery", () => ({
  getMovieGallery: (...args: unknown[]) => apiMocks.getMovieGallery(...args),
}));

vi.mock("../services/poster", () => ({
  getPosterUrl: () => "poster.jpg",
}));

vi.mock("../services/phimapi/detail", () => ({
  getMovieDetail: (...args: unknown[]) => apiMocks.getMovieDetail(...args),
}));

vi.mock("../services/phimapi/catalog", () => ({
  getHomeLatestMovies: vi.fn().mockResolvedValue([]),
}));

vi.mock("../services/text", () => ({
  decodeUnicode: (value: string) => value,
  formatEpisodeLabel: (value: string) => value,
}));

describe("HomePage android compact", () => {
  beforeEach(() => {
    cacheMocks.readRuntimeCache.mockReset();
    cacheMocks.writeRuntimeCache.mockReset();
    apiMocks.getMovieGallery.mockReset();
    apiMocks.getMovieDetail.mockReset();
    apiMocks.getTmdbTrending.mockReset();
    libraryMocks.getContinueWatching.mockReset().mockReturnValue([
      {
        movieSlug: "movie-1",
        canonicalMovieKey: "tmdb:296206",
        movieName: "Movie One",
        episodeName: "Tập 3",
        currentTime: 600,
        duration: 600,
        updatedAt: Date.now() - 60_000,
        posterUrl: "poster-1.jpg",
      },
    ]);
    libraryMocks.getLatestContinueWatchingByMovie.mockReset().mockReturnValue([]);
    scheduleMocks.getPersonalSchedule.mockReset().mockResolvedValue([]);
    apiMocks.getTmdbTrending.mockResolvedValue([
      { id: 1, title: "Trending One", media_type: "tv", poster_path: "/one.jpg", release_date: "2024-01-01" },
      { id: 2, title: "Trending Two", media_type: "movie", poster_path: "/two.jpg", release_date: "2023-01-01" },
      { id: 3, title: "Trending Three", media_type: "movie", poster_path: "/three.jpg", release_date: "2023-01-01" },
      { id: 4, title: "Trending Four", media_type: "tv", poster_path: "/four.jpg", release_date: "2023-01-01" },
      { id: 5, title: "Trending Five", media_type: "movie", poster_path: "/five.jpg", release_date: "2023-01-01" },
      { id: 6, title: "Trending Six", media_type: "tv", poster_path: "/six.jpg", release_date: "2023-01-01" },
    ]);
  });

  it("renders the reduced launch hub without desktop-heavy sections", async () => {
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Mở phim đang dở.")).toBeTruthy();
    });

    expect(screen.getByRole("heading", { name: "Mở phim đang dở." }).className).toContain("whitespace-nowrap");
    expect(screen.getByRole("link", { name: "Lịch sử" }).className).toContain("whitespace-nowrap");
    expect(screen.getByText("Đang nổi bật")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Bảng xếp hạng" }).getAttribute("href")).toBe("/xep-hang");
    expect(screen.getByRole("button", { name: "Series" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Phim lẻ" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Việt Nam" })).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByText("Trending Six")).toBeTruthy();
    });
    expect(screen.queryByRole("button", { name: "Tìm phim" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Khám phá" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Tải xuống" })).toBeNull();
    expect(screen.queryByText("Xu hướng quốc tế")).toBeNull();
    expect(screen.queryByText("Yêu thích")).toBeNull();
  });

  it("places search above a divider and the personal schedule in the same card", async () => {
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    );

    const search = screen.getByRole("searchbox", { name: "Tìm phim" });
    const divider = screen.getByTestId("android-home-search-schedule-divider");
    const schedule = await screen.findByText("Lịch chiếu của bạn");

    expect(search.compareDocumentPosition(divider) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(divider.compareDocumentPosition(schedule) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(search.closest(".cp-detail-section")).toBe(schedule.closest(".cp-detail-section"));
  });

  it("builds the personal schedule from full watch history after an episode is completed", async () => {
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(scheduleMocks.getPersonalSchedule).toHaveBeenCalled();
    });

    expect(scheduleMocks.getPersonalSchedule).toHaveBeenCalledWith(
      [],
      expect.arrayContaining([
        expect.objectContaining({
          movieSlug: "movie-1",
          canonicalMovieKey: "tmdb:296206",
          currentTime: 600,
          duration: 600,
        }),
      ])
    );
  });

  it("refreshes home trending from TMDB even when cached data is available", async () => {
    cacheMocks.readRuntimeCache.mockReturnValue([
      { id: 99, title: "Cached Ranking", media_type: "tv", poster_path: "/cached.jpg", release_date: "2022-01-01" },
    ]);
    let resolveTrending: (items: unknown[]) => void = () => {};
    apiMocks.getTmdbTrending.mockReturnValue(new Promise((resolve) => {
      resolveTrending = resolve;
    }));

    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    );

    expect(await screen.findByText("Cached Ranking")).toBeTruthy();

    await waitFor(() => {
      expect(apiMocks.getTmdbTrending).toHaveBeenCalledWith("tv", "week", "");
    });
    resolveTrending([
      { id: 7, title: "Fresh Ranking", media_type: "tv", poster_path: "/fresh.jpg", release_date: "2026-01-01" },
    ]);
    await waitFor(() => {
      expect(screen.getByText("Fresh Ranking")).toBeTruthy();
    });
    expect(cacheMocks.writeRuntimeCache).toHaveBeenCalledWith(
      "home_trending_v2_tv_global",
      expect.arrayContaining([expect.objectContaining({ title: "Fresh Ranking" })])
    );
  });

  it("uses TMDB backdrops as Android thumbnails when a trending item has no poster", async () => {
    apiMocks.getTmdbTrending.mockResolvedValue([
      { id: 8, title: "Backdrop Only", media_type: "movie", poster_path: null, backdrop_path: "/wide.jpg", release_date: "2026-01-01" },
    ]);

    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    );

    const image = await screen.findByAltText("Backdrop Only");
    expect(image.getAttribute("src")).toBe("https://image.tmdb.org/t/p/w300/wide.jpg");
  });

  it("supports explicit actor search from the Android home", async () => {
    render(
      <MemoryRouter>
        <HomePage />
        <LocationProbe />
      </MemoryRouter>
    );

    const mode = screen.getByRole("group", { name: "Tìm kiếm theo" });
    fireEvent.click(screen.getByRole("button", { name: "Diễn viên" }));
    expect(mode.querySelector('[aria-pressed="true"]')?.textContent).toContain("Diễn viên");

    const search = screen.getByRole("searchbox", { name: "Tìm phim" });
    fireEvent.change(search, { target: { value: "Tony Leung" } });
    fireEvent.submit(search.closest("form") as HTMLFormElement);

    await waitFor(() => {
      expect(screen.getByTestId("location-probe").textContent).toBe("/tim-kiem?keyword=Tony+Leung&actor=Tony+Leung");
    });
  });

});
