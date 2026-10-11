import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Menu, X } from 'lucide-react';
import { Brand } from '@/shared/ui';
import { familySlug } from './public-repository';
import type { PublicPageConfig } from '@/features/administration/types';
import './clan.css';

export function ClanLayout({
  children,
  join = false,
  page,
}: {
  children: ReactNode;
  join?: boolean;
  page?: PublicPageConfig;
}) {
  const [menu, setMenu] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const header = useRef<HTMLElement>(null);
  const base = `/families/${page?.slug ?? familySlug}`;
  const clanName = page?.name ?? 'Dòng họ Nguyễn Đình';
  const visible = (id: string) =>
    page?.sections.find((section) => section.id === id)?.visible ?? true;
  useEffect(() => {
    if (!menu) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenu(false);
        menuButton.current?.focus();
      }
    };
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !header.current?.contains(event.target)) setMenu(false);
    };
    document.addEventListener('keydown', closeOnEscape);
    document.addEventListener('pointerdown', closeOutside);
    return () => {
      document.removeEventListener('keydown', closeOnEscape);
      document.removeEventListener('pointerdown', closeOutside);
    };
  }, [menu]);
  return (
    <div className="clan-public-shell">
      <div className="clan-top-strip">
        <span>
          Nền tảng số hóa phả hệ VietLineage <span className="clan-strip-divider">|</span> Không
          gian {clanName}
        </span>
      </div>
      <header className="clan-header" ref={header}>
        <Brand />
        <div className="clan-identity">
          <strong>{clanName.toLocaleUpperCase('vi-VN')}</strong>
          <small>{page?.slogan ?? 'Gìn giữ cội nguồn · Kết nối muôn phương'}</small>
        </div>
        <button
          className="button button-ghost clan-menu-button"
          ref={menuButton}
          aria-label={menu ? 'Đóng menu dòng họ' : 'Mở menu dòng họ'}
          aria-expanded={menu}
          aria-controls="clan-public-navigation"
          onClick={() => setMenu(!menu)}
        >
          {menu ? <X /> : <Menu />}
        </button>
        <nav
          id="clan-public-navigation"
          className={menu ? 'clan-nav is-open' : 'clan-nav'}
          aria-label="Trang dòng họ"
        >
          {visible('about') && (
            <a href={`${base}#gioi-thieu`} onClick={() => setMenu(false)}>
              Giới thiệu
            </a>
          )}
          {visible('history') && (
            <a href={`${base}#lich-su`} onClick={() => setMenu(false)}>
              Lịch sử
            </a>
          )}
          {visible('events') && (
            <a href={`${base}#su-kien`} onClick={() => setMenu(false)}>
              Sự kiện
            </a>
          )}
          {visible('tree') && (
            <a href={`${base}#pha-he`} onClick={() => setMenu(false)}>
              Gia phả công khai
            </a>
          )}
          <Link
            className="button button-primary"
            to={join ? base : `${base}/join`}
            onClick={() => setMenu(false)}
          >
            {join && <ArrowLeft size={16} />}
            {join ? 'Trang dòng họ' : 'Tham gia dòng họ'}
          </Link>
        </nav>
      </header>
      {children}
      <footer className="clan-footer">
        <div className="clan-footer-motto">✦ CỘI NGUỒN SÂU RỄ · MUÔN THUỞ BỀN CÀNH ✦</div>
        <div className="clan-footer-grid">
          <div>
            <Brand />
            <p>
              Không gian bảo tồn phả hệ và di sản gia tộc Việt Nam. Nội dung hiện tại là dữ liệu hư
              cấu phục vụ phát triển FE.
            </p>
          </div>
          <div>
            <h3>Khám phá dòng họ</h3>
            {visible('history') && <a href={`${base}#lich-su`}>Biên niên sử dòng họ</a>}
            {visible('heritage') && <a href={`${base}#thu-vien`}>Thư viện di sản</a>}
            <Link to={`${base}/join`}>Gửi yêu cầu kết nối</Link>
          </div>
          <div>
            <h3>Quyền riêng tư</h3>
            <p>
              Hồ sơ công khai dùng tập dữ liệu đã chọn riêng, không hiển thị ngày sinh chính xác, số
              điện thoại, email hoặc giấy tờ của thành viên.
            </p>
            <Link to="/">Về nền tảng VietLineage</Link>
          </div>
        </div>
        <div className="clan-footer-bottom">
          © 2026 VietLineage · {clanName} <Link to="/login">Đăng nhập không gian thành viên</Link>
        </div>
      </footer>
    </div>
  );
}
