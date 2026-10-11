import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test('người dùng đi từ Home qua đăng nhập và các màn hình chính', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Mỗi gia đình là một câu chuyện/ })).toBeVisible();
  await page.getByRole('link', { name: 'Tạo gia phả đầu tiên' }).click();
  await expect(page).toHaveURL(/\/(register|login|join)$/);
  await signInAccount(page);
  await expect(page.getByRole('heading', { name: 'Chào bạn, Nguyễn Đình An' })).toBeVisible();
  await page.goto('/members');
  await expect(page.getByRole('heading', { name: 'Danh sách thành viên' })).toBeVisible();
  await page.goto('/tree');
  await expect(page.locator('main h1').first()).toBeVisible();
  await page.goto('/relationships');
  await expect(page.locator('main h1').first()).toBeVisible();
  await page.goto('/events');
  await expect(page.getByRole('heading', { name: 'Sự kiện dòng họ' })).toBeVisible();
  await page.goto('/events/gio-to-2026');
  await expect(page.getByRole('heading', { name: /Lễ giỗ Tổ Nguyễn Đình/ }).first()).toBeVisible();
  await page.goto('/heritage');
  await expect(page.locator('main h1').first()).toBeVisible();
});

test('trang nội bộ yêu cầu đăng nhập trước', async ({ page }) => {
  await page.goto('/members');
  await expect(page).toHaveURL(/\/login\?returnTo=/);
  await expect(page.getByRole('button', { name: 'Đăng nhập', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /Vào không gian demo/ })).toHaveCount(0);
});

test('thêm hồ sơ giả và tra cứu quan hệ đã ghi nhận', async ({ page }) => {
  await signInAccount(page);

  await page.goto('/members/new');
  await page.getByLabel('Họ và tên *').fill('Nguyễn Đình Bình');
  await page.getByLabel('Ngày sinh *').fill('2000-01-01');
  await page.getByRole('combobox', { name: 'Cha', exact: true }).selectOption('hung');
  await page.getByRole('combobox', { name: 'Mẹ', exact: true }).selectOption('mai');
  await page.getByRole('button', { name: 'Lưu thành viên', exact: true }).click();
  await expect(page).toHaveURL(/\/members\/demo-[^/]+/);
  await expect(page.getByRole('heading', { name: 'Nguyễn Đình Bình' })).toBeVisible();

  await page.goto('/relationships');
  await page.getByLabel('Người thứ nhất').selectOption('an');
  await page.getByLabel('Người thứ hai').selectOption('nam');
  await page.getByRole('button', { name: 'Tìm quan hệ' }).click();
  await expect(page.getByRole('heading', { name: 'Anh/chị/em họ' })).toBeVisible();
});

test('mở ảnh minh họa trong thư viện rồi đóng', async ({ page }) => {
  await signInAccount(page);
  await page.goto('/heritage');
  await page.locator('.heritage-card-image').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Đóng ảnh' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
});

test('phản hồi sự kiện được lưu trên trình duyệt', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-02T12:00:00'));
  await signInAccount(page);

  await page.goto('/events/gio-to-2026');
  await page.locator('#event-companions').fill('2');
  await page.getByRole('button', { name: 'Lưu phản hồi tham dự' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Đã xác nhận: bạn và 2 người đi cùng sẽ tham dự.' }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByText('Phản hồi đã lưu: tham dự, cùng 2 người.')).toBeVisible();
});
