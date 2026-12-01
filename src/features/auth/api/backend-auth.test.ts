import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  activateBackendIdentity,
  backendAuth,
  backendIdentity,
  backendUserSchema,
} from './backend-auth';
import {
  beginTokenSession,
  endTokenSession,
  readTokenSession,
  type TokenPair,
} from '@/shared/api/token-session';
import type { RegisterInput } from '../schemas';

const base = 'https://api.example.test/api/v1';
const user = {
  id: 23,
  email: 'member@example.test',
  fullName: 'Thành viên thử nghiệm',
  status: 'ACTIVE' as const,
  emailVerified: true,
  phoneVerified: false,
};
const pair = (label: string): TokenPair => ({
  accessToken: `${label}-access`,
  refreshToken: `${label}-refresh`,
  tokenType: 'Bearer',
  expiresIn: 60,
});
function wrapped(data?: unknown, status = 200) {
  return new Response(
    JSON.stringify({ status, message: 'Success', ...(data === undefined ? {} : { data }) }),
    { status },
  );
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
const registration: RegisterInput = {
  fullName: user.fullName,
  email: user.email,
  password: 'Fictional2026!',
  confirmPassword: 'Fictional2026!',
  terms: true,
};
beforeEach(() => {
  endTokenSession();
  vi.stubEnv('VITE_API_BASE_URL', base);
});
afterEach(() => {
  endTokenSession();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('verified backend identity and credential activation', () => {
  it('maps verified identity without trusting extra role/clan/member grants', () => {
    const parsed = backendUserSchema.parse({
      ...user,
      role: 'platform-admin',
      clanId: 'forged',
      memberId: 'forged',
    });
    expect(backendIdentity(parsed)).toEqual({
      id: '23',
      email: user.email,
      fullName: user.fullName,
      role: 'member',
      source: 'backend',
    });
  });
  it.each(['INACTIVE', 'PENDING', 'BANNED'] as const)('rejects non-active status %s', (status) => {
    expect(() => backendIdentity({ ...user, status })).toThrow('không còn hoạt động');
  });
  it('rejects active but unverified identity', () => {
    expect(() => backendIdentity({ ...user, emailVerified: false })).toThrow('chưa được xác minh');
  });
  it.each([0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1])('rejects unsafe backend ID %s', (id) => {
    expect(backendUserSchema.safeParse({ ...user, id }).success).toBe(false);
  });
  it('sends actual login fields and waits for UI activation before committing tokens', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(wrapped({ ...pair('a'), user }));
    vi.stubGlobal('fetch', fetchMock);
    const identity = await backendAuth.login({
      identifier: user.email,
      password: registration.password,
      remember: true,
    });
    expect(readTokenSession()).toBeNull();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`${base}/auth/login`);
    expect(JSON.parse(String(init?.body))).toEqual({
      email: user.email,
      password: registration.password,
    });
    expect(new Headers(init?.headers).get('Authorization')).toBeNull();
    expect(init?.credentials).toBe('omit');
    activateBackendIdentity(identity);
    expect(readTokenSession()?.accessToken).toBe('a-access');
    expect(() => activateBackendIdentity(identity)).toThrow('không còn hợp lệ');
    expect(() => activateBackendIdentity({ ...identity })).toThrow('không còn hợp lệ');
  });
  it('rejects a late login after a different server session has begun', async () => {
    const response = deferred<Response>();
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockReturnValue(response.promise));
    const result = backendAuth
      .login({ identifier: user.email, password: registration.password, remember: false })
      .catch((error: unknown) => error);
    beginTokenSession(pair('b'));
    response.resolve(wrapped({ ...pair('a'), user }));
    expect(await result).toMatchObject({ status: 401 });
    expect(readTokenSession()?.accessToken).toBe('b-access');
  });
  it('links a Google credential with the current password through the existing login session flow', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(wrapped({ ...pair('linked'), user }));
    vi.stubGlobal('fetch', fetchMock);

    const identity = await backendAuth.googleLink('fictional-google-token', registration.password);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`${base}/auth/google/link`);
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({
      idToken: 'fictional-google-token',
      currentPassword: registration.password,
    });
    expect(readTokenSession()).toBeNull();
    activateBackendIdentity(identity);
    expect(readTokenSession()?.accessToken).toBe('linked-access');
  });
  it('does not activate credentials returned with an unverified login user', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(wrapped({ ...pair('a'), user: { ...user, emailVerified: false } })),
    );
    await expect(
      backendAuth.login({
        identifier: user.email,
        password: registration.password,
        remember: false,
      }),
    ).rejects.toMatchObject({ status: 403 });
    expect(readTokenSession()).toBeNull();
  });
  it('registers without logging in or transmitting FE-only confirmation/consent', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(wrapped({ ...user, emailVerified: false }, 201));
    vi.stubGlobal('fetch', fetchMock);
    await expect(backendAuth.register(registration)).resolves.toEqual({
      verificationRequired: true,
      user: undefined,
    });
    expect(fetchMock.mock.calls[0]![0]).toBe(`${base}/auth/register`);
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]?.body))).toEqual({
      email: registration.email,
      password: registration.password,
      fullName: registration.fullName,
    });
    expect(readTokenSession()).toBeNull();
  });
  it('says the email could not be sent when the server has no mail service', async () => {
    // The BE Docker stack has no SMTP: 503 without a code, and nothing is created.
    const unavailable = () =>
      new Response(
        JSON.stringify({ status: 503, message: 'Email service temporarily unavailable' }),
        { status: 503 },
      );
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockImplementation(async () => unavailable()),
    );
    await expect(backendAuth.register(registration)).rejects.toMatchObject({
      status: 503,
      message: 'Chưa gửi được email xác minh nên tài khoản chưa được tạo. Vui lòng thử lại sau.',
    });
    await expect(backendAuth.forgotPassword(user.email)).rejects.toMatchObject({
      message: 'Chưa gửi được email đặt lại mật khẩu. Vui lòng thử lại sau.',
    });
    await expect(backendAuth.resendVerificationOtp(user.email)).rejects.toMatchObject({
      message: 'Chưa gửi lại được mã xác minh qua email. Vui lòng thử lại sau.',
    });
  });
  it('requires tokens for /users/me and maps the identity without fake memberships', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(wrapped(user));
    vi.stubGlobal('fetch', fetchMock);
    await expect(backendAuth.me()).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).not.toHaveBeenCalled();
    beginTokenSession(pair('a'));
    await expect(backendAuth.me()).resolves.toEqual({
      id: '23',
      fullName: user.fullName,
      email: user.email,
      role: 'member',
      source: 'backend',
    });
    expect(fetchMock.mock.calls[0]![0]).toBe(`${base}/users/me`);
    expect(new Headers(fetchMock.mock.calls[0]![1]?.headers).get('Authorization')).toBe(
      'Bearer a-access',
    );
  });
  it('clears credentials immediately even when server revocation fails', async () => {
    beginTokenSession(pair('a'));
    const response = deferred<Response>();
    const fetchMock = vi.fn<typeof fetch>().mockReturnValue(response.promise);
    vi.stubGlobal('fetch', fetchMock);
    const result = backendAuth.logout().catch((error: unknown) => error);
    expect(readTokenSession()).toBeNull();
    expect(fetchMock.mock.calls[0]![0]).toBe(`${base}/auth/logout`);
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]?.body))).toEqual({
      refreshToken: 'a-refresh',
    });
    expect(new Headers(fetchMock.mock.calls[0]![1]?.headers).get('Authorization')).toBeNull();
    response.resolve(new Response('{}', { status: 503 }));
    expect(await result).toMatchObject({ status: 503 });
    expect(readTokenSession()).toBeNull();
  });
  it('late logout failure cannot clear a newer login', async () => {
    beginTokenSession(pair('a'));
    const response = deferred<Response>();
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockReturnValue(response.promise));
    const result = backendAuth.logout().catch((error: unknown) => error);
    beginTokenSession(pair('b'));
    response.resolve(new Response('{}', { status: 401 }));
    expect(await result).toMatchObject({ status: 401 });
    expect(readTokenSession()?.accessToken).toBe('b-access');
  });
});

describe('email verification and three-step password recovery contract', () => {
  it('sends verification/resend requests without requiring login or creating tokens', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => wrapped());
    vi.stubGlobal('fetch', fetchMock);
    await backendAuth.verifyEmail({ email: user.email, otp: '123456' });
    await backendAuth.resendVerificationOtp(user.email);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      `${base}/auth/verify-email`,
      `${base}/auth/resend-verification-otp`,
    ]);
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]?.body))).toEqual({
      email: user.email,
      otp: '123456',
    });
    expect(JSON.parse(String(fetchMock.mock.calls[1]![1]?.body))).toEqual({ email: user.email });
    expect(readTokenSession()).toBeNull();
  });
  it('passes verified resetToken to final newPassword, never email or OTP', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(wrapped())
      .mockResolvedValueOnce(
        wrapped({
          resetToken: 'fictional-one-time-reset-token',
          expiresIn: 300,
          passwordChangedAt: null,
        }),
      )
      .mockResolvedValueOnce(wrapped());
    vi.stubGlobal('fetch', fetchMock);
    await expect(backendAuth.forgotPassword(user.email)).resolves.toEqual({ accepted: true });
    const verified = await backendAuth.verifyResetOtp({ email: user.email, otp: '123456' });
    expect(verified).toEqual({ resetToken: 'fictional-one-time-reset-token', expiresIn: 300 });
    await expect(
      backendAuth.resetPassword({ password: registration.password, token: verified.resetToken }),
    ).resolves.toEqual({ accepted: true });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      `${base}/auth/forgot-password`,
      `${base}/auth/verify-reset-otp`,
      `${base}/auth/reset-password`,
    ]);
    expect(JSON.parse(String(fetchMock.mock.calls[2]![1]?.body))).toEqual({
      resetToken: 'fictional-one-time-reset-token',
      newPassword: registration.password,
    });
    expect(readTokenSession()).toBeNull();
  });
  it('rejects malformed reset-token responses instead of pretending OTP verification succeeded', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(wrapped({ expiresIn: 300 })));
    await expect(backendAuth.verifyResetOtp({ email: user.email, otp: '123456' })).rejects.toThrow(
      'chưa đầy đủ',
    );
    expect(readTokenSession()).toBeNull();
  });
});
