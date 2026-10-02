// @vitest-environment jsdom

import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CatalogPage } from "./CatalogPage";

const navigateSpy = vi.hoisted(() => vi.fn());
const apiMock = vi.hoisted(() => ({
  getCatalogMovies: vi.fn(),
  searchMovies: vi.fn(),
  searchMoviePage: vi.fn(),
}));
const cacheMock = vi.hoisted(() => ({
  values: new Map<string, unknown>(),
  readRuntimeCache: vi.fn((...args: [string, number?]) => cacheMock.values.get(args[0]) ?? null),
  writeRuntimeCache: vi.fn((key: string, value: unknown) => cacheMock.values.set(key, value)),
}));
const runtimeState = vi.hoisted(() => ({
  uiProfile: "android-compact",
}));

function LocationProbe() {
  const location = useLocation();
  return <output aria-label="Current location">{`${location.pathname}${location.search}`}</output>;
}

function SeasonStateProbe() {
  const location = useLocation();
  const seasons = (location.state as { seriesSeasons?: Array<{ slug?: string }> } | null)?.seriesSeasons ?? [];
  return <output aria-label="Series seasons state">{seasons.map((movie) => movie.slug).join(",")}</output>;
}


vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return {
    ...actual,
    useNavigate: () => navigateSpy,
  };
});

vi.mock("../components/MovieCard", () => ({
  MovieCard: ({ movie }: { movie: { name: string } }) => <div>{movie.name}</div>,
}));

vi.mock("../contexts/SettingsContext", () => ({
  useSettings: () => ({
    settings: {
      catalog_default_list_type: "phim-moi-cap-nhat",
      catalog_default_sort_field: "modified.time",
      catalog_default_sort_type: "desc",
      catalog_default_country: "",
      catalog_default_category: "",
    },
  }),
}));

vi.mock("../runtime/status/runtime-status", () => ({
  useRuntimeStatus: () => ({
    config: {
      uiProfile: runtimeState.uiProfile,
      device: "android",
    },
  }),
}));

vi.mock("../runtime/cache/runtime-cache", () => ({
  readRuntimeCache: (key: string, ttlMs: number) => cacheMock.readRuntimeCache(key, ttlMs),
  writeRuntimeCache: (key: string, value: unknown) => cacheMock.writeRuntimeCache(key, value),
}));

vi.mock("../services/api", () => ({
  decodeUnicode: (value: string) => value,
  getPosterUrl: (movie: { poster_url?: string; thumb_url?: string }) => movie.poster_url || movie.thumb_url || "",
  getCatalogMovies: (...args: unknown[]) => apiMock.getCatalogMovies(...args),
  getTaxonomyOptions: vi.fn().mockResolvedValue({
    categories: [{ slug: "hanh-dong", name: "Hành động" }],
    countries: [{ slug: "han-quoc", name: "Hàn Quốc" }],
  }),
  searchMovies: apiMock.searchMovies,
}));

vi.mock("../services/phimapi/catalog", () => ({
  searchMoviePage: apiMock.searchMoviePage,
  getCatalogMovies: (...args: unknown[]) => apiMock.getCatalogMovies(...args),
  getCategoryMovies: vi.fn(),
  getTaxonomyOptions: vi.fn().mockResolvedValue({
    categories: [{ slug: "hanh-dong", name: "Hành động" }],
    countries: [{ slug: "han-quoc", name: "Hàn Quốc" }],
  }),
}));

vi.mock("../services/phimapi/search", () => ({
  searchMovies: apiMock.searchMovies,
  isLikelyPersonQuery: (keyword: string) => keyword.trim().split(/\s+/).length >= 2,
}));

vi.mock("../services/text", () => ({
  decodeUnicode: (value: string) => value,
  formatEpisodeLabel: (value: string) => value,
}));

describe("CatalogPage android flow", () => {
  beforeEach(() => {
    navigateSpy.mockReset();
    runtimeState.uiProfile = "android-compact";
    window.sessionStorage.clear();
    cacheMock.values.clear();
    cacheMock.readRuntimeCache.mockClear();
    cacheMock.writeRuntimeCache.mockClear();
    apiMock.getCatalogMovies.mockReset();
    apiMock.getCatalogMovies.mockResolvedValue({
      items: [
        {
          slug: "movie-1",
          _id: "1",
          name: "Movie One",
          origin_name: "Movie One",
          poster_url: "poster.jpg",
          current_episode: "Tập 3",
          country: [{ name: "Hàn Quốc", slug: "han-quoc" }],
        },
      ],
      pagination: { totalPages: 3 },
    });
    apiMock.searchMovies.mockReset();
    apiMock.searchMoviePage.mockReset();
  });

  it("restores valid cached movie data without another API request", async () => {
    cacheMock.readRuntimeCache.mockReturnValueOnce({
      movies: [{ slug: "cached-movie", _id: "cached", name: "Cached Movie", poster_url: "cached.jpg" }],
      totalPages: 1,
    });

    render(
      <MemoryRouter initialEntries={["/danh-sach/phim-moi-cap-nhat"]}>
        <Routes>
          <Route path="/danh-sach/:slug" element={<CatalogPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByAltText("Cached Movie")).toBeTruthy();
    expect(screen.queryByAltText("Movie One")).toBeNull();
    expect(apiMock.getCatalogMovies).not.toHaveBeenCalled();
    expect(cacheMock.readRuntimeCache).toHaveBeenCalledWith(
      expect.stringContaining("phimapi_catalog_v1_"),
      expect.any(Number)
    );
  });

  it("reuses an Android keyword search after remounting discovery", async () => {
    apiMock.searchMoviePage.mockResolvedValue({ items: [
      { slug: "cached-hero", _id: "hero", name: "Cached Hero", poster_url: "hero.jpg" },
    ], pagination: { currentPage: 1, totalPages: 3 } });

    const renderCatalog = () => render(
      <MemoryRouter initialEntries={["/danh-sach/phim-moi-cap-nhat?keyword=Hero"]}>
        <Routes>
          <Route path="/danh-sach/:slug" element={<CatalogPage />} />
        </Routes>
      </MemoryRouter>
    );

    const firstRender = renderCatalog();
    expect(await screen.findByText("Cached Hero")).toBeTruthy();
    expect(apiMock.searchMoviePage).toHaveBeenCalledTimes(1);

    firstRender.unmount();
    renderCatalog();

    expect(await screen.findByAltText("Cached Hero")).toBeTruthy();
    expect(apiMock.searchMoviePage).toHaveBeenCalledTimes(1);
    expect(cacheMock.writeRuntimeCache).toHaveBeenCalled();
  });

  it("keeps the Android discovery surface search-first without visible filter tags", async () => {
    render(
      <MemoryRouter initialEntries={["/danh-sach/phim-moi-cap-nhat"]}>
        <Routes>
          <Route path="/danh-sach/:slug" element={<CatalogPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getAllByText("Movie One").length).toBeGreaterThan(0);
    });
    expect(screen.getByRole("searchbox", { name: "Từ khóa tìm kiếm" })).toBeTruthy();
    expect(document.querySelector(".cp-android-discover-search__icon.material-symbols-outlined")).toBeTruthy();
    expect(screen.getByLabelText("Điều khiển lượt duyệt")).toBeTruthy();
    expect(document.querySelector(".cp-android-discovery-poster-grid")).toBeTruthy();
    expect(document.querySelector(".cp-android-discovery-result-list")).toBeNull();
    expect(screen.queryByRole("button", { name: "Lọc" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Loại:/i })).toBeNull();
    expect(screen.queryByRole("button", { name: "Sắp xếp" })).toBeNull();
    expect(screen.queryByText("Phiên khám phá hiện tại")).toBeNull();
    expect(screen.queryByLabelText("Thể loại nổi bật")).toBeNull();
    const browseControl = document.querySelector(".cp-android-browse-control");
    expect(browseControl).toBeTruthy();
    expect(document.querySelectorAll(".cp-android-browse-control")).toHaveLength(1);
    expect(browseControl?.textContent).toContain("Mới cập nhật");
    const searchMode = screen.getByRole("group", { name: "Tìm kiếm theo" });
    expect(searchMode.parentElement?.className).toContain("cp-android-discover-mode");
    expect(within(searchMode).getByRole("button", { name: "Phim" }).getAttribute("aria-pressed")).toBe("true");
    expect(within(searchMode).getByRole("button", { name: "Diễn viên" }).getAttribute("aria-pressed")).toBe("false");
    expect(browseControl?.textContent).toContain("Đã tải tới trang 1 / 3");
    expect(browseControl?.textContent).toContain("1 phim đã tải");
    expect(document.querySelector(".cp-android-browse-pager")).toBeNull();
    expect(screen.getByRole("heading", { name: "Khám Phá Phim Mới" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Preset khám phá" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Phim bộ châu Á/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Cài đặt preset khám phá" }).getAttribute("href")).toBe("/cai-dat?tab=browse&section=catalog-defaults");
    expect(document.querySelector(".cp-catalog-quick-card__artwork")).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Lối duyệt nhanh" })).toBeNull();
    expect(screen.getByRole("button", { name: "Trang tiếp" })).toBeTruthy();
    expect(document.querySelector(".cp-android-bottom-pager")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Bộ lọc" }));
    expect(screen.getByText("Bộ lọc lượt duyệt")).toBeTruthy();
    expect(screen.getByText("Loại phim")).toBeTruthy();
    expect(screen.getByText("Sắp xếp")).toBeTruthy();
    expect(screen.getByText("Năm")).toBeTruthy();
    expect(screen.getByText("Thể loại")).toBeTruthy();
    expect(screen.getByText("Quốc gia")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Xong" }));
    await waitFor(() => {
      expect(screen.queryByText("Bộ lọc lượt duyệt")).toBeNull();
    });
  });

  it("resets Android discovery filters when searching without navigating to SearchPage", async () => {
    apiMock.searchMoviePage.mockResolvedValue({ items: [
      {
        slug: "hero-match",
        _id: "2",
        name: "Hero Match",
        origin_name: "Hero Match",
        poster_url: "poster.jpg",
        year: 2024,
        total_episodes: 16,
        current_episode: "Tập 8",
        category: [{ slug: "hanh-dong", name: "Hành động" }],
        country: [{ slug: "han-quoc", name: "Hàn Quốc" }],
      },
    ], pagination: { currentPage: 1, totalPages: 3 } });

    render(
      <MemoryRouter initialEntries={["/danh-sach/phim-bo?year=2024&category=hanh-dong&country=han-quoc&sort_lang=vietsub"]}>
        <Routes>
          <Route path="/danh-sach/:slug" element={<CatalogPage />} />
          <Route path="/tim-kiem" element={<div>Search route</div>} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getAllByText("Movie One").length).toBeGreaterThan(0);
    });

    fireEvent.change(screen.getByRole("searchbox", { name: "Từ khóa tìm kiếm" }), {
      target: { value: "Hero" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Tìm kiếm" }));

    await waitFor(() => {
      expect(screen.getByText("Hero Match")).toBeTruthy();
    });
    expect(apiMock.searchMoviePage).toHaveBeenCalledWith("Hero", 1, expect.objectContaining({
      year: "", category: "", country: "", language: undefined, sortField: "modified.time", sortType: "desc",
    }));
    expect(navigateSpy).not.toHaveBeenCalledWith(expect.stringContaining("/tim-kiem"));
    expect(window.location.pathname).not.toBe("/tim-kiem");
  });

  it("appends the next Android search page instead of replacing loaded results", async () => {
    apiMock.searchMoviePage
      .mockResolvedValueOnce({ items: [{ slug: "stephen-1", name: "Stephen Chow 1", poster_url: "poster.jpg" }],
        pagination: { currentPage: 1, totalPages: 3 } })
      .mockResolvedValueOnce({ items: [{ slug: "stephen-25", name: "Stephen Chow 25", poster_url: "poster.jpg" }],
        pagination: { currentPage: 2, totalPages: 3 } });

    render(
      <MemoryRouter initialEntries={["/danh-sach/phim-moi-cap-nhat"]}>
        <Routes>
          <Route path="/danh-sach/:slug" element={<CatalogPage />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByRole("searchbox", { name: "Từ khóa tìm kiếm" }), {
      target: { value: "Stephen Chow" },
    });
    expect(apiMock.searchMoviePage).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Tìm kiếm" }));

    expect(await screen.findByText("Stephen Chow 1")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Trang tiếp" }));

    expect(await screen.findByText("Stephen Chow 25")).toBeTruthy();
    expect(screen.getByText("Stephen Chow 1")).toBeTruthy();
    expect(apiMock.searchMoviePage).toHaveBeenLastCalledWith("Stephen Chow", 2, expect.anything());
    expect(apiMock.searchMoviePage).toHaveBeenCalledTimes(2);
    expect(screen.getByLabelText("Điều khiển lượt duyệt").textContent).toContain("Đã tải tới trang 2 / 3");
  });

  it("shows direct season choices on grouped Android series cards and carries them into detail navigation", async () => {
    apiMock.getCatalogMovies.mockResolvedValueOnce({
      items: [
        {
          slug: "show-season-1",
          name: "Show Mùa 1",
          origin_name: "Show",
          poster_url: "s1.jpg",
          tmdb: { id: 900, type: "tv", season: 1 },
        },
        {
          slug: "show-season-2",
          name: "Show Mùa 2",
          origin_name: "Show",
          poster_url: "s2.jpg",
          tmdb: { id: 900, type: "tv", season: 2 },
        },
      ],
      pagination: { currentPage: 1, totalPages: 1 },
    });

    render(
      <MemoryRouter initialEntries={["/danh-sach/phim-moi-cap-nhat"]}>
        <Routes>
          <Route path="/danh-sach/:slug" element={<CatalogPage />} />
          <Route path="/phim/:slug" element={<SeasonStateProbe />} />
        </Routes>
      </MemoryRouter>
    );

    const chooser = await screen.findByRole("navigation", { name: "Chọn mùa Show" });
    expect(within(chooser).getByRole("link", { name: "Mùa 1" }).getAttribute("href")).toBe("/phim/show-season-1");
    const seasonTwo = within(chooser).getByRole("link", { name: "Mùa 2" });
    expect(seasonTwo.getAttribute("href")).toBe("/phim/show-season-2");

    fireEvent.click(seasonTwo);
    expect((await screen.findByLabelText("Series seasons state")).textContent).toBe("show-season-1,show-season-2");
  });

  it("retains exact actor enrichment for explicit actor links", async () => {
    apiMock.searchMovies.mockResolvedValue([
      { slug: "actor-match", name: "Actor Match", actor: ["Tony Leung"], poster_url: "actor.jpg" },
      { slug: "actor-other", name: "Actor Other", actor: ["Someone Else"], poster_url: "other.jpg" },
    ]);
    render(<MemoryRouter initialEntries={["/danh-sach/phim-moi-cap-nhat?keyword=Tony+Leung&actor=Tony+Leung"]}>
      <Routes><Route path="/danh-sach/:slug" element={<CatalogPage />} /></Routes>
    </MemoryRouter>);
    expect(await screen.findByText("Actor Match")).toBeTruthy();
    expect(screen.queryByText("Actor Other")).toBeNull();
    expect(apiMock.searchMovies).toHaveBeenCalledWith("Tony Leung", { mode: "actor" });
    expect(apiMock.searchMoviePage).not.toHaveBeenCalled();
  });

  it("uses the exact actor id carried from Movie Detail", async () => {
    apiMock.searchMovies.mockResolvedValue([
      { slug: "hyun-bin-film", name: "Hyun Bin Film", actor: ["Hyun Bin"], poster_url: "actor.jpg", searchMatchKind: "actor" },
    ]);

    render(
      <MemoryRouter initialEntries={["/danh-sach/phim-moi-cap-nhat?keyword=Hyun+Bin&actor=Hyun+Bin&actor_id=777"]}>
        <Routes>
          <Route path="/danh-sach/:slug" element={<CatalogPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText("Hyun Bin Film")).toBeTruthy();
    expect(apiMock.searchMovies).toHaveBeenCalledWith("Hyun Bin", { mode: "actor", personId: 777 });
    expect(apiMock.searchMoviePage).not.toHaveBeenCalled();
  });

  it("submits an Android search as an actor when the actor switch is selected", async () => {
    apiMock.searchMovies.mockResolvedValue([
      { slug: "tony-leung", name: "In the Mood for Love", actor: ["Tony Leung"], searchMatchKind: "actor" },
    ]);
    render(
      <MemoryRouter initialEntries={["/danh-sach/phim-bo"]}>
        <Routes>
          <Route path="/danh-sach/:slug" element={<><CatalogPage /><LocationProbe /></>} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByRole("button", { name: "Diễn viên" }));
    fireEvent.change(screen.getByRole("searchbox", { name: "Từ khóa tìm kiếm" }), { target: { value: "Tony Leung" } });
    fireEvent.submit(screen.getByRole("searchbox", { name: "Từ khóa tìm kiếm" }).closest("form") as HTMLFormElement);

    await waitFor(() => expect(apiMock.searchMovies).toHaveBeenCalledWith("Tony Leung", { mode: "actor" }));
    expect(screen.getByLabelText("Current location").textContent).toContain("actor=Tony+Leung");
  });

  it("clears an old actor filter when submitting a new title", async () => {
    apiMock.searchMovies.mockResolvedValue([{ slug: "actor-match", name: "Actor Match", actor: ["Tony Leung"] }]);
    apiMock.searchMoviePage.mockResolvedValue({
      items: [{ slug: "hero", name: "Hero", poster_url: "hero.jpg" }],
      pagination: { currentPage: 1, totalPages: 1 },
    });
    render(<MemoryRouter initialEntries={["/danh-sach/phim-moi-cap-nhat?keyword=Tony+Leung&actor=Tony+Leung"]}>
      <LocationProbe />
      <Routes><Route path="/danh-sach/:slug" element={<CatalogPage />} /></Routes>
    </MemoryRouter>);
    expect(await screen.findByText("Actor Match")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Phim" }));
    fireEvent.change(screen.getByRole("searchbox", { name: "Từ khóa tìm kiếm" }), { target: { value: "Hero" } });
    fireEvent.click(screen.getByRole("button", { name: "Tìm kiếm" }));

    expect(await screen.findByText("Hero")).toBeTruthy();
    expect(screen.getByLabelText("Current location").textContent).not.toContain("actor=");
  });

  it("clears Android search and unlocked URL filters permanently", async () => {
    apiMock.searchMoviePage.mockResolvedValue({ items: [
      { slug: "hero", _id: "hero", name: "Hero", poster_url: "poster.jpg" },
    ], pagination: { currentPage: 1, totalPages: 1 } });

    render(
      <MemoryRouter initialEntries={["/danh-sach/phim-bo?year=2024&category=hanh-dong&country=han-quoc&page=2"]}>
        <LocationProbe />
        <Routes>
          <Route path="/danh-sach/:slug" element={<CatalogPage />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByRole("searchbox", { name: "Từ khóa tìm kiếm" }), {
      target: { value: "Hero" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Tìm kiếm" }));
    expect(await screen.findByText("Hero")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Bộ lọc/ }));
    fireEvent.click(screen.getByRole("button", { name: "Xóa lọc" }));

    await waitFor(() => {
      expect((screen.getByRole("searchbox", { name: "Từ khóa tìm kiếm" }) as HTMLInputElement).value).toBe("");
      expect(screen.getByLabelText("Current location").textContent).toBe("/danh-sach/phim-bo?page=1");
    });
    await new Promise((resolve) => window.setTimeout(resolve, 80));
    expect((screen.getByRole("searchbox", { name: "Từ khóa tìm kiếm" }) as HTMLInputElement).value).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "Bộ lọc" }));
    expect((screen.getByLabelText("Lọc theo năm phát hành") as HTMLSelectElement).value).toBe("");
    expect((screen.getByLabelText("Lọc theo thể loại") as HTMLSelectElement).value).toBe("");
    expect((screen.getByLabelText("Lọc theo quốc gia") as HTMLSelectElement).value).toBe("");
  });

  it("falls back to thumb_url when an Android discovery poster fails to load", async () => {
    apiMock.getCatalogMovies.mockResolvedValue({
      items: [
        {
          slug: "broken-poster",
          _id: "4",
          name: "Broken Poster",
          origin_name: "Broken Poster",
          poster_url: "https://cdn.example/broken.jpg",
          thumb_url: "https://cdn.example/thumb.jpg",
          current_episode: "Tập 1",
        },
      ],
      pagination: { totalPages: 1 },
    });

    render(
      <MemoryRouter initialEntries={["/danh-sach/phim-moi-cap-nhat"]}>
        <Routes>
          <Route path="/danh-sach/:slug" element={<CatalogPage />} />
        </Routes>
      </MemoryRouter>
    );

    const image = await screen.findByAltText("Broken Poster") as HTMLImageElement;
    expect(image.src).toBe("https://cdn.example/broken.jpg");

    fireEvent.error(image);

    expect(image.src).toBe("https://cdn.example/thumb.jpg");
  });

  it("falls back to thumb_url when a desktop discovery poster fails to load", async () => {
    runtimeState.uiProfile = "default";
    apiMock.getCatalogMovies.mockResolvedValue({
      items: [
        {
          slug: "desktop-broken-poster",
          _id: "5",
          name: "Desktop Broken Poster",
          origin_name: "Desktop Broken Poster",
          poster_url: "https://cdn.example/desktop-broken.jpg",
          thumb_url: "https://cdn.example/desktop-thumb.jpg",
          current_episode: "Full",
        },
      ],
      pagination: { totalPages: 1 },
    });

    render(
      <MemoryRouter initialEntries={["/danh-sach/phim-moi-cap-nhat"]}>
        <Routes>
          <Route path="/danh-sach/:slug" element={<CatalogPage />} />
        </Routes>
      </MemoryRouter>
    );

    await screen.findByText("Kho phim của lượt duyệt này");
    const image = document.querySelector(".cp-catalog-film__poster") as HTMLImageElement;
    expect(image).toBeTruthy();
    expect(image.src).toBe("https://cdn.example/desktop-broken.jpg");

    fireEvent.error(image);

    expect(image.src).toBe("https://cdn.example/desktop-thumb.jpg");
  });

  it("does not render the Android browse control on desktop", async () => {
    runtimeState.uiProfile = "default";

    render(
      <MemoryRouter initialEntries={["/danh-sach/phim-moi-cap-nhat"]}>
        <Routes>
          <Route path="/danh-sach/:slug" element={<CatalogPage />} />
        </Routes>
      </MemoryRouter>
    );

    await screen.findByText("Kho phim của lượt duyệt này");
    expect(document.querySelector(".cp-android-browse-control")).toBeNull();
  });
});
