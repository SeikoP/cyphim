// @vitest-environment jsdom

import { MemoryRouter } from "react-router-dom";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PersonalScheduleSection } from "./PersonalScheduleSection";

describe("PersonalScheduleSection", () => {
  it("keeps the personal schedule visible when followed titles have no upcoming episode", () => {
    render(
      <MemoryRouter>
        <PersonalScheduleSection entries={[]} loading={false} error="" />
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: "Lịch chiếu của bạn" })).toBeTruthy();
    expect(screen.queryByText(/Ngày phát sóng dự kiến/)).toBeNull();
    expect(screen.getByText("Chưa có tập sắp phát trong phim bạn đang theo dõi.")).toBeTruthy();
  });

  it("shows the next episode date for a personal TV series", () => {
    // Component tính "hôm nay" theo giờ Việt Nam, test dùng cùng múi giờ để không phụ thuộc giờ máy.
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });
    render(
      <MemoryRouter>
        <PersonalScheduleSection
          entries={[{
            id: 296206,
            movieSlug: "agent-kim",
            title: "Agent Kim Reactivated",
            posterUrl: "",
            nextEpisode: { seasonNumber: 1, episodeNumber: 7, airDate: today },
          }]}
          loading={false}
          error=""
        />
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: "Lịch chiếu của bạn" })).toBeTruthy();
    expect(screen.getByText("Agent Kim Reactivated")).toBeTruthy();
    expect(screen.getByText("Tập 7 · Hôm nay")).toBeTruthy();
  });
});
