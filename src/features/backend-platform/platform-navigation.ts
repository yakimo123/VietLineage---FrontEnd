import { Activity, Building2, CreditCard, LayoutDashboard, Palette, Users } from 'lucide-react';

export const platformSections = [
  { key: 'overview', label: 'Tổng quan', icon: LayoutDashboard },
  { key: 'users', label: 'Tài khoản', icon: Users },
  { key: 'clans', label: 'Dòng họ', icon: Building2 },
  { key: 'subscription', label: 'Gói dịch vụ', icon: CreditCard },
  { key: 'website-themes', label: 'Giao diện website', icon: Palette },
  { key: 'audit', label: 'Nhật ký', icon: Activity },
] as const;
