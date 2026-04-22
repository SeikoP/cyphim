import { useEffect, useState } from "react";
import { UI_CLASSNAMES } from "../lib/ui-config";
import { type NotificationPrefKey, getLocalNotificationPrefs, updateAndSyncNotificationPref } from "../services/notification-prefs";

type PrefKey = NotificationPrefKey;

const PREF_LABELS: Record<PrefKey, { title: string; desc: string }> = {
    new_episodes: {
        title: "Thông báo tập mới",
        desc: "Nhận gợi ý khi phim bạn theo dõi có tập mới.",
    },
    trending_picks: {
        title: "Gợi ý thịnh hành",
        desc: "Nhận đề xuất phim đang nổi bật theo xu hướng.",
    },
    email_digest: {
        title: "Email tổng hợp",
        desc: "Nhận email tổng hợp nội dung mới theo tuần.",
    },
    push_enabled: {
        title: "Thông báo đẩy",
        desc: "Cho phép hiển thị thông báo đẩy trên ứng dụng.",
    },
};

export function NotificationPrefsPanel() {
    const [prefs, setPrefs] = useState(getLocalNotificationPrefs());
    const [savingKey, setSavingKey] = useState<PrefKey | "">("");

    useEffect(() => {
        setPrefs(getLocalNotificationPrefs());
    }, []);

    const onToggle = async (key: PrefKey) => {
        const nextValue = !prefs[key];
        setPrefs((prev) => ({ ...prev, [key]: nextValue }));
        setSavingKey(key);
        await updateAndSyncNotificationPref(key, nextValue);
        setSavingKey("");
    };

    return (
        <div className="space-y-3">
            {Object.keys(PREF_LABELS).map((k, index) => {
                const key = k as PrefKey;
                const active = prefs[key];
                return (
                    <div key={key} className={`cp-reveal rounded-xl p-3 ${UI_CLASSNAMES.card}`} style={{ animationDelay: `${40 + index * 45}ms` }}>
                        <div className="flex items-start justify-between gap-3">
                            <div>
                                <p className="text-sm font-semibold text-white">{PREF_LABELS[key].title}</p>
                                <p className="mt-1 text-xs text-slate-400">{PREF_LABELS[key].desc}</p>
                            </div>
                            <button
                                type="button"
                                onClick={() => onToggle(key)}
                                disabled={savingKey === key}
                                className={`cp-btn min-w-[108px] text-xs ${active ? "cp-btn-primary" : "cp-btn-ghost"}`}
                            >
                                {savingKey === key ? "Đang lưu..." : active ? "Đang bật" : "Đang tắt"}
                            </button>
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
