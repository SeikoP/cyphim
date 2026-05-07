import type { User } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import type { AdminDashboardSnapshot } from "./admin-dashboard";

export type AdminReportPlatform = "android" | "desktop" | "web" | "unknown";
export type AdminReportSeverity = "critical" | "warning" | "info";
export type AdminReportStatus = "new" | "triaging" | "planned" | "fixed" | "ignored";

export interface AdminErrorReport {
  id: string;
  platform: AdminReportPlatform;
  area: string;
  severity: AdminReportSeverity;
  status: AdminReportStatus;
  title: string;
  summary: string;
  fingerprint: string;
  context: Record<string, unknown>;
  fix_plan: string | null;
  created_by: string | null;
  assigned_to: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminAuditLog {
  id: string;
  actor_id: string | null;
  action: string;
  target_table: string;
  target_id: string | null;
  before_data: Record<string, unknown> | null;
  after_data: Record<string, unknown> | null;
  created_at: string;
}

export interface AdminReportDraft {
  platform: AdminReportPlatform;
  area: string;
  severity: AdminReportSeverity;
  title: string;
  summary: string;
  fingerprint: string;
  context: Record<string, unknown>;
  fix_plan?: string;
}

type FixPlan = AdminDashboardSnapshot["fixPlans"][number];

function hasAdminRole(user: User | null): boolean {
  return user?.app_metadata?.role === "admin";
}

function normalizePlatform(device: string | null | undefined): AdminReportPlatform {
  if (device === "android" || device === "desktop") return device;
  if (device === "Android") return "android";
  if (device === "Máy tính") return "desktop";
  if (typeof window !== "undefined") return "web";
  return "unknown";
}

function normalizeSeverity(priority: FixPlan["priority"]): AdminReportSeverity {
  if (priority === "P0") return "critical";
  if (priority === "P1") return "warning";
  return "info";
}

function createFingerprint(plan: FixPlan, platform: AdminReportPlatform): string {
  return [platform, plan.area, plan.id].join(":").toLowerCase().replace(/\s+/g, "-");
}

async function getCurrentAdminUser(): Promise<User> {
  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;
  if (!hasAdminRole(data.user)) {
    throw new Error("Tài khoản chưa được cấp quyền admin thật bằng app_metadata.role=admin.");
  }
  return data.user;
}

async function insertAuditLog(input: {
  actorId: string;
  action: string;
  targetId: string | null;
  beforeData?: Record<string, unknown> | null;
  afterData?: Record<string, unknown> | null;
}): Promise<void> {
  const { error } = await supabase.from("admin_audit_logs").insert({
    actor_id: input.actorId,
    action: input.action,
    target_table: "admin_error_reports",
    target_id: input.targetId,
    before_data: input.beforeData ?? null,
    after_data: input.afterData ?? null,
  });
  if (error) throw error;
}

export async function getAdminAccessState(): Promise<{ isAdmin: boolean; userId: string | null; message: string }> {
  const { data, error } = await supabase.auth.getUser();
  if (error) {
    return { isAdmin: false, userId: null, message: error.message };
  }
  if (!data.user) {
    return { isAdmin: false, userId: null, message: "Bạn cần đăng nhập trước khi ghi report admin." };
  }
  if (!hasAdminRole(data.user)) {
    return {
      isAdmin: false,
      userId: data.user.id,
      message: "Tài khoản chưa có app_metadata.role=admin. Sau khi cấp quyền cần refresh session.",
    };
  }
  return { isAdmin: true, userId: data.user.id, message: "Bạn có quyền admin thật." };
}

export async function listAdminErrorReports(): Promise<AdminErrorReport[]> {
  await getCurrentAdminUser();
  const { data, error } = await supabase
    .from("admin_error_reports")
    .select("*")
    .order("updated_at", { ascending: false })
    .limit(30);
  if (error) throw error;
  return (data ?? []) as AdminErrorReport[];
}

export async function createAdminErrorReport(draft: AdminReportDraft): Promise<AdminErrorReport> {
  const user = await getCurrentAdminUser();
  const { data, error } = await supabase
    .from("admin_error_reports")
    .insert({
      ...draft,
      status: "new",
      fix_plan: draft.fix_plan ?? null,
      created_by: user.id,
    })
    .select("*")
    .single();
  if (error) throw error;
  const report = data as AdminErrorReport;
  await insertAuditLog({
    actorId: user.id,
    action: "admin_error_report.create",
    targetId: report.id,
    afterData: report as unknown as Record<string, unknown>,
  });
  return report;
}

export async function updateAdminErrorReportStatus(input: {
  report: AdminErrorReport;
  status: AdminReportStatus;
}): Promise<AdminErrorReport> {
  const user = await getCurrentAdminUser();
  const { data, error } = await supabase
    .from("admin_error_reports")
    .update({ status: input.status })
    .eq("id", input.report.id)
    .select("*")
    .single();
  if (error) throw error;
  const report = data as AdminErrorReport;
  await insertAuditLog({
    actorId: user.id,
    action: "admin_error_report.status.update",
    targetId: report.id,
    beforeData: input.report as unknown as Record<string, unknown>,
    afterData: report as unknown as Record<string, unknown>,
  });
  return report;
}

export function buildAdminReportDraftFromFixPlan(input: {
  plan: FixPlan;
  snapshot: AdminDashboardSnapshot;
}): AdminReportDraft {
  const platform = normalizePlatform(input.snapshot.metrics.find((metric) => metric.id === "runtime")?.delta);
  return {
    platform,
    area: input.plan.area,
    severity: normalizeSeverity(input.plan.priority),
    title: input.plan.title,
    summary: input.plan.evidence,
    fingerprint: createFingerprint(input.plan, platform),
    fix_plan: input.plan.nextStep,
    context: {
      generatedAt: input.snapshot.generatedAt,
      healthScore: input.snapshot.healthScore,
      healthLabel: input.snapshot.healthLabel,
      sourceSignals: input.snapshot.sourceSignals,
      syncRows: input.snapshot.syncRows,
      pipelineStages: input.snapshot.pipelineStages,
    },
  };
}
