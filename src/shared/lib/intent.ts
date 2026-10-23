import type { FocusEvent, PointerEvent } from 'react';

const warmedAt = new WeakMap<Element, number>();
const waiting = new WeakMap<Element, ReturnType<typeof setTimeout>>();
/** A link warms at most once in this time. */
const WARM_FOR = 10_000;
/** How long the pointer (or focus) stays on a link before it counts as an intention to follow it. */
export const INTENT_DELAY = 80;

/**
 * Props that start `warm` (fetch a screen's code or data) once a person shows intent to follow a
 * link: the pointer moving onto it and staying a moment, focus resting on it, or a press (at
 * once). A pointer sweeping across a list, or resting where a new screen happened to appear,
 * warms nothing; a link warms at most every 10 s.
 */
export function intentProps(warm: () => void) {
  const fresh = (element: Element) => Date.now() - (warmedAt.get(element) ?? 0) < WARM_FOR;
  const cancel = (element: Element) => {
    clearTimeout(waiting.get(element));
    waiting.delete(element);
  };
  const now = (element: Element) => {
    cancel(element);
    if (fresh(element)) return;
    warmedAt.set(element, Date.now());
    warm();
  };
  const soon = (element: Element) => {
    if (waiting.has(element) || fresh(element)) return;
    waiting.set(
      element,
      setTimeout(() => now(element), INTENT_DELAY),
    );
  };
  return {
    onPointerMove: (event: PointerEvent<HTMLElement>) => soon(event.currentTarget),
    onPointerLeave: (event: PointerEvent<HTMLElement>) => cancel(event.currentTarget),
    onFocus: (event: FocusEvent<HTMLElement>) => soon(event.currentTarget),
    onBlur: (event: FocusEvent<HTMLElement>) => cancel(event.currentTarget),
    onPointerDown: (event: PointerEvent<HTMLElement>) => now(event.currentTarget),
  };
}
