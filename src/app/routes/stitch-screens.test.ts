import { describe, expect, it } from 'vitest';
import { stitchScreens } from './stitch-screens';
describe('Stitch export coverage', () => {
  it('maps all 36 unique source screens', () => {
    expect(stitchScreens).toHaveLength(36);
    expect(new Set(stitchScreens.map((screen) => screen.source)).size).toBe(36);
    expect(stitchScreens.map((screen) => screen.id)).toEqual(
      Array.from({ length: 36 }, (_, index) => index + 1),
    );
  });
  it('uses internal URLs only', () => {
    for (const screen of stitchScreens) expect(screen.path).toMatch(/^\/(?!\/)/);
  });
});
