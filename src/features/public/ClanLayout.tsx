import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Menu, X } from 'lucide-react';
import { Brand } from '@/shared/ui';
import { familySlug } from './public-repository';
import type { PublicPageConfig } from '@/features/administration/types';
import { clanBodyColors, clanHeadingColors } from './clan-theme';
import './clan.css';

function relativeLuminance(color: string) {
  const [red, green, blue] = [1, 3, 5].map((start) => {
    const channel = Number.parseInt(color.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return red * 0.2126 + green * 0.7152 + blue * 0.0722;
}

function primaryTextColors(primary: string) {
  const contrast = (foreground: string, fill = primary) => {
    const background = relativeLuminance(fill);
    const text = relativeLuminance(foreground);
    return (Math.max(background, text) + 0.05) / (Math.min(background, text) + 0.05);
  };
  const brandedInk = contrast('#ffffff') >= contrast('#012d1d') ? '#ffffff' : '#012d1d';
  const ink = contrast(brandedInk) >= 4.5 ? brandedInk : '#000000';
  const mixedHover = `#${[1, 3, 5]
    .map((start) =>
      Math.round(
        Number.parseInt(primary.slice(start, start + 2), 16) * 0.85 +
          Number.parseInt('#012d1d'.slice(start, start + 2), 16) * 0.15,
      )
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
  // Keep one ink color through feedback; a darkened mid-tone must not reduce its contrast.
  const hover = contrast(ink, mixedHover) >= 4.5 ? mixedHover : primary;
  return { ink, hover, motto: contrast('#f4d58d') >= 4.5 ? '#f4d58d' : ink };
}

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
  const shell = useRef<HTMLDivElement>(null);
  const base = `/families/${page?.slug ?? familySlug}`;
  const clanName = page?.name ?? 'Dòng họ Nguyễn Đình';
  const primaryText = page ? primaryTextColors(page.primaryColor) : undefined;
  const headingText = page ? clanHeadingColors(page.primaryColor, page.backgroundColor) : undefined;
  const bodyText = page ? clanBodyColors(page.backgroundColor) : undefined;
  const theme = page
    ? ({
        '--clan-primary': page.primaryColor,
        '--clan-accent': page.accentColor,
        '--clan-background': page.backgroundColor,
        '--clan-radius': `${page.radius}px`,
        '--clan-primary-ink': primaryText?.ink,
        '--clan-primary-hover': primaryText?.hover,
        '--clan-motto-ink': primaryText?.motto,
        '--clan-heading-ink-paper': headingText?.paper,
        '--clan-heading-ink-surface': headingText?.surface,
        '--clan-body-ink-paper': bodyText?.body,
        '--clan-muted-ink-paper': bodyText?.muted,
        '--clan-gold-ink-paper': bodyText?.gold,
      } as CSSProperties)
    : undefined;
  const visible = (id: string) =>
    page?.sections.find((section) => section.id === id)?.visible ?? true;
  useEffect(() => {
    if (!header.current || !shell.current) return;
    const measureHeader = () => {
      shell.current?.style.setProperty(
        '--clan-header-height',
        `${header.current?.getBoundingClientRect().height ?? 90}px`,
      );
    };
    measureHeader();
    const observer = new ResizeObserver(measureHeader);
    observer.observe(header.current);
    return () => observer.disconnect();
  }, []);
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
    <div className="clan-public-shell" ref={shell} style={theme}>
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
            <Link to={`${base}#gioi-thieu`} onClick={() => setMenu(false)}>
              Giới thiệu
            </Link>
          )}
          {visible('history') && (
            <Link to={`${base}#lich-su`} onClick={() => setMenu(false)}>
              Lịch sử
            </Link>
          )}
          {visible('events') && (
            <Link to={`${base}#su-kien`} onClick={() => setMenu(false)}>
              Sự kiện
            </Link>
          )}
          {visible('tree') && (
            <Link to={`${base}#pha-he`} onClick={() => setMenu(false)}>
              Gia phả công khai
            </Link>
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
            {visible('history') && <Link to={`${base}#lich-su`}>Biên niên sử dòng họ</Link>}
            {visible('heritage') && <Link to={`${base}#thu-vien`}>Thư viện di sản</Link>}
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
          <Link className="clan-back-to-top" to={`${base}#hero`}>
            Về đầu trang ↑
          </Link>
        </div>
      </footer>
    </div>
  );
}
