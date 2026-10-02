use futures_util::{future::BoxFuture, stream, StreamExt};
use std::{fs, io::Write, path::Path};

use super::hls_manifest::{
    file_extension, parse_quoted_uri, replace_quoted_uri, resolve_url, short_hash,
    snapshot_manifest,
};
use super::hls_progress::{
    complete_task, emit_progress, ensure_asset_size, record_bytes, register_tasks, SharedProgress,
};

const MAX_PLAYLIST_DEPTH: usize = 5;
const MAX_MANIFEST_BYTES: usize = 2 * 1024 * 1024;
const MAX_PLAYLIST_PROBE_BYTES: usize = 1024;
const MAX_CONCURRENT_ASSETS: usize = 4;

async fn read_response_limited(
    response: reqwest::Response,
    limit: usize,
    label: &str,
) -> Result<Vec<u8>, String> {
    if response.content_length().unwrap_or(0) > limit as u64 {
        return Err(format!("{label} vượt quá giới hạn an toàn."));
    }
    let mut bytes = Vec::with_capacity(limit.min(64 * 1024));
    let mut stream = response.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|e| format!("Không đọc được {label}: {e}"))?;
        if bytes.len().saturating_add(chunk.len()) > limit {
            return Err(format!("{label} vượt quá giới hạn an toàn."));
        }
        bytes.extend_from_slice(&chunk);
    }
    Ok(bytes)
}

pub(super) async fn download_hls_tree(
    client: &reqwest::Client,
    playlist_url: &str,
    output_dir: &Path,
    app: &tauri::AppHandle,
    download_id: &str,
) -> Result<String, String> {
    let progress = SharedProgress::default();
    register_tasks(&progress, 1)?;
    download_playlist_tree(
        client,
        playlist_url,
        output_dir,
        0,
        app,
        download_id,
        progress,
    )
    .await
}

fn download_playlist_tree<'a>(
    client: &'a reqwest::Client,
    playlist_url: &'a str,
    output_dir: &'a Path,
    depth: usize,
    app: &'a tauri::AppHandle,
    download_id: &'a str,
    progress: SharedProgress,
) -> BoxFuture<'a, Result<String, String>> {
    Box::pin(async move {
        if depth > MAX_PLAYLIST_DEPTH {
            return Err("Playlist lồng quá sâu, đã dừng để đảm bảo an toàn.".to_string());
        }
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
        let bytes = read_response_limited(response, MAX_MANIFEST_BYTES, "manifest HLS").await?;
        record_bytes(&progress, bytes.len() as u64)?;
        let body = String::from_utf8(bytes.to_vec())
            .map_err(|_| "Manifest HLS không phải UTF-8 hợp lệ.".to_string())?;
        if !body.trim_start().starts_with("#EXTM3U") {
            return Err("Nguồn không trả về manifest HLS hợp lệ.".to_string());
        }
        let body = snapshot_manifest(&body);
        let asset_count = body
            .lines()
            .filter(|line| {
                let line = line.trim();
                (!line.is_empty() && !line.starts_with('#')) || line.contains("URI=\"")
            })
            .count() as u64;
        register_tasks(&progress, asset_count)?;
        complete_task(app, download_id, &progress, 0.0);

        let mut next_index = 0usize;
        let indexed_lines = body.lines().map(|original| {
            let line = original.trim().to_string();
            let index = next_index;
            if (!line.is_empty() && !line.starts_with('#')) || line.contains("URI=\"") {
                next_index += 1;
            }
            (line, index)
        }).collect::<Vec<_>>();

        let rewritten = stream::iter(indexed_lines)
            .map(|(line, index)| {
                rewrite_playlist_line(
                    client,
                    playlist_url,
                    line,
                    output_dir,
                    depth,
                    index,
                    app,
                    download_id,
                    progress.clone(),
                )
            })
            .buffered(MAX_CONCURRENT_ASSETS)
            .collect::<Vec<_>>()
            .await
            .into_iter()
            .collect::<Result<Vec<_>, _>>()?;

        let manifest_name = if depth == 0 {
            "index.m3u8".to_string()
        } else {
            format!("playlist_{depth}.m3u8")
        };
        fs::write(output_dir.join(&manifest_name), rewritten.join("\n"))
            .map_err(|e| format!("Không ghi được manifest offline: {e}"))?;
        Ok(manifest_name)
    })
}

async fn rewrite_playlist_line(
    client: &reqwest::Client,
    playlist_url: &str,
    line: String,
    output_dir: &Path,
    depth: usize,
    index: usize,
    app: &tauri::AppHandle,
    download_id: &str,
    progress: SharedProgress,
) -> Result<String, String> {
    if line.is_empty() {
        return Ok(String::new());
    }
    if line.starts_with('#') {
        return download_tag_asset(
            client,
            playlist_url,
            &line,
            output_dir,
            depth,
            index,
            app,
            download_id,
            &progress,
        )
        .await;
    }

    let absolute = resolve_url(playlist_url, &line)?;
    if is_child_playlist(client, &absolute).await {
        let child_dir_name = format!("pl_{index:04}_{}", short_hash(&absolute));
        let child_dir = output_dir.join(&child_dir_name);
        fs::create_dir_all(&child_dir)
            .map_err(|e| format!("Không tạo được thư mục playlist con: {e}"))?;
        let child_manifest = download_playlist_tree(
            client,
            &absolute,
            &child_dir,
            depth + 1,
            app,
            download_id,
            progress,
        )
        .await?;
        return Ok(format!("{child_dir_name}/{child_manifest}"));
    }

    let name = format!(
        "seg_{index:05}_{}.{}",
        short_hash(&absolute),
        file_extension(&absolute, "ts")
    );
    download_asset(
        client,
        &absolute,
        &output_dir.join(&name),
        app,
        download_id,
        &progress,
    )
    .await?;
    Ok(name)
}

async fn download_tag_asset(
    client: &reqwest::Client,
    playlist_url: &str,
    line: &str,
    output_dir: &Path,
    depth: usize,
    index: usize,
    app: &tauri::AppHandle,
    download_id: &str,
    progress: &SharedProgress,
) -> Result<String, String> {
    let Some(target) = parse_quoted_uri(line) else {
        return Ok(line.to_string());
    };
    let absolute = resolve_url(playlist_url, &target)?;
    if is_child_playlist(client, &absolute).await {
        let child_dir_name = format!("media_{index:04}_{}", short_hash(&absolute));
        let child_dir = output_dir.join(&child_dir_name);
        fs::create_dir_all(&child_dir)
            .map_err(|e| format!("Không tạo được thư mục media playlist: {e}"))?;
        let manifest = download_playlist_tree(
            client,
            &absolute,
            &child_dir,
            depth + 1,
            app,
            download_id,
            progress.clone(),
        )
        .await?;
        return Ok(replace_quoted_uri(
            line,
            &format!("{child_dir_name}/{manifest}"),
        ));
    }
    let name = format!(
        "key_{index:04}_{}.{}",
        short_hash(&absolute),
        file_extension(&absolute, "key")
    );
    download_asset(
        client,
        &absolute,
        &output_dir.join(&name),
        app,
        download_id,
        progress,
    )
    .await?;
    Ok(replace_quoted_uri(line, &name))
}

async fn download_asset(
    client: &reqwest::Client,
    url: &str,
    output: &Path,
    app: &tauri::AppHandle,
    download_id: &str,
    progress: &SharedProgress,
) -> Result<(), String> {
    let response = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("Không thể tải segment: {e}"))?;
    if !response.status().is_success() {
        return Err(format!(
            "Tải segment thất bại (HTTP {}).",
            response.status()
        ));
    }
    let total = response.content_length().unwrap_or(0);
    ensure_asset_size(total)?;
    let temporary = output.with_extension(format!(
        "{}.part",
        output.extension().and_then(|v| v.to_str()).unwrap_or("bin")
    ));
    let mut file =
        fs::File::create(&temporary).map_err(|e| format!("Không tạo được file segment: {e}"))?;
    let mut downloaded = 0u64;
    let mut stream = response.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|e| format!("Không đọc được segment: {e}"))?;
        record_bytes(progress, chunk.len() as u64)?;
        ensure_asset_size(downloaded.saturating_add(chunk.len() as u64))?;
        file.write_all(&chunk)
            .map_err(|e| format!("Không ghi được segment: {e}"))?;
        downloaded += chunk.len() as u64;
        emit_progress(
            app,
            download_id,
            progress,
            if total > 0 {
                downloaded as f64 / total as f64
            } else {
                0.0
            },
        );
    }
    file.flush()
        .map_err(|e| format!("Không hoàn tất segment: {e}"))?;
    if downloaded == 0 {
        let _ = fs::remove_file(&temporary);
        return Err("Segment HLS tải về rỗng.".to_string());
    }
    fs::rename(&temporary, output).map_err(|e| format!("Không lưu được segment: {e}"))?;
    complete_task(app, download_id, progress, 0.0);
    Ok(())
}

async fn is_child_playlist(client: &reqwest::Client, url: &str) -> bool {
    let lower = url.to_ascii_lowercase();
    if lower.contains(".m3u8") {
        return true;
    }
    if [".ts", ".m4s", ".mp4", ".aac", ".mp3", ".vtt"]
        .iter()
        .any(|ext| lower.contains(ext))
    {
        return false;
    }
    let Ok(response) = client
        .get(url)
        .header(reqwest::header::RANGE, "bytes=0-1023")
        .send()
        .await
    else {
        return false;
    };
    if !response.status().is_success() {
        return false;
    }
    read_response_limited(response, MAX_PLAYLIST_PROBE_BYTES, "playlist probe")
        .await
        .ok()
        .and_then(|bytes| String::from_utf8(bytes).ok())
        .map(|body| body.trim_start().starts_with("#EXTM3U"))
        .unwrap_or(false)
}
