import { useMemo, useState } from "react";
import { useRuntimeStatus } from "../runtime/status/runtime-status";
import {
  checkForAppUpdate,
  installAvailableDesktopUpdate,
  openAppUpdateReleasePage,
  openAndroidUpdateDownload,
  useAppUpdateStatus,
  type AppUpdateState,
} from "../runtime/updates/app-updates";

function formatUpdateDate(value: string): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function getPrimaryActionLabel(state: AppUpdateState): string {
  if (state.phase === "error") return "Thử lại";
  if (state.platform === "android") {
    if (state.phase === "downloading") return `Đang tải ${state.downloadProgress}%`;
    if (state.phase === "verifying") return "Đang xác minh...";
    if (state.phase === "installing") return "Đang cài...";
    if (state.phase === "permission-required") return "Mở cài đặt quyền";
    if (state.phase === "ready") return "Cho phép và cài đặt";
    return "Đang chuẩn bị...";
  }
  if (state.phase === "downloading") return `Đang tải ${state.downloadProgress}%`;
  if (state.phase === "installing") return "Đang cài...";
  return "Cài bản mới";
}

export function AppUpdatePrompt() {
  const updateState = useAppUpdateStatus();
  const runtimeStatus = useRuntimeStatus();
  const [dismissedVersion, setDismissedVersion] = useState("");
  const shouldShow =
    updateState.phase === "available" ||
    updateState.phase === "downloading" ||
    updateState.phase === "verifying" ||
    updateState.phase === "ready" ||
    updateState.phase === "installing" ||
    updateState.phase === "permission-required" ||
    updateState.phase === "installed" ||
    // Đã tìm thấy bản mới nhưng tải/cài thất bại: phải báo cho người dùng thay vì im lặng.
    (updateState.phase === "error" && Boolean(updateState.latestVersion));
  const latestVersion = updateState.latestVersion || "";
  const isDismissed = Boolean(latestVersion && dismissedVersion === latestVersion);
  const releaseDate = useMemo(() => formatUpdateDate(updateState.releaseDate), [updateState.releaseDate]);
  const busy = ["downloading", "verifying", "installing"].includes(updateState.phase)
    || (updateState.platform === "android" && updateState.phase === "available");

  if (!shouldShow || isDismissed) return null;

  const isFailed = updateState.phase === "error";
  const handleRetry = () => {
    if (runtimeStatus) void checkForAppUpdate(runtimeStatus.config);
  };
  const handlePrimaryAction = () => {
    if (isFailed) {
      handleRetry();
      return;
    }
    if (updateState.platform === "android") {
      void openAndroidUpdateDownload();
      return;
    }

    void installAvailableDesktopUpdate();
  };

  return (
    <aside
      role={updateState.phase === "permission-required" ? "dialog" : undefined}
      aria-modal={updateState.phase === "permission-required" ? true : undefined}
      aria-live="polite"
      className={`fixed left-4 right-4 z-50 mx-auto max-w-md rounded-2xl border border-sky-400/30 bg-slate-950/95 p-4 text-sm text-slate-200 shadow-2xl shadow-black/35 backdrop-blur md:left-auto md:mx-0 ${
        updateState.platform === "android" ? "bottom-20" : "bottom-4"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="cp-eyebrow text-sky-200">Bản cập nhật</p>
          <h2 className="mt-1 text-base font-semibold text-white">
            {isFailed
              ? `Chưa cập nhật được CyPhim ${latestVersion}`
              : updateState.phase === "permission-required"
              ? "Cần quyền để cài bản cập nhật"
              : `CyPhim ${latestVersion || "mới"} đã sẵn sàng`}
          </h2>
        </div>
        {(updateState.phase === "available" || updateState.phase === "ready" || isFailed) && latestVersion && (
          <button
            type="button"
            onClick={() => setDismissedVersion(latestVersion)}
            className="rounded-full border border-white/10 px-2 py-1 text-xs text-slate-300 transition hover:border-white/25 hover:text-white"
          >
            Để sau
          </button>
        )}
      </div>

      <p className="mt-2 text-sm text-slate-300">
        {isFailed
          ? updateState.errorMessage || "Đã có lỗi khi tải hoặc cài bản cập nhật."
          : updateState.platform === "android"
          ? updateState.phase === "permission-required"
            ? "APK đã tải và xác minh. Hãy bật quyền cài ứng dụng cho CyPhim trong mục quyền truy cập đặc biệt."
            : "CyPhim tự tải và xác minh APK; bạn chỉ cần xác nhận cài đặt khi Android yêu cầu."
          : "App sẽ tải gói cập nhật đã ký và cài đặt bằng Tauri updater."}
      </p>

      {updateState.phase === "permission-required" && (
        <p className="mt-3 rounded-xl border border-amber-300/25 bg-amber-300/10 p-3 text-xs leading-5 text-amber-100">
          Quyền cần cấp: <strong>Cài ứng dụng không rõ nguồn gốc</strong>.
          Đây là quyền truy cập đặc biệt, không nằm trong danh sách quyền thông thường. Android sẽ mở đúng màn hình để bạn bật cho CyPhim.
        </p>
      )}

      {updateState.releaseNotes && (
        <p className="mt-2 line-clamp-3 whitespace-pre-line text-xs leading-5 text-slate-400">
          {updateState.releaseNotes}
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        {updateState.currentVersion && <span className="cp-chip">Hiện tại {updateState.currentVersion}</span>}
        {latestVersion && <span className="cp-chip cp-chip-active">Mới {latestVersion}</span>}
        {releaseDate && <span className="cp-chip">{releaseDate}</span>}
      </div>

      {["downloading", "verifying"].includes(updateState.phase) && (
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-sky-400 transition-[width]"
            style={{ width: `${Math.max(4, updateState.downloadProgress)}%` }}
          />
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={handlePrimaryAction}
          disabled={busy}
          className="cp-btn cp-btn-primary text-sm"
        >
          {getPrimaryActionLabel(updateState)}
        </button>
        {updateState.releaseUrl && (
          <button
            type="button"
            onClick={() => void openAppUpdateReleasePage()}
            className="cp-btn cp-btn-ghost text-sm"
          >
            Mở release
          </button>
        )}
      </div>
    </aside>
  );
}
