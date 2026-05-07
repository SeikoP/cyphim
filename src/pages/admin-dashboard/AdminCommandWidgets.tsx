import { useState } from "react";
import type { AdminDashboardSnapshot } from "../../services/admin-dashboard";
import { AdminCommandPalette } from "./AdminCommandPalette";

type FixPlan = AdminDashboardSnapshot["fixPlans"][number];

const priorityClass: Record<FixPlan["priority"], string> = {
  P0: "border-red-400/35 bg-red-500/12 text-red-100",
  P1: "border-amber-300/35 bg-amber-300/10 text-amber-100",
  P2: "border-emerald-300/30 bg-emerald-300/10 text-emerald-100",
};

function buildPlatformLoad(snapshot: AdminDashboardSnapshot): Array<{
  id: string;
  label: string;
  score: number;
  status: string;
  detail: string;
}> {
  const failedSyncCount = snapshot.syncRows.filter((row) => row.severity === "critical").length;
  const degradedPipelineCount = snapshot.pipelineStages.filter((stage) => stage.state !== "ready").length;
  const warningSignalCount = snapshot.sourceSignals.filter((signal) => signal.severity !== "ok").length;

  return [
    {
      id: "android",
      label: "Android",
      score: Math.max(18, snapshot.healthScore - degradedPipelineCount * 10 - warningSignalCount * 6),
      status: degradedPipelineCount > 0 ? "Cần theo dõi phát native/offline" : "Luồng Android ổn",
      detail: `${degradedPipelineCount} điểm pipeline cần chú ý`,
    },
    {
      id: "desktop",
      label: "Máy tính",
      score: Math.max(18, snapshot.healthScore - failedSyncCount * 12),
      status: failedSyncCount > 0 ? "Cần xử lý đồng bộ cloud" : "Luồng máy tính ổn",
      detail: `${failedSyncCount} miền đồng bộ lỗi nghiêm trọng`,
    },
  ];
}

function scoreColor(score: number): string {
  if (score >= 82) return "from-emerald-300 to-cyan-300";
  if (score >= 62) return "from-amber-300 to-orange-300";
  return "from-red-300 to-rose-300";
}

export function AdminCommandWidgets({
  snapshot,
  onCopyFixPrompt,
}: {
  snapshot: AdminDashboardSnapshot;
  onCopyFixPrompt: (plan: FixPlan) => void;
}) {
  const [selectedPlanId, setSelectedPlanId] = useState(snapshot.fixPlans[0]?.id || "");
  const selectedPlan = snapshot.fixPlans.find((plan) => plan.id === selectedPlanId) || snapshot.fixPlans[0];
  const platformLoad = buildPlatformLoad(snapshot);

  return (
    <section className="grid gap-4 xl:grid-cols-[minmax(0,1.08fr)_minmax(360px,.92fr)]">
      <div className="rounded-[1.55rem] border border-white/[0.08] bg-[linear-gradient(135deg,rgba(255,255,255,.06),rgba(255,255,255,.025))] p-5 shadow-soft">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Bản đồ lỗi theo nền tảng</p>
            <h2 className="mt-1 text-xl font-black text-white">Nhìn nhanh Android và máy tính</h2>
          </div>
          <span className="rounded-full border border-cinema-amber/25 bg-cinema-amber/10 px-3 py-1 text-xs font-bold text-cinema-amber">
            cập nhật trực tiếp
          </span>
        </div>

        <div className="mt-5 grid gap-3 md:grid-cols-2">
          {platformLoad.map((platform) => (
            <article key={platform.id} className="rounded-2xl border border-white/[0.07] bg-black/24 p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-black text-white">{platform.label}</h3>
                  <p className="mt-1 text-xs text-slate-500">{platform.detail}</p>
                </div>
                <span className="text-3xl font-black text-white">{platform.score}</span>
              </div>
              <div className="mt-4 h-3 overflow-hidden rounded-full bg-white/[0.06]">
                <div
                  className={`h-full rounded-full bg-gradient-to-r ${scoreColor(platform.score)}`}
                  style={{ width: `${platform.score}%` }}
                />
              </div>
              <p className="mt-3 text-sm leading-6 text-slate-300">{platform.status}</p>
            </article>
          ))}
        </div>

        <div className="mt-4 grid gap-2 sm:grid-cols-4">
          {["Bắt lỗi", "Khoanh vùng", "Gửi Codex", "Fix + test"].map((step, index) => (
            <div key={step} className="rounded-2xl border border-white/[0.06] bg-white/[0.035] p-3">
              <span className="text-xs font-black text-cinema-amber">0{index + 1}</span>
              <p className="mt-2 text-sm font-bold text-white">{step}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-[1.55rem] border border-white/[0.08] bg-black/28 p-5 shadow-soft">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Trung tâm fix nhanh</p>
            <h2 className="mt-1 text-xl font-black text-white">Chọn lỗi rồi gửi prompt</h2>
          </div>
          <span className="rounded-full border border-white/[0.08] bg-white/[0.04] px-3 py-1 text-xs font-bold text-slate-300">
            {snapshot.fixPlans.length} mục
          </span>
        </div>

        <div className="mt-5 grid gap-2">
          {snapshot.fixPlans.slice(0, 4).map((plan) => (
            <button
              key={plan.id}
              type="button"
              onClick={() => setSelectedPlanId(plan.id)}
              className={`rounded-2xl border p-3 text-left transition ${selectedPlan?.id === plan.id ? "border-cinema-amber/45 bg-cinema-amber/10" : "border-white/[0.06] bg-white/[0.035] hover:bg-white/[0.07]"}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`rounded-full border px-2.5 py-1 text-[11px] font-black ${priorityClass[plan.priority]}`}>
                  {plan.priority}
                </span>
                <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">{plan.area}</span>
              </div>
              <p className="mt-2 line-clamp-2 text-sm font-black text-white">{plan.title}</p>
            </button>
          ))}
        </div>

        {selectedPlan ? (
          <div className="mt-4 rounded-2xl border border-white/[0.07] bg-[#070b14]/80 p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.15em] text-slate-500">Bằng chứng</p>
            <p className="mt-2 text-sm leading-6 text-slate-300">{selectedPlan.evidence}</p>
            <p className="mt-4 text-xs font-semibold uppercase tracking-[0.15em] text-slate-500">Bước xử lý</p>
            <p className="mt-2 text-sm leading-6 text-slate-300">{selectedPlan.nextStep}</p>
            <button type="button" onClick={() => onCopyFixPrompt(selectedPlan)} className="cp-btn cp-btn-primary mt-4 w-full justify-center text-sm">
              Sao chép prompt fix lỗi này
            </button>
          </div>
        ) : null}
      </div>
      <div className="xl:col-span-2">
        <AdminCommandPalette snapshot={snapshot} selectedPlan={selectedPlan} />
      </div>
    </section>
  );
}
