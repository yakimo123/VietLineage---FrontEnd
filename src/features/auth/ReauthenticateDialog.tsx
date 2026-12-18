import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ApiError } from '@/shared/api/client';
import { cycleDialogFocus, useLockedDialogFocus } from '@/shared/lib/dialog-focus';
import { PasswordField } from './components/AuthPanel';
import { useSession } from './session';
import './auth.css';

/**
 * A dialog the page left open stays the browser's modal even while the page is hidden, and
 * everything outside it is locked: only a modal opened after it can take the password.
 */
function openPrompt(dialog: HTMLDialogElement | null) {
  if (!dialog?.open) dialog?.showModal();
  dialog?.querySelector<HTMLInputElement>('input[type=password]')?.focus();
}

export function ReauthenticateDialog() {
  const { session, reauthenticate, discardExpiredSession } = useSession();
  const dialog = useRef<HTMLDialogElement>(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const opener = useRef<Element | null>(null);
  useLockedDialogFocus(dialog, pending);
  useLayoutEffect(() => {
    // Read before the next paint: hiding the page takes the focus off it.
    opener.current ??= document.activeElement;
    openPrompt(dialog.current);
  }, []);
  useEffect(
    () => () => {
      const previous = opener.current;
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    },
    [],
  );
  return (
    <dialog
      ref={dialog}
      className="info-dialog reauthenticate-dialog"
      aria-labelledby="reauthenticate-title"
      tabIndex={-1}
      onKeyDown={cycleDialogFocus}
      onCancel={(event) => event.preventDefault()}
      // A second Escape closes a modal without asking, while the page behind is still hidden.
      onClose={() => openPrompt(dialog.current)}
    >
      <h2 id="reauthenticate-title">Phiên đăng nhập đã hết hạn</h2>
      <p>Đăng nhập lại để tiếp tục. Nội dung bạn đang nhập vẫn được giữ trên trang.</p>
      <form
        aria-busy={pending}
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy.current || !password) return;
          busy.current = true;
          setPending(true);
          setError('');
          try {
            await reauthenticate(password);
          } catch (cause) {
            setError(
              // The server answers a wrong password and a locked account with the same 401.
              cause instanceof ApiError && cause.status === 401 && cause.errorCode
                ? 'Mật khẩu chưa đúng hoặc tài khoản đang bị khóa. Hãy kiểm tra rồi thử lại.'
                : cause instanceof Error
                  ? cause.message
                  : 'Chưa đăng nhập được. Hãy thử lại.',
            );
          } finally {
            busy.current = false;
            setPending(false);
            setPassword('');
          }
        }}
      >
        <label className="field">
          Địa chỉ email
          <input
            className="input"
            type="email"
            autoComplete="username"
            readOnly
            value={session?.user.email ?? ''}
          />
        </label>
        <PasswordField
          label="Mật khẩu"
          name="reauthenticate-password"
          autoComplete="current-password"
          value={password}
          disabled={pending}
          onChange={setPassword}
        />
        <p className="muted reauthenticate-google">
          Nếu bạn chỉ đăng nhập bằng Google và chưa đặt mật khẩu, hãy về trang đăng nhập.
        </p>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          <button
            type="button"
            className="button button-secondary"
            disabled={pending}
            onClick={discardExpiredSession}
          >
            Bỏ bản nhập và về trang đăng nhập
          </button>
          <button type="submit" className="button button-primary" disabled={pending || !password}>
            {pending ? 'Đang đăng nhập…' : 'Đăng nhập lại'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
