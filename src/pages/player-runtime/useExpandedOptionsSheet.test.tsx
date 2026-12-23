// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { expect, it } from "vitest";
import { useExpandedOptionsSheet } from "./useExpandedOptionsSheet";

it("closes the episode list after switching episode in an expanded player", () => {
  const { result, rerender } = renderHook(({ episode }) => useExpandedOptionsSheet("theater", episode), {
    initialProps: { episode: "tap-1" },
  });
  act(() => result.current.toggle());
  expect(result.current.isOpen).toBe(true);

  rerender({ episode: "tap-2" });
  expect(result.current.isOpen).toBe(false);
});
