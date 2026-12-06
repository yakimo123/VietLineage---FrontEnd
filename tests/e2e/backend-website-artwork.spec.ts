import { expect, test } from '@playwright/test';
import { envelope, paged, expectNoSideScroll } from '../support/stitch-replay';

test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'API contract fixtures.');

test('public website applies the configuration saved by platform admin', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/public/clan-websites/le12'))
      return route.fulfill({
        json: envelope(200, {
          slug: 'le12',
          title: 'Dòng họ Lê',
          description: 'Website dùng mẫu do quản trị viên cấu hình.',
          theme: 'DEFAULT',
          themeConfiguration: {
            layout: 'GARDEN',
            font: 'SERIF',
            primaryColor: '#123456',
            backgroundColor: '#f1f5e9',
            textColor: '#172d24',
            accentColor: '#a98b4b',
            backgroundImageUrl: null,
          },
        }),
      });
    if (['posts', 'events', 'albums'].some((resource) => path.endsWith(`/${resource}`)))
      return route.fulfill({ json: envelope(200, paged([])) });
    return route.fulfill({ status: 404, json: envelope(404, null) });
  });
  await page.goto('/families/le12');
  const website = page.locator('.api-clan-site');
  await expect(website).toHaveClass(/is-look-garden/);
  await expect(website).toHaveCSS('background-color', 'rgb(241, 245, 233)');
  await expect(website).toHaveCSS('background-image', 'none');
  await expect(website).toHaveCSS('color', 'rgb(23, 45, 36)');
  await expect(website).toHaveCSS('font-family', /Noto Serif/);
  await expectNoSideScroll(page);
});

test('homepage artwork follows all six themes without cropping at laptop and phone widths', async ({
  page,
}, testInfo) => {
  let theme = 'DEFAULT';
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/v1/public/clan-websites/le12')
      return route.fulfill({
        json: envelope(200, {
          slug: 'le12',
          title: 'Dòng họ Lê',
          theme,
          description:
            'Gìn giữ cội nguồn, trao truyền những câu chuyện gia đình và gắn kết các thế hệ con cháu.',
        }),
      });
    if (['posts', 'events', 'albums'].some((resource) => path.endsWith(`/${resource}`)))
      return route.fulfill({ json: envelope(200, paged([])) });
    return route.fulfill({ status: 404, json: envelope(404, null) });
  });
  const palettes = new Set<string>();
  for (const code of ['DEFAULT', 'HERITAGE', 'GARDEN', 'RONG_MAY', 'RONG_PHUONG', 'CO_TRANG']) {
    theme = code;
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/families/le12');
    const illustration = page.getByRole('img', { name: 'Minh họa cây cội nguồn' });
    await expect(illustration).toBeVisible();
    await expect(page.locator('.api-clan-site-intro img')).toHaveCount(0);
    const inks = await illustration.evaluate((element) => {
      const tree = element.querySelector('.clan-intro-artwork-tree')!;
      return [
        getComputedStyle(tree).backgroundColor,
        getComputedStyle(element).backgroundColor,
      ].join('/');
    });
    palettes.add(inks);
    await expect(page.locator('.clan-intro-artwork-tree')).toHaveCSS(
      'mask-image',
      /banyan-engraving\.png/,
    );
    await expectNoSideScroll(page);
    await page
      .locator('.api-clan-site-intro')
      .screenshot({ path: testInfo.outputPath(`intro-${code}-1280.png`) });
    await page.setViewportSize({ width: 390, height: 844 });
    await expectNoSideScroll(page);
    const box = (await illustration.boundingBox())!;
    expect(box.width).toBeGreaterThan(200);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    await page
      .locator('.api-clan-site-intro')
      .screenshot({ path: testInfo.outputPath(`intro-${code}-390.png`) });
  }
  expect(palettes.size).toBe(6);
  const asset = await page.request.get('/assets/website-themes/shared/banyan-engraving.png');
  expect(asset.status()).toBe(200);
  expect(asset.headers()['content-type']).toContain('image/png');
});
