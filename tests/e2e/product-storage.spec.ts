import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test('tư liệu đính kèm sự kiện được mở lại sau tải lại', async ({ page }) => {
  await signInAccount(page);
  await page.goto('/events/new');
  await page.getByLabel('Tên sự kiện *', { exact: true }).fill('Sự kiện có tư liệu');
  await page.getByLabel('Tên địa điểm *', { exact: true }).fill('Nhà thờ họ');
  await page
    .getByLabel('Chọn tư liệu sự kiện từ thiết bị')
    .setInputFiles('public/assets/stitch-logo.png');
  await expect(
    page.getByRole('button', { name: 'Bỏ tệp stitch-logo.png', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Tạo sự kiện', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Sự kiện có tư liệu', exact: true }),
  ).toBeVisible();
  await page.reload();
  const material = page.getByRole('listitem').filter({ hasText: 'stitch-logo.png' });
  await expect(material).toContainText('Đã lưu trên thiết bị');
  await expect(material.getByRole('link', { name: 'Tải xuống', exact: true })).toHaveAttribute(
    'href',
    /^blob:/,
  );
});

test('tư liệu cá nhân giữ được ảnh sau tải lại và không lẫn tài khoản', async ({ page }) => {
  await signInAccount(page);
  await page.goto('/heritage');
  await expect(page.getByRole('button', { name: 'Tải tư liệu lên', exact: true })).toBeEnabled();
  await page
    .getByLabel('Chọn ảnh hoặc tài liệu từ thiết bị')
    .setInputFiles('public/assets/stitch-logo.png');
  const card = page
    .getByRole('article')
    .filter({ has: page.getByRole('heading', { name: 'stitch-logo', exact: true }) });
  await expect(card).toBeVisible();
  await expect(card).toContainText('Chỉ mình tôi');
  await page.reload();
  await expect(card).toBeVisible();
  await expect(card.locator('img')).toHaveJSProperty('complete', true);
  expect(
    await card.locator('img').evaluate((image) => (image as HTMLImageElement).naturalWidth),
  ).toBeGreaterThan(0);
  await signInAccount(page, 'member@example.test');
  await page.goto('/heritage');
  await expect(page.getByRole('button', { name: 'Tải tư liệu lên', exact: true })).toBeEnabled();
  await expect(card).toHaveCount(0);
  await signInAccount(page);
  await page.goto('/heritage');
  await expect(card).toBeVisible();
  await page.getByRole('button', { name: 'Xóa tư liệu stitch-logo', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Xóa tư liệu cá nhân?', exact: true })
    .getByRole('button', { name: 'Xóa khỏi thư viện', exact: true })
    .click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Tải tư liệu lên', exact: true })).toBeEnabled();
  await expect(card).toHaveCount(0);
});

test('phản hồi tham dự gắn với đúng người và thành viên không quản lý sự kiện', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-10-02T12:00:00'));
  await signInAccount(page);
  await page.goto('/events/gio-to-2026');
  await page.getByLabel('Số người đi cùng', { exact: true }).fill('2');
  await page.getByRole('button', { name: 'Lưu phản hồi tham dự', exact: true }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Đã xác nhận: bạn và 2 người đi cùng' }),
  ).toBeVisible();
  await signInAccount(page, 'member@example.test');
  await page.goto('/events/gio-to-2026');
  await expect(
    page.getByText('Phản hồi đã lưu: tham dự, cùng 2 người.', { exact: true }),
  ).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Quản lý người tham dự', exact: true })).toHaveCount(
    0,
  );
  await page.getByRole('radio', { name: 'Tôi không thể tham dự', exact: true }).check();
  await page.getByRole('button', { name: 'Lưu phản hồi tham dự', exact: true }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Đã lưu phản hồi: bạn không tham dự' }),
  ).toBeVisible();
  await signInAccount(page);
  await page.goto('/events/gio-to-2026');
  await expect(
    page.getByText('Phản hồi đã lưu: tham dự, cùng 2 người.', { exact: true }),
  ).toBeVisible();
});
