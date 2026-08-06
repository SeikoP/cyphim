# Movie Detail Source Selector Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Gom nguồn Vietsub/Thuyết minh theo nhà cung cấp trên Android và desktop, đồng thời tinh gọn các hành động trên card Android.

**Architecture:** Thêm helper thuần để lọc server tự động, phân tích tên nguồn và nhóm theo nhà cung cấp. Một component UI dùng chung render selector; Android và desktop tiếp tục truyền nguyên `server.name` vào state/playback hiện tại.

**Tech Stack:** React 19, TypeScript, Tailwind/CSS hiện có, Vitest, Testing Library.

## Global Constraints

- Không thay đổi API payload, merge policy hoặc URL playback.
- Giữ `movieSlug + episodeKey` và lịch sử xem nguyên trạng.
- Không thêm dependency.
- Không sửa generated Android output.

---

### Task 1: Source grouping domain helper

**Files:**
- Create: `src/pages/movie-detail/source-server-groups.ts`
- Test: `src/pages/movie-detail/source-server-groups.test.ts`

**Interfaces:**
- Consumes: `PlayerServer[]` từ `src/domain/media/playback-sources.ts`.
- Produces: `groupSourceServers(servers): SourceServerGroup[]` và `choosePreferredSourceServerName(servers, currentName): string`.

- [ ] **Step 1: Write failing tests** cho việc ẩn server tự động, gom `PhimAPI · Vietsub` với `PhimAPI · Thuyết Minh`, giữ OPhim riêng và ưu tiên Vietsub.
- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test -- src/pages/movie-detail/source-server-groups.test.ts`
Expected: FAIL vì module chưa tồn tại.

- [ ] **Step 3: Implement minimal pure helper** với type `SourceServerOption` và `SourceServerGroup`, không sửa `PlayerServer`.
- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm test -- src/pages/movie-detail/source-server-groups.test.ts`
Expected: PASS.

### Task 2: Shared segmented source selector

**Files:**
- Create: `src/pages/movie-detail/SourceServerSelector.tsx`
- Create: `src/pages/movie-detail/SourceServerSelector.test.tsx`
- Modify: `src/index.css`

**Interfaces:**
- Consumes: `servers`, `selectedServerName`, `onSelectServer`.
- Produces: UI nhóm nguồn gọi `onSelectServer(server.name)` khi đổi chế độ.

- [ ] **Step 1: Write failing component tests** xác nhận không render tự động và công tắc Thuyết minh chọn đúng server.
- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test -- src/pages/movie-detail/SourceServerSelector.test.tsx`
Expected: FAIL vì component chưa tồn tại.

- [ ] **Step 3: Implement selector and scoped CSS** dùng `--cp-accent-rgb` cho indicator xanh.
- [ ] **Step 4: Run component tests**

Run: `pnpm test -- src/pages/movie-detail/SourceServerSelector.test.tsx`
Expected: PASS.

### Task 3: Integrate Android and desktop detail layouts

**Files:**
- Modify: `src/pages/movie-detail/AndroidEpisodeSelector.tsx`
- Modify: `src/pages/MovieDetailPage.tsx`
- Modify: `src/pages/MovieDetailPage.android.test.tsx`
- Create: `src/pages/MovieDetailPage.sources.test.tsx`

**Interfaces:**
- Consumes: shared `SourceServerSelector` and preferred-source helper.
- Produces: one visible source group per provider on both platforms.

- [ ] **Step 1: Update tests first** để yêu cầu Android không còn thanh `Xem ngay / Tập / Đã lưu`, không có nguồn tự động và có switch Vietsub/Thuyết minh.
- [ ] **Step 2: Run targeted tests and confirm failure**

Run: `pnpm test -- src/pages/MovieDetailPage.android.test.tsx src/pages/MovieDetailPage.sources.test.tsx`
Expected: FAIL theo hành vi cũ.

- [ ] **Step 3: Integrate selector** vào Android và desktop, bỏ `AndroidThumbActionBar`, dùng class accent hiện có cho nút Xem ngay và chọn server thủ công ưu tiên.
- [ ] **Step 4: Run targeted verification**

Run: `pnpm test -- src/pages/movie-detail/source-server-groups.test.ts src/pages/movie-detail/SourceServerSelector.test.tsx src/pages/MovieDetailPage.android.test.tsx src/pages/MovieDetailPage.sources.test.tsx`
Expected: PASS.

### Task 4: Full verification and delivery

**Files:**
- Verify only.

**Interfaces:**
- Consumes: completed UI changes.
- Produces: verified commit on the current branch.

- [ ] **Step 1: Run static and behavior checks**

Run: `pnpm run typecheck`, `pnpm test`, `pnpm run lint`.
Expected: all PASS.

- [ ] **Step 2: Inspect GitNexus change scope**

Run: `detect_changes({scope: "compare", base_ref: "main"})` after refreshing the index if needed.
Expected: only movie-detail source selection flows are affected.

- [ ] **Step 3: Verify Android WebView** với phim `giay-phut-ay-vuot-gioi-han`: không có nguồn tự động, có switch PhimAPI Vietsub/Thuyết minh và không có action bar phụ.
- [ ] **Step 4: Commit and push focused files** sau khi xem branch, status và staged diff.
