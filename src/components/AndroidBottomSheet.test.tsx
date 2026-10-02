// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AndroidBottomSheet } from "./AndroidBottomSheet";

describe("AndroidBottomSheet", () => {
  it("moves focus inside, closes on Escape, and restores trigger focus", () => {
    const onClose = vi.fn();
    const trigger = document.createElement("button");
    trigger.textContent = "Open";
    document.body.appendChild(trigger);
    trigger.focus();

    const { unmount } = render(
      <AndroidBottomSheet title="Bộ lọc" ariaLabel="Bộ lọc phim" onClose={onClose}>
        <button type="button">Áp dụng</button>
      </AndroidBottomSheet>
    );

    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Đóng Bộ lọc phim" }));
    fireEvent.keyDown(screen.getByRole("dialog", { name: "Bộ lọc phim" }), { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();

    unmount();
    expect(document.activeElement).toBe(trigger);
    trigger.remove();
  });

  it("closes when the backdrop is tapped but not when dialog content is tapped", () => {
    const onClose = vi.fn();
    const { container } = render(
      <AndroidBottomSheet title="Bộ lọc" ariaLabel="Bộ lọc phim" onClose={onClose}>
        <button type="button">Áp dụng</button>
      </AndroidBottomSheet>
    );

    fireEvent.click(screen.getByRole("button", { name: "Áp dụng" }));
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(container.querySelector(".cp-android-sheet-backdrop") as HTMLElement);
    expect(onClose).toHaveBeenCalledOnce();
  });
});
