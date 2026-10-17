import { expect, test, type Page } from '@playwright/test';
import { signInAccount } from './auth-helpers';

const baseline = process.env.ACCOUNT_IDENTITY_BASELINE === 'true';

test.beforeEach(({ browserName }, info) =>
  test.skip(
    browserName !== 'chromium' || info.project.name !== 'chromium',
    'Desktop account pilot',
  ),
);

function accountCard(page: Page) {
  return page.locator('.desktop-sidebar').getByRole('group', {
    name: 'Tài khoản đang đăng nhập',
    exact: true,
  });
}

for (const width of [1280, 1366, 1440, 1920]) {
  test(`sidebar visual sample ${width}: account identity and stable actions`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: width === 1366 ? 768 : 900 });
    await signInAccount(page);
    await expect(page.locator('.dashboard-page h1')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const sidebar = page.locator('.desktop-sidebar');
    await sidebar.screenshot({
      path: info.outputPath(`sidebar-top-${width}.png`),
      animations: 'disabled',
    });
    if (!baseline) {
      await expect(accountCard(page)).toContainText('Nguyễn Đình An');
      await expect(accountCard(page)).toContainText('Quản trị dòng họ');
      await expect(accountCard(page)).toHaveCSS('border-top-color', 'rgb(217, 184, 121)');
      const bounds = await accountCard(page).boundingBox();
      const sidebarBounds = await sidebar.boundingBox();
      expect(bounds).not.toBeNull();
      expect(sidebarBounds).not.toBeNull();
      expect(bounds!.x).toBeGreaterThanOrEqual(sidebarBounds!.x);
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(
        sidebarBounds!.x + sidebarBounds!.width,
      );
      expect(
        await sidebar.evaluate((element) => element.scrollWidth <= element.clientWidth + 1),
      ).toBe(true);
      const logout = sidebar.getByRole('button', { name: 'Đăng xuất', exact: true });
      await logout.scrollIntoViewIfNeeded();
      await expect(logout).toBeInViewport();
      await logout.focus();
      await expect(logout).toBeFocused();
      const initial = await logout.boundingBox();
      await logout.hover();
      await expect(logout).toHaveCSS('transform', 'none');
      expect(await logout.boundingBox()).toEqual(initial);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      expect(
        await logout.evaluate((element) =>
          getComputedStyle(element)
            .transitionDuration.split(',')
            .every((duration) => parseFloat(duration) <= 0.01),
        ),
      ).toBe(true);
    }
    await sidebar.screenshot({
      path: info.outputPath(`sidebar-${width}.png`),
      animations: 'disabled',
    });
  });
}

for (const account of [
  {
    email: 'admin@example.test',
    name: 'Nguyễn Đình An',
    role: 'Quản trị dòng họ',
    administration: true,
    content: false,
  },
  {
    email: 'member@example.test',
    name: 'Nguyễn Đình Hùng',
    role: 'Thành viên dòng họ',
    administration: false,
    content: false,
  },
  {
    email: 'contributor@example.test',
    name: 'Nguyễn Thị Hà',
    role: 'Cộng tác viên gia phả',
    administration: false,
    content: false,
  },
  {
    email: 'manager@example.test',
    name: 'Nguyễn Đình Linh',
    role: 'Quản lý nội dung',
    administration: false,
    content: true,
  },
]) {
  test(`shows the current ${account.email} role without granting navigation rights`, async ({
    page,
  }) => {
    await signInAccount(page, account.email);
    const card = accountCard(page);
    await expect(card).toContainText(account.name);
    await expect(card).toContainText(account.role);
    const sidebar = page.locator('.desktop-sidebar');
    await expect(sidebar.getByRole('link', { name: 'Quản trị dòng họ', exact: true })).toHaveCount(
      account.administration ? 1 : 0,
    );
    await expect(
      sidebar.getByRole('link', { name: 'Tùy chỉnh trang dòng họ', exact: true }),
    ).toHaveCount(account.content ? 1 : 0);
    await expect(card.getByRole('button')).toHaveCount(0);
    await expect(card.getByRole('link')).toHaveCount(0);
  });
}

test('does not retain the previous account identity after logout and signing in again', async ({
  page,
}) => {
  await signInAccount(page);
  await expect(accountCard(page)).toContainText('Quản trị dòng họ');
  await page
    .locator('.desktop-sidebar')
    .getByRole('button', { name: 'Đăng xuất', exact: true })
    .click();
  await expect(page).toHaveURL(/\/$/);
  await expect(
    page.getByRole('group', { name: 'Tài khoản đang đăng nhập', exact: true }),
  ).toHaveCount(0);
  await signInAccount(page, 'manager@example.test');
  await expect(accountCard(page)).toContainText('Nguyễn Đình Linh');
  await expect(accountCard(page)).toContainText('Quản lý nội dung');
  await expect(accountCard(page)).not.toContainText('Nguyễn Đình An');
  await page.reload();
  await expect(accountCard(page)).toContainText('Quản lý nội dung');
});

test('guest Home and public clan never render a private account identity', async ({ page }) => {
  for (const route of ['/', '/families/nguyen-dinh']) {
    await page.goto(route);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await expect(
      page.getByRole('group', { name: 'Tài khoản đang đăng nhập', exact: true }),
    ).toHaveCount(0);
  }
});

test('long account names keep their full accessible text without expanding the sidebar', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const name = 'Thành viên tài khoản có tên dài để đối chiếu khả năng hiển thị và đọc đầy đủ';
  await page.goto('/register');
  await page.getByLabel('Họ và tên', { exact: true }).fill(name);
  await page.getByLabel('Địa chỉ email', { exact: true }).fill('identity-long-name@example.test');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('OnlyTestPass123');
  await page.getByLabel('Xác nhận mật khẩu', { exact: true }).fill('OnlyTestPass123');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click();
  await expect(page).toHaveURL(/\/join$/);
  await page.getByLabel('Mã mời tham gia', { exact: true }).fill('NGUYENDINH-2026');
  await page.getByRole('button', { name: 'Kiểm tra mã mời', exact: true }).click();
  await page
    .getByRole('region', { name: 'Dòng họ tìm thấy' })
    .getByRole('button', { name: 'Tham gia dòng họ', exact: true })
    .click();
  const invitation = page.getByRole('dialog', { name: 'Xác nhận tham gia dòng họ', exact: true });
  await invitation.getByRole('checkbox').check();
  await invitation.getByRole('button', { name: 'Xác nhận tham gia', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(accountCard(page)).toContainText(name);
  const title = accountCard(page).locator('.sidebar-account-name');
  await expect(title).toHaveAttribute('title', name);
  await expect(title).toHaveCSS('white-space', 'normal');
  expect(await title.evaluate((element) => element.scrollHeight <= element.clientHeight + 1)).toBe(
    true,
  );
  const sidebar = page.locator('.desktop-sidebar');
  expect(await sidebar.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(
    true,
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  );
  await expect(sidebar.getByRole('link', { name: 'Quản trị dòng họ', exact: true })).toHaveCount(0);
});

for (const email of ['admin@example.test', 'manager@example.test']) {
  test(`account card keeps the scrolling menu keyboard boundary for ${email}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 700 });
    await signInAccount(page, email);
    const opener = page.getByRole('button', { name: 'Mở menu', exact: true });
    await opener.click();
    const menu = page.getByRole('dialog', { name: 'Điều hướng VietLineage', exact: true });
    await expect(menu).toBeVisible();
    await expect(
      menu.getByRole('group', { name: 'Tài khoản đang đăng nhập', exact: true }),
    ).toContainText(email.startsWith('admin') ? 'Quản trị dòng họ' : 'Quản lý nội dung');
    const first = menu.getByRole('link', { name: 'VietLineage — Trang chủ', exact: true });
    const last = menu.getByRole('button', { name: 'Đăng xuất', exact: true });
    await first.focus();
    await page.keyboard.press('Shift+Tab');
    await expect(last).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(first).toBeFocused();
    for (const key of ['Tab', 'Shift+Tab']) {
      for (let index = 0; index < 32; index++) {
        await page.keyboard.press(key);
        expect(await menu.evaluate((element) => element.contains(document.activeElement))).toBe(
          true,
        );
      }
    }
    await page.keyboard.press('Escape');
    await expect(menu).not.toBeVisible();
    await expect(opener).toBeFocused();
  });
}
