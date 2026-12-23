// @vitest-environment jsdom

import { MemoryRouter, Route, Routes } from "react-router-dom";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MovieDetailPage } from "./MovieDetailPage";
import { getMovieDetail, getMoviePeople } from "../services/phimapi/detail";

const runtimeConfig = vi.hoisted(() => ({
  uiProfile: "android-compact",
  device: "android",
  androidExternalDownloadSupported: true,
  androidRequiresExternalPlayback: true,
}));

const watchHistory = vi.hoisted(() => ({ items: [] as unknown[] }));
const startOfflineDownload = vi.hoisted(() => vi.fn());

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
    startOfflineDownload,
  },
}));

vi.mock("../runtime/content/episode-tracker", () => ({
  getEpisodeTrackerEntry: () => null,
  useEpisodeTrackerSnapshot: () => {},
}));

vi.mock("../runtime/status/runtime-status", () => ({
  useRuntimeStatus: () => ({
    config: {
      ...runtimeConfig,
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
  getContinueWatching: () => watchHistory.items,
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
  getOfflineDownloads: () => [],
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
      actor: ["Nguyễn Văn A"],
      casts: ["Nguyễn Văn An"],
    },
    episodes: [
      {
        server_name: "Tự động · Ưu tiên nguồn tốt nhất",
        items: [
          { name: "Tập 1", slug: "tap-1", link_embed: "https://embed.example/1", link_m3u8: "https://stream.example/1.m3u8" },
          { name: "Tập 2", slug: "tap-2", link_embed: "https://embed.example/2", link_m3u8: "https://stream.example/2.m3u8" },
        ],
      },
      {
        server_name: "PhimAPI · Vietsub",
        items: [
          { name: "Tập 1", slug: "tap-1", link_embed: "https://embed.example/1b", link_m3u8: "https://stream.example/1b.m3u8" },
        ],
      },
      {
        server_name: "PhimAPI · Thuyết Minh",
        items: [
          { name: "Tập 1", slug: "tap-1", link_embed: "https://embed.example/1c", link_m3u8: "https://stream.example/1c.m3u8" },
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

vi.mock("../services/phimapi/catalog", () => ({
  getCategoryMovies: vi.fn().mockResolvedValue([]),
  getNewMovies: vi.fn().mockResolvedValue([]),
  searchMoviePage: vi.fn().mockResolvedValue({
    items: [{ slug: "related-1", _id: "r1", name: "Related One", poster_url: "related.jpg" }],
    pagination: { currentPage: 1, totalPages: 1 },
  }),
}));

vi.mock("../services/phimapi/detail", () => ({
  getMovieDetail: vi.fn().mockResolvedValue({
      movie: { slug: "movie-1", name: "Movie One", origin_name: "Movie One", poster_url: "poster.jpg", thumb_url: "thumb.jpg", trailer_url: "https://youtu.be/trailer123", content: "Noi dung phim", year: 2024, quality: "FHD", current_episode: "Tập 3", total_episodes: 12, category: [], country: [], actor: ["Nguyễn Văn A"], casts: ["Nguyễn Văn An"], imdb: { vote_average: 9.1, vote_count: 84000 } },
    episodes: [
      { server_name: "Tự động · Ưu tiên nguồn tốt nhất", items: [{ name: "Tập 1", slug: "tap-1", link_embed: "https://embed.example/1", link_m3u8: "https://stream.example/1.m3u8" }, { name: "Tập 2", slug: "tap-2", link_embed: "https://embed.example/2", link_m3u8: "https://stream.example/2.m3u8" }] },
      { server_name: "PhimAPI · Vietsub", items: [{ name: "Tập 1", slug: "tap-1", link_embed: "https://embed.example/1b", link_m3u8: "https://stream.example/1b.m3u8" }] },
      { server_name: "PhimAPI · Thuyết Minh", items: [{ name: "Tập 1", slug: "tap-1", link_embed: "https://embed.example/1c", link_m3u8: "https://stream.example/1c.m3u8" }] },
    ],
  }),
  getMoviePeople: vi.fn().mockResolvedValue([]),
  getMovieKeywords: vi.fn().mockResolvedValue([]),
}));

vi.mock("../services/phimapi/search", () => ({
  searchMovies: vi.fn().mockResolvedValue([{ slug: "related-1", _id: "r1", name: "Related One", poster_url: "related.jpg" }]),
  isLikelyPersonQuery: (keyword: string) => keyword.trim().split(/\s+/).length >= 2,
}));

describe("MovieDetailPage android compact", () => {
  afterEach(() => {
    runtimeConfig.uiProfile = "android-compact";
    runtimeConfig.device = "android";
    watchHistory.items = [];
    startOfflineDownload.mockReset();
  });

  it("prioritizes watching and hides batch download controls from the main surface", async () => {
    render(
      <MemoryRouter initialEntries={["/phim/movie-1"]}>
        <Routes>
          <Route path="/phim/:slug" element={<MovieDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    const watchLink = await screen.findByRole("link", { name: "Xem phim" });
    expect(watchLink.getAttribute("href")).not.toContain("resumeAt=");
    expect(screen.getByRole("region", { name: "Danh sách tập" })).toBeTruthy();
    expect(screen.getByRole("list", { name: "Các tập khả dụng" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "PhimAPI · Vietsub" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "PhimAPI · Thuyết Minh" })).toBeTruthy();
    expect(screen.queryByText(/Tự động/)).toBeNull();
    expect(screen.getByText("1 tập xem được")).toBeTruthy();
    expect(screen.queryByText("Chọn tất cả tập có thể tải")).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Diễn viên" }));
    expect(screen.getByRole("link", { name: "Nguyễn Văn A" }).getAttribute("href")).toBe(
      "/tim-kiem?keyword=Nguy%E1%BB%85n+V%C4%83n+A&actor=Nguy%E1%BB%85n+V%C4%83n+A"
    );
    expect(screen.getByRole("link", { name: "Nguyễn Văn An" }).getAttribute("href")).toBe(
      "/tim-kiem?keyword=Nguy%E1%BB%85n+V%C4%83n+An&actor=Nguy%E1%BB%85n+V%C4%83n+An"
    );
  });

  it("links a cast member to actor search with the exact TMDB person id", async () => {
    vi.mocked(getMoviePeople).mockResolvedValueOnce([
      {
        name: "Hyun Bin",
        tmdbId: 777,
        character: "Lead",
        department: "Acting",
      },
    ]);

    render(
      <MemoryRouter initialEntries={["/phim/movie-1"]}>
        <Routes>
          <Route path="/phim/:slug" element={<MovieDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByRole("heading", { name: "Movie One" })).toBeTruthy());
    fireEvent.click(screen.getByRole("tab", { name: "Diễn viên" }));

    expect(screen.getByRole("link", { name: "Hyun Bin" }).getAttribute("href")).toBe(
      "/tim-kiem?keyword=Hyun+Bin&actor=Hyun+Bin&actor_id=777"
    );
  });

  it("shows season choices immediately when discovery passes the grouped series state", async () => {
    vi.mocked(getMovieDetail).mockResolvedValueOnce({
      movie: {
        slug: "show-season-2",
        name: "Show Mùa 2",
        origin_name: "Show",
        poster_url: "poster.jpg",
        thumb_url: "thumb.jpg",
        content: "Series",
        year: 2024,
        quality: "FHD",
        current_episode: "Tập 2",
        total_episodes: 12,
        category: [],
        country: [],
        tmdb: { id: 900, type: "tv", season: 2 },
      },
      episodes: [{
        server_name: "VIP",
        items: [{ name: "Tập 1", slug: "tap-1", link_m3u8: "https://stream.example/1.m3u8" }],
      }],
    });

    render(
      <MemoryRouter initialEntries={[{
        pathname: "/phim/show-season-2",
        state: {
          seriesSeasons: [
            { slug: "show-season-1", name: "Show Mùa 1", origin_name: "Show", tmdb: { id: 900, type: "tv", season: 1 } },
            { slug: "show-season-2", name: "Show Mùa 2", origin_name: "Show", tmdb: { id: 900, type: "tv", season: 2 } },
          ],
        },
      }]}>
        <Routes>
          <Route path="/phim/:slug" element={<MovieDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    const chooser = await screen.findByRole("region", { name: "Chọn mùa" });
    expect(within(chooser).getByRole("link", { name: "Mùa 1" }).getAttribute("href")).toBe("/phim/show-season-1");
    expect(within(chooser).getByRole("link", { name: "Mùa 2" }).getAttribute("aria-current")).toBe("page");
  });

  it("renders the cinematic Android movie hero", async () => {
    render(
      <MemoryRouter initialEntries={["/phim/movie-1"]}>
        <Routes>
          <Route path="/phim/:slug" element={<MovieDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByRole("heading", { name: "Movie One" })).toBeTruthy());

    expect(document.querySelector(".cp-detail-android-hero img")?.getAttribute("src")).toBe("thumb.jpg");
    expect(screen.getByRole("link", { name: "Xem phim" })).toBeTruthy();
    expect(screen.getByText("IMDb 9.1")).toBeTruthy();
  });

  it("opens the trailer and switches between detail tabs", async () => {
    render(
      <MemoryRouter initialEntries={["/phim/movie-1"]}>
        <Routes>
          <Route path="/phim/:slug" element={<MovieDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByRole("button", { name: "Xem trailer" })).toBeTruthy());
    expect(screen.getByRole("tab", { name: "Tập phim" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("region", { name: "Danh sách tập" })).toBeTruthy();

    expect(screen.getByRole("button", { name: "Lưu phim" }).querySelector("svg")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Xem trailer" }));
    expect(screen.getByTitle("Trailer")).toBeTruthy();
    fireEvent.error(screen.getByTitle("Trailer"));
    expect(screen.queryByRole("link", { name: "Mở trên YouTube" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Đóng trailer" }));

    fireEvent.click(screen.getByRole("tab", { name: "Diễn viên" }));
    expect(screen.getByText("Nguyễn Văn A")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Danh sách tập" })).toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: "Tương tự" }));
    await waitFor(() => expect(screen.getByText("Related One")).toBeTruthy());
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

    expect(screen.getByRole("button", { name: "1-40" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("link", { name: "Tập 40" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Tập 41" })).toBeNull();

    fireEvent.change(screen.getByLabelText("Nhảy tới tập"), { target: { value: "1000" } });
    fireEvent.click(screen.getByRole("button", { name: "Đi tới" }));
    expect(screen.getByRole("link", { name: "Tập 1000" })).toBeTruthy();
  });

  const renderThreeEpisodes = async () => {
    vi.mocked(getMovieDetail).mockResolvedValueOnce({
      movie: { slug: "movie-3", name: "Movie Three", origin_name: "Movie Three", poster_url: "", thumb_url: "", content: "", year: 2024, category: [], country: [] },
      episodes: [{
        server_name: "VIP",
        items: [1, 2, 3].map((number) => ({ name: `Tập ${number}`, slug: `tap-${number}`, link_m3u8: `https://stream.example/${number}.m3u8` })),
      }],
    } as never);
    render(
      <MemoryRouter initialEntries={["/phim/movie-3"]}>
        <Routes>
          <Route path="/phim/:slug" element={<MovieDetailPage />} />
        </Routes>
      </MemoryRouter>
    );
    await screen.findByRole("heading", { name: "Movie Three" });
  };

  it("resumes the unfinished episode and marks watched ones", async () => {
    const base = { movieSlug: "movie-3", movieName: "Movie Three", posterUrl: "", duration: 1200 };
    watchHistory.items = [
      { ...base, episodeName: "Tập 1", episodeSlug: "tap-1", currentTime: 1200, updatedAt: 1 },
      { ...base, episodeName: "Tập 2", episodeSlug: "tap-2", currentTime: 300, updatedAt: 2 },
    ];
    await renderThreeEpisodes();

    const href = screen.getByRole("link", { name: "Xem tiếp Tập 2" }).getAttribute("href") || "";
    expect(href).toContain("resumeAt=300");
    expect(href).toContain("resumeMode=force");
    expect(screen.getByRole("link", { name: "Tập 1, đã xem" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Tập 2, đang xem dở" }).getAttribute("aria-current")).toBe("true");
  });

  it("downloads the tapped episode only while download mode is on", async () => {
    startOfflineDownload.mockResolvedValue({ mode: "started" });
    await renderThreeEpisodes();

    fireEvent.click(screen.getByRole("button", { name: "Tải tập" }));
    fireEvent.click(screen.getByRole("button", { name: "Tải Tập 2" }));
    await waitFor(() => expect(startOfflineDownload).toHaveBeenCalledOnce());
    expect(startOfflineDownload).toHaveBeenCalledWith(expect.objectContaining({ episodeName: "Tập 2" }));

    fireEvent.click(screen.getByRole("button", { name: "Xong" }));
    expect(screen.getByRole("link", { name: "Tập 2" })).toBeTruthy();
  });


  it("lets Android users expand and collapse long movie descriptions", async () => {
    const longDescription = "Đây là mô tả dài của bộ phim. ".repeat(16);
    vi.mocked(getMovieDetail).mockResolvedValueOnce({
      movie: {
        slug: "movie-long-description",
        name: "Movie Long",
        origin_name: "Movie Long",
        poster_url: "poster.jpg",
        thumb_url: "thumb.jpg",
        content: longDescription,
        year: 2024,
        quality: "FHD",
        current_episode: "Tập 1",
        total_episodes: 12,
        category: [],
        country: [],
      },
      episodes: [{
        server_name: "VIP",
        items: [{ name: "Tập 1", slug: "tap-1", link_m3u8: "https://stream.example/1.m3u8" }],
      }],
    });

    render(
      <MemoryRouter initialEntries={["/phim/movie-long-description"]}>
        <Routes>
          <Route path="/phim/:slug" element={<MovieDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    const expand = await screen.findByRole("button", { name: "Xem thêm" });
    const description = screen.getByText(longDescription.trim());
    expect(description.className).toContain("line-clamp-3");
    expect(expand.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(expand);

    expect(description.className).not.toContain("line-clamp-3");
    expect(screen.getByRole("button", { name: "Thu gọn" }).getAttribute("aria-expanded")).toBe("true");
  });

  it("groups desktop language variants and hides the automatic source", async () => {
    runtimeConfig.uiProfile = "desktop";
    runtimeConfig.device = "desktop";

    render(
      <MemoryRouter initialEntries={["/phim/movie-1"]}>
        <Routes>
          <Route path="/phim/:slug" element={<MovieDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Movie One" })).toBeTruthy();
    });

    expect(screen.queryByText(/Tự động/)).toBeNull();
    expect(screen.getByRole("button", { name: "PhimAPI · Vietsub" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "PhimAPI · Thuyết Minh" })).toBeTruthy();
    expect(screen.getByText("Tổng số tập khả dụng: 1")).toBeTruthy();
  });
});
