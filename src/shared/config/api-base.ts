/** Use the existing Vercel rewrite for the two production Web origins only. */
export function resolveApiBaseUrl(configured: string | undefined, origin: string): string {
  const base = configured?.trim() ?? '';
  if (
    ['https://giaphaviet.site', 'https://www.giaphaviet.site'].includes(origin) &&
    (!base || /^https:\/\/api\.giaphaviet\.site\/api\/v1\/?$/.test(base))
  ) {
    return '/api/v1';
  }
  return base;
}

export function currentApiBaseUrl() {
  return resolveApiBaseUrl(
    import.meta.env.VITE_API_BASE_URL,
    typeof window === 'undefined' ? '' : window.location.origin,
  );
}
