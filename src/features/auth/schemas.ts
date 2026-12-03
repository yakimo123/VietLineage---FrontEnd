import { z } from 'zod';

export const googleLinkPasswordMaxLength = 100;

export const passwordSchema = z
  .string()
  .min(1, 'Hãy nhập mật khẩu.')
  .min(8, 'Mật khẩu cần ít nhất 8 ký tự.')
  .max(100, 'Mật khẩu tối đa 100 ký tự.')
  .regex(/[A-Z]/, 'Cần ít nhất một chữ in hoa.')
  .regex(/[a-z]/, 'Cần ít nhất một chữ thường.')
  .regex(/[0-9]/, 'Cần ít nhất một chữ số.');

/** Keep the first validation message per field so earlier rules (e.g. required/min-length) are not overwritten. */
export function firstFieldErrors(
  issues: readonly { path: readonly PropertyKey[]; message: string }[],
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const issue of issues) {
    const key = String(issue.path[0] ?? '');
    if (key && !(key in result)) result[key] = issue.message;
  }
  return result;
}
export const loginSchema = z.object({
  identifier: z.string().trim().pipe(z.email('Nhập địa chỉ email hợp lệ.')),
  password: z.string().min(1, 'Nhập mật khẩu.').max(128, 'Mật khẩu quá dài.'),
  remember: z.boolean(),
});
export const registerSchema = z
  .object({
    // An empty field always says "Hãy nhập …"; a filled but wrong one says what is wrong.
    fullName: z
      .string()
      .trim()
      .min(1, 'Hãy nhập họ và tên.')
      .min(2, 'Họ và tên cần ít nhất 2 ký tự.')
      .max(100, 'Họ và tên tối đa 100 ký tự.')
      .refine((value) => !/[<>]/.test(value), 'Họ và tên không được chứa ký tự < hoặc >.'),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .min(1, 'Hãy nhập địa chỉ email.')
      .pipe(z.email('Địa chỉ email không hợp lệ.')),
    password: passwordSchema,
    confirmPassword: z.string().min(1, 'Hãy nhập lại mật khẩu.'),
    terms: z.boolean().refine(Boolean, 'Bạn cần đọc và đồng ý điều khoản.'),
  })
  .refine((values) => values.password === values.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Mật khẩu xác nhận chưa trùng khớp.',
  });
export const resetSchema = z
  .object({ password: passwordSchema, confirmPassword: z.string() })
  .refine((values) => values.password === values.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Mật khẩu xác nhận chưa trùng khớp.',
  });
export const authUserSchema = z.object({
  id: z.string(),
  fullName: z.string(),
  email: z.string(),
  avatarUrl: z.string().nullable().optional(),
  role: z.enum(['member', 'contributor', 'manager', 'clan-admin', 'platform-admin']),
  memberId: z.string().optional(),
  clanId: z.string().optional(),
  source: z.literal('backend').optional(),
});
export type AuthUser = z.infer<typeof authUserSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type OAuthProvider = 'google' | 'facebook';
export function safeReturnTo(value: string | null, fallback = '/dashboard') {
  if (!value) return fallback;
  const isInternalPath = value?.startsWith('/') && !value.startsWith('//') && !value.includes('\\');
  const hasControlCharacters = value
    ? Array.from(value).some((character) => character.charCodeAt(0) < 32)
    : false;
  return isInternalPath && !hasControlCharacters ? value : fallback;
}

type AuthenticationPath =
  | '/login'
  | '/register'
  | '/forgot-password'
  | '/verify-email'
  | `/login/${OAuthProvider}`
  | `/register/${OAuthProvider}`;

/** Switching authentication methods must retain only a safe, local destination. */
export function authenticationPath(path: AuthenticationPath, returnTo: string | null) {
  const destination = safeReturnTo(returnTo, '');
  return destination ? `${path}?returnTo=${encodeURIComponent(destination)}` : path;
}

const authenticationPages =
  /^\/(login|register|forgot-password|reset-password|verify-email|auth\/)/;
export function authenticationDestination(user: AuthUser, returnTo: string | null) {
  const destination = safeReturnTo(returnTo);
  // A server account returns to the requested app page; the URL never grants a clan scope.
  if (user.source === 'backend')
    return authenticationPages.test(destination) || destination === '/'
      ? '/dashboard'
      : destination;
  if (user.role === 'platform-admin')
    return destination.startsWith('/platform') && /^\/platform(?:[/?]|$)/.test(destination)
      ? destination
      : '/platform';
  if (user.clanId) return destination;
  return /^\/families\/[a-z0-9-]+\/join(?:\?|$)/.test(destination) ? destination : '/join';
}
