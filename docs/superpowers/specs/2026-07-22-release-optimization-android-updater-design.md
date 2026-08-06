# Release Optimization and Android Updater Design

## Mục tiêu

- Giảm thời gian workflow `Release` mà không thay đổi quy trình tạo tag, ký số, mirror public release và thông báo Discord.
- Chỉ phát hành Windows NSIS `.exe` và Android `arm64-v8a`, đúng với thiết bị Android đang dùng.
- Sửa lỗi Android `Failed to fetch` khi đọc `android-latest.json`.
- Hoàn thiện updater Android: kiểm tra phiên bản, tự tải APK, kiểm tra an toàn và cài theo khả năng của hệ thống.
- Giữ desktop updater hiện tại không thay đổi hành vi.

## Hiện trạng và nguyên nhân

### Release workflow

- Hai release thành công gần nhất mất khoảng 10 đến 19 phút.
- Lần chậm nhất: desktop compile Rust gần 12 phút; Android build gần 17 phút.
- `Swatinem/rust-cache` miss sau khi `stable` đổi từ Rust `1.97.0` sang `1.97.1` vì phiên bản compiler nằm trong cache key.
- Android đang build cả `aarch64-linux-android` và `armv7-linux-androideabi`; riêng ARMv7 tốn khoảng 3 phút 44 giây trong log gần nhất.
- WiX MSI tốn khoảng 12 giây và NSIS EXE khoảng 7 giây; NSIS vẫn cần cho desktop updater.
- Gradle chưa có cache riêng trong composite action Android.

### Android updater

- WebView gọi `fetch()` trực tiếp tới GitHub Release URL.
- GitHub redirect manifest sang `release-assets.githubusercontent.com`; phản hồi asset không cấp CORS cho WebView nên `fetch()` thất bại trước khi parse manifest.
- Code hiện tại chỉ mở URL APK bằng trình duyệt. Không có tải trong app, kiểm tra checksum hoặc cài APK.
- Manifest, APK và SHA-256 trên public release hiện tồn tại và hợp lệ.

## Quyết định phạm vi

### Bao gồm

- GitHub Actions release, composite actions desktop/Android và logic đóng gói asset liên quan.
- Native Android updater qua Tauri mobile plugin Kotlin.
- State/UI hiện có cho thông báo cập nhật và tiến trình.
- Permission, durable Android overlay và generation verification.
- Unit, static, targeted Android compile và kiểm tra thật trên thiết bị khi khả thi.

### Không bao gồm

- Silent install được đảm bảo trên mọi thiết bị. Android có thể bắt buộc xác nhận hệ thống.
- Dịch vụ update riêng hoặc chuyển asset khỏi GitHub Releases.
- Thay đổi desktop updater, UI redesign hoặc cơ chế phát hành tự động không cần manual dispatch.
- Hỗ trợ Android 32-bit ARMv7 trong release mới.

## Thiết kế release workflow

### Rust toolchain và cache

- Ghim cả desktop và Android build ở Rust `1.97.1` trong composite actions.
- Giữ `Swatinem/rust-cache@v2` và workspace `./src-tauri -> target`.
- Gán `id` cho bước Rust cache và ghi cache hit/miss vào `GITHUB_STEP_SUMMARY`.
- Việc nâng Rust là thay đổi chủ động: cập nhật cùng lúc hai composite actions, chạy CI rồi tạo release tiếp theo.

### Desktop

- Tauri release build chỉ yêu cầu bundle `nsis` thay vì `targets: all` trong đường chạy CI release.
- Composite action chỉ đóng gói `CyPhim_<version>_windows_x64_setup.exe` và `.sig`.
- Các job create-release, mirror và Discord không còn yêu cầu hoặc quảng bá MSI.
- Cấu hình bundle chung vẫn có thể phục vụ local build; giới hạn NSIS được truyền ở lệnh release CI để tránh thay đổi ngoài phạm vi.

### Android

- Release chỉ cài Rust target `aarch64-linux-android`.
- Lệnh Android release chỉ build target `aarch64` và tạo một APK tên ổn định `CyPhim_<version>_android.apk`.
- Thêm `gradle/actions/setup-gradle` sau `setup-java`; không bật đồng thời `setup-java cache: gradle` để tránh hai cache provider can thiệp nhau.
- Giữ pnpm cache và Rust cache độc lập.
- Job summary ghi Rust cache result và để setup-gradle xuất cache summary của Gradle.

### Asset và manifest

- `android-latest.json` tiếp tục chứa `version`, `notes`, `releaseUrl`, `apkUrl`, `sha256`.
- Workflow phải fail nếu thiếu APK, SHA-256 rỗng hoặc asset URL không dùng HTTPS.
- Primary và public mirror đều sinh manifest trỏ tới repository chứa asset tương ứng.
- Checksum được tính từ đúng APK ARM64 đã upload.

## Kiến trúc Android updater

### Module boundaries

- `src/runtime/updates/`: orchestration và UI-facing state; không tự tải network binary trên Android.
- `src/runtime/updates/android-update-client.ts`: adapter TypeScript nhỏ gọi Tauri commands, chuẩn hóa lỗi và kết quả.
- `src-tauri/src/`: Rust bridge đăng ký mobile plugin và expose commands; trách nhiệm chỉ là typed bridge.
- `src-tauri/android/java/com/cyphim/app/AndroidUpdaterPlugin.kt`: điều phối native check/download/install.
- Các helper Kotlin thuần được tách theo trách nhiệm nếu plugin tiến gần giới hạn 300 dòng: manifest parsing, artifact validation và package installation.
- Android source chỉ được sửa trong `src-tauri/android/`; generated output được tạo lại bằng `pnpm run android:prepare`.

### Command contract

Native plugin cung cấp các thao tác có kết quả typed:

- `fetchManifest(manifestUrl)`: tải manifest native, follow HTTPS redirect, validate schema và trả metadata.
- `startDownload(apkUrl, expectedSha256, version)`: bắt đầu hoặc reuse APK đúng version.
- `getDownloadStatus(downloadId)`: trả phase, bytes downloaded, total bytes và lỗi.
- `getInstallCapability()`: cho biết quyền install unknown apps và khả năng dùng no-user-action.
- `installDownloadedUpdate(downloadId)`: validate lại artifact rồi commit `PackageInstaller.Session`.
- `openInstallPermissionSettings()`: mở đúng trang `ACTION_MANAGE_UNKNOWN_APP_SOURCES` cho package hiện tại.
- `discardDownloadedUpdate(downloadId)`: xóa file tạm của updater.

TypeScript không nhận đường dẫn tùy ý từ UI. URL đến từ manifest đã tải qua build-time manifest URL và được native validation.

## Luồng dữ liệu

### Kiểm tra tự động và thủ công

1. App start hoặc người dùng bấm kiểm tra phiên bản.
2. TypeScript lấy current app version và platform.
3. Trên Android, adapter gọi native `fetchManifest`; không dùng WebView `fetch()`.
4. Manifest URL và final redirect phải là HTTPS.
5. App so sánh semantic version hiện tại với manifest.
6. Nếu không có bản mới, state chuyển `up-to-date`.
7. Nếu có bản mới, state chuyển `available` và hiển thị release notes.

### Tải tự động

1. Khi phát hiện update, app tự gọi `startDownload` một lần cho version mới.
2. APK được lưu trong app-specific cache/update directory; không cần storage permission.
3. UI poll `getDownloadStatus` ở nhịp giới hạn và cập nhật phần trăm.
4. Download có thể resume/reuse chỉ khi URL, version và expected SHA-256 trùng khớp.
5. Khi hoàn tất, native tính SHA-256 và so sánh constant-time với manifest.
6. Sai checksum, redirect không an toàn, content không phải APK hợp lệ hoặc thiếu dung lượng đều xóa artifact và chuyển state `error`.

### Cài đặt

1. Native đọc package metadata của APK trước khi tạo install session.
2. Package name phải bằng package hiện tại; version code phải mới hơn; signing certificate phải khớp app đang cài.
3. App khai báo `REQUEST_INSTALL_PACKAGES` và `UPDATE_PACKAGES_WITHOUT_USER_ACTION`.
4. Nếu chưa được tin cậy để cài unknown apps, app mở settings và giữ artifact đã verify.
5. Khi quay lại app, updater kiểm tra lại quyền và tiếp tục cài một lần.
6. Trên Android 12+, updater yêu cầu `USER_ACTION_NOT_REQUIRED` cho self-update khi đủ điều kiện.
7. Nếu hệ thống trả `STATUS_PENDING_USER_ACTION`, plugin tự mở intent xác nhận cài đặt.
8. Nếu cài thành công, Android thay thế app; nếu thất bại, UI hiển thị nguyên nhân và giữ nút thử lại/tải thủ công.

## State và UX

Các phase Android tối thiểu:

- `checking`
- `available`
- `downloading`
- `verifying`
- `permission-required`
- `ready-to-install`
- `installing`
- `up-to-date`
- `error`

Hành vi:

- Auto-check không tạo nhiều download đồng thời.
- Người dùng có thể hủy/retry download.
- Link release/APK thủ công luôn là fallback.
- Lỗi phải nói rõ boundary: manifest, network, checksum, package/signature, permission hoặc installer.
- State không tuyên bố update hoàn tất trước khi package version mới thực sự được Android cài.

## Bảo mật

- Chỉ chấp nhận HTTPS cho manifest và APK, kể cả sau redirect.
- Giới hạn số redirect, timeout, kích thước manifest và kích thước APK hợp lý.
- Không log URL có query token đầy đủ.
- Bắt buộc SHA-256 64 ký tự hex từ manifest.
- Kiểm tra package name, version code và signing certificate trước install.
- File APK chỉ nằm trong app-specific directory và được xóa khi invalid, bị hủy hoặc sau install thành công.
- Không dùng `INSTALL_PACKAGES`, quyền signature-only mà app thường không thể nhận.

## Xử lý lỗi và phục hồi

- Network mất giữa chừng: giữ metadata có thể resume; UI cho retry.
- Manifest invalid/CORS: native request trả lỗi rõ; CORS không còn ảnh hưởng.
- Checksum mismatch: xóa file ngay, không cho install.
- APK sai package/signature: xóa file và yêu cầu dùng release chính thức.
- Unknown-source permission bị từ chối: giữ file đã verify, hiện hướng dẫn và fallback tải thủ công.
- Installer yêu cầu user action: mở system confirmation.
- Download/process bị gián đoạn khi app restart: khôi phục trạng thái từ metadata nhỏ trong app storage hoặc xóa entry không nhất quán.

## Kiểm thử

### TypeScript

- Regression test: Android check không gọi WebView `fetch()`.
- Manifest native result được normalize và so sánh version đúng.
- State transitions cho download success, retry, checksum error, permission-required và fallback.
- Auto-check không tạo duplicate download.
- Desktop updater tests tiếp tục pass.

### Kotlin/Rust

- Unit test helper parse/validate manifest và SHA-256.
- Unit test package/version/signature validation ở mức helper có thể cô lập.
- Rust bridge compile trên desktop cfg và Android target.
- `pnpm run android:prepare` phải copy plugin/manifest overlay vào generated project.
- Targeted Gradle Kotlin/resource compile phải pass.

### Workflow

- Validate YAML/composite action syntax.
- `pnpm run typecheck`, `pnpm test`, `pnpm run lint`.
- Chạy release workflow và xác nhận chỉ có EXE, EXE signature, APK ARM64, manifests và checksum.
- So sánh duration/cache summary với baseline 10 đến 19 phút; release cache nóng mục tiêu 6 đến 10 phút, không coi đây là hard failure threshold.

### Thiết bị thật

- Trên thiết bị `24117RN76O` (`arm64-v8a`, Android 16), cài bản updater-enabled và kiểm tra:
  - manifest tải thành công;
  - APK tự tải và checksum pass;
  - flow cấp quyền unknown-source;
  - silent self-update nếu hệ thống cho phép;
  - fallback system confirmation nếu yêu cầu;
  - app mới có version code đúng sau cài.

## Rollout và giới hạn bootstrap

- Bản release `1.2.3` không chứa native updater nên không thể tự sửa chính nó.
- Release đầu tiên chứa thay đổi này phải được cài thủ công một lần trên thiết bị hiện tại.
- Từ release kế tiếp, kiểm thử full end-to-end bằng cách cho bản updater-enabled tải và cài patch mới hơn.
- Nếu silent install không được OEM/Android cho phép, system confirmation là hành vi hợp lệ; auto-download và verify vẫn phải hoạt động.

## Tiêu chí hoàn thành

- Release chỉ tạo NSIS EXE và APK ARM64 cùng manifest/checksum hợp lệ.
- Rust toolchain được pin và Rust/Gradle cache có telemetry.
- Android không còn báo `Failed to fetch` với public release manifest.
- Update mới được tự tải, hiển thị tiến trình và verify SHA-256/package/signature.
- Updater thử self-install và tự mở system confirmation khi Android yêu cầu.
- Có test regression và xác minh generated Android output.
- Caveat bootstrap và kết quả thiết bị thật được ghi rõ trong handoff.
