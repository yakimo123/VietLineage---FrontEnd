import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  backgroundImageUrl,
  DEFAULT_TREE_APPEARANCE,
  treeAppearanceSchema,
  treeAppearanceStyle,
  treeBackgroundInk,
  treeColorContrast,
  treeFontFamily,
} from './tree-appearance';
afterEach(() => vi.unstubAllGlobals());
describe('tree appearance policy', () => {
  it('keeps the Stitch default and makes the font available independently of the whole website', () => {
    expect(DEFAULT_TREE_APPEARANCE.backgroundColor).toBe('#f5f0e6');
    expect(treeFontFamily(DEFAULT_TREE_APPEARANCE)).toContain('Be Vietnam Pro');
    const style = treeAppearanceStyle({
      ...DEFAULT_TREE_APPEARANCE,
      font: 'noto-serif',
      fontSize: 18,
    });
    expect(style.fontFamily).toContain('Noto Serif');
    expect(style.fontSize).toBe(18);
  });
  it('only accepts bounded, supported presentation fields and no arbitrary URL', () => {
    for (const patch of [
      { backgroundColor: 'url(https://evil.test)' },
      { fontSize: 100 },
      { font: 'fake' },
      { imageUrl: 'https://evil.test/a.png' },
      { imageOpacity: 9 },
    ])
      expect(treeAppearanceSchema.safeParse({ ...DEFAULT_TREE_APPEARANCE, ...patch }).success).toBe(
        false,
      );
    const result = treeAppearanceSchema.parse({
      ...DEFAULT_TREE_APPEARANCE,
      fullName: 'private',
      token: 'secret',
    });
    expect(result).not.toHaveProperty('fullName');
    expect(result).not.toHaveProperty('token');
  });
  it('rejects SVG, empty/oversized files and disguised HTML before decoding', async () => {
    for (const file of [
      new File(['<svg/>'], 'a.svg', { type: 'image/svg+xml' }),
      new File([], 'a.png', { type: 'image/png' }),
      new File(['<html>'], 'a.png', { type: 'image/png' }),
      new File([new Uint8Array(8 * 1024 * 1024 + 1)], 'a.png', { type: 'image/png' }),
    ])
      await expect(backgroundImageUrl(file)).rejects.toThrow();
  });
  it('keeps exported headings and captions readable on a dark background', () => {
    expect(treeBackgroundInk('#012d1d').text).toBe('#fff9eb');
    expect(treeBackgroundInk('#f5f0e6').text).toBe('#012d1d');
  });
  it('uses gamma-corrected WCAG ratios and chooses readable connector/text colors across custom hex backgrounds', () => {
    expect(treeColorContrast('#000000', '#ffffff')).toBe(21);
    expect(treeColorContrast('#777777', '#ffffff')).toBeCloseTo(4.478, 3);
    expect(() => treeColorContrast('red', '#ffffff')).toThrow();
    for (let red = 0; red <= 255; red += 51)
      for (let green = 0; green <= 255; green += 51)
        for (let blue = 0; blue <= 255; blue += 51) {
          const background = `#${[red, green, blue].map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
          const palette = treeBackgroundInk(background);
          for (const key of ['text', 'muted', 'warning'] as const)
            expect(treeColorContrast(palette[key], background)).toBeGreaterThanOrEqual(4.5);
          for (const key of ['lineage', 'selected', 'marriage', 'coparent', 'ended'] as const)
            expect(treeColorContrast(palette[key], background)).toBeGreaterThanOrEqual(3);
          expect(treeColorContrast(palette.lineage, palette.halo)).toBeGreaterThanOrEqual(4.5);
        }
    const style = treeAppearanceStyle({ ...DEFAULT_TREE_APPEARANCE, backgroundColor: '#012d1d' });
    expect(style).toMatchObject({
      '--tree-bg-color': '#012d1d',
      '--tree-lineage-ink': treeBackgroundInk('#012d1d').lineage,
    });
  });
  it('revokes an allocated object URL when decoding fails', async () => {
    const revoke = vi.fn();
    vi.stubGlobal('URL', { createObjectURL: () => 'blob:test', revokeObjectURL: revoke });
    vi.stubGlobal(
      'Image',
      class {
        async decode() {
          throw new Error('bad image');
        }
      },
    );
    await expect(
      backgroundImageUrl(
        new File([new Uint8Array([137, 80, 78, 71])], 'a.png', { type: 'image/png' }),
      ),
    ).rejects.toThrow();
    expect(revoke).toHaveBeenCalledWith('blob:test');
  });
});
