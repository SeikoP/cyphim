import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildAdminReportDraftFromFixPlan,
  createAdminErrorReport,
  getAdminAccessState,
  updateAdminErrorReportStatus,
  type AdminErrorReport,
} from "./admin-reports";
import type { AdminDashboardSnapshot } from "./admin-dashboard";

const supabaseState = vi.hoisted(() => ({
  user: {
    id: "admin-1",
    app_metadata: { role: "admin" },
  } as { id: string; app_metadata: Record<string, string> } | null,
  getUserError: null as { message: string } | null,
  insertedRows: [] as Array<Record<string, unknown>>,
  updatedStatus: "triaging",
}));

vi.mock("../lib/supabase", () => ({
  supabase: {
    auth: {
      getUser: vi.fn(() => Promise.resolve({
        data: { user: supabaseState.user },
        error: supabaseState.getUserError,
      })),
    },
    from: vi.fn((table: string) => ({
      insert: vi.fn((row: Record<string, unknown>) => {
        supabaseState.insertedRows.push({ table, ...row });
        return {
          select: vi.fn(() => ({
            single: vi.fn(() => Promise.resolve({
              data: table === "admin_error_reports"
                ? {
                    id: "report-1",
                    ...row,
                    created_at: "2026-05-07T00:00:00.000Z",
                    updated_at: "2026-05-07T00:00:00.000Z",
                  }
                : { id: "audit-1", ...row },
              error: null,
            })),
          })),
        };
      }),
      update: vi.fn((row: Record<string, unknown>) => ({
        eq: vi.fn(() => ({
          select: vi.fn(() => ({
            single: vi.fn(() => Promise.resolve({
              data: {
                id: "report-1",
                platform: "desktop",
                area: "Đồng bộ",
                severity: "critical",
                status: row.status,
                title: "Lỗi sync",
                summary: "write failed",
                fingerprint: "desktop:sync",
                context: {},
                fix_plan: null,
                created_by: "admin-1",
                assigned_to: null,
                created_at: "2026-05-07T00:00:00.000Z",
                updated_at: "2026-05-07T00:01:00.000Z",
              },
              error: null,
            })),
          })),
        })),
      })),
      select: vi.fn(() => ({
        order: vi.fn(() => ({
          limit: vi.fn(() => Promise.resolve({ data: [], error: null })),
        })),
      })),
    })),
  },
}));

function createSnapshot(): AdminDashboardSnapshot {
  return {
    generatedAt: 1000,
    healthScore: 70,
    healthLabel: "Cần theo dõi",
    healthSeverity: "warning",
    metrics: [{
      id: "runtime",
      label: "Lỗi tầng chạy",
      value: "1",
      detail: "1 cảnh báo",
      severity: "warning",
      delta: "Máy tính",
    }],
    syncRows: [],
    pipelineStages: [],
    incidents: [],
    sourceSignals: [],
    fixPlans: [],
  };
}

describe("admin reports service", () => {
  beforeEach(() => {
    supabaseState.user = { id: "admin-1", app_metadata: { role: "admin" } };
    supabaseState.getUserError = null;
    supabaseState.insertedRows = [];
  });

  it("detects admin access from app_metadata role", async () => {
    await expect(getAdminAccessState()).resolves.toEqual({
      isAdmin: true,
      userId: "admin-1",
      message: "Bạn có quyền admin thật.",
    });

    supabaseState.user = { id: "user-1", app_metadata: {} };

    await expect(getAdminAccessState()).resolves.toMatchObject({
      isAdmin: false,
      userId: "user-1",
    });
  });

  it("creates a report and writes an audit log for admin users", async () => {
    const report = await createAdminErrorReport({
      platform: "desktop",
      area: "Đồng bộ",
      severity: "critical",
      title: "Lỗi sync",
      summary: "write failed",
      fingerprint: "desktop:sync",
      context: {},
      fix_plan: "Kiểm tra service sync",
    });

    expect(report.id).toBe("report-1");
    expect(supabaseState.insertedRows.map((row) => row.table)).toEqual([
      "admin_error_reports",
      "admin_audit_logs",
    ]);
  });

  it("blocks report writes when the user is not admin", async () => {
    supabaseState.user = { id: "user-1", app_metadata: {} };

    await expect(createAdminErrorReport({
      platform: "desktop",
      area: "Đồng bộ",
      severity: "critical",
      title: "Lỗi sync",
      summary: "write failed",
      fingerprint: "desktop:sync",
      context: {},
    })).rejects.toThrow("app_metadata.role=admin");
  });

  it("updates status and records the before/after audit payload", async () => {
    const report = {
      id: "report-1",
      platform: "desktop",
      area: "Đồng bộ",
      severity: "critical",
      status: "new",
      title: "Lỗi sync",
      summary: "write failed",
      fingerprint: "desktop:sync",
      context: {},
      fix_plan: null,
      created_by: "admin-1",
      assigned_to: null,
      created_at: "2026-05-07T00:00:00.000Z",
      updated_at: "2026-05-07T00:00:00.000Z",
    } satisfies AdminErrorReport;

    const updated = await updateAdminErrorReportStatus({ report, status: "triaging" });

    expect(updated.status).toBe("triaging");
    expect(supabaseState.insertedRows[supabaseState.insertedRows.length - 1]).toMatchObject({
      table: "admin_audit_logs",
      action: "admin_error_report.status.update",
      target_id: "report-1",
    });
  });

  it("builds a DB report draft from a fix plan and dashboard snapshot", () => {
    const draft = buildAdminReportDraftFromFixPlan({
      snapshot: createSnapshot(),
      plan: {
        id: "sync-watchHistory",
        priority: "P0",
        area: "Đồng bộ đám mây",
        title: "Ổn định đồng bộ Lịch sử xem",
        evidence: "write failed",
        nextStep: "Kiểm tra service sync",
      },
    });

    expect(draft.platform).toBe("desktop");
    expect(draft.severity).toBe("critical");
    expect(draft.fingerprint).toBe("desktop:đồng-bộ-đám-mây:sync-watchhistory");
  });
});
