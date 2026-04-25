export type PlayerHotkeyAction = "toggle-play" | "seek-backward" | "seek-forward" | "toggle-fullscreen" | null;

export function shouldIgnorePlayerHotkey(target: EventTarget | null): boolean {
  if (!target || typeof target !== "object") return false;
  const candidate = target as {
    tagName?: string;
    isContentEditable?: boolean;
    closest?: (selector: string) => unknown;
  };
  const tagName = candidate.tagName?.toLowerCase();
  if (!tagName) return false;
  if (["input", "select", "textarea", "button"].includes(tagName)) return true;
  if (candidate.isContentEditable) return true;
  return Boolean(candidate.closest?.("[data-ignore-player-hotkeys='true']"));
}

export function getPlayerHotkeyAction(event: Pick<KeyboardEvent, "code" | "key" | "target">): PlayerHotkeyAction {
  if (shouldIgnorePlayerHotkey(event.target)) {
    return null;
  }

  switch (event.code) {
    case "Space":
      return "toggle-play";
    case "ArrowLeft":
      return "seek-backward";
    case "ArrowRight":
      return "seek-forward";
    default:
      break;
  }

  if (event.key.toLowerCase() === "f") {
    return "toggle-fullscreen";
  }

  return null;
}
