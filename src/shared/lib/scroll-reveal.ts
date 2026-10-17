/** Progressive enhancement: content is visible without this controller or browser APIs. */
export function observeScrollReveals(root: HTMLElement): () => void {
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

  const active = new Map<HTMLElement, Animation>();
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
          active.set(element, animation);
          animation.onfinish = animation.oncancel = () => active.delete(element);
        } catch {
          // Animation is optional; never leave content hidden if the browser rejects it.
        }
      }
    },
    { threshold: 0.08 },
  );

  const cancelAnimations = () => {
    for (const animation of active.values()) animation.cancel();
    active.clear();
  };
  const onPreferenceChange = () => {
    if (!preference.matches) return;
    stopped = true;
    observer.disconnect();
    cancelAnimations();
  };
  const onFocus = (event: FocusEvent) => {
    for (const [element, animation] of active) {
      if (event.target instanceof Node && element.contains(event.target)) {
        animation.cancel();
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
