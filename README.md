# CyPhim

CyPhim là ứng dụng xem phim đa nền tảng dành cho người dùng tiếng Việt. Dự án kết hợp giao diện web hiện đại với lớp ứng dụng desktop và Android để mang lại trải nghiệm duyệt phim, xem phim, quản lý lịch sử và tải ngoại tuyến trong cùng một sản phẩm.

Trọng tâm của CyPhim là tạo một ứng dụng xem phim gọn, nhanh và thực dụng: người dùng có thể tìm nội dung, xem chi tiết phim, chọn tập, đổi nguồn phát, tiếp tục xem từ vị trí cũ, lưu phim yêu thích và đồng bộ dữ liệu cá nhân khi đăng nhập.

## Mục Tiêu Dự Án

CyPhim được xây dựng như một ứng dụng xem phim hoàn chỉnh thay vì chỉ là giao diện tra cứu phim. Dự án hướng tới ba mục tiêu chính:

- Mang lại trải nghiệm xem phim ổn định trên desktop và Android.
- Gom các luồng cá nhân như lịch sử xem, tiếp tục xem, yêu thích, danh sách xem và cài đặt vào một nơi.
- Hỗ trợ các tình huống sử dụng thực tế như xem bằng nguồn HLS, nguồn nhúng, phát toàn màn hình và tải phim về thiết bị.

## Nền Tảng Hỗ Trợ

CyPhim dùng chung một lõi giao diện cho nhiều môi trường:

- Windows desktop, thông qua Tauri.
- Android, thông qua Tauri Mobile và phần Android gốc.
- Giao diện web nội bộ, dùng cho phát triển và kiểm thử trải nghiệm.

Bản Android có thêm các điều chỉnh riêng cho màn hình nhỏ, điều hướng chạm và luồng phát/tải phù hợp với thiết bị di động.

## Trải Nghiệm Người Dùng

Ứng dụng có các màn hình chính phục vụ toàn bộ vòng đời xem phim:

- Trang chủ để khám phá nội dung mới và các nhóm phim nổi bật.
- Danh mục, thể loại, quốc gia, từ khóa và diễn viên để duyệt phim theo ngữ cảnh.
- Tìm kiếm phim với giao diện tối ưu cho cả desktop và Android.
- Trang chi tiết phim để xem thông tin, danh sách tập, nguồn phát và trạng thái cá nhân.
- Trang phát phim với điều khiển riêng cho desktop và Android.
- Lịch sử xem, danh sách xem, yêu thích và trang tải xuống.
- Khu vực tài khoản và cài đặt để quản lý đồng bộ, cá nhân hóa và thông báo.

Giao diện được thiết kế theo phong cách tối, tập trung vào nội dung phim và giảm nhiễu khi xem. Trên Android, ứng dụng ưu tiên thao tác chạm, bố cục gọn và các thanh điều hướng phù hợp với màn hình dọc.

## Phát Video

CyPhim có lớp phát video riêng để xử lý nhiều loại nguồn khác nhau, gồm HLS, media trực tiếp, MPEG-TS và nguồn nhúng. Lớp này chịu trách nhiệm chọn nguồn, gắn trình phát, lưu tiến trình, khôi phục vị trí xem, xử lý toàn màn hình và tự phát tập tiếp theo khi phù hợp.

Trên desktop, trải nghiệm phát tập trung vào player trong ứng dụng. Trên Android, dự án có thêm phần phát gốc bằng Kotlin và AndroidX Media3 để tối ưu cho thiết bị di động, điều khiển chạm và chế độ toàn màn hình.

## Tải Ngoại Tuyến

CyPhim hỗ trợ tải phim để xem ngoại tuyến. Luồng desktop và Android có khác biệt vì cách hệ điều hành xử lý file media không giống nhau.

Trên Android, ứng dụng ưu tiên tạo file media thật trong thư mục tải xuống của thiết bị. Với nguồn HLS, ứng dụng tải dữ liệu cần thiết rồi chuyển đổi thành file media bằng ffmpeg được đóng gói sẵn trong ứng dụng. Mục tiêu là để người dùng có một file video hoàn chỉnh, dễ mở bằng trình phát ngoài khi cần.

Trên desktop, ứng dụng có thể xử lý linh hoạt hơn, bao gồm phát lại từ dữ liệu ngoại tuyến và giữ phương án dự phòng khi quá trình chuyển đổi không khả dụng.

## Đồng Bộ Và Cá Nhân Hóa

CyPhim dùng Supabase cho các tính năng tài khoản và đồng bộ dữ liệu. Khi được cấu hình đầy đủ, người dùng có thể đồng bộ:

- Phim yêu thích.
- Lịch sử xem và vị trí tiếp tục xem.
- Danh sách xem.
- Cài đặt cá nhân.
- Tùy chọn thông báo.
- Một số dữ liệu chia sẻ liên quan đến yêu thích.

Ứng dụng vẫn có các lớp lưu trữ cục bộ để phục vụ trải nghiệm trên máy, đồng thời tách rõ những phần có thể đồng bộ đám mây và những phần chỉ thuộc thiết bị.

## Kiến Trúc Tổng Quan

Phần giao diện được xây bằng React và TypeScript, tổ chức quanh các trang, thành phần dùng chung, service dữ liệu và lớp runtime. Runtime của ứng dụng phụ trách các việc như khởi động dịch vụ nền, trạng thái hệ thống, bộ nhớ đệm, lưu trữ cục bộ, lịch tác vụ, tải ngoại tuyến và khôi phục lỗi.

Phần desktop và mobile được đóng gói bằng Tauri. Backend Rust xử lý các tác vụ native như tải ngoại tuyến, xóa file đã tải, nhận diện loại media và chuẩn hóa đường dẫn phát lại. Với Android, dự án có thêm lớp nguồn Android riêng để duy trì các thay đổi Kotlin, giao diện phát gốc, manifest, tài nguyên và icon một cách bền vững.

Cấu trúc này giúp CyPhim dùng chung phần lớn logic sản phẩm, nhưng vẫn có đủ điểm mở để tối ưu riêng cho desktop và Android.

## Công Nghệ Chính

- React, TypeScript, React Router, TailwindCSS và Vite cho giao diện.
- Tauri 2 và Rust cho lớp ứng dụng desktop/mobile.
- Kotlin và AndroidX Media3 cho phần phát gốc trên Android.
- hls.js và mpegts.js cho các nguồn phát trên webview.
- Supabase cho tài khoản và đồng bộ dữ liệu.
- Vitest và Testing Library cho kiểm thử.
- GitHub Actions cho kiểm tra chất lượng, dựng bản thử nghiệm và phát hành.

## Định Hướng

CyPhim đang được phát triển theo hướng ứng dụng xem phim cá nhân đầy đủ hơn: ổn định hóa phát video, cải thiện tải ngoại tuyến, tối ưu trải nghiệm Android, mở rộng đồng bộ tài khoản và tinh chỉnh các màn hình khám phá nội dung.

Ưu tiên của dự án là giữ trải nghiệm xem phim mượt, giảm lỗi khi đổi nguồn hoặc đổi tập, đồng thời bảo toàn dữ liệu cá nhân như lịch sử xem, tiến trình và danh sách phim của người dùng.
