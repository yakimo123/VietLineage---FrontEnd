import { getActiveLocalUser } from './api/offline-accounts';
import type { AuthUser } from './schemas';

/** A queued onboarding transaction belongs to the account that submitted it. */
export function requireJoinAccount(expectedUserId: string) {
  const user = getActiveLocalUser();
  if (!user || user.id !== expectedUserId)
    throw new Error('Phiên tài khoản đã thay đổi. Đăng nhập lại trước khi gửi yêu cầu mới.');
  return user;
}

/** A successful invitation may remount its form, but only its committed membership may continue. */
export function requireInvitationAccount(
  expectedUserId: string,
  membership: Pick<AuthUser, 'clanId' | 'role'>,
) {
  const user = requireJoinAccount(expectedUserId);
  if (!membership.clanId || user.clanId !== membership.clanId || user.role !== membership.role)
    throw new Error('Thông tin tham gia đã thay đổi. Kiểm tra lại kết nối dòng họ của tài khoản.');
  return user;
}
