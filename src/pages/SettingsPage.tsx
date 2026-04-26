import { useState } from "react";
import { NotificationPrefsPanel } from "../components/NotificationPrefsPanel";
import { SettingsPanel } from "../components/SettingsPanel";
import { useAuth } from "../contexts/AuthContext";
import { clearRuntimeCacheScope, type RuntimeCacheScope } from "../runtime/cache/cache-scopes";
import { resetOperationRecoveryState, useOperationRecoveryStatus } from "../runtime/recovery/operation-recovery";
import { getPlaybackRecoverySnapshot, resetPlaybackRecoveryState } from "../runtime/recovery/playback-recovery";
import { useSchedulerStatus } from "../runtime/scheduler/use-scheduler-status";
import { STORAGE_POLICY } from "../runtime/storage/storage-policy";
import { useRuntimeStatus } from "../runtime/status/runtime-status";
import { clearPlaybackCaches } from "../services/cache-manager";
import { syncCloudLibrary } from "../services/cloud";

export function SettingsPage() {
    const { user } = useAuth();
    const runtimeStatus = useRuntimeStatus();
    const schedulerTasks = useSchedulerStatus();
    const recoveryStates = useOperationRecoveryStatus();
    const [syncing, setSyncing] = useState(false);
    const [syncMessage, setSyncMessage] = useState("");
    const [cacheMessage, setCacheMessage] = useState("");
    const [recoveryMessage, setRecoveryMessage] = useState("");
    const [operationRecoveryMessage, setOperationRecoveryMessage] = useState("");
    const [androidTab, setAndroidTab] = useState<"device" | "account">("device");
    const recoveryEntries = Object.entries(getPlaybackRecoverySnapshot());
    const isAndroidCompact = runtimeStatus?.config.uiProfile === "android-compact";

    const handleManualSync = async () => {
        if (!user) {
            setSyncMessage("Bạn cần đăng nhập để sync dữ liệu");
            return;
        }

        setSyncing(true);
        setSyncMessage("Đang đồng bộ...");

        try {
            await syncCloudLibrary();
            setSyncMessage("✓ Đồng bộ thành công!");
        } catch (error) {
            setSyncMessage("✗ Đồng bộ thất bại: " + (error instanceof Error ? error.message : "Unknown error"));
        } finally {
            setSyncing(false);
            setTimeout(() => setSyncMessage(""), 3000);
        }
    };

    const handleClearPlaybackCache = () => {
        if (!window.confirm("Xóa cache nguồn phát cũ và làm mới dữ liệu xem tiếp?")) {
            return;
        }

        clearPlaybackCaches();
        setCacheMessage("Đã xóa cache phát video. Những lần xem lại tiếp theo sẽ lấy nguồn mới từ API.");
        window.setTimeout(() => setCacheMessage(""), 4000);
    };

    const handleResetPlaybackRecovery = () => {
        resetPlaybackRecoveryState();
        setRecoveryMessage("Đã xóa trạng thái recovery của player.");
        window.setTimeout(() => setRecoveryMessage(""), 4000);
    };

    const handleClearRuntimeCacheScope = (scope: RuntimeCacheScope) => {
        const scopeLabels: Record<RuntimeCacheScope, string> = {
            playback: "playback",
            tmdb: "TMDB",
            ophim: "OPhim",
            all: "toàn bộ",
        };
        clearRuntimeCacheScope(scope);
        setCacheMessage(`Đã xóa cache ${scopeLabels[scope]}. Dữ liệu sẽ được nạp lại ở lần truy cập tiếp theo.`);
        window.setTimeout(() => setCacheMessage(""), 4000);
    };

    const handleResetOperationRecovery = () => {
        resetOperationRecoveryState();
        setOperationRecoveryMessage("Đã xóa trạng thái recovery của cloud sync và offline download.");
        window.setTimeout(() => setOperationRecoveryMessage(""), 4000);
    };

    return (
        <section className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-8">
            <div className="cp-detail-section cp-reveal p-5 sm:p-6">
                <h1 className="cp-title-page">Cài đặt</h1>
                <p className="cp-subtitle mt-1">Quản lý tuỳ chọn phát video và thông báo đồng bộ trên nhiều thiết bị.</p>
                {runtimeStatus && (
                    <div className="cp-stat-grid mt-5">
                        <article className="cp-stat-card">
                            <p className="cp-stat-label">Cloud</p>
                            <p className="cp-stat-value">{runtimeStatus.config.cloudEnabled ? "On" : "Off"}</p>
                        </article>
                        <article className="cp-stat-card">
                            <p className="cp-stat-label">Offline</p>
                            <p className="cp-stat-value">{runtimeStatus.capabilities.offlineDownload ? "Ready" : "No"}</p>
                        </article>
                        <article className="cp-stat-card">
                            <p className="cp-stat-label">Issues</p>
                            <p className="cp-stat-value">{runtimeStatus.issues.length}</p>
                        </article>
                    </div>
                )}
            </div>

            {runtimeStatus && (
                <div className="cp-detail-section cp-reveal p-4 sm:p-5" style={{ animationDelay: "20ms" }}>
                    <h2 className="cp-title-section mb-3">Runtime</h2>
                    <div className="flex flex-wrap gap-2 text-xs">
                        <span className="cp-chip">Mode: {runtimeStatus.config.mode}</span>
                        <span className="cp-chip">Device: {runtimeStatus.config.device}</span>
                        <span className="cp-chip">Cloud: {runtimeStatus.config.cloudEnabled ? "Bật" : "Suy giảm"}</span>
                        <span className="cp-chip">TMDB: {runtimeStatus.config.tmdbEnabled ? "Bật" : "Tắt"}</span>
                        <span className="cp-chip">Offline: {runtimeStatus.capabilities.offlineDownload ? "Có" : "Không"}</span>
                        <span className="cp-chip">Offline Provider: {runtimeStatus.config.offlineDownloadProvider}</span>
                        <span className="cp-chip">HLS: {runtimeStatus.capabilities.directHls || runtimeStatus.capabilities.nativeHls ? "Có" : "Không"}</span>
                    </div>
                    <p className="mt-3 text-sm text-slate-400">
                        OPhim API: <span className="text-slate-200">{runtimeStatus.config.ophimBaseUrl}</span>
                    </p>
                    <p className="mt-2 text-sm text-slate-400">
                        Offline Resolver: <span className="text-slate-200">{runtimeStatus.config.offlineResolverUrl || "Chưa cấu hình"}</span>
                    </p>
                    {runtimeStatus.config.device === "android" && (
                        <div className="mt-3 rounded-lg border border-sky-500/20 bg-sky-500/10 px-3 py-2 text-sm text-sky-100">
                            Android ưu tiên resolve từ embed để tải file về máy, remux thành MP4/MKV rồi mở bằng ứng dụng khác. Khi chỉ còn HLS/m3u8, app sẽ tải dữ liệu nguồn và cố remux ra file media qua native pipeline.
                        </div>
                    )}
                    {runtimeStatus.issues.length > 0 ? (
                        <div className="mt-3 space-y-2">
                            {runtimeStatus.issues.map((issue) => (
                                <div
                                    key={issue.code}
                                    className={`rounded-lg border px-3 py-2 text-sm ${
                                        issue.severity === "error"
                                            ? "border-red-500/30 bg-red-500/10 text-red-200"
                                            : "border-amber-500/30 bg-amber-500/10 text-amber-100"
                                    }`}
                                >
                                    {issue.message}
                                </div>
                            ))}
                        </div>
                    ) : (
                        <p className="mt-3 text-sm text-emerald-400">
                            Runtime đang ở trạng thái ổn định.
                        </p>
                    )}
                </div>
            )}

            {isAndroidCompact && (
                <div className="cp-detail-section cp-reveal p-3 sm:p-4" style={{ animationDelay: "24ms" }}>
                    <div className="flex gap-2">
                        <button
                            type="button"
                            onClick={() => setAndroidTab("device")}
                            className={`cp-btn flex-1 text-sm ${androidTab === "device" ? "cp-btn-primary" : "cp-btn-ghost"}`}
                        >
                            Thiết bị & tải xuống
                        </button>
                        <button
                            type="button"
                            onClick={() => setAndroidTab("account")}
                            className={`cp-btn flex-1 text-sm ${androidTab === "account" ? "cp-btn-primary" : "cp-btn-ghost"}`}
                        >
                            Tài khoản & dữ liệu
                        </button>
                    </div>
                </div>
            )}

            {/* Cloud Sync Panel */}
            {user && (!isAndroidCompact || androidTab === "account") && (
                <div className="cp-detail-section cp-reveal p-4 sm:p-5" style={{ animationDelay: "30ms" }}>
                    <h2 className="cp-title-section mb-3">Đồng bộ Cloud</h2>
                    <p className="text-sm text-slate-400 mb-3">
                        Đăng nhập: <span className="text-white">{user.email}</span>
                    </p>
                    <button
                        type="button"
                        onClick={handleManualSync}
                        disabled={syncing || (runtimeStatus ? !runtimeStatus.config.cloudEnabled : false)}
                        className="cp-btn cp-btn-primary text-sm"
                    >
                        {syncing ? "Đang đồng bộ..." : "Đồng bộ ngay"}
                    </button>
                    {syncMessage && (
                        <p className={`mt-2 text-sm ${syncMessage.startsWith("✓") ? "text-green-400" : syncMessage.startsWith("✗") ? "text-red-400" : "text-amber-400"}`}>
                            {syncMessage}
                        </p>
                    )}
                </div>
            )}

            {(!isAndroidCompact || androidTab === "device") && (
            <div className="cp-detail-section cp-reveal p-4 sm:p-5" style={{ animationDelay: "45ms" }}>
                <h2 className="cp-title-section mb-3">Cache phát video</h2>
                <p className="mb-3 text-sm text-slate-400">
                    Dùng khi mục xem tiếp hoặc lịch sử mở lại bằng nguồn cũ và phát lỗi. Tác vụ này sẽ xóa cache nguồn phát đã lưu và buộc app lấy link mới từ API.
                </p>
                <button
                    type="button"
                    onClick={handleClearPlaybackCache}
                    className="cp-btn cp-btn-ghost text-sm"
                >
                    Xóa cache phát video
                </button>
                {cacheMessage && (
                    <p className="mt-2 text-sm text-emerald-400">
                        {cacheMessage}
                    </p>
                )}
            </div>
            )}

            {(!isAndroidCompact || androidTab === "device") && (
            <div className="cp-detail-section cp-reveal p-4 sm:p-5" style={{ animationDelay: "48ms" }}>
                <h2 className="cp-title-section mb-3">Quản trị cache runtime</h2>
                <p className="mb-3 text-sm text-slate-400">
                    Xóa cache theo từng vùng dữ liệu khi TMDB, OPhim hoặc dữ liệu tổng hợp bị stale. Phần này không đụng vào lịch sử xem tiếp trừ khi bạn dùng mục cache phát video ở trên.
                </p>
                <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => handleClearRuntimeCacheScope("tmdb")} className="cp-btn cp-btn-ghost text-sm">
                        Xóa cache TMDB
                    </button>
                    <button type="button" onClick={() => handleClearRuntimeCacheScope("ophim")} className="cp-btn cp-btn-ghost text-sm">
                        Xóa cache OPhim
                    </button>
                    <button type="button" onClick={() => handleClearRuntimeCacheScope("all")} className="cp-btn cp-btn-ghost text-sm">
                        Xóa toàn bộ cache runtime
                    </button>
                </div>
                {cacheMessage && (
                    <p className="mt-2 text-sm text-emerald-400">
                        {cacheMessage}
                    </p>
                )}
            </div>
            )}

            {!isAndroidCompact && (
            <div className="cp-detail-section cp-reveal p-4 sm:p-5" style={{ animationDelay: "52ms" }}>
                <h2 className="cp-title-section mb-3">Playback Recovery</h2>
                <p className="mb-3 text-sm text-slate-400">
                    Runtime sẽ tự theo dõi các lỗi phát lặp lại theo từng tập/server. Khi vượt ngưỡng, app sẽ tự xóa cache phát video để ép lấy nguồn mới.
                </p>
                <div className="flex flex-wrap gap-2 text-xs">
                    <span className="cp-chip">Bản ghi lỗi: {recoveryEntries.length}</span>
                </div>
                {recoveryEntries.length > 0 ? (
                    <div className="mt-3 space-y-2">
                        {recoveryEntries.slice(0, 5).map(([key, entry]) => (
                            <div key={key} className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-slate-200">
                                <p className="break-all font-medium">{key}</p>
                                <p className="mt-1 text-xs text-slate-400">
                                    {entry.count} lỗi • {new Date(entry.lastFailureAt).toLocaleString("vi-VN")} • {entry.lastReason}
                                </p>
                            </div>
                        ))}
                    </div>
                ) : (
                    <p className="mt-3 text-sm text-slate-400">Chưa có bản ghi recovery nào.</p>
                )}
                <button
                    type="button"
                    onClick={handleResetPlaybackRecovery}
                    className="cp-btn cp-btn-ghost mt-3 text-sm"
                >
                    Xóa trạng thái recovery
                </button>
                {recoveryMessage && (
                    <p className="mt-2 text-sm text-emerald-400">{recoveryMessage}</p>
                )}
            </div>
            )}

            {!isAndroidCompact && (
            <div className="cp-detail-section cp-reveal p-4 sm:p-5" style={{ animationDelay: "55ms" }}>
                <h2 className="cp-title-section mb-3">Operation Recovery</h2>
                <div className="space-y-2">
                    {recoveryStates.map((entry) => (
                        <div key={entry.operation} className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span className="cp-chip">{entry.operation}</span>
                                <span className="cp-chip">failures: {entry.failures}</span>
                            </div>
                            <p className="mt-2 text-sm text-slate-400">
                                {entry.lastError
                                    ? `Lỗi gần nhất: ${entry.lastError}`
                                    : "Không có lỗi gần đây."}
                            </p>
                            <p className="mt-1 text-xs text-slate-500">
                                {entry.lastFailureAt ? `Failure: ${new Date(entry.lastFailureAt).toLocaleString("vi-VN")}` : "Failure: chưa có"}
                                {" • "}
                                {entry.lastRecoveredAt ? `Recovered: ${new Date(entry.lastRecoveredAt).toLocaleString("vi-VN")}` : "Recovered: chưa có"}
                            </p>
                        </div>
                    ))}
                </div>
                <button
                    type="button"
                    onClick={handleResetOperationRecovery}
                    className="cp-btn cp-btn-ghost mt-3 text-sm"
                >
                    Xóa trạng thái operation recovery
                </button>
                {operationRecoveryMessage && (
                    <p className="mt-2 text-sm text-emerald-400">{operationRecoveryMessage}</p>
                )}
            </div>
            )}

            {!isAndroidCompact && (
            <div className="cp-detail-section cp-reveal p-4 sm:p-5" style={{ animationDelay: "57ms" }}>
                <h2 className="cp-title-section mb-3">Scheduler</h2>
                <p className="mb-3 text-sm text-slate-400">
                    Các task nền đang được runtime scheduler quản lý theo namespace để tránh trùng timer và giúp quan sát vòng đời service.
                </p>
                <div className="flex flex-wrap gap-2 text-xs">
                    <span className="cp-chip">Task đang chạy: {schedulerTasks.length}</span>
                </div>
                {schedulerTasks.length > 0 ? (
                    <div className="mt-3 space-y-2">
                        {schedulerTasks.map((task) => (
                            <div key={task.id} className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-slate-200">
                                <div className="flex flex-wrap items-center gap-2 text-xs">
                                    <span className="cp-chip">{task.namespace}</span>
                                    <span className="cp-chip">{task.kind}</span>
                                    <span className="font-mono text-slate-400">{task.id}</span>
                                </div>
                                <p className="mt-1 text-xs text-slate-500">
                                    Tạo lúc: {new Date(task.createdAt).toLocaleString("vi-VN")}
                                </p>
                            </div>
                        ))}
                    </div>
                ) : (
                    <p className="mt-3 text-sm text-slate-400">Không có task nền nào đang chạy.</p>
                )}
            </div>
            )}

            {!isAndroidCompact && (
            <div className="cp-detail-section cp-reveal p-4 sm:p-5" style={{ animationDelay: "58ms" }}>
                <h2 className="cp-title-section mb-3">Storage Policy</h2>
                <p className="mb-3 text-sm text-slate-400">
                    Các key local chính của app đã được phân loại theo phạm vi sử dụng để runtime quản lý cache, sync cloud và migration nhất quán hơn.
                </p>
                <div className="space-y-2">
                    {STORAGE_POLICY.map((entry) => (
                        <div key={entry.key} className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span className="cp-chip">{entry.scope}</span>
                                <span className="font-mono text-slate-300">{entry.key}</span>
                                {typeof entry.ttlMs === "number" && (
                                    <span className="cp-chip">TTL {Math.round(entry.ttlMs / 60000)}m</span>
                                )}
                            </div>
                            <p className="mt-2 text-sm text-slate-400">{entry.description}</p>
                        </div>
                    ))}
                </div>
            </div>
            )}

            <div className={`grid gap-4 ${isAndroidCompact ? "lg:grid-cols-1" : "lg:grid-cols-2"}`}>
                <div className="cp-detail-section cp-reveal p-4 sm:p-5" style={{ animationDelay: "60ms" }}>
                    <h2 className="cp-title-section mb-3">Tùy chọn phát video</h2>
                    <SettingsPanel compact={Boolean(isAndroidCompact)} />
                </div>

                {(!isAndroidCompact || androidTab === "account") && (
                <div className="cp-detail-section cp-reveal p-4 sm:p-5" style={{ animationDelay: "110ms" }}>
                    <h2 className="cp-title-section mb-3">Tùy chọn thông báo</h2>
                    <NotificationPrefsPanel />
                </div>
                )}
            </div>
        </section>
    );
}
