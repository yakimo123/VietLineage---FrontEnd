import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';
import { Badge, EmptyState, PageHeading } from '@/shared/ui';
import { cycleDialogFocus, useLockedDialogFocus } from '@/shared/lib/dialog-focus';
import { isDialogBackdropClick } from '@/shared/lib/dialog-backdrop';
import { useSession } from '@/features/auth/session';
import { canManageClan, canManageContent } from '@/features/auth/access';
import type { ReviewStatus } from './types';

export function AdministrationHeader({
  title,
  description,
  actions,
  overview = false,
}: {
  title: string;
  description: string;
  actions?: ReactNode;
  overview?: boolean;
}) {
  const { session } = useSession();
  const administrator = canManageClan(session?.user);
  return (
    <>
      <PageHeading
        eyebrow={overview ? 'KHÔNG GIAN QUẢN TRỊ DÒNG HỌ' : 'DÒNG HỌ NGUYỄN ĐÌNH'}
        title={title}
        description={description}
        actions={actions}
      />
      <nav className="admin-navigation" aria-label="Chức năng quản trị">
        {administrator && (
          <>
            <NavLink end to="/administration">
              Tổng quan
            </NavLink>
            <NavLink to="/administration/permissions">Ban liên lạc & phân quyền</NavLink>
            <NavLink to="/administration/approvals">Phê duyệt thay đổi</NavLink>
            <NavLink to="/administration/activity">Lịch sử hoạt động</NavLink>
          </>
        )}
        {canManageContent(session?.user) && (
          <NavLink to="/administration/public-page">Trang công khai</NavLink>
        )}
      </nav>
    </>
  );
}

export function AdminLoading({
  pending,
  message,
  retry,
}: {
  pending: boolean;
  message?: string;
  retry: () => void;
}) {
  return pending ? (
    <p role="status" className="admin-loading">
      Đang tải không gian quản trị…
    </p>
  ) : (
    <EmptyState
      title="Chưa tải được dữ liệu"
      description={message || 'Vui lòng thử lại.'}
      action={
        <button className="button button-secondary" onClick={retry}>
          Thử lại
        </button>
      }
    />
  );
}

export function AdminDialog({
  title,
  children,
  onClose,
  wide = false,
  drawer = false,
  busy = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
  drawer?: boolean;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    dialog?.showModal();
    return () => {
      dialog?.close();
      // Conditional dialogs unmount before the browser can restore its saved
      // focus target. Restore after teardown unless another modal has opened.
      queueMicrotask(() => {
        if (
          opener instanceof HTMLElement &&
          opener.isConnected &&
          !document.querySelector('dialog[open]')
        )
          opener.focus({ preventScroll: true });
      });
    };
  }, []);
  useLockedDialogFocus(ref, busy);
  return (
    <dialog
      ref={ref}
      className={`admin-dialog ${wide ? 'admin-dialog-wide' : ''} ${drawer ? 'admin-dialog-drawer' : ''}`}
      tabIndex={-1}
      onKeyDown={cycleDialogFocus}
      onClick={(event) => {
        if (!busy && isDialogBackdropClick(event)) onClose();
      }}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      aria-labelledby={titleId}
      aria-busy={busy}
    >
      <div className="admin-dialog-heading">
        <h2 id={titleId}>{title}</h2>
        <button
          type="button"
          className="icon-button"
          onClick={onClose}
          disabled={busy}
          aria-label="Đóng hộp thoại"
        >
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function StatusBadge({ status }: { status: ReviewStatus }) {
  return (
    <Badge tone={status === 'pending' ? 'gold' : status === 'approved' ? 'green' : 'neutral'}>
      {status === 'pending' ? 'Chờ duyệt' : status === 'approved' ? 'Đã duyệt' : 'Từ chối'}
    </Badge>
  );
}

export function BackToAdministration() {
  return (
    <Link className="button button-secondary" to="/administration">
      ← Quay lại quản trị
    </Link>
  );
}
export function AdministrationFeedback({ error, message }: { error?: boolean; message: string }) {
  return (
    <p
      className={`admin-feedback ${error ? 'admin-feedback-error' : ''}`}
      role={error ? 'alert' : 'status'}
    >
      {message}
    </p>
  );
}
export function formatAdministrationDate(value: string, withTime = true) {
  return new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short',
    ...(withTime ? { timeStyle: 'short' as const } : {}),
  }).format(new Date(value));
}
export function normalizeAdministrationSearch(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .trim();
}
export function downloadAdministrationText(
  filename: string,
  content: string,
  type = 'text/plain;charset=utf-8',
) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
/** CSV formula prefixes are neutralized before exporting user-controlled text. */
export function csvValue(value: string) {
  const safeValue = /^[\s\uFEFF]*[=+@-]/.test(value) ? `'${value}` : value;
  return `"${safeValue.replace(/"/g, '""')}"`;
}
