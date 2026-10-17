import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test.use({ viewport: { width: 1440, height: 1000 } });
test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'Desktop-first subscription FE');
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('clan admin creates and activates only a clearly labelled simulated order', async ({
  page,
}) => {
  await signInAccount(page);
  await page.goto('/subscription');
  await expect(page.getByRole('heading', { name: 'Gói dịch vụ', exact: true })).toBeVisible();
  const plans = page.getByRole('region', { name: 'So sánh gói dịch vụ' });
  await plans
    .locator('article')
    .filter({ has: page.getByRole('heading', { name: 'Di sản', exact: true }) })
    .getByRole('button', { name: 'Chọn gói này' })
    .click();
  const dialog = page.getByRole('dialog');
  await expect(
    dialog.getByText('Không nhập thông tin thẻ, không chuyển tiền.', { exact: false }),
  ).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Tạo đơn mô phỏng' })).toBeDisabled();
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Tạo đơn mô phỏng' }).click();
  await expect(dialog.getByRole('heading', { name: 'Xác nhận đơn mô phỏng' })).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Gói hiện tại' }).getByRole('heading', { name: /Cội nguồn/ }),
  ).toBeVisible();
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Kích hoạt mô phỏng' }).click();
  await expect(dialog.getByRole('status')).toContainText('Đã lưu kích hoạt mô phỏng');
  await dialog.getByRole('button', { name: 'Đóng chi tiết' }).click();
  await expect(
    page.getByRole('region', { name: 'Gói hiện tại' }).getByRole('heading', { name: /Di sản/ }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole('region', { name: 'Gói hiện tại' }).getByRole('heading', { name: /Di sản/ }),
  ).toBeVisible();
});

test('state preview is explicitly non-persistent and shows expired-data proposal', async ({
  page,
}) => {
  await signInAccount(page);
  await page.goto('/subscription');
  await page.getByLabel('Trạng thái khối Gói hiện tại').selectOption('expired');
  await expect(page.getByRole('region', { name: 'Gói hiện tại' })).toContainText(
    'Không tự xóa gia phả',
  );
  await page.reload();
  await expect(page.getByLabel('Trạng thái khối Gói hiện tại')).toHaveValue('actual');
  await expect(page.getByRole('region', { name: 'Gói hiện tại' })).toContainText('Đang sử dụng');
});

test('member has read-only plan comparison and cannot open a checkout', async ({ page }) => {
  await signInAccount(page, 'member@example.test');
  await page.goto('/subscription');
  await expect(page.getByText('Bạn có thể xem gói.', { exact: false })).toBeVisible();
  const plans = page.getByRole('region', { name: 'So sánh gói dịch vụ' });
  for (const button of await plans.getByRole('button', { name: /Chọn gói này|Gói hiện tại/ }).all())
    await expect(button).toBeDisabled();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('cancelling a pending simulated order leaves the current plan unchanged', async ({ page }) => {
  await signInAccount(page);
  await page.goto('/subscription');
  await page
    .getByRole('region', { name: 'So sánh gói dịch vụ' })
    .locator('article')
    .filter({ has: page.getByRole('heading', { name: 'Di sản', exact: true }) })
    .getByRole('button', { name: 'Chọn gói này' })
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Tạo đơn mô phỏng' }).click();
  await dialog.getByRole('button', { name: 'Hủy đơn mô phỏng' }).click();
  await expect(dialog.getByRole('status')).toContainText('Đơn đã hủy');
  await dialog.getByRole('button', { name: 'Đóng chi tiết' }).click();
  await expect(
    page.getByRole('region', { name: 'Gói hiện tại' }).getByRole('heading', { name: /Cội nguồn/ }),
  ).toBeVisible();
  await expect(page.getByRole('region', { name: 'Lịch sử đơn gói dịch vụ' })).toContainText(
    'Đã hủy',
  );
});
