import { z } from 'zod';
import { apiDataRequest, apiVoidRequest, ApiError } from '@/shared/api/client';
import {
  beginTokenSession,
  endTokenSession,
  readTokenSession,
  tokenPairSchema,
  tokenSessionEpoch,
  type TokenPair,
} from '@/shared/api/token-session';
import type { AuthUser, LoginInput, RegisterInput } from '../schemas';

/**
 * The server answers 503 when it cannot send the email (for example a stack without mail
 * settings). The request is rolled back, so say exactly that instead of a generic outage.
 */
function mailIssue(error: unknown, message: string) {
  return error instanceof ApiError && error.status === 503
    ? new ApiError(message, error.status, error.errorCode, error.fields)
    : error;
}

export const backendUserSchema = z.object({
  id: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  email: z.email(),
  fullName: z.string().min(1),
  phone: z.string().nullable().optional(),
  avatarUrl: z.string().nullable().optional(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'PENDING', 'BANNED']),
  emailVerified: z.boolean(),
  phoneVerified: z.boolean(),
});
const loginResponseSchema = tokenPairSchema.extend({ user: backendUserSchema });
const pending = new WeakMap<AuthUser, TokenPair>();

/** /users/me has no role/membership/capabilities. Never invent an administrator grant. */
export function backendIdentity(value: z.infer<typeof backendUserSchema>): AuthUser {
  if (value.status !== 'ACTIVE' || !value.emailVerified)
    throw new ApiError('Tài khoản chưa được xác minh hoặc không còn hoạt động.', 403);
  return {
    id: String(value.id),
    fullName: value.fullName,
    email: value.email,
    ...(value.avatarUrl ? { avatarUrl: value.avatarUrl } : {}),
    role: 'member',
    source: 'backend',
  };
}

/** Only the still-current UI attempt commits credentials. A late login response cannot replace a newer session. */
export function activateBackendIdentity(user: AuthUser) {
  const tokens = pending.get(user);
  if (!tokens) throw new ApiError('Yêu cầu đăng nhập không còn hợp lệ. Hãy đăng nhập lại.', 401);
  pending.delete(user);
  beginTokenSession(tokens);
}
export const backendAuth = {
  async login(input: LoginInput) {
    const startingEpoch = tokenSessionEpoch();
    const result = await apiDataRequest('/auth/login', loginResponseSchema, {
      auth: 'none',
      method: 'POST',
      body: JSON.stringify({ email: input.identifier, password: input.password }),
    }).catch((error: unknown) => {
      // Login is refused with 403 until the email is verified (or the account is disabled).
      if (error instanceof ApiError && error.status === 403)
        throw new ApiError(
          'Tài khoản chưa xác minh email hoặc đang tạm khóa. Hãy xác minh email bằng mã OTP rồi đăng nhập lại.',
          403,
          error.errorCode,
        );
      throw error;
    });
    if (startingEpoch !== tokenSessionEpoch())
      throw new ApiError('Phiên tài khoản đã thay đổi. Hãy đăng nhập lại.', 401);
    const user = backendIdentity(result.user);
    pending.set(user, tokenPairSchema.parse(result));
    return user;
  },
  async register(input: RegisterInput) {
    await apiDataRequest('/auth/register', backendUserSchema, {
      auth: 'none',
      method: 'POST',
      body: JSON.stringify({
        email: input.email,
        password: input.password,
        fullName: input.fullName,
      }),
    }).catch((error: unknown) => {
      throw mailIssue(
        error,
        'Chưa gửi được email xác minh nên tài khoản chưa được tạo. Vui lòng thử lại sau.',
      );
    });
    return { verificationRequired: true, user: undefined };
  },
  async me() {
    if (!readTokenSession()) throw new ApiError('Vui lòng đăng nhập để tiếp tục.', 401);
    return backendIdentity(await apiDataRequest('/users/me', backendUserSchema));
  },
  async logout() {
    const session = readTokenSession();
    // Local credentials must be removed even when server revocation is unavailable.
    endTokenSession(session?.epoch);
    if (session)
      await apiVoidRequest('/auth/logout', {
        auth: 'none',
        method: 'POST',
        body: JSON.stringify({ refreshToken: session.refreshToken }),
      });
    return { accepted: true };
  },
  async forgotPassword(email: string) {
    await apiVoidRequest('/auth/forgot-password', {
      auth: 'none',
      method: 'POST',
      body: JSON.stringify({ email }),
    }).catch((error: unknown) => {
      throw mailIssue(error, 'Chưa gửi được email đặt lại mật khẩu. Vui lòng thử lại sau.');
    });
    return { accepted: true };
  },
  async verifyEmail(input: { email: string; otp: string }) {
    await apiVoidRequest('/auth/verify-email', {
      auth: 'none',
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  async resendVerificationOtp(email: string) {
    await apiVoidRequest('/auth/resend-verification-otp', {
      auth: 'none',
      method: 'POST',
      body: JSON.stringify({ email }),
    }).catch((error: unknown) => {
      throw mailIssue(error, 'Chưa gửi lại được mã xác minh qua email. Vui lòng thử lại sau.');
    });
  },
  async verifyResetOtp(input: { email: string; otp: string }) {
    return apiDataRequest(
      '/auth/verify-reset-otp',
      z.object({ resetToken: z.string().min(1), expiresIn: z.number().int().positive() }),
      {
        auth: 'none',
        method: 'POST',
        body: JSON.stringify(input),
      },
    );
  },
  async resetPassword(input: { password: string; token: string }) {
    await apiVoidRequest('/auth/reset-password', {
      auth: 'none',
      method: 'POST',
      body: JSON.stringify({ resetToken: input.token, newPassword: input.password }),
    });
    return { accepted: true };
  },
};
