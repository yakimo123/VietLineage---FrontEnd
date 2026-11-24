import { Activity, Building2, CreditCard, LayoutDashboard, Users } from 'lucide-react';

export const platformSections = [
  { key: 'overview', label: 'Tổng quan', icon: LayoutDashboard },
  { key: 'users', label: 'Tài khoản', icon: Users },
  { key: 'clans', label: 'Dòng họ', icon: Building2 },
  { key: 'subscription', label: 'Gói dịch vụ', icon: CreditCard },
  { key: 'audit', label: 'Nhật ký', icon: Activity },
] as const;
