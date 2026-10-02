import { describe, expect, it } from "vitest";
import { parsePhimApiDetail, parsePhimApiImages, parsePhimApiKeywords, parsePhimApiList, parsePhimApiPeople } from "./parsers";

const expectedMovie = {
  _id: "movie-id",
  type: "hoathinh",
  status: "completed",
  total_episodes: 10,
  alternative_names: ["Alternate"],
  trailer_url: "https://www.youtube.com/watch?v=abc",
  view: 0,
  chieurap: false,
  tmdb: { id: "123", vote_average: 0, vote_count: 0 },
};

const liveMovie = {
  _id: "movie-id",
  slug: "movie-slug",
  name: "Movie name",
  type: "hoathinh",
  status: "completed",
  episode_total: "10",
  alternative_names: ["Alternate"],
  trailer_url: "https://www.youtube.com/watch?v=abc",
  view: "0",
  chieurap: false,
  tmdb: { id: "123", vote_average: 0, vote_count: 0 },
};

describe("PhimAPI payload parsers", () => {
  it("normalizes live list metadata without discarding zero-valued scores", () => {
    const result = parsePhimApiList({ data: { items: [liveMovie] } }, 1);

    expect(result.items?.[0]).toMatchObject(expectedMovie);
  });

  it("normalizes v1 detail metadata and preserves episode filenames", () => {
    const detail = parsePhimApiDetail({
      data: {
        item: {
          ...liveMovie,
          episodes: [{ server_name: "Server", items: [{ name: "Episode", slug: "episode-1", filename: "Episode filename" }] }],
        },
      },
    });

    expect(detail.movie).toMatchObject(expectedMovie);
    expect(detail.episodes[0].items?.[0].filename).toBe("Episode filename");
  });

  it("normalizes legacy top-level movie and episodes payloads", () => {
    const detail = parsePhimApiDetail({
      movie: liveMovie,
      episodes: [{ server_name: "Server", server_data: [{ name: "Episode", slug: "episode-1", filename: "Episode filename" }] }],
    });

    expect(detail.movie).toMatchObject(expectedMovie);
    expect(detail.episodes[0].items?.[0].filename).toBe("Episode filename");
  });

  it("normalizes people, keywords, and images using response-provided size bases", () => {
    expect(parsePhimApiPeople({ data: {
      profile_sizes: { w185: "https://image.tmdb.org/t/p/w185" },
      peoples: [{ id: 121661, name: "Dave Filoni", known_for_department: "Writing", profile_path: "/profile.jpg" }],
    } })[0]).toMatchObject({
      name: "Dave Filoni", tmdbId: 121661, department: "Writing", profileUrl: "https://image.tmdb.org/t/p/w185/profile.jpg",
    });
    expect(parsePhimApiKeywords({ data: { keywords: [{ name: "crime boss", name_vn: "crime boss" }] } })[0])
      .toEqual({ name: "crime boss", nameVn: "crime boss" });
    expect(parsePhimApiImages({ data: {
      image_sizes: { backdrop: { w1280: "https://image.tmdb.org/t/p/w1280" } },
      images: [{ type: "backdrop", file_path: "/backdrop.jpg" }],
    } })[0]).toMatchObject({ type: "backdrop", url: "https://image.tmdb.org/t/p/w1280/backdrop.jpg" });
  });
});
