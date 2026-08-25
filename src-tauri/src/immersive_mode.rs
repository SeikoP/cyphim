use serde::{Deserialize, Serialize};

#[cfg(target_os = "android")]
#[derive(Deserialize, Serialize)]
struct EnabledArgs {
    enabled: bool,
}

#[cfg(target_os = "android")]
#[derive(Deserialize, Serialize)]
struct OrientationArgs {
    mode: String,
}

#[cfg(target_os = "android")]
#[derive(Deserialize, Serialize)]
struct PercentArgs {
    percent: f64,
}

#[cfg(target_os = "android")]
#[derive(Deserialize, Serialize)]
struct EmptyArgs {}

#[derive(Deserialize, Serialize)]
struct VolumePayload {
    current: i32,
    max: i32,
    percent: i32,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct BrightnessPayload {
    current: i32,
    max: i32,
    percent: i32,
    can_write: bool,
}

#[cfg(target_os = "android")]
struct ImmersiveModePlugin<R: tauri::Runtime>(tauri::plugin::PluginHandle<R>);

#[cfg(target_os = "android")]
impl<R: tauri::Runtime> std::ops::Deref for ImmersiveModePlugin<R> {
    type Target = tauri::plugin::PluginHandle<R>;

    fn deref(&self) -> &Self::Target {
        &self.0
    }
}

mod commands {
    use super::{BrightnessPayload, VolumePayload};
    #[cfg(target_os = "android")]
    use super::{EmptyArgs, EnabledArgs, ImmersiveModePlugin, OrientationArgs, PercentArgs};
    #[cfg(target_os = "android")]
    use tauri::Manager;
    use tauri::{AppHandle, Runtime};

    #[cfg(target_os = "android")]
    fn handle<R: Runtime>(app: &AppHandle<R>) -> Result<tauri::State<'_, ImmersiveModePlugin<R>>, String> {
        app.try_state::<ImmersiveModePlugin<R>>()
            .ok_or_else(|| "Android immersive mode plugin chưa sẵn sàng.".to_string())
    }

    #[cfg(target_os = "android")]
    #[tauri::command]
    pub async fn set_enabled<R: Runtime>(app: AppHandle<R>, enabled: bool) -> Result<(), String> {
        handle(&app)?
            .run_mobile_plugin_async("setEnabled", EnabledArgs { enabled })
            .await
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "android"))]
    #[tauri::command]
    pub async fn set_enabled<R: Runtime>(_app: AppHandle<R>, _enabled: bool) -> Result<(), String> {
        Ok(())
    }

    #[cfg(target_os = "android")]
    #[tauri::command]
    pub async fn set_orientation<R: Runtime>(
        app: AppHandle<R>,
        mode: String,
    ) -> Result<(), String> {
        let mode = if matches!(mode.as_str(), "portrait" | "landscape" | "auto") {
            mode
        } else {
            "auto".to_string()
        };
        handle(&app)?
            .run_mobile_plugin_async("setOrientation", OrientationArgs { mode })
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
    ) -> Result<VolumePayload, String> {
        handle(&app)?
            .run_mobile_plugin_async("getSystemMediaVolume", EmptyArgs {})
            .await
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "android"))]
    #[tauri::command]
    pub async fn get_system_media_volume<R: Runtime>(
        _app: AppHandle<R>,
    ) -> Result<VolumePayload, String> {
        Ok(VolumePayload {
            current: 0,
            max: 0,
            percent: 0,
        })
    }

    #[cfg(target_os = "android")]
    #[tauri::command]
    pub async fn set_system_media_volume<R: Runtime>(
        app: AppHandle<R>,
        percent: f64,
    ) -> Result<VolumePayload, String> {
        handle(&app)?
            .run_mobile_plugin_async("setSystemMediaVolume", PercentArgs { percent })
            .await
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "android"))]
    #[tauri::command]
    pub async fn set_system_media_volume<R: Runtime>(
        _app: AppHandle<R>,
        _percent: f64,
    ) -> Result<VolumePayload, String> {
        Ok(VolumePayload {
            current: 0,
            max: 0,
            percent: 0,
        })
    }

    #[cfg(target_os = "android")]
    #[tauri::command]
    pub async fn get_system_brightness<R: Runtime>(
        app: AppHandle<R>,
    ) -> Result<BrightnessPayload, String> {
        handle(&app)?
            .run_mobile_plugin_async("getSystemBrightness", EmptyArgs {})
            .await
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "android"))]
    #[tauri::command]
    pub async fn get_system_brightness<R: Runtime>(
        _app: AppHandle<R>,
    ) -> Result<BrightnessPayload, String> {
        Ok(BrightnessPayload {
            current: 0,
            max: 255,
            percent: 0,
            can_write: false,
        })
    }

    #[cfg(target_os = "android")]
    #[tauri::command]
    pub async fn set_system_brightness<R: Runtime>(
        app: AppHandle<R>,
        percent: f64,
    ) -> Result<BrightnessPayload, String> {
        handle(&app)?
            .run_mobile_plugin_async("setSystemBrightness", PercentArgs { percent })
            .await
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "android"))]
    #[tauri::command]
    pub async fn set_system_brightness<R: Runtime>(
        _app: AppHandle<R>,
        _percent: f64,
    ) -> Result<BrightnessPayload, String> {
        Ok(BrightnessPayload {
            current: 0,
            max: 255,
            percent: 0,
            can_write: false,
        })
    }

    #[cfg(target_os = "android")]
    #[tauri::command]
    pub async fn can_write_system_settings<R: Runtime>(app: AppHandle<R>) -> Result<bool, String> {
        let value: serde_json::Value = handle(&app)?
            .run_mobile_plugin_async("canWriteSystemSettings", EmptyArgs {})
            .await
            .map_err(|e| e.to_string())?;
        Ok(value
            .get("value")
            .and_then(|entry| entry.as_bool())
            .unwrap_or(false))
    }
    #[cfg(not(target_os = "android"))]
    #[tauri::command]
    pub async fn can_write_system_settings<R: Runtime>(_app: AppHandle<R>) -> Result<bool, String> {
        Ok(false)
    }

    #[cfg(target_os = "android")]
    #[tauri::command]
    pub async fn open_write_settings_panel<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
        handle(&app)?
            .run_mobile_plugin_async("openWriteSettingsPanel", EmptyArgs {})
            .await
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "android"))]
    #[tauri::command]
    pub async fn open_write_settings_panel<R: Runtime>(_app: AppHandle<R>) -> Result<(), String> {
        Ok(())
    }
}

pub(crate) fn plugin<R: tauri::Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri::plugin::Builder::new("immersive-mode")
        .setup(|_app, _api| {
            #[cfg(target_os = "android")]
            match _api.register_android_plugin("com.cyphim.app", "ImmersiveModePlugin") {
                Ok(handle) => {
                    use tauri::Manager;
                    _app.manage(ImmersiveModePlugin(handle));
                }
                Err(error) => {
                    eprintln!("Không đăng ký được Android immersive mode plugin: {error}")
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::set_enabled,
            commands::set_orientation,
            commands::get_system_media_volume,
            commands::set_system_media_volume,
            commands::get_system_brightness,
            commands::set_system_brightness,
            commands::can_write_system_settings,
            commands::open_write_settings_panel,
        ])
        .build()
}
