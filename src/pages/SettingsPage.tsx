import { useState } from "react";
import { NotificationPrefsPanel } from "../components/NotificationPrefsPanel";
import { SettingsPanel } from "../components/SettingsPanel";
import { useAuth } from "../contexts/AuthContext";
import { UI_CLASSNAMES } from "../lib/ui-config";
import { syncCloudLibrary } from "../services/cloud";

export function SettingsPage() {
    const { user } = useAuth();
    const [syncing, setSyncing] = useState(false);
    const [syncMessage, setSyncMessage] = useState("");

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

    return (
        <section className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-8">
            <div className={`cp-reveal p-4 sm:p-5 ${UI_CLASSNAMES.sectionPanel}`}>
                <h1 className="cp-title-page">Cài đặt</h1>
                <p className="cp-subtitle mt-1">Quản lý tuỳ chọn phát video và thông báo đồng bộ trên nhiều thiết bị.</p>
            </div>

            {/* Cloud Sync Panel */}
            {user && (
                <div className="cp-panel cp-reveal p-4 sm:p-5" style={{ animationDelay: "30ms" }}>
                    <h2 className="cp-title-section mb-3">Đồng bộ Cloud</h2>
                    <p className="text-sm text-slate-400 mb-3">
                        Đăng nhập: <span className="text-white">{user.email}</span>
                    </p>
                    <button
                        type="button"
                        onClick={handleManualSync}
                        disabled={syncing}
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

            <div className="grid gap-4 lg:grid-cols-2">
                <div className="cp-panel cp-reveal p-4 sm:p-5" style={{ animationDelay: "60ms" }}>
                    <h2 className="cp-title-section mb-3">Tùy chọn phát video</h2>
                    <SettingsPanel compact={false} />
                </div>

                <div className="cp-panel cp-reveal p-4 sm:p-5" style={{ animationDelay: "110ms" }}>
                    <h2 className="cp-title-section mb-3">Tùy chọn thông báo</h2>
                    <NotificationPrefsPanel />
                </div>
            </div>
        </section>
    );
}
