import { expect, test, type Page } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test.beforeEach(({ browserName }, info) =>
  test.skip(browserName !== 'chromium' || info.project.name !== 'chromium', 'Desktop visual pilot'),
);

async function healthyLayout(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
  ).toBe(true);
  expect(
    await page.evaluate(() =>
      [...document.images]
        .filter((image) => image.complete && image.currentSrc && image.naturalWidth === 0)
        .map((image) => image.currentSrc),
    ),
  ).toEqual([]);
  await expect(page.locator('body')).toHaveCSS(
    'font-family',
    '"Be Vietnam Pro", Arial, sans-serif',
  );
}

for (const width of [1280, 1366, 1440, 1920]) {
  test(`four-screen desktop pilot ${width}: palette, containment, stable controls and assets`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/');
    await expect(page.locator('.home-page h1')).toBeVisible();
    await healthyLayout(page);
    const action = page.locator('.home-hero-actions .home-button').first();
    const before = await action.boundingBox();
    await action.hover();
    await expect(action).toHaveCSS('transform', 'none');
    expect(await action.boundingBox()).toEqual(before);
    await page.screenshot({ path: info.outputPath(`home-${width}.png`), animations: 'disabled' });
    await page.goto('/#photo-restoration');
    await expect(page.locator('.home-photo-comparison')).toBeInViewport();
    await expect(page.locator('.home-photo-comparison img').first()).toHaveAttribute(
      'src',
      '/assets/stitch-family-memory.jpg',
    );
    await expect(page.locator('.home-photo-comparison')).toHaveCSS(
      'border-top-color',
      'rgb(198, 146, 46)',
    );
    await page.screenshot({ path: info.outputPath(`family-${width}.png`), animations: 'disabled' });
    await page.goto('/families/nguyen-dinh');
    await expect(page.locator('.clan-page h1')).toBeVisible();
    await healthyLayout(page);
    await page.screenshot({ path: info.outputPath(`clan-${width}.png`), animations: 'disabled' });
    await signInAccount(page);
    await expect(page.locator('.dashboard-page h1')).toBeVisible();
    await healthyLayout(page);
    await expect(page.locator('.dashboard-page')).toHaveCSS('animation-duration', '0.22s');
    await expect(page.locator('.desktop-sidebar .nav-item.active')).toHaveCSS(
      'box-shadow',
      'rgb(198, 146, 46) 3px 0px 0px 0px inset',
    );
    await page.screenshot({
      path: info.outputPath(`dashboard-${width}.png`),
      fullPage: true,
      animations: 'disabled',
    });
    await page.getByRole('link', { name: 'Cây gia phả', exact: true }).click();
    await expect(page.locator('.tree-person').first()).toBeVisible();
    await healthyLayout(page);
    await expect(page.locator('.genealogy-tree-scale')).toHaveCSS('transform', 'none');
    await page.screenshot({ path: info.outputPath(`tree-${width}.png`), animations: 'disabled' });
    expect(errors).toEqual([]);
  });
}
