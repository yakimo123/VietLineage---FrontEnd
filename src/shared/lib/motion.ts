import { useLayoutEffect, useRef } from 'react';

/** The app's motion curve, the same as the --ease-out token. */
export const MOTION_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';

/** Explicit JavaScript scrolling must respect the same preference as CSS transitions. */
export function preferredScrollBehavior(): ScrollBehavior {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'auto';
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
}

/**
 * Script animations run only when the visitor has not asked for reduced motion and the browser
 * can animate; otherwise the page simply updates.
 */
export function motionAllowed() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  if (typeof Element === 'undefined' || typeof Element.prototype.animate !== 'function')
    return false;
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * For a loading placeholder: when it leaves, whatever replaced it in the same container fades
 * in, so content settles instead of popping in. Neighbours that were already there stay still.
 */
export function useRevealSuccessor<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const placeholder = ref.current;
    return () => {
      // Runs while React removes the placeholder, before the new content is inserted.
      const parent = placeholder?.parentElement;
      if (!placeholder || !parent || !motionAllowed()) return;
      const before = new Set<Element>(parent.children);
      queueMicrotask(() => {
        if (!parent.isConnected) return;
        for (const child of parent.children)
          if (!before.has(child) && child instanceof HTMLElement)
            child.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: MOTION_EASE });
      });
    };
  }, []);
  return ref;
}
