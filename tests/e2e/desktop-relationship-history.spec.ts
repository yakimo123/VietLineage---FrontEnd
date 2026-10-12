import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test('desktop relationship selections follow browser history and survive mode switching', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Desktop-first relationship history regression');
  await page.setViewportSize({ width: 1440, height: 960 });
  await signInAccount(page);
  await page.goto('/relationships?from=an&to=nam');
  const first = page.getByRole('combobox', { name: 'Người thứ nhất', exact: true });
  const second = page.getByRole('combobox', { name: 'Người thứ hai', exact: true });
  await expect(first).toHaveValue('an');
  await expect(second).toHaveValue('nam');
  await second.selectOption('linh');
  await page.getByRole('button', { name: 'Tìm quan hệ', exact: true }).click();
  await expect(page.locator('.relationship-conclusion h3')).toHaveText('Em gái');
  await page.goBack();
  await expect(second).toHaveValue('nam');
  await expect(page.locator('.relationship-conclusion h3')).toHaveText('Anh/chị/em họ');
  await page.goForward();
  await expect(second).toHaveValue('linh');
  await expect(page.locator('.relationship-conclusion h3')).toHaveText('Em gái');
  await page.getByRole('button', { name: 'Tra cứu Đời & Thế hệ', exact: true }).click();
  await page.getByRole('button', { name: 'Quan hệ giữa hai người', exact: true }).click();
  await expect(second).toHaveValue('linh');
  await page.getByRole('button', { name: 'Đặt lại', exact: true }).click();
  await expect(first).toHaveValue('');
  await expect(second).toHaveValue('');
  await expect(page.locator('.relationship-prompt')).toBeVisible();
  await page.reload();
  await expect(first).toHaveValue('');
  await expect(second).toHaveValue('');
});

test('desktop member creation retains the source privacy preference when opening edit', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Desktop-first member creation regression');
  await page.setViewportSize({ width: 1440, height: 960 });
  await signInAccount(page);
  await page.goto('/members/new');
  await page.getByLabel('Họ và tên *', { exact: true }).fill('Lê Ngọc Kiểm Thử');
  await page.getByLabel('Ngày sinh *', { exact: true }).fill('2000-01-01');
  await page.getByRole('switch', { name: /Hiển thị với thành viên dòng họ/ }).uncheck();
  await page.getByRole('button', { name: 'Lưu thành viên', exact: true }).click();
  await expect(page).toHaveURL(/\/members\/demo-.*\?created=1$/);
  await page.getByRole('link', { name: 'Chỉnh sửa', exact: true }).click();
  await expect(
    page.getByRole('switch', { name: /Hiển thị với thành viên dòng họ/ }),
  ).not.toBeChecked();
});
