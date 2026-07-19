// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AndroidSearchField } from "./AndroidSearchField";

describe("AndroidSearchField", () => {
  it("forwards native input behavior with the compact search contract", () => {
    const onChange = vi.fn();
    render(
      <AndroidSearchField
        value="one"
        onChange={onChange}
        aria-label="Từ khóa tìm kiếm"
        placeholder="Tên phim..."
      />
    );

    const input = screen.getByRole("searchbox", { name: "Từ khóa tìm kiếm" });
    expect(input.className).toContain("cp-android-search-field");
    expect(input.getAttribute("placeholder")).toBe("Tên phim...");
    fireEvent.change(input, { target: { value: "one piece" } });
    expect(onChange).toHaveBeenCalledOnce();
  });
});
