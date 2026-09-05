// @vitest-environment jsdom

import { MemoryRouter } from "react-router-dom";
import { render, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SearchPage } from "./SearchPage";

const navigateSpy = vi.fn();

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
    },
  }),
}));

vi.mock("../services/personalization", () => ({
  buildCatalogBrowseHref: () => "/danh-sach/phim-moi-cap-nhat",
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
  getTaxonomyOptions: vi.fn().mockResolvedValue({
    categories: [{ slug: "hanh-dong", name: "Hành động" }],
    countries: [{ slug: "han-quoc", name: "Hàn Quốc" }],
  }),
}));

vi.mock("../services/phimapi/search", () => ({
  searchMovies: vi.fn().mockResolvedValue([
    { slug: "one-piece", _id: "1", name: "One Piece", origin_name: "One Piece", poster_url: "poster.jpg", current_episode: "Tập 1120", total_episodes: 1500, category: [{ slug: "phieu-luu", name: "Phiêu lưu" }], tmdb: { vote_average: 8.8 } },
  ]),
}));

vi.mock("../services/text", () => ({
  formatEpisodeLabel: (value: string) => value,
}));

describe("SearchPage android flow", () => {
  it("redirects Android search entries into the discovery flow", async () => {
    navigateSpy.mockReset();

    render(
      <MemoryRouter initialEntries={["/tim-kiem?keyword=One%20Piece"]}>
        <SearchPage />
      </MemoryRouter>
    );

    await waitFor(() => expect(navigateSpy).toHaveBeenCalledWith(
      "/danh-sach/phim-moi-cap-nhat?keyword=One+Piece",
      { replace: true }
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
      { replace: true }
    ));
  });
});
