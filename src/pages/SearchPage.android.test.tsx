// @vitest-environment jsdom

import { MemoryRouter } from "react-router-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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

vi.mock("../services/text", () => ({
  formatEpisodeLabel: (value: string) => value,
}));

describe("SearchPage android flow", () => {
  it("submits the keyword through navigate with name-only Android search", async () => {
    navigateSpy.mockReset();

    render(
      <MemoryRouter initialEntries={["/tim-kiem?keyword=One%20Piece"]}>
        <SearchPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getAllByText("One Piece").length).toBeGreaterThan(0);
    });

    expect(screen.queryByRole("button", { name: /Loại:/i })).toBeNull();
    expect(screen.queryByRole("button", { name: "Sắp xếp" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Lọc" })).toBeNull();
    expect(screen.getAllByText("One Piece").length).toBeGreaterThan(0);

    const input = screen.getByRole("textbox", { name: "Từ khóa tìm kiếm" });
    fireEvent.change(input, { target: { value: "Detective Conan" } });
    fireEvent.click(screen.getByRole("button", { name: "Tìm kiếm" }));

    expect(navigateSpy).toHaveBeenCalledWith("/tim-kiem?keyword=Detective%20Conan");
  });
});
