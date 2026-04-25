import { syncFavoritesWithCloud, syncWatchHistoryWithCloud } from "./cloud";
import { clearScheduledNamespace, scheduleTimeout } from "../runtime/scheduler/task-scheduler";
import { onLibraryUpdated } from "./library";

let isInitialized = false;
let unsubscribeLibrary: (() => void) | null = null;
const AUTO_SYNC_NAMESPACE = "auto-sync";

/**
 * Tự động sync favorites và watch history lên cloud sau khi có thay đổi.
 * Debounce ngắn để vẫn giữ UX gần realtime nhưng tránh spam request.
 */
function scheduleSyncToCloud() {
    clearScheduledNamespace(AUTO_SYNC_NAMESPACE);

    scheduleTimeout(AUTO_SYNC_NAMESPACE, () => {
        try {
            // Sync song song
            void Promise.allSettled([
                syncFavoritesWithCloud(),
                syncWatchHistoryWithCloud(),
            ]);
        } catch (error) {
            console.warn("Auto-sync to cloud failed:", error);
        }
    }, 800);
}

/**
 * Khởi động auto-sync service.
 * Gọi một lần khi app start.
 */
export function startAutoSync() {
    if (isInitialized) return;
    isInitialized = true;

    // Lắng nghe thay đổi từ library
    unsubscribeLibrary = onLibraryUpdated(() => {
        scheduleSyncToCloud();
    });

    // Sync lần đầu khi app start
    scheduleTimeout(AUTO_SYNC_NAMESPACE, () => {
        scheduleSyncToCloud();
    }, 1200);
}

/**
 * Dừng auto-sync service.
 */
export function stopAutoSync() {
    clearScheduledNamespace(AUTO_SYNC_NAMESPACE);
    unsubscribeLibrary?.();
    unsubscribeLibrary = null;
    isInitialized = false;
}
