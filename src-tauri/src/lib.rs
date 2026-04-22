use std::{
    collections::hash_map::DefaultHasher,
    fs,
    hash::{Hash, Hasher},
    path::{Path, PathBuf},
};
use async_recursion::async_recursion;
use tauri::{Emitter, Manager};

fn short_hash(input: &str) -> u64 {
    let mut hasher = DefaultHasher::new();
    input.hash(&mut hasher);
    hasher.finish()
}

fn sanitize_filename(input: &str) -> String {
    input
        .chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() || ch == '-' || ch == '_' || ch == '.' {
                ch
            } else {
                '_'
            }
        })
        .collect::<String>()
}

fn file_ext_from_url(url: &str, fallback: &str) -> String {
    let parsed = reqwest::Url::parse(url).ok();
    let path = parsed
        .as_ref()
        .and_then(|u| Path::new(u.path()).file_name())
        .and_then(|name| name.to_str())
        .unwrap_or_default();

    if let Some((_, ext)) = path.rsplit_once('.') {
        if !ext.trim().is_empty() && ext.len() <= 6 {
            return sanitize_filename(ext);
        }
    }

    fallback.to_string()
}

fn resolve_url(base: &str, target: &str) -> Result<String, String> {
    let base_url = reqwest::Url::parse(base).map_err(|e| format!("URL nguồn không hợp lệ: {e}"))?;
    let joined = base_url
        .join(target)
        .map_err(|e| format!("Không thể resolve URL playlist: {e}"))?;
    Ok(joined.to_string())
}

fn parse_quoted_uri(line: &str) -> Option<String> {
    let marker = "URI=\"";
    let start = line.find(marker)? + marker.len();
    let end = line[start..].find('"')? + start;
    Some(line[start..end].to_string())
}

fn replace_quoted_uri(line: &str, new_uri: &str) -> String {
    if let Some(old_uri) = parse_quoted_uri(line) {
        return line.replacen(&format!("URI=\"{old_uri}\""), &format!("URI=\"{new_uri}\""), 1);
    }
    line.to_string()
}

async fn download_binary_to_file(
    client: &reqwest::Client,
    source_url: &str,
    output_path: &Path,
    app: Option<&tauri::AppHandle>,
    download_id: Option<&str>,
) -> Result<(), String> {
    let response = client
        .get(source_url)
        .send()
        .await
        .map_err(|e| format!("Không thể tải file: {e}"))?;

    if !response.status().is_success() {
        return Err(format!("Tải file thất bại (HTTP {}).", response.status()));
    }

    let total_size = response.content_length().unwrap_or(0);
    let mut downloaded: u64 = 0;
    let mut stream = response.bytes_stream();
    let mut buffer = Vec::new();

    use futures_util::StreamExt;
    while let Some(chunk_result) = stream.next().await {
        let chunk = chunk_result.map_err(|e| format!("Đọc dữ liệu tải về thất bại: {e}"))?;
        buffer.extend_from_slice(&chunk);
        downloaded += chunk.len() as u64;

        // Emit progress event
        if let (Some(app_handle), Some(id)) = (app, download_id) {
            if total_size > 0 {
                let percent = ((downloaded as f64 / total_size as f64) * 100.0) as u8;
                let _ = app_handle.emit("download-progress", serde_json::json!({
                    "id": id,
                    "percent": percent,
                    "downloaded": downloaded,
                    "total": total_size,
                }));
            }
        }
    }

    fs::write(output_path, &buffer).map_err(|e| format!("Không ghi được file xuống đĩa: {e}"))
}

#[async_recursion]
async fn download_playlist_tree(
    client: &reqwest::Client,
    playlist_url: &str,
    output_dir: &Path,
    level: usize,
    app: Option<&tauri::AppHandle>,
    download_id: Option<&str>,
) -> Result<String, String> {
    if level > 5 {
        return Err("Playlist lồng quá sâu, đã dừng để đảm bảo an toàn.".to_string());
    }

    let response = client
        .get(playlist_url)
        .send()
        .await
        .map_err(|e| format!("Không thể tải manifest: {e}"))?;

    if !response.status().is_success() {
        return Err(format!("Tải manifest thất bại (HTTP {}).", response.status()));
    }

    let body = response
        .text()
        .await
        .map_err(|e| format!("Đọc nội dung manifest thất bại: {e}"))?;

    let mut rewritten_lines: Vec<String> = Vec::new();
    let mut idx: usize = 0;

    for original in body.lines() {
        let line = original.trim();
        if line.is_empty() {
            rewritten_lines.push(String::new());
            continue;
        }

        if line.starts_with('#') {
            if line.contains("URI=\"") {
                if let Some(target) = parse_quoted_uri(line) {
                    let abs = resolve_url(playlist_url, &target)?;
                    let ext = file_ext_from_url(&abs, "key");
                    let local_name = format!("key_{idx:04}_{}.{}", short_hash(&abs), ext);
                    let local_path = output_dir.join(&local_name);
                    download_binary_to_file(client, &abs, &local_path, app, download_id).await?;
                    rewritten_lines.push(replace_quoted_uri(line, &local_name));
                    idx += 1;
                    continue;
                }
            }

            rewritten_lines.push(line.to_string());
            continue;
        }

        let abs = resolve_url(playlist_url, line)?;
        let lower = abs.to_lowercase();
        if lower.contains(".m3u8") {
            let child_dir_name = format!("pl_{idx:04}_{}", short_hash(&abs));
            let child_dir = output_dir.join(&child_dir_name);
            fs::create_dir_all(&child_dir)
                .map_err(|e| format!("Không tạo được thư mục playlist con: {e}"))?;

            let child_manifest_name = download_playlist_tree(client, &abs, &child_dir, level + 1, app, download_id).await?;
            rewritten_lines.push(format!("{child_dir_name}/{child_manifest_name}"));
            idx += 1;
            continue;
        }

        let ext = file_ext_from_url(&abs, "ts");
        let segment_name = format!("seg_{idx:05}_{}.{}", short_hash(&abs), ext);
        let segment_path = output_dir.join(&segment_name);
        download_binary_to_file(client, &abs, &segment_path, app, download_id).await?;
        rewritten_lines.push(segment_name);
        idx += 1;
    }

    let manifest_name = if level == 0 {
        "index.m3u8".to_string()
    } else {
        format!("playlist_{level}.m3u8")
    };
    let manifest_path = output_dir.join(&manifest_name);
    fs::write(manifest_path, rewritten_lines.join("\n"))
        .map_err(|e| format!("Không ghi được manifest offline: {e}"))?;

    Ok(manifest_name)
}

#[tauri::command]
async fn download_video_offline(app: tauri::AppHandle, url: String, file_name: String, download_id: String) -> Result<String, String> {
    let trimmed_url = url.trim();
    if trimmed_url.is_empty() {
        return Err("URL tải không hợp lệ.".to_string());
    }
    if !(trimmed_url.starts_with("http://") || trimmed_url.starts_with("https://")) {
        return Err("Chỉ hỗ trợ URL http/https.".to_string());
    }

    let client = reqwest::Client::builder()
        .user_agent("CyPhim/1.0")
        .build()
        .map_err(|e| format!("Không khởi tạo được client tải file: {e}"))?;

    let base_dir = app
        .path()
        .download_dir()
        .or_else(|_| std::env::current_dir())
        .map_err(|_| "Không tìm thấy thư mục lưu tải về.".to_string())?;

    let mut output_dir: PathBuf = base_dir;
    output_dir.push("CyPhim");
    fs::create_dir_all(&output_dir)
        .map_err(|e| format!("Không tạo được thư mục tải về: {e}"))?;

    let ext = if trimmed_url.to_lowercase().contains(".mp4") {
        "mp4"
    } else {
        "bin"
    };

    let safe_name = sanitize_filename(file_name.trim());
    if trimmed_url.to_lowercase().contains(".m3u8") {
        let folder_name = if safe_name.is_empty() {
            format!("cyphim_hls_{}", short_hash(trimmed_url))
        } else {
            format!("{}_hls", safe_name)
        };
        let hls_dir = output_dir.join(folder_name);
        fs::create_dir_all(&hls_dir)
            .map_err(|e| format!("Không tạo được thư mục HLS offline: {e}"))?;

        let manifest_name = download_playlist_tree(&client, trimmed_url, &hls_dir, 0, Some(&app), Some(&download_id)).await?;
        let manifest_path = hls_dir.join(manifest_name);
        return Ok(manifest_path.to_string_lossy().to_string());
    }

    let final_name = if safe_name.is_empty() {
        format!("cyphim_offline.{ext}")
    } else {
        format!("{safe_name}.{ext}")
    };

    let output_path = output_dir.join(final_name);
    download_binary_to_file(&client, trimmed_url, &output_path, Some(&app), Some(&download_id)).await?;

    Ok(output_path.to_string_lossy().to_string())
}

#[tauri::command]
async fn delete_offline_download(app: tauri::AppHandle, path: String) -> Result<(), String> {
    let trimmed_path = path.trim();
    if trimmed_path.is_empty() {
        return Err("Đường dẫn tải offline không hợp lệ.".to_string());
    }

    let base_dir = app
        .path()
        .download_dir()
        .or_else(|_| std::env::current_dir())
        .map_err(|_| "Không tìm thấy thư mục tải về.".to_string())?;
    let allowed_root = base_dir.join("CyPhim");

    let target = PathBuf::from(trimmed_path);
    if !target.exists() {
        return Ok(());
    }

    let canonical_target = target
        .canonicalize()
        .map_err(|e| format!("Không truy cập được file đã tải: {e}"))?;
    let canonical_root = allowed_root
        .canonicalize()
        .unwrap_or(allowed_root.clone());

    if !canonical_target.starts_with(&canonical_root) {
        return Err("Chỉ được xóa file trong thư mục CyPhim Downloads.".to_string());
    }

    if canonical_target.is_dir() {
        fs::remove_dir_all(&canonical_target)
            .map_err(|e| format!("Không xóa được thư mục tải offline: {e}"))?;
    } else {
        fs::remove_file(&canonical_target)
            .map_err(|e| format!("Không xóa được file tải offline: {e}"))?;
    }

    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .invoke_handler(tauri::generate_handler![download_video_offline, delete_offline_download])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
