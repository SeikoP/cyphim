use std::{
    io::{BufRead, BufReader},
    collections::{HashMap, hash_map::DefaultHasher},
    fs,
    hash::{Hash, Hasher},
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::{Arc, Mutex},
};
use async_recursion::async_recursion;
use base64::Engine as _;
use reqwest::header::{ACCEPT, HeaderName, HeaderValue, ORIGIN, RANGE, REFERER};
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

fn resolve_preferred_offline_manifest_path(path: &Path) -> PathBuf {
    let Ok(content) = fs::read_to_string(path) else {
        return path.to_path_buf();
    };

    let playlist_entries = content
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty() && !line.starts_with('#'))
        .collect::<Vec<_>>();

    if playlist_entries.len() != 1 {
        return path.to_path_buf();
    }

    let only_entry = playlist_entries[0];
    if !only_entry.to_ascii_lowercase().ends_with(".m3u8") {
        return path.to_path_buf();
    }

    let Some(parent) = path.parent() else {
        return path.to_path_buf();
    };

    let child_path = parent.join(only_entry);
    if child_path.exists() {
        child_path
    } else {
        path.to_path_buf()
    }
}

fn offline_root_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let base_dir = app
        .path()
        .app_data_dir()
        .or_else(|_| std::env::current_dir())
        .map_err(|_| "Không tìm thấy thư mục lưu offline.".to_string())?;

    let output_dir = base_dir.join("offline");
    fs::create_dir_all(&output_dir)
        .map_err(|e| format!("Không tạo được thư mục offline: {e}"))?;
    Ok(output_dir)
}

fn tools_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .or_else(|_| std::env::current_dir())
        .map_err(|_| "Không tìm thấy thư mục công cụ.".to_string())?
        .join("tools");
    fs::create_dir_all(&dir).map_err(|e| format!("Không tạo được thư mục công cụ: {e}"))?;
    Ok(dir)
}

fn parse_progress_percent(line: &str) -> Option<u8> {
    let raw = line.strip_prefix("download:")?.trim();
    let numeric = raw
        .chars()
        .filter(|ch| ch.is_ascii_digit() || *ch == '.')
        .collect::<String>();
    let value = numeric.parse::<f64>().ok()?;
    Some(value.clamp(0.0, 100.0).round() as u8)
}

async fn ensure_yt_dlp_binary(app: &tauri::AppHandle) -> Result<Option<PathBuf>, String> {
    if cfg!(any(target_os = "android", target_os = "ios")) {
        return Ok(None);
    }

    let tools = tools_dir(app)?;
    let managed_binary = if cfg!(target_os = "windows") {
        tools.join("yt-dlp.exe")
    } else {
        tools.join("yt-dlp")
    };

    if managed_binary.exists() {
        return Ok(Some(managed_binary));
    }

    let path_candidates = if cfg!(target_os = "windows") {
        vec!["yt-dlp.exe", "yt-dlp"]
    } else {
        vec!["yt-dlp"]
    };

    for candidate in path_candidates {
        let output = if cfg!(target_os = "windows") {
            Command::new("where")
                .arg(candidate)
                .stdout(Stdio::piped())
                .stderr(Stdio::null())
                .output()
        } else {
            Command::new("which")
                .arg(candidate)
                .stdout(Stdio::piped())
                .stderr(Stdio::null())
                .output()
        };

        if let Ok(result) = output {
            if result.status.success() {
                if let Some(first_line) = String::from_utf8_lossy(&result.stdout).lines().next() {
                    let found = PathBuf::from(first_line.trim());
                    if found.exists() {
                        return Ok(Some(found));
                    }
                }
            }
        }
    }

    if cfg!(target_os = "windows") {
        let binary_url = "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe";
        let response = reqwest::get(binary_url)
            .await
            .map_err(|e| format!("Không tải được yt-dlp: {e}"))?;
        if !response.status().is_success() {
            return Err(format!("Không tải được yt-dlp (HTTP {}).", response.status()));
        }
        let bytes = response
            .bytes()
            .await
            .map_err(|e| format!("Không đọc được yt-dlp: {e}"))?;
        fs::write(&managed_binary, &bytes)
            .map_err(|e| format!("Không lưu được yt-dlp vào máy: {e}"))?;
        return Ok(Some(managed_binary));
    }

    Ok(None)
}

async fn try_download_with_yt_dlp(
    app: &tauri::AppHandle,
    url: &str,
    file_name: &str,
    download_id: &str,
) -> Result<Option<String>, String> {
    let Some(binary) = ensure_yt_dlp_binary(app).await? else {
        return Ok(None);
    };

    let output_dir = offline_root_dir(app)?;
    let safe_name = sanitize_filename(file_name.trim());
    let base_name = if safe_name.is_empty() {
        format!("cyphim_ytdlp_{}", short_hash(url))
    } else {
        safe_name
    };
    let output_template = output_dir.join(format!("{base_name}.%(ext)s"));

    emit_progress_event(app, download_id, 2, 0, 100);

    let mut child = Command::new(binary)
        .arg("--no-playlist")
        .arg("--newline")
        .arg("--no-part")
        .arg("--force-overwrites")
        .arg("--progress-template")
        .arg("download:%(progress._percent_str)s")
        .arg("--print")
        .arg("after_move:%(filepath)j")
        .arg("-f")
        .arg("best[ext=mp4]/best")
        .arg("-o")
        .arg(output_template.as_os_str())
        .arg(url)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Không khởi chạy được yt-dlp: {e}"))?;

    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "Không đọc được stdout của yt-dlp.".to_string())?;
    let stderr = child
        .stderr
        .take()
        .ok_or_else(|| "Không đọc được stderr của yt-dlp.".to_string())?;

    let stderr_handle = std::thread::spawn(move || {
        let reader = BufReader::new(stderr);
        reader
            .lines()
            .map_while(Result::ok)
            .collect::<Vec<_>>()
            .join("\n")
    });

    let mut final_path = None::<String>;
    let reader = BufReader::new(stdout);
    for line in reader.lines().map_while(Result::ok) {
        if let Some(percent) = parse_progress_percent(&line) {
            emit_progress_event(app, download_id, percent.min(99), 0, 100);
            continue;
        }

        let trimmed = line.trim();
        if trimmed.starts_with('"') {
            if let Ok(path) = serde_json::from_str::<String>(trimmed) {
                final_path = Some(path);
            }
        }
    }

    let status = child
        .wait()
        .map_err(|e| format!("yt-dlp bị lỗi khi chờ tiến trình: {e}"))?;
    let stderr_text = stderr_handle.join().unwrap_or_default();

    if !status.success() {
        let detail = stderr_text
            .lines()
            .rev()
            .find(|line| !line.trim().is_empty())
            .unwrap_or("yt-dlp tải thất bại.");
        return Err(format!("yt-dlp tải thất bại: {detail}"));
    }

    let Some(path) = final_path else {
        return Err("yt-dlp hoàn tất nhưng không trả về đường dẫn file.".to_string());
    };

    emit_progress_event(app, download_id, 100, 100, 100);
    Ok(Some(path))
}

#[derive(Default)]
struct DownloadProgressState {
    discovered: u64,
    completed: u64,
    last_percent: u8,
}

fn emit_progress_event(app: &tauri::AppHandle, id: &str, percent: u8, downloaded: u64, total: u64) {
    let _ = app.emit("download-progress", serde_json::json!({
        "id": id,
        "percent": percent,
        "downloaded": downloaded,
        "total": total,
    }));
}

fn register_discovered_task(progress_state: &Option<Arc<Mutex<DownloadProgressState>>>) {
    if let Some(state) = progress_state {
        if let Ok(mut guard) = state.lock() {
            guard.discovered += 1;
        }
    }
}

fn emit_aggregate_progress(
    app: &tauri::AppHandle,
    id: &str,
    progress_state: &Arc<Mutex<DownloadProgressState>>,
    fraction_current: f64,
) {
    if let Ok(mut guard) = progress_state.lock() {
        let discovered = guard.discovered.max(1) as f64;
        let fraction = fraction_current.clamp(0.0, 1.0);
        let computed = (((guard.completed as f64) + fraction) / discovered * 100.0).floor() as u8;
        // Không phát 100% ở giai đoạn aggregate vì số task có thể còn tiếp tục được discover.
        // 100% chỉ emit một lần khi toàn bộ pipeline đã hoàn tất ở download_video_offline.
        let capped = computed.min(99);
        let percent = capped.max(guard.last_percent);
        guard.last_percent = percent;
        emit_progress_event(app, id, percent, 0, 100);
    }
}

fn mark_task_completed(
    app: Option<&tauri::AppHandle>,
    download_id: Option<&str>,
    progress_state: &Option<Arc<Mutex<DownloadProgressState>>>,
) {
    if let Some(state) = progress_state {
        if let Ok(mut guard) = state.lock() {
            guard.completed += 1;
        }
        if let (Some(app_handle), Some(id)) = (app, download_id) {
            emit_aggregate_progress(app_handle, id, state, 0.0);
        }
    }
}

fn looks_like_hls_manifest(content: &str) -> bool {
    let trimmed = content.trim_start();
    if !trimmed.starts_with("#EXTM3U") {
        return false;
    }
    trimmed.contains("#EXTINF")
        || trimmed.contains("#EXT-X-STREAM-INF")
        || trimmed.contains("#EXT-X-TARGETDURATION")
}

async fn detect_hls_source(client: &reqwest::Client, source_url: &str) -> Result<bool, String> {
    let mut response = client
        .get(source_url)
        .header(RANGE, "bytes=0-4095")
        .send()
        .await
        .map_err(|e| format!("Không thể kiểm tra kiểu nguồn tải: {e}"))?;

    if !response.status().is_success() {
        // Một số CDN chặn request có Range cho manifest; fallback sang request thường.
        response = client
            .get(source_url)
            .send()
            .await
            .map_err(|e| format!("Không thể kiểm tra kiểu nguồn tải (fallback): {e}"))?;

        if !response.status().is_success() {
            return Ok(false);
        }
    }

    let content_type = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or_default()
        .to_ascii_lowercase();

    if content_type.contains("application/vnd.apple.mpegurl")
        || content_type.contains("application/x-mpegurl")
        || content_type.contains("audio/mpegurl")
    {
        return Ok(true);
    }

    let bytes = response
        .bytes()
        .await
        .map_err(|e| format!("Không thể đọc dữ liệu kiểm tra nguồn: {e}"))?;

    let preview = String::from_utf8_lossy(&bytes);
    Ok(looks_like_hls_manifest(&preview))
}

async fn download_binary_to_file(
    client: &reqwest::Client,
    source_url: &str,
    output_path: &Path,
    app: Option<&tauri::AppHandle>,
    download_id: Option<&str>,
    progress_state: Option<Arc<Mutex<DownloadProgressState>>>,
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
            if let Some(state) = &progress_state {
                if total_size > 0 {
                    let fraction = downloaded as f64 / total_size as f64;
                    emit_aggregate_progress(app_handle, id, state, fraction);
                }
            } else if total_size > 0 {
                let percent = ((downloaded as f64 / total_size as f64) * 100.0) as u8;
                emit_progress_event(app_handle, id, percent, downloaded, total_size);
            }
        }
    }

    fs::write(output_path, &buffer).map_err(|e| format!("Không ghi được file xuống đĩa: {e}"))?;
    mark_task_completed(app, download_id, &progress_state);
    Ok(())
}

#[async_recursion]
async fn download_playlist_tree(
    client: &reqwest::Client,
    playlist_url: &str,
    output_dir: &Path,
    level: usize,
    app: Option<&tauri::AppHandle>,
    download_id: Option<&str>,
    progress_state: Option<Arc<Mutex<DownloadProgressState>>>,
) -> Result<String, String> {
    if level > 5 {
        return Err("Playlist lồng quá sâu, đã dừng để đảm bảo an toàn.".to_string());
    }

    register_discovered_task(&progress_state);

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
        .map_err(|e| {
            // Log manifest download error
            let log_path = output_dir.join("cyphim_manifest_debug.txt");
            let _ = fs::write(&log_path, format!("Lỗi đọc manifest: {e}\n"));
            format!("Đọc nội dung manifest thất bại: {e}")
        })?;

    mark_task_completed(app, download_id, &progress_state);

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
                    register_discovered_task(&progress_state);
                    download_binary_to_file(client, &abs, &local_path, app, download_id, progress_state.clone()).await?;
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
        let is_known_media_segment = lower.contains(".ts")
            || lower.contains(".m4s")
            || lower.contains(".mp4")
            || lower.contains(".aac")
            || lower.contains(".mp3")
            || lower.contains(".vtt");

        let is_child_playlist = if lower.contains(".m3u8") {
            true
        } else if is_known_media_segment {
            false
        } else {
            // Một số provider trả URL playlist không có đuôi .m3u8.
            // Probe nhanh để tránh ghi sai loại file vào manifest offline.
            detect_hls_source(client, &abs).await.unwrap_or(false)
        };

        if is_child_playlist {
            let child_dir_name = format!("pl_{idx:04}_{}", short_hash(&abs));
            let child_dir = output_dir.join(&child_dir_name);
            if let Err(e) = fs::create_dir_all(&child_dir) {
                let log_path = output_dir.join("cyphim_manifest_debug.txt");
                let _ = fs::write(&log_path, format!("Không tạo được thư mục playlist con: {e}\n"));
                return Err(format!("Không tạo được thư mục playlist con: {e}"));
            }
            match download_playlist_tree(client, &abs, &child_dir, level + 1, app, download_id, progress_state.clone()).await {
                Ok(child_manifest_name) => {
                    rewritten_lines.push(format!("{child_dir_name}/{child_manifest_name}"));
                },
                Err(e) => {
                    let log_path = output_dir.join("cyphim_manifest_debug.txt");
                    let _ = fs::write(&log_path, format!("Lỗi tải child playlist: {e}\n"));
                    return Err(e);
                }
            }
            idx += 1;
            continue;
        }

        let ext = file_ext_from_url(&abs, "ts");
        let segment_name = format!("seg_{idx:05}_{}.{}", short_hash(&abs), ext);
        let segment_path = output_dir.join(&segment_name);
        register_discovered_task(&progress_state);
        match download_binary_to_file(client, &abs, &segment_path, app, download_id, progress_state.clone()).await {
            Ok(_) => {
                rewritten_lines.push(segment_name);
            },
            Err(e) => {
                let log_path = output_dir.join("cyphim_manifest_debug.txt");
                let _ = fs::write(&log_path, format!("Lỗi tải segment: {e}\n"));
                return Err(e);
            }
        }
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

    match try_download_with_yt_dlp(&app, trimmed_url, &file_name, &download_id).await {
        Ok(Some(path)) => return Ok(path),
        Ok(None) => {},
        Err(err) => {
            eprintln!("yt-dlp fallback to native downloader: {err}");
        }
    }

    let client = reqwest::Client::builder()
        .user_agent("CyPhim/1.0")
        .build()
        .map_err(|e| format!("Không khởi tạo được client tải file: {e}"))?;

    let output_dir = offline_root_dir(&app)?;

    let safe_name = sanitize_filename(file_name.trim());
    let is_hls_url = trimmed_url.to_lowercase().contains(".m3u8");
    let is_hls_source = if is_hls_url {
        true
    } else {
        detect_hls_source(&client, trimmed_url).await.unwrap_or(false)
    };

    if is_hls_source {
        let progress_state = Arc::new(Mutex::new(DownloadProgressState::default()));
        let folder_name = if safe_name.is_empty() {
            format!("cyphim_hls_{}", short_hash(trimmed_url))
        } else {
            format!("{}_hls", safe_name)
        };
        let hls_dir = output_dir.join(folder_name);
        fs::create_dir_all(&hls_dir)
            .map_err(|e| format!("Không tạo được thư mục HLS offline: {e}"))?;

        let manifest_name = download_playlist_tree(
            &client,
            trimmed_url,
            &hls_dir,
            0,
            Some(&app),
            Some(&download_id),
            Some(progress_state.clone()),
        ).await?;
        let manifest_path = resolve_preferred_offline_manifest_path(&hls_dir.join(manifest_name));
        emit_progress_event(&app, &download_id, 100, 100, 100);
        return Ok(manifest_path.to_string_lossy().to_string());
    }

    let ext = file_ext_from_url(trimmed_url, "mp4");

    let final_name = if safe_name.is_empty() {
        format!("cyphim_offline.{ext}")
    } else {
        format!("{safe_name}.{ext}")
    };

    let output_path = output_dir.join(final_name);
    download_binary_to_file(&client, trimmed_url, &output_path, Some(&app), Some(&download_id), None).await?;

    Ok(output_path.to_string_lossy().to_string())
}

#[tauri::command]
async fn delete_offline_download(app: tauri::AppHandle, path: String) -> Result<(), String> {
    let trimmed_path = path.trim();
    if trimmed_path.is_empty() {
        return Err("Đường dẫn tải offline không hợp lệ.".to_string());
    }

    let allowed_root = offline_root_dir(&app)?;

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
        return Err("Chỉ được xóa file trong thư mục offline của CyPhim.".to_string());
    }

    let hls_parent_dir = canonical_target
        .extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| ext.eq_ignore_ascii_case("m3u8"))
        .unwrap_or(false)
        .then(|| canonical_target.parent().map(PathBuf::from))
        .flatten()
        .filter(|parent| parent.starts_with(&canonical_root));

    if canonical_target.is_dir() {
        fs::remove_dir_all(&canonical_target)
            .map_err(|e| format!("Không xóa được thư mục tải offline: {e}"))?;
    } else if let Some(parent_dir) = hls_parent_dir {
        fs::remove_dir_all(&parent_dir)
            .map_err(|e| format!("Không xóa được thư mục tải offline: {e}"))?;
    } else {
        fs::remove_file(&canonical_target)
            .map_err(|e| format!("Không xóa được file tải offline: {e}"))?;
    }

    Ok(())
}

#[tauri::command]
async fn resolve_offline_playback_path(path: String) -> Result<String, String> {
    let trimmed_path = path.trim();
    if trimmed_path.is_empty() {
        return Err("Đường dẫn offline không hợp lệ.".to_string());
    }

    let manifest_path = PathBuf::from(trimmed_path);
    if !manifest_path.exists() {
        return Ok(trimmed_path.to_string());
    }

    Ok(resolve_preferred_offline_manifest_path(&manifest_path).to_string_lossy().to_string())
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct RuntimeFetchHlsRequest {
    url: String,
    response_type: Option<String>,
    headers: Option<HashMap<String, String>>,
    range_start: Option<u64>,
    range_end: Option<u64>,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct RuntimeFetchHlsResponse {
    status: u16,
    final_url: String,
    content_type: String,
    text: Option<String>,
    base64_data: Option<String>,
}

fn build_runtime_hls_request(
    client: &reqwest::Client,
    request: &RuntimeFetchHlsRequest,
    origin: &str,
    referer: &str,
) -> reqwest::RequestBuilder {
    let mut req = client.get(request.url.trim());
    let mut has_origin = false;
    let mut has_referer = false;

    if let Some(headers) = &request.headers {
        for (key, value) in headers {
            let Ok(name) = HeaderName::from_bytes(key.as_bytes()) else {
                continue;
            };
            let Ok(header_value) = HeaderValue::from_str(value) else {
                continue;
            };
            if name == ORIGIN {
                has_origin = true;
            }
            if name == REFERER {
                has_referer = true;
            }
            req = req.header(name, header_value);
        }
    }

    req = req.header(ACCEPT, "*/*");
    if !has_origin {
        req = req.header(ORIGIN, origin);
    }
    if !has_referer {
        req = req.header(REFERER, referer);
    }

    if request.range_start.is_some() || request.range_end.is_some() {
        let start = request
            .range_start
            .map(|v| v.to_string())
            .unwrap_or_default();
        let end = request
            .range_end
            .map(|v| v.to_string())
            .unwrap_or_default();
        req = req.header(RANGE, format!("bytes={start}-{end}"));
    }

    req
}

#[tauri::command]
async fn runtime_fetch_hls(request: RuntimeFetchHlsRequest) -> Result<RuntimeFetchHlsResponse, String> {
    let url = request.url.trim();
    if !(url.starts_with("http://") || url.starts_with("https://")) {
        return Err("Chỉ hỗ trợ URL http/https cho HLS runtime.".to_string());
    }

    let client = reqwest::Client::builder()
        .user_agent("CyPhim/1.0")
        .connect_timeout(std::time::Duration::from_secs(10))
        .timeout(std::time::Duration::from_secs(25))
        .build()
        .map_err(|e| format!("Không khởi tạo được client runtime HLS: {e}"))?;
    let parsed_url = reqwest::Url::parse(url).map_err(|e| format!("URL HLS không hợp lệ: {e}"))?;
    let origin = match parsed_url.port() {
        Some(port) => format!(
            "{}://{}:{}",
            parsed_url.scheme(),
            parsed_url.host_str().unwrap_or_default(),
            port
        ),
        None => format!(
            "{}://{}",
            parsed_url.scheme(),
            parsed_url.host_str().unwrap_or_default()
        ),
    };
    let referer = format!("{origin}/");

    let mut errors: Vec<String> = Vec::new();

    let response = match build_runtime_hls_request(&client, &request, &origin, &referer).send().await {
        Ok(resp) => resp,
        Err(e1) => {
            errors.push(format!("default: {e1:?}"));
            let http1_client = reqwest::Client::builder()
                .user_agent("CyPhim/1.0")
                .http1_only()
                .connect_timeout(std::time::Duration::from_secs(10))
                .timeout(std::time::Duration::from_secs(25))
                .build()
                .map_err(|e| format!("Không khởi tạo được http1 client: {e}"))?;

            match build_runtime_hls_request(&http1_client, &request, &origin, &referer)
                .send()
                .await
            {
                Ok(resp) => resp,
                Err(e2) => {
                    errors.push(format!("http1: {e2:?}"));
                    let insecure_client = reqwest::Client::builder()
                        .user_agent("CyPhim/1.0")
                        .http1_only()
                        .danger_accept_invalid_certs(true)
                        .connect_timeout(std::time::Duration::from_secs(10))
                        .timeout(std::time::Duration::from_secs(25))
                        .build()
                        .map_err(|e| format!("Không khởi tạo được insecure client: {e}"))?;
                    match build_runtime_hls_request(&insecure_client, &request, &origin, &referer)
                        .send()
                        .await
                    {
                        Ok(resp) => resp,
                        Err(e3) => {
                            errors.push(format!("insecure-http1: {e3:?}"));
                            return Err(format!(
                                "Runtime HLS fetch thất bại cho {url}. Chi tiết: {}",
                                errors.join(" | ")
                            ));
                        }
                    }
                }
            }
        }
    };

    let status = response.status().as_u16();
    let final_url = response.url().to_string();
    let content_type = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or_default()
        .to_string();

    let expect_binary = request
        .response_type
        .as_deref()
        .map(|v| v.eq_ignore_ascii_case("arraybuffer"))
        .unwrap_or(false);

    if expect_binary {
        let bytes = response
            .bytes()
            .await
            .map_err(|e| format!("Không đọc được dữ liệu nhị phân HLS: {e}"))?;
        let base64_data = base64::engine::general_purpose::STANDARD.encode(bytes);
        return Ok(RuntimeFetchHlsResponse {
            status,
            final_url,
            content_type,
            text: None,
            base64_data: Some(base64_data),
        });
    }

    let text = response
        .text()
        .await
        .map_err(|e| format!("Không đọc được dữ liệu text HLS: {e}"))?;

    Ok(RuntimeFetchHlsResponse {
        status,
        final_url,
        content_type,
        text: Some(text),
        base64_data: None,
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .invoke_handler(tauri::generate_handler![
            download_video_offline,
            delete_offline_download,
            resolve_offline_playback_path,
            runtime_fetch_hls
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
