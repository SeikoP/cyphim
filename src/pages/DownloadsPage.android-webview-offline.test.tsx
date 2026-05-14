// @vitest-environment jsdom

import { MemoryRouter, useLocation } from "react-router-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const runtimeMock = vi.hoisted(() => ({
  openOfflineItemById: vi.fn(),
  openOfflineItemExternallyById: vi.fn(),
}));

const offlineItemsMock = vi.hoisted(() => ({
  items: [
    {
      id: "phim-a_Tap 2",
      movieSlug: "phim-a",
      movieName: "Phim A",
      episodeName: "Tập 2",
      episodeSlug: "tap-2",
      posterUrl: "https://img.example/poster.jpg",
      sourceUrl: "https://stream.example/tap-2.m3u8",
      sourceType: "hls",
      filePath: "C:/offline/phim-a/tap-2.mp4",
      kind: "media",
      streamKind: "media",
      storageFormat: "media-file",
      playbackMode: "webview",
      containerFormat: "mp4",
      status: "completed",
      progressLabel: "Đã tải xong",
      createdAt: 1,
      updatedAt: 2,
    },
  ],
}));

vi.mock("../runtime", () => ({
  mediaRuntime: {
    openOfflineItemById: runtimeMock.openOfflineItemById,
    openOfflineItemExternallyById: runtimeMock.openOfflineItemExternallyById,
    startOfflineDownload: vi.fn(),
    deleteOfflineItemById: vi.fn(),
  },
}));

vi.mock("../runtime/status/runtime-status", () => ({
  useRuntimeStatus: () => ({
    config: {
      device: "android",
      uiProfile: "android-compact",
    },
    capabilities: {
      offlineDownload: true,
    },
  }),
}));

vi.mock("../services/offline-downloads", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../services/offline-downloads")>();
  return {
    ...actual,
    getOfflineDownloads: () => offlineItemsMock.items,
    onOfflineDownloadsUpdated: () => () => {},
  };
});

vi.mock("../services/text", () => ({
  formatEpisodeLabel: (value: string) => value,
}));

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{`${location.pathname}${location.search}`}</div>;
}

import { DownloadsPage } from "./DownloadsPage";

describe("DownloadsPage Android WebView offline playback", () => {
  beforeEach(() => {
    runtimeMock.openOfflineItemById.mockReset();
    runtimeMock.openOfflineItemExternallyById.mockReset();
    runtimeMock.openOfflineItemById.mockResolvedValue({
      mediaId: "phim-a__Tập 2",
      movieSlug: "phim-a",
      movieName: "Phim A",
      episodeName: "Tập 2",
      posterUrl: "https://img.example/poster.jpg",
      downloadId: "phim-a_Tap 2",
      filePath: "C:/offline/phim-a/tap-2.mp4",
      streamKind: "media",
      streamUrl: "asset://localhost/offline/phim-a/tap-2.mp4",
    });
  });

  it("opens Android offline downloads through the WebView player route", async () => {
    render(
      <MemoryRouter initialEntries={["/tai-xuong"]}>
        <DownloadsPage />
        <LocationProbe />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: "Mở" }));

    await waitFor(() => {
      expect(runtimeMock.openOfflineItemById).toHaveBeenCalledWith("phim-a_Tap 2");
      expect(runtimeMock.openOfflineItemExternallyById).not.toHaveBeenCalled();
      expect(screen.getByTestId("location").textContent).toContain("/player?");
      expect(screen.getByTestId("location").textContent).toContain("mediaUrl=asset%3A%2F%2Flocalhost%2Foffline%2Fphim-a%2Ftap-2.mp4");
    });
  });
});
