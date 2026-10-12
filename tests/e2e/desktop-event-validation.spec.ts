import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test('desktop event errors are described and stale agenda errors clear while correcting', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signInAccount(page);
  await page.goto('/events/new');
  await page.getByRole('button', { name: 'Thêm hoạt động', exact: true }).click();
  await page.getByRole('button', { name: 'Tạo sự kiện', exact: true }).click();

  const title = page.getByPlaceholder('Ví dụ: Lễ giỗ Tổ năm 2026', { exact: true });
  await expect(title).toBeFocused();
  await expect(title).toHaveAttribute('aria-describedby', 'event-error-title');
  await expect(title).toHaveAccessibleDescription('Tên sự kiện cần ít nhất 3 ký tự.');
  await title.fill('Ngày sum họp');
  await expect(title).toHaveAttribute('aria-invalid', 'false');
  await expect(page.locator('#event-error-title')).toHaveCount(0);

  const activity = page.getByPlaceholder('Tên hoạt động', { exact: true });
  await expect(activity).toHaveAttribute('aria-describedby', 'event-error-agenda-0-title');
  await activity.fill('Đón tiếp');
  await expect(activity).toHaveAttribute('aria-invalid', 'false');
  await expect(page.locator('#event-error-agenda-0-title')).toHaveCount(0);
});

test('desktop failed event commit stays on the form and does not persist a phantom event', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signInAccount(page);
  await page.goto('/events/new');
  const title = 'Sự kiện chưa được lưu do đầy bộ nhớ';
  await page.getByLabel('Tên sự kiện *', { exact: true }).fill(title);
  await page.getByLabel('Tên địa điểm *', { exact: true }).fill('Nhà thờ họ mẫu');
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'vietlineage.demo.v1.events.state')
        throw new DOMException('Storage full', 'QuotaExceededError');
      original.call(this, key, value);
    };
  });
  await page.getByRole('button', { name: 'Tạo sự kiện', exact: true }).click();
  await expect(page).toHaveURL(/\/events\/new$/);
  await expect(page.getByRole('alert')).toContainText('Không lưu được dữ liệu sự kiện');
  expect(await page.evaluate(() => localStorage.getItem('vietlineage.demo.v1.events.state'))).toBe(
    null,
  );
  await page.reload();
  await page.goto('/events');
  await expect(page.getByRole('heading', { name: title, exact: true })).toHaveCount(0);
});
