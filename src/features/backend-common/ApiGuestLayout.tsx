import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { LogIn } from 'lucide-react';
import { Brand } from '@/shared/ui';
import './api-guest.css';

/** Shared public frame; never loads a clan, member record or local demo configuration. */
export function ApiGuestLayout({
  children,
  loginTo = '/login',
}: {
  children: ReactNode;
  loginTo?: string;
}) {
  return (
    <div className="api-guest">
      <header className="api-guest-header">
        <Brand />
        <Link className="button button-secondary" to={loginTo}>
          <LogIn size={16} aria-hidden="true" />
          Đăng nhập
        </Link>
      </header>
      <main className="api-guest-main">{children}</main>
      <footer className="api-guest-footer">
        <span>VietLineage · Gìn giữ cội nguồn</span>
        <span>
          <Link to="/legal/privacy">Quyền riêng tư</Link>
          <Link to="/legal/terms">Điều khoản</Link>
        </span>
      </footer>
    </div>
  );
}
