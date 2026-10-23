import { useCallback, useEffect, useRef, useState } from 'react';
import { motionAllowed } from './motion';

/** How long a closing dialog takes to settle out (the --motion-dialog token). */
export const DIALOG_EXIT_MS = 180;

/**
 * For a dialog its page removes on close: `requestClose` first marks it closing, so the CSS in
 * global.css (`dialog[data-closing]`) settles it and its backdrop out, then calls `onClose`.
 * With reduced motion it closes at once. If the page keeps the dialog open after all (a guard
 * refused), it shows again instead of staying invisible.
 */
export function useDialogExit(onClose: () => void) {
  const [closing, setClosing] = useState(false);
  const latest = useRef(onClose);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    latest.current = onClose;
  });
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const requestClose = useCallback(() => {
    if (timer.current !== undefined) return;
    if (!motionAllowed()) {
      latest.current();
      return;
    }
    setClosing(true);
    timer.current = window.setTimeout(() => {
      timer.current = undefined;
      latest.current();
      setClosing(false);
    }, DIALOG_EXIT_MS);
  }, []);
  return {
    closing,
    requestClose,
    /** Spread on the <dialog>: marks it closing and stops further clicks meanwhile. */
    exitProps: closing ? { 'data-closing': '', inert: true } : {},
  };
}
