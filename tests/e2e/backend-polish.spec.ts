import { expect, test, type Page, type Route } from '@playwright/test';
import { answer, envelope, go, paged, recording, serve, signIn } from '../support/stitch-replay';

/**
 * Finishing touches (đợt 4), replayed over the recorded clan: a saved change is confirmed with a
 * tick that draws itself once, usage bars fill up to their value, figures line up digit by digit
 * and keyboard focus wears the same gold ring everywhere. With reduced motion nothing moves.
 */
test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Isolated API-mode contract tests replayed from recorded fixtures, not live backend evidence.',
);
test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' });

const free = {
  clanId: 3,
  planCode: 'FREE',
  startsAt: null,
  endsAt: null,
  maxTrees: 100,
  maxMembers: 100000,
};
const plan = {
  id: 1,
  code: 'SANDBOX_30D',
  name: 'Gói 30 ngày',
  description: 'Gói thử nghiệm cho dòng họ.',
  price: 12000,
  currency: 'VND',
  durationDays: 30,
  maxTrees: 200,
  maxMembers: 200000,
  version: 4,
};
const GOLD_RING = 'rgb(136, 91, 37)';

async function open(page: Page) {
  const rec = recording('owner');
  await serve(page, rec, {
    'GET /subscriptions': answer(200, [plan]),
    'GET /clans/3/subscription': answer(200, free),
    'GET /clans/3/subscription/usage': answer(200, {
      subscription: free,
      treeCount: 62,
      memberCount: 41850,
      treesExceeded: false,
      membersExceeded: false,
    }),
    'GET /me/subscription-orders': answer(200, paged([])),
    'PATCH /users/me': async (route: Route) => {
      const body = route.request().postDataJSON() as { fullName: string };
      await route.fulfill({
        status: 200,
        json: envelope(200, { ...rec.meta.user, fullName: body.fullName, avatarUrl: null }),
      });
    },
  });
  await signIn(page, rec);
}
const settled = (page: Page, selector: string) =>
  expect
    .poll(() =>
      page
        .locator(selector)
        .evaluateAll((elements) =>
          elements.reduce((sum, element) => sum + element.getAnimations().length, 0),
        ),
    )
    .toBe(0);

test('a saved change is confirmed with a tick that draws itself once', async ({ page }) => {
  await open(page);
  await go(page, '/account');
  await page.getByLabel('Họ và tên', { exact: true }).fill('Lê Đình Quang');
  await page.getByRole('button', { name: 'Lưu thông tin' }).click();
  const status = page.getByRole('status').filter({ hasText: 'Đã lưu tên và ảnh đại diện.' });
  await expect(status).toBeVisible();
  const tick = status.locator('.saved-mark-tick');
  await expect(tick).toHaveCSS('animation-name', 'vl-mark-tick');
  await expect(status.locator('.saved-mark-ring')).toHaveCSS('animation-name', 'vl-mark-ring');
  // The words carry the meaning; the mark is decoration only.
  await expect(status.locator('.saved-mark')).toHaveAttribute('aria-hidden', 'true');
  // Once drawn, nothing keeps running and the tick stays whole.
  await settled(page, '.saved-mark *');
  await expect(tick).toHaveCSS('stroke-dashoffset', '0px');
});

test('usage bars fill up to their value and the figures line up', async ({ page }) => {
  await open(page);
  await go(page, '/subscription');
  const bars = page.locator('.subscription-meter > i');
  await expect(bars).toHaveCount(2);
  await expect(bars.first()).toHaveCSS('animation-name', 'vl-fill');
  await settled(page, '.subscription-meter > i');
  expect(
    await bars.evaluateAll((items) =>
      items.map((item) => [getComputedStyle(item).scale, item.style.width]),
    ),
  ).toEqual([
    ['none', '62%'],
    ['none', '41.9%'],
  ]);
  // Same-width digits: “111” is exactly as wide as “000” in the usage figures.
  const figures = page.locator('.subscription-usage p').first();
  await expect(figures).toHaveCSS('font-family', /^"VietLineage Figures"/);
  const widths = await figures.evaluate(async (element) => {
    await document.fonts.ready;
    const probe = (text: string) => {
      const span = document.createElement('strong');
      span.textContent = text;
      element.append(span);
      const width = span.getBoundingClientRect().width;
      span.remove();
      return width;
    };
    return [probe('111'), probe('000'), probe('748')];
  });
  expect(widths[0]).toBeCloseTo(widths[1], 1);
  expect(widths[2]).toBeCloseTo(widths[1], 1);
});

test('keyboard focus wears the same gold ring on links, fields and buttons', async ({ page }) => {
  await open(page);
  await go(page, '/account');
  const ring = (selector: string) =>
    page.locator(selector).evaluate((element) => {
      const style = getComputedStyle(element);
      return [style.outlineStyle, style.outlineColor];
    });
  await page.getByLabel('Họ và tên', { exact: true }).focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  expect(await ring(':focus')).toEqual(['solid', GOLD_RING]);
  await page.keyboard.press('Tab');
  expect(await ring(':focus')).toEqual(['solid', GOLD_RING]);
  // A sidebar link reached with the keyboard.
  await page
    .getByRole('navigation', { name: 'Điều hướng chính' })
    .getByRole('button', { name: 'Quản lý', exact: true })
    .click();
  await page
    .getByRole('navigation', { name: 'Điều hướng chính' })
    .getByRole('link', { name: 'Gói dịch vụ', exact: true })
    .focus();
  await page.keyboard.press('Shift+Tab');
  expect(await ring(':focus')).toEqual(['solid', GOLD_RING]);
  // The family tree drawing, which used a different gold before.
  await go(page, '/tree');
  await page.locator('.genealogy-scroll').first().focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  expect(await ring('.genealogy-scroll:focus-visible')).toEqual(['solid', GOLD_RING]);
});

test('with reduced motion the tick and the bars are simply there', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await go(page, '/subscription');
  await expect(page.locator('.subscription-meter > i').first()).toHaveCSS('animation-name', 'none');
  await go(page, '/account');
  await page.getByLabel('Họ và tên', { exact: true }).fill('Lê Đình Quang');
  await page.getByRole('button', { name: 'Lưu thông tin' }).click();
  const tick = page.locator('.saved-mark-tick');
  await expect(tick).toHaveCSS('animation-name', 'none');
  await expect(tick).toHaveCSS('stroke-dashoffset', '0px');
});
