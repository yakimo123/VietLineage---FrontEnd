import type { ReactNode } from 'react';
import { ArrowLeft, Eye, EyeOff, LockKeyhole } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { Brand } from '@/shared/ui';
import { isMockMode } from '@/shared/config/env';
import '../auth.css';
import { getOAuthConfigurationIssue } from '../api/oauth-config';
import { authenticationPath } from '../schemas';
import { GoogleAuthControl } from './GoogleAuthControl';

export function AuthPanel({
  children,
  photoTitle = 'Gìn giữ câu chuyện của gia đình bạn.',
  photoText = 'Cùng kết nối các thế hệ, lưu giữ ký ức và xây dựng gia phả cho mai sau.',
}: {
  children: ReactNode;
  photoTitle?: string;
  photoText?: string;
}) {
  const [params] = useSearchParams();
  return (
    <main className="login-page auth-page">
      <Link
        className="login-back text-link"
        to={authenticationPath('/login', params.get('returnTo'))}
      >
        <ArrowLeft size={17} />
        Quay lại đăng nhập
      </Link>
      <div className="login-panel">
        <section className="login-photo">
          <img
            src="/assets/stitch-login-house.jpg"
            alt="Nhà thờ họ truyền thống giữa không gian xanh"
          />
          <div>
            <h2>{photoTitle}</h2>
            <p>{photoText}</p>
          </div>
        </section>
        <section className="login-form-panel">
          <div className="login-brand">
            <Brand />
          </div>
          {children}
        </section>
      </div>
      <p className="login-copyright">© 2026 VietLineage · Gìn giữ cội nguồn</p>
    </main>
  );
}

export function PasswordField({
  label,
  name,
  error,
  value,
  onChange,
  autoComplete = 'new-password',
  disabled = false,
}: {
  label: string;
  name: string;
  error?: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete?: string;
  disabled?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      <div className="password-control">
        <LockKeyhole className="auth-field-icon" size={18} aria-hidden="true" />
        <input
          id={name}
          name={name}
          className="input"
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete={autoComplete}
          maxLength={128}
          disabled={disabled}
          aria-invalid={!!error}
          aria-describedby={error ? `${name}-error` : undefined}
        />
        <button
          type="button"
          className="icon-button"
          aria-label={`${visible ? 'Ẩn' : 'Hiện'} ${label.toLocaleLowerCase('vi-VN')}`}
          aria-pressed={visible}
          aria-controls={name}
          disabled={disabled}
          onClick={() => setVisible(!visible)}
        >
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
      {error && (
        <span id={`${name}-error`} className="field-error">
          {error}
        </span>
      )}
    </div>
  );
}

export function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M21.8 12.2c0-.7-.1-1.4-.2-2H12V14h5.5a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.8 3.1-4.3 3.1-7.3Z"
      />
      <path
        fill="#34A853"
        d="M12 22c2.7 0 5-.9 6.7-2.5L15.5 17c-.9.6-2.1 1-3.5 1-2.6 0-4.8-1.8-5.6-4.2H3.1v2.6A10 10 0 0 0 12 22Z"
      />
      <path fill="#FBBC05" d="M6.4 13.8a6 6 0 0 1 0-3.6V7.6H3.1a10 10 0 0 0 0 8.8l3.3-2.6Z" />
      <path
        fill="#EA4335"
        d="M12 6c1.5 0 2.8.5 3.8 1.5l2.9-2.9A9.6 9.6 0 0 0 12 2a10 10 0 0 0-8.9 5.6l3.3 2.6C7.2 7.8 9.4 6 12 6Z"
      />
    </svg>
  );
}

export function ProviderLinks({ intent }: { intent: 'login' | 'register' }) {
  const [params] = useSearchParams();
  const location = useLocation();
  const returnTo = params.get('returnTo');
  // A provider that cannot sign anyone in is not offered.
  if (!isMockMode && getOAuthConfigurationIssue('google')) return null;
  return (
    <>
      <div className="login-divider">
        <span>Hoặc {intent === 'login' ? 'đăng nhập' : 'đăng ký'} bằng</span>
      </div>
      {isMockMode ? (
        <div className="login-providers login-providers-single">
          <button type="button" className="button button-secondary" disabled>
            <GoogleMark />
            Google
          </button>
          <p className="login-demo-note oauth-unavailable" role="status">
            {getOAuthConfigurationIssue('google')}
          </p>
        </div>
      ) : (
        <GoogleAuthControl key={location.key} intent={intent} returnTo={returnTo} />
      )}
    </>
  );
}
