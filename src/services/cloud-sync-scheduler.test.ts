import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { syncCloudLibrarySpy, getCachedCloudUserIdSpy } = vi.hoisted(() => ({
  syncCloudLibrarySpy: vi.fn(async () => {}),
  getCachedCloudUserIdSpy: vi.fn(() => "user-1"),
}));

vi.mock("./cloud", () => ({
  syncCloudLibrary: syncCloudLibrarySpy,
}));

vi.mock("./cloud-session", () => ({
  getCachedCloudUserId: getCachedCloudUserIdSpy,
}));

vi.mock("../runtime/recovery/operation-recovery", () => ({
  registerOperationFailure: vi.fn(),
}));

import {
  resetCloudLibrarySyncSchedulerForTests,
  scheduleCloudLibrarySync,
  startCloudLibraryFallbackSync,
  stopCloudLibraryFallbackSync,
  syncCloudLibraryNow,
  syncCloudLibraryWhenStale,
} from "./cloud-sync-scheduler";

describe("cloud sync scheduler", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    syncCloudLibrarySpy.mockClear();
    getCachedCloudUserIdSpy.mockReset();
    getCachedCloudUserIdSpy.mockReturnValue("user-1");
    resetCloudLibrarySyncSchedulerForTests();
  });

  afterEach(() => {
    resetCloudLibrarySyncSchedulerForTests();
    vi.useRealTimers();
  });

  it("coalesces overlapping immediate sync requests", async () => {
    let resolveSync!: () => void;
    syncCloudLibrarySpy.mockImplementationOnce(() => new Promise<void>((resolve) => {
      resolveSync = resolve;
    }));

    const first = syncCloudLibraryNow({ includeUserSettings: false, userId: "user-1" });
    const second = syncCloudLibraryNow({ includeUserSettings: true, userId: "user-1" });

    expect(syncCloudLibrarySpy).toHaveBeenCalledTimes(1);
    expect(syncCloudLibrarySpy).toHaveBeenCalledWith({
      includeUserSettings: false,
      userId: "user-1",
    });

    resolveSync();
    await Promise.all([first, second]);
  });

  it("skips stale sync inside the focus cooldown", async () => {
    await syncCloudLibraryNow({ userId: "user-1" });
    syncCloudLibrarySpy.mockClear();

    await syncCloudLibraryWhenStale({ userId: "user-1" });

    expect(syncCloudLibrarySpy).not.toHaveBeenCalled();
  });

  it("runs fallback sync on the five minute interval", async () => {
    startCloudLibraryFallbackSync({ userId: "user-1" });

    await vi.advanceTimersByTimeAsync(5 * 60 * 1000 - 1);
    expect(syncCloudLibrarySpy).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(syncCloudLibrarySpy).toHaveBeenCalledTimes(1);
    expect(syncCloudLibrarySpy).toHaveBeenCalledWith({
      includeUserSettings: false,
      userId: "user-1",
    });

    stopCloudLibraryFallbackSync();
  });

  it("debounces scheduled sync requests", async () => {
    scheduleCloudLibrarySync({ includeUserSettings: false, userId: "user-1", delayMs: 1000 });
    scheduleCloudLibrarySync({ includeUserSettings: true, userId: "user-1", delayMs: 1000 });

    await vi.advanceTimersByTimeAsync(999);
    expect(syncCloudLibrarySpy).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(syncCloudLibrarySpy).toHaveBeenCalledTimes(1);
    expect(syncCloudLibrarySpy).toHaveBeenCalledWith({
      includeUserSettings: true,
      userId: "user-1",
    });
  });
});
