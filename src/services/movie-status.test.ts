import { describe, expect, it } from "vitest";
import { getMovieStatusMeta, isCompletedEpisodeStatus } from "./movie-status";

describe("movie status", () => {
  it("detects common completed labels", () => {
    expect(isCompletedEpisodeStatus("Hoàn thành")).toBe(true);
    expect(isCompletedEpisodeStatus("Hoàn tất")).toBe(true);
    expect(isCompletedEpisodeStatus("Full")).toBe(true);
    expect(isCompletedEpisodeStatus("End")).toBe(true);
    expect(isCompletedEpisodeStatus("Ended")).toBe(true);
  });

  it("keeps ongoing labels out of the completed state", () => {
    expect(isCompletedEpisodeStatus("Tập 12")).toBe(false);
    expect(isCompletedEpisodeStatus("Tập 12 Vietsub")).toBe(false);
  });

  it("surfaces completed metadata consistently", () => {
    expect(getMovieStatusMeta("Hoàn thành", 24)).toEqual({
      statusLabel: "Hoàn tất",
      totalEpisodesLabel: "24 tập",
      isCompleted: true,
    });
  });
});
