import { useState } from 'react';
import { ArrowLeft, Mail } from 'lucide-react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { Brand } from '@/shared/ui';
import { ApiError } from '@/shared/api/client';
import { useSession } from './session';
import { PasswordField, ProviderLinks } from './components/AuthPanel';
import { authApi } from './api/auth-api';
import { authenticationDestination, authenticationPath, loginSchema } from './schemas';
import { focusFirstInvalidControl } from './form-focus';
import { useAuthAttempt, type AuthAttempt } from './use-auth-attempt';
import type { LoginInput } from './schemas';
import './auth.css';
import { isMockMode } from '@/shared/config/env';
import { readEmailHandoff } from './email-handoff';

export function LoginPage() {
  const { signIn } = useSession();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const location = useLocation();
  const [values, setValues] = useState(() => ({
    identifier: readEmailHandoff(location.state, 'login-email'),
    password: '',
    remember: false,
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const beginAttempt = useAuthAttempt();
  const mutation = useMutation({
    mutationFn: async (input: {
      values: LoginInput;
      returnTo: string | null;
      attempt: AuthAttempt;
    }) => {
      if (!input.attempt.isCurrent()) throw new Error('Yêu cầu đăng nhập trước đã kết thúc.');
      return { user: await authApi.login(input.values), input };
    },
    onSuccess: ({ user, input }) => {
      if (!input.attempt.isCurrent()) return;
      signIn(user, input.values.remember);
      navigate(authenticationDestination(user, input.returnTo), { replace: true });
    },
  });
  return (
    <main className="login-page">
      <Link className="login-back text-link" to="/">
        <ArrowLeft size={17} />
        Về trang chủ
      </Link>
      <div className="login-panel">
        <section className="login-photo">
          <img
            src="/assets/stitch-login-house.jpg"
            alt="Ngôi nhà gỗ truyền thống giữa không gian xanh"
          />
          <div>
            <h1>
              Gìn giữ
              <br />
              cội nguồn.
            </h1>
            <p>Kết nối các thế hệ, lưu giữ câu chuyện và những giá trị gia đình qua thời gian.</p>
          </div>
        </section>
        <section className="login-form-panel">
          <div className="login-brand">
            <Brand />
          </div>
          <h2>Chào mừng trở về</h2>
          <p className="login-subtitle">Đăng nhập để tiếp nối câu chuyện dòng họ.</p>
          {params.get('notice') === 'password' && (
            <p className="auth-feedback login-notice" role="status">
              Mật khẩu đã được đổi. Hãy đăng nhập lại bằng mật khẩu mới.
            </p>
          )}
          <form
            noValidate
            aria-busy={mutation.isPending}
            onSubmit={(event) => {
              event.preventDefault();
              if (mutation.isPending) return;
              const parsed = loginSchema.safeParse(values);
              if (!parsed.success) {
                setErrors(
                  Object.fromEntries(
                    parsed.error.issues.map((issue) => [String(issue.path[0]), issue.message]),
                  ),
                );
                focusFirstInvalidControl(event.currentTarget);
                return;
              }
              setErrors({});
              mutation.mutate({
                values: parsed.data,
                returnTo: params.get('returnTo'),
                attempt: beginAttempt(),
              });
            }}
          >
            <div className="field">
              <label htmlFor="login-identifier">Địa chỉ email</label>
              <div className="login-input">
                <Mail size={18} aria-hidden="true" />
                <input
                  id="login-identifier"
                  className="input"
                  type="email"
                  autoComplete="username"
                  placeholder="Nhập email đã đăng ký"
                  value={values.identifier}
                  onChange={(event) => setValues({ ...values, identifier: event.target.value })}
                  aria-invalid={!!errors.identifier}
                  aria-describedby={errors.identifier ? 'login-identifier-error' : undefined}
                  disabled={mutation.isPending}
                />
              </div>
              {errors.identifier && (
                <span id="login-identifier-error" className="field-error">
                  {errors.identifier}
                </span>
              )}
            </div>
            <PasswordField
              label="Mật khẩu"
              name="login-password"
              value={values.password}
              onChange={(password) => setValues({ ...values, password })}
              error={errors.password}
              autoComplete="current-password"
              disabled={mutation.isPending}
            />
            <div className="login-options">
              <label>
                <input
                  type="checkbox"
                  checked={values.remember}
                  disabled={mutation.isPending || !isMockMode}
                  onChange={(event) => setValues({ ...values, remember: event.target.checked })}
                />
                Ghi nhớ đăng nhập
                {!isMockMode && <span className="login-soon">Đang hoàn thiện</span>}
              </label>
              <Link
                className="login-link"
                to={authenticationPath('/forgot-password', params.get('returnTo'))}
              >
                Quên mật khẩu?
              </Link>
            </div>
            {mutation.error && (
              <p className="field-error auth-feedback" role="alert">
                {mutation.error instanceof ApiError && mutation.error.status === 401
                  ? 'Thông tin đăng nhập không hợp lệ. Vui lòng kiểm tra lại email và mật khẩu.'
                  : mutation.error.message}
              </p>
            )}
            <button className="button button-primary full-width" disabled={mutation.isPending}>
              {mutation.isPending ? 'Đang đăng nhập…' : 'Đăng nhập'}
            </button>
          </form>
          {!isMockMode && (
            <p className="login-demo-note">
              Để giữ an toàn cho tài khoản, bạn sẽ cần đăng nhập lại sau khi tải lại trang hoặc mở
              tab mới.
            </p>
          )}
          <ProviderLinks intent="login" />
          <p className="login-register">
            Chưa có tài khoản?{' '}
            <Link to={authenticationPath('/register', params.get('returnTo'))}>Tạo tài khoản</Link>
          </p>
        </section>
      </div>
      <p className="login-copyright">© 2026 VietLineage · Gìn giữ cội nguồn</p>
    </main>
  );
}
