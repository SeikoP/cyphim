// @vitest-environment jsdom

import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useMovieMetadata } from "./useMovieMetadata";

const getMoviePeople = vi.hoisted(() => vi.fn());
const getMovieKeywords = vi.hoisted(() => vi.fn());

vi.mock("../../services/phimapi/detail", () => ({ getMoviePeople, getMovieKeywords }));

afterEach(() => vi.clearAllMocks());

describe("useMovieMetadata", () => {
  it("loads optional people and keywords for a movie slug", async () => {
    getMoviePeople.mockResolvedValue([{ name: "Actor One", profileUrl: "https://img.test/actor.jpg" }]);
    getMovieKeywords.mockResolvedValue([{ name: "Action", nameVn: "Hành động" }]);

    const { result } = renderHook(() => useMovieMetadata("movie-1"));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.people[0]?.name).toBe("Actor One");
    expect(result.current.keywords[0]?.nameVn).toBe("Hành động");
    expect(getMoviePeople).toHaveBeenCalledWith("movie-1");
    expect(getMovieKeywords).toHaveBeenCalledWith("movie-1");
  });

  it("keeps the detail page usable when optional metadata fails", async () => {
    getMoviePeople.mockRejectedValue(new Error("offline"));
    getMovieKeywords.mockRejectedValue(new Error("offline"));

    const { result } = renderHook(() => useMovieMetadata("movie-1"));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.people).toEqual([]);
    expect(result.current.keywords).toEqual([]);
  });
});
