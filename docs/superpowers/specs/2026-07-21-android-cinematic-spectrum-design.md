# Android Cinematic Spectrum Design

## Mục tiêu

Làm toàn bộ luồng Android rực rỡ và giàu chất điện ảnh hơn mà không thay đổi giao diện desktop. Gradient cần hiện diện rõ trên nền, card và trạng thái tương tác; poster phim vẫn là điểm nhấn chính.

## Phạm vi

- Chỉ áp dụng bên trong `.cp-app-shell--android.cp-app-shell--android-design` và các route Android đã được khai báo trong `android-design-scope.ts`.
- Nâng cấp token, nền, card, nút, chip, navigation và trạng thái active dùng chung trên Android.
- Gộp card phân trang với header danh sách/bộ lọc trong tab Khám phá.
- Không thay đổi dữ liệu, API, điều hướng, chính sách đồng bộ, trình phát hoặc giao diện desktop.

## Hướng hình ảnh

Phong cách **Cinematic Spectrum** dùng nền navy/đen sâu, cam san hô làm accent chính, tím hồng và cyan làm màu hỗ trợ. Xanh lá chỉ biểu thị thành công hoặc lựa chọn đã xác nhận.

- Nền trang dùng ambient gradient lớn, độ tương phản thấp để tạo chiều sâu.
- Card dùng gradient hai hoặc ba lớp, viền sáng có màu và bóng nhuộm accent.
- CTA chính dùng gradient cam sang hồng; điều hướng hoặc thông tin phụ dùng cyan/tím.
- Poster giữ độ bão hòa tự nhiên và không bị lớp màu UI che phủ.
- Màu chữ duy trì tương phản dễ đọc; trạng thái không chỉ dựa vào màu sắc.

## Kiến trúc và thành phần

### Hệ thống Android dùng chung

Mở rộng các token và selector có scope trong `src/features/android-design-system/android-design-system.css`. Các override dùng selector Android để không rò rỉ sang desktop. Ưu tiên token cho surface, border, glow và gradient thay vì lặp màu trực tiếp ở từng trang.

Các bề mặt chính được nâng cấp gồm app shell, app bar, bottom navigation, card/section, button, chip, input, sheet/modal, empty/error/loading state và các card phim phổ biến.

### Tab Khám phá

Trong Android compact của `CatalogPage`, bỏ card phân trang đứng riêng. Header của gallery trở thành một card điều khiển duy nhất:

- Hàng đầu: loại phim, số lượng phim, `Trang x/y` và nút `Bộ lọc`.
- Hàng sau: tóm tắt sắp xếp/lọc và hai nút `Trước` / `Sau`.
- Poster grid bắt đầu ngay dưới card điều khiển.
- Desktop giữ nguyên cấu trúc hiện tại.

Trạng thái disabled, số bộ lọc đang áp dụng và nhãn truy cập của các nút được giữ nguyên.

## Chuyển động và khả năng truy cập

- Motion chỉ dùng cho nhấn, focus và reveal ngắn; không thêm animation trang trí liên tục.
- Ưu tiên transform/opacity, thời lượng khoảng 150–300 ms.
- Tôn trọng `prefers-reduced-motion`.
- Vùng chạm Android tối thiểu 44–48 px, focus ring rõ và chữ giữ tương phản tối thiểu phù hợp.

## Luồng dữ liệu và lỗi

Không thay đổi luồng dữ liệu. Bộ lọc, phân trang, cache và tải danh sách tiếp tục dùng state/handler hiện tại. Loading, empty và error state chỉ đổi trình bày, không đổi điều kiện hoặc nội dung nghiệp vụ.

## Kiểm thử và xác nhận

- Cập nhật test scope CSS để chứng minh selector mới chỉ áp dụng Android.
- Cập nhật test `CatalogPage.android` cho cấu trúc card điều khiển đã gộp và hành vi phân trang/bộ lọc.
- Chạy `pnpm run typecheck`, `pnpm test` và `pnpm run lint`.
- Dùng `pnpm run android:fast` cho thay đổi WebView khi thiết bị/Vite sẵn sàng; xác nhận bằng screenshot Android thực tế nếu có thiết bị kết nối.
- Kiểm tra desktop không nhận các selector hoặc thay đổi markup ngoài nhánh `isAndroidCompact`.

## Tiêu chí hoàn tất

- Mọi route trong Android design scope có màu, gradient và chiều sâu rõ hơn nhưng vẫn đồng nhất.
- Card Khám phá không còn lặp riêng khối phân trang và khối header/bộ lọc.
- Không có thay đổi nhìn thấy trên desktop.
- Typecheck, test và lint liên quan đều đạt; mọi giới hạn xác nhận runtime được báo rõ.
