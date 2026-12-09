import { currentApiBaseUrl } from './api-base';

/** Keep the branch directly replaceable at build time so API bundles can omit mock adapters. */
export const isMockMode = import.meta.env.VITE_DATA_MODE !== 'api';

/** VITE_* values are public. Never place client secrets in this configuration. */
export const appConfig = Object.freeze({
  dataMode: isMockMode ? ('mock' as const) : ('api' as const),
  apiBaseUrl: currentApiBaseUrl(),
  googleOAuthClientId:
    import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() ||
    import.meta.env.VITE_GOOGLE_OAUTH_CLIENT_ID?.trim() ||
    '',
  appName: 'VietLineage',
});
