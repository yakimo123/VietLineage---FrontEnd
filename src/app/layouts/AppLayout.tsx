import { Suspense, useState, useEffect, useRef } from 'react';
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
  HeartHandshake,
  CreditCard,
  BookOpen,
  ClipboardList,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/features/auth/session';
import { canManageClan, canManageContent } from '@/features/auth/access';
import { accountRoleLabels } from '@/features/auth/role-labels';
import { canCreateMember } from '@/features/members/access';
import { NotificationsReadFeedback } from '@/features/notifications/NotificationReadFeedback';
import { Avatar, Brand, PageLoading } from '@/shared/ui';
import { cycleDialogFocus } from '@/shared/lib/dialog-focus';
import { isDialogBackdropClick } from '@/shared/lib/dialog-backdrop';
import { useConfirmNavigation } from '@/shared/lib/use-unsaved-changes';
import { resolveAppNavigation } from '../routes/navigation-context';

const navigation = [
  { to: '/dashboard', label: 'Bảng điều khiển', icon: LayoutDashboard },
  { to: '/tree', label: 'Cây gia phả', icon: GitFork },
  { to: '/members', label: 'Hồ sơ lịch sử', icon: ScrollText },
  { to: '/relationships', label: 'Tìm kiếm quan hệ', icon: Search },
  { to: '/family-records', label: 'Hồ sơ gia phả mở rộng', icon: BookOpen },
  { to: '/events', label: 'Sự kiện dòng họ', icon: CalendarDays },
  { to: '/heritage', label: 'Thư viện di sản', icon: Images },
  { to: '/notifications', label: 'Thông báo', icon: Bell },
  { to: '/requests', label: 'Yêu cầu & phản ánh', icon: ClipboardList },
  { to: '/donations', label: 'Đóng góp dòng họ', icon: HeartHandshake },
  { to: '/subscription', label: 'Gói dịch vụ', icon: CreditCard },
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
  const confirmNavigation = useConfirmNavigation();
  const { pathname, search } = useLocation();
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
  if (canManageContent(session?.user) && !canManageClan(session?.user)) {
    visibleNavigation.splice(
      visibleNavigation.findIndex((item) => item.to === '/settings/privacy'),
      0,
      {
        to: '/administration/public-page',
        label: 'Tùy chỉnh trang dòng họ',
        icon: Settings,
      },
    );
  }
  const { title, parents } = resolveAppNavigation(
    pathname,
    search,
    personalPath,
    canManageClan(session?.user),
  );
  // A mode change is a new page, while changing a filter or focused tree node is not.
  const pageIdentity = pathname === '/relationships' ? `${pathname}:${title}` : pathname;

  async function logout() {
    if (isLoggingOut) return;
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
    const changed = previousPath.current !== null && previousPath.current !== pageIdentity;
    previousPath.current = pageIdentity;
    if (!changed) return;
    // Let a closing native dialog restore focus before moving it to the new page.
    const frame = requestAnimationFrame(() => mainRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [pageIdentity, title]);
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
            aria-current={to === '/members' && isPersonalPage ? false : 'page'}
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
        {session && (
          <div className="sidebar-account" role="group" aria-label="Tài khoản đang đăng nhập">
            <Avatar name={session.user.fullName} size="sm" />
            <div className="sidebar-account-copy">
              <strong className="sidebar-account-name" title={session.user.fullName}>
                {session.user.fullName}
              </strong>
              <span className="sidebar-account-role">{accountRoleLabels[session.user.role]}</span>
            </div>
          </div>
        )}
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
          onClick={() => confirmNavigation(() => void logout())}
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
        onKeyDown={cycleDialogFocus}
        onCancel={() => setMenuOpen(false)}
        onClose={() => setMenuOpen(false)}
        onClick={(event) => {
          if (isDialogBackdropClick(event)) setMenuOpen(false);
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
          <nav className="page-breadcrumb" aria-label="Đường dẫn trang">
            <Link to="/dashboard">Bảng điều khiển</Link>
            {parents.map((parent) => (
              <span className="breadcrumb-parent" key={parent.to}>
                <ChevronRight size={15} aria-hidden="true" />
                <Link to={parent.to}>{parent.label}</Link>
              </span>
            ))}
            <ChevronRight size={15} aria-hidden="true" />
            <span aria-current="page">{title}</span>
          </nav>
        )}
        <NotificationsReadFeedback key={session?.user.id} />
        <main
          id="main-content"
          ref={mainRef}
          className={`main-content ${pathname === '/dashboard' ? 'dashboard-main' : ''}`}
          tabIndex={-1}
        >
          <Suspense key={pathname} fallback={<PageLoading embedded />}>
            <Outlet key={session?.user.id} />
          </Suspense>
        </main>
      </div>
      <dialog
        ref={dialogRef}
        className="info-dialog"
        aria-labelledby="support-title"
        onKeyDown={cycleDialogFocus}
        onCancel={() => setShowInfo(false)}
        onClick={(event) => {
          if (isDialogBackdropClick(event)) setShowInfo(false);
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
