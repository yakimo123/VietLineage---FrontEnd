import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  defaultNotificationPreferences,
  defaultPrivacyPreferences,
  readNotificationPreferences,
  readPrivacyPreferences,
  saveNotificationPreferences,
  savePrivacyPreferences,
} from './preferences-storage';

const prefix = 'vietlineage.demo.v1.';
let storage: Map<string, string>;
let setItem: ReturnType<typeof vi.fn>;
beforeEach(() => {
  storage = new Map();
  setItem = vi.fn((key: string, value: string) => storage.set(key, value));
  vi.stubGlobal('localStorage', { getItem: (key: string) => storage.get(key) ?? null, setItem });
});
afterEach(() => vi.unstubAllGlobals());

describe('one account-scoped source for overlapping privacy/notification choices', () => {
  it('reads defaults without writing or modifying the shared defaults object', () => {
    expect(readPrivacyPreferences('a')).toEqual(defaultPrivacyPreferences);
    expect(readNotificationPreferences('a')).toEqual(defaultNotificationPreferences);
    expect(setItem).not.toHaveBeenCalled();
  });
  it('updates both screens with one privacy write and preserves unrelated notification choices', () => {
    saveNotificationPreferences('a', {
      ...defaultNotificationPreferences,
      email: true,
      approvals: false,
    });
    setItem.mockClear();
    expect(
      savePrivacyPreferences('a', {
        ...defaultPrivacyPreferences,
        notifyEvents: false,
        notifyContent: false,
      }),
    ).toBe(true);
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(readNotificationPreferences('a')).toEqual({
      ...defaultNotificationPreferences,
      email: true,
      approvals: false,
      events: false,
      contributions: false,
    });
  });
  it('updates the privacy summary from notification choices without changing sharing scope', () => {
    savePrivacyPreferences('a', {
      ...defaultPrivacyPreferences,
      contentVisibility: 'code',
      hideLivingDetails: false,
    });
    saveNotificationPreferences('a', {
      ...defaultNotificationPreferences,
      events: false,
      contributions: false,
    });
    expect(readPrivacyPreferences('a')).toEqual({
      ...defaultPrivacyPreferences,
      contentVisibility: 'code',
      hideLivingDetails: false,
      notifyEvents: false,
      notifyContent: false,
    });
  });
  it('keeps preferences isolated between account IDs', () => {
    saveNotificationPreferences('a', { ...defaultNotificationPreferences, email: true });
    expect(readNotificationPreferences('b').email).toBe(false);
  });
  it('migrates legacy privacy choices on read without deleting or writing user data', () => {
    const key = prefix + 'privacy-preferences:a';
    storage.set(key, JSON.stringify({ ...defaultPrivacyPreferences, notifyEvents: false }));
    expect(readNotificationPreferences('a').events).toBe(false);
    expect(storage.has(key)).toBe(true);
    expect(setItem).not.toHaveBeenCalled();
  });
  it('resolves conflicting legacy switches from validated notification settings, preserving privacy scope', () => {
    storage.set(
      prefix + 'privacy-preferences:a',
      JSON.stringify({
        ...defaultPrivacyPreferences,
        contentVisibility: 'public',
        notifyEvents: true,
      }),
    );
    storage.set(
      prefix + 'account:a:notifications.preferences',
      JSON.stringify({ ...defaultNotificationPreferences, events: false, email: true }),
    );
    expect(readPrivacyPreferences('a').contentVisibility).toBe('public');
    expect(readPrivacyPreferences('a').notifyEvents).toBe(false);
    expect(readNotificationPreferences('a').email).toBe(true);
  });
  it('falls back safely when new or legacy snapshots are corrupt', () => {
    storage.set(prefix + 'account:a:preferences', '{broken');
    storage.set(
      prefix + 'privacy-preferences:a',
      JSON.stringify({ ...defaultPrivacyPreferences, notifyEvents: 'false' }),
    );
    expect(readPrivacyPreferences('a')).toEqual(defaultPrivacyPreferences);
  });
  it('does not change either screen on failed commit', () => {
    saveNotificationPreferences('a', defaultNotificationPreferences);
    setItem.mockImplementationOnce(() => {
      throw new Error('Quota exceeded');
    });
    expect(savePrivacyPreferences('a', { ...defaultPrivacyPreferences, notifyEvents: false })).toBe(
      false,
    );
    expect(readPrivacyPreferences('a').notifyEvents).toBe(true);
    expect(readNotificationPreferences('a').events).toBe(true);
  });
  it('rejects anonymous or invalid writes', () => {
    expect(savePrivacyPreferences('', defaultPrivacyPreferences)).toBe(false);
    expect(saveNotificationPreferences('', defaultNotificationPreferences)).toBe(false);
    expect(
      savePrivacyPreferences('a', { ...defaultPrivacyPreferences, updatedAt: 'not-a-date' }),
    ).toBe(false);
    expect(setItem).not.toHaveBeenCalled();
  });
});
