use std::{
    fs,
    path::{Component, Path, PathBuf},
};
use tauri::Manager;

pub(super) fn offline_root_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_data_dir()
        .map_err(|_| "Không tìm thấy thư mục lưu offline.".to_string())?;
    let output = base.join("offline");
    fs::create_dir_all(&output).map_err(|e| format!("Không tạo được thư mục offline: {e}"))?;
    Ok(output)
}

fn allowed_roots(app: &tauri::AppHandle) -> Result<Vec<PathBuf>, String> {
    let mut roots = vec![offline_root_dir(app)?];
    if let Ok(downloads) = app.path().download_dir() {
        let legacy = downloads.join("CyPhim");
        if legacy.exists() {
            roots.push(legacy);
        }
    }
    Ok(roots)
}

pub(super) fn resolve_existing_path(
    app: &tauri::AppHandle,
    path: &str,
) -> Result<Option<PathBuf>, String> {
    let target = PathBuf::from(path.trim());
    if path.trim().is_empty() {
        return Err("Đường dẫn offline không hợp lệ.".to_string());
    }
    if !target.exists() {
        return Ok(None);
    }
    let canonical = target
        .canonicalize()
        .map_err(|e| format!("Không truy cập được file offline: {e}"))?;
    let allowed = allowed_roots(app)?
        .into_iter()
        .any(|root| canonical.starts_with(root.canonicalize().unwrap_or(root)));
    if !allowed {
        return Err("Chỉ được truy cập file trong thư mục offline của CyPhim.".to_string());
    }
    Ok(Some(canonical))
}

fn is_bundle_manifest(path: &Path, roots: &[PathBuf]) -> bool {
    let is_index = path
        .file_name()
        .and_then(|value| value.to_str())
        .map(|name| name.eq_ignore_ascii_case("index.m3u8"))
        .unwrap_or(false);
    let Some(parent) = path.parent() else {
        return false;
    };
    let has_bundle_name = parent
        .file_name()
        .and_then(|value| value.to_str())
        .map(|name| name.contains("_hls"))
        .unwrap_or(false);
    is_index
        && has_bundle_name
        && roots
            .iter()
            .any(|root| parent.parent() == Some(root.as_path()))
}

fn deletion_target_for_roots(target: PathBuf, roots: &[PathBuf]) -> Result<PathBuf, String> {
    if roots.iter().any(|root| target == *root) {
        return Err("Không được xóa toàn bộ thư mục offline.".to_string());
    }
    if target.is_file() && is_bundle_manifest(&target, roots) {
        return Ok(target.parent().map(PathBuf::from).unwrap_or(target));
    }
    Ok(target)
}

pub(super) fn deletion_target(app: &tauri::AppHandle, target: PathBuf) -> Result<PathBuf, String> {
    let roots = allowed_roots(app)?
        .into_iter()
        .map(|root| root.canonicalize().unwrap_or(root))
        .collect::<Vec<_>>();
    deletion_target_for_roots(target, &roots)
}

pub(super) fn unique_output_path(path: PathBuf) -> PathBuf {
    if !path.exists() {
        return path;
    }
    let parent = path.parent().unwrap_or_else(|| Path::new("."));
    let name = path
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("cyphim_offline");
    (1..5000)
        .map(|index| parent.join(format!("{name}_{index}")))
        .find(|candidate| !candidate.exists())
        .unwrap_or(path)
}

pub(super) fn preferred_manifest(path: &Path) -> PathBuf {
    let Ok(content) = fs::read_to_string(path) else {
        return path.to_path_buf();
    };
    let entries = content
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty() && !line.starts_with('#'))
        .collect::<Vec<_>>();
    if entries.len() != 1 || !entries[0].to_ascii_lowercase().contains(".m3u8") {
        return path.to_path_buf();
    }
    if Path::new(entries[0])
        .components()
        .any(|part| !matches!(part, Component::Normal(_)))
    {
        return path.to_path_buf();
    }
    path.parent()
        .map(|parent| parent.join(entries[0]))
        .filter(|candidate| candidate.exists())
        .unwrap_or_else(|| path.to_path_buf())
}

#[cfg(test)]
mod tests {
    use super::{deletion_target_for_roots, is_bundle_manifest};
    use std::path::PathBuf;

    #[test]
    fn root_level_manifest_is_not_treated_as_bundle_directory() {
        let root = PathBuf::from("C:/app/offline");
        assert!(!is_bundle_manifest(
            &root.join("index.m3u8"),
            &[root.clone()]
        ));
        assert!(is_bundle_manifest(
            &root.join("movie_hls/index.m3u8"),
            &[root]
        ));
    }

    #[test]
    fn refuses_to_delete_offline_root() {
        let root = PathBuf::from("C:/app/offline");
        assert!(deletion_target_for_roots(root.clone(), &[root]).is_err());
    }
}
