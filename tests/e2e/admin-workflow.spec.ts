import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

async function enterWorkspace(page: import('@playwright/test').Page) {
  await signInAccount(page);
}

test('đề xuất hồ sơ được duyệt, áp dụng và có bản ghi hoạt động', async ({ page }) => {
  await signInAccount(page, 'contributor@example.test');
  await page.goto('/members/an/edit');
  await page.getByLabel('Nghề nghiệp', { exact: true }).fill('Kiến trúc sư phần mềm FE');
  await page
    .getByLabel('Lý do chỉnh sửa *', { exact: true })
    .fill('Đối chiếu thông tin nghề nghiệp trong dữ liệu thử nghiệm.');
  await page.getByRole('button', { name: 'Gửi đề xuất chỉnh sửa', exact: true }).click();
  await expect(
    page.getByRole('status').filter({
      hasText: 'Đã gửi đề xuất vào danh sách chờ duyệt cục bộ. Hồ sơ hiện tại chưa thay đổi.',
    }),
  ).toBeVisible();
  await signInAccount(page);
  await page.goto('/administration/approvals');
  const proposal = page.getByRole('article').filter({ hasText: 'Kiến trúc sư phần mềm FE' });
  await expect(proposal).toBeVisible();
  await proposal.getByRole('button', { name: 'Phê duyệt', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Xác nhận phê duyệt thay đổi', exact: true });
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Xác nhận phê duyệt', exact: true }).click();
  await expect(
    page.getByText('Đã duyệt và áp dụng cập nhật vào hồ sơ phát triển trên trình duyệt này.', {
      exact: true,
    }),
  ).toBeVisible();
  await page.goto('/members/an');
  await expect(page.getByLabel('Nghề nghiệp', { exact: true })).toHaveValue(
    'Kiến trúc sư phần mềm FE',
  );
  await page.reload();
  await expect(page.getByLabel('Nghề nghiệp', { exact: true })).toHaveValue(
    'Kiến trúc sư phần mềm FE',
  );
  await page.goto('/administration/activity');
  await expect(page.getByText('Phê duyệt cập nhật hồ sơ cục bộ', { exact: true })).toBeVisible();
});

test('bản nháp không đổi trang công khai cho tới khi áp dụng', async ({ page }) => {
  await enterWorkspace(page);
  await page.goto('/administration/public-page');
  await page
    .getByLabel('Tên hiển thị dòng họ', { exact: true })
    .fill('Dòng họ Nguyễn Đình – kiểm thử FE');
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
    ),
  ).toBe(true);
  await page.getByRole('button', { name: 'Lưu bản nháp', exact: true }).click();
  await expect(
    page.getByText(
      'Đã lưu bản nháp vào trình duyệt này. Trang công khai xem trước chưa thay đổi.',
      { exact: true },
    ),
  ).toBeVisible();
  await page.goto('/families/nguyen-dinh');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Dòng họ Nguyễn Đình', exact: true }),
  ).toBeVisible();
  await page.goto('/administration/public-page');
  await expect(page.getByLabel('Tên hiển thị dòng họ', { exact: true })).toHaveValue(
    'Dòng họ Nguyễn Đình – kiểm thử FE',
  );
  await page.getByRole('button', { name: 'Áp dụng xem trước', exact: true }).click();
  const dialog = page.getByRole('dialog', {
    name: 'Áp dụng bản xem trước trang dòng họ?',
    exact: true,
  });
  await dialog.getByRole('button', { name: 'Xác nhận áp dụng', exact: true }).click();
  await expect(
    page.getByText(
      'Đã áp dụng cấu hình vào trang công khai xem trước trên trình duyệt này. Chưa xuất bản lên Internet.',
      { exact: true },
    ),
  ).toBeVisible();
  await page.goto('/families/nguyen-dinh');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Dòng họ Nguyễn Đình – kiểm thử FE', exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Dòng họ Nguyễn Đình – kiểm thử FE', exact: true }),
  ).toBeVisible();
});
