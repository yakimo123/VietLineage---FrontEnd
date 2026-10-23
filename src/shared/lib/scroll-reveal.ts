/**
 * Extra one-shot motion inside a block as it reveals (e.g. an illustration drawing its lines).
 * Returned animations are cancelled with the block's own: on focus, when the page is hidden,
 * when reduced motion is requested and on cleanup.
 */
export type RevealChoreography = (element: HTMLElement) => Animation[] | void;

const shownByPage = new WeakSet<Element>();
/**
 * For a page that already animates a marked block itself (e.g. in its opening): the scroll
 * reveal then leaves that block alone instead of playing a second entrance.
 */
export function markRevealed(element: Element) {
  shownByPage.add(element);
}

/** Progressive enhancement: content is visible without this controller or browser APIs. */
export function observeScrollReveals(
  root: HTMLElement,
  options: { onReveal?: RevealChoreography } = {},
): () => void {
  if (
    typeof window === 'undefined' ||
    typeof window.matchMedia !== 'function' ||
    typeof window.IntersectionObserver !== 'function'
  )
    return () => {};

  const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (preference.matches) return () => {};

  const configuredDuration =
    typeof window.getComputedStyle === 'function'
      ? Number.parseFloat(window.getComputedStyle(root).getPropertyValue('--motion-reveal'))
      : Number.NaN;
  const duration = Number.isFinite(configuredDuration)
    ? Math.min(560, Math.max(420, configuredDuration))
    : 520;

  /** Running animations of each revealing block: its own first, then its choreography. */
  const active = new Map<HTMLElement, Set<Animation>>();
  const track = (element: HTMLElement, animation: Animation) => {
    const running = active.get(element) ?? new Set<Animation>();
    active.set(element, running);
    running.add(animation);
    const release = () => {
      running.delete(animation);
      if (!running.size && active.get(element) === running) active.delete(element);
    };
    return release;
  };
  const revealed = new WeakSet<HTMLElement>();
  let stopped = false;
  const observer = new window.IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting || stopped) continue;
        const element = entry.target as HTMLElement;
        if (revealed.has(element)) continue;
        revealed.add(element);
        observer.unobserve(element);
        if (
          shownByPage.has(element) ||
          preference.matches ||
          !root.contains(element) ||
          element.contains(document.activeElement) ||
          typeof element.animate !== 'function'
        )
          continue;

        // Native anchor navigation must land immediately, not on a moving target.
        const hashTarget = window.location.hash.slice(1);
        let anchor: HTMLElement | null = null;
        try {
          if (hashTarget) anchor = document.getElementById(decodeURIComponent(hashTarget));
        } catch {
          // Malformed external hashes must not break otherwise usable content.
        }
        if (anchor && (anchor === element || element.contains(anchor) || anchor.contains(element)))
          continue;

        const requestedDelay = Number(element.dataset.revealDelay ?? 0);
        const delay = Number.isFinite(requestedDelay)
          ? Math.min(240, Math.max(0, requestedDelay))
          : 0;
        // Moving a link between pointer-down/focus and pointer-up can swallow the click.
        // Interactive groups fade in place; only non-interactive artwork may translate.
        const controls =
          'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';
        const interactive = element.matches(controls) || !!element.querySelector(controls);
        const frames: Keyframe[] = interactive
          ? [{ opacity: 0 }, { opacity: 1 }]
          : [
              { opacity: 0, transform: 'translateY(16px)' },
              { opacity: 1, transform: 'translateY(0)' },
            ];
        try {
          const animation = element.animate(frames, {
            duration,
            delay,
            easing: 'cubic-bezier(.22, 1, .36, 1)',
            fill: 'backwards',
          });
          animation.onfinish = animation.oncancel = track(element, animation);
        } catch {
          // Animation is optional; never leave content hidden if the browser rejects it.
          continue;
        }
        try {
          for (const animation of options.onReveal?.(element) ?? []) {
            const release = track(element, animation);
            animation.addEventListener('finish', release);
            animation.addEventListener('cancel', release);
          }
        } catch {
          // The block itself is already revealing; its extra motion is optional.
        }
      }
    },
    { threshold: 0.08 },
  );

  const cancel = (running: Set<Animation>) => {
    for (const animation of [...running]) animation.cancel();
  };
  const cancelAnimations = () => {
    for (const running of [...active.values()]) cancel(running);
    active.clear();
  };
  const onPreferenceChange = () => {
    if (!preference.matches) return;
    stopped = true;
    observer.disconnect();
    cancelAnimations();
  };
  const onFocus = (event: FocusEvent) => {
    for (const [element, running] of [...active]) {
      if (event.target instanceof Node && element.contains(event.target)) {
        cancel(running);
        active.delete(element);
      }
    }
  };
  const onVisibilityChange = () => {
    if (document.hidden) cancelAnimations();
  };

  root
    .querySelectorAll<HTMLElement>('[data-reveal]')
    .forEach((element) => observer.observe(element));
  preference.addEventListener('change', onPreferenceChange);
  root.addEventListener('focusin', onFocus);
  document.addEventListener('visibilitychange', onVisibilityChange);

  return () => {
    stopped = true;
    observer.disconnect();
    cancelAnimations();
    preference.removeEventListener('change', onPreferenceChange);
    root.removeEventListener('focusin', onFocus);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  };
}
