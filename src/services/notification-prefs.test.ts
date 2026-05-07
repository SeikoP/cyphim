// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";
import { getScopedStorageKey, setActiveStorageUserId } from "../runtime/storage/user-scope";
import { safeLocalStorageGet } from "../runtime/storage/local-store";

const PREFS_STORAGE_KEY = "cyphim_notification_prefs_v1";
const PREFS_PENDING_KEY = "cyphim_notification_prefs_pending_v1";

const {
  authGetUserSpy,
  selectSingleSpy,
  upsertSpy,
  state,
} = vi.hoisted(() => {
  const state = {
    cloudPrefs: null as Record<string, unknown> | null,
  };

  const authGetUserSpy = vi.fn(async () => ({ data: { user: { id: "user-1" } } }));
  const selectSingleSpy = vi.fn(async () => ({ data: state.cloudPrefs, error: state.cloudPrefs ? null : { code: "PGRST116" } }));
  const upsertSpy = vi.fn(async () => ({ error: null }));

  return {
    authGetUserSpy,
    selectSingleSpy,
    upsertSpy,
    state,
  };
});

vi.mock("../lib/supabase", () => ({
  supabase: {
    auth: {
      getUser: authGetUserSpy,
    },
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          single: selectSingleSpy,
        })),
      })),
      upsert: upsertSpy,
    })),
  },
}));

import {
  DEFAULT_NOTIFICATION_PREFS,
  getLocalNotificationPrefs,
  syncNotificationPrefsWithCloud,
} from "./notification-prefs";

function writeLocalPrefs(value: Record<string, unknown>) {
  localStorage.setItem(getScopedStorageKey(PREFS_STORAGE_KEY), JSON.stringify(value));
}

describe("notification prefs sync", () => {
  beforeEach(() => {
    localStorage.clear();
    setActiveStorageUserId("user-1");
    state.cloudPrefs = null;
    authGetUserSpy.mockClear();
    selectSingleSpy.mockClear();
    upsertSpy.mockClear();
  });

  it("flushes pending local prefs before hydrating from cloud", async () => {
    writeLocalPrefs({
      ...DEFAULT_NOTIFICATION_PREFS,
      push_enabled: false,
      updated_at: "2026-04-28T10:00:00.000Z",
    });
    localStorage.setItem(
      getScopedStorageKey(PREFS_PENDING_KEY),
      JSON.stringify({
        ...DEFAULT_NOTIFICATION_PREFS,
        push_enabled: false,
        updated_at: "2026-04-28T10:00:00.000Z",
      }),
    );
    state.cloudPrefs = {
      user_id: "user-1",
      ...DEFAULT_NOTIFICATION_PREFS,
      push_enabled: true,
      updated_at: "2026-04-28T09:00:00.000Z",
    };

    await syncNotificationPrefsWithCloud();

    expect(getLocalNotificationPrefs().push_enabled).toBe(false);
    expect(upsertSpy).toHaveBeenCalledTimes(1);
    expect(safeLocalStorageGet(getScopedStorageKey(PREFS_PENDING_KEY), null)).toBeNull();
  });

  it("drops stale pending local prefs when cloud is newer", async () => {
    writeLocalPrefs({
      ...DEFAULT_NOTIFICATION_PREFS,
      push_enabled: false,
      updated_at: "2026-04-28T10:00:00.000Z",
    });
    localStorage.setItem(
      getScopedStorageKey(PREFS_PENDING_KEY),
      JSON.stringify({
        ...DEFAULT_NOTIFICATION_PREFS,
        push_enabled: false,
        updated_at: "2026-04-28T10:00:00.000Z",
      }),
    );
    state.cloudPrefs = {
      user_id: "user-1",
      ...DEFAULT_NOTIFICATION_PREFS,
      push_enabled: true,
      updated_at: "2026-04-28T10:30:00.000Z",
    };

    await syncNotificationPrefsWithCloud();

    expect(getLocalNotificationPrefs().push_enabled).toBe(true);
    expect(upsertSpy).not.toHaveBeenCalled();
    expect(safeLocalStorageGet(getScopedStorageKey(PREFS_PENDING_KEY), null)).toBeNull();
  });

  it("hydrates newer cloud prefs into local state", async () => {
    writeLocalPrefs({
      ...DEFAULT_NOTIFICATION_PREFS,
      email_digest: false,
      updated_at: "2026-04-28T09:00:00.000Z",
    });
    state.cloudPrefs = {
      user_id: "user-1",
      ...DEFAULT_NOTIFICATION_PREFS,
      email_digest: true,
      updated_at: "2026-04-28T10:30:00.000Z",
    };

    await syncNotificationPrefsWithCloud();

    expect(getLocalNotificationPrefs().email_digest).toBe(true);
    expect(upsertSpy).not.toHaveBeenCalled();
  });

  it("does not re-upsert equivalent snapshots", async () => {
    writeLocalPrefs({
      ...DEFAULT_NOTIFICATION_PREFS,
      trending_picks: false,
      updated_at: "2026-04-28T10:00:00.000Z",
    });
    state.cloudPrefs = {
      user_id: "user-1",
      ...DEFAULT_NOTIFICATION_PREFS,
      trending_picks: false,
      updated_at: "2026-04-28T10:00:00.000Z",
    };

    await syncNotificationPrefsWithCloud();

    expect(getLocalNotificationPrefs().trending_picks).toBe(false);
    expect(upsertSpy).not.toHaveBeenCalled();
  });
});
