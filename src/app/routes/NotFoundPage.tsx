import { useEffect, useRef } from 'react';
import { ArrowLeft, MapPinned } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useSession } from '@/features/auth/session';
import { Brand } from '@/shared/ui';

export function NotFoundPage() {
  const mainRef = useRef<HTMLElement>(null);
  const { session } = useSession();
  useEffect(() => {
    document.title = 'Không tìm thấy trang · VietLineage';
    mainRef.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="standalone-state-page">
      <header>
        <Brand />
      </header>
      <main
        ref={mainRef}
        tabIndex={-1}
        aria-labelledby="not-found-title"
        className="standalone-state-card card"
      >
        <span className="standalone-state-symbol" aria-hidden="true">
          <MapPinned size={34} />
        </span>
        <p className="eyebrow">Lỗi 404 · Đường dẫn không tồn tại</p>
        <h1 id="not-found-title">Chưa tìm thấy trang bạn cần</h1>
        <p className="muted">Đường dẫn có thể chưa đúng hoặc nội dung đã được chuyển.</p>
        <div className="inline-actions">
          <Link className="button button-primary" to={session ? '/dashboard' : '/'}>
            <ArrowLeft size={17} />
            {session ? 'Về bảng điều khiển' : 'Về trang chủ'}
          </Link>
        </div>
      </main>
      <footer>
        <Link to="/legal/privacy">Chính sách quyền riêng tư</Link>
        <span>VietLineage · Gìn giữ cội nguồn</span>
      </footer>
    </div>
  );
}
