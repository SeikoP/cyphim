use std::{
    collections::hash_map::DefaultHasher,
    hash::{Hash, Hasher},
    path::Path,
};

pub(super) fn short_hash(input: &str) -> u64 {
    let mut hasher = DefaultHasher::new();
    input.hash(&mut hasher);
    hasher.finish()
}

pub(super) fn file_extension(url: &str, fallback: &str) -> String {
    reqwest::Url::parse(url)
        .ok()
        .and_then(|url| {
            Path::new(url.path())
                .extension()?
                .to_str()
                .map(str::to_string)
        })
        .filter(|ext| !ext.is_empty() && ext.len() <= 6)
        .unwrap_or_else(|| fallback.to_string())
}

pub(super) fn resolve_url(base: &str, target: &str) -> Result<String, String> {
    reqwest::Url::parse(base)
        .map_err(|e| format!("URL nguồn không hợp lệ: {e}"))?
        .join(target)
        .map(|url| url.to_string())
        .map_err(|e| format!("Không thể resolve URL playlist: {e}"))
}

pub(super) fn parse_quoted_uri(line: &str) -> Option<String> {
    let start = line.find("URI=\"")? + 5;
    let end = line[start..].find('"')? + start;
    Some(line[start..end].to_string())
}

pub(super) fn snapshot_manifest(source: &str) -> String {
    let is_media_playlist = source.lines().any(|line| {
        let line = line.trim();
        line.starts_with("#EXTINF:") || line.starts_with("#EXT-X-TARGETDURATION:")
    });
    if !is_media_playlist || source.lines().any(|line| line.trim() == "#EXT-X-ENDLIST") {
        return source.to_string();
    }

    let mut lines = source
        .lines()
        .filter(|line| {
            let line = line.trim();
            !line.starts_with("#EXT-X-PRELOAD-HINT:")
                && !line.starts_with("#EXT-X-SERVER-CONTROL:")
                && !line.starts_with("#EXT-X-RENDITION-REPORT:")
        })
        .collect::<Vec<_>>();
    lines.push("#EXT-X-ENDLIST");
    lines.join("\n")
}

pub(super) fn replace_quoted_uri(line: &str, new_uri: &str) -> String {
    parse_quoted_uri(line)
        .map(|old| line.replacen(&format!("URI=\"{old}\""), &format!("URI=\"{new_uri}\""), 1))
        .unwrap_or_else(|| line.to_string())
}

#[cfg(test)]
mod tests {
    use super::{parse_quoted_uri, replace_quoted_uri, resolve_url, snapshot_manifest};

    #[test]
    fn resolves_relative_playlist_urls() {
        assert_eq!(
            resolve_url("https://cdn.example/path/master.m3u8", "720/index.m3u8").unwrap(),
            "https://cdn.example/path/720/index.m3u8"
        );
    }

    #[test]
    fn rewrites_encryption_key_uris_to_local_files() {
        let line = "#EXT-X-KEY:METHOD=AES-128,URI=\"https://cdn.example/key.bin\"";
        assert_eq!(
            parse_quoted_uri(line).as_deref(),
            Some("https://cdn.example/key.bin")
        );
        assert_eq!(
            replace_quoted_uri(line, "key_0001.bin"),
            "#EXT-X-KEY:METHOD=AES-128,URI=\"key_0001.bin\""
        );
    }

    #[test]
    fn closes_live_media_playlist_as_local_snapshot() {
        let source = "#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXT-X-SERVER-CONTROL:CAN-BLOCK-RELOAD=YES\n#EXTINF:6,\nseg.ts\n#EXT-X-PRELOAD-HINT:TYPE=PART,URI=\"next.m4s\"";
        let snapshot = snapshot_manifest(source);
        assert!(snapshot.ends_with("#EXT-X-ENDLIST"));
        assert!(!snapshot.contains("PRELOAD-HINT"));
        assert!(!snapshot.contains("SERVER-CONTROL"));
    }

    #[test]
    fn leaves_master_playlist_open() {
        let source = "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1000\nchild.m3u8";
        assert_eq!(snapshot_manifest(source), source);
    }
}
