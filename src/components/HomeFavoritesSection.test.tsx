// @vitest-environment jsdom

import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { HomeFavoritesSection } from "./HomeFavoritesSection";
import type { Movie } from "../types/movie";

const favorites: Movie[] = [
  {
    slug: "movie-one",
    name: "Movie One",
    poster_url: "https://img.example/movie-one.jpg",
    year: 2026,
    quality: "HD",
  },
  {
    slug: "movie-two",
    name: "Movie Two",
    poster_url: "https://img.example/movie-two.jpg",
    year: 2025,
    episode_current: "Tập 8",
  },
];

function renderSection(onRemoveFavorite = vi.fn()) {
  render(
    <MemoryRouter>
      <HomeFavoritesSection
        favorites={favorites}
        defaultCatalogHref="/danh-sach/phim-moi-cap-nhat"
        getMovieDisplayYear={(movie) => String(movie.year)}
        onRemoveFavorite={onRemoveFavorite}
      />
    </MemoryRouter>
  );
  return onRemoveFavorite;
}

describe("HomeFavoritesSection", () => {
  it("renders favorites as one poster rail with clear images and detail links", () => {
    renderSection();

    const rail = screen.getByRole("list", { name: "Phim yêu thích" });
    expect(rail.className).toContain("cp-home-favorite-rail");
    expect(within(rail).getAllByRole("listitem")).toHaveLength(2);

    const image = screen.getByRole("img", { name: "Movie One" });
    expect(image.getAttribute("src")).toBe("https://img.example/movie-one.jpg");
    expect(image.getAttribute("loading")).toBe("lazy");
    expect(screen.getByRole("link", { name: /Movie One/ }).getAttribute("href")).toBe("/phim/movie-one");
    expect(screen.getByText("2026 • HD")).toBeTruthy();
  });

  it("keeps remove favorite available outside the poster link", () => {
    const onRemoveFavorite = renderSection();

    fireEvent.click(screen.getByRole("button", { name: "Bỏ lưu Movie Two" }));

    expect(onRemoveFavorite).toHaveBeenCalledWith(favorites[1]);
  });

  it("preserves the existing empty-state action", () => {
    render(
      <MemoryRouter>
        <HomeFavoritesSection
          favorites={[]}
          defaultCatalogHref="/danh-sach/phim-moi-cap-nhat"
          getMovieDisplayYear={() => ""}
          onRemoveFavorite={vi.fn()}
        />
      </MemoryRouter>
    );

    expect(screen.getByText("Bạn chưa có phim yêu thích nào.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Khám phá phim ngay" }).getAttribute("href")).toBe(
      "/danh-sach/phim-moi-cap-nhat"
    );
  });
});
