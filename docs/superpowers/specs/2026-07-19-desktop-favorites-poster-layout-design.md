# Thiết kế poster cho cụm Yêu thích trên desktop

## Mục tiêu

- Giữ chiều ngang cụm Yêu thích bằng các section cùng cấp.
- Tăng chiều cao vùng nội dung desktop từ `21.5rem` lên `23rem`.
- Hiển thị đầy đủ poster của phim nổi bật và bốn thẻ phim phụ, không cắt nội dung chính của ảnh.

## Thiết kế

Ảnh lớn bên trái giữ backdrop phủ đầy khung để duy trì chiều sâu thị giác. Một poster tiền cảnh được hiển thị đầy đủ bằng `object-fit: contain`; backdrop phía sau tiếp tục đóng vai trò nền mờ nên phần trống quanh poster không thành viền đen.

Các thẻ bên phải dùng hai lớp ảnh: lớp nền phủ đầy và làm mờ nhẹ, lớp poster phía trước dùng `object-fit: contain`. Overlay thông tin, badge, tiêu đề và hành động giữ nguyên thứ tự hiển thị hiện tại.

Grid desktop vẫn có hai hàng bằng nhau với `minmax(0, 1fr)` để không tái diễn lỗi nội dung ép tràn chiều cao. Android và các section khác không thay đổi.

## Kiểm thử

- Test CSS xác nhận chiều cao desktop là `23rem`.
- Test xác nhận hero poster được hiển thị và ảnh tiền cảnh dùng `object-fit: contain`.
- Test xác nhận các thẻ phụ có lớp nền và poster đầy đủ.
- Chạy test HomePage liên quan, lint và Vite build.

## Ngoài phạm vi

- Không đổi dữ liệu yêu thích, hành vi điều hướng hoặc nút bỏ lưu.
- Không chỉnh layout Android, Tiêu điểm hôm nay hoặc các section khác.
