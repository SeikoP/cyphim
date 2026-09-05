// @vitest-environment jsdom

import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useReleaseYears } from "./useReleaseYears";

const getReleaseYears = vi.hoisted(() => vi.fn());
vi.mock("../../services/phimapi/catalog", () => ({ getReleaseYears }));

afterEach(() => vi.clearAllMocks());

describe("useReleaseYears", () => {
  it("uses provider years when available", async () => {
    getReleaseYears.mockResolvedValue([2026, 2024]);
    const { result } = renderHook(() => useReleaseYears());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.years).toEqual([2026, 2024]);
  });

  it("falls back to current year through 2000 when the provider fails", async () => {
    getReleaseYears.mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useReleaseYears());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.years[result.current.years.length - 1]).toBe(2000);
    expect(result.current.years[0]).toBe(new Date().getFullYear());
  });
});
