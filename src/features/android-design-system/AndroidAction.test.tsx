// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { AndroidPillButton, AndroidPillLink } from "./AndroidAction";

describe("Android actions", () => {
  it("renders a one-line variant and forwards button behavior", () => {
    const onClick = vi.fn();
    render(
      <AndroidPillButton variant="primary" onClick={onClick}>
        Xem ngay
      </AndroidPillButton>
    );

    const button = screen.getByRole("button", { name: "Xem ngay" });
    expect(button.className).toContain("cp-android-pill");
    expect(button.className).toContain("cp-android-pill--primary");
    expect(button.querySelector(".cp-android-control-label")).not.toBeNull();
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("keeps loading actions disabled without changing their width contract", () => {
    render(<AndroidPillButton loading>Đồng bộ</AndroidPillButton>);

    const button = screen.getByRole("button", { name: "Đang xử lý" });
    expect(button.hasAttribute("disabled")).toBe(true);
    expect(button.getAttribute("aria-busy")).toBe("true");
  });

  it("renders router links with the same pill contract", () => {
    render(
      <MemoryRouter>
        <AndroidPillLink to="/tim-kiem" variant="ghost">
          Tìm phim
        </AndroidPillLink>
      </MemoryRouter>
    );

    const link = screen.getByRole("link", { name: "Tìm phim" });
    expect(link.getAttribute("href")).toBe("/tim-kiem");
    expect(link.className).toContain("cp-android-pill--ghost");
  });
});
