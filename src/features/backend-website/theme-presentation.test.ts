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
  it('draws a theme still on its seeded configuration with its own look, like its preview', () => {
    // BE V28__website_themes.sql (Cổ trang: db/dev/website_themes.sql): primary, background,
    // text, accent.
    const seeded: Array<[string, string, [string, string, string, string]]> = [
      ['DEFAULT', 'default', ['#174538', '#FFF9EE', '#172D24', '#B58A42']],
      ['HERITAGE', 'heritage', ['#174538', '#FFF9EE', '#172D24', '#B58A42']],
      ['GARDEN', 'garden', ['#456D52', '#F1F5E9', '#172D24', '#A98B4B']],
      ['RONG_PHUONG', 'rong-phuong', ['#8C231F', '#FFF5DD', '#172D24', '#C5973D']],
      ['RONG_MAY', '', ['#b02c26', '#fff8e8', '#172d24', '#d0a343']],
      ['CO_TRANG', 'co-trang', ['#8C231F', '#FFF5DD', '#172D24', '#C5973D']],
    ];
    const seed = (code: string, colours: [string, string, string, string]) => ({
      layout: code,
      font: 'BE_VIETNAM_PRO',
      primaryColor: colours[0],
      backgroundColor: colours[1],
      textColor: colours[2],
      accentColor: colours[3],
      backgroundImageUrl: null,
    });
    for (const [code, look, colours] of seeded)
      expect(themePresentation(code, seed(code, colours))).toEqual({
        code,
        look: look || null,
        className: `api-clan-site${look ? ` is-look-${look}` : ''}`,
        style: undefined,
      });
    const coTrang = seed('CO_TRANG', seeded[5]![2]);
    // Any change by a platform administrator applies the whole saved configuration, and the page
    // is marked so that a look lettering on its own painting can keep its titles legible.
    expect(themePresentation('CO_TRANG', { ...coTrang, primaryColor: '#7A1E1A' })).toMatchObject({
      className: 'api-clan-site is-look-co-trang has-saved-background',
      style: { '--cs-red': '#7A1E1A', backgroundColor: '#FFF5DD', backgroundImage: 'none' },
    });
    // Colours alone, with no valid background, leave the look's painting and need no mark.
    expect(
      themePresentation('CO_TRANG', { ...coTrang, primaryColor: '#7A1E1A', backgroundColor: '' })
        .className,
    ).toBe('api-clan-site is-look-co-trang');
    expect(themePresentation('CO_TRANG', { ...coTrang, font: 'SERIF' }).style).toMatchObject({
      fontFamily: "'Noto Serif', Georgia, serif",
      backgroundColor: '#FFF5DD',
    });
    expect(themePresentation('DEFAULT', { ...coTrang, layout: 'DEFAULT' }).style).toMatchObject({
      '--cs-red': '#8C231F',
    });
    expect(themePresentation('CUSTOM', { ...coTrang, layout: 'CO_TRANG' })).toMatchObject({
      look: 'co-trang',
      style: { backgroundColor: '#FFF5DD' },
    });
  });
  it('keeps the look of a theme added in the platform form and left on its starting colours', () => {
    // giaphaviet.site returned CO_TRANG this way on 11/12/2026: the editor preview showed lacquer,
    // while the clan page was painted cream as if an administrator had chosen these colours.
    const formStart = {
      layout: 'CO_TRANG',
      font: 'BE_VIETNAM_PRO',
      primaryColor: '#174538',
      backgroundColor: '#FFF9EE',
      textColor: '#172D24',
      accentColor: '#B58A42',
      backgroundImageUrl: null,
    };
    expect(themePresentation('CO_TRANG', formStart)).toEqual({
      code: 'CO_TRANG',
      look: 'co-trang',
      className: 'api-clan-site is-look-co-trang',
      style: undefined,
    });
    // One colour picked in the form is a real choice, and the whole saved set applies.
    expect(themePresentation('CO_TRANG', { ...formStart, accentColor: '#C5973D' })).toMatchObject({
      className: 'api-clan-site is-look-co-trang has-saved-background',
      style: { backgroundColor: '#FFF9EE', backgroundImage: 'none' },
    });
  });
  it('preserves the existing layout when there is no configuration', () => {
    expect(themePresentation('HERITAGE')).toMatchObject({
      className: 'api-clan-site is-look-heritage',
      style: undefined,
    });
  });
});
