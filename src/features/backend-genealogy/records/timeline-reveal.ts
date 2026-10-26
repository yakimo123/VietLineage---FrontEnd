import { useLayoutEffect, useRef } from 'react';
import { MOTION_EASE } from '@/shared/lib/motion';

export const TIMELINE_REVEAL_LIMIT = 3;
export const TIMELINE_SCAN_LIMIT = 400;

/** One view keeps only opaque entry keys, never profile data or detached DOM snapshots. */
export function observeTimelineReveals(root: HTMLElement, seen: Set<string>): () => void {
  const rows = Array.from(root.querySelectorAll<HTMLElement>('[data-timeline-key]')).slice(
    0,
    TIMELINE_SCAN_LIMIT,
  );
  const preference = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  if (!preference || preference.matches || typeof window.IntersectionObserver !== 'function') {
    rows.forEach((row) => seen.add(row.dataset.timelineKey!));
    return () => {};
  }

  const active = new Map<HTMLElement, Animation>();
  let stopped = false;
  const cancel = () => {
    for (const animation of [...active.values()]) animation.cancel();
    active.clear();
  };
  const observer = new window.IntersectionObserver(
    (entries) => {
      if (stopped || preference.matches || !root.isConnected) return;
      const visible = new Set(entries.filter((entry) => entry.isIntersecting).map((e) => e.target));
      let groupIndex = 0;
      for (const row of rows) {
        const key = row.dataset.timelineKey;
        if (!visible.has(row) || !key || seen.has(key)) continue;
        seen.add(key);
        observer.unobserve(row);
        if (
          !root.contains(row) ||
          document.hidden ||
          row.contains(document.activeElement) ||
          typeof row.animate !== 'function' ||
          active.size >= TIMELINE_REVEAL_LIMIT
        )
          continue;
        try {
          // Keep the timeline spine aligned; its rows fade without moving the reading target.
          const animation = row.animate([{ opacity: 0.35 }, { opacity: 1 }], {
            duration: 300,
            delay: groupIndex++ * 32,
            easing: MOTION_EASE,
            fill: 'backwards',
          });
          active.set(row, animation);
          animation.onfinish = animation.oncancel = () => active.delete(row);
        } catch {
          // Optional enhancement: a browser animation failure must leave all text readable.
        }
      }
    },
    { threshold: 0.08 },
  );
  const onPreferenceChange = () => {
    if (!preference.matches) return;
    stopped = true;
    rows.forEach((row) => seen.add(row.dataset.timelineKey!));
    observer.disconnect();
    cancel();
  };
  const onInteraction = (event: Event) => {
    for (const [row, animation] of [...active])
      if (event.target instanceof Node && row.contains(event.target)) animation.cancel();
  };
  const onVisibility = () => {
    if (document.hidden) cancel();
  };
  rows.forEach((row) => {
    if (row.dataset.timelineKey && !seen.has(row.dataset.timelineKey)) observer.observe(row);
  });
  preference.addEventListener('change', onPreferenceChange);
  root.addEventListener('focusin', onInteraction);
  root.addEventListener('pointerdown', onInteraction);
  document.addEventListener('visibilitychange', onVisibility);
  return () => {
    stopped = true;
    observer.disconnect();
    cancel();
    preference.removeEventListener('change', onPreferenceChange);
    root.removeEventListener('focusin', onInteraction);
    root.removeEventListener('pointerdown', onInteraction);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}

/** The hook lives above the tab so revisiting it does not replay entries already seen. */
export function useTimelineReveal(scopeKey: string, revision: string, enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const history = useRef({ scopeKey, seen: new Set<string>() });
  useLayoutEffect(() => {
    if (history.current.scopeKey !== scopeKey) history.current = { scopeKey, seen: new Set() };
    if (enabled && ref.current) return observeTimelineReveals(ref.current, history.current.seen);
  }, [scopeKey, revision, enabled]);
  return ref;
}
