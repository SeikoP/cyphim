use async_recursion::async_recursion;
use reqwest::header::{CONTENT_TYPE, RANGE};
use serde::{Deserialize, Serialize};
use std::{
    collections::hash_map::DefaultHasher,
    fs,
    hash::{Hash, Hasher},
    io::{BufRead, BufReader, Read, Write},
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::{Arc, Mutex},
};
use tauri::{Emitter, Manager};

mod android_updater;

#[cfg(target_os = "android")]
use jni::{
    objects::{JObject, JString},
    JavaVM,
};

#[cfg(target_os = "android")]
fn install_android_rustls_provider() {
    let _ = rustls::crypto::ring::default_provider().install_default();
}

const OFFLINE_ERROR_PREFIX: &str = "offline_error::";
const DOWNLOAD_PROGRESS_CAP_PERCENT: u8 = 90;
const REMUX_PROGRESS_START_PERCENT: u8 = 91;
const REMUX_PROGRESS_END_PERCENT: u8 = 99;

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "kebab-case")]
enum OfflineProgressStage {
    Preparing,
    Resolving,
    Downloading,
    Remuxing,
    Finalizing,
    Completed,
}

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "kebab-case")]
enum OfflineStorageFormat {
    MediaFile,
    HlsFolder,
}

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "kebab-case")]
enum OfflinePlaybackMode {
    InApp,
    ExternalOnly,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct NativeDownloadResult {
    download_id: String,
    saved_path: String,
    storage_format: OfflineStorageFormat,
    stream_kind: String,
    playback_mode: OfflinePlaybackMode,
    final_mime_hint: Option<String>,
    container_format: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct NativeTmdbResponse {
    status: u16,
    status_text: String,
    body: serde_json::Value,
}

struct RemuxedMediaFile {
    path: PathBuf,
    mime_hint: &'static str,
    container_format: &'static str,
}

fn offline_error(code: &str, step: OfflineProgressStage, message: impl Into<String>) -> String {
    let step_label = match step {
        OfflineProgressStage::Preparing => "preparing",
        OfflineProgressStage::Resolving => "resolving",
        OfflineProgressStage::Downloading => "downloading",
        OfflineProgressStage::Remuxing => "remuxing",
        OfflineProgressStage::Finalizing => "finalizing",
        OfflineProgressStage::Completed => "completed",
    };

    format!(
        "{OFFLINE_ERROR_PREFIX}{code}::{step_label}::{}",
        message.into()
    )
}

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

fn parse_hls_manifest_duration(path: &Path) -> Option<f64> {
    let content = fs::read_to_string(path).ok()?;
    let mut total = 0.0;
    let mut child_playlists = Vec::new();

    for line in content.lines().map(str::trim) {
        if let Some(raw_duration) = line.strip_prefix("#EXTINF:") {
            let duration = raw_duration
                .split(',')
                .next()
                .and_then(|value| value.parse::<f64>().ok())
                .unwrap_or(0.0);
            total += duration.max(0.0);
            continue;
        }

        if line.is_empty() || line.starts_with('#') || !line.to_ascii_lowercase().ends_with(".m3u8") {
            continue;
        }

        if let Some(parent) = path.parent() {
            child_playlists.push(parent.join(line));
        }
    }

    if total > 0.0 {
        return Some(total);
    }

    child_playlists
        .into_iter()
        .find_map(|child| parse_hls_manifest_duration(&child))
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

fn offline_temp_root_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = offline_root_dir(app)?.join("tmp");
    fs::create_dir_all(&dir).map_err(|e| format!("Không tạo được thư mục tạm offline: {e}"))?;
    Ok(dir)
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

fn offline_allowed_roots(app: &tauri::AppHandle) -> Result<Vec<PathBuf>, String> {
    let mut allowed_roots = vec![offline_root_dir(app)?];
    if cfg!(target_os = "android") {
        if let Ok(download_root) = android_public_download_root_dir(app) {
            allowed_roots.push(download_root);
        }
    }
    Ok(allowed_roots)
}

fn resolve_existing_offline_path(app: &tauri::AppHandle, path: &str) -> Result<Option<PathBuf>, String> {
    let trimmed_path = path.trim();
    if trimmed_path.is_empty() {
        return Err("Đường dẫn offline không hợp lệ.".to_string());
    }

    let target = PathBuf::from(trimmed_path);
    if !target.exists() {
        return Ok(None);
    }

    let canonical_target = target
        .canonicalize()
        .map_err(|e| format!("Không truy cập được file offline: {e}"))?;
    let is_allowed = offline_allowed_roots(app)?.iter().any(|root| {
        let canonical_root = root.canonicalize().unwrap_or_else(|_| root.clone());
        canonical_target.starts_with(&canonical_root)
    });

    if !is_allowed {
        return Err("Chỉ được truy cập file trong thư mục offline của CyPhim.".to_string());
    }

    Ok(Some(canonical_target))
}

fn ensure_unique_output_path(path: PathBuf) -> PathBuf {
    if !path.exists() {
        return path;
    }

    let parent = path
        .parent()
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."));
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

fn android_ffmpeg_binary_name() -> &'static str {
    #[cfg(target_os = "android")]
    {
        "libffmpeg_exec.so"
    }

    #[cfg(not(target_os = "android"))]
    {
        "ffmpeg"
    }
}

#[cfg(target_os = "android")]
fn android_context_native_library_dir() -> Option<PathBuf> {
    let context = ndk_context::android_context();
    let vm = unsafe { JavaVM::from_raw(context.vm().cast()) }.ok()?;
    let mut env = vm.attach_current_thread().ok()?;
    let app_context = unsafe { JObject::from_raw(context.context().cast()) };

    let application_info = env
        .call_method(
            &app_context,
            "getApplicationInfo",
            "()Landroid/content/pm/ApplicationInfo;",
            &[],
        )
        .ok()?
        .l()
        .ok()?;
    std::mem::forget(app_context);

    let native_library_dir = env
        .get_field(
            &application_info,
            "nativeLibraryDir",
            "Ljava/lang/String;",
        )
        .ok()?
        .l()
        .ok()?;

    let native_library_dir = JString::from(native_library_dir);
    let native_library_dir_java = env.get_string(&native_library_dir).ok()?;
    let native_library_dir = native_library_dir_java.to_str().ok()?;
    Some(PathBuf::from(native_library_dir))
}

fn android_native_library_dir() -> Option<PathBuf> {
    #[cfg(target_os = "android")]
    {
        if let Some(native_library_dir) = android_context_native_library_dir() {
            if native_library_dir.is_dir() {
                return Some(native_library_dir);
            }
        }

        if let Some(ld_library_path) = std::env::var_os("LD_LIBRARY_PATH") {
            let mut fallback_dir = None;

            for entry in std::env::split_paths(&ld_library_path) {
                if !entry.is_dir() {
                    continue;
                }

                if fallback_dir.is_none() {
                    fallback_dir = Some(entry.clone());
                }

                if entry.join("libcyphim_lib.so").is_file()
                    || entry.join(android_ffmpeg_binary_name()).is_file()
                {
                    return Some(entry);
                }
            }

            if fallback_dir.is_some() {
                return fallback_dir;
            }
        }

        if let Ok(maps) = fs::read_to_string("/proc/self/maps") {
            for line in maps.lines() {
                let Some(path) = line.split_whitespace().last() else {
                    continue;
                };
                if !path.starts_with('/') {
                    continue;
                }
                if !path.ends_with("/libcyphim_lib.so") && !path.ends_with("/libffmpeg_exec.so") {
                    continue;
                }

                let candidate = Path::new(path).parent().map(PathBuf::from);
                if let Some(dir) = candidate {
                    if dir.join(android_ffmpeg_binary_name()).is_file() {
                        return Some(dir);
                    }
                }
            }
        }

        None
    }

    #[cfg(not(target_os = "android"))]
    {
        None
    }
}

fn ensure_writable_directory(path: &Path) -> Result<(), String> {
    fs::create_dir_all(path).map_err(|e| format!("Không tạo được thư mục: {e}"))?;
    let probe_path = path.join(".cyphim_write_probe");
    fs::write(&probe_path, b"ok").map_err(|e| format!("Không ghi thử được vào thư mục: {e}"))?;
    let _ = fs::remove_file(probe_path);
    Ok(())
}

fn ensure_non_empty_media_file(path: &Path, context: &str) -> Result<(), String> {
    let metadata =
        fs::metadata(path).map_err(|e| format!("{context}: không đọc được file đầu ra: {e}"))?;
    if !metadata.is_file() {
        return Err(format!(
            "{context}: đầu ra không phải là file media hợp lệ."
        ));
    }
    if metadata.len() == 0 {
        return Err(format!("{context}: file media đầu ra đang rỗng."));
    }
    Ok(())
}

fn temp_download_path(output_path: &Path) -> PathBuf {
    let file_name = output_path
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("cyphim_download");
    output_path.with_file_name(format!("{file_name}.part"))
}

fn infer_media_mime_from_path(path: &Path) -> Option<&'static str> {
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    match ext.as_str() {
        "mp4" => Some("video/mp4"),
        "mkv" => Some("video/x-matroska"),
        "webm" => Some("video/webm"),
        "mov" => Some("video/quicktime"),
        "ts" => Some("video/mp2t"),
        _ => None,
    }
}

fn infer_container_format_from_path(path: &Path) -> Option<&'static str> {
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    match ext.as_str() {
        "mp4" => Some("mp4"),
        "mkv" => Some("mkv"),
        _ => None,
    }
}

fn move_dir_contents(source: &Path, destination: &Path) -> Result<(), String> {
    fs::create_dir_all(destination)
        .map_err(|e| format!("Không tạo được thư mục đích HLS offline: {e}"))?;

    for entry in
        fs::read_dir(source).map_err(|e| format!("Không duyệt được thư mục HLS tạm: {e}"))?
    {
        let entry = entry.map_err(|e| format!("Không đọc được entry HLS tạm: {e}"))?;
        let source_path = entry.path();
        let destination_path = destination.join(entry.file_name());
        if source_path.is_dir() {
            move_dir_contents(&source_path, &destination_path)?;
            let _ = fs::remove_dir_all(&source_path);
        } else {
            if destination_path.exists() {
                if destination_path.is_file() {
                    fs::remove_file(&destination_path)
                        .map_err(|e| format!("Không thể thay thế file HLS đích: {e}"))?;
                } else {
                    fs::remove_dir_all(&destination_path)
                        .map_err(|e| format!("Không thể thay thế thư mục HLS đích: {e}"))?;
                }
            }
            fs::rename(&source_path, &destination_path)
                .or_else(|_| {
                    fs::copy(&source_path, &destination_path)
                        .map(|_| ())
                        .and_then(|_| fs::remove_file(&source_path))
                })
                .map_err(|e| format!("Không thể di chuyển dữ liệu HLS offline: {e}"))?;
        }
    }

    Ok(())
}

fn build_android_runtime_health(app: &tauri::AppHandle) -> Result<(), String> {
    if !cfg!(target_os = "android") {
        return Ok(());
    }

    ensure_writable_directory(&offline_root_dir(app)?)?;
    ensure_writable_directory(&android_public_download_root_dir(app)?)?;
    Ok(())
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
    if cfg!(target_os = "ios") {
        return Ok(None);
    }

    if cfg!(target_os = "android") {
        let native_lib_dir = android_native_library_dir().ok_or_else(|| {
            "Không xác định được nativeLibraryDir của app Android để chạy ffmpeg.".to_string()
        })?;
        let managed_binary = native_lib_dir.join(android_ffmpeg_binary_name());

        if !managed_binary.is_file() {
            return Err(format!(
                "Không tìm thấy ffmpeg Android trong native libs: {}",
                managed_binary.display()
            ));
        }

        let version_check = Command::new(&managed_binary)
            .arg("-version")
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .map_err(|e| format!("Không chạy được ffmpeg Android đã đóng gói sẵn: {e}"))?;
        if !version_check.success() {
            return Err("ffmpeg Android đã được đóng gói nhưng không khởi động được.".to_string());
        }

        return Ok(Some(managed_binary));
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

    emit_progress_event(
        app,
        download_id,
        OfflineProgressStage::Resolving,
        2,
        "Đang chuẩn bị tải qua yt-dlp...",
    );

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
            emit_progress_event(
                app,
                download_id,
                OfflineProgressStage::Downloading,
                percent.min(99),
                format!("Đang tải qua yt-dlp... {}%", percent.min(99)),
            );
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

    emit_progress_event(
        app,
        download_id,
        OfflineProgressStage::Completed,
        100,
        "Đã tải xong bằng yt-dlp.",
    );
    Ok(Some(path))
}

async fn remux_transport_stream_file(
    app: &tauri::AppHandle,
    input_path: &Path,
    download_id: &str,
) -> Result<Option<RemuxedMediaFile>, String> {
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

    let candidates = [
        (
            "mp4",
            "video/mp4",
            "Đang remux file TS sang MP4...",
            "ffmpeg remux TS sang MP4 thất bại.",
        ),
        (
            "mkv",
            "video/x-matroska",
            "MP4 không phù hợp, đang remux lại sang MKV...",
            "ffmpeg remux TS sang MKV thất bại.",
        ),
    ];
    let mut last_error = String::new();

    for (ext, mime_hint, progress_label, failure_message) in candidates.iter() {
        let final_path = parent.join(format!("{stem}.{ext}"));
        let remux_path = parent.join(format!("{stem}.remux.{ext}"));
        emit_progress_event(
            app,
            download_id,
            OfflineProgressStage::Remuxing,
            REMUX_PROGRESS_START_PERCENT,
            *progress_label,
        );
        let mut command = Command::new(&ffmpeg_binary);
        command
            .arg("-y")
            .arg("-nostdin")
            .arg("-hide_banner")
            .arg("-loglevel")
            .arg("error")
            .arg("-i")
            .arg(input_path.as_os_str())
            .arg("-c")
            .arg("copy");
        if *ext == "mp4" {
            command.arg("-movflags").arg("+faststart");
        }
        command.arg(remux_path.as_os_str());
        let success = run_ffmpeg_remux_command(
            &mut command,
            app,
            download_id,
            None,
            progress_label,
            |e| format!("Không khởi chạy được ffmpeg để remux file offline: {e}"),
        )?;

        if !success {
            let _ = fs::remove_file(&remux_path);
            last_error = (*failure_message).to_string();
            continue;
        }

        if final_path.exists() {
            let _ = fs::remove_file(&final_path);
        }
        fs::rename(&remux_path, &final_path).map_err(|e| {
            format!(
                "Không thay thế được file {} sau remux: {e}",
                ext.to_ascii_uppercase()
            )
        })?;
        ensure_non_empty_media_file(&final_path, "Remux TS")?;
        fs::remove_file(input_path).map_err(|e| format!("Không dọn được file TS tạm: {e}"))?;

        return Ok(Some(RemuxedMediaFile {
            path: final_path,
            mime_hint,
            container_format: ext,
        }));
    }

    Err(if last_error.is_empty() {
        "ffmpeg remux file TS thất bại.".to_string()
    } else {
        last_error
    })
}

fn parse_ffmpeg_out_time_seconds(line: &str) -> Option<f64> {
    let value = line.strip_prefix("out_time_ms=")?.trim();
    value
        .parse::<f64>()
        .ok()
        .map(|microseconds| microseconds / 1_000_000.0)
}

fn emit_remux_progress_event(
    app: &tauri::AppHandle,
    download_id: &str,
    total_duration_seconds: Option<f64>,
    out_time_seconds: f64,
    message: &str,
) {
    let Some(total_duration) = total_duration_seconds.filter(|value| *value > 0.0) else {
        return;
    };
    let fraction = (out_time_seconds / total_duration).clamp(0.0, 1.0);
    let span = REMUX_PROGRESS_END_PERCENT - REMUX_PROGRESS_START_PERCENT;
    let percent = REMUX_PROGRESS_START_PERCENT + (fraction * f64::from(span)).floor() as u8;
    emit_progress_event(
        app,
        download_id,
        OfflineProgressStage::Remuxing,
        percent.min(REMUX_PROGRESS_END_PERCENT),
        message,
    );
}

fn run_ffmpeg_remux_command(
    command: &mut Command,
    app: &tauri::AppHandle,
    download_id: &str,
    total_duration_seconds: Option<f64>,
    progress_label: &str,
    launch_error: impl FnOnce(std::io::Error) -> String,
) -> Result<bool, String> {
    command
        .arg("-progress")
        .arg("pipe:1")
        .arg("-nostats")
        .stdout(Stdio::piped())
        .stderr(Stdio::null());

    let mut child = command.spawn().map_err(launch_error)?;
    if let Some(stdout) = child.stdout.take() {
        let reader = BufReader::new(stdout);
        for line in reader.lines().map_while(Result::ok) {
            if let Some(out_time_seconds) = parse_ffmpeg_out_time_seconds(&line) {
                emit_remux_progress_event(
                    app,
                    download_id,
                    total_duration_seconds,
                    out_time_seconds,
                    progress_label,
                );
            }
        }
    }

    let status = child
        .wait()
        .map_err(|e| format!("ffmpeg bị lỗi khi chờ tiến trình remux: {e}"))?;
    Ok(status.success())
}

async fn remux_hls_manifest_to_media_file(
    app: &tauri::AppHandle,
    manifest_path: &Path,
    final_output_path: &Path,
    download_id: &str,
) -> Result<RemuxedMediaFile, String> {
    let Some(ffmpeg_binary) = ensure_ffmpeg_binary(app).await? else {
        return Err(offline_error(
            "source_unsupported",
            OfflineProgressStage::Remuxing,
            "Không có ffmpeg để remux HLS sang file media.",
        ));
    };
    let parent = final_output_path.parent().ok_or_else(|| {
        offline_error(
            "export_failed",
            OfflineProgressStage::Finalizing,
            "Không xác định được thư mục đầu ra của file media.",
        )
    })?;
    let stem = final_output_path
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or("cyphim_offline");

    let candidates = [
        (
            "mp4",
            "mp4",
            "video/mp4",
            "Đang remux HLS sang MP4...",
            "ffmpeg remux HLS sang MP4 thất bại.",
        ),
        (
            "mkv",
            "matroska",
            "video/x-matroska",
            "MP4 không phù hợp, đang remux lại sang MKV...",
            "ffmpeg remux HLS sang MKV thất bại.",
        ),
    ];
    let mut last_error = String::new();
    let total_duration_seconds = parse_hls_manifest_duration(manifest_path);

    for (ext, muxer, mime_hint, progress_label, failure_message) in candidates.iter() {
        let final_path = parent.join(format!("{stem}.{ext}"));
        let remux_path = parent.join(format!("{stem}.remux.{ext}"));
        emit_progress_event(
            app,
            download_id,
            OfflineProgressStage::Remuxing,
            REMUX_PROGRESS_START_PERCENT,
            *progress_label,
        );
        let mut command = Command::new(&ffmpeg_binary);
        command
            .arg("-y")
            .arg("-nostdin")
            .arg("-hide_banner")
            .arg("-loglevel")
            .arg("error")
            .arg("-protocol_whitelist")
            .arg("file,crypto,data")
            .arg("-i")
            .arg(manifest_path.as_os_str())
            .arg("-c")
            .arg("copy")
            .arg("-f")
            .arg(*muxer);
        if *ext == "mp4" {
            command.arg("-movflags").arg("+faststart");
        }
        command.arg(remux_path.as_os_str());
        let success = run_ffmpeg_remux_command(
            &mut command,
            app,
            download_id,
            total_duration_seconds,
            progress_label,
            |e| {
                offline_error(
                    "remux_failed",
                    OfflineProgressStage::Remuxing,
                    format!("Không khởi chạy được ffmpeg để remux HLS: {e}"),
                )
            },
        )?;

        if !success {
            let _ = fs::remove_file(&remux_path);
            last_error = (*failure_message).to_string();
            continue;
        }

        if final_path.exists() {
            let _ = fs::remove_file(&final_path);
        }
        fs::rename(&remux_path, &final_path).map_err(|e| {
            offline_error(
                "export_failed",
                OfflineProgressStage::Finalizing,
                format!(
                    "Không thay thế được file {} sau remux: {e}",
                    ext.to_ascii_uppercase()
                ),
            )
        })?;
        ensure_non_empty_media_file(&final_path, "Remux HLS")
            .map_err(|e| offline_error("remux_failed", OfflineProgressStage::Remuxing, e))?;

        return Ok(RemuxedMediaFile {
            path: final_path,
            mime_hint,
            container_format: ext,
        });
    }

    Err(offline_error(
        "remux_failed",
        OfflineProgressStage::Remuxing,
        if last_error.is_empty() {
            "ffmpeg remux HLS thất bại.".to_string()
        } else {
            last_error
        },
    ))
}

fn current_offline_playback_mode() -> OfflinePlaybackMode {
    if cfg!(target_os = "android") {
        OfflinePlaybackMode::ExternalOnly
    } else {
        OfflinePlaybackMode::InApp
    }
}

fn build_download_result(
    download_id: &str,
    saved_path: String,
    storage_format: OfflineStorageFormat,
    stream_kind: &str,
    final_mime_hint: Option<&str>,
    container_format: Option<&str>,
) -> NativeDownloadResult {
    NativeDownloadResult {
        download_id: download_id.to_string(),
        saved_path,
        storage_format,
        stream_kind: stream_kind.to_string(),
        playback_mode: current_offline_playback_mode(),
        final_mime_hint: final_mime_hint.map(|value| value.to_string()),
        container_format: container_format.map(|value| value.to_string()),
    }
}

fn map_hls_pipeline_error(raw: String) -> String {
    let code = if raw.to_ascii_lowercase().contains("segment") {
        "segment_download_failed"
    } else if raw.to_ascii_lowercase().contains("manifest") {
        "manifest_download_failed"
    } else {
        "source_unsupported"
    };

    offline_error(code, OfflineProgressStage::Downloading, raw)
}

#[derive(Default)]
struct DownloadProgressState {
    discovered: u64,
    completed: u64,
    last_percent: u8,
}

fn emit_progress_event(
    app: &tauri::AppHandle,
    id: &str,
    stage: OfflineProgressStage,
    percent: u8,
    message: impl Into<String>,
) {
    let _ = app.emit(
        "download-progress",
        serde_json::json!({
            "id": id,
            "stage": stage,
            "percent": percent,
            "message": message.into(),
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
        let computed = (((guard.completed as f64) + fraction)
            / discovered
            * f64::from(DOWNLOAD_PROGRESS_CAP_PERCENT))
            .floor() as u8;
        // Chừa 91-99% cho giai đoạn remux/finalize để UI không đứng ở 99% trong lúc ffmpeg xử lý.
        // 100% chỉ emit một lần khi toàn bộ pipeline đã hoàn tất ở download_video_offline.
        let capped = computed.min(DOWNLOAD_PROGRESS_CAP_PERCENT);
        let percent = capped.max(guard.last_percent);
        guard.last_percent = percent;
        emit_progress_event(
            app,
            id,
            OfflineProgressStage::Downloading,
            percent,
            format!("Đang tải file về máy... {percent}%"),
        );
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
    let temp_path = temp_download_path(output_path);
    if temp_path.exists() {
        let _ = fs::remove_file(&temp_path);
    }
    let mut file = fs::File::create(&temp_path)
        .map_err(|e| format!("Không tạo được file tạm khi tải offline: {e}"))?;
    let mut preview = Vec::with_capacity(4096);

    use futures_util::StreamExt;
    while let Some(chunk_result) = stream.next().await {
        let chunk = match chunk_result {
            Ok(chunk) => chunk,
            Err(e) => {
                drop(file);
                let _ = fs::remove_file(&temp_path);
                return Err(format!("Đọc dữ liệu tải về thất bại: {e}"));
            }
        };
        if preview.len() < 4096 {
            let remaining = 4096 - preview.len();
            preview.extend_from_slice(&chunk[..chunk.len().min(remaining)]);
        }
        if let Err(e) = file.write_all(&chunk) {
            drop(file);
            let _ = fs::remove_file(&temp_path);
            return Err(format!("Không ghi dữ liệu tải xuống file tạm: {e}"));
        }
        downloaded += chunk.len() as u64;

        if let (Some(app_handle), Some(id)) = (app, download_id) {
            if let Some(state) = &progress_state {
                if total_size > 0 {
                    let fraction = downloaded as f64 / total_size as f64;
                    emit_aggregate_progress(app_handle, id, state, fraction);
                }
            } else if total_size > 0 {
                let percent = (((downloaded as f64 / total_size as f64)
                    * f64::from(DOWNLOAD_PROGRESS_CAP_PERCENT)) as u8)
                    .min(DOWNLOAD_PROGRESS_CAP_PERCENT);
                emit_progress_event(
                    app_handle,
                    id,
                    OfflineProgressStage::Downloading,
                    percent,
                    format!("Đang tải file về máy... {percent}%"),
                );
            }
        }
    }
    if let Err(e) = file.flush() {
        drop(file);
        let _ = fs::remove_file(&temp_path);
        return Err(format!("Không flush được file tải tạm: {e}"));
    }
    drop(file);

    if looks_like_html_document(&content_type, &preview) {
        let _ = fs::remove_file(&temp_path);
        return Err("Nguồn embed trả về trang HTML, không thể tải trực tiếp. Hãy dùng luồng resolve embed trước khi tải offline.".to_string());
    }

    ensure_non_empty_media_file(&temp_path, "Tải offline").map_err(|e| {
        let _ = fs::remove_file(&temp_path);
        e
    })?;
    if output_path.exists() {
        let _ = fs::remove_file(output_path);
    }
    fs::rename(&temp_path, output_path)
        .or_else(|_| {
            fs::copy(&temp_path, output_path).map(|_| {
                let _ = fs::remove_file(&temp_path);
            })
        })
        .map_err(|e| {
            let _ = fs::remove_file(&temp_path);
            format!("Không hoàn tất file tải offline: {e}")
        })?;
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
) -> Result<NativeDownloadResult, String> {
    let trimmed_url = url.trim();
    if trimmed_url.is_empty() {
        return Err(offline_error(
            "source_unsupported",
            OfflineProgressStage::Preparing,
            "URL tải không hợp lệ.",
        ));
    }
    if !(trimmed_url.starts_with("http://") || trimmed_url.starts_with("https://")) {
        return Err(offline_error(
            "source_unsupported",
            OfflineProgressStage::Preparing,
            "Chỉ hỗ trợ URL http/https.",
        ));
    }

    emit_progress_event(
        &app,
        &download_id,
        OfflineProgressStage::Preparing,
        1,
        "Đang kiểm tra runtime tải offline...",
    );
    build_android_runtime_health(&app).map_err(|e| {
        offline_error(
            "export_failed",
            OfflineProgressStage::Preparing,
            format!("Runtime Android chưa sẵn sàng: {e}"),
        )
    })?;

    let client = reqwest::Client::builder()
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) CyPhim/1.0 Safari/537.36")
        .build()
        .map_err(|e| {
            offline_error(
                "source_unsupported",
                OfflineProgressStage::Preparing,
                format!("Không khởi tạo được client tải file: {e}"),
            )
        })?;

    let is_hls_url = trimmed_url.to_lowercase().contains(".m3u8");
    let is_direct_media = looks_like_direct_media_url(trimmed_url);
    let needs_embed_resolve = !is_hls_url && !is_direct_media;

    let effective_url = if needs_embed_resolve {
        emit_progress_event(
            &app,
            &download_id,
            OfflineProgressStage::Resolving,
            8,
            "Đang resolve nguồn embed...",
        );

        match resolve_embed_download_source(&client, trimmed_url).await {
            Ok(resolved) => resolved,
            Err(embed_err) => {
                if cfg!(target_os = "android") {
                    return Err(offline_error(
                        "resolve_failed",
                        OfflineProgressStage::Resolving,
                        format!("Không resolve được nguồn embed để tải offline: {embed_err}"),
                    ));
                }
                match try_download_with_yt_dlp(&app, trimmed_url, &file_name, &download_id).await {
                    Ok(Some(path)) => {
                        let remuxed =
                            remux_transport_stream_file(&app, Path::new(&path), &download_id)
                                .await?;
                        let (final_path, stream_kind, final_mime_hint, container_format) =
                            if let Some(remuxed_media) = remuxed {
                                (
                                    remuxed_media.path.to_string_lossy().to_string(),
                                    "media",
                                    Some(remuxed_media.mime_hint),
                                    Some(remuxed_media.container_format),
                                )
                            } else {
                                let final_path = path;
                                let final_path_buf = PathBuf::from(&final_path);
                                let stream_kind =
                                    if final_path.to_ascii_lowercase().ends_with(".ts") {
                                        "mpegts"
                                    } else {
                                        "media"
                                    };
                                (
                                    final_path,
                                    stream_kind,
                                    infer_media_mime_from_path(&final_path_buf),
                                    infer_container_format_from_path(&final_path_buf),
                                )
                            };
                        return Ok(build_download_result(
                            &download_id,
                            final_path,
                            OfflineStorageFormat::MediaFile,
                            stream_kind,
                            final_mime_hint,
                            container_format,
                        ));
                    }
                    Ok(None) => {
                        return Err(offline_error(
                            "resolve_failed",
                            OfflineProgressStage::Resolving,
                            format!("Không resolve được nguồn embed để tải offline: {embed_err}"),
                        ));
                    }
                    Err(ytdlp_err) => {
                        return Err(offline_error(
                            "resolve_failed",
                            OfflineProgressStage::Resolving,
                            format!("Không resolve được nguồn embed để tải offline: {embed_err}. yt-dlp cũng thất bại: {ytdlp_err}"),
                        ));
                    }
                }
            }
        }
    } else {
        trimmed_url.to_string()
    };

    let output_dir = resolve_download_output_dir(&app)?;
    ensure_writable_directory(&output_dir).map_err(|e| {
        offline_error(
            "export_failed",
            OfflineProgressStage::Preparing,
            format!("Thư mục Downloads/CyPhim chưa sẵn sàng: {e}"),
        )
    })?;
    if cfg!(target_os = "android") {
        ensure_ffmpeg_binary(&app).await.map_err(|e| {
            offline_error(
                "export_failed",
                OfflineProgressStage::Preparing,
                format!("ffmpeg Android chưa sẵn sàng: {e}"),
            )
        })?;
    }

    let safe_name = sanitize_filename(file_name.trim());
    let is_hls_source = if is_hls_url {
        true
    } else {
        detect_hls_source(&client, &effective_url)
            .await
            .unwrap_or(false)
    };

    if is_hls_source {
        let progress_state = Arc::new(Mutex::new(DownloadProgressState::default()));
        let folder_name = if safe_name.is_empty() {
            format!("cyphim_hls_{}", short_hash(&effective_url))
        } else {
            format!("{}_hls", safe_name)
        };
        let hls_dir = ensure_unique_output_path(offline_temp_root_dir(&app)?.join(&folder_name));
        fs::create_dir_all(&hls_dir).map_err(|e| {
            offline_error(
                "export_failed",
                OfflineProgressStage::Preparing,
                format!("Không tạo được thư mục HLS offline: {e}"),
            )
        })?;

        let manifest_name = download_playlist_tree(
            &client,
            &effective_url,
            &hls_dir,
            0,
            Some(&app),
            Some(&download_id),
            Some(progress_state.clone()),
        )
        .await
        .map_err(map_hls_pipeline_error)?;
        let manifest_path = resolve_preferred_offline_manifest_path(&hls_dir.join(manifest_name));

        let final_media_path =
            ensure_unique_output_path(output_dir.join(if safe_name.is_empty() {
                format!("cyphim_offline_{}.mp4", short_hash(&effective_url))
            } else {
                format!("{safe_name}.mp4")
            }));

        match remux_hls_manifest_to_media_file(
            &app,
            &manifest_path,
            &final_media_path,
            &download_id,
        )
        .await
        {
            Ok(remuxed_media) => {
                let _ = fs::remove_dir_all(&hls_dir);
                emit_progress_event(
                    &app,
                    &download_id,
                    OfflineProgressStage::Finalizing,
                    99,
                    "Đang hoàn tất file media...",
                );
                emit_progress_event(
                    &app,
                    &download_id,
                    OfflineProgressStage::Completed,
                    100,
                    "Đã remux xong và lưu file về máy.",
                );
                return Ok(build_download_result(
                    &download_id,
                    remuxed_media.path.to_string_lossy().to_string(),
                    OfflineStorageFormat::MediaFile,
                    "media",
                    Some(remuxed_media.mime_hint),
                    Some(remuxed_media.container_format),
                ));
            }
            Err(remux_error) => {
                if cfg!(target_os = "android") {
                    let _ = fs::remove_dir_all(&hls_dir);
                    return Err(offline_error(
                        "remux_failed",
                        OfflineProgressStage::Remuxing,
                        format!(
                            "Đã tải dữ liệu HLS nhưng không remux được sang file media để mở bằng ứng dụng Android: {remux_error}"
                        ),
                    ));
                }
                emit_progress_event(
                    &app,
                    &download_id,
                    OfflineProgressStage::Finalizing,
                    98,
                    "Remux không thành công, đang giữ fallback HLS...",
                );
                let final_hls_dir = ensure_unique_output_path(output_dir.join(folder_name));
                move_dir_contents(&hls_dir, &final_hls_dir).map_err(|e| {
                    offline_error(
                        "export_failed",
                        OfflineProgressStage::Finalizing,
                        format!("Không thể lưu fallback HLS: {e}"),
                    )
                })?;
                let _ = fs::remove_dir_all(&hls_dir);
                let final_manifest_path =
                    resolve_preferred_offline_manifest_path(&final_hls_dir.join("index.m3u8"));
                emit_progress_event(
                    &app,
                    &download_id,
                    OfflineProgressStage::Completed,
                    100,
                    "Đã lưu fallback HLS cục bộ.",
                );
                return Ok(build_download_result(
                    &download_id,
                    final_manifest_path.to_string_lossy().to_string(),
                    OfflineStorageFormat::HlsFolder,
                    "hls",
                    Some("application/vnd.apple.mpegurl"),
                    None,
                ));
            }
        }
    }

    let ext = file_ext_from_url(&effective_url, "mp4");

    let final_name = if safe_name.is_empty() {
        format!("cyphim_offline.{ext}")
    } else {
        format!("{safe_name}.{ext}")
    };

    let output_path = ensure_unique_output_path(output_dir.join(final_name));
    emit_progress_event(
        &app,
        &download_id,
        OfflineProgressStage::Downloading,
        35,
        "Đang tải file media về máy...",
    );
    download_binary_to_file(
        &client,
        &effective_url,
        &output_path,
        Some(&app),
        Some(&download_id),
        None,
    )
    .await
    .map_err(|e| offline_error("export_failed", OfflineProgressStage::Downloading, e))?;

    let (remuxed_path, stream_kind, final_mime_hint, container_format) =
        match remux_transport_stream_file(&app, &output_path, &download_id).await {
            Ok(Some(remuxed_media)) => (
                remuxed_media.path.to_string_lossy().to_string(),
                "media",
                Some(remuxed_media.mime_hint),
                Some(remuxed_media.container_format),
            ),
            Ok(None) => (
                output_path.to_string_lossy().to_string(),
                if output_path
                    .to_string_lossy()
                    .to_ascii_lowercase()
                    .ends_with(".ts")
                {
                    "mpegts"
                } else {
                    "media"
                },
                infer_media_mime_from_path(&output_path),
                infer_container_format_from_path(&output_path),
            ),
            Err(remux_error) => {
                if cfg!(target_os = "android") {
                    let _ = fs::remove_file(&output_path);
                    return Err(offline_error(
                        "remux_failed",
                        OfflineProgressStage::Remuxing,
                        format!(
                            "Đã tải được luồng TS nhưng không remux được sang MP4 để mở bằng ứng dụng Android: {remux_error}"
                        ),
                    ));
                }
                (
                    output_path.to_string_lossy().to_string(),
                    if output_path
                        .to_string_lossy()
                        .to_ascii_lowercase()
                        .ends_with(".ts")
                    {
                        "mpegts"
                    } else {
                        "media"
                    },
                    infer_media_mime_from_path(&output_path),
                    infer_container_format_from_path(&output_path),
                )
            }
        };
    emit_progress_event(
        &app,
        &download_id,
        OfflineProgressStage::Completed,
        100,
        "Đã lưu file offline vào máy.",
    );

    Ok(build_download_result(
        &download_id,
        remuxed_path,
        OfflineStorageFormat::MediaFile,
        stream_kind,
        final_mime_hint,
        container_format,
    ))
}

#[tauri::command]
async fn delete_offline_download(app: tauri::AppHandle, path: String) -> Result<(), String> {
    let trimmed_path = path.trim();
    if trimmed_path.is_empty() {
        return Err("Đường dẫn tải offline không hợp lệ.".to_string());
    }

    let Some(canonical_target) = resolve_existing_offline_path(&app, trimmed_path)? else {
        return Ok(());
    };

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
async fn resolve_offline_playback_path(app: tauri::AppHandle, path: String) -> Result<String, String> {
    let trimmed_path = path.trim();
    if trimmed_path.is_empty() {
        return Err("Đường dẫn offline không hợp lệ.".to_string());
    }

    let Some(manifest_path) = resolve_existing_offline_path(&app, trimmed_path)? else {
        return Ok(trimmed_path.to_string());
    };

    Ok(resolve_preferred_offline_manifest_path(&manifest_path)
        .to_string_lossy()
        .to_string())
}

#[tauri::command]
async fn inspect_offline_media_kind(app: tauri::AppHandle, path: String) -> Result<String, String> {
    let trimmed_path = path.trim();
    if trimmed_path.is_empty() {
        return Err("Đường dẫn offline không hợp lệ.".to_string());
    }

    let Some(file_path) = resolve_existing_offline_path(&app, trimmed_path)? else {
        return Err("Không tìm thấy file offline.".to_string());
    };

    let lower = trimmed_path.to_ascii_lowercase();
    if lower.ends_with(".m3u8") {
        return Ok("hls".to_string());
    }

    let mut file = fs::File::open(&file_path).map_err(|e| format!("Không đọc được file offline: {e}"))?;
    let mut header = [0_u8; 564];
    let bytes_read = file
        .read(&mut header)
        .map_err(|e| format!("Không đọc được file offline: {e}"))?;
    if looks_like_transport_stream(&header[..bytes_read]) {
        return Ok("mpegts".to_string());
    }

    Ok("media".to_string())
}

#[tauri::command]
async fn tmdb_native_request(path: String, token: String) -> Result<NativeTmdbResponse, String> {
    let trimmed_path = path.trim();
    if !trimmed_path.starts_with('/') || trimmed_path.starts_with("//") {
        return Err("TMDB path không hợp lệ.".to_string());
    }

    let url = format!("https://api.themoviedb.org/3{trimmed_path}");
    let client = reqwest::Client::builder()
        .user_agent("CyPhim/0.2 Android TMDB fallback")
        .build()
        .map_err(|e| format!("Không thể tạo TMDB native client: {e}"))?;

    let response = client
        .get(url)
        .bearer_auth(token.trim())
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|e| format!("Không thể kết nối TMDB native: {e}"))?;

    let status = response.status();
    let status_text = status.canonical_reason().unwrap_or("Unknown").to_string();
    let body_text = response.text().await.unwrap_or_default();
    let body = serde_json::from_str::<serde_json::Value>(&body_text)
        .unwrap_or_else(|_| serde_json::json!({}));

    Ok(NativeTmdbResponse {
        status: status.as_u16(),
        status_text,
        body,
    })
}

#[cfg(target_os = "android")]
#[derive(Deserialize, Serialize)]
struct ImmersiveModeArgs {
    enabled: bool,
}

#[cfg(target_os = "android")]
#[derive(Deserialize, Serialize)]
struct PlayerOrientationArgs {
    mode: String,
}

#[derive(Deserialize, Serialize)]
struct SystemPercentArgs {
    percent: f64,
}

#[derive(Deserialize, Serialize)]
struct EmptyPluginArgs {}

#[derive(Deserialize, Serialize)]
struct SystemVolumePayload {
    current: i32,
    max: i32,
    percent: i32,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct SystemBrightnessPayload {
    current: i32,
    max: i32,
    percent: i32,
    can_write: bool,
}

#[cfg(target_os = "android")]
struct ImmersiveModePlugin<R: tauri::Runtime>(tauri::plugin::PluginHandle<R>);

mod immersive_mode_commands {
    #[cfg(target_os = "android")]
    use super::{EmptyPluginArgs, ImmersiveModeArgs, PlayerOrientationArgs, SystemPercentArgs};
    use super::{SystemBrightnessPayload, SystemVolumePayload};
    use tauri::{AppHandle, Runtime};
    #[cfg(target_os = "android")]
    use tauri::Manager;

    #[cfg(target_os = "android")]
    #[tauri::command]
    pub async fn set_enabled<R: Runtime>(
        app: AppHandle<R>,
        enabled: bool,
    ) -> Result<(), String> {
        let plugin = app
            .try_state::<super::ImmersiveModePlugin<R>>()
            .ok_or_else(|| "Android immersive mode plugin chưa sẵn sàng.".to_string())?;
        plugin
            .0
            .run_mobile_plugin_async("setEnabled", ImmersiveModeArgs { enabled })
            .await
            .map_err(|e| e.to_string())
    }

    #[cfg(not(target_os = "android"))]
    #[tauri::command]
    pub async fn set_enabled<R: Runtime>(
        _app: AppHandle<R>,
        _enabled: bool,
    ) -> Result<(), String> {
        Ok(())
    }

    #[cfg(target_os = "android")]
    #[tauri::command]
    pub async fn set_orientation<R: Runtime>(
        app: AppHandle<R>,
        mode: String,
    ) -> Result<(), String> {
        let normalized_mode = match mode.as_str() {
            "portrait" | "landscape" | "auto" => mode,
            _ => "auto".to_string(),
        };
        let plugin = app
            .try_state::<super::ImmersiveModePlugin<R>>()
            .ok_or_else(|| "Android immersive mode plugin chưa sẵn sàng.".to_string())?;
        plugin
            .0
            .run_mobile_plugin_async(
                "setOrientation",
                PlayerOrientationArgs {
                    mode: normalized_mode,
                },
            )
            .await
            .map_err(|e| e.to_string())
    }

    #[cfg(not(target_os = "android"))]
    #[tauri::command]
    pub async fn set_orientation<R: Runtime>(
        _app: AppHandle<R>,
        _mode: String,
    ) -> Result<(), String> {
        Ok(())
    }

    #[cfg(target_os = "android")]
    #[tauri::command]
    pub async fn get_system_media_volume<R: Runtime>(
        app: AppHandle<R>,
    ) -> Result<SystemVolumePayload, String> {
        let plugin = app
            .try_state::<super::ImmersiveModePlugin<R>>()
            .ok_or_else(|| "Android immersive mode plugin chưa sẵn sàng.".to_string())?;
        plugin
            .0
            .run_mobile_plugin_async("getSystemMediaVolume", EmptyPluginArgs {})
            .await
            .map_err(|e| e.to_string())
    }

    #[cfg(not(target_os = "android"))]
    #[tauri::command]
    pub async fn get_system_media_volume<R: Runtime>(
        _app: AppHandle<R>,
    ) -> Result<SystemVolumePayload, String> {
        Ok(SystemVolumePayload { current: 0, max: 0, percent: 0 })
    }

    #[cfg(target_os = "android")]
    #[tauri::command]
    pub async fn set_system_media_volume<R: Runtime>(
        app: AppHandle<R>,
        percent: f64,
    ) -> Result<SystemVolumePayload, String> {
        let plugin = app
            .try_state::<super::ImmersiveModePlugin<R>>()
            .ok_or_else(|| "Android immersive mode plugin chưa sẵn sàng.".to_string())?;
        plugin
            .0
            .run_mobile_plugin_async("setSystemMediaVolume", SystemPercentArgs { percent })
            .await
            .map_err(|e| e.to_string())
    }

    #[cfg(not(target_os = "android"))]
    #[tauri::command]
    pub async fn set_system_media_volume<R: Runtime>(
        _app: AppHandle<R>,
        _percent: f64,
    ) -> Result<SystemVolumePayload, String> {
        Ok(SystemVolumePayload { current: 0, max: 0, percent: 0 })
    }

    #[cfg(target_os = "android")]
    #[tauri::command]
    pub async fn get_system_brightness<R: Runtime>(
        app: AppHandle<R>,
    ) -> Result<SystemBrightnessPayload, String> {
        let plugin = app
            .try_state::<super::ImmersiveModePlugin<R>>()
            .ok_or_else(|| "Android immersive mode plugin chưa sẵn sàng.".to_string())?;
        plugin
            .0
            .run_mobile_plugin_async("getSystemBrightness", EmptyPluginArgs {})
            .await
            .map_err(|e| e.to_string())
    }

    #[cfg(not(target_os = "android"))]
    #[tauri::command]
    pub async fn get_system_brightness<R: Runtime>(
        _app: AppHandle<R>,
    ) -> Result<SystemBrightnessPayload, String> {
        Ok(SystemBrightnessPayload { current: 0, max: 255, percent: 0, can_write: false })
    }

    #[cfg(target_os = "android")]
    #[tauri::command]
    pub async fn set_system_brightness<R: Runtime>(
        app: AppHandle<R>,
        percent: f64,
    ) -> Result<SystemBrightnessPayload, String> {
        let plugin = app
            .try_state::<super::ImmersiveModePlugin<R>>()
            .ok_or_else(|| "Android immersive mode plugin chưa sẵn sàng.".to_string())?;
        plugin
            .0
            .run_mobile_plugin_async("setSystemBrightness", SystemPercentArgs { percent })
            .await
            .map_err(|e| e.to_string())
    }

    #[cfg(not(target_os = "android"))]
    #[tauri::command]
    pub async fn set_system_brightness<R: Runtime>(
        _app: AppHandle<R>,
        _percent: f64,
    ) -> Result<SystemBrightnessPayload, String> {
        Ok(SystemBrightnessPayload { current: 0, max: 255, percent: 0, can_write: false })
    }

    #[cfg(target_os = "android")]
    #[tauri::command]
    pub async fn can_write_system_settings<R: Runtime>(
        app: AppHandle<R>,
    ) -> Result<bool, String> {
        let plugin = app
            .try_state::<super::ImmersiveModePlugin<R>>()
            .ok_or_else(|| "Android immersive mode plugin chưa sẵn sàng.".to_string())?;
        let payload: serde_json::Value = plugin
            .0
            .run_mobile_plugin_async("canWriteSystemSettings", EmptyPluginArgs {})
            .await
            .map_err(|e| e.to_string())?;
        Ok(payload.get("value").and_then(|value| value.as_bool()).unwrap_or(false))
    }

    #[cfg(not(target_os = "android"))]
    #[tauri::command]
    pub async fn can_write_system_settings<R: Runtime>(
        _app: AppHandle<R>,
    ) -> Result<bool, String> {
        Ok(false)
    }

    #[cfg(target_os = "android")]
    #[tauri::command]
    pub async fn open_write_settings_panel<R: Runtime>(
        app: AppHandle<R>,
    ) -> Result<(), String> {
        let plugin = app
            .try_state::<super::ImmersiveModePlugin<R>>()
            .ok_or_else(|| "Android immersive mode plugin chưa sẵn sàng.".to_string())?;
        plugin
            .0
            .run_mobile_plugin_async("openWriteSettingsPanel", EmptyPluginArgs {})
            .await
            .map_err(|e| e.to_string())
    }

    #[cfg(not(target_os = "android"))]
    #[tauri::command]
    pub async fn open_write_settings_panel<R: Runtime>(
        _app: AppHandle<R>,
    ) -> Result<(), String> {
        Ok(())
    }
}

fn immersive_mode_plugin<R: tauri::Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri::plugin::Builder::new("immersive-mode")
        .setup(|_app, _api| {
            #[cfg(target_os = "android")]
            {
                match _api.register_android_plugin("com.cyphim.app", "ImmersiveModePlugin") {
                    Ok(handle) => {
                        _app.manage(ImmersiveModePlugin(handle));
                    }
                    Err(error) => {
                        eprintln!("Không đăng ký được Android immersive mode plugin: {error}");
                    }
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            immersive_mode_commands::set_enabled,
            immersive_mode_commands::set_orientation,
            immersive_mode_commands::get_system_media_volume,
            immersive_mode_commands::set_system_media_volume,
            immersive_mode_commands::get_system_brightness,
            immersive_mode_commands::set_system_brightness,
            immersive_mode_commands::can_write_system_settings,
            immersive_mode_commands::open_write_settings_panel,
        ])
        .build()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(target_os = "android")]
    install_android_rustls_provider();

    std::panic::set_hook(Box::new(|panic_info| {
        eprintln!("CyPhim Rust panic: {panic_info}");
    }));

    let builder = tauri::Builder::default()
        .plugin(android_updater::plugin())
        .plugin(immersive_mode_plugin())
        .plugin(tauri_plugin_opener::init());

    #[cfg(not(target_os = "android"))]
    let builder = builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build());

    builder
        .invoke_handler(tauri::generate_handler![
            download_video_offline,
            delete_offline_download,
            resolve_offline_playback_path,
            inspect_offline_media_kind,
            tmdb_native_request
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
