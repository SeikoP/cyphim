// @vitest-environment jsdom

import { MemoryRouter, Route, Routes } from "react-router-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CategoryPage } from "./CategoryPage";

const apiMocks = vi.hoisted(() => ({
  getCatalogMovies: vi.fn(),
  getCategoryMovies: vi.fn(),
  getTaxonomyOptions: vi.fn(),
}));

vi.mock("../components/MovieCard", () => ({
  MovieCard: ({ movie }: { movie: { name: string } }) => <div>{movie.name}</div>,
}));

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

vi.mock("../runtime/cache/runtime-cache", () => ({
  readRuntimeCache: () => null,
  writeRuntimeCache: vi.fn(),
}));

vi.mock("../services/api", () => ({
  decodeUnicode: (value: string) => value,
  getPosterUrl: () => "poster.jpg",
  getCatalogMovies: apiMocks.getCatalogMovies,
  getCategoryMovies: apiMocks.getCategoryMovies,
  getTaxonomyOptions: apiMocks.getTaxonomyOptions,
}));

vi.mock("../services/phimapi/catalog", () => ({
  getCatalogMovies: apiMocks.getCatalogMovies,
  getCategoryMovies: apiMocks.getCategoryMovies,
  getTaxonomyOptions: apiMocks.getTaxonomyOptions,
}));

vi.mock("../services/text", () => ({
  decodeUnicode: (value: string) => value,
  formatEpisodeLabel: (value: string) => value,
}));

describe("CategoryPage android flow", () => {
  beforeEach(() => {
    sessionStorage.clear();
    apiMocks.getCatalogMovies.mockReset();
    apiMocks.getCategoryMovies.mockReset();
    apiMocks.getTaxonomyOptions.mockReset();
    apiMocks.getCategoryMovies.mockResolvedValue({
      items: [
        {
          slug: "action-movie",
          _id: "1",
          name: "Action Movie",
          origin_name: "Action Movie",
          poster_url: "poster.jpg",
          current_episode: "Full",
          category: [{ slug: "hanh-dong", name: "Hành động" }],
          country: [{ slug: "han-quoc", name: "Hàn Quốc" }],
        },
      ],
      pagination: { totalPages: 2 },
    });
    apiMocks.getCatalogMovies.mockResolvedValue({
      items: [],
      pagination: { totalPages: 1 },
    });
    apiMocks.getTaxonomyOptions.mockResolvedValue({
      categories: [{ slug: "hanh-dong", name: "Hành động" }],
      countries: [{ slug: "han-quoc", name: "Hàn Quốc" }],
    });
  });

  it("loads Android category routes through the category endpoint and keeps list type locked", async () => {
    render(
      <MemoryRouter initialEntries={["/the-loai/hanh-dong"]}>
        <Routes>
          <Route path="/the-loai/:slug" element={<CategoryPage type="the-loai" />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getAllByText("Action Movie").length).toBeGreaterThan(0);
    });

    expect(apiMocks.getCatalogMovies).not.toHaveBeenCalled();
    expect(apiMocks.getCategoryMovies).toHaveBeenCalledWith(
      "the-loai",
      "hanh-dong",
      1,
      expect.objectContaining({
        sortField: "modified.time",
        sortType: "desc",
        year: "",
        country: "",
      })
    );
    expect(apiMocks.getCategoryMovies.mock.calls[0][3]).not.toHaveProperty("category");

    fireEvent.click(screen.getByRole("button", { name: /Bộ lọc/i }));

    expect(screen.queryByText("Loại phim")).toBeNull();
    expect(screen.getByText("Quốc gia")).toBeTruthy();
  });
});
