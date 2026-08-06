# Android Discovery Pill Follow-up Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Hoàn thiện hệ thống thiết kế Android cho toàn bộ luồng Khám phá và đưa nút “Mở” ở Trang chủ về đúng pill button cùng màu thương hiệu CyPhim.

**Architecture:** Mở rộng helper xác định route thay vì rải thêm điều kiện trong từng page. Giữ JSX hiện tại của `HomePage` và `AndroidDiscoveryShell`; áp dụng style qua stylesheet Android đã được scope để không ảnh hưởng desktop hoặc Player.

**Tech Stack:** React 19, TypeScript, React Router, CSS, Vitest.

## Global Constraints

- Chỉ tác động React WebView khi app có cả `cp-app-shell--android` và `cp-app-shell--android-design`.
- Không sửa desktop/web, PlayerPage, Kotlin, XML, Gradle hoặc generated Android output.
- Control tương tác cao tối thiểu `44px`, radius `9999px`, font `12px`, label không xuống dòng.
- Primary action dùng recipe coral hiện có của CyPhim với chữ sáng; xanh chỉ dùng cho selected/success.
- Không sửa `HomePage.tsx` vì file đang chứa thay đổi ngoài phạm vi.

---

### Task 1: Mở phạm vi design system cho họ route Khám phá

**Files:**
- Modify: `src/features/android-design-system/android-design-scope.test.ts`
- Modify: `src/features/android-design-system/android-design-scope.ts`

**Interfaces:**
- Consumes: `isAndroidDesignSystemRoute(pathname: string): boolean`.
- Produces: cùng interface, thêm nhận diện route Khám phá theo prefix.

- [ ] **Step 1: Viết test thất bại**

Thêm các route `/danh-sach/phim-moi-cap-nhat`, `/the-loai/hanh-dong`, `/quoc-gia/han-quoc`, `/tu-khoa/sieu-nang-luc`, `/xep-hang` vào nhóm phải trả về `true`. Giữ `/player` và `/admin` là `false`.

- [ ] **Step 2: Chạy test RED**

Run: `pnpm test -- src/features/android-design-system/android-design-scope.test.ts`

Expected: FAIL vì các route Khám phá chưa nằm trong scope.

- [ ] **Step 3: Cài đặt tối thiểu**

Dùng danh sách prefix rõ ràng trong `android-design-scope.ts`; không mở toàn bộ route Android để tránh kéo Player vào design system.

- [ ] **Step 4: Chạy test GREEN**

Run: `pnpm test -- src/features/android-design-system/android-design-scope.test.ts`

Expected: PASS.

### Task 2: Đồng bộ pill và màu primary với CyPhim

**Files:**
- Modify: `src/features/android-design-system/android-design-system-css.test.ts`
- Modify: `src/features/android-design-system/android-design-system.css`

**Interfaces:**
- Consumes: các hook class `.cp-btn-primary`, `.cp-android-discovery-search`, `.cp-android-primary-list-item` hiện có.
- Produces: contract CSS Android-only cho primary action và nút “Mở”.

- [ ] **Step 1: Viết test thất bại**

Yêu cầu stylesheet chứa recipe gradient `--cp-accent-rgb`, chữ `#fff4e8`, selector riêng cho `.cp-android-discovery-search .cp-btn-primary` và `.cp-android-primary-list-item > .cp-btn-primary`, cùng radius token `var(--cp-android-control-radius)`.

- [ ] **Step 2: Chạy test RED**

Run: `pnpm test -- src/features/android-design-system/android-design-system-css.test.ts`

Expected: FAIL vì primary hiện là nền coral đặc và chưa có contract riêng cho hai vị trí.

- [ ] **Step 3: Cài đặt tối thiểu**

Đổi primary Android sang gradient coral giống ứng dụng, chữ sáng và border accent. Thêm selector scoped để nút tìm kiếm Khám phá và nút “Mở” luôn cao `44px`, radius pill, một dòng, không bị CSS cũ ghi đè.

- [ ] **Step 4: Chạy test GREEN**

Run: `pnpm test -- src/features/android-design-system/android-design-system-css.test.ts`

Expected: PASS.

### Task 3: Xác minh hồi quy và phạm vi Git

**Files:**
- Verify only: `src/AppShell.test.tsx`
- Verify only: `src/components/Header.android.test.tsx`
- Verify only: `src/pages/HomePage.android.test.tsx`
- Verify only: `src/pages/SearchPage.android.test.tsx`

- [ ] **Step 1: Chạy test Android liên quan**

Run: `pnpm test -- src/AppShell.test.tsx src/components/Header.android.test.tsx src/pages/HomePage.android.test.tsx src/pages/SearchPage.android.test.tsx src/features/android-design-system/android-design-scope.test.ts src/features/android-design-system/android-design-system-css.test.ts`

Expected: PASS.

- [ ] **Step 2: Chạy kiểm tra tĩnh**

Run: `pnpm run typecheck`

Run: `pnpm run lint`

Run: `pnpm run vite:build`

Expected: tất cả exit code `0`.

- [ ] **Step 3: Kiểm tra blast radius và diff**

Chạy GitNexus `detect_changes` cho staged diff và `git diff --check`. Chỉ stage bốn file source/test của follow-up cùng tài liệu kế hoạch này; không stage các thay đổi đang có ở `HomePage.tsx` hoặc file ngoài phạm vi.

- [ ] **Step 4: Commit có phạm vi hẹp**

Commit subject: `fix: finish Android discovery pill styling`.
