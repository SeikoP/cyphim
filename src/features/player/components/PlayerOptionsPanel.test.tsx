// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PlayerOptionsPanel } from "./PlayerOptionsPanel";

describe("PlayerOptionsPanel", () => {
  it("shows the current provider when the current source uses a different episode slug", () => {
    render(
      <PlayerOptionsPanel
        isAndroidCompact={false}
        episodeName="Tập 1"
        episodeSlug="tap-1"
        movieTitle="Phim A"
        progressPercent={25}
        infoChips={[]}
        downloadMessage=""
        embedResumeMessage=""
        availableServers={[{
          name: "PhimAPI · Vietsub",
          items: [{
            name: "1",
            slug: "tap-01",
            episodeKey: "tap-1",
            sourceLabel: "PhimAPI",
            link_embed: "https://embed.example/e1",
            link_m3u8: "https://stream.example/e1.m3u8",
          }],
        }]}
        currentServer={{
          name: "PhimAPI · Vietsub",
          items: [{
            name: "1",
            slug: "tap-01",
            episodeKey: "tap-1",
            sourceLabel: "PhimAPI",
            link_embed: "https://embed.example/e1",
            link_m3u8: "https://stream.example/e1.m3u8",
          }],
        }}
        playerKind="hls"
        qualityOptions={[]}
        selectedQualityLevel={-1}
        downloadBusy={false}
        currentOfflineCompleted={false}
        canOpenCurrentOfflineItem={false}
        canDownloadCurrentEpisode={false}
        onChangeServer={vi.fn()}
        onChangeSourcePreference={vi.fn()}
        onJumpToEpisode={vi.fn()}
        onQualityChange={vi.fn()}
        onCloseSheet={vi.fn()}
        onOpenDownloadedEpisode={vi.fn()}
        onDownloadCurrentEpisode={vi.fn()}
      />
    );

    expect(screen.getByText("Đang phát từ PhimAPI")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Embed" })).toBeTruthy();
  });
});
