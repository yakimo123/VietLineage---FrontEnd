import { useEffect, useRef } from 'react';
import { observeScrollReveals, type RevealChoreography } from './scroll-reveal';

/**
 * Mark blocks with data-reveal; no CSS hiding, timers, or permanent will-change layers.
 * `onReveal` (a stable function) may add one-shot motion inside a block as it appears.
 */
export function useScrollReveal<T extends HTMLElement>(
  contentKey?: unknown,
  onReveal?: RevealChoreography,
) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (ref.current) return observeScrollReveals(ref.current, { onReveal });
  }, [contentKey, onReveal]);
  return ref;
}
