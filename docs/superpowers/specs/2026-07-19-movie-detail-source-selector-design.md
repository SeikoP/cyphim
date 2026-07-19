# Thiết kế bộ chọn nguồn trang chi tiết phim

## Mục tiêu

- Android bỏ thanh hành động `Xem ngay / Tập / Đã lưu` nằm dưới card phim.
- Nút `Xem ngay` chính trên card Android dùng token màu accent của ứng dụng.
- Android và desktop không hiển thị server `Tự động · Ưu tiên nguồn tốt nhất`.
- Các server cùng nhà cung cấp được gom vào một khối; Vietsub, Thuyết minh và Lồng tiếng là các chế độ trong khối đó.
- Khi có nhiều chế độ, hiển thị công tắc phân đoạn màu xanh trượt theo chế độ đang chọn.

## Thiết kế dữ liệu

Playback vẫn nhận `PlayerServer[]` như hiện tại. Một helper thuần sẽ:

1. Loại server tự động khỏi danh sách hiển thị.
2. Tách tên dạng `PhimAPI · Vietsub` thành nhà cung cấp `PhimAPI` và chế độ `Vietsub`.
3. Gom các server có cùng nhà cung cấp nhưng giữ nguyên `server.name` làm định danh playback.
4. Ưu tiên Vietsub làm lựa chọn ban đầu; nếu không có thì dùng server thủ công đầu tiên.

Không thay đổi payload API, thuật toán merge nguồn hoặc URL phát.

## Thiết kế giao diện

- Component dùng chung hiển thị từng nhà cung cấp trên một hàng.
- Một chế độ: chỉ hiển thị nhãn `Nhà cung cấp · Chế độ`.
- Nhiều chế độ: hiển thị nhãn nhà cung cấp và segmented switch; nền/indicator dùng token xanh của ứng dụng.
- Android đặt selector ngay dưới tiêu đề `Danh sách tập`.
- Desktop thay các card server trùng nhà cung cấp bằng một section cho mỗi nhà cung cấp và chỉ render danh sách tập của chế độ đang chọn.

## Kiểm thử

- Unit test helper với server tự động, PhimAPI Vietsub/Thuyết minh và OPhim Vietsub.
- Component test xác nhận chuyển công tắc gọi đúng `server.name`.
- Android page test xác nhận bỏ thanh hành động phụ, không còn nguồn tự động và có cả hai chế độ.
- Chạy typecheck, test liên quan, lint và kiểm tra trực tiếp WebView Android.
