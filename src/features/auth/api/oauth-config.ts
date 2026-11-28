import { appConfig, isMockMode } from '@/shared/config/env';
import type { OAuthProvider } from '../schemas';

export function getOAuthConfigurationIssue(provider: OAuthProvider) {
  const providerName = provider === 'google' ? 'Google' : 'Facebook';
  if (isMockMode || !appConfig.apiBaseUrl) {
    return `Đăng nhập ${providerName} cần API xác thực của nhóm backend. Hiện bạn có thể đăng ký hoặc đăng nhập bằng email thử trên thiết bị này.`;
  }
  if (provider === 'google' && appConfig.googleOAuthClientId) return null;
  return `Đăng nhập bằng ${providerName} đang được hoàn thiện. Hiện bạn hãy dùng email và mật khẩu.`;
}

/** Backend must generate/verify state, exchange authorization code and establish an HttpOnly session. */
export function validateOAuthHandoff(
  value: string,
  provider: OAuthProvider,
  applicationId: string,
  allowedRedirectOrigins: string[],
) {
  const url = new URL(value);
  const allowedHosts =
    provider === 'google' ? ['accounts.google.com'] : ['www.facebook.com', 'facebook.com'];
  const validPath =
    provider === 'google'
      ? ['/o/oauth2/v2/auth', '/o/oauth2/auth'].includes(url.pathname)
      : /^\/(?:v\d+\.\d+\/)?dialog\/oauth\/?$/.test(url.pathname);
  let redirect: URL;
  try {
    redirect = new URL(url.searchParams.get('redirect_uri') ?? '');
  } catch {
    throw new Error('Liên kết đăng nhập chưa hợp lệ. Hãy thử lại hoặc đăng nhập bằng email.');
  }
  const localRedirect =
    redirect.protocol === 'http:' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(redirect.hostname);
  const matchesContract =
    url.searchParams.get('response_type') === 'code' &&
    url.searchParams.get('client_id') === applicationId &&
    (url.searchParams.get('state')?.length ?? 0) >= 16 &&
    allowedRedirectOrigins.includes(redirect.origin) &&
    (redirect.protocol === 'https:' || localRedirect) &&
    !redirect.username &&
    !redirect.password &&
    !redirect.hash;
  if (
    url.protocol !== 'https:' ||
    url.port ||
    url.username ||
    url.password ||
    url.hash ||
    !allowedHosts.includes(url.hostname) ||
    !validPath ||
    !matchesContract
  ) {
    throw new Error('Liên kết đăng nhập chưa hợp lệ. Hãy thử lại hoặc đăng nhập bằng email.');
  }
  return url.href;
}
