import {
  installAvailableDesktopUpdate,
  openAndroidUpdateDownload,
  useAppUpdateStatus,
} from "../runtime/updates/app-updates";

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
  if (phase === "installing") return "Đang cài";
  if (phase === "installed") return "Đã cài";
  if (phase === "up-to-date") return "Đang mới nhất";
  if (phase === "unsupported") return "Chưa hỗ trợ";
  if (phase === "error") return "Lỗi kiểm tra";
  return "Chờ kiểm tra";
}

export function AppVersionSection() {
  const updateState = useAppUpdateStatus();
  const hasUpdate = updateState.phase === "available";
  const busy = updateState.phase === "downloading" || updateState.phase === "installing";

  const handleUpdateAction = () => {
    if (updateState.platform === "android") {
      void openAndroidUpdateDownload();
      return;
    }

    void installAvailableDesktopUpdate();
  };

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-white">Phiên bản ứng dụng</p>
          <p className="mt-1 text-sm text-slate-400">
            Kiểm tra tự động khi mở app. Android tải APK từ release public, desktop dùng Tauri updater.
          </p>
        </div>
        <span className={`cp-chip ${hasUpdate ? "cp-chip-active" : "cp-chip-soft"}`}>
          {getStatusLabel(updateState.phase)}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        <span className="cp-chip">Hiện tại {updateState.currentVersion || "unknown"}</span>
        {updateState.latestVersion && <span className="cp-chip cp-chip-active">Mới {updateState.latestVersion}</span>}
        <span className="cp-chip">Lần kiểm tra {formatLastChecked(updateState.lastCheckedAt)}</span>
      </div>

      {updateState.errorMessage && (
        <p className="mt-3 text-sm text-amber-300">{updateState.errorMessage}</p>
      )}

      {(hasUpdate || busy) && (
        <button
          type="button"
          onClick={handleUpdateAction}
          disabled={busy}
          className="cp-btn cp-btn-primary mt-3 text-sm"
        >
          {updateState.platform === "android"
            ? "Tải APK mới"
            : busy
              ? `Đang xử lý ${updateState.downloadProgress}%`
              : "Cài bản mới"}
        </button>
      )}
    </div>
  );
}
