// @vitest-environment jsdom

import { MemoryRouter, Route, Routes } from "react-router-dom";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CatalogPage } from "./CatalogPage";

vi.mock("../components/MovieCard", () => ({
  MovieCard: ({ movie }: { movie: { name: string } }) => <div>{movie.name}</div>,
}));

vi.mock("../contexts/SettingsContext", () => ({
  useSettings: () => ({
    settings: {
      catalog_default_list_type: "phim-bo",
      catalog_default_sort_field: "modified.time",
      catalog_default_sort_type: "desc",
      catalog_default_country: "han-quoc",
      catalog_default_category: "",
    },
  }),
}));

vi.mock("../runtime/status/runtime-status", () => ({
  useRuntimeStatus: () => ({
    config: {
      uiProfile: "desktop",
      device: "desktop",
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
  getCatalogMovies: vi.fn().mockResolvedValue({
    items: [
      {
        slug: "movie-1",
        _id: "1",
        name: "Movie One",
        origin_name: "Movie One",
        poster_url: "poster.jpg",
        current_episode: "Tập 3",
        country: [{ name: "Trung Quốc", slug: "trung-quoc" }],
      },
    ],
    pagination: { totalPages: 3 },
  }),
  getTaxonomyOptions: vi.fn().mockResolvedValue({
    categories: [{ slug: "hanh-dong", name: "Hành động" }],
    countries: [
      { slug: "trung-quoc", name: "Trung Quốc" },
      { slug: "han-quoc", name: "Hàn Quốc" },
    ],
  }),
}));

vi.mock("../services/phimapi/catalog", () => ({
  getCatalogMovies: vi.fn().mockResolvedValue({
    items: [{ slug: "movie-1", _id: "1", name: "Movie One", origin_name: "Movie One", poster_url: "poster.jpg", current_episode: "Tập 3", country: [{ name: "Trung Quốc", slug: "trung-quoc" }] }],
    pagination: { totalPages: 3 },
  }),
  getCategoryMovies: vi.fn().mockResolvedValue({ items: [], pagination: { totalPages: 0 } }),
  getTaxonomyOptions: vi.fn().mockResolvedValue({
    categories: [{ slug: "hanh-dong", name: "Hành động" }],
    countries: [{ slug: "trung-quoc", name: "Trung Quốc" }, { slug: "han-quoc", name: "Hàn Quốc" }],
  }),
}));

vi.mock("../services/phimapi/search", () => ({
  searchMovies: vi.fn().mockResolvedValue([]),
  isLikelyPersonQuery: (keyword: string) => keyword.trim().split(/\s+/).length >= 2,
}));

vi.mock("../services/text", () => ({
  decodeUnicode: (value: string) => value,
  formatEpisodeLabel: (value: string) => value,
}));

describe("CatalogPage quick browse presets", () => {
  it("uses the configured default browse preset for 'Đi thẳng'", async () => {
    render(
      <MemoryRouter initialEntries={["/danh-sach/phim-moi-cap-nhat?sort_field=modified.time&sort_type=desc"]}>
        <Routes>
          <Route path="/danh-sach/:slug" element={<CatalogPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      const defaultCard = screen.getByRole("button", { name: /Đi thẳng/i });
      expect(within(defaultCard).getByText("Khám phá mặc định của bạn")).toBeTruthy();
      expect(within(defaultCard).getByText("Hàn Quốc")).toBeTruthy();
      expect(within(defaultCard).getByText("Theo cài đặt")).toBeTruthy();
    });
  });

  it("activates the 'Theo gu' preset when clicked", async () => {
    render(
      <MemoryRouter initialEntries={["/danh-sach/phim-moi-cap-nhat?sort_field=modified.time&sort_type=desc"]}>
        <Routes>
          <Route path="/danh-sach/:slug" element={<CatalogPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Lối vào theo nhu cầu xem")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Theo gu/i }));

    await waitFor(() => {
      const card = screen.getByRole("button", { name: /Theo gu/i });
      expect(card.className).toContain("cp-catalog-quick-card--active");
      expect(screen.getAllByText("Phim bộ").length).toBeGreaterThan(0);
    });
  });

  it("activates the 'Xem nhanh' preset when clicked", async () => {
    render(
      <MemoryRouter initialEntries={["/danh-sach/phim-moi-cap-nhat?sort_field=modified.time&sort_type=desc"]}>
        <Routes>
          <Route path="/danh-sach/:slug" element={<CatalogPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Lối vào theo nhu cầu xem")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Xem nhanh/i }));

    await waitFor(() => {
      const card = screen.getByRole("button", { name: /Xem nhanh/i });
      expect(card.className).toContain("cp-catalog-quick-card--active");
      expect(screen.getAllByText("Phim lẻ").length).toBeGreaterThan(0);
    });
  });
});
