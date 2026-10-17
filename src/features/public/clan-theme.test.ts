import { describe, expect, it } from 'vitest';
import { clanBodyColors, clanColorContrast, clanHeadingColors } from './clan-theme';

describe('public clan semantic heading colors', () => {
  it('preserves the default forest-green Stitch heading on paper and cards', () => {
    expect(clanHeadingColors('#012d1d', '#f5f0e6')).toEqual({
      paper: '#012d1d',
      surface: '#012d1d',
    });
  });
  it('uses a readable heading without changing a very light configured primary fill', () => {
    for (const primary of ['#ffffff', '#ece2c5', '#808080', '#6a8d77']) {
      const colors = clanHeadingColors(primary, '#faf3e6');
      expect(clanColorContrast(colors.paper, '#faf3e6')).toBeGreaterThanOrEqual(4.5);
      for (const background of ['#fbf8f1', '#fff9e9', '#ebe8db', '#eef3ec'])
        expect(clanColorContrast(colors.surface, background)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('separates dark-paper ink from the light-card ink instead of blindly inheriting white', () => {
    const colors = clanHeadingColors('#f4d58d', '#012d1d');
    expect(colors.paper).toBe('#f4d58d');
    expect(colors.surface).toBe('#012d1d');
    expect(clanColorContrast(colors.paper, '#012d1d')).toBeGreaterThanOrEqual(4.5);
    expect(clanColorContrast(colors.surface, '#fbf8f1')).toBeGreaterThanOrEqual(4.5);
  });
  it('keeps Stitch body tones on default paper and readable paper tones on a dark theme', () => {
    expect(clanBodyColors('#f5f0e6')).toEqual({
      body: '#24231f',
      muted: '#667067',
      gold: '#885b25',
    });
    for (const paper of ['#012d1d', '#faf3e6', '#808080', '#ffffff', '#000000']) {
      const colors = clanBodyColors(paper);
      for (const color of Object.values(colors))
        expect(clanColorContrast(color, paper)).toBeGreaterThanOrEqual(4.5);
    }
    expect(clanColorContrast('#667067', '#fbf8f1')).toBeGreaterThanOrEqual(4.5);
    for (const shade of ['#eeeadf', '#ebe8db', '#f0ebe0'])
      expect(clanColorContrast('#5e685f', shade)).toBeGreaterThanOrEqual(4.5);
  });
});
