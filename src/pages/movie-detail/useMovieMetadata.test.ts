// @vitest-environment jsdom

import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useMovieMetadata } from "./useMovieMetadata";

const getMoviePeople = vi.hoisted(() => vi.fn());

vi.mock("../../services/phimapi/detail", () => ({ getMoviePeople }));

afterEach(() => vi.clearAllMocks());

describe("useMovieMetadata", () => {
  it("loads optional people for a movie slug without requesting removed keyword metadata", async () => {
    getMoviePeople.mockResolvedValue([{ name: "Actor One", profileUrl: "https://img.test/actor.jpg" }]);

    const { result } = renderHook(() => useMovieMetadata("movie-1"));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.people[0]?.name).toBe("Actor One");
    expect(getMoviePeople).toHaveBeenCalledWith("movie-1");
  });

  it("keeps the detail page usable when optional metadata fails", async () => {
    getMoviePeople.mockRejectedValue(new Error("offline"));

    const { result } = renderHook(() => useMovieMetadata("movie-1"));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.people).toEqual([]);
  });
});
