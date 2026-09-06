mod android_updater;
mod immersive_mode;
mod offline;
mod phimapi;
mod tmdb;

#[cfg(target_os = "android")]
fn install_android_rustls_provider() {
    let _ = rustls::crypto::ring::default_provider().install_default();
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
        .plugin(immersive_mode::plugin())
        .plugin(tauri_plugin_opener::init());

    #[cfg(not(target_os = "android"))]
    let builder = builder
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build());

    builder
        .invoke_handler(tauri::generate_handler![
            offline::download_hls_offline,
            offline::delete_offline_download,
            offline::resolve_offline_playback_path,
            offline::inspect_offline_media_kind,
            tmdb::tmdb_native_request,
            phimapi::phimapi_native_request,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
