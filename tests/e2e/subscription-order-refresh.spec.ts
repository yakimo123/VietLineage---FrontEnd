import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

for (const decision of ['activate', 'cancel'] as const) {
  test(`an open subscription receipt follows a ${decision} decision from another tab`, async ({
    page,
    context,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium', 'Desktop-first cross-tab subscription flow');
    await page.setViewportSize({ width: 1440, height: 1000 });
    await signInAccount(page, 'admin@example.test', true);
    const other = await context.newPage();
    try {
      await signInAccount(other, 'admin@example.test', true);
      await page.goto('/subscription');
      const plan = page
        .locator('.subscription-plan')
        .filter({ has: page.getByRole('heading', { name: 'Di sản', exact: true }) });
      await plan.getByRole('button', { name: 'Chọn gói này', exact: true }).click();
      const firstReceipt = page.locator('dialog.subscription-dialog');
      await expect(
        firstReceipt.getByRole('heading', { name: 'Đăng ký gói dịch vụ', exact: true }),
      ).toBeVisible();
      await firstReceipt.getByRole('checkbox').check();
      await firstReceipt.getByRole('button', { name: 'Tạo đơn mô phỏng', exact: true }).click();
      await expect(
        firstReceipt.getByRole('heading', { name: 'Xác nhận đơn mô phỏng', exact: true }),
      ).toBeVisible();
      await expect(firstReceipt.getByText('Chờ xác nhận', { exact: true })).toBeVisible();
      const orderId = (
        await firstReceipt
          .locator('.subscription-receipt > div')
          .filter({ hasText: 'Mã đơn' })
          .locator('dd')
          .innerText()
      ).trim();
      expect(orderId).toMatch(/^VL-/);

      await other.goto('/subscription');
      await other.getByRole('button', { name: 'Xem đơn chờ', exact: true }).click();
      const otherReceipt = other.locator('dialog.subscription-dialog');
      await expect(otherReceipt).toContainText(orderId);
      if (decision === 'activate') {
        await otherReceipt.getByRole('checkbox').check();
        await otherReceipt.getByRole('button', { name: 'Kích hoạt mô phỏng', exact: true }).click();
      } else
        await otherReceipt.getByRole('button', { name: 'Hủy đơn mô phỏng', exact: true }).click();

      const status = decision === 'activate' ? 'Đã kích hoạt mô phỏng' : 'Đã hủy';
      await expect(otherReceipt.getByText(status, { exact: true })).toBeVisible();
      // No hard reload or receipt close/reopen: a storage event must refresh the active query.
      await expect(firstReceipt.getByText(status, { exact: true })).toBeVisible();
      await expect(firstReceipt).toContainText(orderId);
      await expect(
        firstReceipt.getByRole('heading', { name: 'Chi tiết đơn mô phỏng', exact: true }),
      ).toBeVisible();
      await expect(
        firstReceipt.getByRole('button', { name: 'Kích hoạt mô phỏng', exact: true }),
      ).toHaveCount(0);
      await expect(
        firstReceipt.getByRole('button', { name: 'Hủy đơn mô phỏng', exact: true }),
      ).toHaveCount(0);
      await expect(firstReceipt.getByRole('checkbox')).toHaveCount(0);
    } finally {
      await other.close();
    }
  });
}
