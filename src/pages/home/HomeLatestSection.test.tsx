// @vitest-environment jsdom

import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { HomeLatestSection } from "./HomeLatestSection";

const getHomeLatestMovies = vi.hoisted(() => vi.fn());
vi.mock("../../services/phimapi/catalog", () => ({ getHomeLatestMovies }));
vi.mock("../../components/MovieCard", () => ({ MovieCard: ({ movie }: { movie: { name: string } }) => <div>{movie.name}</div> }));

afterEach(() => vi.clearAllMocks());

describe("HomeLatestSection", () => {
  it("limits the latest movies to the requested preview size", async () => {
    getHomeLatestMovies.mockResolvedValue([{ slug: "one", name: "One" }, { slug: "two", name: "Two" }]);
    render(<MemoryRouter><HomeLatestSection limit={1} /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText("One")).toBeTruthy());
    expect(screen.queryByText("Two")).toBeNull();
  });

  it("shows an inline error without taking down the home page", async () => {
    getHomeLatestMovies.mockRejectedValue(new Error("offline"));
    render(<MemoryRouter><HomeLatestSection limit={4} /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText("Không thể tải phim mới cập nhật.")).toBeTruthy());
  });
});
