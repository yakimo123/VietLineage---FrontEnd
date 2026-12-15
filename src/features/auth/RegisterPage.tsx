import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Mail, UserRound } from 'lucide-react';
import { AuthPanel, PasswordField, ProviderLinks } from './components/AuthPanel';
import {
  authenticationDestination,
  authenticationPath,
  firstFieldErrors,
  registerSchema,
} from './schemas';
import { authApi } from './api/auth-api';
import { isMockMode } from '@/shared/config/env';
import { ApiError } from '@/shared/api/client';
import { useSession } from './session';
import { focusFirstInvalidControl } from './form-focus';
import { useAuthAttempt } from './use-auth-attempt';
import { emailHandoff } from './email-handoff';
import type { RegisterInput } from './schemas';

export function RegisterPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { signIn } = useSession();
  const [values, setValues] = useState({
    fullName: '',
    email: '',
    password: '',
    confirmPassword: '',
    terms: false,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const beginAttempt = useAuthAttempt();
  const [submittedEmail, setSubmittedEmail] = useState('');
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState('');
  const inFlight = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Credentials live only in this form/request, never in shared mutation variables or results.
  async function register(input: RegisterInput, returnTo: string | null) {
    if (inFlight.current) return;
    inFlight.current = true;
    const attempt = beginAttempt();
    setPending(true);
    setFailure('');
    try {
      const result = await authApi.register(input);
      if (!attempt.isCurrent()) return;
      setValues((previous) => ({ ...previous, password: '', confirmPassword: '' }));
      if (!result.verificationRequired && result.user) {
        signIn(result.user);
        navigate(authenticationDestination(result.user, returnTo), { replace: true });
      } else {
        setSubmittedEmail(input.email);
      }
    } catch (error) {
      if (!attempt.isCurrent()) return;
      if (
        error instanceof ApiError &&
        error.status === 409 &&
        error.errorCode === 'DUPLICATE_RESOURCE'
      )
        setErrors({ email: 'Email này đã có tài khoản. Đăng nhập hoặc chọn Quên mật khẩu.' });
      else
        setFailure(
          error instanceof Error ? error.message : 'Chưa tạo được tài khoản. Hãy thử lại.',
        );
    } finally {
      inFlight.current = false;
      if (mounted.current) setPending(false);
    }
  }
  const change = (key: keyof typeof values, value: string | boolean) => {
    setValues((previous) => ({ ...previous, [key]: value }));
    if (errors[key]) setErrors((previous) => ({ ...previous, [key]: '' }));
  };
  return (
    <AuthPanel>
      {submittedEmail ? (
        <section className="auth-success" role="status">
          <CheckCircle2 size={42} />
          <h1>Kiểm tra hộp thư của bạn</h1>
          <p>
            Nhập mã OTP 6 số được gửi đến địa chỉ email đăng ký để tiếp tục. Nếu chưa nhận được,
            dùng chức năng gửi lại mã ở bước xác minh.
          </p>
          <Link
            className="button button-primary full-width"
            to={authenticationPath('/verify-email', params.get('returnTo'))}
            state={emailHandoff('verify-email', submittedEmail)}
          >
            Tiếp tục xác minh email
          </Link>
          <Link className="text-link" to={authenticationPath('/login', params.get('returnTo'))}>
            Quay lại đăng nhập
          </Link>
        </section>
      ) : (
        <>
          <p className="eyebrow centered">Bắt đầu hành trình</p>
          <h1 className="auth-title">Tạo tài khoản</h1>
          <p className="login-subtitle">
            Đăng ký để xây dựng, khám phá và gìn giữ gia phả của gia đình bạn.
          </p>
          <form
            noValidate
            aria-busy={pending}
            onSubmit={(event) => {
              event.preventDefault();
              if (pending) return;
              const parsed = registerSchema.safeParse(values);
              if (!parsed.success) {
                setErrors(firstFieldErrors(parsed.error.issues));
                focusFirstInvalidControl(event.currentTarget);
                return;
              }
              setErrors({});
              void register(parsed.data, params.get('returnTo'));
            }}
          >
            <div className="field">
              <label htmlFor="register-full-name">Họ và tên</label>
              <div className="login-input">
                <UserRound size={18} aria-hidden="true" />
                <input
                  id="register-full-name"
                  className="input"
                  autoComplete="name"
                  value={values.fullName}
                  onChange={(event) => change('fullName', event.target.value)}
                  maxLength={100}
                  disabled={pending}
                  aria-invalid={!!errors.fullName}
                  aria-describedby={errors.fullName ? 'register-full-name-error' : undefined}
                  placeholder="Nhập họ và tên đầy đủ"
                />
              </div>
              {errors.fullName && (
                <span id="register-full-name-error" className="field-error" role="alert">
                  {errors.fullName}
                </span>
              )}
            </div>
            <div className="field">
              <label htmlFor="register-email">Địa chỉ email</label>
              <div className="login-input">
                <Mail size={18} aria-hidden="true" />
                <input
                  id="register-email"
                  className="input"
                  type="email"
                  autoComplete="email"
                  value={values.email}
                  onChange={(event) => change('email', event.target.value)}
                  maxLength={254}
                  disabled={pending}
                  aria-invalid={!!errors.email}
                  aria-describedby={errors.email ? 'register-email-error' : undefined}
                  placeholder="tenban@example.com"
                />
              </div>
              {errors.email && (
                <span id="register-email-error" className="field-error" role="alert">
                  {errors.email}
                </span>
              )}
            </div>
            <PasswordField
              label="Mật khẩu"
              name="register-password"
              error={errors.password}
              value={values.password}
              onChange={(value) => change('password', value)}
              disabled={pending}
            />
            <p className="auth-help">Ít nhất 8 ký tự, gồm chữ hoa, chữ thường và chữ số.</p>
            <PasswordField
              label="Xác nhận mật khẩu"
              name="register-confirm"
              error={errors.confirmPassword}
              value={values.confirmPassword}
              onChange={(value) => change('confirmPassword', value)}
              disabled={pending}
            />
            <label className="checkbox-row">
              <input
                type="checkbox"
                id="register-terms"
                checked={values.terms}
                disabled={pending}
                onChange={(event) => change('terms', event.target.checked)}
                aria-invalid={!!errors.terms}
                aria-describedby={errors.terms ? 'register-terms-error' : undefined}
              />
              <span>
                Tôi đồng ý với{' '}
                <Link to="/legal/terms" target="_blank" rel="noopener noreferrer">
                  Điều khoản sử dụng<span className="sr-only"> (mở trong tab mới)</span>
                </Link>{' '}
                và{' '}
                <Link to="/legal/privacy" target="_blank" rel="noopener noreferrer">
                  Chính sách quyền riêng tư<span className="sr-only"> (mở trong tab mới)</span>
                </Link>
                .
              </span>
            </label>
            {errors.terms && (
              <span id="register-terms-error" className="field-error">
                {errors.terms}
              </span>
            )}
            {failure && (
              <p role="alert" className="field-error auth-feedback">
                {failure}
              </p>
            )}
            <button className="button button-primary full-width" disabled={pending}>
              {pending ? 'Đang xử lý…' : 'Tạo tài khoản'}
            </button>
            {isMockMode && (
              <p className="login-demo-note">
                Tài khoản dùng thử được lưu riêng trên trình duyệt này, chưa đồng bộ máy chủ. Hãy
                dùng email và mật khẩu thử, không dùng thông tin quan trọng.
              </p>
            )}
          </form>
          <ProviderLinks intent="register" />
          <p className="login-register">
            Đã có tài khoản?{' '}
            <Link to={authenticationPath('/login', params.get('returnTo'))}>Đăng nhập</Link>
          </p>
        </>
      )}
    </AuthPanel>
  );
}
