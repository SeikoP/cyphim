import { describe, expect, it } from "vitest";
import { getContinueProgressPercent, getContinueResumeTime, isContinueCompleted, isContinueNearEnd, getContinueRemainingLabel } from "./continue-progress";

describe("continue progress helpers", () => {
  it("uses resumeTime when it is newer than currentTime", () => {
    const item = {
      currentTime: 120,
      resumeTime: 240,
      duration: 600,
    };

    expect(getContinueResumeTime(item)).toBe(240);
    expect(getContinueProgressPercent(item)).toBe(40);
  });

  it("does not report a misleading percent when duration is unknown", () => {
    expect(getContinueProgressPercent({
      currentTime: 780,
      resumeTime: 780,
      duration: 0,
    })).toBeNull();
  });

  it("detects near-end checkpoints using the resume position", () => {
    const item = {
      currentTime: 1170,
      resumeTime: 1190,
      duration: 1200,
    };

    expect(isContinueNearEnd(item)).toBe(true);
    expect(isContinueCompleted(item)).toBe(true);
    expect(getContinueProgressPercent(item)).toBe(100);
  });

  it("keeps completed episodes at 100 percent when duration is missing", () => {
    expect(getContinueProgressPercent({
      currentTime: 0,
      resumeTime: 0,
      duration: 0,
      completedAt: Date.parse("2026-05-03T08:00:00.000Z"),
    })).toBe(100);
  });
});

describe("getContinueRemainingLabel", () => {
  it("describes the time left, completion, and unknown durations", () => {
    expect(getContinueRemainingLabel({ currentTime: 120, duration: 1800 })).toBe("còn 28 phút");
    expect(getContinueRemainingLabel({ currentTime: 0, duration: 3900 })).toBe("còn 1 giờ 5 phút");
    expect(getContinueRemainingLabel({ currentTime: 0, duration: 7200 })).toBe("còn 2 giờ");
    expect(getContinueRemainingLabel({ currentTime: 1800, duration: 1800 })).toBe("đã xem xong");
    expect(getContinueRemainingLabel({ currentTime: 60, duration: 0 })).toBe("");
  });
});
