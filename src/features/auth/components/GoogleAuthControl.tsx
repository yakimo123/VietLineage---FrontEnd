import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError } from '@/shared/api/client';
import { appConfig } from '@/shared/config/env';
import { authApi } from '../api/auth-api';
import {
  authenticationDestination,
  authenticationPath,
  googleLinkPasswordMaxLength,
} from '../schemas';
import { useSession } from '../session';
import { useAuthAttempt, type AuthAttempt } from '../use-auth-attempt';
import { GoogleSignInButton } from './GoogleSignInButton';

export function GoogleAuthControl({
  intent,
  returnTo,
}: {
  intent: 'login' | 'register';
  returnTo: string | null;
}) {
  const navigate = useNavigate();
  const { signIn } = useSession();
  const beginAttempt = useAuthAttempt();
  const popupAttempt = useRef<AuthAttempt | null>(null);
  const linkAttempt = useRef<{ credential: string; attempt: AuthAttempt } | null>(null);
  const requestInProgress = useRef(false);
  const [pending, setPending] = useState(false);
  const [conflict, setConflict] = useState<'link' | 'existing' | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(
    () => () => {
      popupAttempt.current = null;
      linkAttempt.current = null;
    },
    [],
  );

  async function authenticate(credential: string, attempt: AuthAttempt, password?: string) {
    if (requestInProgress.current || !attempt.isCurrent()) return;
    const linking = password !== undefined;
    requestInProgress.current = true;
    setPending(true);
    setFeedback(null);
    try {
      const user = linking
        ? await authApi.googleLink(credential, password)
        : await authApi.googleLogin(credential);
      if (!attempt.isCurrent()) return;
      linkAttempt.current = null;
      signIn(user);
      void navigate(authenticationDestination(user, returnTo), { replace: true });
    } catch (error) {
      if (!attempt.isCurrent()) return;
      if (error instanceof ApiError) {
        if (!linking && error.errorCode === 'GOOGLE_ACCOUNT_LINK_REQUIRED') {
          linkAttempt.current = { credential, attempt };
          setConflict('link');
          return;
        }
        if (!linking && error.errorCode === 'DUPLICATE_RESOURCE') {
          setConflict('existing');
          setFeedback(
            'Email này đã có tài khoản VietLineage. Hãy đăng nhập bằng mật khẩu đã đăng ký.',
          );
          return;
        }
        if (linking && error.errorCode === 'GOOGLE_LINK_INVALID_PASSWORD') {
          setFeedback('Mật khẩu VietLineage chưa đúng. Vui lòng nhập lại.');
          return;
        }
        if (linking && error.status === 401) {
          linkAttempt.current = null;
          setConflict('existing');
          setFeedback(
            'Phiên xác thực Google đã hết hạn hoặc không hợp lệ. Hãy chọn lại tài khoản Google.',
          );
          return;
        }
        if (linking && error.errorCode === 'GOOGLE_ACCOUNT_ALREADY_LINKED') {
          linkAttempt.current = null;
          setConflict('existing');
          setFeedback('Không thể liên kết Google này. Hãy đăng nhập bằng phương thức đã dùng.');
          return;
        }
        if (linking && error.status === 403) {
          linkAttempt.current = null;
          setConflict('existing');
          setFeedback('Hãy xác minh email VietLineage trước khi liên kết Google.');
          return;
        }
        setFeedback(error.message);
        return;
      }
      setFeedback('Chưa hoàn tất xác thực Google. Vui lòng thử lại.');
    } finally {
      requestInProgress.current = false;
      setPending(false);
    }
  }

  return (
    <div className="google-auth-inline">
      {conflict === 'link' ? (
        <form
          className="oauth-link-form google-link-panel"
          aria-busy={pending}
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const password = new FormData(form).get('currentPassword');
            form.reset();
            const current = linkAttempt.current;
            if (!current?.attempt.isCurrent() || typeof password !== 'string') return;
            void authenticate(current.credential, current.attempt, password);
          }}
        >
          <p>
            Email này đã có tài khoản VietLineage. Nhập mật khẩu của tài khoản VietLineage để xác
            nhận liên kết Google.
          </p>
          <div className="field">
            <label htmlFor="google-link-password">Mật khẩu VietLineage</label>
            <input
              className="input"
              id="google-link-password"
              name="currentPassword"
              type="password"
              autoComplete="current-password"
              autoFocus
              maxLength={googleLinkPasswordMaxLength}
              required
              disabled={pending}
            />
          </div>
          {feedback && (
            <p role="alert" className="field-error auth-feedback">
              {feedback}
            </p>
          )}
          <button type="submit" className="button button-primary full-width" disabled={pending}>
            {pending ? 'Đang liên kết…' : 'Liên kết Google và đăng nhập'}
          </button>
          <button
            type="button"
            className="button button-secondary full-width"
            disabled={pending}
            onClick={() => {
              linkAttempt.current = null;
              setConflict(null);
              setFeedback(null);
            }}
          >
            Chọn tài khoản Google khác
          </button>
          {intent === 'register' && (
            <Link className="text-link" to={authenticationPath('/login', returnTo)}>
              Đăng nhập bằng email và mật khẩu
            </Link>
          )}
        </form>
      ) : (
        <>
          {feedback && (
            <p role="alert" className="field-error auth-feedback">
              {feedback}
            </p>
          )}
          <GoogleSignInButton
            clientId={appConfig.googleOAuthClientId}
            intent={intent}
            pending={pending}
            onStart={() => {
              if (requestInProgress.current) return;
              setConflict(null);
              setFeedback(null);
              popupAttempt.current = beginAttempt();
            }}
            onCredential={(credential) => {
              const attempt = popupAttempt.current ?? beginAttempt();
              popupAttempt.current = null;
              void authenticate(credential, attempt);
            }}
          />
          {conflict === 'existing' && intent === 'register' && (
            <Link
              className="text-link google-signin-status"
              to={authenticationPath('/login', returnTo)}
            >
              Đăng nhập bằng email và mật khẩu
            </Link>
          )}
        </>
      )}
    </div>
  );
}
