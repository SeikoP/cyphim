// @vitest-environment jsdom

import { MemoryRouter } from "react-router-dom";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HistoryPage } from "./HistoryPage";
import type { ContinueWatchingItem } from "../services/library";

const state = vi.hoisted(() => ({
  user: { id: "user-1" } as { id: string } | null,
  items: [] as ContinueWatchingItem[],
  syncStatus: {
    phase: "synced" as "idle" | "pending" | "syncing" | "synced" | "enriching" | "error",
    lastSuccessfulSyncAt: new Date("2026-04-28T11:00:00.000Z").getTime() as number | null,
    lastAttemptAt: new Date("2026-04-28T11:00:00.000Z").getTime() as number | null,
    lastError: null as string | null,
    pendingCount: 0,
    enrichingKeys: [] as string[],
    cloudUserId: "user-1" as string | null,
    cloudEnabled: true,
  },
  recovery: [] as Array<{ operation: "cloud-sync"; failures: number; lastError: string | null; lastFailureAt: number | null; lastRecoveredAt: number | null }>,
  runtime: {
    config: {
      uiProfile: "desktop",
      cloudEnabled: true,
    },
  },
}));

vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => ({
    user: state.user,
  }),
}));

vi.mock("../runtime/recovery/operation-recovery", () => ({
  useOperationRecoveryStatus: () => state.recovery,
}));

vi.mock("../runtime/content/episode-tracker", () => ({
  useEpisodeTrackerSnapshot: vi.fn(),
  getEpisodeTrackerEntry: vi.fn(() => null),
}));

vi.mock("../runtime/status/runtime-status", () => ({
  useRuntimeStatus: () => state.runtime,
}));

vi.mock("../services/watch-history-sync-status", () => ({
  useWatchHistorySyncStatus: () => state.syncStatus,
}));

vi.mock("../services/api", () => ({
  decodeUnicode: (value: string) => value,
  getMovieDetail: vi.fn(),
  getPosterUrl: () => "poster.jpg",
}));

vi.mock("../services/cloud", () => ({
  cloudRemoveWatchHistory: vi.fn(),
}));

vi.mock("../services/cloud-sync-scheduler", () => ({
  syncCloudLibraryWhenStale: vi.fn(() => new Promise(() => {})),
}));

vi.mock("../services/text", () => ({
  decodeUnicode: (value: string) => value,
  formatEpisodeLabel: (value: string) => value,
}));

vi.mock("../services/library", () => ({
  getContinueWatching: () => state.items,
  onLibraryUpdated: () => () => {},
  removeContinueWatching: vi.fn(),
}));

describe("HistoryPage sync badges", () => {
  beforeEach(() => {
    state.user = { id: "user-1" };
    state.items = [
      {
        movieSlug: "nguoi-phan-xu",
        movieName: "Người Phán Xử",
        posterUrl: "poster.jpg",
        episodeName: "Tập 1",
        currentTime: 120,
        resumeTime: 120,
        duration: 1200,
        updatedAt: 2000,
      },
      {
        movieSlug: "dao-hai-tac",
        movieName: "Đảo Hải Tặc",
        posterUrl: "poster.jpg",
        episodeName: "Tập 1159",
        currentTime: 60,
        resumeTime: 60,
        duration: 1400,
        updatedAt: 1000,
      },
    ];
    state.syncStatus = {
      phase: "synced",
      lastSuccessfulSyncAt: new Date("2026-04-28T11:00:00.000Z").getTime(),
      lastAttemptAt: new Date("2026-04-28T11:00:00.000Z").getTime(),
      lastError: null,
      pendingCount: 0,
      enrichingKeys: [],
      cloudUserId: "user-1",
      cloudEnabled: true,
    };
    state.recovery = [];
    state.runtime = {
      config: {
        uiProfile: "desktop",
        cloudEnabled: true,
      },
    };
  });

  it("shows synced state in the hero after a successful sync", () => {
    render(
      <MemoryRouter>
        <HistoryPage />
      </MemoryRouter>
    );

    expect(screen.getByText("Đã đồng bộ")).toBeTruthy();
  });

  it("hides enrich badges while background metadata enrichment is running", () => {
    state.syncStatus = {
      phase: "enriching",
      lastSuccessfulSyncAt: new Date("2026-04-28T11:00:00.000Z").getTime(),
      lastAttemptAt: new Date("2026-04-28T11:00:00.000Z").getTime(),
      lastError: null,
      pendingCount: 0,
      enrichingKeys: ["nguoi-phan-xu__Tập 1"],
      cloudUserId: "user-1",
      cloudEnabled: true,
    };

    render(
      <MemoryRouter>
        <HistoryPage />
      </MemoryRouter>
    );

    expect(screen.queryByText("Đang làm giàu dữ liệu")).toBeNull();
    expect(screen.getByText("Đã đồng bộ")).toBeTruthy();
  });

  it("shows a neutral synced state for healthy Android users", () => {
    state.runtime = {
      config: {
        uiProfile: "android-compact",
        cloudEnabled: true,
      },
    };

    render(
      <MemoryRouter>
        <HistoryPage />
      </MemoryRouter>
    );

    expect(screen.getByText("Đã đồng bộ")).toBeTruthy();
  });

  it("shows device-only badge for guests", () => {
    state.user = null;

    render(
      <MemoryRouter>
        <HistoryPage />
      </MemoryRouter>
    );

    expect(screen.getByText("Chỉ lưu trên thiết bị này")).toBeTruthy();
  });

  it("shows pending watch-history DB writes", () => {
    state.syncStatus = {
      phase: "pending",
      lastSuccessfulSyncAt: null,
      lastAttemptAt: new Date("2026-04-28T11:00:00.000Z").getTime(),
      lastError: null,
      pendingCount: 2,
      enrichingKeys: [],
      cloudUserId: "user-1",
      cloudEnabled: true,
    };

    render(
      <MemoryRouter>
        <HistoryPage />
      </MemoryRouter>
    );

    expect(screen.getByText("2 mục chờ ghi DB")).toBeTruthy();
  });

  it("keeps the synced badge stable for transient pending writes after a successful sync", () => {
    state.syncStatus = {
      phase: "pending",
      lastSuccessfulSyncAt: new Date("2026-04-28T11:00:00.000Z").getTime(),
      lastAttemptAt: new Date("2026-04-28T11:00:10.000Z").getTime(),
      lastError: null,
      pendingCount: 1,
      enrichingKeys: [],
      cloudUserId: "user-1",
      cloudEnabled: true,
    };

    render(
      <MemoryRouter>
        <HistoryPage />
      </MemoryRouter>
    );

    expect(screen.getByText("Đã đồng bộ")).toBeTruthy();
    expect(screen.queryByText("1 mục chờ ghi DB")).toBeNull();
  });

  it("shows the last watch-history sync error", () => {
    state.syncStatus = {
      phase: "error",
      lastSuccessfulSyncAt: null,
      lastAttemptAt: new Date("2026-04-28T11:00:00.000Z").getTime(),
      lastError: "new row violates row-level security policy",
      pendingCount: 1,
      enrichingKeys: [],
      cloudUserId: "user-1",
      cloudEnabled: true,
    };

    render(
      <MemoryRouter>
        <HistoryPage />
      </MemoryRouter>
    );

    expect(screen.getByText("Lỗi đồng bộ lịch sử")).toBeTruthy();
    expect(screen.getByText("new row violates row-level security policy")).toBeTruthy();
  });
});
