// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HistoryPage } from "./HistoryPage";
import type { ContinueWatchingItem } from "../services/library";
import type { MovieDetail } from "../types/movie";

const state = vi.hoisted(() => ({
  user: { id: "user-1" } as { id: string } | null,
  items: [] as ContinueWatchingItem[],
  detail: null as MovieDetail | null,
}));

vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => ({
    user: state.user,
  }),
}));

vi.mock("../runtime/recovery/operation-recovery", () => ({
  useOperationRecoveryStatus: () => [],
}));

vi.mock("../runtime/content/episode-tracker", () => ({
  useEpisodeTrackerSnapshot: vi.fn(),
  getEpisodeTrackerEntry: vi.fn(() => null),
}));

vi.mock("../runtime/status/runtime-status", () => ({
  useRuntimeStatus: () => ({
    config: {
      uiProfile: "desktop",
      cloudEnabled: true,
    },
  }),
}));

vi.mock("../services/watch-history-sync-status", () => ({
  useWatchHistorySyncStatus: () => ({
    phase: "synced",
    lastSuccessfulSyncAt: Date.parse("2026-05-07T10:00:00.000Z"),
    lastAttemptAt: Date.parse("2026-05-07T10:00:00.000Z"),
    lastError: null,
    pendingCount: 0,
    enrichingKeys: [],
    cloudUserId: "user-1",
    cloudEnabled: true,
  }),
}));

vi.mock("../services/api", () => ({
  decodeUnicode: (value: string) => value,
  getMovieDetail: vi.fn(async () => {
    if (!state.detail) throw new Error("missing detail");
    return state.detail;
  }),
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

describe("HistoryPage resume links", () => {
  beforeEach(() => {
    state.user = { id: "user-1" };
    state.items = [
      {
        movieSlug: "nguoi-phan-xu",
        movieName: "Người Phán Xử",
        posterUrl: "poster.jpg",
        thumbUrl: "thumb.jpg",
        originName: "The Arbitrator",
        episodeName: "Tập 1",
        episodeSlug: "tap-1",
        currentTime: 120,
        resumeTime: 121,
        duration: 1200,
        progressSource: "native",
        qualityWatched: "1080p",
        subtitleLangUsed: "vi",
        updatedAt: Date.parse("2026-05-07T10:00:00.000Z"),
      },
    ];
    state.detail = {
      movie: {
        slug: "nguoi-phan-xu",
        name: "Người Phán Xử",
      },
      episodes: [
        {
          server_name: "VIP",
          server_data: [
            {
              name: "Tập 1",
              slug: "tap-1",
              link_embed: "https://embed.example/1",
              link_m3u8: "https://stream.example/1.m3u8",
            },
            {
              name: "Tập 2",
              slug: "tap-2",
              link_embed: "https://embed.example/2",
              link_m3u8: "https://stream.example/2.m3u8",
            },
          ],
        },
      ],
    };
  });

  it("shows watch diagnostics only when watch metadata exists", () => {
    render(
      <MemoryRouter>
        <HistoryPage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: /Người Phán Xử/i }));
    expect(screen.getByText("Android native • 1080p • vi")).toBeTruthy();
  });

  it("keeps the movie detail CTA available in the expanded state", () => {
    render(
      <MemoryRouter>
        <HistoryPage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: /Người Phán Xử/i }));
    expect(screen.getByRole("link", { name: "Mở trang chi tiết phim" }).getAttribute("href")).toBe("/phim/nguoi-phan-xu");
  });
});
