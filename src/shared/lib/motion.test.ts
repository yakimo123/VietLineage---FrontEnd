import { afterEach, describe, expect, it, vi } from 'vitest';
import { motionAllowed, preferredScrollBehavior } from './motion';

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

describe('script animation gate', () => {
  const element = { prototype: { animate: () => undefined } };
  it.each([true, false])('follows the reduced-motion preference: %s', (reduce) => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: reduce }) });
    vi.stubGlobal('Element', element);
    expect(motionAllowed()).toBe(!reduce);
  });
  it('stays still when the browser cannot animate or report the preference', () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
    vi.stubGlobal('Element', { prototype: {} });
    expect(motionAllowed()).toBe(false);
    vi.stubGlobal('window', {});
    vi.stubGlobal('Element', element);
    expect(motionAllowed()).toBe(false);
  });
});
