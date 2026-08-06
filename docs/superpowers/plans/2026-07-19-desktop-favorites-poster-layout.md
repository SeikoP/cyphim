# Desktop Favorites Poster Layout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tăng nhẹ chiều cao cụm Yêu thích desktop và hiển thị đầy đủ poster ở hero cùng bốn thẻ phụ mà không tạo khoảng trống đen.

**Architecture:** Giữ nguyên cấu trúc dữ liệu và grid hiện tại. Mỗi vùng ảnh dùng một lớp nền phủ đầy, làm mờ nhẹ và một poster tiền cảnh dùng `object-fit: contain`; mọi quy tắc kích thước mới chỉ áp dụng ở breakpoint desktop.

**Tech Stack:** React, TypeScript, CSS Grid, Vitest, Vite.

## Global Constraints

- Chiều ngang cụm Yêu thích tiếp tục kế thừa container chung.
- Chiều cao vùng nội dung desktop là `23rem`.
- Android, Tiêu điểm hôm nay và các section khác không thay đổi.
- Không thay đổi dữ liệu yêu thích, điều hướng hoặc hành vi bỏ lưu.

---

### Task 1: Constrain and display complete desktop favorite posters

**Files:**
- Modify: `src/pages/HomePage.tsx:1054-1125`
- Modify: `src/index.css:3387-3543,7096-7125`
- Test: `src/pages/HomePage.desktop-layout.test.ts`

**Interfaces:**
- Consumes: `getPosterUrl(movie: Movie): string` và các class `cp-home-favorites-*` hiện có.
- Produces: lớp nền `cp-home-favorite-card__backdrop`, poster tiền cảnh `cp-home-favorite-card__poster-image`, và layout desktop cao `23rem`.

- [ ] **Step 1: Viết test thất bại cho chiều cao và poster đầy đủ**

Trong `src/pages/HomePage.desktop-layout.test.ts`, đổi assertion chiều cao thành `23rem` và thêm các assertion sau:

```ts
expect(homePageSource).toContain('className="cp-home-favorite-card__backdrop"');
expect(homePageSource).toContain("cp-home-favorite-card__poster-image");
expect(stylesheet).toMatch(/\.cp-home-favorites-layout\s*\{[^}]*height:\s*23rem;/s);
expect(stylesheet).toMatch(/\.cp-home-favorite-card__poster-image\s*\{[^}]*object-fit:\s*contain;/s);
expect(stylesheet).toMatch(/\.cp-home-favorite-hero__poster img\s*\{[^}]*object-fit:\s*contain;/s);
```

- [ ] **Step 2: Chạy test để xác nhận trạng thái RED**

Run:

```powershell
pnpm test -- src/pages/HomePage.desktop-layout.test.ts
```

Expected: FAIL vì layout vẫn là `21.5rem`, chưa có `cp-home-favorite-card__backdrop` và poster hero desktop vẫn bị ẩn.

- [ ] **Step 3: Thêm lớp ảnh nền và poster tiền cảnh cho thẻ phụ**

Trong link `cp-home-favorite-card__surface` của `src/pages/HomePage.tsx`, thay ảnh đơn bằng:

```tsx
<div
  className="cp-home-favorite-card__backdrop"
  style={{ backgroundImage: `url(${getPosterUrl(movie)})` }}
  aria-hidden="true"
/>
<img
  src={getPosterUrl(movie)}
  alt={title}
  loading="lazy"
  className="cp-home-favorite-card__poster-image transition duration-500 group-hover:scale-[1.02] group-hover:brightness-110"
/>
```

- [ ] **Step 4: Cập nhật CSS desktop và cách fit ảnh**

Trong `src/index.css`, thêm style chung cho hai lớp ảnh của thẻ phụ:

```css
.cp-home-favorite-card__backdrop {
  position: absolute;
  inset: 0;
  background-position: center;
  background-size: cover;
  filter: blur(10px) saturate(0.82);
  opacity: 0.58;
  transform: scale(1.08);
}

.cp-home-favorite-card__poster-image {
  position: relative;
  width: 100%;
  height: 100%;
  object-fit: contain;
}
```

Trong `@media (min-width: 1024px)`, cập nhật layout và hiển thị poster hero:

```css
.cp-home-favorites-layout {
  grid-template-columns: minmax(0, 1.2fr) minmax(21rem, 0.8fr);
  align-items: stretch;
  height: 23rem;
}

.cp-home-favorite-hero__poster {
  position: absolute;
  z-index: 1;
  top: 1rem;
  right: 1rem;
  bottom: 1rem;
  display: block;
  width: min(28%, 11rem);
  overflow: hidden;
  border-radius: 1.1rem;
  background: rgba(5, 7, 11, 0.62);
}

.cp-home-favorite-hero__poster img {
  width: 100%;
  height: 100%;
  min-height: 0;
  object-fit: contain;
}

.cp-home-favorite-hero__body {
  max-width: calc(100% - 12.5rem);
}
```

Giữ nguyên `grid-auto-rows: minmax(0, 1fr)` để hai hàng không tràn khỏi `23rem`.

- [ ] **Step 5: Chạy test để xác nhận trạng thái GREEN**

Run:

```powershell
pnpm test -- src/pages/HomePage.desktop-layout.test.ts
```

Expected: 1 test passed.

- [ ] **Step 6: Xác minh hồi quy frontend**

Run:

```powershell
pnpm test -- src/pages/HomePage.android.test.tsx src/pages/HomePage.desktop-layout.test.ts
pnpm run lint
pnpm run vite:build
```

Expected: 4 tests passed, ESLint exit code `0`, Vite build exit code `0`.

- [ ] **Step 7: Kiểm tra phạm vi và commit**

Run GitNexus `detect_changes(scope="staged")`, xác nhận chỉ `HomePage`, CSS và test layout bị tác động. Sau đó commit đúng ba file liên quan:

```powershell
git add -- src/pages/HomePage.tsx src/index.css src/pages/HomePage.desktop-layout.test.ts
git commit -m "Improve desktop favorites poster framing"
```

Do `src/pages/HomePage.tsx` đang có thay đổi lịch chiếu chưa commit, chỉ stage đúng hunk poster bằng patch; không stage toàn bộ file.
