use std::{
    env, fs, io,
    path::{Path, PathBuf},
};

fn copy_dir_recursive(source: &Path, target: &Path) -> io::Result<()> {
    fs::create_dir_all(target)?;

    for entry in fs::read_dir(source)? {
        let entry = entry?;
        let source_path = entry.path();
        let target_path = target.join(entry.file_name());

        if entry.file_type()?.is_dir() {
            copy_dir_recursive(&source_path, &target_path)?;
        } else {
            if let Some(parent) = target_path.parent() {
                fs::create_dir_all(parent)?;
            }
            fs::copy(&source_path, &target_path)?;
        }
    }

    Ok(())
}

fn sync_android_dir(relative_source: &str, relative_target: &[&str]) {
    let manifest_dir =
        PathBuf::from(env::var("CARGO_MANIFEST_DIR").expect("missing CARGO_MANIFEST_DIR"));
    let source_root = manifest_dir.join(relative_source);
    let mut target_root = manifest_dir
        .join("gen")
        .join("android")
        .join("app")
        .join("src")
        .join("main");
    for segment in relative_target {
        target_root = target_root.join(segment);
    }

    println!("cargo:rerun-if-changed={}", source_root.display());

    if !source_root.exists() {
        return;
    }

    if let Err(error) = copy_dir_recursive(&source_root, &target_root) {
        panic!(
            "khong the dong bo android assets tu {} -> {}: {error}",
            source_root.display(),
            target_root.display()
        );
    }
}

fn main() {
    sync_android_dir("android", &[]);
    sync_android_dir("android-jniLibs", &["jniLibs"]);
    const IMMERSIVE_MODE_COMMANDS: &[&str] = &["set_enabled", "set_orientation"];
    const NATIVE_PLAYER_COMMANDS: &[&str] = &["launch", "open_external"];
    const ANDROID_UPDATER_COMMANDS: &[&str] = &[
        "fetchManifest",
        "getCurrentVersion",
        "startDownload",
        "getDownloadStatus",
        "installDownloadedUpdate",
        "getInstallCapability",
        "openInstallPermissionSettings",
        "discardDownloadedUpdate",
    ];

    tauri_build::try_build(
        tauri_build::Attributes::new()
            .plugin(
                "immersive-mode",
                tauri_build::InlinedPlugin::new()
                    .commands(IMMERSIVE_MODE_COMMANDS)
                    .default_permission(tauri_build::DefaultPermissionRule::AllowAllCommands),
            )
            .plugin(
                "native-player",
                tauri_build::InlinedPlugin::new()
                    .commands(NATIVE_PLAYER_COMMANDS)
                    .default_permission(tauri_build::DefaultPermissionRule::AllowAllCommands),
            )
            .plugin(
                "android-updater",
                tauri_build::InlinedPlugin::new()
                    .commands(ANDROID_UPDATER_COMMANDS)
                    .default_permission(tauri_build::DefaultPermissionRule::AllowAllCommands),
            ),
    )
    .expect("failed to run tauri build");
}
