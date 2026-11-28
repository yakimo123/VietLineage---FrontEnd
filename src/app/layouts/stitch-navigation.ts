import {
  LayoutDashboard,
  ScrollText,
  GitFork,
  GitCompareArrows,
  CalendarDays,
  Images,
  Sparkles,
  Settings,
  UserRound,
  ShieldCheck,
  Bell,
  HeartHandshake,
  CreditCard,
  BookOpen,
  ClipboardList,
  Globe2,
} from 'lucide-react';
import type { ShellNavItem } from './StitchShell';

/** Sidebar order shared with the server-connected layout. */
export const stitchNavigation: ShellNavItem[] = [
  { to: '/dashboard', label: 'Bảng điều khiển', icon: LayoutDashboard },
  // Gia phả
  { to: '/tree', label: 'Cây gia phả', icon: GitFork, group: 'Gia phả' },
  { to: '/members', label: 'Thành viên gia phả', icon: ScrollText, group: 'Gia phả' },
  { to: '/relationships', label: 'Tra xưng hô', icon: GitCompareArrows, group: 'Gia phả' },
  { to: '/family-records', label: 'Quan hệ & tư liệu', icon: BookOpen, group: 'Gia phả' },
  // Hoạt động dòng họ
  { to: '/events', label: 'Sự kiện dòng họ', icon: CalendarDays, group: 'Hoạt động dòng họ' },
  { to: '/donations', label: 'Đóng góp dòng họ', icon: HeartHandshake, group: 'Hoạt động dòng họ' },
  { to: '/heritage', label: 'Thư viện di sản', icon: Images, group: 'Hoạt động dòng họ' },
  { to: '/restoration', label: 'Phục hồi ảnh AI', icon: Sparkles, group: 'Hoạt động dòng họ' },
  // Hộp thư
  { to: '/notifications', label: 'Thông báo', icon: Bell, group: 'Hộp thư' },
  { to: '/requests', label: 'Yêu cầu & phản ánh', icon: ClipboardList, group: 'Hộp thư' },
  // Quản lý
  { to: '/administration/public-page', label: 'Website dòng họ', icon: Globe2, group: 'Quản lý' },
  { to: '/administration', label: 'Quản trị dòng họ', icon: ShieldCheck, group: 'Quản lý' },
  { to: '/subscription', label: 'Gói dịch vụ', icon: CreditCard, group: 'Quản lý' },
  { to: '/settings/privacy', label: 'Cài đặt dòng họ', icon: Settings, group: 'Quản lý' },
  // Tài khoản
  { to: '/members/an', label: 'Hồ sơ cá nhân', icon: UserRound, group: 'Tài khoản' },
];
