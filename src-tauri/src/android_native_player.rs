use serde::{Deserialize, Serialize};
use tauri::{
    ipc::Channel,
    plugin::{Builder, TauriPlugin},
    AppHandle, Runtime,
};
#[cfg(target_os = "android")]
use tauri::{plugin::{PluginApi, PluginHandle}, Manager};

#[cfg(target_os = "android")]
const PLUGIN_IDENTIFIER: &str = "com.cyphim.app";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AndroidNativePlayerEpisodeRouteTarget {
    pub episode_name: String,
    pub episode_slug: Option<String>,
    pub server_name: String,
    pub embed_url: Option<String>,
    pub m3u8_url: Option<String>,
    pub media_url: Option<String>,
    pub mpegts_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AndroidNativePlayerLaunchPayload {
    pub source_kind: String,
    pub source_url: String,
    pub title: String,
    pub resume_at: f64,
    pub movie_slug: String,
    pub movie_name: String,
    pub poster_url: Option<String>,
    pub episode_name: String,
    pub episode_slug: Option<String>,
    pub server_name: String,
    pub next_episode: Option<AndroidNativePlayerEpisodeRouteTarget>,
    pub prev_episode: Option<AndroidNativePlayerEpisodeRouteTarget>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AndroidNativePlayerCheckpoint {
    pub position: f64,
    pub duration: f64,
    pub ended: bool,
    pub is_playing: bool,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AndroidNativePlayerResult {
    pub status: String,
    pub position: f64,
    pub duration: f64,
    pub ended: bool,
    pub requested_action: Option<String>,
    pub error: Option<String>,
}

#[cfg(target_os = "android")]
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AndroidNativePlayerLaunchCommand {
    #[serde(flatten)]
    payload: AndroidNativePlayerLaunchPayload,
    progress_channel: Channel<AndroidNativePlayerCheckpoint>,
}

#[cfg(target_os = "android")]
pub struct AndroidNativePlayer<R: Runtime> {
    handle: PluginHandle<R>,
}

#[cfg(target_os = "android")]
impl<R: Runtime> AndroidNativePlayer<R> {
    fn new(handle: PluginHandle<R>) -> Self {
        Self { handle }
    }

    async fn launch(
        &self,
        payload: AndroidNativePlayerLaunchPayload,
        progress_channel: Channel<AndroidNativePlayerCheckpoint>,
    ) -> Result<AndroidNativePlayerResult, String> {
        self.handle
            .run_mobile_plugin_async(
                "launch",
                AndroidNativePlayerLaunchCommand {
                    payload,
                    progress_channel,
                },
            )
            .await
            .map_err(|error| error.to_string())
    }
}

#[cfg(target_os = "android")]
fn init_mobile_player<R: Runtime, C: for<'de> Deserialize<'de>>(
    _app: &AppHandle<R>,
    api: PluginApi<R, C>,
) -> Result<AndroidNativePlayer<R>, Box<dyn std::error::Error>> {
    let handle = api.register_android_plugin(PLUGIN_IDENTIFIER, "NativePlayerPlugin")?;
    Ok(AndroidNativePlayer::new(handle))
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("android-native-player")
        .setup(|app, api| {
            #[cfg(target_os = "android")]
            let player: AndroidNativePlayer<R> = init_mobile_player(app, api)?;
            #[cfg(target_os = "android")]
            app.manage(player);

            #[cfg(not(target_os = "android"))]
            let _ = (app, api);

            Ok(())
        })
        .build()
}

pub async fn launch<R: Runtime>(
    app: &AppHandle<R>,
    payload: AndroidNativePlayerLaunchPayload,
    progress_channel: Channel<AndroidNativePlayerCheckpoint>,
) -> Result<AndroidNativePlayerResult, String> {
    #[cfg(target_os = "android")]
    {
        let player = app.state::<AndroidNativePlayer<R>>();
        return player.inner().launch(payload, progress_channel).await;
    }

    #[cfg(not(target_os = "android"))]
    {
        let _ = (app, payload, progress_channel);
        Err("Android native player chỉ khả dụng trên Android runtime.".to_string())
    }
}
