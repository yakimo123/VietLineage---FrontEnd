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
  // Gia phả
  { to: '/tree', label: 'Cây gia phả', icon: GitFork },
  { to: '/members', label: 'Thành viên gia phả', icon: ScrollText },
  { to: '/relationships', label: 'Tìm kiếm quan hệ', icon: Search },
  { to: '/family-records', label: 'Quan hệ & tư liệu', icon: BookOpen },
  // Hoạt động dòng họ
  { to: '/events', label: 'Sự kiện dòng họ', icon: CalendarDays },
  { to: '/donations', label: 'Đóng góp dòng họ', icon: HeartHandshake },
  { to: '/heritage', label: 'Thư viện di sản', icon: Images },
  // Hộp thư
  { to: '/notifications', label: 'Thông báo', icon: Bell },
  { to: '/requests', label: 'Yêu cầu & phản ánh', icon: ClipboardList },
  // Quản lý
  { to: '/administration', label: 'Quản trị dòng họ', icon: ShieldCheck },
  { to: '/subscription', label: 'Gói dịch vụ', icon: CreditCard },
  { to: '/settings/privacy', label: 'Cài đặt dòng họ', icon: Settings },
  // Tài khoản
  { to: '/members/an', label: 'Hồ sơ cá nhân', icon: UserRound },
];
