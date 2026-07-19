// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AndroidSegmentedControl } from "./AndroidSegmentedControl";

describe("AndroidSegmentedControl", () => {
  it("renders one-line exclusive choices and emits the selected value", () => {
    const onChange = vi.fn();
    render(
      <AndroidSegmentedControl
        label="Kiểu nguồn"
        value="vietsub"
        options={[
          { value: "vietsub", label: "Vietsub" },
          { value: "thuyet-minh", label: "Thuyết minh" },
        ]}
        onChange={onChange}
      />
    );

    const group = screen.getByRole("group", { name: "Kiểu nguồn" });
    expect(group.className).toContain("cp-android-horizontal-controls");
    expect(screen.getByRole("button", { name: "Vietsub" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Thuyết minh" }));
    expect(onChange).toHaveBeenCalledWith("thuyet-minh");
  });
});
