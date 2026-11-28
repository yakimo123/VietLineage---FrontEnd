import { describe, expect, it } from 'vitest';
import {
  authenticationDestination,
  authenticationPath,
  firstFieldErrors,
  loginSchema,
  passwordSchema,
  registerSchema,
  resetSchema,
  safeReturnTo,
} from './schemas';
describe('authentication frontend validation', () => {
  it('routes platform accounts to their own workspace rather than clan onboarding', () => {
    const platform = {
      id: 'platform',
      fullName: 'Platform',
      email: 'platform@example.test',
      role: 'platform-admin' as const,
    };
    expect(authenticationDestination(platform, null)).toBe('/platform');
    expect(authenticationDestination(platform, '/administration')).toBe('/platform');
    expect(authenticationDestination(platform, '/platform?view=services')).toBe(
      '/platform?view=services',
    );
    expect(authenticationDestination(platform, '/platform-fake')).toBe('/platform');
  });
  it('requires login identifier and password', () => {
    expect(loginSchema.safeParse({ identifier: '', password: '', remember: false }).success).toBe(
      false,
    );
  });
  it('requires password complexity and confirmation', () => {
    expect(passwordSchema.safeParse('password').success).toBe(false);
    expect(
      resetSchema.safeParse({ password: 'ValidPass123', confirmPassword: 'Wrong123' }).success,
    ).toBe(false);
  });
  it('requires registration consent and valid email', () => {
    expect(
      registerSchema.safeParse({
        fullName: 'Người thử',
        email: 'invalid',
        password: 'ValidPass123',
        confirmPassword: 'ValidPass123',
        terms: false,
      }).success,
    ).toBe(false);
  });
  it('says what to enter the same way for every empty registration field (V1)', () => {
    const result = registerSchema.safeParse({
      fullName: '',
      email: '',
      password: '',
      confirmPassword: '',
      terms: false,
    });
    expect(result.success).toBe(false);
    expect(firstFieldErrors(result.error?.issues ?? [])).toEqual({
      fullName: 'Hãy nhập họ và tên.',
      email: 'Hãy nhập địa chỉ email.',
      password: 'Hãy nhập mật khẩu.',
      confirmPassword: 'Hãy nhập lại mật khẩu.',
      terms: 'Bạn cần đọc và đồng ý điều khoản.',
    });
    // A one-letter name and a typed but wrong email say what is wrong instead of asking again.
    const partial = registerSchema.safeParse({
      fullName: 'A',
      email: 'abc',
      password: 'ValidPass123',
      confirmPassword: 'ValidPass123',
      terms: true,
    });
    expect(firstFieldErrors(partial.error?.issues ?? [])).toEqual({
      fullName: 'Họ và tên cần ít nhất 2 ký tự.',
      email: 'Địa chỉ email không hợp lệ.',
    });
  });
  it('allows valid registration', () => {
    expect(
      registerSchema.safeParse({
        fullName: 'Người thử',
        email: 'test@example.test',
        password: 'ValidPass123',
        confirmPassword: 'ValidPass123',
        terms: true,
      }).success,
    ).toBe(true);
  });
  it('prevents external and ambiguous redirect targets', () => {
    for (const target of ['https://evil.test', '//evil.test', '/\\evil.test', '/\n/evil.test'])
      expect(safeReturnTo(target)).toBe('/dashboard');
    expect(safeReturnTo('/events/new')).toBe('/events/new');
  });
  it('retains a local destination when switching authentication methods', () => {
    expect(authenticationPath('/login/google', '/events?status=upcoming')).toBe(
      '/login/google?returnTo=%2Fevents%3Fstatus%3Dupcoming',
    );
    expect(authenticationPath('/login', '/families/nguyen-dinh/join')).toBe(
      '/login?returnTo=%2Ffamilies%2Fnguyen-dinh%2Fjoin',
    );
    expect(authenticationPath('/register', null)).toBe('/register');
  });
  it('does not propagate an unsafe return destination through authentication links', () => {
    for (const target of ['https://evil.test', '//evil.test', '/\\evil.test', '/\n/evil.test'])
      expect(authenticationPath('/login/facebook', target)).toBe('/login/facebook');
  });
  it('preserves a public clan join intent but sends new accounts away from private workspace routes', () => {
    const user = {
      id: 'new',
      fullName: 'New Member',
      email: 'new@example.test',
      role: 'member' as const,
    };
    expect(authenticationDestination(user, '/events/new')).toBe('/join');
    expect(authenticationDestination(user, '/families/nguyen-dinh/join')).toBe(
      '/families/nguyen-dinh/join',
    );
    expect(authenticationDestination(user, '//evil.example.test')).toBe('/join');
    expect(authenticationDestination({ ...user, clanId: 'nguyen-dinh' }, '/events')).toBe(
      '/events',
    );
  });
});
