import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test('result UI sample is separate from disconnected AI and saves only a private labeled shipped image', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Desktop-first restoration result preview');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signInAccount(page, 'member@example.test');
  await page.goto('/heritage/restore');
  await expect(page.getByRole('button', { name: 'Lưu vào thư viện', exact: true })).toBeDisabled();
  const launcher = page.getByRole('button', { name: 'Xem mẫu giao diện kết quả', exact: true });
  await launcher.click();
  const dialog = page.getByRole('dialog', { name: 'Một ký ức, hai góc nhìn', exact: true });
  await expect(dialog).toContainText('không liên quan đến ảnh bạn đã chọn hoặc tải lên');
  const slider = dialog.getByRole('slider', { name: 'Kéo để đối chiếu hiệu ứng màu' });
  await slider.focus();
  await page.keyboard.press('ArrowRight');
  await expect(slider).toHaveValue('51');
  await dialog.getByRole('button', { name: 'Chấp nhận mẫu giao diện', exact: true }).click();
  await dialog.getByRole('button', { name: 'Lưu ảnh mẫu riêng tư', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('Cần đồng ý lưu riêng tư');
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Lưu ảnh mẫu riêng tư', exact: true }).click();
  await expect(dialog.getByRole('status')).toContainText('Đã lưu ảnh mẫu riêng tư');
  await dialog.getByRole('link', { name: 'Mở thư viện cá nhân', exact: true }).click();
  await expect(page).toHaveURL(/\/heritage$/);
  const card = page.locator('.heritage-card').filter({ hasText: '[Mẫu giao diện] Ký ức gia đình' });
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('Chỉ mình tôi');
  await page.reload();
  await expect(card).toHaveCount(1);
  await page.goto('/heritage/restore');
  await launcher.click();
  await dialog.getByRole('button', { name: 'Chấp nhận mẫu giao diện', exact: true }).click();
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Lưu ảnh mẫu riêng tư', exact: true }).click();
  await expect(dialog.getByRole('status')).toContainText('Không tạo bản sao');
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(launcher).toBeFocused();
  await expect(page.getByRole('button', { name: 'Lưu vào thư viện', exact: true })).toBeDisabled();
});

test('rejecting sample keeps original flow untouched and sends no processing request', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Desktop-first restoration result decision');
  await signInAccount(page);
  await page.goto('/heritage/restore');
  const processingRequests: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET') processingRequests.push(request.url());
  });
  await page.getByRole('button', { name: 'Xem mẫu giao diện kết quả', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Một ký ức, hai góc nhìn', exact: true });
  await dialog.getByRole('button', { name: 'Không dùng mẫu này', exact: true }).click();
  await dialog
    .getByLabel('Lý do đánh giá mẫu', { exact: true })
    .fill('Tôi muốn giữ lại màu ảnh gốc.');
  await dialog.getByRole('button', { name: 'Ghi nhận từ chối mẫu', exact: true }).click();
  await expect(dialog).toContainText('Bạn đã từ chối mẫu');
  await expect(
    dialog.getByRole('button', { name: 'Lưu ảnh mẫu riêng tư', exact: true }),
  ).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Đánh giá lại mẫu', exact: true }).click();
  await expect(dialog).toContainText('Chờ bạn đánh giá · mẫu');
  await page.keyboard.press('Escape');
  await expect(
    page.getByRole('heading', { name: 'Chưa có bản phục hồi', exact: true }),
  ).toBeVisible();
  expect(processingRequests).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
