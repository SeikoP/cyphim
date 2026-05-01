# Android Offline Download

Luồng Android của CyPhim ưu tiên `tải file về máy`, rồi mở bằng ứng dụng phát video ngoài.

## Tổng quan

1. App ưu tiên nguồn `link_m3u8` từ API tập phim vì đây là nguồn dễ tải/remux ổn định nhất.
2. Nếu nguồn là HLS/m3u8, app tải manifest, key và segment vào thư mục tạm.
3. App dùng FFmpeg Android đóng gói trong `src-tauri/android-jniLibs/` để remux HLS sang file media.
4. Kết quả hoàn tất trên Android phải là file media thật trong `Downloads/CyPhim`, thường là `.mp4`, fallback `.mkv`.
5. Nguồn direct media như `.mp4`, `.webm`, `.mkv`, `.mov` được tải trực tiếp và verify file trước khi đánh dấu hoàn tất.

## Điều kiện hỗ trợ

- Chạy trong ứng dụng Tauri Android.
- Tập phim nên có `link_m3u8` hoặc direct media URL.
- Embed-only chỉ là fallback best-effort: app sẽ thử resolve nguồn embed, nhưng không đảm bảo thành công.
- Một item Android chỉ được xem là hoàn tất khi `storageFormat = media-file`, `playbackMode = external-only`, và file đầu ra tồn tại, không rỗng.

## Lỗi và khôi phục

- Nếu tải/remux thất bại, item chuyển sang `failed` kèm `failureCode` và `failureStep`.
- Nếu app bị dừng giữa lúc tải, lần mở sau sẽ đánh dấu task cũ là interrupted để người dùng retry.
- Android không lưu HLS folder làm kết quả hoàn tất; HLS folder chỉ là fallback cho desktop.

## Lưu ý

- Đây là luồng Android-first, xem bằng ứng dụng ngoài.
- Desktop vẫn có thể phát offline trong app và giữ fallback HLS khi remux không khả dụng.
