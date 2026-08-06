# Thiết kế hệ thống giao diện Android CyPhim

## Mục tiêu

Chuẩn hoá riêng giao diện React WebView trên Android để gọn, đồng nhất và dễ duy trì. Nút bấm dùng hình pill, chữ nhỏ hơn, màu sắc theo vai trò và mọi control tương tác luôn nằm trên một dòng.

Desktop/web, PlayerPage, trình phát native Kotlin, routing, API và dữ liệu không thuộc phạm vi.

## Phạm vi màn hình

- Trang chủ.
- Tìm kiếm.
- Chi tiết phim.
- Tài khoản.
- Cài đặt.
- Header, navigation và discovery shell chỉ xuất hiện trên Android có liên quan đến các màn trên.

## Hướng thiết kế

Đây là một redesign bảo toàn nhận diện, không thay đổi cấu trúc thông tin. Giao diện giữ nền tối và màu đỏ san hô hiện tại của CyPhim. Màu xanh chỉ biểu thị trạng thái thành công hoặc lựa chọn đang hoạt động.

Các thông số định hướng:

- `DESIGN_VARIANCE: 4/10`: bố cục ổn định, ít trang trí.
- `MOTION_INTENSITY: 3/10`: chỉ có hover, press và chuyển trạng thái ngắn.
- `VISUAL_DENSITY: 7/10`: ưu tiên hiển thị gọn trên điện thoại.

## Kiến trúc

Tạo module `src/features/android-design-system/` thuộc lớp UI. Module chứa token CSS được scope dưới `.cp-app-shell--android` và các primitive React chỉ render, chuyển tiếp sự kiện.

Các primitive dự kiến:

- `AndroidPillButton`: hành động dạng button với các variant `primary`, `secondary`, `ghost`, `danger`.
- `AndroidPillLink`: hành động điều hướng có cùng hình thức với button.
- `AndroidChip`: bộ lọc hoặc lựa chọn độc lập.
- `AndroidSegmentedControl`: nhóm lựa chọn loại trừ nhau.
- `AndroidBadge`: nhãn trạng thái không tương tác.
- `AndroidSearchField`: input tìm kiếm compact, có trạng thái focus và disabled thống nhất.

Không sửa quy tắc nền của `.cp-btn` dùng chung. Desktop/web không import component Android và mọi selector CSS mới phải bắt đầu từ `.cp-app-shell--android` hoặc tên class đặc thù `cp-android-*`.

Không thêm thư viện UI mới. Hệ thống dùng React, Tailwind hiện có và CSS variables của dự án.

## Token giao diện

### Màu

- Primary action: đỏ san hô kế thừa `--cp-accent-rgb`.
- Selected/success: xanh lá, chỉ dùng cho trạng thái đã chọn hoặc hoàn tất.
- Secondary/ghost: nền tối trung tính và border hiện có.
- Danger: đỏ cảnh báo riêng, không dùng thay primary.
- Focus ring: đủ tương phản và không phụ thuộc duy nhất vào màu nền.

Màu chữ trên nền accent phải đạt WCAG AA cho chữ nhỏ. Nếu màu san hô hiện tại không đủ tương phản với chữ trắng, primitive dùng màu chữ tối thay vì thay đổi màu thương hiệu.

### Typography

- Caption và metadata phụ: `10px`.
- Chip, badge và segmented item: `11px`.
- Button và link hành động: `12px`.
- Nội dung thường: `13px`.
- Tiêu đề khu vực: `15-18px`, theo cấp độ.

Không giảm nội dung tương tác chính xuống `10px`. Font weight dùng `600` cho control và `500-700` cho tiêu đề để giữ khả năng đọc khi cỡ chữ nhỏ.

### Kích thước và hình dạng

- Button, chip, badge và segmented item dùng `border-radius: 9999px`.
- Vùng chạm tương tác tối thiểu `44px` theo cả chiều cao hoặc hit area.
- Khoảng cách icon và label mặc định `6px`.
- Padding ngang theo ba cỡ compact, standard và wide; không ghi đè tuỳ ý tại từng màn hình.
- Card không bắt buộc dùng pill. Card tiếp tục dùng radius mềm hiện có để phân biệt container với control.

## Quy tắc một dòng

- Button, link hành động, chip, badge, tab và segmented item luôn dùng `white-space: nowrap`.
- Nhóm chip hoặc segmented item quá rộng sẽ cuộn ngang, không xuống dòng.
- Control đơn lẻ không đủ chỗ dùng ellipsis; `aria-label` hoặc accessible name vẫn giữ nội dung đầy đủ.
- CTA toàn chiều rộng ưu tiên nhãn ngắn, sau đó mới dùng ellipsis.
- Tên phim và nội dung mô tả được phép nhiều dòng vì là nội dung, không phải control.
- Tiêu đề khu vực dài dùng một dòng và ellipsis. Tiêu đề phim là ngoại lệ được phép nhiều dòng.

## Trạng thái tương tác

Mỗi primitive phải có các trạng thái default, pressed, focus-visible, selected, disabled và loading khi phù hợp.

- Press feedback dùng scale nhẹ hoặc dịch chuyển tối đa 1px.
- Chỉ animate `transform`, `opacity` hoặc vị trí indicator.
- Tôn trọng `prefers-reduced-motion`.
- Disabled vẫn đọc được nhưng không trông giống trạng thái khả dụng.
- Loading giữ nguyên chiều rộng để tránh giật layout.

## Kế hoạch migrate giao diện

Migrate theo thứ tự để giới hạn rủi ro:

1. Token, primitive và test contract.
2. Header/navigation Android và discovery/search shell.
3. Trang chủ và tìm kiếm.
4. Chi tiết phim.
5. Tài khoản và cài đặt.

Chỉ thay phần JSX/CSS thuộc nhánh Android. Với file đang lớn hơn 400 dòng, phần control mới được tách sang module Android thay vì thêm trách nhiệm vào page. Các chỉnh sửa đang tồn tại của người dùng phải được giữ nguyên và không đưa vào commit của design system.

## Kiểm thử và tiêu chí hoàn thành

- Test primitive theo hành vi: variant, selected, disabled, event và accessible name.
- Regression test từng màn Android để xác nhận control dùng primitive hoặc contract class mới.
- Regression test desktop/web để xác nhận markup/class quan trọng không thay đổi.
- Kiểm tra không có control Android nào xuống hai dòng ở các viewport điện thoại mục tiêu.
- Kiểm tra màu, focus, disabled và selected trong runtime Android WebView.
- Chạy test hẹp trước, sau đó `pnpm run typecheck`, `pnpm run lint`, `pnpm test` và `pnpm run vite:build`.
- Nếu có thiết bị USB, dùng adb kiểm tra trực tiếp ít nhất năm màn trong phạm vi. Đây là thay đổi WebView nên không chạy Android build nếu không có thay đổi native.

## Không thuộc phạm vi

- Không đổi desktop/web.
- Không đổi PlayerPage hoặc control phát video.
- Không sửa Kotlin, XML Android, Gradle hoặc generated Android output.
- Không đổi copy, route, API, dữ liệu hoặc chính sách đồng bộ.
- Không thêm dark/light theme mới hoặc thay logo.
