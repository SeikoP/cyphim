import { describe, expect, it } from "vitest";
import { getPlayerHotkeyAction, shouldIgnorePlayerHotkey } from "./player-hotkeys";

describe("player hotkeys", () => {
  it("maps supported keys to player actions", () => {
    expect(getPlayerHotkeyAction({ code: "Space", key: " ", target: null })).toBe("toggle-play");
    expect(getPlayerHotkeyAction({ code: "ArrowLeft", key: "ArrowLeft", target: null })).toBe("seek-backward");
    expect(getPlayerHotkeyAction({ code: "ArrowRight", key: "ArrowRight", target: null })).toBe("seek-forward");
    expect(getPlayerHotkeyAction({ code: "KeyF", key: "f", target: null })).toBe("toggle-fullscreen");
  });

  it("ignores editable targets", () => {
    const input = { tagName: "INPUT" } as unknown as EventTarget;
    expect(shouldIgnorePlayerHotkey(input)).toBe(true);
    expect(getPlayerHotkeyAction({ code: "Space", key: " ", target: input })).toBeNull();
  });

  it("still handles hotkeys when a button has focus", () => {
    const button = { tagName: "BUTTON" } as unknown as EventTarget;
    expect(shouldIgnorePlayerHotkey(button)).toBe(false);
    expect(getPlayerHotkeyAction({ code: "ArrowLeft", key: "ArrowLeft", target: button })).toBe("seek-backward");
  });

  it("ignores elements explicitly opted out", () => {
    const child = {
      tagName: "SPAN",
      closest: (selector: string) => (selector === "[data-ignore-player-hotkeys='true']" ? { tagName: "DIV" } : null),
    } as unknown as EventTarget;

    expect(shouldIgnorePlayerHotkey(child)).toBe(true);
  });
});
