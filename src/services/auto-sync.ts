import { syncFavoritesWithCloud, syncWatchHistoryWithCloud } from "./cloud";
import { onLibraryUpdated } from "./library";

let syncTimer: ReturnType<typeof setTimeout> | null = null;
let isInitialized = false;

/**
 * Tự động sync favorites và watch history lên cloud sau khi có thay đổi.
 * Debounce 2 giây để tránh sync quá nhiều lần.
 */
function scheduleSyncToCloud() {
    if (syncTimer) clearTimeout(syncTimer);

    syncTimer = setTimeout(async () => {
        try {
            // Sync song song
            await Promise.allSettled([
                syncFavoritesWithCloud(),
                syncWatchHistoryWithCloud(),
            ]);
        } catch (error) {
            console.warn("Auto-sync to cloud failed:", error);
        }
    }, 2000); // Debounce 2 giây
}

/**
 * Khởi động auto-sync service.
 * Gọi một lần khi app start.
 */
export function startAutoSync() {
    if (isInitialized) return;
    isInitialized = true;

    // Lắng nghe thay đổi từ library
    onLibraryUpdated(() => {
        scheduleSyncToCloud();
    });

    // Sync lần đầu khi app start (sau 3 giây)
    setTimeout(() => {
        scheduleSyncToCloud();
    }, 3000);
}

/**
 * Dừng auto-sync service.
 */
export function stopAutoSync() {
    if (syncTimer) {
        clearTimeout(syncTimer);
        syncTimer = null;
    }
    isInitialized = false;
}
