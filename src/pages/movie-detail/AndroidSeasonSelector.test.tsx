// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { AndroidSeasonSelector } from "./AndroidSeasonSelector";

describe("AndroidSeasonSelector", () => {
  it("renders season links for one TMDB TV series and marks the current season", () => {
    render(
      <MemoryRouter>
        <AndroidSeasonSelector
          currentSlug="show-season-2"
          seasons={[
            { slug: "show-season-1", name: "Show Mùa 1", tmdb: { id: 42, type: "tv", season: 1 } },
            { slug: "show-season-2", name: "Show Mùa 2", tmdb: { id: 42, type: "tv", season: 2 } },
          ]}
        />
      </MemoryRouter>
    );

    expect(screen.getByRole("region", { name: "Chọn mùa" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Show" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Mùa 1" }).getAttribute("href")).toBe("/phim/show-season-1");
    expect(screen.getByRole("link", { name: "Mùa 2" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByText("2 mùa")).toBeTruthy();
  });

  it("does not render a selector for a single season", () => {
    const { container } = render(
      <MemoryRouter>
        <AndroidSeasonSelector
          currentSlug="show-season-1"
          seasons={[{ slug: "show-season-1", name: "Show", tmdb: { id: 42, type: "tv", season: 1 } }]}
        />
      </MemoryRouter>
    );

    expect(container.innerHTML).toBe("");
  });
});
