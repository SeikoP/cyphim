// @vitest-environment jsdom

import { MemoryRouter, Route, Routes } from "react-router-dom";
import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { KeywordPage } from "./KeywordPage";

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
      uiProfile: "android-compact",
      device: "android",
    },
  }),
}));

vi.mock("../services/personalization", () => ({
  buildCatalogBrowseHref: () => "/danh-sach/phim-moi-cap-nhat",
}));

vi.mock("../services/api", () => ({
  decodeUnicode: (value: string) => value,
  getPosterUrl: () => "poster.jpg",
  getTaxonomyOptions: vi.fn().mockResolvedValue({
    categories: [],
    countries: [],
  }),
  searchMovies: vi.fn().mockResolvedValue([]),
}));

vi.mock("../services/phimapi/search", () => ({
  searchMovies: vi.fn().mockResolvedValue([]),
  isLikelyPersonQuery: (keyword: string) => keyword.trim().split(/\s+/).length >= 2,
}));

vi.mock("../services/text", () => ({
  decodeUnicode: (value: string) => value,
  formatEpisodeLabel: (value: string) => value,
}));

describe("KeywordPage android flow", () => {
  it("redirects keyword entries into the Android discovery route", async () => {
    render(
      <MemoryRouter initialEntries={["/tu-khoa/one-piece"]}>
        <Routes>
          <Route path="/tu-khoa/:keyword" element={<KeywordPage />} />
          <Route path="/danh-sach/:slug" element={<div>Android discovery route</div>} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Android discovery route")).toBeTruthy();
    });
  });
});
