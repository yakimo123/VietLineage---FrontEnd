import { useEffect, useRef } from 'react';
import { observeScrollReveals } from './scroll-reveal';

/** Mark blocks with data-reveal; no CSS hiding, timers, or permanent will-change layers. */
export function useScrollReveal<T extends HTMLElement>(contentKey?: unknown) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (ref.current) return observeScrollReveals(ref.current);
  }, [contentKey]);
  return ref;
}
