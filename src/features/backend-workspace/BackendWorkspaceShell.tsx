import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Globe2,
  HandCoins,
  House,
  LogOut,
  MailPlus,
  Menu,
  Plus,
  ShieldCheck,
  Trees,
  UsersRound,
  UserRound,
  X,
} from 'lucide-react';
import { Avatar, Brand } from '@/shared/ui';
export type WorkspaceSection =
  | 'tree'
  | 'clan'
  | 'events'
  | 'website'
  | 'donations'
  | 'reports'
  | 'notifications'
  | 'invitations'
  | 'account'
  | 'create'
  | 'availability';
export const workspaceSections = [
  { id: 'tree', label: 'Cây gia phả', icon: Trees, group: 'family' },
  { id: 'clan', label: 'Dòng họ & thành viên', icon: UsersRound, group: 'family' },
  { id: 'events', label: 'Sự kiện & ngày giỗ', icon: CalendarDays, group: 'family' },
  { id: 'website', label: 'Website dòng họ', icon: Globe2, group: 'family' },
  { id: 'donations', label: 'Đóng góp & đối soát', icon: HandCoins, group: 'family' },
  { id: 'reports', label: 'Phản ánh & xử lý', icon: ShieldCheck, group: 'family' },
  { id: 'notifications', label: 'Thông báo', icon: Bell, group: 'account' },
  { id: 'invitations', label: 'Tham gia / lời mời', icon: MailPlus, group: 'account' },
  { id: 'account', label: 'Tài khoản', icon: UserRound, group: 'account' },
  { id: 'create', label: 'Khởi tạo dòng họ', icon: Plus, group: 'account' },
  { id: 'availability', label: 'Khả năng kết nối', icon: CircleHelp, group: 'account' },
] as const;
type Props = {
  section: WorkspaceSection;
  onSection: (section: WorkspaceSection) => void;
  name: string;
  clanName?: string;
  choosingClan: boolean;
  onChooseClan: () => void;
  onLogout: () => void;
  signingOut: boolean;
  children: ReactNode;
};
/** Share the established Stitch shell styles without importing mock role/notification services. */
export function BackendWorkspaceShell({
  section,
  onSection,
  name,
  clanName,
  choosingClan,
  onChooseClan,
  onLogout,
  signingOut,
  children,
}: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const current = workspaceSections.find((item) => item.id === section)!;
  return (
    <div className="backend-workspace app-shell stitch-shell bw-product-shell">
      <a href="#backend-main-content" className="skip-link">
        Đến nội dung chính
      </a>
      <aside
        id="backend-navigation"
        className={`sidebar bw-product-sidebar${menuOpen ? ' is-open' : ''}`}
        aria-label="Menu VietLineage"
      >
        <div className="sidebar-brand">
          <Brand />
          <button
            className="icon-button bw-menu-toggle"
            type="button"
            aria-label="Đóng menu"
            onClick={() => setMenuOpen(false)}
          >
            <X size={20} />
          </button>
        </div>
        <nav aria-label="Chức năng không gian gia phả">
          {(['family', 'account'] as const).map((group) => (
            <div className="bw-nav-group" key={group}>
              <p>{group === 'family' ? 'KHÔNG GIAN DÒNG HỌ' : 'CÁ NHÂN & KẾT NỐI'}</p>
              {workspaceSections
                .filter((item) => item.group === group)
                .map(({ id, label, icon: Icon }) => (
                  <button
                    type="button"
                    key={id}
                    className={`nav-item${section === id ? ' active' : ''}`}
                    aria-current={section === id ? 'page' : undefined}
                    aria-pressed={section === id}
                    onClick={() => {
                      onSection(id);
                      setMenuOpen(false);
                    }}
                  >
                    <Icon size={20} aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-account">
            <Avatar name={name} size="sm" />
            <div className="sidebar-account-copy">
              <strong className="sidebar-account-name">{name}</strong>
              <span className="sidebar-account-role">Tài khoản VietLineage</span>
            </div>
          </div>
          <button
            type="button"
            className="nav-item sidebar-logout"
            disabled={signingOut}
            onClick={onLogout}
          >
            <LogOut size={19} aria-hidden="true" />
            {signingOut ? 'Đang thoát…' : 'Đăng xuất'}
          </button>
        </div>
      </aside>
      <div className="workspace bw-product-workspace">
        <header className="bw-product-topbar">
          <div className="bw-product-crumb">
            <button
              type="button"
              className="icon-button bw-menu-toggle"
              aria-label="Mở menu"
              aria-expanded={menuOpen}
              aria-controls="backend-navigation"
              onClick={() => setMenuOpen(!menuOpen)}
            >
              <Menu size={22} />
            </button>
            <Link to="/" aria-label="Về trang chủ">
              <House size={17} />
            </Link>
            <ChevronRight size={14} aria-hidden="true" />
            <span>{current.label}</span>
          </div>
          <button
            type="button"
            className="bw-clan-switch"
            aria-expanded={choosingClan}
            aria-controls="backend-clan-chooser"
            onClick={onChooseClan}
          >
            <span className="bw-clan-switch-mark" aria-hidden="true">
              <Trees size={18} />
            </span>
            <span>
              <small>Dòng họ đang xem</small>
              <strong>{clanName ?? 'Chưa chọn dòng họ'}</strong>
            </span>
            <ChevronDown size={16} aria-hidden="true" />
            <span className="bw-clan-switch-action">
              {clanName ? 'Đổi dòng họ' : 'Chọn dòng họ'}
            </span>
          </button>
        </header>
        {children}
        <footer className="bw-footer">VietLineage · Gìn giữ cội nguồn, kết nối các thế hệ.</footer>
      </div>
    </div>
  );
}
