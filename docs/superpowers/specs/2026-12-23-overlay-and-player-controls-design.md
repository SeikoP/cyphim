# Sửa lỗi đè màn và thiếu nút (đợt 1)

## Mục tiêu
Người dùng thấy nhiều bảng đè lên nhau và có lúc mất nút điều khiển. Đợt này chỉ sửa hành vi; làm mới giao diện (đợt 2) và dọn dẹp code (đợt 3) tách riêng. Không thay đổi luồng tải xuống.

## Lỗi đã tái hiện
1. Mở rộng player rồi nguồn chuyển sang embed: không còn nút nào của app.
2. Mở rộng/toàn màn hình: nút "Tập" không mở danh sách tập.
3. Bấm N khi xem trailer: bảng thông báo đè lên trailer; Esc đóng cả hai.
4. Trailer và bảng thông báo che nút đóng cửa sổ; trang admin không có thanh cửa sổ.
5. Vùng kéo cạnh cửa sổ bị `backdrop-filter` của header giam trong 50px đầu.
6. Android không có nút mở thông báo; khách trên desktop không có lối vào Cài đặt/Tải xuống/Xếp hạng.
7. Cửa sổ tối thiểu 1360x800 cao hơn màn hình 1366x768.

## Các cách làm
- **Vá từng chỗ:** nhanh, nhưng mỗi bảng mới lại phải tự xử lý Esc và thứ tự lớp.
- **Ngăn xếp lớp phủ dùng chung (đã chọn):** một module nhỏ giữ bảng đang mở; mở bảng mới đóng bảng cũ, Esc và nút back chỉ đóng lớp trên cùng.
- **Thư viện dialog ngoài:** thêm phụ thuộc và phải viết lại mọi bảng hiện có.

## Thiết kế
- `src/lib/overlay-stack.ts`: ngăn xếp thuần; `src/contexts/use-overlay-layer.ts`: hook `useOverlayLayer(open, onClose)`; `useAndroidBackHandler` hỏi ngăn xếp trước khi điều hướng.
- Lớp phủ desktop bắt đầu bên dưới thanh tiêu đề qua `--cp-titlebar-offset`; vùng kéo cạnh được portal ra `body`.
- Ở chế độ mở rộng/tắt đèn/toàn màn hình, danh sách tập là sheet có trạng thái riêng, không dùng chung với sidebar thường. Embed có thanh nút nhỏ riêng vì app không điều khiển được video bên trong.
- Cửa sổ mặc định 1280x720, tối thiểu 1024x640.

## Kiểm chứng
Mỗi lỗi hành vi có test hồi quy; kiểm tra bố cục bằng trình duyệt ở 1024x640, 1360x800 và 390x844.
