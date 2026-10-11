import { useState, useEffect, useRef } from 'react';
import { NavLink, Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  ScrollText,
  GitFork,
  Search,
  CalendarDays,
  Images,
  LogOut,
  Menu,
  X,
  ChevronRight,
  HelpCircle,
  Plus,
  Settings,
  UserRound,
  ShieldCheck,
  Bell,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/features/auth/session';
import { canManageClan } from '@/features/auth/access';
import { canCreateMember } from '@/features/members/access';
import { Brand } from '@/shared/ui';

const navigation = [
  { to: '/dashboard', label: 'Bảng điều khiển', icon: LayoutDashboard },
  { to: '/tree', label: 'Cây gia phả', icon: GitFork },
  { to: '/members', label: 'Hồ sơ lịch sử', icon: ScrollText },
  { to: '/relationships', label: 'Tìm kiếm quan hệ', icon: Search },
  { to: '/events', label: 'Sự kiện dòng họ', icon: CalendarDays },
  { to: '/heritage', label: 'Thư viện di sản', icon: Images },
  { to: '/notifications', label: 'Thông báo', icon: Bell },
  { to: '/administration', label: 'Quản trị dòng họ', icon: ShieldCheck },
  { to: '/settings/privacy', label: 'Cài đặt tộc hệ', icon: Settings },
  { to: '/members/an', label: 'Hồ sơ cá nhân', icon: UserRound },
];

export function AppLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const menuRef = useRef<HTMLDialogElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const previousPath = useRef<string | null>(null);
  const { signOut, session } = useSession();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const personalPath = session?.user.memberId
    ? `/members/${encodeURIComponent(session.user.memberId)}`
    : null;
  const isPersonalPage =
    personalPath && (pathname === personalPath || pathname.startsWith(`${personalPath}/`));
  const visibleNavigation = navigation
    .filter(
      (item) =>
        (item.to !== '/administration' || canManageClan(session?.user)) &&
        (item.to !== '/members/an' || personalPath),
    )
    .map((item) =>
      item.to === '/members/an' && personalPath ? { ...item, to: personalPath } : item,
    );
  const routeTitles: Record<string, string> = {
    '/events/new': 'Tạo sự kiện',
    '/heritage/restore': 'Phục hồi ảnh AI',
    '/administration': 'Quản trị dòng họ',
    '/administration/permissions': 'Ban liên lạc & phân quyền',
    '/administration/approvals': 'Phê duyệt thay đổi',
    '/administration/activity': 'Lịch sử hoạt động',
    '/administration/public-page': 'Tùy chỉnh trang dòng họ',
  };
  const title =
    routeTitles[pathname] ??
    (pathname.endsWith('/edit')
      ? 'Cập nhật thông tin'
      : pathname.endsWith('/qr')
        ? 'Mã QR cá nhân'
        : pathname.endsWith('/participants')
          ? 'Quản lý người tham dự'
          : isPersonalPage
            ? 'Hồ sơ cá nhân'
            : (visibleNavigation.find((item) => pathname.startsWith(item.to))?.label ??
              'VietLineage'));

  async function logout() {
    setLogoutError('');
    setIsLoggingOut(true);
    try {
      await signOut();
      queryClient.clear();
      navigate('/');
    } catch {
      setLogoutError('Không thể kết thúc phiên trên máy chủ. Hãy thử đăng xuất lại.');
    } finally {
      setIsLoggingOut(false);
    }
  }

  useEffect(() => {
    document.title = `${title} · VietLineage`;
    window.scrollTo(0, 0);
    const changed = previousPath.current !== null && previousPath.current !== pathname;
    previousPath.current = pathname;
    if (!changed) return;
    // Let a closing native dialog restore focus before moving it to the new page.
    const frame = requestAnimationFrame(() => mainRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [pathname, title]);
  useEffect(() => {
    const menu = menuRef.current;
    if (!menuOpen) {
      menu?.close();
      return;
    }
    menu?.showModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      menu?.close();
      document.body.style.overflow = previousOverflow;
    };
  }, [menuOpen]);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 760px)');
    const closeDesktopMenu = () => {
      if (!media.matches) setMenuOpen(false);
    };
    media.addEventListener('change', closeDesktopMenu);
    return () => media.removeEventListener('change', closeDesktopMenu);
  }, []);
  useEffect(() => {
    if (showInfo) dialogRef.current?.showModal();
    else dialogRef.current?.close();
  }, [showInfo]);

  const sidebarContent = (
    <>
      <div className="sidebar-brand">
        <Brand />
        <button
          className="icon-button mobile-only"
          aria-label="Đóng menu"
          onClick={() => setMenuOpen(false)}
        >
          <X size={20} />
        </button>
      </div>
      <nav aria-label="Điều hướng chính">
        {visibleNavigation.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            className={({ isActive }) =>
              `nav-item ${isActive && !(to === '/members' && isPersonalPage) ? 'active' : ''}`
            }
            to={to}
            onClick={() => setMenuOpen(false)}
          >
            <Icon size={21} />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
      <div className="sidebar-bottom">
        {canCreateMember(session?.user) && (
          <Link
            className="button button-primary full-width sidebar-add"
            to="/members/new"
            onClick={() => setMenuOpen(false)}
          >
            <Plus size={20} />
            Thêm thành viên
          </Link>
        )}
        <button
          className="nav-item"
          onClick={() => {
            setMenuOpen(false);
            setShowInfo(true);
          }}
        >
          <HelpCircle size={21} />
          Hỗ trợ
        </button>
        <button
          className="nav-item sidebar-logout"
          disabled={isLoggingOut}
          onClick={() => void logout()}
        >
          <LogOut size={21} />
          {isLoggingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}
        </button>
        {logoutError && (
          <p className="field-error" role="alert">
            {logoutError}
          </p>
        )}
      </div>
    </>
  );

  return (
    <div className="app-shell stitch-shell">
      <a href="#main-content" className="skip-link">
        Đến nội dung chính
      </a>
      <aside className="sidebar desktop-sidebar">{sidebarContent}</aside>
      <dialog
        id="mobile-navigation"
        ref={menuRef}
        className="navigation-dialog"
        aria-label="Điều hướng VietLineage"
        onCancel={() => setMenuOpen(false)}
        onClose={() => setMenuOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) setMenuOpen(false);
        }}
      >
        <aside className="sidebar">{sidebarContent}</aside>
      </dialog>
      <div className="workspace">
        <header className="app-topbar">
          <Brand />
          <button
            className="icon-button"
            aria-label="Mở menu"
            aria-expanded={menuOpen}
            aria-controls="mobile-navigation"
            onClick={() => setMenuOpen(!menuOpen)}
          >
            <Menu size={24} />
          </button>
        </header>
        {pathname !== '/dashboard' && (
          <div className="page-breadcrumb">
            <Link to="/dashboard">Bảng điều khiển</Link>
            <ChevronRight size={15} />
            <span>{title}</span>
          </div>
        )}
        <main
          id="main-content"
          ref={mainRef}
          className={`main-content ${pathname === '/dashboard' ? 'dashboard-main' : ''}`}
          tabIndex={-1}
        >
          <Outlet key={session?.user.id} />
        </main>
      </div>
      <dialog
        ref={dialogRef}
        className="info-dialog"
        aria-labelledby="support-title"
        onCancel={() => setShowInfo(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) setShowInfo(false);
        }}
      >
        <div className="card-header">
          <h2 id="support-title">Hỗ trợ VietLineage</h2>
          <button
            className="icon-button"
            aria-label="Đóng thông tin"
            onClick={() => setShowInfo(false)}
          >
            <X />
          </button>
        </div>
        <p>
          Tìm kiếm hồ sơ bằng tên hoặc mã thành viên, khám phá cây gia phả và theo dõi sự kiện của
          dòng họ. Quyền chỉnh sửa được hiển thị theo vai trò tài khoản.
        </p>
        <p>
          Phiên bản hiện tại sử dụng tài khoản và dữ liệu hư cấu, lưu trên trình duyệt này để kiểm
          thử frontend. Chưa đồng bộ máy chủ; không nhập mật khẩu cá nhân hoặc giấy tờ thật.
          Google/Facebook, email và xử lý AI cần được kết nối dịch vụ trước khi sử dụng.
        </p>
        <Link className="button button-secondary" to="/" onClick={() => setShowInfo(false)}>
          Về trang chủ
        </Link>
        <button className="button button-primary" onClick={() => setShowInfo(false)}>
          Đã hiểu
        </button>
      </dialog>
    </div>
  );
}
