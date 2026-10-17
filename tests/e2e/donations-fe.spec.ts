import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test('member creates a pledge, reports details, sees history and can cancel without increasing received total', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Desktop-first donation workflow');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signInAccount(page, 'member@example.test');
  await page.goto('/donations');
  await expect(page.getByRole('heading', { name: 'Đóng góp dòng họ', exact: true })).toBeVisible();
  await expect(
    page.getByText('Không gian trải nghiệm FE · không chuyển tiền', { exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Đăng ký đóng góp', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Số tiền minh họa (VNĐ)', { exact: true }).fill('750000');
  await dialog
    .getByRole('textbox', { name: 'Lời nhắn (tùy chọn)' })
    .fill('Chung tay kiểm tra quy trình FE');
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Lưu đăng ký minh họa', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  const row = page.getByRole('row').filter({ hasText: '750.000' });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('Đã đăng ký');
  await row.getByRole('button', { name: 'Gửi đối chiếu', exact: true }).click();
  await dialog.getByLabel('Mã tham chiếu minh họa', { exact: true }).fill('MINHHOA-750-001');
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Gửi đối chiếu lại', exact: true }).click();
  await expect(row).toContainText('Chờ đối chiếu');
  await row.getByRole('button', { name: 'Chi tiết', exact: true }).click();
  await expect(
    dialog.getByRole('heading', { name: 'Lịch sử thay đổi', exact: true }),
  ).toBeVisible();
  await expect(dialog).toContainText('MINHHOA-750-001');
  await dialog.getByRole('button', { name: 'Đóng chi tiết', exact: true }).click();
  await row.getByRole('button', { name: 'Hủy đăng ký', exact: true }).click();
  await dialog
    .getByLabel('Ghi chú / lý do (bắt buộc)', { exact: true })
    .fill('Dừng đăng ký minh họa để kiểm thử.');
  await dialog.getByRole('button', { name: 'Hủy bản ghi chưa xác nhận', exact: true }).click();
  await expect(row).toContainText('Đã hủy');
  await page.reload();
  await expect(row).toContainText('Đã hủy');
  await expect(page.locator('.donation-metrics').first()).toContainText('28.000.000');
  await expect(page.getByRole('button', { name: 'Xác nhận mô phỏng', exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('clan admin requests correction, then confirms and reopens with traceable reasons', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Desktop-first donation review');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signInAccount(page);
  await page.goto('/donations');
  const row = page.getByRole('row').filter({ hasText: '500.000' });
  await row.getByRole('button', { name: 'Yêu cầu bổ sung', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog
    .getByLabel('Ghi chú / lý do (bắt buộc)', { exact: true })
    .fill('Cần bổ sung mã tham chiếu chính xác.');
  await dialog.getByRole('button', { name: 'Yêu cầu bổ sung thông tin', exact: true }).click();
  await expect(row).toContainText('Cần bổ sung');
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await signInAccount(page, 'member@example.test');
  await page.goto('/donations');
  await expect(page.getByRole('row')).toHaveCount(2);
  await row.getByRole('button', { name: 'Bổ sung & gửi lại', exact: true }).click();
  await dialog.getByLabel('Mã tham chiếu minh họa', { exact: true }).fill('MINHHOA-FIXED-500');
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Gửi đối chiếu lại', exact: true }).click();
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await signInAccount(page);
  await page.goto('/donations');
  await row.getByRole('button', { name: 'Xác nhận mô phỏng', exact: true }).click();
  await dialog
    .getByLabel('Ghi chú / lý do (bắt buộc)', { exact: true })
    .fill('Đã kiểm tra mã tham chiếu minh họa.');
  await dialog.getByRole('button', { name: 'Xác nhận đối chiếu · mô phỏng', exact: true }).click();
  await expect(row).toContainText('Đã xác nhận · mô phỏng');
  await expect(page.locator('.donation-metrics')).toContainText('28.500.000');
  await row.getByRole('button', { name: 'Đối chiếu lại', exact: true }).click();
  await dialog
    .getByLabel('Ghi chú / lý do (bắt buộc)', { exact: true })
    .fill('Mở lại để kiểm tra bổ sung minh họa.');
  await dialog.getByRole('button', { name: 'Mở lại để đối chiếu', exact: true }).click();
  await expect(row).toContainText('Chờ đối chiếu');
  await expect(page.locator('.donation-metrics')).toContainText('28.000.000');
  await row.getByRole('button', { name: 'Chi tiết', exact: true }).click();
  await expect(dialog).toContainText('Cần bổ sung mã tham chiếu chính xác.');
  await expect(dialog).toContainText('Đã kiểm tra mã tham chiếu minh họa.');
  await expect(dialog).toContainText('Mở lại để kiểm tra bổ sung minh họa.');
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
});
