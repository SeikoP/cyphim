// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AppVersionSection } from "./AppVersionSection";

const runtimeStatusState = {
  config: {
    device: "android",
  },
};

const updateState = {
  phase: "idle" as string,
  platform: "android" as string,
  currentVersion: "0.2.0",
  latestVersion: null as string | null,
  releaseNotes: "",
  releaseDate: "",
  releaseUrl: "https://example.test/release",
  apkUrl: "",
  sha256: "",
  downloadId: "",
  downloadProgress: 0,
  errorMessage: "",
  lastCheckedAt: null,
};

const appUpdateMocks = vi.hoisted(() => ({
  checkForAppUpdate: vi.fn(),
  installAvailableDesktopUpdate: vi.fn(),
  openAndroidUpdateDownload: vi.fn(),
  openAppUpdateReleasePage: vi.fn(),
}));

vi.mock("../runtime/status/runtime-status", () => ({
  useRuntimeStatus: () => runtimeStatusState,
}));

vi.mock("../runtime/updates/app-updates", () => ({
  checkForAppUpdate: appUpdateMocks.checkForAppUpdate,
  installAvailableDesktopUpdate: appUpdateMocks.installAvailableDesktopUpdate,
  openAndroidUpdateDownload: appUpdateMocks.openAndroidUpdateDownload,
  openAppUpdateReleasePage: appUpdateMocks.openAppUpdateReleasePage,
  useAppUpdateStatus: () => updateState,
}));

describe("AppVersionSection", () => {
  it("lets Android users manually check for a new version", () => {
    updateState.phase = "idle";
    updateState.apkUrl = "";
    updateState.latestVersion = null;

    render(<AppVersionSection />);

    fireEvent.click(screen.getByRole("button", { name: "Kiểm tra phiên bản" }));

    expect(appUpdateMocks.checkForAppUpdate).toHaveBeenCalledWith(runtimeStatusState.config);
  });

  it("installs a downloaded Android update and keeps the release fallback", () => {
    updateState.phase = "ready";
    updateState.latestVersion = "0.3.0";
    updateState.apkUrl = "https://example.test/app.apk";
    updateState.downloadId = "download-1";

    render(<AppVersionSection />);

    fireEvent.click(screen.getByRole("button", { name: "Cài bản mới" }));
    fireEvent.click(screen.getByRole("button", { name: "Mở release" }));

    expect(appUpdateMocks.openAndroidUpdateDownload).toHaveBeenCalledTimes(1);
    expect(appUpdateMocks.openAppUpdateReleasePage).toHaveBeenCalledTimes(1);
  });

  it("shows automatic download progress and install permission recovery", () => {
    updateState.phase = "permission-required";
    updateState.latestVersion = "0.3.0";
    updateState.downloadId = "download-1";
    updateState.downloadProgress = 100;

    render(<AppVersionSection />);

    expect(screen.getByText("Cần quyền cài đặt")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cho phép cài đặt" }));
    expect(appUpdateMocks.openAndroidUpdateDownload).toHaveBeenCalledTimes(1);
  });
});
