// @vitest-environment jsdom

import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { PlaybackSourceAdapterHooks } from "./types";

const adapterMocks = vi.hoisted(() => ({
  attachHlsJsSource: vi.fn(),
  attachNativeHlsSource: vi.fn(),
  attachDirectMediaSource: vi.fn(),
  attachMpegTsSource: vi.fn(),
}));

vi.mock("./source-adapters", () => adapterMocks);

import { useSourceAttachmentController } from "./source-attachment-controller";

function createControllerProps(overrides: Record<string, unknown> = {}) {
  const video = document.createElement("video");
  return {
    videoRef: { current: video },
    playbackAttachmentRef: { current: null },
    attachSessionRef: { current: 0 },
    startupPlayRequestRef: { current: null },
    resolvedEmbedUrl: "https://embed.example/tap-34",
    resolvedM3u8Url: "https://stream.example/tap-34.m3u8",
    resolvedMediaUrl: "",
    resolvedMpegtsUrl: "",
    preferNativeDirectPlayback: false,
    recoveryKey: "phim-a::tap-34::unknown",
    startupTimeoutMs: 3000,
    setSessionState: vi.fn(),
    getPendingResume: vi.fn(() => 507),
    applyResumePosition: vi.fn(),
    syncVisualState: vi.fn(),
    tryStartPlaybackAfterResume: vi.fn(() => false),
    handlePlaybackFailure: vi.fn(),
    switchToAlternativeHls: vi.fn(() => false),
    switchToEmbedFallback: vi.fn(() => false),
    ...overrides,
  };
}

describe("source attachment controller", () => {
  it("does not reattach the same source when only the recovery key changes", async () => {
    const detach = vi.fn();
    adapterMocks.attachHlsJsSource.mockImplementation(async (options: { hooks: PlaybackSourceAdapterHooks }) => {
      options.hooks.onPhaseChange("attaching");
      return { kind: "hls", detach };
    });
    const props = createControllerProps();

    const { rerender } = renderHook(
      (nextProps: ReturnType<typeof createControllerProps>) => useSourceAttachmentController(nextProps),
      { initialProps: props }
    );

    await waitFor(() => expect(adapterMocks.attachHlsJsSource).toHaveBeenCalledTimes(1));

    rerender({
      ...props,
      recoveryKey: "phim-a::tap-34::VIP",
    });

    await waitFor(() => expect(adapterMocks.attachHlsJsSource).toHaveBeenCalledTimes(1));
    expect(detach).not.toHaveBeenCalled();
  });

  it("marks an embed-only source as embed even though no <video> element exists", async () => {
    const setSessionState = vi.fn();
    const props = createControllerProps({
      videoRef: { current: null },
      resolvedM3u8Url: "",
      setSessionState,
    });

    renderHook(() => useSourceAttachmentController(props));

    await waitFor(() => expect(setSessionState).toHaveBeenCalledWith(
      expect.objectContaining({ playerKind: "embed", playbackSurface: "web" })
    ));
  });

  it("reports startup failures instead of leaving the player stuck", async () => {
    const handlePlaybackFailure = vi.fn();
    adapterMocks.attachHlsJsSource.mockRejectedValueOnce(new Error("chunk load failed"));
    const props = createControllerProps({ handlePlaybackFailure });

    renderHook(() => useSourceAttachmentController(props));

    await waitFor(() => expect(handlePlaybackFailure).toHaveBeenCalledWith("chunk load failed"));
  });
});
