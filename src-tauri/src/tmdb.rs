use serde::Serialize;
use std::{sync::LazyLock, time::Duration};

static TMDB_CLIENT: LazyLock<reqwest::Client> = LazyLock::new(|| {
    reqwest::Client::builder()
        .user_agent("CyPhim/0.2 Android TMDB fallback")
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(20))
        .build()
        .expect("failed to build TMDB native client")
});

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct NativeTmdbResponse {
    status: u16,
    status_text: String,
    body: serde_json::Value,
}

#[tauri::command]
pub(crate) async fn tmdb_native_request(
    path: String,
    token: String,
) -> Result<NativeTmdbResponse, String> {
    let trimmed_path = path.trim();
    if !trimmed_path.starts_with('/') || trimmed_path.starts_with("//") {
        return Err("TMDB path không hợp lệ.".to_string());
    }
    let response = TMDB_CLIENT
        .get(format!("https://api.themoviedb.org/3{trimmed_path}"))
        .bearer_auth(token.trim())
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|e| format!("Không thể kết nối TMDB native: {e}"))?;
    let status = response.status();
    let status_text = status.canonical_reason().unwrap_or("Unknown").to_string();
    let body_text = response.text().await.unwrap_or_default();
    let body = serde_json::from_str(&body_text).unwrap_or_else(|_| serde_json::json!({}));
    Ok(NativeTmdbResponse {
        status: status.as_u16(),
        status_text,
        body,
    })
}
