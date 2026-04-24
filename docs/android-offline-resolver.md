# Android Offline Download

Luồng Android tối ưu của CyPhim hiện tại là `tải file về máy`, không phát offline trong app.

## Tổng quan

1. App nhận `embedUrl` hoặc URL media từ API tập phim.
2. Trên Android, app chỉ chấp nhận các nguồn resolve được thành file media trực tiếp như `.mp4`, `.webm`, `.mkv`, `.mov`.
3. Nếu nguồn cuối cùng vẫn là `m3u8/HLS`, app dừng và báo không hỗ trợ tải trên Android.
4. File tải xong được lưu vào `Downloads/CyPhim` để mở bằng ứng dụng khác trên máy.

## Điều kiện hỗ trợ

- Chạy trong ứng dụng Tauri Android
- Tập phim phải có:
  - `embedUrl` resolve ra file media thật, hoặc
  - URL media trực tiếp ngay từ API
- Nguồn chỉ có `m3u8/HLS` sẽ không được tải trên Android

## Vì sao chặn HLS trên Android

- Mục tiêu của luồng này là tạo ra một file xem được bằng ứng dụng ngoài
- HLS/m3u8 thường chỉ là manifest + segment, không phù hợp cho trải nghiệm "tải về máy rồi mở ngoài"
- App không dùng `yt-dlp + ffmpeg` trên Android để tránh pipeline nặng và kém ổn định

## Lưu ý

- Đây là luồng riêng cho Android, tách khỏi desktop.
- Desktop vẫn có thể dùng pipeline đầy đủ hơn để tải và phát offline trong app.
