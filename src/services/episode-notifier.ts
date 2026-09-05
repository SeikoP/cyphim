// Dịch vụ kiểm tra tập mới và gửi push notification Tauri cho phim yêu thích
import { getMovieDetail } from "./phimapi/detail";
import { addAppNotification } from "./app-notifications";
import { getFavorites } from "./library";
import { getEpisodeTrackerEntry, syncLatestEpisode } from "../runtime/content/episode-tracker";
import { clearScheduledNamespace, scheduleInterval, scheduleTimeout } from "../runtime/scheduler/task-scheduler";
import { isCompletedEpisodeStatus } from "./movie-status";
import { formatEpisodeLabel } from "./text";

const CHECK_INTERVAL_MS = 30 * 60 * 1000; // 30 phút
const EPISODE_NOTIFIER_NAMESPACE = "episode-notifier";

async function sendNotification(title: string, body: string) {
    try {
        // Lazy import để không fail trên môi trường không có Tauri
        const mod = await import("@tauri-apps/plugin-notification");
        await mod.sendNotification({ title, body });
    } catch {
        // Plugin chưa cài hoặc chạy ngoài Tauri — bỏ qua
    }
}

function isFavoriteMovieSlug(movieSlug: string): boolean {
    return getFavorites().some((movie) => movie.slug === movieSlug);
}

async function checkOnce() {
    const trackedMovies = new Map<string, { slug: string; name?: string }>();
    getFavorites().forEach((movie) => {
        if (movie.slug) trackedMovies.set(movie.slug, { slug: movie.slug, name: movie.name });
    });

    if (trackedMovies.size === 0) return;

    for (const movie of trackedMovies.values()) {
        try {
            const detail = await getMovieDetail(movie.slug);
            if (!detail) continue;

            const primaryServerItems = detail.episodes?.[0]?.items ?? detail.episodes?.[0]?.server_data ?? [];
            const latestEp =
                primaryServerItems[primaryServerItems.length - 1]?.name ||
                detail.movie?.episode_current ||
                "";

            if (!latestEp) continue;
            if (isCompletedEpisodeStatus(detail.movie?.episode_current || latestEp)) continue;
            if (!isFavoriteMovieSlug(movie.slug)) continue;

            const previous = getEpisodeTrackerEntry(movie.slug);
            const next = syncLatestEpisode(movie.slug, latestEp);
            if (!previous || !next) {
                continue;
            }

            if (previous.lastKnownEpisode !== latestEp && next.hasNewEpisode) {
                // Có tập mới
                const movieName = detail.movie?.name || movie.name || movie.slug;
                const episodeLabel = formatEpisodeLabel(latestEp);
                await sendNotification("🎬 Tập mới!", `${movieName} — ${episodeLabel} đã có trên CyPhim`);
                addAppNotification({
                    type: "episode",
                    title: "Có tập mới",
                    message: `${movieName} - ${episodeLabel} vừa có trên hệ thống.`,
                    movieSlug: movie.slug,
                    episodeName: latestEp,
                    movieName,
                    posterUrl: detail.movie?.poster_url || detail.movie?.thumb_url || "",
                    actionHref: `/phim/${encodeURIComponent(movie.slug)}`,
                    contextLabel: "Theo dõi phim bộ",
                });
            }
        } catch {
            // Lỗi fetch phim đơn lẻ — bỏ qua, không dừng vòng lặp
        }
    }
}

let isRunning = false;

export function startEpisodeNotifier() {
    if (isRunning) return;
    isRunning = true;
    // Chạy ngay lần đầu (delay nhỏ để không block render)
    scheduleTimeout(EPISODE_NOTIFIER_NAMESPACE, () => {
        void checkOnce().catch(() => { });
    }, 5000);
    scheduleInterval(EPISODE_NOTIFIER_NAMESPACE, () => {
        void checkOnce().catch(() => { });
    }, CHECK_INTERVAL_MS);
}

export function stopEpisodeNotifier() {
    clearScheduledNamespace(EPISODE_NOTIFIER_NAMESPACE);
    isRunning = false;
}
