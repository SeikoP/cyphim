// @vitest-environment jsdom

import { MemoryRouter, Route, Routes } from "react-router-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminDashboardPage } from "./AdminDashboardPage";

const clipboardWriteText = vi.fn();
const createAdminErrorReport = vi.fn();
const updateAdminErrorReportStatus = vi.fn();
const authState = vi.hoisted(() => ({
  user: { id: "admin-1", app_metadata: { role: "admin" } } as { id: string; app_metadata: Record<string, string> } | null,
  loading: false,
}));

vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => ({
    user: authState.user,
    session: authState.user ? { user: authState.user } : null,
    loading: authState.loading,
    signInWithEmail: vi.fn(),
    signUpWithEmail: vi.fn(),
    resendConfirmationEmail: vi.fn(),
    signInWithGoogle: vi.fn(),
    signOut: vi.fn(),
  }),
}));

vi.mock("../runtime/status/runtime-status", () => ({
  useRuntimeStatus: () => ({
    config: {
      mode: "tauri",
      device: "desktop",
      uiProfile: "default",
      requiredEnvKeys: [],
      missingEnvKeys: [],
      cloudEnabled: true,
      tmdbEnabled: true,
      ophimBaseUrl: "https://ophim1.com",
      offlineResolverUrl: null,
      offlineDownloadProvider: "desktop-local",
      deferredServices: false,
      reducedMotionAndroid: false,
      androidExternalDownloadSupported: false,
      androidRequiresExternalPlayback: false,
      androidDirectDownloadOnly: false,
    },
    capabilities: {
      tauri: true,
      notifications: true,
      offlineDownload: true,
      offlineLocalPipeline: true,
      offlineAndroidNative: false,
      offlineServerPipeline: false,
      directHls: true,
      nativeHls: false,
      localStorage: true,
      compactUi: false,
      deferredServices: false,
      reducedMotion: false,
    },
    issues: [{ code: "missing-env", severity: "warning", message: "Missing env" }],
    warningMessage: "Missing env",
    initializedAt: 1000,
  }),
}));

vi.mock("../services/cloud-sync-status", () => ({
  useCloudSyncStatus: () => ({
    domains: {
      watchHistory: {
        phase: "failed",
        lastSuccessfulSyncAt: null,
        lastAttemptAt: 1000,
        lastError: "write failed",
        pendingCount: 1,
        cloudUserId: "user-1",
        cloudEnabled: true,
        retryable: true,
      },
      favorites: {
        phase: "synced",
        lastSuccessfulSyncAt: 1000,
        lastAttemptAt: 1000,
        lastError: null,
        pendingCount: 0,
        cloudUserId: "user-1",
        cloudEnabled: true,
        retryable: false,
      },
      userSettings: {
        phase: "synced",
        lastSuccessfulSyncAt: 1000,
        lastAttemptAt: 1000,
        lastError: null,
        pendingCount: 0,
        cloudUserId: "user-1",
        cloudEnabled: true,
        retryable: false,
      },
      notificationPrefs: {
        phase: "synced",
        lastSuccessfulSyncAt: 1000,
        lastAttemptAt: 1000,
        lastError: null,
        pendingCount: 0,
        cloudUserId: "user-1",
        cloudEnabled: true,
        retryable: false,
      },
      watchlists: {
        phase: "synced",
        lastSuccessfulSyncAt: 1000,
        lastAttemptAt: 1000,
        lastError: null,
        pendingCount: 0,
        cloudUserId: "user-1",
        cloudEnabled: true,
        retryable: false,
      },
    },
    lastSuccessfulSyncAt: 1000,
    syncingDomains: [],
    pendingDomains: ["watchHistory"],
    failedDomains: ["watchHistory"],
  }),
}));

vi.mock("../services/offline-downloads", () => ({
  getOfflineDownloads: () => [
    {
      id: "download-1",
      movieSlug: "movie",
      movieName: "Movie",
      episodeName: "Episode 1",
      sourceUrl: "https://example.test/master.m3u8",
      sourceType: "hls",
      kind: "hls",
      status: "failed",
      progressLabel: "Failed",
      createdAt: 1000,
      updatedAt: 1000,
    },
  ],
  onOfflineDownloadsUpdated: () => () => {},
}));

vi.mock("../services/admin-reports", () => ({
  buildAdminReportDraftFromFixPlan: ({ plan }: { plan: { id: string; title: string } }) => ({
    platform: "desktop",
    area: "Đồng bộ đám mây",
    severity: "critical",
    title: plan.title,
    summary: "write failed",
    fingerprint: `desktop:${plan.id}`,
    context: {},
    fix_plan: "Kiểm tra sync",
  }),
  getAdminAccessState: () => Promise.resolve({ isAdmin: true, userId: "admin-1", message: "Bạn có quyền admin thật." }),
  listAdminErrorReports: () => Promise.resolve([
    {
      id: "report-1",
      platform: "desktop",
      area: "Đồng bộ đám mây",
      severity: "critical",
      status: "new",
      title: "Ổn định đồng bộ Lịch sử xem",
      summary: "write failed",
      fingerprint: "desktop:sync-watchHistory",
      context: {},
      fix_plan: "Kiểm tra sync",
      created_by: "admin-1",
      assigned_to: null,
      created_at: "2026-05-07T00:00:00.000Z",
      updated_at: "2026-05-07T00:00:00.000Z",
    },
  ]),
  createAdminErrorReport: (...args: unknown[]) => createAdminErrorReport(...args),
  updateAdminErrorReportStatus: (...args: unknown[]) => updateAdminErrorReportStatus(...args),
}));

describe("AdminDashboardPage", () => {
  beforeEach(() => {
    authState.user = { id: "admin-1", app_metadata: { role: "admin" } };
    authState.loading = false;
    localStorage.clear();
    clipboardWriteText.mockReset();
    clipboardWriteText.mockResolvedValue(undefined);
    createAdminErrorReport.mockReset();
    createAdminErrorReport.mockResolvedValue({
      id: "report-2",
      platform: "desktop",
      area: "Đồng bộ đám mây",
      severity: "critical",
      status: "new",
      title: "Report mới",
      summary: "write failed",
      fingerprint: "desktop:new",
      context: {},
      fix_plan: "Kiểm tra sync",
      created_by: "admin-1",
      assigned_to: null,
      created_at: "2026-05-07T00:00:00.000Z",
      updated_at: "2026-05-07T00:00:00.000Z",
    });
    updateAdminErrorReportStatus.mockReset();
    updateAdminErrorReportStatus.mockImplementation(({ report, status }) => Promise.resolve({ ...report, status }));
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: clipboardWriteText },
      configurable: true,
    });
    Element.prototype.scrollIntoView = vi.fn();
  });

  it("renders the system control dashboard and copies a bug report", async () => {
    render(
      <MemoryRouter>
        <AdminDashboardPage />
      </MemoryRouter>
    );

    expect(screen.getByText("Kiểm soát lỗi CyPhim")).toBeTruthy();
    expect(screen.getByText("Miền đồng bộ đám mây")).toBeTruthy();
    expect(screen.getByText("Lịch sử xem")).toBeTruthy();
    expect(screen.getByText("Pipeline trạng thái")).toBeTruthy();
    expect(screen.getByText("Bản đồ lỗi theo nền tảng")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Sao chép báo cáo lỗi" }));

    await waitFor(() => {
      expect(clipboardWriteText).toHaveBeenCalled();
    });
    expect(clipboardWriteText.mock.calls[0][0]).toContain("\"runtimeStatus\"");
    expect(screen.getByText("Đã sao chép báo cáo lỗi")).toBeTruthy();
  });

  it("keeps left navigation inside the admin route", async () => {
    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <AdminDashboardPage />
      </MemoryRouter>
    );
    await screen.findByText("Bạn có quyền admin thật.");

    fireEvent.click(screen.getByRole("button", { name: "Kế hoạch fix" }));

    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
  });

  it("copies a focused fix prompt from the command center", async () => {
    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <AdminDashboardPage />
      </MemoryRouter>
    );
    await screen.findByText("Bạn có quyền admin thật.");

    fireEvent.click(screen.getByRole("button", { name: "Sao chép prompt fix lỗi này" }));

    await waitFor(() => {
      expect(clipboardWriteText).toHaveBeenCalled();
    });
    expect(clipboardWriteText.mock.calls[0][0]).toContain("Hãy fix lỗi CyPhim");
    expect(screen.getByText("Đã sao chép prompt fix lỗi")).toBeTruthy();
  });

  it("creates and triages an admin DB report from the command palette", async () => {
    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <AdminDashboardPage />
      </MemoryRouter>
    );

    expect(await screen.findByText("Bạn có quyền admin thật.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Ghi report từ lỗi đang chọn" }));

    await waitFor(() => {
      expect(createAdminErrorReport).toHaveBeenCalled();
    });
    expect(screen.getByText("Đã ghi report lỗi vào DB và audit log.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Đánh dấu đang triage" }));

    await waitFor(() => {
      expect(updateAdminErrorReportStatus).toHaveBeenCalled();
    });
    expect(screen.getByText("Đã chuyển trạng thái sang Đang triage.")).toBeTruthy();
  });

  it("routes unauthenticated users to auth before rendering admin controls", async () => {
    authState.user = null;

    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <Routes>
          <Route path="/admin" element={<AdminDashboardPage />} />
          <Route path="/auth" element={<div>Auth route</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText("Auth route")).toBeTruthy();
    expect(screen.queryByText("Auth session missing!")).toBeNull();
  });

  it("marks a resolved admin report as fixed", async () => {
    render(
      <MemoryRouter initialEntries={["/admin/reports"]}>
        <AdminDashboardPage />
      </MemoryRouter>
    );

    expect(await screen.findByText("Bạn có quyền admin thật.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Đánh dấu đã fix" }));

    await waitFor(() => {
      expect(updateAdminErrorReportStatus).toHaveBeenCalledWith(
        expect.objectContaining({ status: "fixed" })
      );
    });
    expect(screen.getByText("Đã chuyển trạng thái sang Đã fix.")).toBeTruthy();
  });
});
