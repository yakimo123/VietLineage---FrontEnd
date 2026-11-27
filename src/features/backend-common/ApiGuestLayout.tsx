import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { LogIn } from 'lucide-react';
import { Brand } from '@/shared/ui';
import './api-guest.css';

/** Shared public frame; never loads a clan, member record or local demo configuration. */
export function ApiGuestLayout({
  children,
  loginTo = '/login',
  immersive = false,
  dark = false,
}: {
  children: ReactNode;
  loginTo?: string;
  immersive?: boolean;
  dark?: boolean;
}) {
  const classes = ['api-guest', immersive && 'is-immersive', immersive && dark && 'is-dark']
    .filter(Boolean)
    .join(' ');
  return (
    <div className={classes}>
      <header className="api-guest-header">
        <Brand />
        <Link className="button button-secondary" to={loginTo}>
          <LogIn size={immersive ? 14 : 16} aria-hidden="true" />
          Đăng nhập
        </Link>
      </header>
      <main className="api-guest-main">{children}</main>
      <footer className="api-guest-footer">
        <span>VietLineage</span>
        <span>
          <Link to="/legal/privacy">Quyền riêng tư</Link>
          <Link to="/legal/terms">Điều khoản</Link>
        </span>
      </footer>
    </div>
  );
}
