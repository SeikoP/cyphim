// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppUpdatePrompt } from "./AppUpdatePrompt";

const updateState = {
  phase: "ready" as string,
  platform: "android" as string,
  currentVersion: "1.2.3",
  latestVersion: "1.2.4",
  releaseNotes: "Updater ready",
  releaseDate: "2026-07-22T00:00:00Z",
  releaseUrl: "https://example.test/release",
  apkUrl: "https://example.test/app.apk",
  sha256: "abc123",
  downloadId: "download-1",
  downloadProgress: 100,
  errorMessage: "",
  lastCheckedAt: Date.now(),
};

const mocks = vi.hoisted(() => ({
  openAndroidUpdateDownload: vi.fn(),
  openAppUpdateReleasePage: vi.fn(),
  installAvailableDesktopUpdate: vi.fn(),
}));

vi.mock("../runtime/updates/app-updates", () => ({
  useAppUpdateStatus: () => updateState,
  openAndroidUpdateDownload: mocks.openAndroidUpdateDownload,
  openAppUpdateReleasePage: mocks.openAppUpdateReleasePage,
  installAvailableDesktopUpdate: mocks.installAvailableDesktopUpdate,
}));

afterEach(() => {
  cleanup();
  mocks.openAndroidUpdateDownload.mockReset();
});

describe("AppUpdatePrompt Android", () => {
  it("installs an APK that finished downloading", () => {
    updateState.phase = "ready";
    updateState.downloadProgress = 100;

    render(<AppUpdatePrompt />);
    fireEvent.click(screen.getByRole("button", { name: "Cho phép và cài đặt" }));

    expect(mocks.openAndroidUpdateDownload).toHaveBeenCalledTimes(1);
  });

  it("shows automatic download progress without allowing a premature install", () => {
    updateState.phase = "downloading";
    updateState.downloadProgress = 42;

    render(<AppUpdatePrompt />);

    const progressButton = screen.getByRole("button", { name: "Đang tải 42%" });
    expect(progressButton.hasAttribute("disabled")).toBe(true);
  });

  it("guides the user to grant install permission", () => {
    updateState.phase = "permission-required";

    render(<AppUpdatePrompt />);
    expect(screen.getByRole("dialog").textContent).toContain("Cài ứng dụng không rõ nguồn gốc");
    fireEvent.click(screen.getByRole("button", { name: "Mở cài đặt quyền" }));

    expect(mocks.openAndroidUpdateDownload).toHaveBeenCalledTimes(1);
  });
});
