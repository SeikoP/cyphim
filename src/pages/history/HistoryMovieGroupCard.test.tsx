// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ContinueWatchingItem } from "../../services/library";
import { HistoryMovieGroupCard } from "./HistoryMovieGroupCard";

vi.mock("../../services/api", () => ({
  decodeUnicode: (value: string) => value,
}));

const latestItem: ContinueWatchingItem = {
  movieSlug: "phim-thu-nghiem",
  movieName: "Phim thử nghiệm",
  posterUrl: "poster.jpg",
  episodeName: "02",
  currentTime: 300,
  resumeTime: 300,
  duration: 1200,
  progressSource: "native",
  updatedAt: 2_000,
};

const olderItem: ContinueWatchingItem = {
  ...latestItem,
  episodeName: "01",
  currentTime: 1200,
  updatedAt: 1_000,
};

function renderCard(overrides: { isAndroidCompact?: boolean; completed?: boolean; onRemoveMovie?: () => void; onToggleExpanded?: () => void } = {}) {
  const currentItem = overrides.completed ? { ...latestItem, currentTime: latestItem.duration } : latestItem;
  return render(
    <MemoryRouter>
      <HistoryMovieGroupCard
        group={{
          movieSlug: latestItem.movieSlug,
          movieName: latestItem.movieName,
          posterUrl: latestItem.posterUrl,
          latestUpdatedAt: latestItem.updatedAt,
          latestEpisode: currentItem,
          items: [currentItem, olderItem],
        }}
        index={0}
        isAndroidCompact={overrides.isAndroidCompact ?? true}
        isExpanded={false}
        visibleHistoryCount={6}
        batchSize={6}
        hasNewEpisode={false}
        onToggleExpanded={overrides.onToggleExpanded ?? vi.fn()}
        onRemoveHistory={vi.fn()}
        onRemoveMovie={overrides.onRemoveMovie ?? vi.fn()}
        onShowMore={vi.fn()}
        onCollapse={vi.fn()}
      />
    </MemoryRouter>
  );
}

describe("HistoryMovieGroupCard Android layout", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows only the compact Android summary and three primary actions", () => {
    const onToggleExpanded = vi.fn();
    renderCard({ onToggleExpanded });

    expect(screen.getByRole("img", { name: "Phim thử nghiệm" })).toBeTruthy();
    expect(screen.getByText("Phim thử nghiệm")).toBeTruthy();
    expect(screen.getAllByText("Tập 02")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Xem tiếp" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Chi tiết" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Xóa" })).toBeTruthy();
    expect(screen.getByText("Dừng ở 5:00")).toBeTruthy();
    expect(screen.getByText("25%")).toBeTruthy();
    expect(screen.getByText("20:00")).toBeTruthy();
    expect(screen.queryByText(/Cập nhật/)).toBeNull();
    expect(screen.queryByText("Android native")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Chi tiết" }));
    expect(onToggleExpanded).toHaveBeenCalledTimes(1);
  });

  it("opens the movie detail from the Android card surface", () => {
    renderCard();

    expect(screen.getByRole("link", { name: "Mở chi tiết phim Phim thử nghiệm" }).getAttribute("href"))
      .toBe("/phim/phim-thu-nghiem");
  });

  it("requires confirmation before deleting an Android movie history", () => {
    const onRemoveMovie = vi.fn();
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    renderCard({ onRemoveMovie });

    fireEvent.click(screen.getByRole("button", { name: "Xóa" }));
    expect(onRemoveMovie).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Xóa" }));
    expect(confirm).toHaveBeenCalledWith("Xóa toàn bộ lịch sử xem của phim này?");
    expect(onRemoveMovie).toHaveBeenCalledTimes(1);
  });

  it("keeps the Android primary action labeled Xem tiếp for completed progress", () => {
    renderCard({ completed: true });

    expect(screen.getByRole("link", { name: "Xem tiếp" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Xem lại" })).toBeNull();
  });

  it("uses a compact button cluster only inside Android history cards", () => {
    const css = readFileSync(join(process.cwd(), "src/index.css"), "utf8");

    expect(css).toContain(".cp-history-movie-card__android-actions .cp-btn");
    expect(css).toContain("min-height: 2.25rem");
  });

  it("keeps the desktop card actions and metadata unchanged", () => {
    renderCard({ isAndroidCompact: false });

    expect(screen.queryByRole("link", { name: "Mở chi tiết phim Phim thử nghiệm" })).toBeNull();
    expect(screen.getByRole("link", { name: "Mở trang chi tiết phim" }).textContent).toBe("Tập");
    expect(screen.getByText(/Cập nhật/)).toBeTruthy();
    expect(screen.getByText("Android native")).toBeTruthy();
  });
});
