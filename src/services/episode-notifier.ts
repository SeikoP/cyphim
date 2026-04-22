// Dịch vụ kiểm tra tập mới và gửi push notification Tauri cho phim yêu thích
import { getMovieDetail } from "./api";
import { addAppNotification } from "./app-notifications";
import { getContinueWatching, getFavorites } from "./library";

const SEEN_EPISODES_KEY = "cyphim_seen_episodes_v1";
const CHECK_INTERVAL_MS = 30 * 60 * 1000; // 30 phút

type SeenEpisodesMap = Record<string, string>; // slug -> episodeName cuối đã thấy

function readSeenEpisodes(): SeenEpisodesMap {
    try {
        const raw = localStorage.getItem(SEEN_EPISODES_KEY);
        return raw ? (JSON.parse(raw) as SeenEpisodesMap) : {};
    } catch {
        return {};
    }
}

function writeSeenEpisodes(map: SeenEpisodesMap) {
    try {
        localStorage.setItem(SEEN_EPISODES_KEY, JSON.stringify(map));
    } catch {
        // Không chặn UX
    }
}

async function sendNotification(title: string, body: string) {
    try {
        // Lazy import để không fail trên môi trường không có Tauri
        const mod = await import("@tauri-apps/plugin-notification");
        await mod.sendNotification({ title, body });
    } catch {
        // Plugin chưa cài hoặc chạy ngoài Tauri — bỏ qua
    }
}

async function checkOnce() {
    const trackedMovies = new Map<string, { slug: string; name?: string }>();
    getFavorites().forEach((movie) => {
        if (movie.slug) trackedMovies.set(movie.slug, { slug: movie.slug, name: movie.name });
    });
    getContinueWatching().forEach((item) => {
        if (item.movieSlug) trackedMovies.set(item.movieSlug, { slug: item.movieSlug, name: item.movieName });
    });

    if (trackedMovies.size === 0) return;

    const seen = readSeenEpisodes();
    const updated = { ...seen };

    for (const movie of trackedMovies.values()) {
        try {
            const detail = await getMovieDetail(movie.slug);
            if (!detail) continue;

            const latestEp =
                detail.episodes?.[0]?.server_data?.[detail.episodes[0].server_data.length - 1]?.name ||
                detail.movie?.episode_current ||
                "";

            if (!latestEp) continue;

            if (seen[movie.slug] === undefined) {
                // Lần đầu thấy — lưu lại, không gửi thông báo
                updated[movie.slug] = latestEp;
            } else if (seen[movie.slug] !== latestEp) {
                // Có tập mới
                const movieName = detail.movie?.name || movie.name || movie.slug;
                await sendNotification("🎬 Tập mới!", `${movieName} — ${latestEp} đã có trên CyPhim`);
                addAppNotification({
                    type: "episode",
                    title: "Có tập mới",
                    message: `${movieName} - ${latestEp} vừa có trên hệ thống.`,
                    movieSlug: movie.slug,
                    episodeName: latestEp,
                });
                updated[movie.slug] = latestEp;
            }
        } catch {
            // Lỗi fetch phim đơn lẻ — bỏ qua, không dừng vòng lặp
        }
    }

    writeSeenEpisodes(updated);
}

let intervalId: ReturnType<typeof setInterval> | null = null;

export function startEpisodeNotifier() {
    if (intervalId !== null) return; // Đã chạy
    // Chạy ngay lần đầu (delay nhỏ để không block render)
    setTimeout(() => {
        checkOnce().catch(() => { });
    }, 5000);
    intervalId = setInterval(() => {
        checkOnce().catch(() => { });
    }, CHECK_INTERVAL_MS);
}

export function stopEpisodeNotifier() {
    if (intervalId !== null) {
        clearInterval(intervalId);
        intervalId = null;
    }
}
