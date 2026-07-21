import {
  checkForAppUpdate,
  installAvailableDesktopUpdate,
  openAppUpdateReleasePage,
  openAndroidUpdateDownload,
  useAppUpdateStatus,
} from "../runtime/updates/app-updates";
import { useRuntimeStatus } from "../runtime/status/runtime-status";

function formatLastChecked(value: number | null): string {
  if (!value) return "Chưa kiểm tra";
  return new Date(value).toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getStatusLabel(phase: string): string {
  if (phase === "checking") return "Đang kiểm tra";
  if (phase === "available") return "Có bản mới";
  if (phase === "downloading") return "Đang tải";
  if (phase === "verifying") return "Đang xác minh";
  if (phase === "ready") return "Sẵn sàng cài";
  if (phase === "installing") return "Đang cài";
  if (phase === "permission-required") return "Cần quyền cài đặt";
  if (phase === "installed") return "Đã cài";
  if (phase === "up-to-date") return "Đang mới nhất";
  if (phase === "unsupported") return "Chưa hỗ trợ";
  if (phase === "error") return "Lỗi kiểm tra";
  return "Chờ kiểm tra";
}

export function AppVersionSection() {
  const updateState = useAppUpdateStatus();
  const runtimeStatus = useRuntimeStatus();
  const hasUpdate = ["available", "downloading", "verifying", "ready", "permission-required"]
    .includes(updateState.phase);
  const isChecking = updateState.phase === "checking";
  const busy = isChecking || ["downloading", "verifying", "installing"].includes(updateState.phase);
  const isAndroidDevice = runtimeStatus?.config.device === "android";
  const hasAndroidDownloadLink = isAndroidDevice && Boolean(updateState.apkUrl || updateState.releaseUrl);
  const canInstallAndroid = updateState.platform === "android"
    && ["ready", "permission-required"].includes(updateState.phase);

  const handleUpdateAction = () => {
    if (updateState.platform === "android") {
      void openAndroidUpdateDownload();
      return;
    }

    void installAvailableDesktopUpdate();
  };
  const handleCheckVersion = () => {
    if (!runtimeStatus) return;
    void checkForAppUpdate(runtimeStatus.config);
  };

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-white">Phiên bản ứng dụng</p>
          <p className="mt-1 text-sm text-slate-400">
            Android tự kiểm tra, tải và xác minh APK; desktop dùng Tauri updater.
          </p>
        </div>
        <span className={`cp-chip ${hasUpdate ? "cp-chip-active" : "cp-chip-soft"}`}>
          {getStatusLabel(updateState.phase)}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        <span className="cp-chip">Hiện tại {updateState.currentVersion || "unknown"}</span>
        {updateState.latestVersion && <span className="cp-chip cp-chip-active">Mới {updateState.latestVersion}</span>}
        {updateState.phase === "downloading" && (
          <span className="cp-chip">Đã tải {updateState.downloadProgress}%</span>
        )}
        <span className="cp-chip">Lần kiểm tra {formatLastChecked(updateState.lastCheckedAt)}</span>
      </div>

      {updateState.errorMessage && (
        <p className="mt-3 text-sm text-amber-300">{updateState.errorMessage}</p>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={handleCheckVersion}
          disabled={!runtimeStatus || busy}
          className="cp-btn cp-btn-ghost text-sm"
        >
          {isChecking ? "Đang kiểm tra..." : "Kiểm tra phiên bản"}
        </button>
        {(canInstallAndroid || (updateState.platform !== "android" && (hasUpdate || busy))) && (
          <button
            type="button"
            onClick={handleUpdateAction}
            disabled={busy}
            className="cp-btn cp-btn-primary text-sm"
          >
            {updateState.platform === "android"
              ? updateState.phase === "permission-required" ? "Cho phép cài đặt" : "Cài bản mới"
              : busy
                ? `Đang xử lý ${updateState.downloadProgress}%`
                : "Cài bản mới"}
          </button>
        )}
        {hasAndroidDownloadLink && (
          <button
            type="button"
            onClick={() => void openAppUpdateReleasePage()}
            className="cp-btn cp-btn-ghost text-sm"
          >
            Mở release
          </button>
        )}
      </div>
    </div>
  );
}
