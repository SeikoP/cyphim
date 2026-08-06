# Compact Home Favorites Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the tall desktop home favorites hero/grid with one compact, clear, horizontally scrollable poster rail.

**Architecture:** Extract the desktop favorites presentation from `HomePage` into a focused UI component. `HomePage` continues to own favorite state and mutation policy, while the component renders the header, empty state, poster rail, navigation links, and remove controls. Existing Android compact rendering remains on its current early-return path.

**Tech Stack:** React 18, TypeScript 5.6, React Router 6, Tailwind CSS 3 plus project CSS, Vitest, Testing Library.

## Global Constraints

- Change only the desktop/web favorites section on `HomePage`.
- Preserve existing favorite data, preview limits, detail links, remove behavior, and empty state.
- Keep Android compact behavior unchanged.
- Keep posters at `2:3`, in one row, with no page-level horizontal overflow.
- Keep text outside poster artwork and interactive targets at least `44x44px`.
- Do not change cloud sync, personalization settings, or watchlist policy.

---

### Task 1: Extract and test the desktop favorites section

**Files:**
- Create: `src/components/HomeFavoritesSection.tsx`
- Create: `src/components/HomeFavoritesSection.test.tsx`

**Interfaces:**
- Consumes: `Movie[]`, `defaultCatalogHref: string`, `onRemoveFavorite(movie: Movie): void`, and `getMovieDisplayYear(movie: Movie): string`.
- Produces: `HomeFavoritesSection(props: HomeFavoritesSectionProps): JSX.Element`.

- [ ] **Step 1: Write the failing component test**

Create `src/components/HomeFavoritesSection.test.tsx`:

```tsx
// @vitest-environment jsdom

import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { HomeFavoritesSection } from "./HomeFavoritesSection";
import type { Movie } from "../types/movie";

const favorites: Movie[] = [
  {
    slug: "movie-one",
    name: "Movie One",
    poster_url: "https://img.example/movie-one.jpg",
    year: 2026,
    quality: "HD",
  },
  {
    slug: "movie-two",
    name: "Movie Two",
    poster_url: "https://img.example/movie-two.jpg",
    year: 2025,
    episode_current: "Tập 8",
  },
];

function renderSection(onRemoveFavorite = vi.fn()) {
  render(
    <MemoryRouter>
      <HomeFavoritesSection
        favorites={favorites}
        defaultCatalogHref="/danh-sach/phim-moi-cap-nhat"
        getMovieDisplayYear={(movie) => String(movie.year)}
        onRemoveFavorite={onRemoveFavorite}
      />
    </MemoryRouter>
  );
  return onRemoveFavorite;
}

describe("HomeFavoritesSection", () => {
  it("renders favorites as one poster rail with clear images and detail links", () => {
    renderSection();

    const rail = screen.getByRole("list", { name: "Phim yêu thích" });
    expect(rail.className).toContain("cp-home-favorite-rail");
    expect(within(rail).getAllByRole("listitem")).toHaveLength(2);

    const image = screen.getByRole("img", { name: "Movie One" });
    expect(image.getAttribute("src")).toBe("https://img.example/movie-one.jpg");
    expect(image.getAttribute("loading")).toBe("lazy");
    expect(screen.getByRole("link", { name: /Movie One/ }).getAttribute("href")).toBe("/phim/movie-one");
    expect(screen.getByText("2026 • HD")).toBeTruthy();
  });

  it("keeps remove favorite available outside the poster link", () => {
    const onRemoveFavorite = renderSection();

    fireEvent.click(screen.getByRole("button", { name: "Bỏ lưu Movie Two" }));

    expect(onRemoveFavorite).toHaveBeenCalledWith(favorites[1]);
  });

  it("preserves the existing empty-state action", () => {
    render(
      <MemoryRouter>
        <HomeFavoritesSection
          favorites={[]}
          defaultCatalogHref="/danh-sach/phim-moi-cap-nhat"
          getMovieDisplayYear={() => ""}
          onRemoveFavorite={vi.fn()}
        />
      </MemoryRouter>
    );

    expect(screen.getByText("Bạn chưa có phim yêu thích nào.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Khám phá phim ngay" }).getAttribute("href")).toBe(
      "/danh-sach/phim-moi-cap-nhat"
    );
  });
});
```

- [ ] **Step 2: Run the focused test and verify RED**

Run:

```powershell
pnpm test -- src/components/HomeFavoritesSection.test.tsx
```

Expected: FAIL because `./HomeFavoritesSection` does not exist.

- [ ] **Step 3: Implement the focused UI component**

Create `src/components/HomeFavoritesSection.tsx`:

```tsx
import { Link } from "react-router-dom";
import { decodeUnicode, getPosterUrl } from "../services/api";
import { formatEpisodeLabel } from "../services/text";
import type { Movie } from "../types/movie";

interface HomeFavoritesSectionProps {
  favorites: Movie[];
  defaultCatalogHref: string;
  getMovieDisplayYear: (movie: Movie) => string;
  onRemoveFavorite: (movie: Movie) => void;
}

function getMovieTitle(movie: Movie): string {
  return decodeUnicode(movie.name || movie.origin_name || movie.original_name || movie.slug);
}

function getFavoriteMeta(movie: Movie, getMovieDisplayYear: (movie: Movie) => string): string {
  const episode = movie.current_episode || movie.episode_current;
  return [
    getMovieDisplayYear(movie),
    movie.quality ? decodeUnicode(movie.quality) : "",
    episode ? formatEpisodeLabel(episode) : "",
  ].filter(Boolean).join(" • ");
}

function HomeFavoriteCard({
  movie,
  getMovieDisplayYear,
  onRemoveFavorite,
}: Pick<HomeFavoritesSectionProps, "getMovieDisplayYear" | "onRemoveFavorite"> & { movie: Movie }) {
  const title = getMovieTitle(movie);
  const meta = getFavoriteMeta(movie, getMovieDisplayYear);

  return (
    <article role="listitem" className="cp-home-favorite-rail-card">
      <Link to={`/phim/${movie.slug}`} className="cp-home-favorite-rail-card__link">
        <span className="cp-home-favorite-rail-card__poster">
          <img src={getPosterUrl(movie)} alt={title} loading="lazy" />
        </span>
        <span className="cp-home-favorite-rail-card__copy">
          <strong>{title}</strong>
          <span>{meta}</span>
        </span>
      </Link>
      <button
        type="button"
        className="cp-home-favorite-rail-card__remove"
        onClick={() => onRemoveFavorite(movie)}
        aria-label={`Bỏ lưu ${title}`}
      >
        <span aria-hidden="true">♥</span>
        Bỏ lưu
      </button>
    </article>
  );
}

export function HomeFavoritesSection({
  favorites,
  defaultCatalogHref,
  getMovieDisplayYear,
  onRemoveFavorite,
}: HomeFavoritesSectionProps) {
  return (
    <section className="cp-reveal" style={{ animationDelay: "100ms" }}>
      <div className="cp-section-header cp-home-favorites-header">
        <div>
          <p className="cp-eyebrow">Thư viện cá nhân</p>
          <h2 className="cp-title-section mt-1">Yêu thích</h2>
        </div>
        <Link to="/danh-sach-xem" className="cp-section-link">Danh sách xem →</Link>
      </div>
      {favorites.length === 0 ? (
        <div className="cp-panel py-14 text-center">
          <p className="text-sm text-slate-500">Bạn chưa có phim yêu thích nào.</p>
          <Link to={defaultCatalogHref} className="cp-btn cp-btn-primary mt-5 inline-flex text-xs">
            Khám phá phim ngay
          </Link>
        </div>
      ) : (
        <div role="list" aria-label="Phim yêu thích" className="cp-home-favorite-rail">
          {favorites.map((movie) => (
            <HomeFavoriteCard
              key={movie.slug}
              movie={movie}
              getMovieDisplayYear={getMovieDisplayYear}
              onRemoveFavorite={onRemoveFavorite}
            />
          ))}
        </div>
      )}
    </section>
  );
}
```

- [ ] **Step 4: Run the focused test and verify GREEN**

Run:

```powershell
pnpm test -- src/components/HomeFavoritesSection.test.tsx
```

Expected: all three tests PASS.

- [ ] **Step 5: Commit the extracted component**

```powershell
git add -- src/components/HomeFavoritesSection.tsx src/components/HomeFavoritesSection.test.tsx
git commit -m "Add compact home favorites rail"
```

### Task 2: Integrate the rail and compact desktop styling

**Files:**
- Modify: `src/pages/HomePage.tsx:29-30`
- Modify: `src/pages/HomePage.tsx:344-348`
- Modify: `src/pages/HomePage.tsx:1041-1151`
- Modify: `src/index.css` near the existing `.cp-home-favorites-layout` styles
- Test: `src/components/HomeFavoritesSection.test.tsx`
- Test: `src/pages/HomePage.android.test.tsx`

**Interfaces:**
- Consumes: `HomeFavoritesSection` from Task 1.
- Produces: desktop `HomePage` favorites rendering through the extracted component while leaving the Android early-return branch unchanged.

- [ ] **Step 1: Integrate the component into `HomePage`**

Add:

```tsx
import { HomeFavoritesSection } from "../components/HomeFavoritesSection";
```

Delete the desktop-only derived variables:

```tsx
const favoriteSpotlight = favorites[0] ?? null;
const favoriteSecondary = favorites.slice(1);
const favoriteSecondaryPreview = isAndroidCompact ? favoriteSecondary : favoriteSecondary.slice(0, 4);
const hiddenFavoriteCount = Math.max(0, favoriteSecondary.length - favoriteSecondaryPreview.length);
```

Replace the old desktop favorites `<section>` with:

```tsx
<HomeFavoritesSection
  favorites={favorites}
  defaultCatalogHref={defaultCatalogHref}
  getMovieDisplayYear={getMovieDisplayYear}
  onRemoveFavorite={handleFavoriteToggle}
/>
```

- [ ] **Step 2: Add compact rail styles without removing catalog-shared hero styles**

Add near the existing home favorites styles in `src/index.css`:

```css
.cp-home-favorites-header {
  margin-bottom: 1rem;
}

.cp-home-favorite-rail {
  display: grid;
  grid-auto-columns: clamp(9.5rem, 12vw, 11rem);
  grid-auto-flow: column;
  gap: 0.85rem;
  overflow-x: auto;
  overflow-y: hidden;
  padding: 0.1rem 0.1rem 0.55rem;
  scroll-padding-inline: 0.1rem;
  scroll-snap-type: x proximity;
  overscroll-behavior-inline: contain;
}

.cp-home-favorite-rail-card {
  display: grid;
  min-width: 0;
  grid-template-rows: auto 2.75rem;
  gap: 0.35rem;
  scroll-snap-align: start;
}

.cp-home-favorite-rail-card__link {
  display: grid;
  min-width: 0;
  gap: 0.55rem;
}

.cp-home-favorite-rail-card__poster {
  display: block;
  aspect-ratio: 2 / 3;
  overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 1rem;
  background: #111827;
  box-shadow: 0 18px 34px -28px rgba(0, 0, 0, 0.95);
}

.cp-home-favorite-rail-card__poster img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 180ms ease, filter 180ms ease;
}

.cp-home-favorite-rail-card__link:hover .cp-home-favorite-rail-card__poster img {
  transform: scale(1.025);
  filter: brightness(1.06);
}

.cp-home-favorite-rail-card__copy {
  display: grid;
  min-width: 0;
  gap: 0.2rem;
}

.cp-home-favorite-rail-card__copy strong {
  display: -webkit-box;
  min-height: 2.45rem;
  overflow: hidden;
  color: #f8fafc;
  font-size: 0.82rem;
  font-weight: 800;
  line-height: 1.45;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.cp-home-favorite-rail-card__copy > span {
  overflow: hidden;
  color: #8f98ab;
  font-size: 0.68rem;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cp-home-favorite-rail-card__remove {
  display: inline-flex;
  min-height: 2.75rem;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  border: 1px solid rgba(255, 255, 255, 0.07);
  border-radius: 0.85rem;
  background: rgba(255, 255, 255, 0.035);
  color: #aeb7c8;
  font-size: 0.7rem;
  font-weight: 750;
  transition: background-color 160ms ease, border-color 160ms ease, color 160ms ease;
}

.cp-home-favorite-rail-card__remove:hover {
  border-color: rgba(251, 113, 133, 0.26);
  background: rgba(76, 12, 28, 0.32);
  color: #fecdd3;
}
```

- [ ] **Step 3: Run focused desktop and Android tests**

Run:

```powershell
pnpm test -- src/components/HomeFavoritesSection.test.tsx src/pages/HomePage.android.test.tsx
```

Expected: both test files PASS; Android still does not render the desktop “Yêu thích” section.

- [ ] **Step 4: Run static and full regression checks**

Run:

```powershell
pnpm run typecheck
pnpm run lint
pnpm test
```

Expected: all commands exit with code `0`.

- [ ] **Step 5: Verify scope with GitNexus and review the diff**

Run GitNexus `detect_changes({ scope: "compare", base_ref: "main" })`, then:

```powershell
git diff --check
git status --short
git diff -- src/components/HomeFavoritesSection.tsx src/components/HomeFavoritesSection.test.tsx src/pages/HomePage.tsx src/index.css
```

Expected: only the favorites UI component, its test, `HomePage` integration, and rail styles affect runtime symbols; risk is not HIGH or CRITICAL.

- [ ] **Step 6: Verify desktop layout**

Use the Vite frontend at `http://localhost:1420/` with representative widths near `1024px` and `1440px`.

Expected:

- The populated favorites section is one row around `300-350px` tall.
- Posters preserve `2:3` and remain clear.
- Overflow scrolls inside the rail only.
- Titles and metadata stay below images.
- Detail links and remove actions work.
- No page-level horizontal scrollbar appears.

- [ ] **Step 7: Commit the integration**

```powershell
git add -- src/pages/HomePage.tsx src/index.css
git commit -m "Compact home favorites section"
```

