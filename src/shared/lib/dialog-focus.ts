import { useEffect, type KeyboardEvent, type RefObject } from 'react';

/** Keep sequential focus on dialog controls instead of the browser's document boundary. */
export function cycleDialogFocus(event: KeyboardEvent<HTMLDialogElement>) {
  if (event.key !== 'Tab' || event.ctrlKey || event.altKey || event.metaKey) return;
  const dialog = event.currentTarget;
  if (!dialog.open) return;
  const controls = [
    ...dialog.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]'),
  ].filter(
    (element) =>
      element.tabIndex >= 0 &&
      !element.matches(':disabled, [aria-disabled="true"], [hidden]') &&
      element.getClientRects().length > 0,
  );
  const first = controls[0];
  const last = controls.at(-1);
  if (!first || !last) {
    // Every control is locked (a request is running): Tab stays on the dialog itself.
    event.preventDefault();
    dialog.focus({ preventScroll: true });
    return;
  }
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

/**
 * While a dialog's request runs its buttons are locked, and a focused button that becomes
 * disabled drops focus to the page behind the dialog. Keep it on the dialog itself (which needs
 * `tabIndex={-1}`), so the keyboard and screen readers stay with the dialog until it answers.
 */
export function useLockedDialogFocus(ref: RefObject<HTMLDialogElement | null>, locked: boolean) {
  useEffect(() => {
    const dialog = ref.current;
    if (!locked || !dialog?.open) return;
    const hold = () => {
      const active = document.activeElement;
      if (
        !active ||
        active === document.body ||
        !active.isConnected ||
        (dialog.contains(active) && active !== dialog && active.matches(':disabled'))
      )
        dialog.focus({ preventScroll: true });
    };
    hold();
    // Some browsers move focus off a control only when it is next drawn.
    const frame = requestAnimationFrame(hold);
    return () => cancelAnimationFrame(frame);
  }, [ref, locked]);
}
