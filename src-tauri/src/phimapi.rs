use serde::Serialize;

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

    let response = reqwest::Client::builder()
        .user_agent("CyPhim/0.2 PhimAPI native")
        .build()
        .map_err(|error| format!("Không thể tạo PhimAPI native client: {error}"))?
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
