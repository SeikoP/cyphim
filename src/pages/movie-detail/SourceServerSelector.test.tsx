// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { PlayerServer } from "../../domain/media/playback-sources";
import { SourceServerSelector } from "./SourceServerSelector";

const servers: PlayerServer[] = [
  { name: "Tự động · Ưu tiên nguồn tốt nhất", items: [] },
  { name: "PhimAPI · Vietsub", items: [] },
  { name: "PhimAPI · Thuyết Minh", items: [] },
  { name: "Nguồn phụ · Vietsub", items: [] },
];

describe("SourceServerSelector", () => {
  it("renders one provider group without the automatic source", () => {
    render(
      <SourceServerSelector
        servers={servers}
        selectedServerName="PhimAPI · Vietsub"
        onSelectServer={() => undefined}
      />,
    );

    expect(screen.queryByText(/Tự động/)).toBeNull();
    expect(screen.getByText("PhimAPI")).toBeTruthy();
    expect(screen.getByText("Nguồn phụ · Vietsub")).toBeTruthy();
  });

  it("selects the exact dubbed server from the segmented switch", () => {
    const onSelectServer = vi.fn();
    render(
      <SourceServerSelector
        servers={servers}
        selectedServerName="PhimAPI · Vietsub"
        onSelectServer={onSelectServer}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "PhimAPI · Thuyết Minh" }));
    expect(onSelectServer).toHaveBeenCalledWith("PhimAPI · Thuyết Minh");
  });

  it("allows selecting a provider with one source mode", () => {
    const onSelectServer = vi.fn();
    render(
      <SourceServerSelector
        servers={servers}
        selectedServerName="PhimAPI · Vietsub"
        onSelectServer={onSelectServer}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Nguồn phụ · Vietsub" }));
    expect(onSelectServer).toHaveBeenCalledWith("Nguồn phụ · Vietsub");
  });
});
