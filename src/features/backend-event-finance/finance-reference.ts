export function suggestFinanceReference(prefix: 'PT' | 'PH' | 'PC' | 'TH', wallClock: string) {
  const date = wallClock.slice(0, 10).replaceAll('-', '');
  const suffix = crypto.randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase();
  return `${prefix}-${date}-${suffix}`;
}
