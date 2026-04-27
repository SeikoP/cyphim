// @vitest-environment jsdom

import { act, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setActiveStorageUserId, getScopedStorageKey } from '../runtime/storage/user-scope';
import { DEFAULT_USER_SETTINGS, USER_SETTINGS_SYNCED_EVENT, type UserSettingsSyncResult } from '../services/user-settings';
import { SettingsProvider, useSettings } from './SettingsContext';

const SETTINGS_STORAGE_KEY = 'cyphim_user_settings_v1';

const authState = {
  user: null as { id: string } | null,
};

vi.mock('./AuthContext', () => ({
  useAuth: () => authState,
}));

function SettingsProbe() {
  const { settings, loading } = useSettings();

  return (
    <div>
      <span data-testid="loading">{loading ? 'true' : 'false'}</span>
      <span data-testid="language">{settings.language}</span>
      <span data-testid="tone">{settings.app_tone}</span>
    </div>
  );
}

function writeScopedSettings(userId: string | null, settings: typeof DEFAULT_USER_SETTINGS) {
  setActiveStorageUserId(userId);
  localStorage.setItem(getScopedStorageKey(SETTINGS_STORAGE_KEY), JSON.stringify(settings));
}

describe('SettingsContext sync hydration', () => {
  beforeEach(() => {
    localStorage.clear();
    setActiveStorageUserId(null);
    authState.user = null;
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('data-tone');
  });

  it('rehydrates settings when the auth user scope changes', async () => {
    writeScopedSettings(null, {
      ...DEFAULT_USER_SETTINGS,
      language: 'vi',
      app_tone: 'ember',
    });
    writeScopedSettings('user-1', {
      ...DEFAULT_USER_SETTINGS,
      language: 'en',
      app_tone: 'ocean',
    });

    setActiveStorageUserId(null);
    const view = render(
      <SettingsProvider>
        <SettingsProbe />
      </SettingsProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading').textContent).toBe('false');
      expect(screen.getByTestId('language').textContent).toBe('vi');
      expect(screen.getByTestId('tone').textContent).toBe('ember');
    });

    authState.user = { id: 'user-1' };
    setActiveStorageUserId('user-1');
    view.rerender(
      <SettingsProvider>
        <SettingsProbe />
      </SettingsProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('language').textContent).toBe('en');
      expect(screen.getByTestId('tone').textContent).toBe('ocean');
    });

    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(document.documentElement.getAttribute('data-tone')).toBe('ocean');
  });

  it('applies synced settings events for the active user without reloading the app', async () => {
    authState.user = { id: 'user-1' };
    writeScopedSettings('user-1', {
      ...DEFAULT_USER_SETTINGS,
      language: 'vi',
      app_tone: 'ember',
    });

    render(
      <SettingsProvider>
        <SettingsProbe />
      </SettingsProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('tone').textContent).toBe('ember');
    });

    const syncedSettings = {
      ...DEFAULT_USER_SETTINGS,
      language: 'ja',
      app_tone: 'jade' as const,
      updated_at: '2026-04-27T03:00:00.000Z',
    };

    act(() => {
      window.dispatchEvent(new CustomEvent<UserSettingsSyncResult>(USER_SETTINGS_SYNCED_EVENT, {
        detail: {
          userId: 'user-1',
          settings: syncedSettings,
          source: 'cloud',
          localUpdatedAt: '2026-04-27T01:00:00.000Z',
          cloudUpdatedAt: syncedSettings.updated_at ?? null,
          didUpdateLocal: true,
          didWriteCloud: false,
        },
      }));
    });

    await waitFor(() => {
      expect(screen.getByTestId('language').textContent).toBe('ja');
      expect(screen.getByTestId('tone').textContent).toBe('jade');
    });

    expect(document.documentElement.getAttribute('data-tone')).toBe('jade');
  });
});
