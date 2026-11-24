import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, LogOut, ShieldCheck } from 'lucide-react';
import { useSession } from '@/features/auth/session';
import { Brand } from '@/shared/ui';
import { useConfirmNavigation } from '@/shared/lib/use-unsaved-changes';
import { platformSections } from './platform-navigation';
import { usePlatformAdmin } from './queries';
import '@/features/platform/platform.css';

export function ApiPlatformLayout({ children }: { children: ReactNode }) {
  const { session, signOut } = useSession();
  const [params] = useSearchParams();
  const active =
    platformSections.find((item) => item.key === params.get('tab')) ?? platformSections[0];
  const admin = usePlatformAdmin();
  const navigate = useNavigate();
  const confirmNavigation = useConfirmNavigation();
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    document.title = `${active.label} · Quản trị hệ thống · VietLineage`;
  }, [active.label]);

  async function logout() {
    if (loggingOut) return;
    setLoggingOut(true);
    setError('');
    try {
      await signOut();
      navigate('/', { replace: true });
    } catch {
      setError('Chưa đăng xuất được. Hãy kiểm tra kết nối rồi thử lại.');
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div className="platform-console">
      <a className="skip-link" href="#platform-main">
        Đến nội dung chính
      </a>
      <aside className="platform-sidebar">
        <Brand />
        <span className="platform-area-label">
          <ShieldCheck size={15} /> QUẢN TRỊ HỆ THỐNG
        </span>
        {admin.data && (
          <nav aria-label="Điều hướng quản trị hệ thống">
            {platformSections.map(({ key, label, icon: Icon }) => (
              <Link
                key={key}
                to={key === 'overview' ? '/platform' : `/platform?tab=${key}`}
                className={`nav-item${active.key === key ? ' active' : ''}`}
                aria-current={active.key === key ? 'page' : undefined}
              >
                <Icon size={20} aria-hidden="true" />
                {label}
              </Link>
            ))}
          </nav>
        )}
        <div className="platform-account">
          <strong>{session?.user.fullName}</strong>
          {admin.data && <span>Quản trị viên hệ thống</span>}
          <Link className="text-link" to="/dashboard">
            <ArrowLeft size={16} aria-hidden="true" /> Về không gian dòng họ
          </Link>
          <button
            className="button button-secondary"
            disabled={loggingOut}
            onClick={() => confirmNavigation(() => void logout())}
          >
            <LogOut size={17} aria-hidden="true" />
            {loggingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}
          </button>
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
        </div>
      </aside>
      <main id="platform-main" className="platform-main">
        <div className="platform-topline">
          <span>
            <ShieldCheck size={17} aria-hidden="true" /> Không gian quản trị hệ thống
          </span>
          <span>{active.label}</span>
        </div>
        {children}
      </main>
    </div>
  );
}
