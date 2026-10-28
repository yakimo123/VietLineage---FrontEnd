import { useEffect, useRef, useState, type RefObject } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, ShieldCheck } from 'lucide-react';
import { z } from 'zod';
import { authApi } from './api/auth-api';
import { AuthPanel, PasswordField } from './components/AuthPanel';
import { authenticationPath, passwordSchema } from './schemas';
import { focusFirstInvalidControl } from './form-focus';
import { emailHandoff, readEmailHandoff } from './email-handoff';

const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());
const otpSchema = z.string().regex(/^\d{6}$/);
const newPasswordSchema = z
  .object({
    password: passwordSchema.max(100, 'Mật khẩu không được quá 100 ký tự.'),
    confirmPassword: z.string().max(100, 'Mật khẩu không được quá 100 ký tự.'),
  })
  .refine((values) => values.password === values.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Mật khẩu xác nhận chưa trùng khớp.',
  });
const resendDelay = 60_000;

/** Never retain OTP/reset responses in the shared query or mutation cache. */
function useRecoveryRequest() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const mounted = useRef(false);
  const inFlight = useRef(false);
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);
  async function run<T>(request: () => Promise<T>, onSuccess: (result: T) => void) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError('');
    try {
      const result = await request();
      if (mounted.current) onSuccess(result);
    } catch (failure) {
      if (mounted.current)
        setError(
          failure instanceof Error ? failure.message : 'Yêu cầu chưa hoàn tất. Hãy thử lại.',
        );
    } finally {
      inFlight.current = false;
      if (mounted.current) setPending(false);
    }
  }
  return { pending, error, errorRef, run, clearError: () => setError('') };
}

function useDeadline(deadline: number) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!deadline) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [deadline]);
  return Math.max(0, Math.ceil((deadline - now) / 1_000));
}

function EmailField({
  value,
  onChange,
  disabled,
  error,
  inputRef,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  error?: string;
  inputRef?: RefObject<HTMLInputElement | null>;
}) {
  return (
    <div className="field">
      <label htmlFor="api-recovery-email">Địa chỉ email đã đăng ký</label>
      <input
        id="api-recovery-email"
        ref={inputRef}
        className="input"
        type="email"
        autoComplete="email"
        maxLength={254}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        placeholder="tenban@example.com"
        aria-invalid={!!error}
        aria-describedby={error ? 'api-recovery-email-error' : undefined}
      />
      {error && (
        <span id="api-recovery-email-error" className="field-error">
          {error}
        </span>
      )}
    </div>
  );
}

function OtpField({
  value,
  onChange,
  disabled,
  error,
  inputRef,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  error?: string;
  inputRef?: RefObject<HTMLInputElement | null>;
}) {
  return (
    <div className="field">
      <label htmlFor="api-recovery-otp">Mã xác minh 6 chữ số</label>
      <input
        id="api-recovery-otp"
        ref={inputRef}
        className="input"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        maxLength={6}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Nhập mã trong email"
        aria-invalid={!!error}
        aria-describedby={error ? 'api-recovery-otp-error' : 'api-recovery-otp-help'}
      />
      {error && (
        <span id="api-recovery-otp-error" className="field-error">
          {error}
        </span>
      )}
      <small id="api-recovery-otp-help" className="muted">
        Mã có hiệu lực 5 phút. Chỉ sử dụng mã mới nhất và không chia sẻ với người khác.
      </small>
    </div>
  );
}

export function ApiVerifyEmailPage() {
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const handoffEmail = readEmailHandoff(location.state, 'verify-email');
  const [email, setEmail] = useState(() => handoffEmail);
  const [otp, setOtp] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState(false);
  const [notice, setNotice] = useState('');
  const [resendAt, setResendAt] = useState(0);
  const cooldown = useDeadline(resendAt);
  const request = useRecoveryRequest();
  const heading = useRef<HTMLHeadingElement>(null);
  const emailInput = useRef<HTMLInputElement>(null);
  const otpInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (handoffEmail) otpInput.current?.focus();
  }, [handoffEmail]);
  useEffect(() => {
    if (done) heading.current?.focus();
  }, [done]);

  function clearHandoff() {
    if (handoffEmail)
      navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
  }

  function validate(form: HTMLFormElement, withOtp: boolean) {
    const issues: Record<string, string> = {};
    const parsedEmail = emailSchema.safeParse(email);
    if (!parsedEmail.success) issues.email = 'Nhập địa chỉ email hợp lệ.';
    if (withOtp && !otpSchema.safeParse(otp).success)
      issues.otp = 'Nhập đủ 6 chữ số trong email xác minh.';
    setErrors(issues);
    if (Object.keys(issues).length) {
      focusFirstInvalidControl(form);
      return null;
    }
    return parsedEmail.success ? parsedEmail.data : null;
  }

  return (
    <AuthPanel photoTitle="Bảo vệ ký ức bằng một tài khoản tin cậy.">
      {done ? (
        <section className="auth-success" role="status">
          <CheckCircle2 size={42} />
          <h1 ref={heading} tabIndex={-1} className="auth-title">
            Email đã được xác minh
          </h1>
          <p>Bạn có thể đăng nhập để tiếp tục hành trình gìn giữ cội nguồn.</p>
          <Link
            className="button button-primary full-width"
            to={authenticationPath('/login', params.get('returnTo'))}
            state={emailHandoff('login-email', email)}
          >
            Đăng nhập tài khoản
          </Link>
        </section>
      ) : (
        <>
          <p className="eyebrow centered">Bảo mật tài khoản</p>
          <h1 className="auth-title">Xác minh email</h1>
          <p className="login-subtitle">
            {handoffEmail
              ? 'Email của bạn đã được điền sẵn. Nhập mã xác minh trong hộp thư để tiếp tục.'
              : 'Nhập email đăng ký và mã xác minh trong hộp thư. Kiểm tra cả mục thư rác.'}
          </p>
          <form
            noValidate
            aria-busy={request.pending}
            onSubmit={(event) => {
              event.preventDefault();
              if (request.pending) return;
              const validEmail = validate(event.currentTarget, true);
              if (!validEmail) return;
              setNotice('');
              void request.run(
                () => authApi.verifyEmail({ email: validEmail, otp }),
                () => {
                  setEmail(validEmail);
                  setOtp('');
                  setDone(true);
                  clearHandoff();
                },
              );
            }}
          >
            <EmailField
              value={email}
              inputRef={emailInput}
              onChange={(value) => {
                clearHandoff();
                setEmail(value);
                setOtp('');
                setErrors({});
                setNotice('');
                request.clearError();
              }}
              disabled={request.pending}
              error={errors.email}
            />
            {handoffEmail && (
              <button
                type="button"
                className="text-link auth-change-email"
                disabled={request.pending}
                onClick={() => {
                  clearHandoff();
                  setOtp('');
                  setErrors({});
                  setNotice('');
                  request.clearError();
                  emailInput.current?.focus();
                  emailInput.current?.select();
                }}
              >
                Đổi email
              </button>
            )}
            <OtpField
              inputRef={otpInput}
              value={otp}
              onChange={setOtp}
              disabled={request.pending}
              error={errors.otp}
            />
            {notice && (
              <p role="status" className="login-message">
                {notice}
              </p>
            )}
            {request.error && (
              <p
                ref={request.errorRef}
                tabIndex={-1}
                role="alert"
                className="field-error auth-feedback"
              >
                {request.error}
              </p>
            )}
            <button className="button button-primary full-width" disabled={request.pending}>
              {request.pending ? 'Đang xử lý…' : 'Xác minh email'}
            </button>
            <button
              type="button"
              className="button button-secondary full-width"
              disabled={request.pending || cooldown > 0}
              onClick={(event) => {
                const form = event.currentTarget.form;
                if (!form) return;
                const validEmail = validate(form, false);
                if (!validEmail) return;
                setNotice('');
                void request.run(
                  () => authApi.resendVerificationOtp(validEmail),
                  () => {
                    setOtp('');
                    setResendAt(Date.now() + resendDelay);
                    setNotice(
                      'Yêu cầu đã được tiếp nhận. Nếu tài khoản cần xác minh, hãy kiểm tra hộp thư để lấy mã mới.',
                    );
                  },
                );
              }}
            >
              {cooldown > 0 ? `Gửi lại sau ${cooldown} giây` : 'Gửi lại mã xác minh'}
            </button>
          </form>
        </>
      )}
      <div className="notice auth-security">
        <ShieldCheck size={22} />
        <p>
          Mã xác minh có thời hạn và chỉ được nhập sai vài lần. Nếu chưa thấy email, hãy kiểm tra
          hộp thư rác hoặc gửi lại mã.
        </p>
      </div>
    </AuthPanel>
  );
}

function ApiPasswordRecovery({ directReset = false }: { directReset?: boolean }) {
  const [params] = useSearchParams();
  const [step, setStep] = useState<'email' | 'otp' | 'password' | 'done'>(
    directReset ? 'otp' : 'email',
  );
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState('');
  const [resendAt, setResendAt] = useState(0);
  const [tokenExpiresAt, setTokenExpiresAt] = useState(0);
  const resetToken = useRef('');
  const cooldown = useDeadline(resendAt);
  const tokenRemaining = useDeadline(tokenExpiresAt);
  const request = useRecoveryRequest();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, [step]);
  useEffect(
    () => () => {
      resetToken.current = '';
    },
    [],
  );
  useEffect(() => {
    if (tokenExpiresAt && !tokenRemaining) resetToken.current = '';
  }, [tokenExpiresAt, tokenRemaining]);

  function restart() {
    resetToken.current = '';
    setTokenExpiresAt(0);
    setPassword('');
    setConfirmation('');
    setOtp('');
    setErrors({});
    setNotice('');
    request.clearError();
    setStep('email');
  }
  function validateEmail(form: HTMLFormElement) {
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) {
      setErrors({ email: 'Nhập địa chỉ email hợp lệ.' });
      focusFirstInvalidControl(form);
      return null;
    }
    setErrors({});
    return parsed.data;
  }
  function sendOtp(form: HTMLFormElement) {
    if (request.pending || cooldown > 0) return;
    const validEmail = validateEmail(form);
    if (!validEmail) return;
    setNotice('');
    void request.run(
      () => authApi.forgotPassword(validEmail),
      () => {
        setEmail(validEmail);
        setOtp('');
        setResendAt(Date.now() + resendDelay);
        setNotice(
          'Yêu cầu đã được tiếp nhận. Nếu email thuộc một tài khoản, mã khôi phục sẽ được gửi đến hộp thư.',
        );
        setStep('otp');
      },
    );
  }
  const title =
    step === 'email'
      ? 'Quên mật khẩu?'
      : step === 'otp'
        ? 'Xác minh mã khôi phục'
        : step === 'password'
          ? 'Tạo mật khẩu mới'
          : 'Đã cập nhật mật khẩu';

  return (
    <AuthPanel
      photoTitle="Tiếp tục hành trình gìn giữ cội nguồn."
      photoText="Khôi phục quyền truy cập và bảo vệ những tư liệu, ký ức của gia đình bạn."
    >
      <p className="eyebrow centered">Khôi phục tài khoản</p>
      <h1 ref={heading} tabIndex={-1} className="auth-title">
        {title}
      </h1>
      {step === 'done' ? (
        <section className="auth-success" role="status">
          <CheckCircle2 size={42} />
          <p>Mật khẩu đã được cập nhật. Hãy đăng nhập lại bằng mật khẩu mới.</p>
          <Link
            className="button button-primary full-width"
            to={authenticationPath('/login', params.get('returnTo'))}
          >
            Quay lại đăng nhập
          </Link>
        </section>
      ) : (
        <>
          <p className="login-subtitle">
            {step === 'email'
              ? 'Nhập email đã đăng ký để yêu cầu mã khôi phục.'
              : step === 'otp'
                ? 'Nhập email và mã 6 chữ số được gửi qua email. Nếu chưa có mã, chọn gửi mã khôi phục.'
                : 'Mã khôi phục đã được xác nhận. Đặt mật khẩu mới trước khi phiên khôi phục hết hạn.'}
          </p>
          <form
            noValidate
            aria-busy={request.pending}
            onSubmit={(event) => {
              event.preventDefault();
              if (request.pending) return;
              if (step === 'email') {
                sendOtp(event.currentTarget);
                return;
              }
              if (step === 'otp') {
                const validEmail = validateEmail(event.currentTarget);
                if (!validEmail) return;
                if (!otpSchema.safeParse(otp).success) {
                  setErrors({ otp: 'Nhập đủ 6 chữ số trong email khôi phục.' });
                  focusFirstInvalidControl(event.currentTarget);
                  return;
                }
                setNotice('');
                void request.run(
                  () => authApi.verifyResetOtp({ email: validEmail, otp }),
                  (result) => {
                    resetToken.current = result.resetToken;
                    setTokenExpiresAt(Date.now() + result.expiresIn * 1_000);
                    setOtp('');
                    setStep('password');
                  },
                );
                return;
              }
              const parsed = newPasswordSchema.safeParse({
                password,
                confirmPassword: confirmation,
              });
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
              if (!resetToken.current || Date.now() >= tokenExpiresAt) {
                resetToken.current = '';
                setTokenExpiresAt(Date.now());
                return;
              }
              void request.run(
                () => authApi.resetPassword({ ...parsed.data, token: resetToken.current }),
                () => {
                  resetToken.current = '';
                  setPassword('');
                  setConfirmation('');
                  setStep('done');
                },
              );
            }}
          >
            {step !== 'password' && (
              <EmailField
                value={email}
                onChange={(value) => {
                  setEmail(value);
                  setOtp('');
                  setNotice('');
                  request.clearError();
                }}
                disabled={request.pending}
                error={errors.email}
              />
            )}
            {step === 'otp' && (
              <OtpField
                value={otp}
                onChange={setOtp}
                disabled={request.pending}
                error={errors.otp}
              />
            )}
            {step === 'password' && (
              <>
                <PasswordField
                  label="Mật khẩu mới"
                  name="api-new-password"
                  value={password}
                  onChange={setPassword}
                  error={errors.password}
                  disabled={request.pending || tokenRemaining === 0}
                />
                <p className="auth-help">Từ 8–100 ký tự, gồm chữ hoa, chữ thường và chữ số.</p>
                <PasswordField
                  label="Xác nhận mật khẩu mới"
                  name="api-confirm-password"
                  value={confirmation}
                  onChange={setConfirmation}
                  error={errors.confirmPassword}
                  disabled={request.pending || tokenRemaining === 0}
                />
                <p
                  className={tokenRemaining ? 'muted' : 'field-error'}
                  role={tokenRemaining ? undefined : 'alert'}
                >
                  {tokenRemaining
                    ? `Phiên khôi phục còn khoảng ${Math.ceil(tokenRemaining / 60)} phút. Không tải lại trang trước khi hoàn tất.`
                    : 'Phiên khôi phục đã hết hạn. Hãy yêu cầu mã mới để tiếp tục.'}
                </p>
              </>
            )}
            {notice && (
              <p role="status" className="login-message">
                {notice}
              </p>
            )}
            {request.error && (
              <p
                ref={request.errorRef}
                tabIndex={-1}
                role="alert"
                className="field-error auth-feedback"
              >
                {request.error}
              </p>
            )}
            <button
              className="button button-primary full-width"
              disabled={
                request.pending ||
                (step === 'email' && cooldown > 0) ||
                (step === 'password' && tokenRemaining === 0)
              }
            >
              {request.pending
                ? 'Đang xử lý…'
                : step === 'email'
                  ? cooldown > 0
                    ? `Gửi lại sau ${cooldown} giây`
                    : 'Gửi mã khôi phục'
                  : step === 'otp'
                    ? 'Xác nhận mã khôi phục'
                    : 'Cập nhật mật khẩu'}
            </button>
            {step === 'otp' && (
              <button
                type="button"
                className="button button-secondary full-width"
                disabled={request.pending || cooldown > 0}
                onClick={(event) => {
                  if (event.currentTarget.form) sendOtp(event.currentTarget.form);
                }}
              >
                {cooldown > 0 ? `Gửi lại sau ${cooldown} giây` : 'Gửi lại mã khôi phục'}
              </button>
            )}
            {step !== 'email' && (
              <button
                type="button"
                className="button button-ghost full-width"
                disabled={request.pending}
                onClick={restart}
              >
                {step === 'password' && tokenRemaining === 0
                  ? 'Yêu cầu mã khôi phục mới'
                  : 'Bắt đầu lại với email'}
              </button>
            )}
          </form>
        </>
      )}
      <div className="notice auth-security">
        <ShieldCheck size={22} />
        <p>
          Mã đặt lại mật khẩu có thời hạn và chỉ được gửi tới email của bạn. Đừng chia sẻ mã với
          người khác; hãy tự nhập mã từ email, trang không lấy mã từ đường dẫn.
        </p>
      </div>
    </AuthPanel>
  );
}

export function ApiForgotPasswordPage() {
  return <ApiPasswordRecovery />;
}

export function ApiResetPasswordPage() {
  return <ApiPasswordRecovery directReset />;
}
