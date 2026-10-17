import { expect, test, type Locator } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test.use({ reducedMotion: 'reduce' });
test.skip(({ isMobile }) => isMobile, 'Desktop calendar contrast regression.');

async function readableText(link: Locator) {
  return link.evaluate((element) => {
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
      contrast:
        (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05),
      outlineStyle: style.outlineStyle,
      outlineWidth: parseFloat(style.outlineWidth),
    };
  });
}

for (const width of [1440, 1920]) {
  test(`past and upcoming calendar links remain readable at rest, hover and keyboard focus at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.clock.install({ time: new Date('2026-10-14T05:00:00Z') });
    await signInAccount(page);
    await page.goto('/events');
    const past = page.locator('.event-calendar-link-past').first();
    const upcoming = page.locator('.event-calendar-link-upcoming').first();
    for (const link of [past, upcoming]) {
      await page.mouse.move(0, 0);
      expect((await readableText(link)).contrast).toBeGreaterThanOrEqual(4.5);
      const bounds = await link.boundingBox();
      await link.hover();
      expect((await readableText(link)).contrast).toBeGreaterThanOrEqual(4.5);
      expect(await link.boundingBox()).toEqual(bounds);
    }
    await page.mouse.move(0, 0);
    await page.getByRole('button', { name: 'Tháng sau', exact: true }).focus();
    for (const link of [past, upcoming]) {
      await page.keyboard.press('Tab');
      await expect(link).toBeFocused();
      const focused = await readableText(link);
      expect(focused.contrast).toBeGreaterThanOrEqual(4.5);
      expect(focused.outlineStyle).not.toBe('none');
      expect(focused.outlineWidth).toBeGreaterThanOrEqual(2);
    }
  });
}
