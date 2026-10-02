use serde::Serialize;
use std::{sync::LazyLock, time::Duration};

static PHIMAPI_CLIENT: LazyLock<reqwest::Client> = LazyLock::new(|| {
    reqwest::Client::builder()
        .user_agent("CyPhim/0.2 PhimAPI native")
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(20))
        .build()
        .expect("failed to build PhimAPI native client")
});

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct NativePhimApiResponse {
    status: u16,
    status_text: String,
    body: serde_json::Value,
}

#[tauri::command]
pub(crate) async fn phimapi_native_request(path: String) -> Result<NativePhimApiResponse, String> {
    let trimmed_path = path.trim();
    if !trimmed_path.starts_with('/') || trimmed_path.starts_with("//") {
        return Err("PhimAPI path không hợp lệ.".to_string());
    }

    let response = PHIMAPI_CLIENT
        .get(format!("https://phimapi.com{trimmed_path}"))
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|error| format!("Không thể kết nối PhimAPI native: {error}"))?;
    let status = response.status();
    let status_text = status.canonical_reason().unwrap_or("Unknown").to_string();
    let body_text = response.text().await.unwrap_or_default();
    let body = serde_json::from_str(&body_text).unwrap_or(serde_json::Value::Null);

    Ok(NativePhimApiResponse {
        status: status.as_u16(),
        status_text,
        body,
    })
}
