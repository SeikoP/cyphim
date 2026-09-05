// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { MovieMetadataSections } from "./MovieMetadataSections";

describe("MovieMetadataSections", () => {
  it("renders API people, keyword labels, and a safe trailer action", () => {
    render(
      <MemoryRouter>
        <MovieMetadataSections
          people={[{ name: "Actor One", profileUrl: "https://img.test/actor.jpg", character: "Hero" }]}
          keywords={[{ name: "Action", nameVn: "Hành động" }]}
          actorFallback={[]}
          keywordFallback={[]}
          trailerUrl="https://www.youtube.com/watch?v=abc"
          actorHref={(name) => `/dien-vien/${name}`}
          keywordHref={(name) => `/tu-khoa/${name}`}
        />
      </MemoryRouter>
    );

    expect(screen.getByText("Actor One")).toBeTruthy();
    expect(screen.getByText("Hero")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Hành động" }).getAttribute("href")).toBe("/tu-khoa/Action");
    expect(screen.getByRole("button", { name: "Xem trailer" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Actor One" }).getAttribute("src")).toBe("https://img.test/actor.jpg");
  });

  it("does not render unsafe trailer URLs", () => {
    render(
      <MemoryRouter>
        <MovieMetadataSections people={[]} keywords={[]} actorFallback={[]} keywordFallback={[]} trailerUrl="javascript:alert(1)" />
      </MemoryRouter>
    );

    expect(screen.queryByRole("button", { name: "Xem trailer" })).toBeNull();
  });

  it("uses detail fallbacks when the optional API arrays are empty", () => {
    render(
      <MemoryRouter>
        <MovieMetadataSections people={[]} keywords={[]} actorFallback={["Legacy Actor"]} keywordFallback={["Legacy Keyword"]} />
      </MemoryRouter>
    );

    expect(screen.getByText("Legacy Actor")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Legacy Keyword" })).toBeTruthy();
  });
});
