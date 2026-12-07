import { useEffect } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Brand } from '@/shared/ui';
import { isMockMode } from '@/shared/config/env';
import { authenticationDestination, authenticationPath } from './schemas';
import { useSession } from './session';
import './auth.css';

export function OAuthPage({ intent }: { intent: 'login' | 'register' }) {
  const { provider } = useParams();
  const [params] = useSearchParams();
  const returnTo = params.get('returnTo');
  const back = authenticationPath(intent === 'login' ? '/login' : '/register', returnTo);
  if (provider === 'google') return <Navigate to={back} replace />;
  return (
    <main className="oauth-page">
      <Brand />
      <h1>Nhà cung cấp không được hỗ trợ</h1>
      <Link to={back}>Quay lại</Link>
    </main>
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
