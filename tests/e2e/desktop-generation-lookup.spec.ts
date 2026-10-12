import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Desktop-first generation lookup');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signInAccount(page);
  await page.goto('/relationships?view=generations');
  await expect(
    page.getByRole('heading', { name: 'Tra cứu Đời & Thế hệ', exact: true }),
  ).toBeVisible();
});

test('desktop lookup applies draft name and code searches, reset and no-results states', async ({
  page,
}) => {
  const form = page.locator('.generation-lookup-form');
  const detail = page.locator('.generation-profile');
  await expect(detail.getByRole('heading', { name: 'Nguyễn Đình An' })).toBeVisible();
  await form.getByLabel('Tên hoặc mã thành viên', { exact: true }).fill('nguyen dinh linh');
  await expect(detail.getByRole('heading', { name: 'Nguyễn Đình An' })).toBeVisible();
  await expect(page.getByRole('table', { name: 'Kết quả tra cứu thành viên' })).toHaveCount(0);
  await form.getByLabel('Tên hoặc mã thành viên', { exact: true }).press('Enter');
  await expect(detail.getByRole('heading', { name: 'Nguyễn Đình Linh' })).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Tìm thấy 1 thành viên');
  await form.getByLabel('Tên hoặc mã thành viên', { exact: true }).fill('vl-NAM');
  await form.getByRole('button', { name: 'Tra cứu', exact: true }).click();
  await expect(detail.getByRole('heading', { name: 'Phạm Hoài Nam' })).toBeVisible();
  await expect(page.locator('.generation-stat-grid')).toContainText('Thế hệ +2');
  await form.getByLabel('Tên hoặc mã thành viên', { exact: true }).fill('Khongco-thanhvien');
  await form.getByRole('button', { name: 'Tra cứu', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Tìm thấy 0 thành viên');
  await expect(page.getByText('Không có thành viên phù hợp.', { exact: false })).toBeVisible();
  await expect(detail).toHaveCount(0);
  await form.getByRole('button', { name: 'Đặt lại bộ lọc', exact: true }).click();
  await expect(form.getByLabel('Tên hoặc mã thành viên', { exact: true })).toHaveValue('');
  await expect(form.getByRole('combobox', { name: 'Đời thứ', exact: true })).toHaveValue('');
  await expect(form.getByRole('combobox', { name: 'Thế hệ', exact: true })).toHaveValue('');
  await expect(form.getByRole('combobox', { name: 'Mốc tính thế hệ', exact: true })).toHaveValue(
    'minh',
  );
  await expect(
    page.getByRole('heading', { name: 'Tìm thành viên trong gia phả', exact: true }),
  ).toBeVisible();
});

test('desktop lookup keeps explicit anchor levels, independent ordinals and maternal/paternal detail', async ({
  page,
}) => {
  const form = page.locator('.generation-lookup-form');
  await form.getByLabel('Tên hoặc mã thành viên', { exact: true }).fill('');
  await form.getByRole('combobox', { name: 'Đời thứ', exact: true }).selectOption('3');
  await form.getByRole('combobox', { name: 'Thế hệ', exact: true }).selectOption('2');
  await form.getByRole('button', { name: 'Tra cứu', exact: true }).click();
  const results = page.getByRole('table', { name: 'Kết quả tra cứu thành viên' });
  await expect(results.locator('tbody tr')).toHaveCount(3);
  await results.getByRole('button', { name: 'Xem kết quả của Phạm Hoài Nam', exact: true }).click();
  await expect(page.locator('.generation-stat-grid')).toContainText('Nguyễn Đình Minh');
  await expect(page.locator('.generation-stat-grid')).toContainText('Thế hệ +2');
  await expect(page.locator('.relationship-path')).toContainText('Nguyễn Đình Hà');
  await page.getByRole('button', { name: /Bên nội – Họ cha/ }).click();
  await expect(page.locator('.generation-stat-grid')).toContainText('Phạm Văn Đức');
  await expect(page.locator('.generation-stat-grid')).toContainText('Thế hệ +1');
  await page.getByRole('button', { name: /Bên ngoại – Họ mẹ/ }).click();
  await expect(page.locator('.generation-stat-grid')).toContainText('Nguyễn Đình Minh');
  await expect(page.locator('.generation-stat-grid')).toContainText('Thế hệ +2');
  await form.getByRole('combobox', { name: 'Mốc tính thế hệ', exact: true }).selectOption('duc');
  await expect(form.getByRole('combobox', { name: 'Thế hệ', exact: true })).toHaveValue('');
  await form.getByRole('combobox', { name: 'Thế hệ', exact: true }).selectOption('1');
  await form.getByRole('button', { name: 'Tra cứu', exact: true }).click();
  await expect(results.locator('tbody tr')).toHaveCount(1);
  await expect(results).toContainText('Phạm Hoài Nam');
  await expect(page.locator('.generation-stat-grid')).toContainText('Thế hệ +1');
  await form.getByRole('combobox', { name: 'Đời thứ', exact: true }).selectOption('2');
  await form.getByRole('button', { name: 'Tra cứu', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Tìm thấy 0 thành viên');
});

test('desktop mode controls and lookup fields fit laptop and full HD widths', async ({
  page,
}, testInfo) => {
  for (const width of [1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    const measurements = await page.locator('.generation-search').evaluate((container) => {
      const box = container.getBoundingClientRect();
      return [...container.querySelectorAll('input, select')].map((field) => {
        const rect = field.getBoundingClientRect();
        return { left: rect.left - box.left, right: box.right - rect.right, width: rect.width };
      });
    });
    expect(measurements).toHaveLength(4);
    for (const field of measurements) {
      expect(field.left).toBeGreaterThanOrEqual(-1);
      expect(field.right).toBeGreaterThanOrEqual(-1);
      expect(field.width).toBeGreaterThan(110);
    }
    const mode = page.getByRole('button', { name: 'Tra cứu Đời & Thế hệ', exact: true });
    await expect(mode).toHaveCSS('font-size', '12px');
    expect((await mode.boundingBox())!.height).toBeGreaterThanOrEqual(40);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }
  await page.screenshot({
    path: testInfo.outputPath('generation-lookup-desktop-1920.png'),
    fullPage: true,
  });
});
