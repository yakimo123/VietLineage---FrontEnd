import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(browserName !== 'chromium' || testInfo.project.name !== 'chromium', 'Desktop audit');
});

test('desktop lazy navigation preserves the shell and announces the loading state', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await signInAccount(page);
  let releaseChunk!: () => void;
  const chunkGate = new Promise<void>((resolve) => {
    releaseChunk = resolve;
  });
  await page.route(/\/assets\/heritage-(?!data-)[^/]+\.js(?:\?.*)?$/, async (route) => {
    await chunkGate;
    await route.continue();
  });
  try {
    const sidebar = page.locator('.desktop-sidebar');
    await sidebar.getByRole('link', { name: 'Thư viện di sản', exact: true }).click();
    const loading = page.locator('.page-loading--workspace');
    await expect(loading).toBeVisible();
    await expect(loading.getByText('Đang mở trang…', { exact: true })).toBeVisible();
    await expect(sidebar).toBeVisible();
    await expect(sidebar.getByRole('link', { name: 'Thư viện di sản', exact: true })).toHaveCSS(
      'background-color',
      'rgb(1, 45, 29)',
    );
    await expect(page.getByRole('navigation', { name: 'Đường dẫn trang' })).toBeVisible();
    await expect(page.locator('#main-content')).toBeFocused();
    await page.screenshot({ path: test.info().outputPath('workspace-loading.png') });
  } finally {
    releaseChunk();
  }
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tất cả tư liệu');
  await expect(page.locator('.page-loading--workspace')).toHaveCount(0);
});

test('desktop content and dialog use brief non-looping motion without moving tree ports', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await signInAccount(page);
  await expect(page.locator('.dashboard-page h1')).toBeVisible();
  const contentStyle = await page.locator('.dashboard-page').evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      name: style.animationName,
      duration: style.animationDuration,
      iterations: style.animationIterationCount,
      transform: style.transform,
    };
  });
  expect(contentStyle).toEqual({
    name: 'workspace-content-enter',
    duration: '0.22s',
    iterations: '1',
    transform: 'none',
  });
  await page
    .locator('.desktop-sidebar')
    .getByRole('button', { name: 'Hỗ trợ', exact: true })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Hỗ trợ VietLineage', exact: true });
  // Dialogs settle in and out with one brief transition (opacity, rise, scale), never a loop.
  await expect(dialog).toHaveCSS('animation-name', 'none');
  await expect(dialog).toHaveCSS(
    'transition-property',
    'opacity, translate, scale, overlay, display',
  );
  await expect(dialog).toHaveCSS('transition-duration', '0.18s, 0.18s, 0.18s, 0.18s, 0.18s');
  await expect(dialog).toHaveCSS('opacity', '1');
  await page.keyboard.press('Escape');
  await page.goto('/tree');
  const card = page.locator('.tree-person').first();
  await expect(card).toBeVisible();
  const before = await card.boundingBox();
  await card.hover();
  const after = await card.boundingBox();
  expect(after).toEqual(before);
  await expect(card).toHaveCSS('transform', 'none');
});

test('desktop reduced motion removes page and dialog entrance movement', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signInAccount(page);
  await expect(page.locator('.dashboard-page h1')).toBeVisible();
  await expect(page.locator('.dashboard-page')).toHaveCSS('animation-name', 'none');
  const opener = page
    .locator('.desktop-sidebar')
    .getByRole('button', { name: 'Hỗ trợ', exact: true });
  await opener.click();
  const dialog = page.getByRole('dialog', { name: 'Hỗ trợ VietLineage', exact: true });
  await expect(dialog).toHaveCSS('animation-name', 'none');
  await expect(dialog).toHaveCSS('transform', 'none');
  await dialog.getByRole('button', { name: 'Đã hiểu', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(opener).toBeFocused();
});
