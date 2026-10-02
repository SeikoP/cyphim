// @vitest-environment jsdom

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { UI_CLASSNAMES } from "../../lib/ui-config";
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
  it("renders API people and a compact safe trailer action", () => {
    render(
      <MemoryRouter>
        <MovieMetadataSections
          people={[{ name: "Actor One", profileUrl: "https://img.test/actor.jpg", character: "Hero" }]}
          actorFallback={[]}
          trailerUrl="https://www.youtube.com/watch?v=abc"
          actorHref={(person) => `/dien-vien/${person.name}`}
        />
      </MemoryRouter>
    );

    expect(screen.getByText("Actor One")).toBeTruthy();
    expect(screen.getByText("Hero")).toBeTruthy();
    expect(screen.queryByText("Khám phá theo từ khóa")).toBeNull();
    const trailerButton = screen.getByRole("button", { name: "Xem trailer" });
    expect(trailerButton.className).toBe(UI_CLASSNAMES.compactGhostButton);
    expect(trailerButton.className).toContain("min-h-8");
    expect(trailerButton.className).toContain("min-w-0");
    expect(trailerButton.className).toContain("px-2");
    expect(trailerButton.className).toContain("py-0.5");
    expect(trailerButton.className).toContain("text-[10px]");
    expect(screen.getByRole("img", { name: "Actor One" }).getAttribute("src")).toBe("https://img.test/actor.jpg");
  });

  it("opens a YouTube trailer in an in-app overlay and closes it", () => {
    render(
      <MemoryRouter>
        <MovieMetadataSections people={[]} actorFallback={[]} trailerUrl="https://www.youtube.com/watch?v=abc" />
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

  it("keeps trailer failures inside the app", async () => {
    render(
      <MemoryRouter>
        <MovieMetadataSections people={[]} actorFallback={[]} trailerUrl="https://www.youtube.com/watch?v=abc" />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: "Xem trailer" }));
    await waitFor(() => expect(playerOptions).toBeTruthy());
    act(() => playerOptions?.events?.onError?.({ data: 150 }));

    await waitFor(() => expect(screen.getByText("Trailer bị giới hạn khu vực hoặc không cho phép nhúng.")).toBeTruthy());
    expect(screen.queryByRole("link", { name: "Mở trên YouTube" })).toBeNull();
  });

  it("does not render unsafe trailer URLs", () => {
    render(
      <MemoryRouter>
        <MovieMetadataSections people={[]} actorFallback={[]} trailerUrl="javascript:alert(1)" />
      </MemoryRouter>
    );

    expect(screen.queryByRole("button", { name: "Xem trailer" })).toBeNull();
  });

  it("does not open non-embeddable trailers outside the app", () => {
    render(
      <MemoryRouter>
        <MovieMetadataSections people={[]} actorFallback={[]} trailerUrl="https://example.com/trailer" />
      </MemoryRouter>
    );

    expect(screen.queryByRole("button", { name: "Xem trailer" })).toBeNull();
  });

  it("uses detail fallbacks when the optional API arrays are empty", () => {
    render(
      <MemoryRouter>
        <MovieMetadataSections people={[]} actorFallback={["Legacy Actor"]} />
      </MemoryRouter>
    );

    expect(screen.getByText("Legacy Actor")).toBeTruthy();
    expect(screen.queryByText("Khám phá theo từ khóa")).toBeNull();
  });
});
