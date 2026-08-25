mod hls;
mod hls_manifest;
mod hls_progress;
mod storage;

use serde::Serialize;
use std::{fs, io::Read, time::Duration};
use tauri::Emitter;

use storage::{
    deletion_target, offline_root_dir, preferred_manifest, resolve_existing_path,
    unique_output_path,
};

const OFFLINE_ERROR_PREFIX: &str = "offline_error::";

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "kebab-case")]
enum ProgressStage {
    Preparing,
    Downloading,
    Finalizing,
    Completed,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct DownloadResult {
    download_id: String,
    saved_path: String,
    storage_format: &'static str,
    stream_kind: &'static str,
    playback_mode: &'static str,
    final_mime_hint: Option<&'static str>,
    container_format: Option<&'static str>,
}

fn offline_error(code: &str, stage: ProgressStage, message: impl Into<String>) -> String {
    let stage = match stage {
        ProgressStage::Preparing => "preparing",
        ProgressStage::Downloading => "downloading",
        ProgressStage::Finalizing => "finalizing",
        ProgressStage::Completed => "completed",
    };
    format!("{OFFLINE_ERROR_PREFIX}{code}::{stage}::{}", message.into())
}

fn emit_progress(
    app: &tauri::AppHandle,
    id: &str,
    stage: ProgressStage,
    percent: u8,
    message: &str,
) {
    let _ = app.emit(
        "download-progress",
        serde_json::json!({
            "id": id,
            "stage": stage,
            "percent": percent,
            "message": message,
        }),
    );
}

fn sanitize_filename(input: &str) -> String {
    let value = input
        .chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() || matches!(ch, '-' | '_' | '.') {
                ch
            } else {
                '_'
            }
        })
        .collect::<String>();
    let trimmed = value.trim_matches(['.', '_']);
    if trimmed.is_empty() {
        "cyphim_offline".to_string()
    } else {
        trimmed.to_string()
    }
}

fn looks_like_transport_stream(bytes: &[u8]) -> bool {
    bytes.len() >= 377 && bytes[0] == 0x47 && bytes[188] == 0x47 && bytes[376] == 0x47
}

#[tauri::command]
pub(crate) async fn download_hls_offline(
    app: tauri::AppHandle,
    url: String,
    file_name: String,
    download_id: String,
) -> Result<DownloadResult, String> {
    let parsed_url = reqwest::Url::parse(url.trim()).map_err(|e| {
        offline_error(
            "invalid_hls_source",
            ProgressStage::Preparing,
            e.to_string(),
        )
    })?;
    if !matches!(parsed_url.scheme(), "http" | "https") {
        return Err(offline_error(
            "invalid_hls_source",
            ProgressStage::Preparing,
            "Chỉ hỗ trợ nguồn HLS/m3u8.",
        ));
    }
    let output = unique_output_path(
        offline_root_dir(&app)?.join(format!("{}_hls", sanitize_filename(&file_name))),
    );
    fs::create_dir_all(&output).map_err(|e| {
        offline_error(
            "create_output_failed",
            ProgressStage::Preparing,
            e.to_string(),
        )
    })?;
    emit_progress(
        &app,
        &download_id,
        ProgressStage::Preparing,
        0,
        "Đang chuẩn bị tải HLS...",
    );
    let client = reqwest::Client::builder()
        .user_agent("CyPhim/0.2 HLS offline")
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(90))
        .build()
        .map_err(|e| offline_error("client_failed", ProgressStage::Preparing, e.to_string()))?;
    let manifest =
        match hls::download_hls_tree(&client, url.trim(), &output, &app, &download_id).await {
            Ok(manifest) => manifest,
            Err(error) => {
                let _ = fs::remove_dir_all(&output);
                return Err(offline_error(
                    "segment_download_failed",
                    ProgressStage::Downloading,
                    error,
                ));
            }
        };
    let saved_path = output.join(manifest);
    emit_progress(
        &app,
        &download_id,
        ProgressStage::Finalizing,
        99,
        "Đang hoàn tất bản HLS offline...",
    );
    emit_progress(
        &app,
        &download_id,
        ProgressStage::Completed,
        100,
        "Đã tải xong HLS.",
    );
    Ok(DownloadResult {
        download_id,
        saved_path: saved_path.to_string_lossy().to_string(),
        storage_format: "hls-folder",
        stream_kind: "hls",
        playback_mode: "in-app",
        final_mime_hint: Some("application/vnd.apple.mpegurl"),
        container_format: None,
    })
}

#[tauri::command]
pub(crate) async fn delete_offline_download(
    app: tauri::AppHandle,
    path: String,
) -> Result<(), String> {
    let Some(target) = resolve_existing_path(&app, &path)? else {
        return Ok(());
    };
    let target = deletion_target(&app, target)?;
    if target.is_dir() {
        fs::remove_dir_all(target)
    } else {
        fs::remove_file(target)
    }
    .map_err(|e| format!("Không xóa được bản tải offline: {e}"))
}

#[tauri::command]
pub(crate) async fn resolve_offline_playback_path(
    app: tauri::AppHandle,
    path: String,
) -> Result<String, String> {
    let Some(target) = resolve_existing_path(&app, &path)? else {
        return Err("Không tìm thấy bản tải offline.".to_string());
    };
    Ok(preferred_manifest(&target).to_string_lossy().to_string())
}

#[tauri::command]
pub(crate) async fn inspect_offline_media_kind(
    app: tauri::AppHandle,
    path: String,
) -> Result<String, String> {
    let Some(target) = resolve_existing_path(&app, &path)? else {
        return Err("Không tìm thấy file offline.".to_string());
    };
    let is_hls = target
        .extension()
        .and_then(|value| value.to_str())
        .map(|ext| ext.eq_ignore_ascii_case("m3u8"))
        .unwrap_or(false);
    if is_hls {
        return Ok("hls".to_string());
    }
    let mut preview = [0u8; 564];
    let read = fs::File::open(&target)
        .and_then(|mut file| file.read(&mut preview))
        .map_err(|e| format!("Không đọc được file offline: {e}"))?;
    Ok(if looks_like_transport_stream(&preview[..read]) {
        "mpegts"
    } else {
        "media"
    }
    .to_string())
}

#[cfg(test)]
mod tests {
    use super::looks_like_transport_stream;

    #[test]
    fn detects_legacy_transport_stream_header() {
        let mut sample = vec![0u8; 564];
        sample[0] = 0x47;
        sample[188] = 0x47;
        sample[376] = 0x47;
        assert!(looks_like_transport_stream(&sample));
    }
}
