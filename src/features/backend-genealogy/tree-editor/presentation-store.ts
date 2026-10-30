import { useCallback, useSyncExternalStore } from 'react';
import { API_SESSION_ENDED, tokenSessionEpoch } from '@/shared/api/token-session';

/**
 * Personal tree presentation (card positions, background, font) for this browser tab. It lives in
 * memory across screens and is dropped with the account session: never Web Storage, never the BE.
 */
type Entry = { value: unknown; dispose?: (value: unknown) => void };
const entries = new Map<string, Entry>();
const listeners = new Set<() => void>();
let owner = tokenSessionEpoch();

function current() {
  const epoch = tokenSessionEpoch();
  if (epoch !== owner) {
    for (const entry of entries.values()) entry.dispose?.(entry.value);
    entries.clear();
    owner = epoch;
  }
  return entries;
}

if (typeof window !== 'undefined')
  window.addEventListener(API_SESSION_ENDED, () => {
    current();
    listeners.forEach((listener) => listener());
  });

export function readPresentation<T>(key: string): T | undefined {
  return current().get(key)?.value as T | undefined;
}

export function writePresentation<T>(key: string, value: T, dispose?: (value: T) => void) {
  current().set(key, { value, dispose: dispose as Entry['dispose'] });
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The stored value for this key, re-rendering when it changes; `fallback` must be stable. */
export function usePresentation<T>(key: string, fallback: T): T {
  const read = useCallback(() => readPresentation<T>(key) ?? fallback, [key, fallback]);
  return useSyncExternalStore(subscribe, read, read);
}
