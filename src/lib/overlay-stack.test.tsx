// @vitest-environment jsdom

import { useLayoutEffect, useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAndroidBackHandler } from "./android-navigation";
import { useOverlayLayer } from "../contexts/use-overlay-layer";
import { closeTopOverlay } from "./overlay-stack";

function Panel({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  useOverlayLayer(open, () => setOpen(false));
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Mở {name}</button>
      {open && <div role="dialog" aria-label={name} />}
    </>
  );
}

function BackTarget({ onBack }: { onBack: () => boolean }) {
  useAndroidBackHandler(true, onBack);
  return null;
}

describe("overlay stack", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("closes the open panel when another one opens", () => {
    render(<><Panel name="Trailer" /><Panel name="Thông báo" /></>);

    fireEvent.click(screen.getByText("Mở Trailer"));
    fireEvent.click(screen.getByText("Mở Thông báo"));

    expect(screen.queryByRole("dialog", { name: "Trailer" })).toBeNull();
    expect(screen.getByRole("dialog", { name: "Thông báo" })).toBeTruthy();
  });

  it("uses Escape for the open panel before any screen shortcut", () => {
    const screenShortcut = vi.fn();
    window.addEventListener("keydown", screenShortcut);
    render(<Panel name="Trailer" />);
    fireEvent.click(screen.getByText("Mở Trailer"));

    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screenShortcut).not.toHaveBeenCalled();

    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screenShortcut).toHaveBeenCalledTimes(1);
    window.removeEventListener("keydown", screenShortcut);
  });

  it("lets Android back close the open panel before leaving the screen", () => {
    const onBack = vi.fn(() => true);
    render(<><BackTarget onBack={onBack} /><Panel name="Thông báo" /></>);
    fireEvent.click(screen.getByText("Mở Thông báo"));

    expect(window.__CP_HANDLE_ANDROID_BACK__?.()).toBe(true);
    expect(onBack).not.toHaveBeenCalled();
  });

  it("forgets a panel that unmounts while open", () => {
    const { unmount } = render(<Panel name="Trailer" />);
    fireEvent.click(screen.getByText("Mở Trailer"));
    unmount();
    expect(closeTopOverlay()).toBe(false);
  });

  it("is already closable when the panel first appears", () => {
    const close = vi.fn();
    function OpenSheet() {
      useOverlayLayer(true, close);
      return null;
    }
    function Screen() {
      // Chạy trước mọi effect thụ động, như một lần bấm back rất nhanh.
      useLayoutEffect(() => {
        closeTopOverlay();
      }, []);
      return <OpenSheet />;
    }

    render(<Screen />);
    expect(close).toHaveBeenCalledWith("dismiss");
  });
});
