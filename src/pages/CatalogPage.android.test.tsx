// @vitest-environment jsdom

import { MemoryRouter, Route, Routes } from "react-router-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CatalogPage } from "./CatalogPage";

const navigateSpy = vi.hoisted(() => vi.fn());
const apiMock = vi.hoisted(() => ({
  getCatalogMovies: vi.fn(),
  searchMovies: vi.fn(),
}));
const runtimeState = vi.hoisted(() => ({
  uiProfile: "android-compact",
}));

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return {
    ...actual,
    useNavigate: () => navigateSpy,
  };
});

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
      uiProfile: runtimeState.uiProfile,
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
  getPosterUrl: (movie: { poster_url?: string; thumb_url?: string }) => movie.poster_url || movie.thumb_url || "",
  getCatalogMovies: (...args: unknown[]) => apiMock.getCatalogMovies(...args),
  getTaxonomyOptions: vi.fn().mockResolvedValue({
    categories: [{ slug: "hanh-dong", name: "Hành động" }],
    countries: [{ slug: "han-quoc", name: "Hàn Quốc" }],
  }),
  searchMovies: apiMock.searchMovies,
}));

vi.mock("../services/text", () => ({
  formatEpisodeLabel: (value: string) => value,
}));

describe("CatalogPage android flow", () => {
  beforeEach(() => {
    navigateSpy.mockReset();
    runtimeState.uiProfile = "android-compact";
    window.sessionStorage.clear();
    apiMock.getCatalogMovies.mockReset();
    apiMock.getCatalogMovies.mockResolvedValue({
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
    });
    apiMock.searchMovies.mockReset();
  });

  it("keeps the Android discovery surface search-first without visible filter tags", async () => {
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
    expect(screen.getByText("Phim trong lượt duyệt")).toBeTruthy();
    expect(document.querySelector(".cp-android-discovery-poster-grid")).toBeTruthy();
    expect(document.querySelector(".cp-android-discovery-result-list")).toBeNull();
    expect(screen.queryByRole("button", { name: "Lọc" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Loại:/i })).toBeNull();
    expect(screen.queryByRole("button", { name: "Sắp xếp" })).toBeNull();
    expect(screen.queryByText("Phiên khám phá hiện tại")).toBeNull();
    expect(screen.queryByLabelText("Thể loại nổi bật")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Bộ lọc" }));
    expect(screen.getByText("Bộ lọc lượt duyệt")).toBeTruthy();
    expect(screen.getByText("Loại phim")).toBeTruthy();
    expect(screen.getByText("Sắp xếp")).toBeTruthy();
    expect(screen.getByText("Năm")).toBeTruthy();
    expect(screen.getByText("Thể loại")).toBeTruthy();
    expect(screen.getByText("Quốc gia")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Xong" }));
    await waitFor(() => {
      expect(screen.queryByText("Bộ lọc lượt duyệt")).toBeNull();
    });
  });

  it("searches within Android discovery without navigating to SearchPage", async () => {
    apiMock.searchMovies.mockResolvedValue([
      {
        slug: "hero-match",
        _id: "2",
        name: "Hero Match",
        origin_name: "Hero Match",
        poster_url: "poster.jpg",
        year: 2024,
        total_episodes: 16,
        current_episode: "Tập 8",
        category: [{ slug: "hanh-dong", name: "Hành động" }],
        country: [{ slug: "han-quoc", name: "Hàn Quốc" }],
      },
      {
        slug: "hero-wrong-country",
        _id: "3",
        name: "Hero Wrong Country",
        origin_name: "Hero Wrong Country",
        poster_url: "poster.jpg",
        year: 2024,
        total_episodes: 16,
        category: [{ slug: "hanh-dong", name: "Hành động" }],
        country: [{ slug: "nhat-ban", name: "Nhật Bản" }],
      },
    ]);

    render(
      <MemoryRouter initialEntries={["/danh-sach/phim-bo?year=2024&category=hanh-dong&country=han-quoc"]}>
        <Routes>
          <Route path="/danh-sach/:slug" element={<CatalogPage />} />
          <Route path="/tim-kiem" element={<div>Search route</div>} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getAllByText("Movie One").length).toBeGreaterThan(0);
    });

    fireEvent.change(screen.getByRole("textbox", { name: "Từ khóa tìm kiếm" }), {
      target: { value: "Hero" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Tìm kiếm" }));

    await waitFor(() => {
      expect(screen.getByText("Hero Match")).toBeTruthy();
    });
    expect(screen.getByText("Hero Wrong Country")).toBeTruthy();
    expect(apiMock.searchMovies).toHaveBeenCalledWith("Hero");
    expect(navigateSpy).not.toHaveBeenCalledWith(expect.stringContaining("/tim-kiem"));
    expect(window.location.pathname).not.toBe("/tim-kiem");
  });

  it("falls back to thumb_url when an Android discovery poster fails to load", async () => {
    apiMock.getCatalogMovies.mockResolvedValue({
      items: [
        {
          slug: "broken-poster",
          _id: "4",
          name: "Broken Poster",
          origin_name: "Broken Poster",
          poster_url: "https://cdn.example/broken.jpg",
          thumb_url: "https://cdn.example/thumb.jpg",
          current_episode: "Tập 1",
        },
      ],
      pagination: { totalPages: 1 },
    });

    render(
      <MemoryRouter initialEntries={["/danh-sach/phim-moi-cap-nhat"]}>
        <Routes>
          <Route path="/danh-sach/:slug" element={<CatalogPage />} />
        </Routes>
      </MemoryRouter>
    );

    const image = await screen.findByAltText("Broken Poster") as HTMLImageElement;
    expect(image.src).toBe("https://cdn.example/broken.jpg");

    fireEvent.error(image);

    expect(image.src).toBe("https://cdn.example/thumb.jpg");
  });

  it("falls back to thumb_url when a desktop discovery poster fails to load", async () => {
    runtimeState.uiProfile = "default";
    apiMock.getCatalogMovies.mockResolvedValue({
      items: [
        {
          slug: "desktop-broken-poster",
          _id: "5",
          name: "Desktop Broken Poster",
          origin_name: "Desktop Broken Poster",
          poster_url: "https://cdn.example/desktop-broken.jpg",
          thumb_url: "https://cdn.example/desktop-thumb.jpg",
          current_episode: "Full",
        },
      ],
      pagination: { totalPages: 1 },
    });

    render(
      <MemoryRouter initialEntries={["/danh-sach/phim-moi-cap-nhat"]}>
        <Routes>
          <Route path="/danh-sach/:slug" element={<CatalogPage />} />
        </Routes>
      </MemoryRouter>
    );

    await screen.findByText("Kho phim của lượt duyệt này");
    const image = document.querySelector(".cp-catalog-film__poster") as HTMLImageElement;
    expect(image).toBeTruthy();
    expect(image.src).toBe("https://cdn.example/desktop-broken.jpg");

    fireEvent.error(image);

    expect(image.src).toBe("https://cdn.example/desktop-thumb.jpg");
  });
});
