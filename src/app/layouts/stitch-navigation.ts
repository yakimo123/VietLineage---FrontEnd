import {
  LayoutDashboard,
  ScrollText,
  GitFork,
  Search,
  CalendarDays,
  Images,
  Settings,
  UserRound,
  ShieldCheck,
  Bell,
  HeartHandshake,
  CreditCard,
  BookOpen,
  ClipboardList,
} from 'lucide-react';
import type { ShellNavItem } from './StitchShell';

/** Sidebar order shared with the server-connected layout. */
export const stitchNavigation: ShellNavItem[] = [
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
