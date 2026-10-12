import { afterEach, describe, expect, it, vi } from 'vitest';
import { preferredScrollBehavior } from './motion';

afterEach(() => vi.unstubAllGlobals());

describe('explicit scrolling motion preference', () => {
  it.each([true, false])('reads reduced-motion preference: %s', (reduce) => {
    const matchMedia = vi.fn(() => ({ matches: reduce }));
    vi.stubGlobal('window', { matchMedia });
    expect(preferredScrollBehavior()).toBe(reduce ? 'auto' : 'smooth');
    expect(matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)');
  });
  it('does not assume motion when browser preference APIs are unavailable', () => {
    vi.stubGlobal('window', undefined);
    expect(preferredScrollBehavior()).toBe('auto');
    vi.stubGlobal('window', {});
    expect(preferredScrollBehavior()).toBe('auto');
  });
});
