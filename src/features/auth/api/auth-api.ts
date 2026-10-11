import { z } from 'zod';
import { apiRequest } from '@/shared/api/client';
import { appConfig, isMockMode } from '@/shared/config/env';
import { mockAuthAdapter } from '@/mocks/auth';
import { authUserSchema, loginSchema, registerSchema, resetSchema, safeReturnTo } from '../schemas';
import type { LoginInput, OAuthProvider, RegisterInput } from '../schemas';
import { getOAuthConfigurationIssue, validateOAuthHandoff } from './oauth-config';

const acceptedSchema = z.object({ accepted: z.boolean() });
/** Proposed contract only; confirm these paths and response schemas with the BE team. */
export const authApi = {
  async login(input: LoginInput) {
    const values = loginSchema.parse(input);
    return isMockMode
      ? mockAuthAdapter.login(values)
      : apiRequest('/auth/login', authUserSchema, { method: 'POST', body: JSON.stringify(values) });
  },
  async register(input: RegisterInput) {
    const { confirmPassword: _confirmation, ...values } = registerSchema.parse(input);
    void _confirmation;
    return isMockMode
      ? mockAuthAdapter.register(input)
      : apiRequest(
          '/auth/register',
          z.object({ verificationRequired: z.boolean(), user: authUserSchema.optional() }),
          {
            method: 'POST',
            body: JSON.stringify(values),
          },
        );
  },
  async forgotPassword(email: string) {
    z.email().parse(email);
    return isMockMode
      ? mockAuthAdapter.forgotPassword()
      : apiRequest('/auth/forgot-password', acceptedSchema, {
          method: 'POST',
          body: JSON.stringify({ email }),
        });
  },
  async resetPassword(input: { password: string; confirmPassword: string; token: string }) {
    resetSchema.parse(input);
    if (!input.token) throw new Error('Thiếu mã khôi phục. Hãy mở liên kết được gửi qua email.');
    return isMockMode
      ? mockAuthAdapter.resetPassword()
      : apiRequest('/auth/reset-password', acceptedSchema, {
          method: 'POST',
          body: JSON.stringify({ password: input.password, token: input.token }),
        });
  },
  async me() {
    return isMockMode ? mockAuthAdapter.me() : apiRequest('/auth/me', authUserSchema);
  },
  async logout() {
    return isMockMode
      ? mockAuthAdapter.logout()
      : apiRequest('/auth/logout', acceptedSchema, { method: 'POST' });
  },
  async startOAuth(
    provider: OAuthProvider,
    intent: 'login' | 'register',
    returnTo: string | null = null,
  ) {
    const issue = getOAuthConfigurationIssue(provider);
    if (issue) throw new Error(issue);
    const result = await apiRequest(`/auth/oauth/${provider}/start`, z.object({ url: z.url() }), {
      method: 'POST',
      body: JSON.stringify({
        intent,
        redirectUri: `${window.location.origin}/auth/callback`,
        returnTo: safeReturnTo(returnTo),
      }),
    });
    const apiOrigin = new URL(appConfig.apiBaseUrl, window.location.origin).origin;
    return validateOAuthHandoff(
      result.url,
      provider,
      provider === 'google' ? appConfig.googleOAuthClientId : appConfig.facebookAppId,
      [apiOrigin],
    );
  },
};
