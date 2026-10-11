import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Search } from 'lucide-react';
import { Brand } from '@/shared/ui';
import { useSession } from '@/features/auth/session';
import { stitchScreens } from './stitch-screens';
import './catalog.css';

export function ScreenCatalogPage() {
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState('Tất cả');
  const { session } = useSession();
  const screens = stitchScreens.filter(
    (screen) =>
      (group === 'Tất cả' || screen.group === group) &&
      screen.title.toLocaleLowerCase('vi-VN').includes(search.toLocaleLowerCase('vi-VN')),
  );
  return (
    <main className="screen-catalog">
      <header>
        <Brand />
        <Link className="button button-secondary" to="/dashboard">
          Mở không gian dòng họ
        </Link>
      </header>
      <section className="catalog-intro">
        <p className="eyebrow">Không gian kiểm tra frontend</p>
        <h1>Toàn bộ màn hình Stitch</h1>
        <p>
          36 thiết kế gốc được ánh xạ sang các trang và trạng thái React. Các phiên bản hồ sơ dùng
          chung component, không sao chép code.
        </p>
        <div className="notice">
          <p>
            Dữ liệu phát triển được lưu trên trình duyệt. OAuth, AI và quyền truy cập thực tế cần
            backend.{' '}
            {session ? (
              'Phiên xem dữ liệu mẫu đang mở.'
            ) : (
              <Link className="text-link" to="/login">
                Đăng nhập để xem các màn nội bộ
              </Link>
            )}
          </p>
        </div>
      </section>
      <div className="catalog-filters">
        <label className="field">
          <span>
            <Search size={16} /> Tìm màn hình
          </span>
          <input
            className="input"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Nhập tên màn hình…"
          />
        </label>
        <label className="field">
          Nhóm chức năng
          <select
            className="select"
            value={group}
            onChange={(event) => setGroup(event.target.value)}
          >
            {['Tất cả', ...new Set(stitchScreens.map((screen) => screen.group))].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <p className="muted">{screens.length}/36 màn</p>
      </div>
      <div className="catalog-grid">
        {screens.map((screen) => (
          <Link key={screen.id} to={screen.path} className="card catalog-card">
            <span className="catalog-number">{String(screen.id).padStart(2, '0')}</span>
            <span className="catalog-copy">
              <small>{screen.group}</small>
              <strong>{screen.title}</strong>
              {screen.note && <span>{screen.note}</span>}
              <code>{screen.path.split('?')[0]}</code>
            </span>
            <ArrowUpRight size={18} />
          </Link>
        ))}
      </div>
      {screens.length === 0 && <p>Không tìm thấy màn phù hợp.</p>}
    </main>
  );
}
