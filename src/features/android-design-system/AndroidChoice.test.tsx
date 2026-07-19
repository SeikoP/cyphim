// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AndroidBadge, AndroidChip } from "./AndroidChoice";

describe("Android compact choices", () => {
  it("exposes selected state and forwards chip presses", () => {
    const onClick = vi.fn();
    render(
      <AndroidChip pressed onClick={onClick}>
        Vietsub
      </AndroidChip>
    );

    const chip = screen.getByRole("button", { name: "Vietsub" });
    expect(chip.getAttribute("aria-pressed")).toBe("true");
    expect(chip.className).toContain("cp-android-chip");
    fireEvent.click(chip);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("renders badges as non-interactive one-line metadata", () => {
    render(<AndroidBadge>5 tập</AndroidBadge>);

    const badge = screen.getByText("5 tập");
    expect(badge.tagName).toBe("SPAN");
    expect(badge.className).toContain("cp-android-badge");
    expect(screen.queryByRole("button", { name: "5 tập" })).toBeNull();
  });
});
