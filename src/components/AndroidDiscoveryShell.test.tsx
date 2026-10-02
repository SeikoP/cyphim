// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import type { FormEvent } from "react";
import { describe, expect, it, vi } from "vitest";
import { AndroidDiscoveryShell } from "./AndroidDiscoveryShell";

describe("AndroidDiscoveryShell", () => {
  it("uses Android search primitives and preserves submit behavior", () => {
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

    expect(input.className).toContain("cp-android-search-field");
    expect(submit.className).toContain("cp-android-pill");
    expect(submit.className).toContain("cp-android-pill--primary");

    fireEvent.change(input, { target: { value: "one piece" } });
    expect(onSearchChange).toHaveBeenCalledWith("one piece");

    fireEvent.submit(input.closest("form") as HTMLFormElement);
    expect(onSearchSubmit).toHaveBeenCalledOnce();
  });
});
