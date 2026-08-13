#![cfg_attr(not(target_os = "android"), allow(dead_code, unused_variables))]

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Runtime};

#[cfg(target_os = "android")]
use serde::de::DeserializeOwned;
#[cfg(target_os = "android")]
use tauri::Manager;

#[cfg(target_os = "android")]
struct AndroidUpdaterPlugin<R: Runtime>(tauri::plugin::PluginHandle<R>);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ManifestArgs {
    manifest_url: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct StartDownloadArgs {
    apk_url: String,
    expected_sha256: String,
    version: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DownloadIdArgs {
    download_id: String,
}

#[derive(Serialize)]
struct EmptyArgs {}

#[derive(Deserialize)]
struct CurrentVersionResult {
    version: String,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AndroidManifest {
    version: String,
    notes: String,
    pub_date: String,
    release_url: String,
    apk_url: String,
    sha256: String,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadStatus {
    id: String,
    phase: String,
    downloaded_bytes: u64,
    total_bytes: u64,
    error_message: String,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallCapability {
    can_request_package_installs: bool,
    permission_settings_target: String,
}

#[derive(Deserialize)]
struct PermissionSettingsResult {
    target: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct StartDownloadResult {
    download_id: String,
}

#[cfg(target_os = "android")]
async fn run_mobile<R, A, T>(app: AppHandle<R>, command: &str, args: A) -> Result<T, String>
where
    R: Runtime,
    A: Serialize,
    T: DeserializeOwned,
{
    let plugin = app
        .try_state::<AndroidUpdaterPlugin<R>>()
        .ok_or_else(|| "Android updater plugin chưa sẵn sàng.".to_string())?;
    plugin
        .0
        .run_mobile_plugin_async(command, args)
        .await
        .map_err(|error| error.to_string())
}

#[allow(non_snake_case)]
#[tauri::command]
async fn fetchManifest<R: Runtime>(
    app: AppHandle<R>,
    manifest_url: String,
) -> Result<AndroidManifest, String> {
    #[cfg(target_os = "android")]
    return run_mobile(app, "fetchManifest", ManifestArgs { manifest_url }).await;
    #[cfg(not(target_os = "android"))]
    Err("Android updater chỉ khả dụng trên Android.".to_string())
}

#[allow(non_snake_case)]
#[tauri::command]
async fn getCurrentVersion<R: Runtime>(app: AppHandle<R>) -> Result<String, String> {
    #[cfg(target_os = "android")]
    {
        let result: CurrentVersionResult =
            run_mobile(app, "getCurrentVersion", EmptyArgs {}).await?;
        return Ok(result.version);
    }
    #[cfg(not(target_os = "android"))]
    Err("Android updater chỉ khả dụng trên Android.".to_string())
}

#[allow(non_snake_case)]
#[tauri::command]
async fn startDownload<R: Runtime>(
    app: AppHandle<R>,
    apk_url: String,
    expected_sha256: String,
    version: String,
) -> Result<String, String> {
    #[cfg(target_os = "android")]
    {
        let result: StartDownloadResult = run_mobile(
            app,
            "startDownload",
            StartDownloadArgs { apk_url, expected_sha256, version },
        ).await?;
        return Ok(result.download_id);
    }
    #[cfg(not(target_os = "android"))]
    Err("Android updater chỉ khả dụng trên Android.".to_string())
}

#[allow(non_snake_case)]
#[tauri::command]
async fn getDownloadStatus<R: Runtime>(
    app: AppHandle<R>,
    download_id: String,
) -> Result<DownloadStatus, String> {
    #[cfg(target_os = "android")]
    return run_mobile(app, "getDownloadStatus", DownloadIdArgs { download_id }).await;
    #[cfg(not(target_os = "android"))]
    Err("Android updater chỉ khả dụng trên Android.".to_string())
}

#[allow(non_snake_case)]
#[tauri::command]
async fn installDownloadedUpdate<R: Runtime>(
    app: AppHandle<R>,
    download_id: String,
) -> Result<(), String> {
    #[cfg(target_os = "android")]
    return run_mobile(app, "installDownloadedUpdate", DownloadIdArgs { download_id }).await;
    #[cfg(not(target_os = "android"))]
    Err("Android updater chỉ khả dụng trên Android.".to_string())
}

#[allow(non_snake_case)]
#[tauri::command]
async fn getInstallCapability<R: Runtime>(app: AppHandle<R>) -> Result<InstallCapability, String> {
    #[cfg(target_os = "android")]
    return run_mobile(app, "getInstallCapability", EmptyArgs {}).await;
    #[cfg(not(target_os = "android"))]
    Err("Android updater chỉ khả dụng trên Android.".to_string())
}

#[allow(non_snake_case)]
#[tauri::command]
async fn openInstallPermissionSettings<R: Runtime>(app: AppHandle<R>) -> Result<String, String> {
    #[cfg(target_os = "android")]
    {
        let result: PermissionSettingsResult =
            run_mobile(app, "openInstallPermissionSettings", EmptyArgs {}).await?;
        return Ok(result.target);
    }
    #[cfg(not(target_os = "android"))]
    Err("Android updater chỉ khả dụng trên Android.".to_string())
}

#[allow(non_snake_case)]
#[tauri::command]
async fn discardDownloadedUpdate<R: Runtime>(
    app: AppHandle<R>,
    download_id: String,
) -> Result<(), String> {
    #[cfg(target_os = "android")]
    return run_mobile(app, "discardDownloadedUpdate", DownloadIdArgs { download_id }).await;
    #[cfg(not(target_os = "android"))]
    Err("Android updater chỉ khả dụng trên Android.".to_string())
}

pub fn plugin<R: Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri::plugin::Builder::new("android-updater")
        .setup(|app, api| {
            #[cfg(target_os = "android")]
            match api.register_android_plugin("com.cyphim.app", "AndroidUpdaterPlugin") {
                Ok(handle) => {
                    app.manage(AndroidUpdaterPlugin(handle));
                }
                Err(error) => eprintln!("Không đăng ký được Android updater plugin: {error}"),
            };
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            fetchManifest,
            getCurrentVersion,
            startDownload,
            getDownloadStatus,
            installDownloadedUpdate,
            getInstallCapability,
            openInstallPermissionSettings,
            discardDownloadedUpdate,
        ])
        .build()
}
