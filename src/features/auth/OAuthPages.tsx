import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ExternalLink, LockKeyhole, ShieldCheck } from 'lucide-react';
import { Brand } from '@/shared/ui';
import { ApiError } from '@/shared/api/client';
import { appConfig, isMockMode } from '@/shared/config/env';
import { GoogleMark } from './components/AuthPanel';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { authApi } from './api/auth-api';
import { getOAuthConfigurationIssue } from './api/oauth-config';
import {
  authenticationDestination,
  authenticationPath,
  googleLinkPasswordMaxLength,
} from './schemas';
import { useSession } from './session';
import { useAuthAttempt, type AuthAttempt } from './use-auth-attempt';
import './auth.css';

export function OAuthPage({ intent }: { intent: 'login' | 'register' }) {
  const { provider } = useParams();
  const [params] = useSearchParams();
  const location = useLocation();
  const returnTo = params.get('returnTo');
  const back = authenticationPath(intent === 'login' ? '/login' : '/register', returnTo);
  const action = intent === 'login' ? 'Đăng nhập' : 'Đăng ký';
  if (provider !== 'google')
    return (
      <main className="oauth-page">
        <Brand />
        <h1>Nhà cung cấp không được hỗ trợ</h1>
        <Link to={back}>Quay lại</Link>
      </main>
    );
  return (
    <div className="oauth-page">
      <header className="oauth-header">
        <Brand />
        <Link className="button button-secondary" to={back}>
          <ArrowLeft size={18} />
          Quay lại {action.toLocaleLowerCase('vi-VN')}
        </Link>
      </header>
      <main className="oauth-content">
        <section className="oauth-copy">
          <span className="badge badge-gold">
            <ShieldCheck size={16} />
            Xác thực an toàn
          </span>
          <h1>{action} vào VietLineage</h1>
          <p>Tiếp tục bằng tài khoản Google để kết nối với gia phả và dòng họ của bạn.</p>
          <ul className="card oauth-checklist">
            <li>✓ Không chia sẻ mật khẩu Google với VietLineage</li>
            <li>✓ Chỉ sử dụng thông tin được bạn cho phép</li>
            <li>✓ Quyền truy cập dữ liệu gia phả được quản lý riêng</li>
          </ul>
          <p className="small muted">
            Tài khoản chưa liên kết với dòng họ sẽ tiếp tục đến bước tham gia dòng họ.{' '}
            {intent === 'register' &&
              'Bạn cần đọc điều khoản và chính sách trước khi tạo tài khoản.'}
          </p>
        </section>
        <section className="card oauth-handoff">
          <div className="oauth-provider-mark">
            <GoogleMark />
          </div>
          <h2>Tiếp tục với Google</h2>
          <p className="muted">để {action.toLocaleLowerCase('vi-VN')} vào VietLineage</p>
          <div className="notice">
            <LockKeyhole size={21} />
            <p>
              Google mở cửa sổ chọn tài khoản. Mật khẩu Google của bạn chỉ được nhập trên Google.
            </p>
          </div>
          {params.get('error') && (
            <p role="alert" className="field-error">
              Xác thực chưa hoàn tất. Vui lòng thử lại hoặc chọn phương thức khác.
            </p>
          )}
          <GoogleAuthentication key={location.key} returnTo={returnTo} />
          <Link className="text-link" to={back}>
            Hủy
          </Link>
          <p className="small muted">Màn chọn tài khoản và cấp quyền do nhà cung cấp quản lý.</p>
        </section>
      </main>
      <footer className="oauth-footer">
        <Link to="/legal/privacy" target="_blank" rel="noopener noreferrer">
          Chính sách quyền riêng tư<span className="sr-only"> (mở trong tab mới)</span>
        </Link>
        <Link to="/legal/terms" target="_blank" rel="noopener noreferrer">
          Điều khoản sử dụng<span className="sr-only"> (mở trong tab mới)</span>
        </Link>
      </footer>
    </div>
  );
}

function GoogleAuthentication({ returnTo }: { returnTo: string | null }) {
  const navigate = useNavigate();
  const { signIn } = useSession();
  const beginAttempt = useAuthAttempt();
  const popupAttempt = useRef<AuthAttempt | null>(null);
  const linkAttempt = useRef<{ credential: string; attempt: AuthAttempt } | null>(null);
  const requestInProgress = useRef(false);
  const [pending, setPending] = useState(false);
  const [conflict, setConflict] = useState<'link' | 'existing' | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const configurationIssue = getOAuthConfigurationIssue('google');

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

  if (configurationIssue)
    return (
      <>
        <p className="oauth-unavailable" role="status">
          {configurationIssue}
        </p>
        <button className="button button-primary full-width" disabled>
          Tiếp tục với Google <ExternalLink size={17} />
        </button>
      </>
    );

  return (
    <>
      {conflict === 'link' ? (
        <form
          className="oauth-link-form"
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
            <p role="alert" className="field-error">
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
        </form>
      ) : (
        <>
          {feedback && (
            <p role="alert" className="field-error">
              {feedback}
            </p>
          )}
          <GoogleSignInButton
            clientId={appConfig.googleOAuthClientId}
            pending={pending}
            onStart={() => {
              if (requestInProgress.current) return;
              setConflict(null);
              setFeedback(null);
              popupAttempt.current = beginAttempt();
            }}
            onCredential={(credential) => {
              const attempt = popupAttempt.current;
              popupAttempt.current = null;
              if (attempt) void authenticate(credential, attempt);
            }}
          />
        </>
      )}
      {conflict && (
        <Link className="text-link" to={authenticationPath('/login', returnTo)}>
          Đăng nhập bằng email và mật khẩu
        </Link>
      )}
    </>
  );
}

export function OAuthCallbackPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { session, isLoading } = useSession();
  useEffect(() => {
    if (!isMockMode && session && !params.has('error')) {
      void navigate(authenticationDestination(session.user, params.get('returnTo')), {
        replace: true,
      });
    }
  }, [session, navigate, params]);
  return (
    <main className="oauth-callback">
      <Brand />
      <section className="card">
        <h1>Kết quả xác thực</h1>
        {isMockMode ? (
          <p>Chưa kết nối dịch vụ OAuth. Không có tài khoản nào được xác thực.</p>
        ) : params.has('error') ? (
          <p role="alert">
            Bạn đã hủy hoặc nhà cung cấp không cho phép xác thực. Không có thay đổi tài khoản.
          </p>
        ) : isLoading ? (
          <p role="status">Đang kiểm tra đăng nhập…</p>
        ) : !session ? (
          <p role="alert">Không thể xác minh phiên đăng nhập. Vui lòng đăng nhập lại.</p>
        ) : (
          <p role="status">Đang hoàn tất…</p>
        )}
        <Link
          className="button button-secondary"
          to={authenticationPath('/login', params.get('returnTo'))}
        >
          Quay lại đăng nhập
        </Link>
      </section>
    </main>
  );
}
