import { expect, test } from '@playwright/test';
import {
  answer,
  go,
  paged,
  recording,
  serve,
  signIn,
  watchConsole,
} from '../support/stitch-replay';

test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'Intercepted API contracts only.');
const capture = process.env.PHASE4_CAPTURE === 'true';
// The library reads its albums; an empty one keeps these layout checks about the sidebar.
const library = { 'GET /clans/3/media-albums': answer(200, paged([])) };
test.use({ reducedMotion: 'no-preference' });

for (const width of [1024, 1366, 1440, 1920]) {
  test(`sidebar labels fit at ${width}px without sideways scrolling`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const errors = watchConsole(page);
    const rec = recording('owner');
    rec.meta.user.fullName = 'Nguyễn Phúc Minh Châu Trường Sơn Huyền Anh';
    await serve(page, rec, library);
    await signIn(page, rec);
    await go(page, '/heritage');
    await expect(page.getByRole('heading', { name: 'Thư viện di sản', exact: true })).toBeVisible();
    await expect(page.locator('aside.desktop-sidebar nav')).not.toHaveAttribute('data-gliding');
    await page.evaluate(() => document.fonts.ready);
    const sidebar = page.locator('aside.desktop-sidebar');
    const measurements = await sidebar.evaluate((element) => {
      const box = element.getBoundingClientRect();
      return {
        width: element.clientWidth,
        scrollWidth: element.scrollWidth,
        outside: [...element.querySelectorAll<HTMLElement>('nav a, .sidebar-account')]
          .filter((item) => item.getBoundingClientRect().right > box.right - 1)
          .map((item) => item.textContent?.trim()),
      };
    });
    expect(measurements.scrollWidth, JSON.stringify(measurements)).toBeLessThanOrEqual(
      measurements.width + 1,
    );
    expect(measurements.outside).toEqual([]);
    const heritage = sidebar.getByRole('link', { name: 'Thư viện di sản', exact: true });
    await expect(heritage).toHaveAttribute('aria-current', 'page');
    await expect(sidebar.getByRole('group', { name: 'Tài khoản đang đăng nhập' })).toContainText(
      rec.meta.user.fullName,
    );
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    expect(errors).toEqual([]);
    if (capture && width === 1024)
      await page.screenshot({ path: test.info().outputPath('sidebar-1024.png'), fullPage: true });
  });
}

test('every item stays inside the list, also beside a classic vertical scrollbar', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 640 });
  const rec = recording('owner');
  await serve(page, rec, library);
  await signIn(page, rec);
  await go(page, '/heritage');
  await page.evaluate(() => document.fonts.ready);
  const sidebar = page.locator('aside.desktop-sidebar');
  // Headless browsers draw no scrollbar; take the 15 px a classic one takes from the list.
  for (const extra of [0, 15]) {
    await sidebar.evaluate((element, px) => {
      element.style.paddingRight = `${16 + px}px`;
    }, extra);
    const fit = await sidebar.evaluate((element) => {
      const nav = element.querySelector('nav')!.getBoundingClientRect();
      const items = [...element.querySelectorAll<HTMLElement>('nav a')];
      const labels = [...element.querySelectorAll<HTMLElement>('nav a > span')];
      return {
        sideways: element.scrollWidth - element.clientWidth,
        past: items.filter((item) => item.getBoundingClientRect().right > nav.right + 0.5).length,
        cut: Math.max(0, ...labels.map((label) => label.scrollWidth - label.clientWidth)),
      };
    });
    expect(fit, `extra ${extra}px`).toEqual({ sideways: 0, past: 0, cut: 0 });
  }
  await expect(sidebar.getByRole('link', { name: 'Thư viện di sản', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
});

test('sidebar groups collapse by keyboard and can be reopened without losing navigation', async ({
  page,
}) => {
  const rec = recording('owner');
  await serve(page, rec, library);
  await signIn(page, rec);
  const sidebar = page.locator('aside.desktop-sidebar');
  const group = sidebar.getByRole('button', { name: 'Gia phả' });
  const tree = sidebar.getByRole('link', { name: 'Cây gia phả', exact: true });
  await expect(group).toHaveAttribute('aria-expanded', 'true');
  await group.click();
  await expect(group).toHaveAttribute('aria-expanded', 'false');
  await expect(group).toBeFocused();
  await expect(tree).toHaveCount(0);
  await expect(sidebar.getByRole('link', { name: 'Quản trị dòng họ' })).toBeHidden();
  await expect(sidebar.getByRole('button', { name: 'Quản lý', exact: true })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await group.press('Enter');
  await expect(group).toHaveAttribute('aria-expanded', 'true');
  await tree.click();
  await expect(page).toHaveURL(/\/trees$/);
  await expect(tree).toHaveAttribute('aria-current', 'page');
});

test('a sidebar group stays the way the reader left it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('owner');
  await serve(page, rec, library);
  await signIn(page, rec);
  const sidebar = page.locator('aside.desktop-sidebar');
  const group = (name: string) => sidebar.getByRole('button', { name, exact: true });
  const isOpen = (name: string, open: boolean) =>
    expect(group(name), name).toHaveAttribute('aria-expanded', String(open));

  // Only the group in use starts open, so the list stays short.
  await isOpen('Gia phả', true);
  await isOpen('Hoạt động dòng họ', false);

  // Opening one group leaves the others alone.
  await group('Hoạt động dòng họ').click();
  await group('Quản lý').click();
  for (const name of ['Gia phả', 'Hoạt động dòng họ', 'Quản lý']) await isOpen(name, true);

  // So does going to another page, from the opened group or outside every group.
  await sidebar.getByRole('link', { name: 'Thư viện di sản', exact: true }).click();
  await expect(page).toHaveURL(/\/heritage$/);
  for (const name of ['Gia phả', 'Hoạt động dòng họ', 'Quản lý']) await isOpen(name, true);
  await sidebar.getByRole('link', { name: 'Bảng điều khiển', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  for (const name of ['Gia phả', 'Hoạt động dòng họ', 'Quản lý']) await isOpen(name, true);

  // A group the reader closes stays closed, until a page inside it is opened.
  await group('Gia phả').click();
  await isOpen('Gia phả', false);
  await sidebar.getByRole('link', { name: 'Thư viện di sản', exact: true }).click();
  await expect(page).toHaveURL(/\/heritage$/);
  await isOpen('Gia phả', false);
  await go(page, '/trees');
  await isOpen('Gia phả', true);
  await isOpen('Quản lý', true);
});

test('a keyboard choice remains focused, readable and reachable after its highlight settles', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 900 });
  const rec = recording('member');
  await serve(page, rec, library);
  await signIn(page, rec);
  await page.evaluate(() => document.fonts.ready);
  const sidebar = page.locator('aside.desktop-sidebar');
  await page
    .locator('aside.desktop-sidebar')
    .getByRole('button', { name: 'Hoạt động dòng họ', exact: true })
    .click();
  const choice = sidebar.getByRole('link', { name: 'Thư viện di sản', exact: true });
  await choice.focus();
  await choice.press('Enter');
  await expect(page).toHaveURL(/\/heritage$/);
  await expect(page.getByRole('heading', { name: 'Thư viện di sản', exact: true })).toBeVisible();
  await expect(sidebar.getByRole('navigation', { name: 'Điều hướng chính' })).not.toHaveAttribute(
    'data-gliding',
  );
  await choice.focus();
  await expect(choice).toBeFocused();
  const size = await sidebar.evaluate((element) => [element.clientWidth, element.scrollWidth]);
  expect(size[1]).toBeLessThanOrEqual(size[0]! + 1);
});

test('turning on reduced motion stops a running sidebar glide immediately', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 900 });
  const rec = recording('owner');
  await serve(page, rec, library);
  await signIn(page, rec);
  const client = await page.context().newCDPSession(page);
  await client.send('Animation.enable');
  await client.send('Animation.setPlaybackRate', { playbackRate: 0.05 });
  const nav = page.locator('aside.desktop-sidebar nav');
  await page
    .locator('aside.desktop-sidebar')
    .getByRole('button', { name: 'Hoạt động dòng họ', exact: true })
    .click();
  const glide = nav.locator('.nav-glide');
  await nav.getByRole('link', { name: 'Thư viện di sản', exact: true }).click();
  await expect
    .poll(() => glide.evaluate((element) => element.getAnimations().length))
    .toBeGreaterThan(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(() => glide.evaluate((element) => element.getAnimations().length)).toBe(0);
  await expect(nav).not.toHaveAttribute('data-gliding');
  await expect(nav.getByRole('link', { name: 'Thư viện di sản', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await client.send('Animation.setPlaybackRate', { playbackRate: 1 });
});
