# HLS Offline Download

Desktop và Android dùng chung một pipeline HLS cục bộ, phát lại trong ứng dụng.

## Tổng quan

1. App chỉ nhận `link_m3u8` từ API tập phim.
2. Backend tải manifest, playlist con, key và segment vào thư mục dữ liệu ứng dụng.
3. Các URI trong manifest được viết lại thành đường dẫn tương đối cục bộ.
4. Kết quả có `storageFormat = hls-folder`, `streamKind = hls` và `playbackMode = in-app`.
5. Player mở manifest cục bộ qua asset protocol của Tauri.

## Điều kiện hỗ trợ

- Chạy trong ứng dụng Tauri Desktop hoặc Android.
- Tập phim phải có nguồn `link_m3u8` hợp lệ.
- Embed-only và direct-media không hỗ trợ tải offline.

## Lỗi và khôi phục

- Nếu tải manifest hoặc segment thất bại, item chuyển sang `failed` kèm `failureCode` và `failureStep`.
- Nếu app bị dừng giữa lúc tải, lần mở sau sẽ đánh dấu task cũ là interrupted để người dùng retry.
- Thư mục tải dở bị xóa khi backend phát hiện lỗi.

## Lưu ý

- Metadata tải cũ vẫn được đọc để người dùng có thể mở hoặc xóa file đã lưu trước đây.
- Pipeline mới không phụ thuộc FFmpeg, yt-dlp hay trình phát ngoài.
