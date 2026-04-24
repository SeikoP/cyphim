use async_recursion::async_recursion;
use reqwest::header::{CONTENT_TYPE, RANGE};
use std::{
    collections::hash_map::DefaultHasher,
    fs,
    hash::{Hash, Hasher},
    io::{BufRead, BufReader, Read},
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::{Arc, Mutex},
};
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

fn looks_like_direct_media_url(url: &str) -> bool {
    let normalized = url.trim().to_ascii_lowercase();
    normalized.contains(".mp4")
        || normalized.contains(".webm")
        || normalized.contains(".mkv")
        || normalized.contains(".mov")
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
        return line.replacen(
            &format!("URI=\"{old_uri}\""),
            &format!("URI=\"{new_uri}\""),
            1,
        );
    }
    line.to_string()
}

fn extract_assigned_string(source: &str, variable_name: &str) -> Option<String> {
    let patterns = [
        format!("const {variable_name} = "),
        format!("let {variable_name} = "),
        format!("var {variable_name} = "),
        format!("{variable_name}: "),
    ];

    for pattern in patterns {
        let Some(offset) = source.find(&pattern) else {
            continue;
        };
        let start = offset + pattern.len();
        let remainder = source[start..].trim_start();
        let Some(quote) = remainder.chars().next() else {
            continue;
        };
        if quote != '"' && quote != '\'' {
            continue;
        }
        let Some(end_offset) = remainder[1..].find(quote) else {
            continue;
        };
        let end = end_offset + 1;
        return Some(remainder[1..end].to_string());
    }

    None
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
    fs::create_dir_all(&output_dir).map_err(|e| format!("Không tạo được thư mục offline: {e}"))?;
    Ok(output_dir)
}

fn android_public_download_root_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let base_dir = app
        .path()
        .download_dir()
        .or_else(|_| std::env::current_dir())
        .map_err(|_| "Không tìm thấy thư mục Downloads trên thiết bị.".to_string())?;

    let output_dir = base_dir.join("CyPhim");
    fs::create_dir_all(&output_dir)
        .map_err(|e| format!("Không tạo được thư mục Downloads/CyPhim: {e}"))?;
    Ok(output_dir)
}

fn resolve_download_output_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    if cfg!(target_os = "android") {
        return android_public_download_root_dir(app);
    }

    offline_root_dir(app)
}

fn ensure_unique_output_path(path: PathBuf) -> PathBuf {
    if !path.exists() {
        return path;
    }

    let parent = path.parent().map(PathBuf::from).unwrap_or_else(|| PathBuf::from("."));
    let stem = path
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or("cyphim_offline")
        .to_string();
    let ext = path
        .extension()
        .and_then(|value| value.to_str())
        .map(|value| value.to_string());

    for index in 1..5000 {
        let candidate_name = match &ext {
            Some(ext) => format!("{stem}_{index}.{ext}"),
            None => format!("{stem}_{index}"),
        };
        let candidate = parent.join(candidate_name);
        if !candidate.exists() {
            return candidate;
        }
    }

    path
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
            return Err(format!(
                "Không tải được yt-dlp (HTTP {}).",
                response.status()
            ));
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

async fn ensure_ffmpeg_binary(app: &tauri::AppHandle) -> Result<Option<PathBuf>, String> {
    if cfg!(any(target_os = "android", target_os = "ios")) {
        return Ok(None);
    }

    let tools = tools_dir(app)?;
    let managed_binary = if cfg!(target_os = "windows") {
        tools.join("ffmpeg.exe")
    } else {
        tools.join("ffmpeg")
    };

    if managed_binary.exists() {
        return Ok(Some(managed_binary));
    }

    let path_candidates = if cfg!(target_os = "windows") {
        vec!["ffmpeg.exe", "ffmpeg"]
    } else {
        vec!["ffmpeg"]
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
        let archive_url = "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip";
        let archive_path = tools.join("ffmpeg-release-essentials.zip");
        let extract_dir = tools.join("ffmpeg-extract");

        let response = reqwest::get(archive_url)
            .await
            .map_err(|e| format!("Không tải được ffmpeg: {e}"))?;
        if !response.status().is_success() {
            return Err(format!(
                "Không tải được ffmpeg (HTTP {}).",
                response.status()
            ));
        }
        let bytes = response
            .bytes()
            .await
            .map_err(|e| format!("Không đọc được gói ffmpeg: {e}"))?;
        fs::write(&archive_path, &bytes).map_err(|e| format!("Không lưu được gói ffmpeg: {e}"))?;

        if extract_dir.exists() {
            let _ = fs::remove_dir_all(&extract_dir);
        }
        fs::create_dir_all(&extract_dir)
            .map_err(|e| format!("Không tạo được thư mục giải nén ffmpeg: {e}"))?;

        let status = Command::new("powershell")
            .arg("-NoProfile")
            .arg("-ExecutionPolicy")
            .arg("Bypass")
            .arg("-Command")
            .arg(format!(
                "Expand-Archive -LiteralPath '{}' -DestinationPath '{}' -Force",
                archive_path.display(),
                extract_dir.display()
            ))
            .status()
            .map_err(|e| format!("Không giải nén được ffmpeg: {e}"))?;

        if !status.success() {
            return Err("Giải nén ffmpeg thất bại.".to_string());
        }

        let extracted_binary = fs::read_dir(&extract_dir)
            .map_err(|e| format!("Không duyệt được thư mục ffmpeg đã giải nén: {e}"))?
            .filter_map(Result::ok)
            .map(|entry| entry.path())
            .find_map(|path| {
                if path.is_file()
                    && path.file_name().and_then(|name| name.to_str()) == Some("ffmpeg.exe")
                {
                    return Some(path);
                }

                if path.is_dir() {
                    return fs::read_dir(path).ok().and_then(|entries| {
                        entries
                            .filter_map(Result::ok)
                            .map(|entry| entry.path())
                            .find(|candidate| {
                                candidate.is_dir()
                                    && candidate.file_name().and_then(|name| name.to_str())
                                        == Some("bin")
                            })
                            .and_then(|bin_dir| {
                                fs::read_dir(bin_dir).ok().and_then(|entries| {
                                    entries
                                        .filter_map(Result::ok)
                                        .map(|entry| entry.path())
                                        .find(|candidate| {
                                            candidate.is_file()
                                                && candidate
                                                    .file_name()
                                                    .and_then(|name| name.to_str())
                                                    == Some("ffmpeg.exe")
                                        })
                                })
                            })
                    });
                }

                None
            })
            .ok_or_else(|| "Không tìm thấy ffmpeg.exe trong gói đã tải.".to_string())?;

        fs::copy(&extracted_binary, &managed_binary)
            .map_err(|e| format!("Không lưu được ffmpeg.exe: {e}"))?;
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

async fn remux_transport_stream_file(
    app: &tauri::AppHandle,
    input_path: &Path,
    download_id: &str,
) -> Result<Option<String>, String> {
    let mut file =
        fs::File::open(input_path).map_err(|e| format!("Không đọc được file sau khi tải: {e}"))?;
    let mut sample = [0u8; 564];
    let bytes_read = file
        .read(&mut sample)
        .map_err(|e| format!("Không đọc được header file sau khi tải: {e}"))?;
    if !looks_like_transport_stream(&sample[..bytes_read]) {
        return Ok(None);
    }

    let Some(ffmpeg_binary) = ensure_ffmpeg_binary(app).await? else {
        return Err(
            "Đã tải được file TS nhưng chưa có ffmpeg để remux sang MP4 chuẩn.".to_string(),
        );
    };

    let parent = input_path
        .parent()
        .ok_or_else(|| "Không xác định được thư mục của file tải.".to_string())?;
    let stem = input_path
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or("cyphim_offline");
    let remux_path = parent.join(format!("{stem}.remux.mp4"));

    emit_progress_event(app, download_id, 96, 0, 100);

    let status = Command::new(ffmpeg_binary)
        .arg("-y")
        .arg("-i")
        .arg(input_path.as_os_str())
        .arg("-c")
        .arg("copy")
        .arg("-movflags")
        .arg("+faststart")
        .arg(remux_path.as_os_str())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .status()
        .map_err(|e| format!("Không khởi chạy được ffmpeg để remux file offline: {e}"))?;

    if !status.success() {
        return Err("ffmpeg remux file offline thất bại.".to_string());
    }

    fs::remove_file(input_path).map_err(|e| format!("Không dọn được file TS tạm: {e}"))?;
    fs::rename(&remux_path, input_path)
        .map_err(|e| format!("Không thay thế được file MP4 sau remux: {e}"))?;
    emit_progress_event(app, download_id, 100, 100, 100);
    Ok(Some(input_path.to_string_lossy().to_string()))
}

#[derive(Default)]
struct DownloadProgressState {
    discovered: u64,
    completed: u64,
    last_percent: u8,
}

fn emit_progress_event(app: &tauri::AppHandle, id: &str, percent: u8, downloaded: u64, total: u64) {
    let _ = app.emit(
        "download-progress",
        serde_json::json!({
            "id": id,
            "percent": percent,
            "downloaded": downloaded,
            "total": total,
        }),
    );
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

fn looks_like_html_document(content_type: &str, bytes: &[u8]) -> bool {
    let normalized_type = content_type.to_ascii_lowercase();
    if normalized_type.contains("text/html") || normalized_type.contains("application/xhtml") {
        return true;
    }

    let preview = String::from_utf8_lossy(bytes).to_ascii_lowercase();
    let trimmed = preview.trim_start();
    trimmed.starts_with("<!doctype html")
        || trimmed.starts_with("<html")
        || trimmed.contains("<head")
        || trimmed.contains("<body")
}

fn looks_like_transport_stream(bytes: &[u8]) -> bool {
    if bytes.len() < 188 {
        return false;
    }

    if bytes[0] != 0x47 {
        return false;
    }

    let packet_offsets = [188usize, 376usize];
    let mut matched_packets = 1usize;

    for offset in packet_offsets {
        if bytes.len() > offset && bytes[offset] == 0x47 {
            matched_packets += 1;
        }
    }

    matched_packets >= 2
}

async fn resolve_embed_download_source(
    client: &reqwest::Client,
    embed_url: &str,
) -> Result<String, String> {
    let response = client
        .get(embed_url)
        .send()
        .await
        .map_err(|e| format!("Không mở được trang embed: {e}"))?;

    if !response.status().is_success() {
        return Err(format!("Trang embed trả HTTP {}.", response.status()));
    }

    let content_type = response
        .headers()
        .get(CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .unwrap_or("")
        .to_string();
    let body = response
        .bytes()
        .await
        .map_err(|e| format!("Không đọc được nội dung embed: {e}"))?;

    if !looks_like_html_document(&content_type, &body[..body.len().min(4096)]) {
        return Ok(embed_url.to_string());
    }

    let html = String::from_utf8_lossy(&body);
    let Some(candidate_url) = extract_assigned_string(&html, "url") else {
        return Err("Trang embed không chứa URL media có thể resolve.".to_string());
    };

    resolve_url(embed_url, &candidate_url)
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

    let content_type = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .unwrap_or_default()
        .to_string();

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

    if looks_like_html_document(&content_type, &buffer[..buffer.len().min(4096)]) {
        return Err("Nguồn embed trả về trang HTML, không thể tải trực tiếp. Hãy dùng luồng resolve embed trước khi tải offline.".to_string());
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
        return Err(format!(
            "Tải manifest thất bại (HTTP {}).",
            response.status()
        ));
    }

    let body = response.text().await.map_err(|e| {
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
                    download_binary_to_file(
                        client,
                        &abs,
                        &local_path,
                        app,
                        download_id,
                        progress_state.clone(),
                    )
                    .await?;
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
                let _ = fs::write(
                    &log_path,
                    format!("Không tạo được thư mục playlist con: {e}\n"),
                );
                return Err(format!("Không tạo được thư mục playlist con: {e}"));
            }
            match download_playlist_tree(
                client,
                &abs,
                &child_dir,
                level + 1,
                app,
                download_id,
                progress_state.clone(),
            )
            .await
            {
                Ok(child_manifest_name) => {
                    rewritten_lines.push(format!("{child_dir_name}/{child_manifest_name}"));
                }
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
        match download_binary_to_file(
            client,
            &abs,
            &segment_path,
            app,
            download_id,
            progress_state.clone(),
        )
        .await
        {
            Ok(_) => {
                rewritten_lines.push(segment_name);
            }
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
async fn download_video_offline(
    app: tauri::AppHandle,
    url: String,
    file_name: String,
    download_id: String,
) -> Result<String, String> {
    let trimmed_url = url.trim();
    if trimmed_url.is_empty() {
        return Err("URL tải không hợp lệ.".to_string());
    }
    if !(trimmed_url.starts_with("http://") || trimmed_url.starts_with("https://")) {
        return Err("Chỉ hỗ trợ URL http/https.".to_string());
    }

    let client = reqwest::Client::builder()
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) CyPhim/1.0 Safari/537.36")
        .build()
        .map_err(|e| format!("Không khởi tạo được client tải file: {e}"))?;

    let is_hls_url = trimmed_url.to_lowercase().contains(".m3u8");
    let is_direct_media = looks_like_direct_media_url(trimmed_url);
    let needs_embed_resolve = !is_hls_url && !is_direct_media;

    let effective_url = if needs_embed_resolve {
        emit_progress_event(&app, &download_id, 1, 0, 100);

        match resolve_embed_download_source(&client, trimmed_url).await {
            Ok(resolved) => resolved,
            Err(embed_err) => {
                match try_download_with_yt_dlp(&app, trimmed_url, &file_name, &download_id).await {
                    Ok(Some(path)) => {
                        let remuxed =
                            remux_transport_stream_file(&app, Path::new(&path), &download_id)
                                .await?;
                        return Ok(remuxed.unwrap_or(path));
                    }
                    Ok(None) => {
                        return Err(format!(
                            "Không resolve được nguồn embed để tải offline: {embed_err}"
                        ));
                    }
                    Err(ytdlp_err) => {
                        return Err(format!(
                            "Không resolve được nguồn embed để tải offline: {embed_err}. yt-dlp cũng thất bại: {ytdlp_err}"
                        ));
                    }
                }
            }
        }
    } else {
        trimmed_url.to_string()
    };

    if needs_embed_resolve && effective_url.to_ascii_lowercase().contains(".m3u8") {
        match try_download_with_yt_dlp(&app, &effective_url, &file_name, &download_id).await {
            Ok(Some(path)) => {
                let remuxed =
                    remux_transport_stream_file(&app, Path::new(&path), &download_id).await?;
                return Ok(remuxed.unwrap_or(path));
            }
            Ok(None) => {
                return Err(
                    "Nguồn embed đã resolve ra HLS, nhưng không thể chuyển sang file media để xem offline."
                        .to_string(),
                );
            }
            Err(err) => {
                return Err(format!(
                    "Nguồn embed đã resolve ra HLS nhưng không thể tải thành file media: {err}"
                ));
            }
        }
    }

    let output_dir = resolve_download_output_dir(&app)?;

    let safe_name = sanitize_filename(file_name.trim());
    let is_hls_source = if is_hls_url {
        true
    } else {
        detect_hls_source(&client, &effective_url)
            .await
            .unwrap_or(false)
    };

    if cfg!(target_os = "android") && is_hls_source {
        return Err(
            "Android chỉ hỗ trợ tải file media trực tiếp về máy. Nguồn hiện tại vẫn là HLS/m3u8 nên không thể tải theo luồng Android tối giản."
                .to_string(),
        );
    }

    if is_hls_source {
        let progress_state = Arc::new(Mutex::new(DownloadProgressState::default()));
        let folder_name = if safe_name.is_empty() {
            format!("cyphim_hls_{}", short_hash(&effective_url))
        } else {
            format!("{}_hls", safe_name)
        };
        let hls_dir = output_dir.join(folder_name);
        fs::create_dir_all(&hls_dir)
            .map_err(|e| format!("Không tạo được thư mục HLS offline: {e}"))?;

        let manifest_name = download_playlist_tree(
            &client,
            &effective_url,
            &hls_dir,
            0,
            Some(&app),
            Some(&download_id),
            Some(progress_state.clone()),
        )
        .await?;
        let manifest_path = resolve_preferred_offline_manifest_path(&hls_dir.join(manifest_name));
        emit_progress_event(&app, &download_id, 100, 100, 100);
        return Ok(manifest_path.to_string_lossy().to_string());
    }

    let ext = file_ext_from_url(&effective_url, "mp4");

    let final_name = if safe_name.is_empty() {
        format!("cyphim_offline.{ext}")
    } else {
        format!("{safe_name}.{ext}")
    };

    let output_path = ensure_unique_output_path(output_dir.join(final_name));
    download_binary_to_file(
        &client,
        &effective_url,
        &output_path,
        Some(&app),
        Some(&download_id),
        None,
    )
    .await?;

    Ok(output_path.to_string_lossy().to_string())
}

#[tauri::command]
async fn delete_offline_download(app: tauri::AppHandle, path: String) -> Result<(), String> {
    let trimmed_path = path.trim();
    if trimmed_path.is_empty() {
        return Err("Đường dẫn tải offline không hợp lệ.".to_string());
    }

    let mut allowed_roots = vec![offline_root_dir(&app)?];
    if cfg!(target_os = "android") {
        if let Ok(download_root) = android_public_download_root_dir(&app) {
            allowed_roots.push(download_root);
        }
    }

    let target = PathBuf::from(trimmed_path);
    if !target.exists() {
        return Ok(());
    }

    let canonical_target = target
        .canonicalize()
        .map_err(|e| format!("Không truy cập được file đã tải: {e}"))?;
    let is_allowed = allowed_roots.iter().any(|root| {
        let canonical_root = root.canonicalize().unwrap_or_else(|_| root.clone());
        canonical_target.starts_with(&canonical_root)
    });

    if !is_allowed {
        return Err("Chỉ được xóa file trong thư mục offline của CyPhim.".to_string());
    }

    let hls_parent_dir = canonical_target
        .extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| ext.eq_ignore_ascii_case("m3u8"))
        .unwrap_or(false)
        .then(|| canonical_target.parent().map(PathBuf::from))
        .flatten();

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

    Ok(resolve_preferred_offline_manifest_path(&manifest_path)
        .to_string_lossy()
        .to_string())
}

#[tauri::command]
async fn inspect_offline_media_kind(path: String) -> Result<String, String> {
    let trimmed_path = path.trim();
    if trimmed_path.is_empty() {
        return Err("Đường dẫn offline không hợp lệ.".to_string());
    }

    let file_path = PathBuf::from(trimmed_path);
    if !file_path.exists() {
        return Err("Không tìm thấy file offline.".to_string());
    }

    let lower = trimmed_path.to_ascii_lowercase();
    if lower.ends_with(".m3u8") {
        return Ok("hls".to_string());
    }

    let bytes = fs::read(&file_path).map_err(|e| format!("Không đọc được file offline: {e}"))?;
    if looks_like_transport_stream(&bytes[..bytes.len().min(564)]) {
        return Ok("mpegts".to_string());
    }

    Ok("media".to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            download_video_offline,
            delete_offline_download,
            resolve_offline_playback_path,
            inspect_offline_media_kind
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::{
        extract_assigned_string, looks_like_direct_media_url, looks_like_html_document,
        looks_like_transport_stream, resolve_url,
    };

    #[test]
    fn detects_html_by_content_type() {
        assert!(looks_like_html_document(
            "text/html; charset=utf-8",
            b"binary"
        ));
    }

    #[test]
    fn detects_html_by_preview() {
        assert!(looks_like_html_document(
            "application/octet-stream",
            br#"<!DOCTYPE html><html><head><title>embed</title></head><body></body></html>"#
        ));
    }

    #[test]
    fn ignores_transport_stream_bytes() {
        assert!(!looks_like_html_document(
            "video/mp2t",
            &[71, 64, 17, 16, 0, 66, 240, 37, 0, 1, 193, 0, 0, 255, 1, 255]
        ));
    }

    #[test]
    fn extracts_embed_player_url_from_html() {
        let html = r#"
            <script>
                const vid = "abc";
                const url = "/20260418/29659_4a204e82/index.m3u8?sign=token";
            </script>
        "#;

        let extracted = extract_assigned_string(html, "url").expect("expected embedded url");
        let resolved = resolve_url("https://vip.opstream90.com/share/abc", &extracted)
            .expect("expected absolute url");

        assert_eq!(
            resolved,
            "https://vip.opstream90.com/20260418/29659_4a204e82/index.m3u8?sign=token"
        );
    }

    #[test]
    fn detects_direct_media_urls() {
        assert!(looks_like_direct_media_url("https://cdn.example/video.mp4"));
        assert!(looks_like_direct_media_url(
            "https://cdn.example/video.webm?download=1"
        ));
        assert!(!looks_like_direct_media_url(
            "https://vip.opstream90.com/share/abc"
        ));
    }

    #[test]
    fn detects_transport_stream_header() {
        let mut sample = vec![0u8; 564];
        sample[0] = 0x47;
        sample[188] = 0x47;
        sample[376] = 0x47;

        assert!(looks_like_transport_stream(&sample));
    }
}
