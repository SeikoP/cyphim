// @vitest-environment jsdom

import { MemoryRouter, Route, Routes } from "react-router-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CatalogPage } from "./CatalogPage";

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
  getCatalogMovies: vi.fn().mockResolvedValue({
    items: [
      {
        slug: "movie-1",
        _id: "1",
        name: "Movie One",
        origin_name: "Movie One",
        poster_url: "poster.jpg",
        current_episode: "Tập 3",
        country: [{ name: "Hàn Quốc", slug: "han-quoc" }],
      },
    ],
    pagination: { totalPages: 3 },
  }),
  getTaxonomyOptions: vi.fn().mockResolvedValue({
    categories: [{ slug: "hanh-dong", name: "Hành động" }],
    countries: [{ slug: "han-quoc", name: "Hàn Quốc" }],
  }),
}));

vi.mock("../services/text", () => ({
  formatEpisodeLabel: (value: string) => value,
}));

describe("CatalogPage android flow", () => {
  it("opens mobile filter and sort sheets, then reflects the chosen state", async () => {
    render(
      <MemoryRouter initialEntries={["/danh-sach/phim-moi-cap-nhat"]}>
        <Routes>
          <Route path="/danh-sach/:slug" element={<CatalogPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getAllByText("Movie One").length).toBeGreaterThan(0);
    });
    expect(screen.getByRole("textbox", { name: "Từ khóa tìm kiếm" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Lọc" }));
    expect(screen.getByText("Lọc danh sách")).toBeTruthy();

    fireEvent.change(screen.getByRole("combobox", { name: "Lọc theo thể loại" }), {
      target: { value: "hanh-dong" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Xong" }));

    await waitFor(() => {
      expect(screen.getByText("Bạn đang thu hẹp theo Hành động.")).toBeTruthy();
      expect(screen.getByText("Lọc (1)")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "Sắp xếp" }));
    fireEvent.click(screen.getByRole("button", { name: "Năm mới nhất Chọn" }));

    await waitFor(() => {
      expect(screen.getByText("Sắp xếp: Năm mới nhất")).toBeTruthy();
    });
  });
});
