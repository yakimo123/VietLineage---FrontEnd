import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { z } from 'zod';
import { Link, useSearchParams } from 'react-router-dom';
import { ShieldCheck, CheckCircle2 } from 'lucide-react';
import { AuthPanel, PasswordField } from './components/AuthPanel';
import { authApi } from './api/auth-api';
import { authenticationDestination, authenticationPath, resetSchema } from './schemas';
import { useSession } from './session';
import { isMockMode } from '@/shared/config/env';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const mutation = useMutation({ mutationFn: authApi.forgotPassword });
  return (
    <AuthPanel
      photoTitle="Ký ức gia đình luôn đáng được gìn giữ."
      photoText="Khôi phục quyền truy cập để tiếp tục lưu giữ những câu chuyện qua nhiều thế hệ."
    >
      <p className="eyebrow">Khôi phục tài khoản</p>
      <h1 className="auth-title">Quên mật khẩu?</h1>
      <p className="muted">Nhập địa chỉ email đã đăng ký để nhận liên kết đặt lại mật khẩu.</p>
      {isMockMode && (
        <div className="notice" role="status">
          <p>
            Khôi phục qua email chưa khả dụng khi chưa kết nối máy chủ. Tài khoản thử chỉ được lưu
            trên thiết bị này; không có email khôi phục nào được gửi.
          </p>
        </div>
      )}
      {mutation.isSuccess ? (
        <div className="auth-success" role="status">
          <CheckCircle2 size={40} />
          <h2>Yêu cầu đã được tiếp nhận</h2>
          <p>
            Nếu email thuộc một tài khoản, hướng dẫn khôi phục sẽ được gửi đến hộp thư. Hãy kiểm tra
            cả thư rác.
          </p>
          <button className="button button-ghost" onClick={() => mutation.reset()}>
            Nhập email khác
          </button>
        </div>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!z.email().safeParse(email).success) {
              setError('Nhập địa chỉ email hợp lệ.');
              return;
            }
            setError('');
            mutation.mutate(email);
          }}
          noValidate
        >
          <label className="field">
            Địa chỉ email
            <input
              className="input"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="tenban@example.com"
              aria-invalid={!!error}
            />
            {error && <span className="field-error">{error}</span>}
          </label>
          {mutation.error && (
            <p role="alert" className="field-error">
              {mutation.error.message}
            </p>
          )}
          <button className="button button-primary full-width" disabled={mutation.isPending}>
            {mutation.isPending ? 'Đang xử lý…' : 'Gửi liên kết khôi phục'}
          </button>
        </form>
      )}
      <div className="notice auth-security">
        <ShieldCheck size={22} />
        <p>
          Liên kết khôi phục có thời hạn. Không chia sẻ liên kết với người khác. Hệ thống không tiết
          lộ một email có tài khoản hay không.
        </p>
      </div>
    </AuthPanel>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const mutation = useMutation({ mutationFn: authApi.resetPassword });
  const rules = [
    [password.length >= 8, 'Ít nhất 8 ký tự'],
    [/[A-Z]/.test(password), 'Một chữ cái viết hoa'],
    [/[a-z]/.test(password), 'Một chữ cái viết thường'],
    [/[0-9]/.test(password), 'Một chữ số'],
  ] as const;
  return (
    <AuthPanel
      photoTitle="Tiếp tục hành trình gìn giữ cội nguồn."
      photoText="Thiết lập mật khẩu mới để bảo vệ tài khoản và những tư liệu gia đình được bạn lưu giữ."
    >
      <p className="eyebrow">Bảo mật tài khoản</p>
      <h1 className="auth-title">Đặt lại mật khẩu</h1>
      <p className="muted">Tạo mật khẩu mới cho tài khoản VietLineage.</p>
      {!token ? (
        <div className="notice" role="alert">
          <p>
            Thiếu liên kết khôi phục.{' '}
            <Link to={authenticationPath('/forgot-password', params.get('returnTo'))}>
              Yêu cầu liên kết mới
            </Link>
            .
          </p>
        </div>
      ) : mutation.isSuccess ? (
        <div className="auth-success" role="status">
          <CheckCircle2 size={40} />
          <h2>Đã cập nhật mật khẩu</h2>
          <p>Bạn có thể đăng nhập lại bằng mật khẩu mới.</p>
          <Link
            className="button button-primary"
            to={authenticationPath('/login', params.get('returnTo'))}
          >
            Quay lại đăng nhập
          </Link>
        </div>
      ) : (
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            const parsed = resetSchema.safeParse({ password, confirmPassword: confirmation });
            if (!parsed.success) {
              setErrors(
                Object.fromEntries(
                  parsed.error.issues.map((issue) => [String(issue.path[0]), issue.message]),
                ),
              );
              return;
            }
            setErrors({});
            mutation.mutate({ ...parsed.data, token });
          }}
        >
          <PasswordField
            label="Mật khẩu mới"
            name="new-password"
            value={password}
            onChange={setPassword}
            error={errors.password}
          />
          <ul className="password-rules">
            {rules.map(([ok, label]) => (
              <li key={label} className={ok ? 'satisfied' : ''}>
                {ok ? '✓' : '○'} {label}
              </li>
            ))}
          </ul>
          <PasswordField
            label="Xác nhận mật khẩu mới"
            name="confirm-password"
            value={confirmation}
            onChange={setConfirmation}
            error={errors.confirmPassword}
          />
          {mutation.error && (
            <p role="alert" className="field-error">
              {mutation.error.message}
            </p>
          )}
          <button className="button button-primary full-width" disabled={mutation.isPending}>
            {mutation.isPending ? 'Đang xử lý…' : 'Cập nhật mật khẩu'}
          </button>
        </form>
      )}
      <div className="notice auth-security">
        <ShieldCheck size={22} />
        <p>
          Hiệu lực liên kết và việc mật khẩu có trùng mật khẩu cũ chỉ được backend xác minh. Không
          sử dụng mật khẩu dùng cho tài khoản quan trọng khác.
        </p>
      </div>
    </AuthPanel>
  );
}

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const { session } = useSession();
  const returnTo = params.get('returnTo');
  return (
    <AuthPanel>
      <div className="auth-success">
        <ShieldCheck size={44} />
        <h1 className="auth-title">Xác minh email</h1>
        <p>
          {isMockMode
            ? 'Chưa kết nối dịch vụ gửi email. Tài khoản thử không được đánh dấu là đã xác minh email; bạn vẫn có thể tham gia dòng họ trên thiết bị này.'
            : 'Mở liên kết xác minh được gửi đến hộp thư của bạn. Việc xác minh tài khoản do backend xử lý.'}
        </p>
        {isMockMode && (
          <Link
            className="button button-primary full-width"
            to={session ? authenticationDestination(session.user, returnTo) : '/join'}
          >
            Tiếp tục tham gia dòng họ
          </Link>
        )}
        <Link className="text-link" to={authenticationPath('/login', returnTo)}>
          Quay lại đăng nhập
        </Link>
      </div>
    </AuthPanel>
  );
}
