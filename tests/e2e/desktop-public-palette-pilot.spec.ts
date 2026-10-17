import { expect, test } from '@playwright/test';
import { administrationFixture } from '../../src/features/administration/data';

test.use({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
test.skip(({ isMobile }) => isMobile, 'Desktop public palette pilot.');

test('applied public palette reaches its shell and retains readable action and motto text', async ({
  page,
}) => {
  await page.goto('/');
  for (const primaryColor of ['#012d1d', '#234b42', '#808080', '#6a8d77', '#ece2c5']) {
    const config = {
      ...administrationFixture.published,
      primaryColor,
      accentColor: '#b58944',
      backgroundColor: '#faf3e6',
      radius: 14,
    };
    await page.evaluate(
      (value) => {
        localStorage.setItem('vietlineage.demo.v1.administration', JSON.stringify(value));
      },
      { ...administrationFixture, published: config, draft: config },
    );
    await page.goto('/families/nguyen-dinh');
    await page.mouse.move(0, 0);
    await expect(page.locator('.clan-hero h1')).toBeVisible();
    const shell = await page.locator('.clan-public-shell').evaluate((element) => {
      const style = getComputedStyle(element);
      return ['--clan-primary', '--clan-accent', '--clan-background', '--clan-radius'].map((key) =>
        style.getPropertyValue(key).trim(),
      );
    });
    expect(shell).toEqual([primaryColor, '#b58944', '#faf3e6', '14px']);
    await expect(page.locator('.clan-nav > .button')).toHaveCSS(
      'background-color',
      `rgb(${[1, 3, 5]
        .map((start) => Number.parseInt(primaryColor.slice(start, start + 2), 16))
        .join(', ')})`,
    );
    const contrasts = await page
      .locator('.clan-nav > .button, .clan-footer-motto')
      .evaluateAll((elements) =>
        elements.map((element) => {
          const luminance = (color: string) => {
            const [red, green, blue] = color
              .match(/[\d.]+/g)!
              .slice(0, 3)
              .map((value) => Number(value) / 255)
              .map((value) =>
                value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
              );
            return red * 0.2126 + green * 0.7152 + blue * 0.0722;
          };
          const style = getComputedStyle(element);
          const foreground = luminance(style.color);
          const background = luminance(style.backgroundColor);
          return (
            (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05)
          );
        }),
      );
    contrasts.forEach((contrast) => expect(contrast).toBeGreaterThanOrEqual(4.5));
    const cta = page.locator('.clan-nav > .button');
    const initialInk = await cta.evaluate((element) => getComputedStyle(element).color);
    await cta.hover();
    const hover = await cta.evaluate((element) => {
      const luminance = (color: string) => {
        const [red, green, blue] = color
          .match(/[\d.]+/g)!
          .slice(0, 3)
          .map((value) => Number(value) / 255)
          .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
        return red * 0.2126 + green * 0.7152 + blue * 0.0722;
      };
      const style = getComputedStyle(element);
      const foreground = luminance(style.color);
      const background = luminance(style.backgroundColor);
      return {
        ink: style.color,
        contrast:
          (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05),
      };
    });
    expect(hover.ink).toBe(initialInk);
    expect(hover.contrast).toBeGreaterThanOrEqual(4.5);
    await expect(page.locator('.clan-top-strip')).toHaveCSS('background-color', 'rgb(116, 20, 23)');
  }
});

test('custom heading ink is readable on both configured paper and fixed Stitch card surfaces', async ({
  page,
}) => {
  await page.goto('/');
  for (const colors of [
    { primaryColor: '#ffffff', backgroundColor: '#faf3e6' },
    { primaryColor: '#f4d58d', backgroundColor: '#012d1d' },
    { primaryColor: '#012d1d', backgroundColor: '#f5f0e6' },
  ]) {
    const config = { ...administrationFixture.published, ...colors };
    await page.evaluate(
      (value) => {
        localStorage.setItem('vietlineage.demo.v1.administration', JSON.stringify(value));
      },
      { ...administrationFixture, published: config, draft: config },
    );
    await page.goto('/families/nguyen-dinh');
    await expect(page.locator('.clan-hero h1')).toBeVisible();
    const results = await page
      .locator(
        '.clan-section-heading h2, .clan-committee-grid article h3, .clan-event-grid article h3, .clan-tree-card strong, .clan-stat-strip strong, .clan-section-heading > p:not(.eyebrow), .clan-about > div > p:not(.eyebrow), .clan-about blockquote, .clan-history-grid article > p, .clan-event-grid article p, .clan-committee-grid article p, .clan-contact aside p, .clan-about figcaption, .clan-tree-card small, .clan-footer-grid p, .clan-contact .button-primary, .clan-hero .button-primary',
      )
      .evaluateAll((elements) => {
        const luminance = (value: string) => {
          const [red, green, blue] = value
            .match(/[\d.]+/g)!
            .slice(0, 3)
            .map((part) => Number(part) / 255)
            .map((channel) =>
              channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
            );
          return red * 0.2126 + green * 0.7152 + blue * 0.0722;
        };
        return elements.map((element) => {
          let surface: Element | null = element;
          let background = 'rgb(255, 255, 255)';
          while (surface) {
            const fill = getComputedStyle(surface).backgroundColor;
            const parts = fill.match(/[\d.]+/g)?.map(Number) ?? [];
            if (parts.length === 3 || (parts.length === 4 && parts[3] > 0)) {
              background = fill;
              break;
            }
            surface = surface.parentElement;
          }
          const ink = luminance(getComputedStyle(element).color);
          const fill = luminance(background);
          return {
            label: element.textContent,
            ratio: (Math.max(ink, fill) + 0.05) / (Math.min(ink, fill) + 0.05),
          };
        });
      });
    expect(results.length).toBeGreaterThan(10);
    for (const result of results)
      expect(result.ratio, `${JSON.stringify(colors)}: ${result.label}`).toBeGreaterThanOrEqual(
        4.5,
      );
    // Text contrast must not rewrite the configured fill or the separately styled hero headline.
    await expect(page.locator('.clan-public-shell')).toHaveCSS(
      '--clan-primary',
      colors.primaryColor,
    );
    await expect(page.locator('.clan-public-shell')).toHaveCSS(
      '--clan-background',
      colors.backgroundColor,
    );
    await expect(page.locator('.clan-hero h1')).toHaveCSS('color', 'rgb(244, 213, 141)');
    if (colors.primaryColor === '#012d1d')
      await expect(page.locator('.clan-section-heading h2').first()).toHaveCSS(
        'color',
        'rgb(1, 45, 29)',
      );
    for (const selector of ['.clan-contact .button-primary', '.clan-hero .button-primary']) {
      const action = page.locator(selector);
      await action.hover();
      const contrast = await action.evaluate((element) => {
        const luminance = (value: string) => {
          const [red, green, blue] = value
            .match(/[\d.]+/g)!
            .slice(0, 3)
            .map((part) => Number(part) / 255)
            .map((channel) =>
              channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
            );
          return red * 0.2126 + green * 0.7152 + blue * 0.0722;
        };
        const style = getComputedStyle(element);
        const ink = luminance(style.color);
        const fill = luminance(style.backgroundColor);
        return (Math.max(ink, fill) + 0.05) / (Math.min(ink, fill) + 0.05);
      });
      expect(contrast, `${selector} hover on ${colors.primaryColor}`).toBeGreaterThanOrEqual(4.5);
    }
    await expect(page.locator('.clan-hero .button-primary')).toHaveCSS('color', 'rgb(1, 45, 29)');
    await page.mouse.move(0, 0);
    await expect(page.locator('.clan-hero .button-primary')).toHaveCSS(
      'background-color',
      'rgb(198, 146, 46)',
    );
    await page.screenshot({
      path: test
        .info()
        .outputPath(
          `clan-theme-${colors.primaryColor.slice(1)}-${colors.backgroundColor.slice(1)}.png`,
        ),
      fullPage: true,
      animations: 'disabled',
    });
  }
});
