import { useEffect, useMemo, useState, type SVGProps } from "react";
import { Link, Navigate } from "react-router-dom";
import { AdminCommandWidgets } from "./admin-dashboard/AdminCommandWidgets";
import { useAuth } from "../contexts/AuthContext";
import { useCloudSyncStatus } from "../services/cloud-sync-status";
import { getOfflineDownloads, onOfflineDownloadsUpdated } from "../services/offline-downloads";
import { buildAdminDashboardSnapshot, type AdminDashboardSnapshot } from "../services/admin-dashboard";
import {
  createAdminDiagnosticBundle,
  getAdminDiagnosticEvents,
  subscribeAdminDiagnostics,
} from "../services/admin-diagnostics";
import { useRuntimeStatus } from "../runtime/status/runtime-status";

type Severity = AdminDashboardSnapshot["metrics"][number]["severity"];
type IncidentFilter = "all" | "critical" | "warning";

const severityClass: Record<Severity, string> = {
  ok: "border-emerald-400/25 bg-emerald-400/10 text-emerald-100",
  warning: "border-amber-300/30 bg-amber-300/10 text-amber-100",
  critical: "border-red-400/35 bg-red-500/12 text-red-100",
};

const severityDotClass: Record<Severity, string> = {
  ok: "bg-emerald-300 shadow-[0_0_18px_rgba(110,231,183,.45)]",
  warning: "bg-amber-300 shadow-[0_0_18px_rgba(252,211,77,.45)]",
  critical: "bg-red-300 shadow-[0_0_18px_rgba(252,165,165,.55)]",
};

const filterLabels: Record<IncidentFilter, string> = {
  all: "Tất cả",
  critical: "Nghiêm trọng",
  warning: "Cảnh báo",
};

const stageStateLabels: Record<AdminDashboardSnapshot["pipelineStages"][number]["state"], string> = {
  ready: "Sẵn sàng",
  degraded: "Suy giảm",
  blocked: "Bị chặn",
};

const syncPhaseLabels: Record<string, string> = {
  idle: "Chờ",
  pending: "Đang chờ",
  syncing: "Đang đồng bộ",
  synced: "Đã đồng bộ",
  failed: "Lỗi",
};

function CommandIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 fill-none stroke-current stroke-2" {...props}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 12h4l2-6 4 12 2-6h4" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 19h14" />
    </svg>
  );
}

function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatRelativeMinutes(timestamp: number, now: number): string {
  const minutes = Math.max(1, Math.round((now - timestamp) / 60000));
  return `${minutes} phút trước`;
}

function StatusPill({ severity, children }: { severity: Severity; children: string }) {
  return (
    <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] ${severityClass[severity]}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${severityDotClass[severity]}`} />
      {children}
    </span>
  );
}

async function copyTextToClipboard(value: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // Thử fallback bên dưới cho WebView/Tauri không cấp clipboard API.
    }
  }

  const textarea = document.createElement("textarea");
  textarea.value = value;
  textarea.setAttribute("readonly", "true");
  textarea.style.position = "fixed";
  textarea.style.left = "-9999px";
  document.body.appendChild(textarea);
  textarea.select();
  const copied = document.execCommand("copy");
  document.body.removeChild(textarea);
  return copied;
}

function MetricStrip({ snapshot }: { snapshot: AdminDashboardSnapshot }) {
  return (
    <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      {snapshot.metrics.map((metric) => (
        <article key={metric.id} className="rounded-[1.35rem] border border-white/[0.08] bg-white/[0.045] p-4 shadow-soft">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">{metric.label}</p>
              <p className="mt-3 text-3xl font-black leading-none text-white">{metric.value}</p>
            </div>
            <StatusPill severity={metric.severity}>{metric.delta}</StatusPill>
          </div>
          <p className="mt-3 text-sm text-slate-300">{metric.detail}</p>
        </article>
      ))}
    </section>
  );
}

function HealthBoard({ snapshot }: { snapshot: AdminDashboardSnapshot }) {
  const scoreStyle = {
    background: `conic-gradient(rgb(var(--cp-accent-rgb)) ${snapshot.healthScore * 3.6}deg, rgba(255,255,255,.08) 0deg)`,
  };

  return (
    <section className="grid gap-4 xl:grid-cols-[minmax(0,1.1fr)_minmax(320px,.9fr)]">
      <div className="relative overflow-hidden rounded-[1.7rem] border border-white/[0.08] bg-[radial-gradient(circle_at_80%_10%,rgba(216,162,76,.22),transparent_28%),linear-gradient(135deg,rgba(24,29,41,.96),rgba(9,11,16,.98))] p-5 shadow-panel">
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent" />
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-cinema-amber/80">Trung tâm điều phối</p>
            <h1 className="mt-3 text-4xl font-black leading-none text-white md:text-5xl">Kiểm soát lỗi CyPhim</h1>
            <p className="mt-4 max-w-xl text-sm leading-6 text-slate-300">
              Bảng điều phối sức khỏe tầng chạy, đồng bộ đám mây và pipeline phát cho Android lẫn desktop.
            </p>
          </div>
          <StatusPill severity={snapshot.healthSeverity}>{snapshot.healthLabel}</StatusPill>
        </div>

        <div className="mt-8 grid gap-4 md:grid-cols-[220px_minmax(0,1fr)] md:items-end">
          <div className="grid place-items-center">
            <div className="grid h-48 w-48 place-items-center rounded-full p-3" style={scoreStyle}>
              <div className="grid h-full w-full place-items-center rounded-full bg-[#090b10] text-center">
                <span className="text-5xl font-black text-white">{snapshot.healthScore}</span>
                <span className="-mt-8 text-xs font-bold uppercase tracking-[0.2em] text-slate-500">sức khỏe</span>
              </div>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {snapshot.sourceSignals.slice(0, 3).map((signal) => (
              <article key={signal.id} className="rounded-2xl border border-white/[0.07] bg-black/20 p-4">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">{signal.label}</p>
                <p className="mt-3 text-2xl font-black text-white">{signal.value}</p>
                <p className="mt-2 text-xs leading-5 text-slate-400">{signal.detail}</p>
              </article>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-[1.7rem] border border-white/[0.08] bg-white/[0.04] p-5 shadow-soft">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Ma trận trực tiếp</p>
            <h2 className="mt-1 text-xl font-black text-white">Miền đồng bộ đám mây</h2>
          </div>
          <CommandIcon className="h-6 w-6 text-cinema-amber" />
        </div>
        <div className="mt-5 grid gap-2">
          {snapshot.syncRows.map((row) => (
            <div key={row.domain} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border border-white/[0.06] bg-black/20 p-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-white">{row.label}</p>
                <p className="mt-1 text-xs text-slate-500">{row.pendingCount} mục đang chờ</p>
              </div>
              <StatusPill severity={row.severity}>{syncPhaseLabels[row.phase] || row.phase}</StatusPill>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function PipelinePanel({ snapshot }: { snapshot: AdminDashboardSnapshot }) {
  return (
    <section className="rounded-[1.5rem] border border-white/[0.08] bg-white/[0.035] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Vận hành phát phim</p>
          <h2 className="mt-1 text-xl font-black text-white">Pipeline trạng thái</h2>
        </div>
        <span className="text-xs font-semibold text-slate-500">Ảnh chụp {formatTime(snapshot.generatedAt)}</span>
      </div>
      <div className="mt-5 grid gap-3 lg:grid-cols-4">
        {snapshot.pipelineStages.map((stage, index) => (
          <article key={stage.id} className="relative rounded-2xl border border-white/[0.07] bg-[#0b0f18]/80 p-4">
            <div className="flex items-center justify-between gap-3">
              <span className="grid h-9 w-9 place-items-center rounded-full bg-white/[0.06] text-sm font-black text-white">
                {index + 1}
              </span>
              <span className={`rounded-full px-2 py-1 text-[10px] font-bold uppercase tracking-[0.12em] ${stage.state === "ready" ? "bg-emerald-400/10 text-emerald-100" : stage.state === "blocked" ? "bg-red-500/10 text-red-100" : "bg-amber-300/10 text-amber-100"}`}>
                {stageStateLabels[stage.state]}
              </span>
            </div>
            <h3 className="mt-4 text-base font-black text-white">{stage.label}</h3>
            <p className="mt-2 text-sm leading-6 text-slate-400">{stage.detail}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

function IncidentPanel({ snapshot }: { snapshot: AdminDashboardSnapshot }) {
  const [filter, setFilter] = useState<IncidentFilter>("all");
  const filteredIncidents = snapshot.incidents.filter((incident) => filter === "all" || incident.severity === filter);
  const visibleIncidents = filteredIncidents.length > 0 ? filteredIncidents : snapshot.incidents.slice(0, 1);
  const [selectedId, setSelectedId] = useState<string>("");
  const selected = visibleIncidents.find((incident) => incident.id === selectedId) || visibleIncidents[0];

  useEffect(() => {
    if (visibleIncidents.length > 0 && !visibleIncidents.some((incident) => incident.id === selectedId)) {
      setSelectedId(visibleIncidents[0].id);
    }
  }, [selectedId, visibleIncidents]);

  return (
    <section className="grid gap-4 xl:grid-cols-[minmax(0,.9fr)_minmax(360px,1.1fr)]">
      <div className="rounded-[1.5rem] border border-white/[0.08] bg-white/[0.035] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Luồng sự cố</p>
            <h2 className="mt-1 text-xl font-black text-white">Sự cố cần theo dõi</h2>
          </div>
          <div className="flex rounded-full bg-white/[0.06] p-1">
            {(["all", "critical", "warning"] as const).map((item) => (
              <button key={item} type="button" onClick={() => setFilter(item)} className={`rounded-full px-3 py-1.5 text-xs font-bold capitalize ${filter === item ? "bg-white text-slate-950" : "text-slate-400"}`}>
                {filterLabels[item]}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-5 grid gap-2">
          {visibleIncidents.map((incident) => (
            <button key={incident.id} type="button" onClick={() => setSelectedId(incident.id)} className={`grid grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-2xl border p-3 text-left transition ${selected?.id === incident.id ? "border-cinema-amber/40 bg-cinema-amber/10" : "border-white/[0.06] bg-black/20 hover:bg-white/[0.055]"}`}>
              <span className={`mt-1 h-2.5 w-2.5 rounded-full ${severityDotClass[incident.severity]}`} />
              <span className="min-w-0">
                <span className="block truncate text-sm font-black text-white">{incident.title}</span>
                <span className="mt-1 block text-xs text-slate-500">{incident.area} • {formatRelativeMinutes(incident.timestamp, snapshot.generatedAt)}</span>
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-[1.5rem] border border-white/[0.08] bg-[linear-gradient(180deg,rgba(20,24,34,.92),rgba(9,11,16,.96))] p-5">
        {selected ? (
          <>
            <StatusPill severity={selected.severity}>{selected.area}</StatusPill>
            <h3 className="mt-5 text-3xl font-black leading-tight text-white">{selected.title}</h3>
            <p className="mt-4 text-sm leading-7 text-slate-300">{selected.detail}</p>
            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              {snapshot.sourceSignals.map((signal) => (
                <article key={signal.id} className="rounded-2xl border border-white/[0.06] bg-black/20 p-3">
                  <p className="text-[11px] font-bold uppercase tracking-[0.13em] text-slate-500">{signal.label}</p>
                  <p className="mt-2 text-lg font-black text-white">{signal.value}</p>
                </article>
              ))}
            </div>
          </>
        ) : (
          <p className="text-sm text-slate-400">Không có sự cố nào trong ảnh chụp hiện tại.</p>
        )}
      </div>
    </section>
  );
}

function FixPlanPanel({ snapshot }: { snapshot: AdminDashboardSnapshot }) {
  return (
    <section className="rounded-[1.5rem] border border-white/[0.08] bg-white/[0.035] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Kế hoạch sửa lỗi</p>
          <h2 className="mt-1 text-xl font-black text-white">Việc cần làm để fix nhanh</h2>
        </div>
        <span className="text-xs font-semibold text-slate-500">{snapshot.fixPlans.length} mục ưu tiên</span>
      </div>
      <div className="mt-5 grid gap-3 lg:grid-cols-2">
        {snapshot.fixPlans.map((plan) => (
          <article key={plan.id} className="rounded-2xl border border-white/[0.07] bg-black/20 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="rounded-full border border-cinema-amber/25 bg-cinema-amber/10 px-3 py-1 text-xs font-black text-cinema-amber">
                {plan.priority}
              </span>
              <span className="text-xs font-bold uppercase tracking-[0.14em] text-slate-500">{plan.area}</span>
            </div>
            <h3 className="mt-3 text-base font-black text-white">{plan.title}</h3>
            <p className="mt-2 text-sm leading-6 text-slate-300">{plan.evidence}</p>
            <p className="mt-3 rounded-xl bg-white/[0.04] p-3 text-xs leading-5 text-slate-400">{plan.nextStep}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

export function AdminDashboardPage() {
  const { user, loading: authLoading } = useAuth();
  const runtimeStatus = useRuntimeStatus();
  const cloudSyncStatus = useCloudSyncStatus();
  const [downloads, setDownloads] = useState(() => getOfflineDownloads());
  const [diagnosticEvents, setDiagnosticEvents] = useState(() => getAdminDiagnosticEvents());
  const [copyState, setCopyState] = useState("");
  const [bugReportText, setBugReportText] = useState("");
  const snapshot = useMemo(
    () => buildAdminDashboardSnapshot({ runtimeStatus, cloudSyncStatus, downloads, diagnosticEvents }),
    [cloudSyncStatus, diagnosticEvents, downloads, runtimeStatus]
  );
  const isAdminUser = user?.app_metadata?.role === "admin";

  useEffect(() => {
    const syncDownloads = () => setDownloads(getOfflineDownloads());
    syncDownloads();
    return onOfflineDownloadsUpdated(syncDownloads);
  }, []);

  useEffect(() => {
    const syncDiagnostics = () => setDiagnosticEvents(getAdminDiagnosticEvents());
    syncDiagnostics();
    return subscribeAdminDiagnostics(syncDiagnostics);
  }, []);

  const copyBugReport = async () => {
    const bundle = createAdminDiagnosticBundle({
      runtimeStatus,
      cloudSyncStatus,
      downloads,
    });
    const payload = JSON.stringify(bundle, null, 2);

    setBugReportText(payload);
    if (await copyTextToClipboard(payload)) {
      setCopyState("Đã sao chép báo cáo lỗi");
      return;
    }
    setCopyState("Không thể sao chép tự động, báo cáo lỗi đã hiện bên dưới");
  };
  const copyFixPrompt = async (plan: AdminDashboardSnapshot["fixPlans"][number]) => {
    const bundle = createAdminDiagnosticBundle({
      runtimeStatus,
      cloudSyncStatus,
      downloads,
    });
    const prompt = [
      "Hãy fix lỗi CyPhim sau theo hướng hẹp, có test hồi quy và không đụng file không liên quan.",
      "",
      `Ưu tiên: ${plan.priority}`,
      `Khu vực: ${plan.area}`,
      `Lỗi: ${plan.title}`,
      `Bằng chứng: ${plan.evidence}`,
      `Bước xử lý đề xuất: ${plan.nextStep}`,
      "",
      "Báo cáo lỗi:",
      JSON.stringify(bundle, null, 2),
    ].join("\n");

    setBugReportText(prompt);
    if (await copyTextToClipboard(prompt)) {
      setCopyState("Đã sao chép prompt fix lỗi");
      return;
    }
    setCopyState("Không thể sao chép tự động, prompt đã hiện bên dưới");
  };
  const scrollToSection = (sectionId: string) => {
    document.getElementById(sectionId)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  if (authLoading) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-10">
        <div className="cp-detail-section p-5 text-sm text-slate-300">Đang kiểm tra quyền admin...</div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/auth?returnTo=%2Fadmin" replace />;
  }

  if (!isAdminUser) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-10">
        <div className="cp-detail-section p-6">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-cinema-amber">Admin only</p>
          <h1 className="mt-2 text-2xl font-black text-white">Tài khoản chưa có quyền admin</h1>
          <p className="mt-3 text-sm leading-6 text-slate-300">
            Route này chỉ mở cho tài khoản có `app_metadata.role=admin`. Sau khi cấp quyền, hãy đăng xuất và đăng nhập lại để refresh session.
          </p>
          <Link to="/" className="cp-btn cp-btn-primary mt-5 inline-flex text-sm">Về app</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_15%_0%,rgba(229,9,20,.18),transparent_24%),radial-gradient(circle_at_86%_8%,rgba(216,162,76,.16),transparent_22%),linear-gradient(180deg,#070911_0%,#0b0f18_46%,#070911_100%)] text-cinema-text">
      <div className="mx-auto flex w-full max-w-[1540px] gap-4 px-4 py-4 sm:px-6 lg:px-8">
        <aside className="sticky top-[calc(var(--cp-titlebar-offset)+1rem)] hidden h-[calc(100vh-var(--cp-titlebar-offset)-2rem)] w-64 shrink-0 rounded-[1.6rem] border border-white/[0.08] bg-black/30 p-4 shadow-panel backdrop-blur-xl xl:block">
          <Link to="/" className="cp-brand-mark">
            <span className="cp-brand-copy">
              <span className="cp-brand-wordmark"><span className="cp-brand-wordmark__accent">Cy</span>Phim</span>
              <span className="cp-brand-submark">Bảng điều phối</span>
            </span>
          </Link>
          <nav className="mt-8 grid gap-2 text-sm font-bold text-slate-300">
            {[
              { label: "Tổng quan", sectionId: "tong-quan" },
              { label: "Tầng chạy", sectionId: "runtime" },
              { label: "Đồng bộ đám mây", sectionId: "cloud" },
              { label: "Command palette", sectionId: "dieu-phoi-fix" },
              { label: "Pipeline phát", sectionId: "phat-phim" },
              { label: "Kế hoạch fix", sectionId: "ke-hoach-fix" },
            ].map((item) => (
              <button key={item.sectionId} type="button" onClick={() => scrollToSection(item.sectionId)} className="rounded-2xl border border-white/[0.06] bg-white/[0.035] px-4 py-3 text-left hover:bg-white/[0.07]">
                {item.label}
              </button>
            ))}
          </nav>
          <div className="mt-auto pt-8">
            <p className="rounded-2xl border border-cinema-amber/20 bg-cinema-amber/10 p-3 text-xs leading-5 text-cinema-amber">
              Bảng này có thể ghi report lỗi khi tài khoản được cấp app_metadata.role=admin. Dữ liệu người dùng vẫn không bị sửa ở bản này.
            </p>
          </div>
        </aside>

        <main className="min-w-0 flex-1 space-y-4">
          <header className="flex flex-wrap items-center justify-between gap-3 rounded-[1.35rem] border border-white/[0.08] bg-black/25 p-4 backdrop-blur-xl" id="tong-quan">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Bảng điều phối admin</p>
              <p className="mt-1 text-sm text-slate-300">Kiểm soát lỗi • Android và máy tính</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill severity={snapshot.healthSeverity}>{snapshot.healthLabel}</StatusPill>
              <button type="button" onClick={copyBugReport} className="cp-btn cp-btn-primary min-h-10 px-4 text-sm">
                Sao chép báo cáo lỗi
              </button>
              <Link to="/" className="cp-btn cp-btn-ghost min-h-10 px-4 text-sm">Về app</Link>
            </div>
            {copyState ? <p className="basis-full text-right text-xs font-semibold text-cinema-amber">{copyState}</p> : null}
            {bugReportText && copyState.startsWith("Không thể") ? (
              <textarea
                readOnly
                value={bugReportText}
                className="basis-full rounded-2xl border border-cinema-amber/20 bg-black/30 p-3 text-xs leading-5 text-slate-300"
                rows={5}
                aria-label="Báo cáo lỗi"
              />
            ) : null}
          </header>

          <div id="cloud"><HealthBoard snapshot={snapshot} /></div>
          <div id="dieu-phoi-fix"><AdminCommandWidgets snapshot={snapshot} onCopyFixPrompt={copyFixPrompt} /></div>
          <div id="runtime"><MetricStrip snapshot={snapshot} /></div>
          <div id="phat-phim"><PipelinePanel snapshot={snapshot} /></div>
          <div id="incidents"><IncidentPanel snapshot={snapshot} /></div>
          <div id="ke-hoach-fix"><FixPlanPanel snapshot={snapshot} /></div>
        </main>
      </div>
    </div>
  );
}
