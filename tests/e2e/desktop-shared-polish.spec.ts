import { expect, test } from '@playwright/test';
import { stitchScreens } from '../../src/app/routes/stitch-screens';
import { registerAccount, signInAccount } from './auth-helpers';

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(browserName !== 'chromium' || testInfo.project.name !== 'chromium', 'Desktop audit');
});

test('desktop source routes expose named interactive controls', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 960 });
  await signInAccount(page);
  for (const screen of stitchScreens) {
    await test.step(`${screen.id}: ${screen.title}`, async () => {
      const onboarding = screen.id === 28 || screen.id === 33;
      if (onboarding) await registerAccount(page, `semantics-${screen.id}@example.test`);
      await page.goto(screen.path);
      await expect(page).toHaveURL((url) => `${url.pathname}${url.search}` === screen.path);
      await expect(page.locator('h1')).toHaveCount(1);
      for (const role of [
        'button',
        'link',
        'textbox',
        'combobox',
        'checkbox',
        'spinbutton',
      ] as const) {
        await expect
          .soft(page.getByRole(role, { name: '', exact: true }), `${screen.id}: unnamed ${role}`)
          .toHaveCount(0);
      }
      if (onboarding) await signInAccount(page);
    });
  }
});

test('desktop sidebar announces one current section on a personal profile', async ({ page }) => {
  await signInAccount(page);
  await page.goto('/members/an');
  const navigation = page.locator('.desktop-sidebar nav');
  await expect(navigation.locator('[aria-current="page"]')).toHaveCount(1);
  await expect(
    navigation.getByRole('link', { name: 'Hồ sơ cá nhân', exact: true }),
  ).toHaveAttribute('aria-current', 'page');
  await expect(
    navigation.getByRole('link', { name: 'Thành viên gia phả', exact: true }),
  ).not.toHaveAttribute('aria-current', 'page');
});

test('desktop support dialog retains keyboard focus and restores its opener', async ({ page }) => {
  await signInAccount(page);
  const opener = page
    .locator('.desktop-sidebar')
    .getByRole('button', { name: 'Hỗ trợ', exact: true });
  await opener.click();
  const dialog = page.getByRole('dialog', { name: 'Hỗ trợ VietLineage', exact: true });
  await expect(dialog).toBeVisible();
  for (let index = 0; index < 8; index++) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  }
  await dialog.getByRole('button', { name: 'Đóng thông tin', exact: true }).focus();
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByRole('button', { name: 'Đã hiểu', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Đóng thông tin', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(opener).toBeFocused();
});

test('desktop dashboard keeps the Stitch two-plus-one attention layout with real review data', async ({
  page,
}) => {
  await signInAccount(page);
  const attention = page.locator('.dashboard-attention');
  await expect(
    attention.getByRole('heading', { name: 'Đề xuất chờ phê duyệt', exact: true }),
  ).toBeVisible();
  await expect(attention.getByText(/\d+ đề xuất đang chờ kiểm tra/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Hoạt động gần đây', exact: true })).toBeVisible();
  await expect(page.locator('.dashboard-recent-activity li')).toHaveCount(4);
  for (const width of [1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 960 });
    const boxes = await attention.locator(':scope > div').evaluateAll((elements) =>
      elements.map((element) => {
        const { left, right, top, bottom } = element.getBoundingClientRect();
        return { left, right, top, bottom };
      }),
    );
    expect(boxes).toHaveLength(3);
    expect(Math.abs(boxes[0].top - boxes[1].top)).toBeLessThan(1);
    expect(boxes[0].right).toBeLessThan(boxes[1].left);
    expect(boxes[2].top).toBeGreaterThanOrEqual(Math.max(boxes[0].bottom, boxes[1].bottom));
    expect(Math.abs(boxes[2].left - boxes[0].left)).toBeLessThan(1);
    expect(Math.abs(boxes[2].right - boxes[1].right)).toBeLessThan(1);
    for (const control of await attention.getByRole('link').all()) {
      const box = await control.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    }
    await page.screenshot({
      path: test.info().outputPath(`dashboard-polish-${width}.png`),
      animations: 'disabled',
    });
  }
  await attention.getByRole('link', { name: 'Xem đề xuất', exact: true }).click();
  await expect(page).toHaveURL(/\/administration\/approvals$/);
});

test('ordinary members do not receive dashboard administrative review or activity panels', async ({
  page,
}) => {
  await signInAccount(page, 'member@example.test');
  await expect(
    page.getByRole('heading', { name: 'Đề xuất chờ phê duyệt', exact: true }),
  ).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Hoạt động gần đây', exact: true })).toHaveCount(
    0,
  );
  await expect(
    page.locator('.dashboard-attention a[href="/administration/approvals"]'),
  ).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: 'Ký ức và câu chuyện dòng họ', exact: true }),
  ).toBeVisible();
  await expect(page.locator('.dashboard-attention a[href="/members/hung"]')).toBeVisible();
});
