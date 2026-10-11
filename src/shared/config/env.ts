/** VITE_* values are public. Never place client secrets in this configuration. */
export const appConfig = Object.freeze({
  dataMode: import.meta.env.VITE_DATA_MODE === 'api' ? ('api' as const) : ('mock' as const),
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL?.trim() ?? '',
  googleOAuthClientId: import.meta.env.VITE_GOOGLE_OAUTH_CLIENT_ID?.trim() ?? '',
  facebookAppId: import.meta.env.VITE_FACEBOOK_APP_ID?.trim() ?? '',
  appName: 'VietLineage',
});
export const isMockMode = appConfig.dataMode === 'mock';
