import { useEffect, useId, useRef, type ReactNode } from 'react';
import { cycleDialogFocus, useLockedDialogFocus } from '@/shared/lib/dialog-focus';
import { isDialogBackdropClick } from '@/shared/lib/dialog-backdrop';
import { WorkspaceProblem, problemKind } from './WorkspaceStates';

/**
 * Asks once before an action that changes shared data. While the request runs the dialog
 * stays open and locked; a failure is shown inside it so the person can retry or step back.
 */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel = 'Để sau',
  danger = false,
  pending = false,
  confirmDisabled = false,
  error,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  pending?: boolean;
  confirmDisabled?: boolean;
  error?: unknown;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // Several confirmations can live on one page (publish, remove a picture…): each names itself.
  const titleId = useId();
  const kind = error ? problemKind(error) : null;
  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog?.open) dialog?.showModal();
    if (!open && dialog?.open) dialog.close();
  }, [open]);
  useLockedDialogFocus(ref, open && pending);
  return (
    <dialog
      ref={ref}
      className="info-dialog api-confirm-dialog"
      aria-labelledby={titleId}
      tabIndex={-1}
      onKeyDown={cycleDialogFocus}
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onClose();
      }}
      onClose={() => {
        if (open && !pending) onClose();
      }}
      onClick={(event) => {
        if (!pending && isDialogBackdropClick(event)) onClose();
      }}
    >
      <h2 id={titleId}>{title}</h2>
      <div className="api-confirm-body">{children}</div>
      {error ? (
        <WorkspaceProblem
          error={error}
          scope="thao tác này"
          compact
          title={
            kind === 'other'
              ? 'Chưa thực hiện được'
              : kind === 'denied'
                ? 'Bạn chưa có quyền làm việc này'
                : undefined
          }
          description={kind === 'denied' && error instanceof Error ? error.message : undefined}
        />
      ) : null}
      <div className="inline-actions dialog-actions">
        <button
          type="button"
          className="button button-secondary"
          disabled={pending}
          onClick={onClose}
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          className={`button ${danger ? 'button-danger' : 'button-primary'}`}
          disabled={pending || confirmDisabled}
          onClick={onConfirm}
        >
          {pending ? 'Đang xử lý…' : confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
