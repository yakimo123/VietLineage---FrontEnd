import { useLayoutEffect, useRef } from 'react';
import { MOTION_EASE, motionAllowed } from './motion';

export type ListMotionOptions = {
  /** Must identify the private account/clan/tree context, not just the current filter. */
  scopeKey: string | number;
  /** Stable result IDs in their server order. An unchanged background read stays still. */
  revision: string;
  layoutKey?: string;
  enabled?: boolean;
  /** A refresh may keep same-scope results visible, but never runs an old animation. */
  pending?: boolean;
  /** A new token is supplied only after the backend confirms a successful write. */
  confirmed?: { key: string; revision: number };
};

type ItemBox = { element: HTMLElement; left: number; top: number };
type ListFrame = { width: number; items: Map<string, ItemBox> };

export const LIST_MOTION_LIMIT = 24;
export const LIST_MOTION_SCAN_LIMIT = 400;
const DURATION = 260;
const CONFIRM_DURATION = 640;
const SELECTOR = '[data-list-key]';

/**
 * Owns only motion on real, currently rendered rows. Removed records disappear immediately:
 * no exit clone, retained DOM, timer or view-transition snapshot can preserve private content.
 */
export function createListMotionController(host: HTMLElement) {
  let previous: ListFrame | null = null;
  let last: ListMotionOptions | undefined;
  let consumedConfirmation: ListMotionOptions['confirmed'];
  let disposed = false;
  const running = new Map<HTMLElement, Animation>();
  const confirmations = new Map<HTMLElement, Animation>();
  const media =
    typeof window !== 'undefined'
      ? window.matchMedia?.('(prefers-reduced-motion: reduce)')
      : undefined;

  function cancel() {
    for (const effects of [running, confirmations]) {
      for (const animation of effects.values()) {
        animation.onfinish = null;
        animation.oncancel = null;
        animation.cancel();
      }
      effects.clear();
    }
  }

  function frame(priorityKey?: string): ListFrame | null {
    if (!host.isConnected) return null;
    const elements = host.querySelectorAll<HTMLElement>(SELECTOR);
    // A long document may have many offscreen rows. Bound layout reads separately from
    // the animated viewport sample, and leave exceptionally large lists entirely still.
    if (elements.length > LIST_MOTION_SCAN_LIMIT) return null;
    const outer = host.getBoundingClientRect();
    const items = new Map<string, ItemBox>();
    const keys = new Set<string>();
    for (const element of elements) {
      const key = element.dataset.listKey;
      if (!key || keys.has(key)) return null;
      keys.add(key);
    }
    // Batch the needed box reads before starting motion. Coordinates relative to the stable host
    // keep window scrolling from looking like a movement of every result.
    for (const element of elements) {
      const key = element.dataset.listKey!;
      const box = element.getBoundingClientRect();
      if (
        box.width <= 0 ||
        box.height <= 0 ||
        box.bottom <= 0 ||
        box.top >= window.innerHeight ||
        box.right <= 0 ||
        box.left >= window.innerWidth
      )
        continue;
      if (items.size < LIST_MOTION_LIMIT || key === priorityKey) {
        if (items.size === LIST_MOTION_LIMIT) {
          const lastKey = [...items.keys()].at(-1)!;
          items.delete(lastKey);
        }
        items.set(key, { element, left: box.left - outer.left, top: box.top - outer.top });
      }
      if (items.size === LIST_MOTION_LIMIT && (!priorityKey || items.has(priorityKey))) break;
    }
    return { width: outer.width, items };
  }

  function play(
    element: HTMLElement,
    frames: Keyframe[],
    delay = 0,
    effects = running,
    duration = DURATION,
  ) {
    try {
      const animation = element.animate(frames, {
        duration,
        delay,
        easing: MOTION_EASE,
        fill: 'backwards',
      });
      effects.set(element, animation);
      const release = () => {
        if (effects.get(element) === animation) effects.delete(element);
      };
      animation.onfinish = release;
      animation.oncancel = release;
    } catch {
      // Unsupported animation properties must never prevent a result from rendering.
    }
  }

  const preferenceChanged = () => {
    cancel();
    previous = null;
    if (last?.confirmed) consumedConfirmation = { ...last.confirmed };
  };
  media?.addEventListener?.('change', preferenceChanged);

  return {
    update(options: ListMotionOptions) {
      if (disposed) return;
      const oldOptions = last;
      last = options;
      if (options.enabled === false || !motionAllowed()) {
        cancel();
        previous = null;
        const confirmation = options.confirmed ?? oldOptions?.confirmed;
        if (confirmation) consumedConfirmation = { ...confirmation };
        return;
      }
      const sameScope = oldOptions?.scopeKey === options.scopeKey;
      const scopeChanged = Boolean(oldOptions && !sameScope);
      if (scopeChanged) {
        const confirmation = options.confirmed ?? oldOptions?.confirmed;
        if (confirmation) consumedConfirmation = { ...confirmation };
      }
      const sameLayout = oldOptions?.layoutKey === options.layoutKey;
      const sameResults = oldOptions?.revision === options.revision;
      const confirmation = options.confirmed;
      const unconfirmed =
        confirmation &&
        (confirmation.key !== consumedConfirmation?.key ||
          confirmation.revision !== consumedConfirmation?.revision);
      if (
        previous &&
        sameScope &&
        sameLayout &&
        sameResults &&
        oldOptions?.pending === options.pending &&
        (!unconfirmed || options.pending)
      )
        return;

      const before = previous;
      // Read any in-flight offsets before cancelling. A newer result can start from the
      // current visual position rather than queueing behind the previous animation.
      const moving = running.size ? frame() : null;
      cancel();
      const next = frame(unconfirmed ? confirmation.key : undefined);
      previous = next;
      if (
        before &&
        next &&
        sameScope &&
        !options.pending &&
        !(sameLayout && sameResults) &&
        Math.abs(before.width - next.width) <= 1
      ) {
        let entrants = 0;
        for (const [key, target] of next.items) {
          const old = before.items.get(key);
          if (old && sameLayout) {
            const visual = moving?.items.get(key);
            const interrupted = visual?.element === target.element;
            const dx = old.left - target.left + (interrupted ? visual.left - target.left : 0);
            const dy = old.top - target.top + (interrupted ? visual.top - target.top : 0);
            if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
            play(target.element, [{ translate: `${dx}px ${dy}px` }, { translate: '0px 0px' }]);
          } else {
            play(
              target.element,
              [
                { opacity: 0, translate: '0px 6px' },
                { opacity: 1, translate: '0px 0px' },
              ],
              Math.min(entrants++, 4) * 18,
            );
          }
        }
      }
      if (unconfirmed && !options.pending && !scopeChanged) {
        // Consume a settled acknowledgement even when filtered out or offscreen. Scrolling
        // or changing filters later must not celebrate an old, now unrelated server write.
        consumedConfirmation = { ...confirmation };
        const target = next?.items.get(confirmation.key);
        if (target)
          play(
            target.element,
            [
              { boxShadow: 'inset 0 0 0 2px rgb(198 146 46 / 0%)' },
              { offset: 0.2, boxShadow: 'inset 0 0 0 2px rgb(198 146 46 / 48%)' },
              { boxShadow: 'inset 0 0 0 2px rgb(198 146 46 / 0%)' },
            ],
            0,
            confirmations,
            CONFIRM_DURATION,
          );
      }
    },
    dispose() {
      disposed = true;
      cancel();
      previous = null;
      last = undefined;
      consumedConfirmation = undefined;
      media?.removeEventListener?.('change', preferenceChanged);
    },
  };
}

/** Put data-list-key on each real tr/card beneath this stable container. */
export function useListMotion<T extends HTMLElement>(options: ListMotionOptions) {
  const ref = useRef<T>(null);
  const controller = useRef<{
    host: T;
    value: ReturnType<typeof createListMotionController>;
  } | null>(null);
  useLayoutEffect(() => {
    const host = ref.current;
    if (!host) {
      controller.current?.value.dispose();
      controller.current = null;
      return;
    }
    if (controller.current?.host !== host) {
      controller.current?.value.dispose();
      controller.current = { host, value: createListMotionController(host) };
    }
    controller.current.value.update(options);
  });
  useLayoutEffect(
    () => () => {
      controller.current?.value.dispose();
      controller.current = null;
    },
    [],
  );
  return ref;
}
