import type { AuthUser } from './schemas';

/** Display labels only. Authorization still comes from the scoped capability guards. */
export const accountRoleLabels: Record<AuthUser['role'], string> = {
  member: 'Thành viên dòng họ',
  contributor: 'Cộng tác viên gia phả',
  manager: 'Quản lý nội dung',
  'clan-admin': 'Quản trị dòng họ',
  'platform-admin': 'Quản trị nền tảng',
};
