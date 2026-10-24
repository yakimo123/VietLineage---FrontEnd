import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MOTION_EASE } from './motion';
import { SPRING_EASE, springEase } from './glide';

afterEach(() => vi.unstubAllGlobals());

const points = (curve: string) =>
  curve
    .replace(/^linear\(|\)$/g, '')
    .split(',')
    .map((part) => Number(part.trim().split(/\s+/)[0]));

describe('the gliding highlight spring', () => {
  it('starts at rest, passes its target only slightly and settles there', () => {
    const values = points(SPRING_EASE);
    expect(values[0]).toBe(0);
    expect(values.at(-1)).toBe(1);
    expect(Math.max(...values)).toBeGreaterThan(1);
    expect(Math.max(...values)).toBeLessThan(1.05);
  });

  it('is the same curve as the --ease-spring token', () => {
    const tokens = readFileSync(new URL('../styles/tokens.css', import.meta.url), 'utf8');
    const token = /--ease-spring:\s*(linear\([^)]*\))/.exec(tokens)?.[1];
    const tidy = (curve = '') => curve.replace(/\s+/g, ' ').replace(/\( | \)/g, (s) => s.trim());
    expect(tidy(token)).toBe(SPRING_EASE);
  });

  it('gives less past the target where the group leaves little room, never more', () => {
    vi.stubGlobal('CSS', { supports: () => true });
    const peak = (give: number) => Math.max(...points(springEase(give)));
    expect(peak(1)).toBeCloseTo(1.046, 3);
    expect(peak(0.5)).toBeCloseTo(1.023, 3);
    expect(peak(0)).toBe(1);
    expect(peak(-2)).toBe(1);
    expect(peak(7)).toBeCloseTo(1.046, 3);
    // Still a curve from rest to the target, with the same timing.
    const half = points(springEase(0.5));
    expect([half[0], half.at(-1), half.length]).toEqual([0, 1, points(SPRING_EASE).length]);
  });

  it('falls back to the usual ease-out where CSS linear() is unknown', () => {
    vi.stubGlobal('CSS', { supports: () => true });
    expect(springEase()).toBe(SPRING_EASE);
    vi.stubGlobal('CSS', { supports: () => false });
    expect(springEase()).toBe(MOTION_EASE);
    vi.stubGlobal('CSS', undefined);
    expect(springEase()).toBe(MOTION_EASE);
  });
});
