import { describe, expect, it } from "vitest";
import { formatDuration, formatSignedSeconds } from "./time";

describe("playback time formatting", () => {
  it("formats player durations", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(65.8)).toBe("1:05");
    expect(formatDuration(3661)).toBe("1:01:01");
  });

  it("formats signed seek deltas", () => {
    expect(formatSignedSeconds(0.2)).toBe("0s");
    expect(formatSignedSeconds(9.6)).toBe("+10s");
    expect(formatSignedSeconds(-10.2)).toBe("-10s");
  });
});
