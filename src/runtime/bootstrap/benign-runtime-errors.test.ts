import { describe, expect, it } from "vitest";
import { isBenignRuntimeError } from "./benign-runtime-errors";

describe("isBenignRuntimeError", () => {
  it("ignores ResizeObserver, aborted media and network noise", () => {
    expect(isBenignRuntimeError(undefined, "ResizeObserver loop completed with undelivered notifications.")).toBe(true);
    expect(isBenignRuntimeError(new DOMException("The play() request was interrupted", "AbortError"))).toBe(true);
    expect(isBenignRuntimeError(new TypeError("Failed to fetch"))).toBe(true);
    expect(isBenignRuntimeError("Script error.")).toBe(true);
  });

  it("keeps real runtime errors visible", () => {
    expect(isBenignRuntimeError(new TypeError("Cannot read properties of undefined (reading 'x')"))).toBe(false);
    expect(isBenignRuntimeError(undefined, "")).toBe(false);
  });
});
