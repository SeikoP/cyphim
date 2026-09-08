export const UI_CLASSNAMES = {
    headerShell: "cp-header-shell",
    sectionPanel: "cp-panel cp-surface-section",
    heroPanel: "cp-panel cp-surface-hero",
    card: "cp-surface-card",
    cardMuted: "cp-surface-card-muted",
    mediaSurface: "cp-surface-media",
    mediaFrame: "cp-media-frame",
    mediaOverlay: "cp-media-overlay",
    accentBadge: "cp-badge-accent",
    progressTrack: "cp-progress-track",
    progressFill: "cp-progress-fill",
    segmented: "cp-surface-segmented",
    segmentedOptionIdle: "cp-segmented-option-idle",
    segmentedOptionActive: "cp-segmented-option-active",
    glowCard: "cp-glow-card",
    compactInfoCard: "cp-compact-info-card",
    subtleMetaText: "cp-meta-subtle",
    compactGhostButton: "cp-btn cp-btn-ghost min-h-8 min-w-0 px-2 py-0.5 text-[10px]",
    buttonCompact: "cp-btn cp-btn--compact",
    buttonIcon: "cp-btn cp-btn--icon",
};

export const HOME_QUICK_LINKS = [
    { label: "Hành động", href: "/the-loai/hanh-dong" },
    { label: "Tình cảm", href: "/the-loai/tinh-cam" },
    { label: "Hoạt hình", href: "/the-loai/hoat-hinh" },
    { label: "Kinh dị", href: "/the-loai/kinh-di" },
    { label: "Hàn Quốc", href: "/quoc-gia/han-quoc" },
    { label: "Nhật Bản", href: "/quoc-gia/nhat-ban" },
    { label: "Trung Quốc", href: "/quoc-gia/trung-quoc" },
    { label: "Âu Mỹ", href: "/quoc-gia/au-my" },
] as const;

export const HOME_PREMIUM_FEATURES = [
    {
        title: "Danh sách xem cloud",
        description: "Lưu và truy cập danh sách phim mọi lúc trên tài khoản của bạn."
    },
    {
        title: "Đồng bộ thiết bị",
        description: "Chuyển từ desktop sang Android vẫn giữ nguyên trạng thái theo dõi."
    },
    {
        title: "Lưu tiến trình xem",
        description: "Mở lại đúng thời điểm đang xem dở chỉ với một lần chạm."
    }
] as const;

export const HOME_REGION_BUTTON_CLASS = {
    active: "bg-[rgba(229,9,20,0.18)] text-white",
    idle: "text-slate-500 hover:text-slate-200 hover:bg-white/[0.06]"
} as const;

export const HOME_TRENDING_PREVIEW_LIMIT = 10;
export const HOME_LOCAL_RANKING_LIMIT = 8;
