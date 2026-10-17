import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useBeforeUnload, useBlocker } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import {
  NavigationGuardContext,
  type NavigationGuardController,
  type UnsavedChangesOptions,
} from '@/shared/lib/use-unsaved-changes';
import { cycleDialogFocus } from '@/shared/lib/dialog-focus';
import { isDialogBackdropClick } from '@/shared/lib/dialog-backdrop';

type LocalAction = { action: () => void; id?: string };

export function UnsavedChangesProvider({ children }: { children: ReactNode }) {
  const entries = useRef(new Map<string, UnsavedChangesOptions>());
  const bypassDepth = useRef(0);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [, refresh] = useState(0);
  const [localAction, setLocalAction] = useState<LocalAction | null>(null);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    if (bypassDepth.current) return false;
    // In-page anchors do not discard form data. Path/search transitions can remount forms.
    if (
      currentLocation.pathname === nextLocation.pathname &&
      currentLocation.search === nextLocation.search
    )
      return false;
    return [...entries.current.values()].some((entry) => entry.dirty || entry.pending);
  });

  const controller = useMemo<NavigationGuardController>(
    () => ({
      register(id, options) {
        entries.current.set(id, options);
        refresh((value) => value + 1);
      },
      unregister(id) {
        if (entries.current.delete(id)) refresh((value) => value + 1);
      },
      markClean(id) {
        const entry = entries.current.get(id);
        if (entry) entries.current.set(id, { ...entry, dirty: false, pending: false });
        refresh((value) => value + 1);
      },
      confirm(action, id) {
        const guarded = id ? [entries.current.get(id)] : [...entries.current.values()];
        if (!guarded.some((entry) => entry?.dirty || entry?.pending)) {
          action();
          return;
        }
        setLocalAction({ action, id });
      },
    }),
    [],
  );

  useBeforeUnload(
    useCallback((event) => {
      if (![...entries.current.values()].some((entry) => entry.dirty || entry.pending)) return;
      event.preventDefault();
      // The browser supplies its own message for hard reload, close and cross-origin links.
      event.returnValue = '';
    }, []),
  );

  const open = blocker.state === 'blocked' || localAction !== null;
  const activeEntries = localAction?.id
    ? [entries.current.get(localAction.id)].filter((entry) => entry !== undefined)
    : [...entries.current.values()];
  const pending = activeEntries.some((entry) => entry.pending);
  const hasActiveChanges = activeEntries.some((entry) => entry.dirty || entry.pending);
  const description = activeEntries.find((entry) => entry.dirty || entry.pending)?.description;
  const resetBlocker = blocker.state === 'blocked' ? blocker.reset : undefined;

  useEffect(() => {
    if (!open || hasActiveChanges) return;
    // A save can finish while its pending warning is open. Stay on the saved page;
    // do not revive the old navigation or falsely claim there is still unsaved data.
    dialogRef.current?.close();
    setLocalAction(null);
    resetBlocker?.();
  }, [open, hasActiveChanges, resetBlocker]);

  function stay() {
    dialogRef.current?.close();
    setLocalAction(null);
    if (blocker.state === 'blocked') blocker.reset();
  }

  function discard() {
    if (pending) return;
    dialogRef.current?.close();
    if (localAction) {
      const { action } = localAction;
      setLocalAction(null);
      // An explicitly confirmed synchronous navigation must not ask the same question twice.
      bypassDepth.current += 1;
      try {
        action();
      } finally {
        bypassDepth.current -= 1;
      }
    } else if (blocker.state === 'blocked') blocker.proceed();
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    if (open) {
      if (!dialog?.open) dialog?.showModal();
    } else dialog?.close();
    return () => dialog?.close();
  }, [open]);

  return (
    <NavigationGuardContext.Provider value={controller}>
      {children}
      <dialog
        ref={dialogRef}
        className="info-dialog unsaved-changes-dialog"
        aria-labelledby="unsaved-changes-title"
        aria-describedby="unsaved-changes-description"
        onKeyDown={cycleDialogFocus}
        onCancel={(event) => {
          event.preventDefault();
          stay();
        }}
        onClick={(event) => {
          if (isDialogBackdropClick(event)) stay();
        }}
      >
        <span className="unsaved-changes-icon" aria-hidden="true">
          <ShieldAlert size={24} />
        </span>
        <h2 id="unsaved-changes-title">
          {pending
            ? 'Đang lưu thay đổi'
            : localAction
              ? 'Bỏ thay đổi chưa lưu?'
              : 'Rời trang khi chưa lưu?'}
        </h2>
        <p id="unsaved-changes-description">
          {pending
            ? 'Yêu cầu đang được xử lý. Hãy ở lại trang cho đến khi lưu xong hoặc có thông báo lỗi để tránh gửi trùng và mất bản nhập.'
            : `${description ? `${description} ` : ''}Thay đổi chưa được lưu. Bạn có thể tiếp tục chỉnh sửa hoặc bỏ phần thay đổi này.`}
        </p>
        <div className="unsaved-changes-actions">
          <button className="button button-primary" autoFocus onClick={stay}>
            Tiếp tục chỉnh sửa
          </button>
          {!pending && (
            <button className="button button-secondary" onClick={discard}>
              Bỏ thay đổi
            </button>
          )}
        </div>
      </dialog>
    </NavigationGuardContext.Provider>
  );
}
