// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import type { FormEvent } from "react";
import { describe, expect, it, vi } from "vitest";
import { AndroidDiscoveryShell } from "./AndroidDiscoveryShell";

describe("AndroidDiscoveryShell", () => {
  it("uses the compact discovery search controls and preserves submit behavior", () => {
    const onSearchChange = vi.fn();
    const onSearchSubmit = vi.fn((event: FormEvent<HTMLFormElement>) => event.preventDefault());

    render(
      <AndroidDiscoveryShell
        title="Khám phá phim"
        searchValue="one"
        onSearchChange={onSearchChange}
        onSearchSubmit={onSearchSubmit}
      />
    );

    const input = screen.getByRole("searchbox", { name: "Từ khóa tìm kiếm" });
    const submit = screen.getByRole("button", { name: "Tìm kiếm" });

    expect(input.className).toContain("cp-input");
    expect(input.className).toContain("cp-android-discover-search__input");
    expect(submit.className).toContain("cp-android-discover-search__submit");

    fireEvent.change(input, { target: { value: "one piece" } });
    expect(onSearchChange).toHaveBeenCalledWith("one piece");

    fireEvent.submit(input.closest("form") as HTMLFormElement);
    expect(onSearchSubmit).toHaveBeenCalledOnce();
  });
});
