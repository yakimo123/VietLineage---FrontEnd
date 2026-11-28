import { useEffect, useRef } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { ArrowLeft, ExternalLink, LockKeyhole, ShieldCheck } from 'lucide-react';
import { Brand } from '@/shared/ui';
import { appConfig, isMockMode } from '@/shared/config/env';
import { GoogleMark } from './components/AuthPanel';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { authApi } from './api/auth-api';
import { getOAuthConfigurationIssue } from './api/oauth-config';
import { authenticationDestination, authenticationPath } from './schemas';
import { useSession } from './session';
import { useAuthAttempt, type AuthAttempt } from './use-auth-attempt';
import './auth.css';

export function OAuthPage({ intent }: { intent: 'login' | 'register' }) {
  const { provider } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { signIn } = useSession();
  const back = authenticationPath(
    intent === 'login' ? '/login' : '/register',
    params.get('returnTo'),
  );
  const action = intent === 'login' ? 'Đăng nhập' : 'Đăng ký';
  const beginAttempt = useAuthAttempt();
  const attempt = useRef<AuthAttempt | null>(null);
  const mutation = useMutation({
    mutationFn: async (input: {
      credential: string;
      attempt: AuthAttempt;
      returnTo: string | null;
    }) => {
      if (!input.attempt.isCurrent()) throw new Error('Yêu cầu xác thực trước đã kết thúc.');
      return authApi.googleLogin(input.credential);
    },
    onSuccess: (user, input) => {
      if (!input.attempt.isCurrent()) return;
      signIn(user);
      void navigate(authenticationDestination(user, input.returnTo), { replace: true });
    },
  });
  if (provider !== 'google')
    return (
      <main className="oauth-page">
        <Brand />
        <h1>Nhà cung cấp không được hỗ trợ</h1>
        <Link to={back}>Quay lại</Link>
      </main>
    );
  const configurationIssue = getOAuthConfigurationIssue(provider);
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
          {configurationIssue && (
            <p className="oauth-unavailable" role="status">
              {configurationIssue}
            </p>
          )}
          {mutation.error && (
            <p role="alert" className="field-error">
              {mutation.error.message}
            </p>
          )}
          {configurationIssue ? (
            <button className="button button-primary full-width" disabled>
              Tiếp tục với Google <ExternalLink size={17} />
            </button>
          ) : (
            <GoogleSignInButton
              clientId={appConfig.googleOAuthClientId}
              pending={mutation.isPending}
              onStart={() => {
                if (!mutation.isPending) attempt.current = beginAttempt();
              }}
              onCredential={(credential) => {
                const currentAttempt = attempt.current;
                attempt.current = null;
                if (!currentAttempt?.isCurrent()) return;
                mutation.mutate({
                  credential,
                  attempt: currentAttempt,
                  returnTo: params.get('returnTo'),
                });
              }}
            />
          )}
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
