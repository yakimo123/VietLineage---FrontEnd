/** Keep the branch directly replaceable at build time so API bundles can omit mock adapters. */
export const isMockMode = import.meta.env.VITE_DATA_MODE !== 'api';

/** VITE_* values are public. Never place client secrets in this configuration. */
export const appConfig = Object.freeze({
  dataMode: isMockMode ? ('mock' as const) : ('api' as const),
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL?.trim() ?? '',
  googleOAuthClientId: import.meta.env.VITE_GOOGLE_OAUTH_CLIENT_ID?.trim() ?? '',
  facebookAppId: import.meta.env.VITE_FACEBOOK_APP_ID?.trim() ?? '',
  appName: 'VietLineage',
});
