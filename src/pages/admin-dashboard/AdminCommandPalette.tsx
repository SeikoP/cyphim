import { useCallback, useEffect, useMemo, useState } from "react";
import type { AdminDashboardSnapshot } from "../../services/admin-dashboard";
import {
  buildAdminReportDraftFromFixPlan,
  createAdminErrorReport,
  getAdminAccessState,
  listAdminErrorReports,
  updateAdminErrorReportStatus,
  type AdminErrorReport,
  type AdminReportStatus,
} from "../../services/admin-reports";

type FixPlan = AdminDashboardSnapshot["fixPlans"][number];

const reportStatusLabels: Record<AdminReportStatus, string> = {
  new: "Mới",
  triaging: "Đang triage",
  planned: "Đã lên kế hoạch",
  fixed: "Đã fix",
  ignored: "Bỏ qua",
};

function filterReports(reports: AdminErrorReport[], query: string): AdminErrorReport[] {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) return reports.slice(0, 6);
  return reports.filter((report) => {
    const haystack = [
      report.platform,
      report.area,
      report.severity,
      report.status,
      report.title,
      report.summary,
      report.fingerprint,
    ].join(" ").toLowerCase();
    return haystack.includes(normalizedQuery);
  }).slice(0, 6);
}

function AdminReportRow({
  report,
  selected,
  onSelect,
}: {
  report: AdminErrorReport;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`rounded-2xl border p-3 text-left transition ${selected ? "border-cinema-amber/45 bg-cinema-amber/10" : "border-white/[0.06] bg-white/[0.035] hover:bg-white/[0.07]"}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">{report.platform} • {report.area}</span>
        <span className="rounded-full border border-white/[0.08] bg-white/[0.04] px-2 py-1 text-[11px] font-bold text-slate-300">
          {reportStatusLabels[report.status]}
        </span>
      </div>
      <p className="mt-2 line-clamp-2 text-sm font-black text-white">{report.title}</p>
    </button>
  );
}

export function AdminCommandPalette({
  snapshot,
  selectedPlan,
}: {
  snapshot: AdminDashboardSnapshot;
  selectedPlan: FixPlan | undefined;
}) {
  const [query, setQuery] = useState("");
  const [reports, setReports] = useState<AdminErrorReport[]>([]);
  const [selectedReportId, setSelectedReportId] = useState("");
  const [accessMessage, setAccessMessage] = useState("Đang kiểm tra quyền admin...");
  const [isAdmin, setIsAdmin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionMessage, setActionMessage] = useState("");
  const visibleReports = useMemo(() => filterReports(reports, query), [query, reports]);
  const selectedReport = visibleReports.find((report) => report.id === selectedReportId) || visibleReports[0];

  const reloadReports = useCallback(async () => {
    const state = await getAdminAccessState();
    setIsAdmin(state.isAdmin);
    setAccessMessage(state.message);
    if (!state.isAdmin) return;
    const nextReports = await listAdminErrorReports();
    setReports(nextReports);
  }, []);

  useEffect(() => {
    reloadReports().catch((error: unknown) => {
      setIsAdmin(false);
      setAccessMessage(error instanceof Error ? error.message : "Không kiểm tra được quyền admin.");
    });
  }, [reloadReports]);

  useEffect(() => {
    if (visibleReports.length > 0 && !visibleReports.some((report) => report.id === selectedReportId)) {
      setSelectedReportId(visibleReports[0].id);
    }
  }, [selectedReportId, visibleReports]);

  const createReport = async () => {
    if (!selectedPlan) return;
    setBusy(true);
    setActionMessage("");
    try {
      const draft = buildAdminReportDraftFromFixPlan({ plan: selectedPlan, snapshot });
      const report = await createAdminErrorReport(draft);
      setReports((current) => [report, ...current.filter((item) => item.id !== report.id)]);
      setSelectedReportId(report.id);
      setActionMessage("Đã ghi report lỗi vào DB và audit log.");
    } catch (error) {
      setActionMessage(error instanceof Error ? error.message : "Không thể ghi report admin.");
    } finally {
      setBusy(false);
    }
  };

  const updateStatus = async (status: AdminReportStatus) => {
    if (!selectedReport) return;
    setBusy(true);
    setActionMessage("");
    try {
      const nextReport = await updateAdminErrorReportStatus({ report: selectedReport, status });
      setReports((current) => current.map((report) => report.id === nextReport.id ? nextReport : report));
      setActionMessage(`Đã chuyển trạng thái sang ${reportStatusLabels[status]}.`);
    } catch (error) {
      setActionMessage(error instanceof Error ? error.message : "Không thể cập nhật trạng thái report.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-[1.55rem] border border-white/[0.08] bg-black/28 p-5 shadow-soft">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Command palette admin</p>
          <h2 className="mt-1 text-xl font-black text-white">Ghi report và điều phối fix</h2>
        </div>
        <span className={`rounded-full border px-3 py-1 text-xs font-bold ${isAdmin ? "border-emerald-300/25 bg-emerald-300/10 text-emerald-100" : "border-amber-300/25 bg-amber-300/10 text-amber-100"}`}>
          {isAdmin ? "admin thật" : "chưa có quyền"}
        </span>
      </div>

      <p className="mt-3 rounded-2xl border border-white/[0.06] bg-white/[0.035] p-3 text-xs leading-5 text-slate-300">
        {accessMessage}
      </p>

      <label className="mt-4 block">
        <span className="sr-only">Tìm lệnh hoặc report admin</span>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Gõ android, desktop, sync, watch-history..."
          className="w-full rounded-2xl border border-white/[0.08] bg-[#070b14] px-4 py-3 text-sm font-semibold text-white outline-none placeholder:text-slate-600 focus:border-cinema-amber/45"
        />
      </label>

      <div className="mt-4 grid gap-2">
        <button
          type="button"
          onClick={createReport}
          disabled={!isAdmin || busy || !selectedPlan}
          className="cp-btn cp-btn-primary justify-center text-sm disabled:cursor-not-allowed disabled:opacity-50"
        >
          Ghi report từ lỗi đang chọn
        </button>
        <div className="grid gap-2 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => updateStatus("triaging")}
            disabled={!isAdmin || busy || !selectedReport}
            className="cp-btn cp-btn-ghost justify-center text-sm disabled:cursor-not-allowed disabled:opacity-50"
          >
            Đánh dấu đang triage
          </button>
          <button
            type="button"
            onClick={() => updateStatus("planned")}
            disabled={!isAdmin || busy || !selectedReport}
            className="cp-btn cp-btn-ghost justify-center text-sm disabled:cursor-not-allowed disabled:opacity-50"
          >
            Đánh dấu đã lên kế hoạch
          </button>
          <button
            type="button"
            onClick={() => updateStatus("fixed")}
            disabled={!isAdmin || busy || !selectedReport}
            className="cp-btn cp-btn-ghost justify-center text-sm disabled:cursor-not-allowed disabled:opacity-50"
          >
            Đánh dấu đã fix
          </button>
        </div>
      </div>

      {actionMessage ? <p className="mt-3 text-xs font-semibold text-cinema-amber">{actionMessage}</p> : null}

      <div className="mt-5 grid gap-2">
        {visibleReports.length > 0 ? visibleReports.map((report) => (
          <AdminReportRow
            key={report.id}
            report={report}
            selected={selectedReport?.id === report.id}
            onSelect={() => setSelectedReportId(report.id)}
          />
        )) : (
          <p className="rounded-2xl border border-white/[0.06] bg-white/[0.035] p-3 text-sm text-slate-400">
            Chưa có report admin trong DB hoặc bộ lọc không khớp.
          </p>
        )}
      </div>
    </div>
  );
}
