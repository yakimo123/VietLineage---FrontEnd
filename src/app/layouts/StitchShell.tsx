import { Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  ChevronDown,
  ChevronRight,
  HelpCircle,
  LogOut,
  Menu,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/features/auth/session';
import { Avatar, Brand, PageLoading } from '@/shared/ui';
import { cycleDialogFocus } from '@/shared/lib/dialog-focus';
import { isDialogBackdropClick } from '@/shared/lib/dialog-backdrop';
import { useConfirmNavigation } from '@/shared/lib/use-unsaved-changes';
import { MOTION_EASE, motionAllowed } from '@/shared/lib/motion';
import { preloadScreen } from '@/shared/lib/screen-preload';
import { intentProps } from '@/shared/lib/intent';
import { ScreenTransition } from '@/shared/lib/shared-transition';
import './donation-unread.css';

export type ShellNavItem = {
  to: string;
  label: string;
  icon: LucideIcon;
  group?: string;
  /** Keeps a matching link unhighlighted (e.g. the member list while on one's own profile). */
  inactive?: boolean;
  /** Short marker after the label, e.g. “Đang hoàn thiện”. */
  note?: string;
  /** Other screens that belong to this item (e.g. one tree opened from the tree list). */
  activeOn?: string[];
  /** Visually dims and blocks clicking when a workspace scope (such as a clan) is not selected yet. */
  disabled?: boolean;
};
export type ShellBreadcrumb = { label: string; to: string };

type NavBox = { top: number; height: number };
/**
 * The highlight of the chosen sidebar item glides from the previous item to the new one; the new
 * item takes over its own highlight once the glide arrives (`data-gliding` on the list).
 */
function glideNavigation(nav: HTMLElement, glide: HTMLElement, from: NavBox, to: HTMLElement) {
  const token = String(Date.now() + Math.random());
  nav.dataset.gliding = token;
  glide.getAnimations().forEach((animation) => animation.cancel());
  // Items may be wider than the list (a long label with its note); match them exactly.
  glide.style.left = `${to.offsetLeft}px`;
  glide.style.width = `${to.offsetWidth}px`;
  const animation = glide.animate(
    [
      { opacity: 1, transform: `translateY(${from.top}px)`, height: `${from.height}px` },
      { opacity: 1, transform: `translateY(${to.offsetTop}px)`, height: `${to.offsetHeight}px` },
    ],
    { duration: 300, easing: MOTION_EASE, fill: 'forwards' },
  );
  const settle = () => {
    if (nav.dataset.gliding === token) delete nav.dataset.gliding;
  };
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  let timer: number | undefined;
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    window.clearTimeout(timer);
    preference.removeEventListener('change', onPreferenceChange);
    window.removeEventListener('resize', dispose);
    settle();
    animation.cancel();
  };
  function onPreferenceChange() {
    if (preference.matches) dispose();
  }
  preference.addEventListener('change', onPreferenceChange);
  window.addEventListener('resize', dispose);
  animation.finished.then(() => {
    if (disposed) return;
    settle();
    // The item's own highlight fades in over the glide, then the glide steps away.
    timer = window.setTimeout(dispose, 220);
  }, settle);
  return dispose;
}

/**
 * The Stitch application frame shared by the local demo and the server-connected app, so both
 * modes keep the same sidebar, breadcrumb, focus handling and support dialog.
 */
export function StitchShell({
  navigation,
  title,
  parents,
  pageIdentity,
  accountRole,
  sidebarLead,
  sidebarAction,
  supportText,
  beforeMain,
  outletKey,
  compactNavigation = false,
  showDonationBell = false,
  unreadNotificationCount,
  children,
}: {
  navigation: ShellNavItem[];
  title: string;
  parents: ShellBreadcrumb[];
  /** Changing it is treated as a new page: scroll to top and move focus to <main>. */
  pageIdentity: string;
  accountRole: string;
  sidebarLead?: ReactNode;
  sidebarAction?: (close: () => void) => ReactNode;
  supportText: ReactNode;
  beforeMain?: ReactNode;
  /** Remounts the routed page when its data scope changes (account, clan). */
  outletKey?: string;
  /** Starts with only the current page's group open. */
  compactNavigation?: boolean;
  showDonationBell?: boolean;
  unreadNotificationCount?: number;
  /** Replaces the routed page, e.g. while a server scope is still being chosen. */
  children?: ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  /** Groups the reader opened or closed, or whose page was opened; each keeps its own state. */
  const [groupsOpen, setGroupsOpen] = useState<Record<string, boolean>>({});
  const [revealedFor, setRevealedFor] = useState('');
  const dialogRef = useRef<HTMLDialogElement>(null);
  const menuRef = useRef<HTMLDialogElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const lastActive = useRef<NavBox | null>(null);
  const previousPath = useRef<string | null>(null);
  const { signOut, session } = useSession();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const confirmNavigation = useConfirmNavigation();
  const { pathname, key: locationKey } = useLocation();

  async function logout() {
    if (isLoggingOut) return;
    setLogoutError('');
    setIsLoggingOut(true);
    try {
      await signOut();
      queryClient.clear();
      navigate('/');
    } catch {
      setLogoutError('Chưa đăng xuất được. Hãy kiểm tra kết nối rồi thử lại.');
    } finally {
      setIsLoggingOut(false);
    }
  }

  // Before the browser takes the picture of the new screen (view transitions), so a shared
  // portrait lands where it will stay.
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [pageIdentity]);
  useEffect(() => {
    document.title = `${title} · VietLineage`;
    const changed = previousPath.current !== null && previousPath.current !== pageIdentity;
    previousPath.current = pageIdentity;
    if (!changed) return;
    // Let a closing native dialog restore focus before moving it to the new page.
    const frame = requestAnimationFrame(() => mainRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [pageIdentity, title]);
  const navigationKey = navigation.map((item) => `${item.to}${item.inactive ? '!' : ''}`).join('|');
  const matchesActiveOn = (activeOn?: string[]) =>
    Boolean(activeOn?.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)));
  useLayoutEffect(() => {
    const nav = sidebarRef.current?.querySelector<HTMLElement>('nav');
    const glide = nav?.querySelector<HTMLElement>(':scope > .nav-glide');
    const active = nav?.querySelector<HTMLElement>('.nav-item.active:not([hidden] .nav-item)');
    const from = lastActive.current;
    lastActive.current = active ? { top: active.offsetTop, height: active.offsetHeight } : null;
    if (!nav || !glide || !active || !from || from.top === active.offsetTop || !motionAllowed())
      return;
    return glideNavigation(nav, glide, from, active);
  }, [pathname, navigationKey, groupsOpen]);
  useEffect(() => {
    const active = sidebarRef.current?.querySelector<HTMLElement>(
      'nav .nav-item.active:not([hidden] .nav-item)',
    );
    active?.scrollIntoView({ block: 'nearest' });
  }, [pathname, navigationKey]);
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

  const close = () => setMenuOpen(false);
  const groups = new Map<string | undefined, ShellNavItem[]>();
  for (const item of navigation) {
    const items = groups.get(item.group);
    if (items) items.push(item);
    else groups.set(item.group, [item]);
  }
  const isCurrentGroup = (items: ShellNavItem[]) =>
    items.some(
      ({ to, inactive, activeOn }) =>
        !inactive &&
        (pathname === to || pathname.startsWith(`${to}/`) || matchesActiveOn(activeOn)),
    );
  // Arriving on a page opens its group and leaves the others as they were.
  const pageGroup = [...groups].find(([label, items]) => label && isCurrentGroup(items))?.[0];
  const arrival = `${locationKey}|${pageGroup ?? ''}`;
  if (arrival !== revealedFor) {
    setRevealedFor(arrival);
    if (pageGroup) setGroupsOpen((previous) => ({ ...previous, [pageGroup]: true }));
    // The dashboard belongs to no group: the tree's opens there once, until the reader closes it.
    else if (compactNavigation && pathname === '/dashboard')
      setGroupsOpen((previous) => ({ 'Gia phả': true, ...previous }));
  }
  const sidebarContent = (surface: 'desktop' | 'mobile') => (
    <>
      <div className="sidebar-brand">
        <Brand />
        <button className="icon-button mobile-only" aria-label="Đóng menu" onClick={close}>
          <X size={20} />
        </button>
      </div>
      {sidebarLead}
      <nav aria-label="Điều hướng chính">
        <span className="nav-glide" aria-hidden="true" />
        {[...groups].map(([label, items], index) => {
          const links = items.map(
            ({ to, label, icon: Icon, inactive, note, activeOn, disabled }) => {
              const content = (
                <>
                  <Icon size={18} />
                  <span>{label}</span>
                  {note && <small className="nav-item-note">{note}</small>}
                  {to === '/notifications' && (unreadNotificationCount ?? 0) > 0 && (
                    <span
                      className="donation-unread-dot"
                      title={`${unreadNotificationCount} thông báo chưa đọc`}
                    />
                  )}
                </>
              );
              if (disabled) {
                return (
                  <span
                    key={to}
                    className="nav-item is-disabled"
                    aria-disabled="true"
                    title="Chọn dòng họ trước để mở mục này"
                  >
                    {content}
                  </span>
                );
              }
              // A screen reached from this item (not its own address) keeps the item highlighted.
              return matchesActiveOn(activeOn) && !inactive ? (
                <Link
                  key={to}
                  aria-current="page"
                  className="nav-item active"
                  to={to}
                  onClick={close}
                  {...intentProps(() => preloadScreen(to))}
                >
                  {content}
                </Link>
              ) : (
                <NavLink
                  key={to}
                  aria-current={inactive ? false : 'page'}
                  className={({ isActive }) => `nav-item ${isActive && !inactive ? 'active' : ''}`}
                  to={to}
                  onClick={close}
                  {...intentProps(() => preloadScreen(to))}
                >
                  {content}
                </NavLink>
              );
            },
          );
          if (!label) return links;
          const panelId = `${surface}-nav-group-${index}`;
          const expanded = groupsOpen[label] ?? !compactNavigation;
          return (
            <div className="sidebar-group" key={label}>
              <button
                type="button"
                className="sidebar-group-toggle"
                aria-expanded={expanded}
                aria-controls={panelId}
                data-current={isCurrentGroup(items)}
                onClick={() => setGroupsOpen((previous) => ({ ...previous, [label]: !expanded }))}
              >
                {label}
                <ChevronDown size={16} aria-hidden="true" />
              </button>
              <div id={panelId} className="sidebar-group-items" hidden={!expanded}>
                {links}
              </div>
            </div>
          );
        })}
      </nav>
      <div className="sidebar-bottom">
        {session && (
          <div className="sidebar-account" role="group" aria-label="Tài khoản đang đăng nhập">
            <Avatar name={session.user.fullName} src={session.user.avatarUrl} size="sm" />
            <div className="sidebar-account-copy">
              <strong className="sidebar-account-name" title={session.user.fullName}>
                {session.user.fullName}
              </strong>
              <span className="sidebar-account-role">{accountRole}</span>
            </div>
          </div>
        )}
        {sidebarAction?.(close)}
        <div className="sidebar-footer-actions">
          <button
            className="nav-item"
            onClick={() => {
              close();
              setShowInfo(true);
            }}
          >
            <HelpCircle size={18} />
            Hỗ trợ
          </button>
          <button
            className="nav-item sidebar-logout"
            disabled={isLoggingOut}
            onClick={() => confirmNavigation(() => void logout())}
          >
            <LogOut size={18} />
            {isLoggingOut ? 'Đang thoát…' : 'Đăng xuất'}
          </button>
        </div>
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
      <aside ref={sidebarRef} className="sidebar desktop-sidebar">
        {sidebarContent('desktop')}
      </aside>
      <dialog
        id="mobile-navigation"
        ref={menuRef}
        className="navigation-dialog"
        aria-label="Điều hướng VietLineage"
        onKeyDown={cycleDialogFocus}
        onCancel={close}
        onClose={close}
        onClick={(event) => {
          if (isDialogBackdropClick(event)) close();
        }}
      >
        <aside className="sidebar">{sidebarContent('mobile')}</aside>
      </dialog>
      <div className="workspace">
        <header className="app-topbar">
          <Brand />
          {showDonationBell && (
            <Link to="/notifications" className="icon-button donation-bell" aria-label="Thông báo">
              <Bell size={22} />
              {(unreadNotificationCount ?? 0) > 0 && <span className="donation-unread-dot" />}
            </Link>
          )}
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
        {beforeMain}
        <main
          id="main-content"
          ref={mainRef}
          className={`main-content ${pathname === '/dashboard' ? 'dashboard-main' : ''}`}
          tabIndex={-1}
        >
          {children ?? (
            // Each screen is its own view transition (none with reduced motion).
            <ScreenTransition key={`${pathname}|${outletKey ?? session?.user.id ?? ''}`}>
              <Suspense fallback={<PageLoading embedded />}>
                <Outlet key={outletKey ?? session?.user.id} />
              </Suspense>
            </ScreenTransition>
          )}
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
        {supportText}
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
