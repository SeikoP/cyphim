# Android Cinematic Spectrum Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Làm toàn bộ UI Android rực rỡ hơn bằng hệ gradient Cinematic Spectrum và gộp card loại phim/phân trang/bộ lọc trong tab Khám phá mà không đổi desktop.

**Architecture:** Mọi màu và surface dùng chung được override trong stylesheet Android đã có, luôn bắt đầu bằng `.cp-app-shell--android.cp-app-shell--android-design`. Card điều khiển Khám phá được tách khỏi `CatalogPage.tsx` thành một component UI nhỏ; `CatalogPage` chỉ truyền state và handler hiện tại nên dữ liệu, cache và navigation không đổi.

**Tech Stack:** React 18, TypeScript 5.6, CSS, Vitest, Testing Library, Vite, Tauri 2 Android WebView.

## Global Constraints

- Chỉ sửa luồng Android; desktop không được thay đổi hình ảnh hoặc hành vi.
- Không thay đổi dữ liệu, API, cache, navigation, sync hoặc playback.
- Giữ vùng chạm Android tối thiểu 44–48 px và hỗ trợ `prefers-reduced-motion`.
- Không thêm dependency hoặc lockfile.
- `CatalogPage.tsx` đã vượt 400 dòng; phần UI mới phải được tách thành component riêng.

---

### Task 1: Android Cinematic Spectrum tokens and shared surfaces

**Files:**
- Modify: `src/features/android-design-system/android-design-system.css:1-318`
- Test: `src/features/android-design-system/android-design-system-css.test.ts`

**Interfaces:**
- Consumes: `.cp-app-shell--android.cp-app-shell--android-design`, `--cp-accent-rgb`, `--cp-accent-2-rgb` từ theme hiện tại.
- Produces: `--cp-android-spectrum-coral-rgb`, `--cp-android-spectrum-magenta-rgb`, `--cp-android-spectrum-cyan-rgb`, `--cp-android-surface-gradient`, `--cp-android-border-spectrum`, `--cp-android-shadow-spectrum` cho mọi surface Android.

- [ ] **Step 1: Write the failing CSS contract test**

Thêm test đọc stylesheet và kiểm tra các token mới, selector shell scoped, CTA gradient và surface chung:

```ts
it("defines the scoped Cinematic Spectrum visual language", () => {
  const css = readFileSync(cssPath, "utf8");

  expect(css).toContain("--cp-android-spectrum-coral-rgb: 255 112 67");
  expect(css).toContain("--cp-android-spectrum-magenta-rgb: 236 72 153");
  expect(css).toContain("--cp-android-spectrum-cyan-rgb: 34 211 238");
  expect(css).toContain("--cp-android-surface-gradient:");
  expect(css).toContain("--cp-android-border-spectrum:");
  expect(css).toContain("--cp-android-shadow-spectrum:");
  expect(css).toContain(":where(.cp-panel, .cp-detail-section, .cp-editorial-card)");
  expect(css).toContain("linear-gradient(135deg");
  expect(css).toContain("radial-gradient(circle at 12% 0%");
});
```

- [ ] **Step 2: Run the narrow test and confirm RED**

Run: `pnpm test -- src/features/android-design-system/android-design-system-css.test.ts`

Expected: FAIL because the spectrum tokens and selectors do not exist.

- [ ] **Step 3: Add scoped tokens and ambient Android shell background**

Extend the root Android selector with the six tokens. Add a shell background made from coral/magenta/cyan radial gradients over deep navy. Do not add an unscoped selector.

```css
.cp-app-shell--android.cp-app-shell--android-design {
  --cp-android-spectrum-coral-rgb: 255 112 67;
  --cp-android-spectrum-magenta-rgb: 236 72 153;
  --cp-android-spectrum-cyan-rgb: 34 211 238;
  --cp-android-surface-gradient:
    linear-gradient(145deg, rgb(255 255 255 / 0.105), rgb(255 255 255 / 0.025)),
    linear-gradient(135deg, rgb(var(--cp-android-spectrum-magenta-rgb) / 0.09), rgb(var(--cp-android-spectrum-cyan-rgb) / 0.045));
  --cp-android-border-spectrum: rgb(var(--cp-android-spectrum-coral-rgb) / 0.22);
  --cp-android-shadow-spectrum: 0 18px 42px -28px rgb(var(--cp-android-spectrum-magenta-rgb) / 0.72);
  background:
    radial-gradient(circle at 12% 0%, rgb(var(--cp-android-spectrum-coral-rgb) / 0.2), transparent 32rem),
    radial-gradient(circle at 92% 28%, rgb(var(--cp-android-spectrum-magenta-rgb) / 0.15), transparent 28rem),
    radial-gradient(circle at 18% 88%, rgb(var(--cp-android-spectrum-cyan-rgb) / 0.1), transparent 30rem),
    #070912;
}
```

- [ ] **Step 4: Apply the shared spectrum recipe to Android surfaces and controls**

Add scoped rules for `.cp-panel`, `.cp-detail-section`, `.cp-editorial-card`, app bar, bottom nav, primary buttons, chips, inputs and sheets. Keep green selected-state semantics and existing touch/focus contracts. Use gradient background, colored border and restrained colored shadow; avoid blur-heavy rules because Android performance overrides disable them.

- [ ] **Step 5: Run the CSS contract and confirm GREEN**

Run: `pnpm test -- src/features/android-design-system/android-design-system-css.test.ts`

Expected: all tests in the file pass.

- [ ] **Step 6: Commit the shared Android theme**

```powershell
git add -- src/features/android-design-system/android-design-system.css src/features/android-design-system/android-design-system-css.test.ts
git commit -m "Enhance Android cinematic color system"
```

---

### Task 2: Unified Explore browse control card

**Files:**
- Create: `src/pages/catalog/AndroidBrowseControlCard.tsx`
- Modify: `src/pages/CatalogPage.tsx:990-1130`
- Modify: `src/index.css:2216-2415`
- Test: `src/pages/CatalogPage.android.test.tsx`

**Interfaces:**
- Consumes: `listTypeLabel: string`, `movieCount: number`, `page: number`, `totalPages: number`, `summary: string`, `activeFilterCount: number`, `onOpenFilters: () => void`, `onPreviousPage: () => void`, `onNextPage: () => void`.
- Produces: `AndroidBrowseControlCard(props): JSX.Element`, root class `.cp-android-browse-control`, accessible group label `Điều khiển lượt duyệt`.

- [ ] **Step 1: Write the failing integrated component test**

Trong test Android search-first, thêm assertions chứng minh chỉ còn một control card và đủ ba chức năng:

```ts
const browseControl = document.querySelector(".cp-android-browse-control");
expect(browseControl).toBeTruthy();
expect(document.querySelectorAll(".cp-android-browse-control")).toHaveLength(1);
expect(browseControl?.textContent).toContain("Phim mới cập nhật");
expect(browseControl?.textContent).toContain("Trang 1/3");
expect(screen.getByRole("button", { name: "Bộ lọc" })).toBeTruthy();
expect(screen.getByRole("button", { name: "Trang trước" })).toBeDisabled();
expect(screen.getByRole("button", { name: "Trang sau" })).toBeEnabled();
expect(document.querySelector(".cp-android-browse-pager")).toBeNull();
```

Thêm một test desktop xác nhận `.cp-android-browse-control` không được render khi `uiProfile = "default"`.

- [ ] **Step 2: Run the CatalogPage Android test and confirm RED**

Run: `pnpm test -- src/pages/CatalogPage.android.test.tsx`

Expected: FAIL because `.cp-android-browse-control` does not exist and the old pager remains.

- [ ] **Step 3: Create the focused Android UI component**

Create a typed functional component with the exact props above. The component renders:

```tsx
<section className="cp-android-browse-control cp-reveal" aria-label="Điều khiển lượt duyệt">
  <div className="cp-android-browse-control__top">
    <div className="cp-android-browse-control__copy">
      <span>{listTypeLabel}</span>
      <strong>Trang {page}/{totalPages}</strong>
      <p>{movieCount > 0 ? `${movieCount} phim · ${summary}` : "Sẵn sàng tải lượt duyệt"}</p>
    </div>
    <button type="button" onClick={onOpenFilters} className="cp-btn cp-btn-primary cp-android-gallery-filter-button">
      Bộ lọc{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
    </button>
  </div>
  <div className="cp-android-browse-control__pager" aria-label="Chuyển trang">
    <button type="button" disabled={page <= 1} onClick={onPreviousPage} className="cp-android-page-button" aria-label="Trang trước">Trước</button>
    <button type="button" disabled={page >= totalPages} onClick={onNextPage} className="cp-android-page-button cp-android-page-button--next" aria-label="Trang sau">Sau</button>
  </div>
</section>
```

- [ ] **Step 4: Replace the duplicated Android pager and gallery header**

Import the component into `CatalogPage.tsx`. Render it only in the `isAndroidCompact` branch before loading/error/results. Remove `.cp-android-browse-pager` markup. For Android gallery results, omit `.cp-catalog-gallery__head`; retain the existing desktop header unchanged. Wire handlers to the existing `setFilterParams` and `setMobileSheetState` functions.

- [ ] **Step 5: Style the unified card with a stronger spectrum gradient**

Replace old `.cp-android-browse-pager*` rules with `.cp-android-browse-control*`. Use coral-to-magenta border/glow, a visible cyan secondary wash, a two-column top row, and two full-width paging buttons below. Keep the poster grid immediately after the card and preserve 48 px controls through the Android design-system override.

- [ ] **Step 6: Run focused tests and confirm GREEN**

Run: `pnpm test -- src/pages/CatalogPage.android.test.tsx src/features/android-design-system/android-design-system-css.test.ts`

Expected: both files pass, including desktop isolation.

- [ ] **Step 7: Commit the unified Explore control**

```powershell
git add -- src/pages/catalog/AndroidBrowseControlCard.tsx src/pages/CatalogPage.tsx src/pages/CatalogPage.android.test.tsx src/index.css
git commit -m "Merge Android discovery browse controls"
```

---

### Task 3: Full verification and Android runtime review

**Files:**
- Verify only; edit only if a failing check exposes a regression in Task 1 or Task 2 files.

**Interfaces:**
- Consumes: completed theme and unified control card.
- Produces: verified Android-only implementation with recorded command results.

- [ ] **Step 1: Run static and behavior checks**

Run in order:

```powershell
pnpm run typecheck
pnpm test
pnpm run lint
```

Expected: every command exits with code 0.

- [ ] **Step 2: Run GitNexus change detection**

Run `detect_changes({ scope: "compare", base_ref: "4993c1c" })`. Confirm only Android styling, the new UI component and the Android branch of `CatalogPage` are affected. Stop and report any unexpected shared execution flow.

- [ ] **Step 3: Check the real Android path when a device is available**

Probe `adb devices`. If exactly one ready device exists, run `pnpm run android:fast`, relaunch the installed debug app if necessary, navigate across Home, Explore, Search, Account and Settings, and capture an Explore screenshot. Confirm visible gradients, readable text, no horizontal scroll, 48 px touch controls and the single merged browse card.

- [ ] **Step 4: Report runtime limits explicitly**

If no ready device exists, state that visual Android runtime verification was not possible; do not substitute a desktop browser screenshot as proof of Android runtime behavior.
