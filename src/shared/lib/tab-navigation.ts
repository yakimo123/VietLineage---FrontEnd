/** Horizontal tablists use automatic activation without hijacking page-scroll keys. */
export function nextTabIndex(key: string, current: number, count: number): number | null {
  if (!Number.isInteger(count) || count < 1) return null;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  if (key === 'ArrowRight') return (current + 1) % count;
  if (key === 'ArrowLeft') return (current - 1 + count) % count;
  return null;
}
