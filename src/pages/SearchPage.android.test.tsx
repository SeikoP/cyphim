// @vitest-environment jsdom

import { MemoryRouter } from "react-router-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SearchPage } from "./SearchPage";

const navigateSpy = vi.fn();
const runtimeState = vi.hoisted(() => ({ uiProfile: "android-compact" }));
const searchMoviePageMock = vi.hoisted(() => vi.fn());

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return {
    ...actual,
    useNavigate: () => navigateSpy,
  };
});

vi.mock("../contexts/SettingsContext", () => ({
  useSettings: () => ({
    settings: {
      catalog_default_list_type: "phim-moi-cap-nhat",
      catalog_default_sort_field: "modified.time",
      catalog_default_sort_type: "desc",
      catalog_default_country: "han-quoc",
      catalog_default_category: "hanh-dong",
    },
  }),
}));

vi.mock("../runtime/status/runtime-status", () => ({
  useRuntimeStatus: () => ({
    config: {
      uiProfile: runtimeState.uiProfile,
      device: "android",
    },
  }),
}));

vi.mock("../services/personalization", () => ({
  buildCatalogBrowseHref: ({ country, category }: { country?: string; category?: string }) =>
    `/danh-sach/phim-moi-cap-nhat?country=${country}&category=${category}`,
}));

vi.mock("../services/api", () => ({
  decodeUnicode: (value: string) => value,
  getPosterUrl: () => "poster.jpg",
  getTaxonomyOptions: vi.fn().mockResolvedValue({
    categories: [{ slug: "hanh-dong", name: "Hành động" }],
    countries: [{ slug: "han-quoc", name: "Hàn Quốc" }],
  }),
  searchMovies: vi.fn().mockResolvedValue([
    {
      slug: "one-piece",
      _id: "1",
      name: "One Piece",
      origin_name: "One Piece",
      poster_url: "poster.jpg",
      current_episode: "Tập 1120",
      total_episodes: 1500,
      category: [{ slug: "phieu-luu", name: "Phiêu lưu" }],
      tmdb: { vote_average: 8.8 },
    },
  ]),
}));

vi.mock("../services/phimapi/catalog", () => ({
  searchMoviePage: searchMoviePageMock,
  getTaxonomyOptions: vi.fn().mockResolvedValue({
    categories: [{ slug: "hanh-dong", name: "Hành động" }],
    countries: [{ slug: "han-quoc", name: "Hàn Quốc" }],
  }),
}));

vi.mock("../services/phimapi/search", () => ({
  searchMovies: vi.fn().mockResolvedValue([
    { slug: "one-piece", _id: "1", name: "One Piece", origin_name: "One Piece", poster_url: "poster.jpg", current_episode: "Tập 1120", total_episodes: 1500, category: [{ slug: "phieu-luu", name: "Phiêu lưu" }], tmdb: { vote_average: 8.8 } },
  ]),
  isLikelyPersonQuery: (keyword: string) => keyword.trim().split(/\s+/).length >= 2,
}));

vi.mock("../services/text", () => ({
  decodeUnicode: (value: string) => value,
  formatEpisodeLabel: (value: string) => value,
}));

describe("SearchPage android flow", () => {
  it("resets Settings filters when redirecting Android search into discovery", async () => {
    navigateSpy.mockReset();

    render(
      <MemoryRouter initialEntries={["/tim-kiem?keyword=One%20Piece"]}>
        <SearchPage />
      </MemoryRouter>
    );

    await waitFor(() => expect(navigateSpy).toHaveBeenCalledWith(
      "/danh-sach/phim-moi-cap-nhat?keyword=One+Piece",
      { replace: true, state: null }
    ));
  });

  it("preserves the exact actor filter while redirecting Android search", async () => {
    navigateSpy.mockReset();

    render(
      <MemoryRouter initialEntries={["/tim-kiem?keyword=Nguy%E1%BB%85n%20V%C4%83n%20A&actor=Nguy%E1%BB%85n%20V%C4%83n%20A"]}>
        <SearchPage />
      </MemoryRouter>
    );

    await waitFor(() => expect(navigateSpy).toHaveBeenCalledWith(
      "/danh-sach/phim-moi-cap-nhat?keyword=Nguy%E1%BB%85n+V%C4%83n+A&actor=Nguy%E1%BB%85n+V%C4%83n+A",
      { replace: true, state: null }
    ));
  });

  it("preserves an exact TMDB actor id while redirecting Android search", async () => {
    navigateSpy.mockReset();

    render(
      <MemoryRouter initialEntries={["/tim-kiem?keyword=Hyun%20Bin&actor=Hyun%20Bin&actor_id=777"]}>
        <SearchPage />
      </MemoryRouter>
    );

    await waitFor(() => expect(navigateSpy).toHaveBeenCalledWith(
      "/danh-sach/phim-moi-cap-nhat?keyword=Hyun+Bin&actor=Hyun+Bin&actor_id=777",
      { replace: true, state: null }
    ));
  });

  it("uses URL filters and server pagination for desktop search", async () => {
    runtimeState.uiProfile = "default";
    searchMoviePageMock.mockResolvedValue({
      items: [{ slug: "ma", name: "Ma", year: 2024 }], pagination: { currentPage: 2, totalPages: 3 },
    });
    try {
      render(<MemoryRouter initialEntries={["/tim-kiem?keyword=ma&page=2&category=kinh-di&country=han-quoc&year=2014%2C2024&sort_field=year&sort_type=asc&sort_lang=vietsub"]}>
        <SearchPage />
      </MemoryRouter>);
      expect(await screen.findByText("Ma")).toBeTruthy();
      expect(searchMoviePageMock).toHaveBeenCalledWith("ma", 2, expect.objectContaining({
        category: "kinh-di", country: "han-quoc", year: "2014,2024",
        sortField: "year", sortType: "asc", language: "vietsub",
      }));
      expect(screen.getByLabelText("Phân trang tìm kiếm").textContent).toContain("Trang 2/3");
      fireEvent.click(screen.getByRole("button", { name: "Trang sau" }));
      await waitFor(() => expect(searchMoviePageMock).toHaveBeenLastCalledWith("ma", 3, expect.anything()));
      expect((screen.getByRole("button", { name: "Trang sau" }) as HTMLButtonElement).disabled).toBe(true);
    } finally {
      runtimeState.uiProfile = "android-compact";
    }
  });
});
