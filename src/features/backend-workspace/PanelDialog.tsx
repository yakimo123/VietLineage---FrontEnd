import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { cycleDialogFocus, useLockedDialogFocus } from '@/shared/lib/dialog-focus';
import { isDialogBackdropClick } from '@/shared/lib/dialog-backdrop';
import { useDialogExit } from '@/shared/lib/dialog-exit';

/**
 * A modal with a heading, a close button and optional actions; locked while its request runs.
 * The page mounts it to open it and unmounts it to close (focus goes back to the opener).
 */
export function PanelDialog({
  eyebrow,
  title,
  subtitle,
  busy = false,
  wide = false,
  className,
  onClose,
  children,
  footer,
}: {
  eyebrow?: string;
  title: string;
  /** A short line under the title. */
  subtitle?: string;
  busy?: boolean;
  wide?: boolean;
  className?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const { requestClose, exitProps } = useDialogExit(onClose);
  useEffect(() => {
    const element = ref.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!element?.open) element?.showModal();
    return () => {
      element?.close();
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  useLockedDialogFocus(ref, busy);
  return (
    <dialog
      ref={ref}
      className={`info-dialog api-panel-dialog${wide ? ' api-panel-dialog--wide' : ''}${className ? ` ${className}` : ''}`}
      aria-labelledby={titleId}
      aria-busy={busy}
      tabIndex={-1}
      {...exitProps}
      onKeyDown={cycleDialogFocus}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) requestClose();
      }}
      onClick={(event) => {
        if (!busy && isDialogBackdropClick(event)) requestClose();
      }}
    >
      <header className="api-panel-dialog-head">
        <div>
          {eyebrow && <p className="eyebrow">{eyebrow}</p>}
          <h2 id={titleId}>{title}</h2>
          {subtitle && <p className="api-panel-dialog-subtitle">{subtitle}</p>}
        </div>
        <button
          type="button"
          className="api-panel-close"
          aria-label="Đóng"
          disabled={busy}
          onClick={requestClose}
        >
          <X size={20} aria-hidden="true" />
        </button>
      </header>
      <div className="api-panel-dialog-body">{children}</div>
      {footer && <div className="inline-actions dialog-actions">{footer}</div>}
    </dialog>
  );
}
