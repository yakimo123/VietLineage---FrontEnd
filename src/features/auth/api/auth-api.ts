import { z } from 'zod';
import { mockAuthAdapter } from '@/mocks/auth';
import { loginSchema, registerSchema, resetSchema } from '../schemas';
import type { LoginInput, OAuthProvider, RegisterInput } from '../schemas';
import { getOAuthConfigurationIssue } from './oauth-config';
import { backendAuth } from './backend-auth';

// Local build flag lets the bundler remove the offline branch before generating chunks.
const isMockMode = import.meta.env.VITE_DATA_MODE !== 'api';

/** Mock and verified Spring adapters stay separate; API errors never fall back to fixtures. */
export const authApi = {
  async login(input: LoginInput) {
    const values = loginSchema.parse(input);
    return isMockMode ? mockAuthAdapter.login(values) : backendAuth.login(values);
  },
  async register(input: RegisterInput) {
    const values = registerSchema.parse(input);
    return isMockMode ? mockAuthAdapter.register(input) : backendAuth.register(values);
  },
  async forgotPassword(email: string) {
    z.email().parse(email);
    return isMockMode ? mockAuthAdapter.forgotPassword() : backendAuth.forgotPassword(email);
  },
  async resetPassword(input: { password: string; confirmPassword: string; token: string }) {
    resetSchema.parse(input);
    if (!input.token)
      throw new Error('Thiếu mã khôi phục. Hãy xác minh mã OTP được gửi qua email.');
    return isMockMode ? mockAuthAdapter.resetPassword() : backendAuth.resetPassword(input);
  },
  async me() {
    return isMockMode ? mockAuthAdapter.me() : backendAuth.me();
  },
  async logout() {
    return isMockMode ? mockAuthAdapter.logout() : backendAuth.logout();
  },
  verifyEmail: backendAuth.verifyEmail,
  resendVerificationOtp: backendAuth.resendVerificationOtp,
  verifyResetOtp: backendAuth.verifyResetOtp,
  async startOAuth(
    provider: OAuthProvider,
    _intent: 'login' | 'register',
    _returnTo: string | null = null,
  ) {
    void _intent;
    void _returnTo;
    const issue = getOAuthConfigurationIssue(provider);
    // BE accepts Google ID tokens, not the formerly proposed redirect endpoint.
    throw new Error(
      issue ?? 'Chưa tích hợp SDK xác thực của nhà cung cấp. Không có phiên nào được tạo.',
    );
  },
};
