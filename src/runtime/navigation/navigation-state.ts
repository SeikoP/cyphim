const STORAGE_KEY = "cp_navigation_entries_v1";

interface NavigationEntry {
  scrollY?: number;
  states?: Record<string, unknown>;
}

type NavigationEntries = Record<string, NavigationEntry>;

function readEntries(): NavigationEntries {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) || "{}") as NavigationEntries;
  } catch {
    return {};
  }
}

function writeEntry(entryKey: string, patch: NavigationEntry): void {
  if (typeof window === "undefined" || !entryKey) return;
  try {
    const entries = readEntries();
    entries[entryKey] = { ...entries[entryKey], ...patch };
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // WebView storage can be unavailable; navigation must continue normally.
  }
}

export function readNavigationEntryState<T>(entryKey: string, namespace: string): T | null {
  return (readEntries()[entryKey]?.states?.[namespace] as T | undefined) ?? null;
}

export function writeNavigationEntryState<T>(entryKey: string, namespace: string, state: T): void {
  const entry = readEntries()[entryKey];
  writeEntry(entryKey, { states: { ...entry?.states, [namespace]: state } });
}

export function readNavigationScroll(entryKey: string): number {
  return readEntries()[entryKey]?.scrollY ?? 0;
}

export function writeNavigationScroll(entryKey: string, scrollY: number): void {
  writeEntry(entryKey, { scrollY: Math.max(0, scrollY) });
}
