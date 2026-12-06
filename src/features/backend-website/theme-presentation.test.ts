import { describe, expect, it } from 'vitest';
import { themePresentation, type ThemeConfiguration } from './model';
const configuration: ThemeConfiguration = {
  layout: 'GARDEN',
  font: 'SERIF',
  primaryColor: '#123456',
  backgroundColor: '#ffffff',
  textColor: '#112233',
  accentColor: '#ab5678',
  backgroundImageUrl: 'https://cdn.example.test/bg.jpg',
};
describe('Saved website theme configuration', () => {
  it('uses the configured layout even for an existing built-in code', () => {
    expect(themePresentation('DEFAULT', configuration).look).toBe('garden');
    expect(themePresentation('HERITAGE', { ...configuration, layout: 'RONG_MAY' }).look).toBeNull();
  });
  it('applies saved colors, font and background to styles actually consumed by the website', () => {
    expect(themePresentation('CUSTOM_THEME', configuration).style).toMatchObject({
      '--cs-red': '#123456',
      '--cs-gold': '#ab5678',
      '--cs-text': '#112233',
      backgroundColor: '#ffffff',
      color: '#112233',
      fontFamily: "'Noto Serif', Georgia, serif",
      backgroundImage: 'url("https://cdn.example.test/bg.jpg")',
    });
  });
  it('rejects unsafe background URLs and invalid colors without creating CSS', () => {
    const style = themePresentation('CUSTOM', {
      ...configuration,
      primaryColor: 'url(https://bad.test)',
      backgroundImageUrl: 'javascript:alert(1)',
    }).style;
    expect(style).not.toHaveProperty('--cs-red');
    expect(style?.backgroundImage).toBe('none');
  });
  it('preserves the existing layout when there is no configuration', () => {
    expect(themePresentation('HERITAGE')).toMatchObject({
      className: 'api-clan-site is-look-heritage',
      style: undefined,
    });
  });
});
