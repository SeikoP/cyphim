// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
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
    const trailerButton = screen.getByRole("button", { name: "Xem trailer" });
    expect(trailerButton.className).toContain("min-h-9");
    expect(trailerButton.className).toContain("min-w-0");
    expect(trailerButton.className).toContain("px-3");
    expect(trailerButton.className).toContain("py-1");
    expect(screen.getByRole("img", { name: "Actor One" }).getAttribute("src")).toBe("https://img.test/actor.jpg");
  });

  it("opens a YouTube trailer in an in-app overlay and closes it", () => {
    render(
      <MemoryRouter>
        <MovieMetadataSections people={[]} keywords={[]} actorFallback={[]} keywordFallback={[]} trailerUrl="https://www.youtube.com/watch?v=abc" />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: "Xem trailer" }));

    expect(screen.getByRole("dialog", { name: "Trailer" })).toBeTruthy();
    expect(screen.getByTitle("Trailer").getAttribute("src")).toBe(
      "https://www.youtube-nocookie.com/embed/abc?autoplay=1&rel=0"
    );

    fireEvent.click(screen.getByRole("button", { name: "Đóng trailer" }));
    expect(screen.queryByRole("dialog", { name: "Trailer" })).toBeNull();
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
