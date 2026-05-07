import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getScopedStorageKey, setActiveStorageUserId } from '../runtime/storage/user-scope';
import { safeLocalStorageGet } from '../runtime/storage/local-store';

const SETTINGS_PENDING_KEY = 'cyphim_user_settings_pending_v1';

const {
  mockCloudState,
  upsertSpy,
  eqSpy,
  selectSpy,
  fromSpy,
} = vi.hoisted(() => {
  const state = {
    row: null as Record<string, unknown> | null,
    error: null as { code?: string; message?: string } | null,
  };

  const singleSpy = vi.fn(async () => ({
    data: state.row,
    error: state.error,
  }));
  const eqSpy = vi.fn(() => ({ single: singleSpy }));
  const selectSpy = vi.fn(() => ({ eq: eqSpy }));
  const upsertSpy = vi.fn(async () => ({ error: null }));
  const fromSpy = vi.fn(() => ({
    select: selectSpy,
    upsert: upsertSpy,
  }));

  return {
    mockCloudState: state,
    upsertSpy,
    eqSpy,
    selectSpy,
    fromSpy,
  };
});

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: fromSpy,
  },
}));

vi.mock('./cloud', () => ({
  withRetry: async <T>(task: () => Promise<T>) => task(),
}));

import {
  DEFAULT_USER_SETTINGS,
  setLocalUserSettings,
  subscribeToUserSettingsSync,
  syncUserSettings,
} from './user-settings';

describe('User Settings Service - Sync', () => {
  beforeEach(() => {
    localStorage.clear();
    setActiveStorageUserId('user-1');
    mockCloudState.row = null;
    mockCloudState.error = null;
    upsertSpy.mockClear();
    fromSpy.mockClear();
    selectSpy.mockClear();
    eqSpy.mockClear();
  });

  it('does not upsert when local and cloud settings are equivalent', async () => {
    const syncedAt = '2026-04-27T01:00:00.000Z';
    const snapshot = {
      ...DEFAULT_USER_SETTINGS,
      app_tone: 'gold' as const,
      updated_at: syncedAt,
    };

    setLocalUserSettings(snapshot);
    mockCloudState.row = {
      user_id: 'user-1',
      ...snapshot,
    };

    const result = await syncUserSettings('user-1');

    expect(result?.didWriteCloud).toBe(false);
    expect(upsertSpy).not.toHaveBeenCalled();
    expect(result?.settings).toEqual(snapshot);
  });

  it('flushes pending local settings before hydrating from cloud', async () => {
    setLocalUserSettings({
      ...DEFAULT_USER_SETTINGS,
      language: 'en',
      app_tone: 'ocean',
      updated_at: '2026-04-27T02:00:00.000Z',
    });
    localStorage.setItem(
      getScopedStorageKey(SETTINGS_PENDING_KEY),
      JSON.stringify({
        ...DEFAULT_USER_SETTINGS,
        language: 'en',
        app_tone: 'ocean',
        updated_at: '2026-04-27T02:00:00.000Z',
      })
    );

    const result = await syncUserSettings('user-1');

    expect(result?.source).toBe('local');
    expect(result?.settings.language).toBe('en');
    expect(result?.settings.app_tone).toBe('ocean');
    expect(result?.didWriteCloud).toBe(true);
    expect(upsertSpy).toHaveBeenCalledTimes(1);
    expect(safeLocalStorageGet(getScopedStorageKey(SETTINGS_PENDING_KEY), null)).toBeNull();
  });

  it('drops stale pending local settings when cloud is newer', async () => {
    setLocalUserSettings({
      ...DEFAULT_USER_SETTINGS,
      language: 'en',
      app_tone: 'ocean',
      updated_at: '2026-04-27T02:00:00.000Z',
    });
    localStorage.setItem(
      getScopedStorageKey(SETTINGS_PENDING_KEY),
      JSON.stringify({
        ...DEFAULT_USER_SETTINGS,
        language: 'en',
        app_tone: 'ocean',
        updated_at: '2026-04-27T02:00:00.000Z',
      })
    );
    mockCloudState.row = {
      user_id: 'user-1',
      ...DEFAULT_USER_SETTINGS,
      language: 'ja',
      app_tone: 'jade',
      updated_at: '2026-04-27T03:00:00.000Z',
    };

    const result = await syncUserSettings('user-1');

    expect(result?.source).toBe('cloud');
    expect(result?.settings.language).toBe('ja');
    expect(result?.didWriteCloud).toBe(false);
    expect(upsertSpy).not.toHaveBeenCalled();
    expect(safeLocalStorageGet(getScopedStorageKey(SETTINGS_PENDING_KEY), null)).toBeNull();
  });

  it('prefers newer cloud settings and emits a refresh event for the active user', async () => {
    setLocalUserSettings({
      ...DEFAULT_USER_SETTINGS,
      language: 'vi',
      app_tone: 'ember',
      updated_at: '2026-04-27T01:00:00.000Z',
    });
    mockCloudState.row = {
      user_id: 'user-1',
      ...DEFAULT_USER_SETTINGS,
      language: 'ja',
      app_tone: 'jade',
      updated_at: '2026-04-27T03:00:00.000Z',
    };

    const syncEvent = new Promise<Awaited<ReturnType<typeof syncUserSettings>>>((resolve) => {
      const unsubscribe = subscribeToUserSettingsSync((detail) => {
        unsubscribe();
        resolve(detail);
      });
    });

    const result = await syncUserSettings('user-1');
    const emitted = await syncEvent;

    expect(result?.didWriteCloud).toBe(false);
    expect(upsertSpy).not.toHaveBeenCalled();
    expect(result?.settings.language).toBe('ja');
    expect(emitted?.settings.app_tone).toBe('jade');
    expect(emitted?.userId).toBe('user-1');
  });
});
