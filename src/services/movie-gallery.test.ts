import { afterEach, describe, expect, it, vi } from "vitest";
import { getMovieGallery } from "./movie-gallery";
import { getMovieImages } from "./phimapi/detail";
import { requestTmdb } from "./tmdb-client";

vi.mock("./tmdb-client", () => ({ requestTmdb: vi.fn() }));
vi.mock("./phimapi/detail", () => ({ getMovieImages: vi.fn() }));

afterEach(() => vi.clearAllMocks());

const movie = (id: number) => ({
  slug: `movie-${id}`, name: "Gallery movie", poster_url: "https://poster/fallback.jpg",
  thumb_url: "https://thumb/fallback.jpg", tmdb: { id, type: "movie" as const },
});

describe("movie gallery fallback", () => {
  it("does not request PhimAPI when TMDB returns useful images", async () => {
    vi.mocked(requestTmdb).mockResolvedValue({ backdrops: [{ file_path: "/tmdb.jpg", width: 1280 }], posters: [] });

    const gallery = await getMovieGallery(movie(1001));

    expect(gallery.images[0].url).toContain("tmdb.jpg");
    expect(getMovieImages).not.toHaveBeenCalled();
  });

  it("uses PhimAPI images when TMDB rejects or has no images", async () => {
    vi.mocked(requestTmdb).mockRejectedValueOnce(new Error("offline"));
    vi.mocked(getMovieImages).mockResolvedValueOnce([{ type: "backdrop", url: "https://phimapi/backdrop.jpg" }]);
    const rejected = await getMovieGallery(movie(1002));
    expect(rejected.images[0].url).toBe("https://phimapi/backdrop.jpg");

    vi.mocked(requestTmdb).mockResolvedValueOnce({ backdrops: [], posters: [] });
    vi.mocked(getMovieImages).mockResolvedValueOnce([{ type: "poster", url: "https://phimapi/poster.jpg" }]);
    const empty = await getMovieGallery(movie(1003));
    expect(empty.images[0].url).toBe("https://phimapi/poster.jpg");
  });

  it("keeps poster and thumb as the final fallback", async () => {
    vi.mocked(requestTmdb).mockRejectedValueOnce(new Error("offline"));
    vi.mocked(getMovieImages).mockRejectedValueOnce(new Error("offline"));

    const gallery = await getMovieGallery(movie(1004));

    expect(gallery.images.map((image) => image.url)).toEqual([
      "https://thumb/fallback.jpg", "https://poster/fallback.jpg",
    ]);
  });
});
