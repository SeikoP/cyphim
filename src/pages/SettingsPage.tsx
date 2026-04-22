import { NotificationPrefsPanel } from "../components/NotificationPrefsPanel";
import { SettingsPanel } from "../components/SettingsPanel";
import { UI_CLASSNAMES } from "../lib/ui-config";

export function SettingsPage() {
    return (
        <section className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-8">
            <div className={`cp-reveal p-4 sm:p-5 ${UI_CLASSNAMES.sectionPanel}`}>
                <h1 className="cp-title-page">Cài đặt</h1>
                <p className="cp-subtitle mt-1">Quản lý tuỳ chọn phát video và thông báo đồng bộ trên nhiều thiết bị.</p>
            </div>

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
