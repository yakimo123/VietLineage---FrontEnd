import { Link } from 'react-router-dom';
import { Home, LockKeyhole, LogIn } from 'lucide-react';
import { ApiGuestLayout } from '@/features/backend-common/ApiGuestLayout';

const memberLogin = '/login?returnTo=%2Fmembers';

/** No public-member API exists yet. Do not substitute demo data or request a private profile. */
export function ApiGuestMemberPage() {
  return (
    <ApiGuestLayout loginTo={memberLogin}>
      <section className="card api-guest-state">
        <span className="api-guest-state-icon" aria-hidden="true">
          <LockKeyhole size={26} />
        </span>
        <p className="eyebrow">HỒ SƠ GIA PHẢ</p>
        <h1>Hồ sơ chia sẻ chưa sẵn sàng</h1>
        <p>
          Chia sẻ hồ sơ qua liên kết và mã QR đang được hoàn thiện. Thông tin gia phả riêng tư không
          được mở từ đường dẫn này.
        </p>
        <p>
          Nếu là thành viên, bạn có thể đăng nhập, chọn đúng dòng họ và tìm hồ sơ trong mục Hồ sơ
          lịch sử theo quyền được cấp.
        </p>
        <div className="inline-actions">
          <Link className="button button-primary" to={memberLogin}>
            <LogIn size={17} aria-hidden="true" />
            Đăng nhập để tìm hồ sơ
          </Link>
          <Link className="button button-secondary" to="/">
            <Home size={17} aria-hidden="true" />
            Về trang chủ
          </Link>
        </div>
      </section>
    </ApiGuestLayout>
  );
}
