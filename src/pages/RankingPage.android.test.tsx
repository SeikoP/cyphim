// @vitest-environment jsdom

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RankingPage } from "./RankingPage";

const state = vi.hoisted(() => ({
  uiProfile: "android-compact",
}));

const getTmdbRankingSpy = vi.hoisted(() => vi.fn());
const TmdbPartialRankingErrorMock = vi.hoisted(() =>
  class TmdbPartialRankingError extends Error {
    partialResults: unknown[];
    failedMediaTypes: string[];

    constructor(partialResults: unknown[], failedMediaTypes: string[]) {
      super("Dữ liệu bảng xếp hạng chưa đầy đủ.");
      this.partialResults = partialResults;
      this.failedMediaTypes = failedMediaTypes;
    }
  }
);

vi.mock("../runtime/status/runtime-status", () => ({
  useRuntimeStatus: () => ({
    config: {
      uiProfile: state.uiProfile,
    },
  }),
}));

vi.mock("../services/tmdb-ranking", () => ({
  getTmdbPosterUrl: (path: string) => `https://image.tmdb.org/t/p/w300${path}`,
  getTmdbTitle: (movie: { title?: string; name?: string }) => movie.title || movie.name || "Trending",
  getTmdbRanking: (...args: unknown[]) => getTmdbRankingSpy(...args),
  TmdbPartialRankingError: TmdbPartialRankingErrorMock,
  TMDB_GENRES: [
    { id: "", label: "Tất cả" },
    { id: "action", label: "Hành động", movieId: 28, tvId: 10759 },
  ],
  TMDB_REGIONS: [
    { code: "", label: "Toàn cầu" },
    { code: "KR", label: "Hàn Quốc" },
  ],
  TMDB_YEARS: [2026, 2025],
}));

vi.mock("../services/translation", () => ({
  translateToVietnamese: (value: string) => Promise.resolve(value),
}));

vi.mock("../services/text", () => ({
  decodeUnicode: (value: string) => value,
  normalizeDescription: (value: string) => value,
}));

describe("RankingPage android compact", () => {
  beforeEach(() => {
    state.uiProfile = "android-compact";
    localStorage.clear();
    sessionStorage.clear();
    getTmdbRankingSpy.mockReset();
    getTmdbRankingSpy.mockResolvedValue([
      { id: 1, title: "Trending One", media_type: "movie", poster_path: "/one.jpg", vote_average: 8.1, vote_count: 800, popularity: 100, release_date: "2026-01-01", overview: "One overview" },
      { id: 2, name: "Trending Two", media_type: "tv", poster_path: "/two.jpg", vote_average: 7.7, vote_count: 300, popularity: 80, first_air_date: "2025-01-01", overview: "Two overview" },
    ]);
  });

  it("shows rich ranking cards and opens filters in an Android overlay", async () => {
    render(
      <MemoryRouter initialEntries={["/xep-hang"]}>
        <Routes>
          <Route path="/xep-hang" element={<RankingPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.queryByText("Khám phá xu hướng")).toBeNull();
    expect(screen.queryByRole("textbox", { name: "Tìm phim xếp hạng" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Lọc" })).toBeNull();
    expect(document.querySelector('[role="dialog"]')?.getAttribute("aria-hidden")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /Bộ lọc bảng xếp hạng/i }));
    expect(screen.getByRole("dialog", { name: "Bộ lọc bảng xếp hạng" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Tất cả" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Phim lẻ" })).toBeTruthy();
    expect(screen.getByText("Thời gian:")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ngày" })).toBeTruthy();
    expect(screen.getByText("Sắp xếp:")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Điểm cao" })).toBeTruthy();
    expect(screen.getByText("Quốc gia:")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Hàn Quốc" })).toBeTruthy();
    expect(screen.getByText("Thể loại:")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Hành động" })).toBeTruthy();
    expect(screen.getByText("Năm:")).toBeTruthy();
    expect(screen.getByRole("button", { name: "2026" })).toBeTruthy();
    expect(screen.getByText("Điểm:")).toBeTruthy();
    expect(screen.getByRole("button", { name: "8+" })).toBeTruthy();
    expect(screen.getByText("Lượt vote:")).toBeTruthy();
    expect(screen.getByRole("button", { name: "1000+" })).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByText("Trending One")).toBeTruthy();
    });
    expect(screen.getByText("#01")).toBeTruthy();
    expect(screen.getByText("800 lượt đánh giá")).toBeTruthy();
    expect(screen.getByText("Độ phổ biến 100")).toBeTruthy();
  });

  it("passes the selected ranking filters to TMDB on Android", async () => {
    render(
      <MemoryRouter initialEntries={["/xep-hang"]}>
        <Routes>
          <Route path="/xep-hang" element={<RankingPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Trending One")).toBeTruthy();
    });
    getTmdbRankingSpy.mockClear();

    fireEvent.click(screen.getByRole("button", { name: /Bộ lọc bảng xếp hạng/i }));
    fireEvent.click(screen.getByRole("button", { name: "Ngày" }));
    fireEvent.click(screen.getByRole("button", { name: "Điểm cao" }));
    fireEvent.click(screen.getByRole("button", { name: "Hành động" }));
    fireEvent.click(screen.getByRole("button", { name: "8+" }));
    fireEvent.click(screen.getByRole("button", { name: "500+" }));

    await waitFor(() => {
      expect(getTmdbRankingSpy).toHaveBeenCalledWith(expect.objectContaining({
        timeWindow: "day",
        sortBy: "vote_average.desc",
        genreId: "action",
        rating: 8,
        voteCount: 500,
      }));
    });
  });

  it("lets native Android handle back on the ranking root when there is no in-app history", async () => {
    render(
      <MemoryRouter initialEntries={["/xep-hang"]}>
        <Routes>
          <Route path="/xep-hang" element={<RankingPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Trending One")).toBeTruthy();
    });

    expect(window.__CP_HANDLE_ANDROID_BACK__?.()).toBe(false);
  });

  it("closes the ranking filter overlay before navigating back", async () => {
    render(
      <MemoryRouter initialEntries={["/xep-hang"]}>
        <Routes>
          <Route path="/xep-hang" element={<RankingPage />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: /Bộ lọc bảng xếp hạng/i }));
    expect(screen.getByRole("dialog", { name: "Bộ lọc bảng xếp hạng" })).toBeTruthy();
    let handled = false;
    act(() => { handled = window.__CP_HANDLE_ANDROID_BACK__?.() ?? false; });
    expect(handled).toBe(true);
    await waitFor(() => {
      expect(document.querySelector('[role="dialog"]')?.getAttribute("aria-hidden")).toBe("true");
    });
  });

  it("lets Android users refresh the ranking after a transient fetch failure", async () => {
    getTmdbRankingSpy
      .mockRejectedValueOnce(new Error("Failed to fetch"))
      .mockResolvedValue([
        { id: 3, title: "Recovered Trending", media_type: "movie", poster_path: "/three.jpg", vote_average: 8.4, vote_count: 900, popularity: 110, release_date: "2026-02-01", overview: "Recovered overview" },
      ]);

    render(
      <MemoryRouter initialEntries={["/xep-hang"]}>
        <Routes>
          <Route path="/xep-hang" element={<RankingPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Failed to fetch")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "Làm mới bảng xếp hạng" }));

    await waitFor(() => {
      expect(screen.getByText("Recovered Trending")).toBeTruthy();
    });
  });

  it("shows partial all-ranking data with a warning and does not cache it as complete", async () => {
    getTmdbRankingSpy
      .mockRejectedValueOnce(new TmdbPartialRankingErrorMock([
        { id: 4, title: "Partial Movie", media_type: "movie", poster_path: "/partial.jpg", vote_average: 7.9, vote_count: 300, popularity: 75, release_date: "2026-03-01", overview: "Partial overview" },
      ], ["tv"]))
      .mockResolvedValue([]);

    render(
      <MemoryRouter initialEntries={["/xep-hang"]}>
        <Routes>
          <Route path="/xep-hang" element={<RankingPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Partial Movie")).toBeTruthy();
    });
    expect(screen.getByText(/chưa đầy đủ/i)).toBeTruthy();
    expect(localStorage.getItem("tmdb_ranking_v5_all_week_global_all-years_popularity.desc_all-genres_all-ratings_all-votes")).toBeNull();
  });

  it("ignores stale ranking cache from the removed primary-source fallback", async () => {
    localStorage.setItem("tmdb_ranking_v4_all_week_global_all-years_popularity.desc_all-genres_all-ratings_all-votes", JSON.stringify({
      updatedAt: Date.now(),
      items: [
        { id: 99, title: "Stale Provider Ranking", media_type: "movie", poster_path: "https://images.example/stale.jpg", vote_average: 0, vote_count: 0, popularity: 1, overview: "" },
      ],
    }));

    render(
      <MemoryRouter initialEntries={["/xep-hang"]}>
        <Routes>
          <Route path="/xep-hang" element={<RankingPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(getTmdbRankingSpy).toHaveBeenCalled();
    });
    expect(screen.queryByText("Stale Provider Ranking")).toBeNull();
    expect(screen.getByText("Trending One")).toBeTruthy();
  });

  it("keeps the desktop ranking hero and inline filters", async () => {
    state.uiProfile = "default";

    render(
      <MemoryRouter initialEntries={["/xep-hang"]}>
        <Routes>
          <Route path="/xep-hang" element={<RankingPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("Phim đang hot")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Phim lẻ" })).toBeTruthy();
    expect(screen.getByText("Quốc gia:")).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByText("Trending One")).toBeTruthy();
    });
  });
});
