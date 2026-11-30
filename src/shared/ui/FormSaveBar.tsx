import { useEffect, useRef, useState, type ReactNode } from 'react';
import { preferredScrollBehavior } from '@/shared/lib/motion';

const shown = (element: HTMLElement) =>
  element.getClientRects().length > 0 && Boolean(element.textContent?.trim());
/** The messages the form shows under its fields (and its own general one). */
const messagesIn = (scope: HTMLElement) =>
  [...scope.querySelectorAll<HTMLElement>('.field-error')].filter(shown);
/** The box a message is about: the invalid one in its field, else the field's first box. */
function boxFor(message: HTMLElement, scope: HTMLElement) {
  const field = message.closest<HTMLElement>('fieldset, .field, label, .api-picker');
  const inField =
    field && scope.contains(field)
      ? (field.querySelector<HTMLElement>('[aria-invalid="true"]') ??
        field.querySelector<HTMLElement>('input:not([type="hidden"]), select, textarea'))
      : null;
  return inField ?? scope.querySelector<HTMLElement>('[aria-invalid="true"]');
}

/**
 * P1-11: “Còn N lỗi · Đến lỗi đầu tiên” for the form around it (or `[data-form-scope]`): it counts
 * the messages shown under the fields, whatever way the form checks them, and brings the first
 * one into view with its box focused. With nothing to fix it shows `fallback`.
 */
export function FormProblems({ fallback = null }: { fallback?: ReactNode }) {
  const own = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(0);
  const scopeOf = () =>
    own.current?.closest<HTMLElement>('form, [data-form-scope]') ??
    own.current?.parentElement ??
    null;
  useEffect(() => {
    const scope = scopeOf();
    if (!scope) return;
    let frame = 0;
    const recount = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setCount(messagesIn(scope).length));
    };
    recount();
    const observer = new MutationObserver(recount);
    observer.observe(scope, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['aria-invalid', 'class', 'hidden', 'style'],
    });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);
  const jump = () => {
    const scope = scopeOf();
    const first = scope ? messagesIn(scope)[0] : undefined;
    if (!scope || !first) return;
    const box = boxFor(first, scope);
    (box ?? first).scrollIntoView({ block: 'center', behavior: preferredScrollBehavior() });
    box?.focus({ preventScroll: true });
  };
  return (
    <div ref={own} className="form-problems" aria-live="polite">
      {count > 0 ? (
        <>
          <strong>Còn {count} lỗi</strong>
          <span aria-hidden="true">·</span>
          <button type="button" className="text-link" onClick={jump}>
            Đến lỗi đầu tiên
          </button>
        </>
      ) : (
        fallback
      )}
    </div>
  );
}

/**
 * The buttons of a long form kept at the bottom of the window (P1-11): what is left to fix on
 * the left, the form's own buttons (Hủy · Lưu) on the right.
 */
export function FormSaveBar({ children, note }: { children: ReactNode; note?: ReactNode }) {
  return (
    <div className="form-sticky-actions">
      <FormProblems fallback={note} />
      <div className="form-sticky-buttons">{children}</div>
    </div>
  );
}
