// @vitest-environment jsdom

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RankingPage } from "./RankingPage";

const state = vi.hoisted(() => ({
  uiProfile: "android-compact",
}));

const getTmdbRankingSpy = vi.hoisted(() => vi.fn());

vi.mock("../runtime/status/runtime-status", () => ({
  useRuntimeStatus: () => ({
    config: {
      uiProfile: state.uiProfile,
    },
  }),
}));

vi.mock("../services/api", () => ({
  getTmdbPosterUrl: (path: string) => `https://image.tmdb.org/t/p/w300${path}`,
  getTmdbTitle: (movie: { title?: string; name?: string }) => movie.title || movie.name || "Trending",
  getTmdbRanking: (...args: unknown[]) => getTmdbRankingSpy(...args),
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

  it("removes the Android discovery block and shows inline tag filters", async () => {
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
