use std::sync::{Arc, Mutex};
use tauri::Emitter;

const MAX_DOWNLOAD_PERCENT: u8 = 99;
const MAX_ASSET_COUNT: u64 = 100_000;
const MAX_TOTAL_BYTES: u64 = 20 * 1024 * 1024 * 1024;
const MAX_ASSET_BYTES: u64 = 2 * 1024 * 1024 * 1024;

#[derive(Default)]
struct DownloadProgress {
    discovered: u64,
    completed: u64,
    last_percent: u8,
    downloaded_bytes: u64,
}

#[derive(Clone, Default)]
pub(super) struct SharedProgress(Arc<Mutex<DownloadProgress>>);

pub(super) fn register_tasks(progress: &SharedProgress, count: u64) -> Result<(), String> {
    if let Ok(mut state) = progress.0.lock() {
        state.discovered = state
            .discovered
            .checked_add(count)
            .filter(|total| *total <= MAX_ASSET_COUNT)
            .ok_or_else(|| "Playlist HLS có quá nhiều tài nguyên.".to_string())?;
    }
    Ok(())
}

pub(super) fn ensure_asset_size(size: u64) -> Result<(), String> {
    if size > MAX_ASSET_BYTES {
        return Err("Một segment HLS vượt quá giới hạn an toàn.".to_string());
    }
    Ok(())
}

pub(super) fn record_bytes(progress: &SharedProgress, count: u64) -> Result<(), String> {
    let mut state = progress
        .0
        .lock()
        .map_err(|_| "Không cập nhật được dung lượng tải.".to_string())?;
    state.downloaded_bytes = state
        .downloaded_bytes
        .checked_add(count)
        .filter(|total| *total <= MAX_TOTAL_BYTES)
        .ok_or_else(|| "Bản tải HLS vượt quá giới hạn dung lượng 20 GiB.".to_string())?;
    Ok(())
}

pub(super) fn complete_task(
    app: &tauri::AppHandle,
    id: &str,
    progress: &SharedProgress,
    fraction: f64,
) {
    if let Ok(mut state) = progress.0.lock() {
        state.completed += 1;
    }
    emit_progress(app, id, progress, fraction);
}

pub(super) fn emit_progress(
    app: &tauri::AppHandle,
    id: &str,
    progress: &SharedProgress,
    fraction: f64,
) {
    let Ok(mut state) = progress.0.lock() else {
        return;
    };
    let ratio =
        (state.completed as f64 + fraction.clamp(0.0, 1.0)) / state.discovered.max(1) as f64;
    let computed = (ratio * f64::from(MAX_DOWNLOAD_PERCENT)).floor() as u8;
    let percent = computed.min(MAX_DOWNLOAD_PERCENT).max(state.last_percent);
    if percent == state.last_percent {
        return;
    }
    state.last_percent = percent;
    drop(state);

    let _ = app.emit(
        "download-progress",
        serde_json::json!({
            "id": id,
            "stage": "downloading",
            "percent": percent,
            "message": format!("Đang tải HLS... {percent}%"),
        }),
    );
}
