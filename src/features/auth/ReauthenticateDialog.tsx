import { useEffect, useRef, useState } from 'react';
import { cycleDialogFocus, useLockedDialogFocus } from '@/shared/lib/dialog-focus';
import { PasswordField } from './components/AuthPanel';
import { useSession } from './session';
import './auth.css';

export function ReauthenticateDialog() {
  const { session, reauthenticate, discardExpiredSession } = useSession();
  const dialog = useRef<HTMLDialogElement>(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  useLockedDialogFocus(dialog, pending);
  useEffect(() => {
    const previousFocus = document.activeElement;
    dialog.current?.querySelector<HTMLInputElement>('input[type=password]')?.focus();
    return () => {
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, []);
  return (
    <div className="reauthenticate-overlay">
      <dialog
        open
        ref={dialog}
        className="info-dialog reauthenticate-dialog"
        aria-modal="true"
        aria-labelledby="reauthenticate-title"
        tabIndex={-1}
        onKeyDown={cycleDialogFocus}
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
                cause instanceof Error ? cause.message : 'Chưa đăng nhập được. Hãy thử lại.',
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
    </div>
  );
}
