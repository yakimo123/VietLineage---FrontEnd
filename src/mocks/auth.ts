import { offlineAccounts } from '@/features/auth/api/offline-accounts';
import type { LoginInput, RegisterInput } from '@/features/auth/schemas';

/** Offline FE adapter; does not represent server-side authentication. */
export const mockAuthAdapter = {
  login(input: LoginInput) {
    return offlineAccounts.login(input);
  },
  async register(input: RegisterInput) {
    return { verificationRequired: false, user: await offlineAccounts.register(input) };
  },
  async forgotPassword() {
    throw new Error(
      'Khôi phục qua email chưa được kết nối. Với tài khoản thử, dùng thông tin trong tài liệu chạy dự án hoặc đăng ký email thử khác.',
    );
  },
  async resetPassword() {
    throw new Error(
      'Không thể xác minh liên kết khôi phục khi chưa có dịch vụ tài khoản. Mật khẩu chưa được thay đổi.',
    );
  },
  async me() {
    const user = offlineAccounts.activeUser();
    if (!user) throw new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
    return user;
  },
  async logout() {
    offlineAccounts.logout();
    return { accepted: true };
  },
};
