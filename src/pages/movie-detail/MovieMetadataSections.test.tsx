// @vitest-environment jsdom

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { MovieMetadataSections } from "./MovieMetadataSections";

const loadYouTubePlayerApi = vi.hoisted(() => vi.fn());
vi.mock("../../services/youtube-player", () => ({ loadYouTubePlayerApi }));

type PlayerOptions = { events?: { onError?: (event: { data: number }) => void } };
let playerOptions: PlayerOptions | undefined;
class MockYouTubePlayer {
  constructor(_iframe: HTMLIFrameElement, options: PlayerOptions) {
    playerOptions = options;
  }

  destroy() {}
}

beforeEach(() => {
  playerOptions = undefined;
  loadYouTubePlayerApi.mockResolvedValue({ Player: MockYouTubePlayer });
});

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
    const embedUrl = new URL(screen.getByTitle("Trailer").getAttribute("src") || "");
    expect(embedUrl.origin + embedUrl.pathname).toBe("https://www.youtube-nocookie.com/embed/abc");
    expect(embedUrl.searchParams.get("autoplay")).toBe("1");
    expect(embedUrl.searchParams.get("cc_load_policy")).toBe("1");
    expect(embedUrl.searchParams.get("cc_lang_pref")).toBe("vi");
    expect(embedUrl.searchParams.get("hl")).toBe("vi");

    fireEvent.click(screen.getByRole("button", { name: "Đóng trailer" }));
    expect(screen.queryByRole("dialog", { name: "Trailer" })).toBeNull();
  });

  it("shows a YouTube fallback when the embedded player fails", async () => {
    render(
      <MemoryRouter>
        <MovieMetadataSections people={[]} keywords={[]} actorFallback={[]} keywordFallback={[]} trailerUrl="https://www.youtube.com/watch?v=abc" />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: "Xem trailer" }));
    await waitFor(() => expect(playerOptions).toBeTruthy());
    playerOptions?.events?.onError?.({ data: 150 });

    await waitFor(() => expect(screen.getByText("Trailer bị giới hạn khu vực hoặc không cho phép nhúng.")).toBeTruthy());
    expect(screen.getByRole("link", { name: "Mở trên YouTube" }).getAttribute("href")).toBe("https://www.youtube.com/watch?v=abc");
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
