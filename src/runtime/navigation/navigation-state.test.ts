// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from "vitest";
import {
  readNavigationEntryState,
  readNavigationScroll,
  writeNavigationEntryState,
  writeNavigationScroll,
} from "./navigation-state";

describe("navigation entry state", () => {
  beforeEach(() => sessionStorage.clear());

  it("keeps state and scroll isolated for repeated routes in browser history", () => {
    writeNavigationEntryState("entry-a", "discovery", { filter: "phim-bo" });
    writeNavigationScroll("entry-a", 840);
    writeNavigationEntryState("entry-b", "discovery", { filter: "phim-le" });
    writeNavigationScroll("entry-b", 120);

    expect(readNavigationEntryState("entry-a", "discovery")).toEqual({ filter: "phim-bo" });
    expect(readNavigationScroll("entry-a")).toBe(840);
    expect(readNavigationEntryState("entry-b", "discovery")).toEqual({ filter: "phim-le" });
    expect(readNavigationScroll("entry-b")).toBe(120);
  });
});
