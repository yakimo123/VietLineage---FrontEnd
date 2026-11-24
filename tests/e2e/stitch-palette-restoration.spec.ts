import { expect, test } from '@playwright/test';
import { administrationFixture } from '../../src/features/administration/data';
import { signInAccount } from './auth-helpers';

test.use({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
test.skip(({ isMobile }) => isMobile, 'Desktop Stitch palette restoration.');

const gold = 'rgb(198, 146, 46)';
const green = 'rgb(1, 45, 29)';
const goldText = 'rgb(136, 91, 37)';

test('family comparison restores the original image, matching framing and gold action', async ({
  page,
}, testInfo) => {
  await page.goto('/#photo-restoration');
  const comparison = page.locator('.home-photo-comparison');
  await expect(comparison).toBeInViewport();
  const images = comparison.locator('img');
  await expect(images).toHaveCount(2);
  for (const image of await images.all()) {
    await expect(image).toHaveAttribute('src', '/assets/stitch-family-memory.jpg');
    await image.evaluate((element: HTMLImageElement) => element.decode());
    expect(await image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(512);
  }
  expect(await images.first().boundingBox()).toEqual(await images.last().boundingBox());
  await expect(comparison).toHaveCSS('border-top-color', gold);
  const action = page.getByRole('link', { name: 'Khám phá phục hồi ảnh', exact: true });
  await expect(action).toHaveCSS('background-color', gold);
  await expect(action).toHaveCSS('color', green);
  for (const width of [1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    await comparison.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`family-comparison-${width}.png`) });
  }
  await page.getByRole('slider', { name: 'So sánh ảnh minh họa' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('slider')).toHaveValue('51');
  await expect(page.locator('.home-ai-note')).toContainText('đang được phát triển');
  await action.click();
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fheritage%2Frestore$/);
});

test('public clan recovers Stitch gold and lacquer accents without white on light gold', async ({
  page,
}, testInfo) => {
  await page.goto('/families/nguyen-dinh');
  await expect(page.locator('.clan-hero h1')).toHaveCSS('color', 'rgb(244, 213, 141)');
  await expect(page.locator('.clan-top-strip')).toHaveCSS('background-color', 'rgb(116, 20, 23)');
  await expect(page.locator('.clan-hero')).toHaveCSS('border-bottom-color', gold);
  await expect(page.locator('.clan-hero .button-primary')).toHaveCSS('background-color', gold);
  await expect(page.locator('.clan-hero .button-primary')).toHaveCSS('color', green);
  await expect(page.locator('.clan-about blockquote')).toHaveCSS('color', goldText);
  await page.evaluate(() => document.fonts.ready);
  for (const width of [1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({ path: testInfo.outputPath(`clan-palette-${width}.png`) });
  }
});

test('palette defaults never overwrite a saved public-page custom accent', async ({ page }) => {
  const pageConfig = { ...administrationFixture.published, accentColor: '#426b58' };
  const state = { ...administrationFixture, published: pageConfig, draft: pageConfig };
  await page.addInitScript((value) => {
    localStorage.setItem('vietlineage.demo.v1.administration', JSON.stringify(value));
  }, state);
  await page.goto('/families/nguyen-dinh');
  await expect(page.locator('.clan-hero')).toHaveCSS('border-bottom-color', 'rgb(66, 107, 88)');
  expect(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem('vietlineage.demo.v1.administration')!).published
          .accentColor,
    ),
  ).toBe('#426b58');
});

test('workspace gold roles remain distinct from forest-green primary actions', async ({
  page,
}, testInfo) => {
  // The mock events fall between 1 October and 15 November 2026: read the dashboard on a day
  // before them, so its gold date badge is there whatever today's date is.
  await page.clock.setFixedTime(new Date('2026-09-20T08:00:00+07:00'));
  await signInAccount(page);
  await expect(page.locator('.desktop-sidebar .nav-item.active')).toHaveCSS(
    'background-color',
    green,
  );
  await expect(page.locator('.desktop-sidebar .nav-item.active')).toHaveCSS(
    'box-shadow',
    `${gold} 3px 0px 0px 0px inset`,
  );
  await expect(page.locator('.dashboard-event-date > span').first()).toHaveCSS(
    'background-color',
    gold,
  );
  await expect(page.locator('.dashboard-stat > div').first()).toHaveCSS('color', goldText);
  await page.screenshot({
    path: testInfo.outputPath('dashboard-palette-1440.png'),
    fullPage: true,
  });
  await page.goto('/members/minh');
  await expect(page.locator('.member-profile')).toBeVisible();
  await expect(page.locator('.member-profile')).toHaveCSS('background-color', 'rgb(251, 248, 241)');
  // The gold top edge is painted in the card's own background (no overflow clip, so the
  // profile's “⋯” list can open past the card).
  expect(
    await page
      .locator('.member-profile')
      .evaluate((element) => getComputedStyle(element).backgroundImage),
  ).toContain(`linear-gradient(${gold}, ${gold})`);
  await page.screenshot({ path: testInfo.outputPath('member-palette-1440.png'), fullPage: true });
  await page.goto('/administration');
  await expect(page.locator('.admin-committee-grid > article').first()).toHaveCSS(
    'border-top-color',
    gold,
  );
  await page.screenshot({ path: testInfo.outputPath('admin-palette-1440.png'), fullPage: true });
  await page.goto('/notifications');
  await expect(page.locator('.notification-summary-row:nth-child(3) strong')).toHaveCSS(
    'background-color',
    gold,
  );
  await page.screenshot({
    path: testInfo.outputPath('notifications-palette-1440.png'),
    fullPage: true,
  });
});

test('authentication and library retain green actions specified by Stitch', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Đăng nhập', exact: true })).toHaveCSS(
    'background-color',
    green,
  );
  await signInAccount(page);
  await page.goto('/heritage');
  await expect(page.locator('.heritage-page .button-primary').first()).toHaveCSS(
    'background-color',
    green,
  );
  await expect(page.locator('.brand img').first()).toHaveAttribute(
    'src',
    '/assets/stitch-logo.png',
  );
});
