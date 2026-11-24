import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test.use({ viewport: { width: 1440, height: 1000 } });

test('offline public-page save freezes its snapshot and allows only one queued write', async ({
  page,
  context,
}, testInfo) => {
  await signInAccount(page);
  await page.goto('/administration/public-page');
  const name = page.getByLabel('Tên hiển thị dòng họ', { exact: true });
  const save = page.getByRole('button', { name: 'Lưu bản nháp', exact: true });
  await name.fill('Bản nháp đã gửi trước khi offline');
  await context.setOffline(true);
  await save.evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
    button.click();
  });
  await expect(save).toBeDisabled();
  await expect(name).toBeDisabled();
  const fields = page.getByRole('group', { name: 'Tùy chỉnh bản nháp trang dòng họ' });
  await expect(fields).toHaveAttribute('aria-busy', 'true');
  expect(
    await fields
      .locator('input, textarea, select, button')
      .evaluateAll((controls) => controls.every((control) => control.matches(':disabled'))),
  ).toBe(true);
  await expect(page.getByRole('button', { name: 'Hủy thay đổi', exact: true })).toBeDisabled();
  await expect(
    page.getByRole('button', { name: 'Khôi phục mặc định', exact: true }),
  ).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Áp dụng xem trước', exact: true })).toBeDisabled();
  await expect(page.getByRole('status').filter({ hasText: 'Đang chờ kết nối' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('public-editor-offline-locked-1440.png') });
  await context.setOffline(false);
  await expect(
    page.getByText(
      'Đã lưu bản nháp vào trình duyệt này. Trang công khai xem trước chưa thay đổi.',
      { exact: true },
    ),
  ).toBeVisible();
  await expect(name).toBeEnabled();
  await expect(name).toHaveValue('Bản nháp đã gửi trước khi offline');
  const writes = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((item) => item.endsWith('.administration'));
    if (!key) throw new Error('Missing saved administration state');
    const state = JSON.parse(localStorage.getItem(key)!) as {
      activity: { title: string; target: string }[];
    };
    return state.activity.filter(
      (entry) =>
        entry.title === 'Lưu bản nháp trang dòng họ' &&
        entry.target === 'Bản nháp đã gửi trước khi offline',
    ).length;
  });
  expect(writes).toBe(1);
  // Once the transaction finishes the next edit is accepted and re-arms the guard.
  await name.fill('Bản chỉnh sửa mới sau khi lưu');
  await expect(name).toHaveValue('Bản chỉnh sửa mới sau khi lưu');
  await expect(page.getByRole('button', { name: 'Hủy thay đổi', exact: true })).toBeEnabled();
});

test('a pending write prevents SPA departure and a successful save releases the guard', async ({
  page,
  context,
}) => {
  await signInAccount(page);
  await page.goto('/administration/public-page');
  await page.getByLabel('Tên hiển thị dòng họ', { exact: true }).fill('Bản nháp đang chờ kết nối');
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Lưu bản nháp', exact: true }).click();
  await page
    .locator('aside.desktop-sidebar')
    .getByRole('link', { name: 'Quản trị dòng họ', exact: true })
    .click();
  const pending = page.getByRole('dialog', { name: 'Đang lưu thay đổi', exact: true });
  await expect(pending).toBeVisible();
  await expect(pending.getByRole('button', { name: 'Bỏ thay đổi', exact: true })).toHaveCount(0);
  await pending.getByRole('button', { name: 'Tiếp tục chỉnh sửa', exact: true }).click();
  await expect(page).toHaveURL(/\/administration\/public-page$/);
  await context.setOffline(false);
  await expect(page.getByRole('button', { name: 'Hủy thay đổi', exact: true })).toBeDisabled();
  await page
    .locator('aside.desktop-sidebar')
    .getByRole('link', { name: 'Quản trị dòng họ', exact: true })
    .click();
  await expect(page).toHaveURL(/\/administration$/);
  await expect(
    page.getByRole('dialog', { name: 'Rời trang khi chưa lưu?', exact: true }),
  ).toHaveCount(0);
});

test('dirty public-page changes survive Stay and failed writes, then retry saves the same draft', async ({
  page,
}) => {
  await signInAccount(page);
  await page.goto('/administration/public-page');
  const name = page.getByLabel('Tên hiển thị dòng họ', { exact: true });
  await name.fill('Bản nháp giữ lại sau khi lưu lỗi');
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (
        key.endsWith('.administration') &&
        document.documentElement.dataset.failPublicSave === '1'
      )
        throw new DOMException('Quota exceeded', 'QuotaExceededError');
      return original.call(this, key, value);
    };
    document.documentElement.dataset.failPublicSave = '1';
  });
  await page.getByRole('button', { name: 'Lưu bản nháp', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Không lưu được vào trình duyệt');
  await expect(name).toBeEnabled();
  await expect(name).toHaveValue('Bản nháp giữ lại sau khi lưu lỗi');
  await page
    .locator('aside.desktop-sidebar')
    .getByRole('link', { name: 'Quản trị dòng họ', exact: true })
    .click();
  const guard = page.getByRole('dialog', { name: 'Rời trang khi chưa lưu?', exact: true });
  await expect(guard).toBeVisible();
  await guard.getByRole('button', { name: 'Tiếp tục chỉnh sửa', exact: true }).click();
  await expect(name).toHaveValue('Bản nháp giữ lại sau khi lưu lỗi');
  await page.evaluate(() => {
    document.documentElement.dataset.failPublicSave = '0';
  });
  await page.getByRole('button', { name: 'Lưu bản nháp', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Hủy thay đổi', exact: true })).toBeDisabled();
  await page
    .locator('aside.desktop-sidebar')
    .getByRole('link', { name: 'Quản trị dòng họ', exact: true })
    .click();
  await expect(page).toHaveURL(/\/administration$/);
});

test('public-page field validation links the summary and focuses the first invalid control', async ({
  page,
}, testInfo) => {
  await signInAccount(page);
  await page.goto('/administration/public-page');
  const name = page.getByLabel('Tên hiển thị dòng họ', { exact: true });
  const description = page.getByLabel('Mô tả ngắn công khai', { exact: true });
  const slug = page.getByLabel('Định danh trang dòng họ', { exact: true });
  await name.fill('A');
  await description.fill('Ngắn');
  await slug.fill('Slug Có Dấu');
  await page.getByRole('button', { name: 'Lưu bản nháp', exact: true }).click();
  await expect(name).toBeFocused();
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await expect(name).toHaveAttribute('aria-describedby', 'public-editor-name-error');
  await expect(description).toHaveAttribute('aria-describedby', 'public-editor-description-error');
  await expect(slug).toHaveAttribute('aria-describedby', 'public-editor-slug-error');
  await page
    .getByRole('alert')
    .getByRole('link', { name: 'Định danh chỉ dùng chữ thường không dấu, số và dấu gạch ngang.' })
    .click();
  await expect(slug).toBeFocused();
  await expect(page.locator('.public-preview-hero h3')).toHaveText('A');
  await page.screenshot({ path: testInfo.outputPath('public-editor-field-validation-1440.png') });
  await name.fill('Bản nháp sửa validation');
  await description.fill('Mô tả công khai đầy đủ để tiếp tục lưu bản nháp.');
  await slug.fill('ban-nhap-sua-validation');
  await page.getByRole('button', { name: 'Lưu bản nháp', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Hủy thay đổi', exact: true })).toBeDisabled();
  await expect(name).toHaveValue('Bản nháp sửa validation');
});

test('new edits re-arm public editor navigation and Discard leaves only the saved draft', async ({
  page,
}) => {
  await signInAccount(page);
  await page.goto('/administration/public-page');
  const name = page.getByLabel('Tên hiển thị dòng họ', { exact: true });
  await name.fill('Bản đã lưu riêng');
  await page.getByRole('button', { name: 'Lưu bản nháp', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Hủy thay đổi', exact: true })).toBeDisabled();
  await name.fill('Bản sửa sau lần lưu');
  await page
    .locator('aside.desktop-sidebar')
    .getByRole('link', { name: 'Quản trị dòng họ', exact: true })
    .click();
  const guard = page.getByRole('dialog', { name: 'Rời trang khi chưa lưu?', exact: true });
  await expect(guard).toBeVisible();
  await guard.getByRole('button', { name: 'Bỏ thay đổi', exact: true }).click();
  await expect(page).toHaveURL(/\/administration$/);
  await page
    .locator('aside.desktop-sidebar')
    .getByRole('link', { name: 'Website dòng họ', exact: true })
    .click();
  await expect(name).toHaveValue('Bản đã lưu riêng');
});

test('applying a paused public-page snapshot locks the confirmation and preserves its identity', async ({
  page,
  context,
}) => {
  await signInAccount(page);
  await page.goto('/administration/public-page');
  const name = page.getByLabel('Tên hiển thị dòng họ', { exact: true });
  await name.fill('Dòng họ áp dụng bản nháp đã chọn');
  await page.getByRole('button', { name: 'Áp dụng xem trước', exact: true }).click();
  const apply = page.getByRole('dialog', {
    name: 'Áp dụng bản xem trước trang dòng họ?',
    exact: true,
  });
  await context.setOffline(true);
  await apply.getByRole('button', { name: 'Xác nhận áp dụng', exact: true }).click();
  await expect(apply).toHaveAttribute('aria-busy', 'true');
  await expect(name).toBeDisabled();
  await expect(
    apply.getByRole('button', { name: 'Quay lại chỉnh sửa', exact: true }),
  ).toBeDisabled();
  await expect(apply.getByRole('button', { name: 'Đóng hộp thoại', exact: true })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(apply).toBeVisible();
  await context.setOffline(false);
  await expect(apply).not.toBeVisible();
  await expect(page.getByRole('button', { name: 'Áp dụng xem trước', exact: true })).toBeDisabled();
  await page.getByRole('link', { name: 'Xem trang công khai', exact: true }).click();
  await expect(page.locator('.clan-hero h1')).toHaveText('Dòng họ áp dụng bản nháp đã chọn');
});

test('resetting a paused draft locks editing and does not replace the applied public page', async ({
  page,
  context,
}) => {
  await signInAccount(page);
  await page.goto('/administration/public-page');
  const name = page.getByLabel('Tên hiển thị dòng họ', { exact: true });
  await name.fill('Bản công khai vẫn được giữ');
  await page.getByRole('button', { name: 'Áp dụng xem trước', exact: true }).click();
  await page.getByRole('button', { name: 'Xác nhận áp dụng', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Hủy thay đổi', exact: true })).toBeDisabled();
  await name.fill('Bản nháp cần khôi phục');
  await page.getByRole('button', { name: 'Khôi phục mặc định', exact: true }).click();
  const reset = page.getByRole('dialog', { name: 'Khôi phục bản nháp mặc định?', exact: true });
  await context.setOffline(true);
  await reset.getByRole('button', { name: 'Khôi phục bản nháp', exact: true }).click();
  await expect(reset).toHaveAttribute('aria-busy', 'true');
  await expect(name).toBeDisabled();
  await expect(reset.getByRole('button', { name: 'Giữ bản nháp', exact: true })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(reset).toBeVisible();
  await context.setOffline(false);
  await expect(reset).not.toBeVisible();
  await expect(name).toHaveValue('Dòng họ Nguyễn Đình');
  await page.getByRole('link', { name: 'Xem trang công khai', exact: true }).click();
  await expect(page.locator('.clan-hero h1')).toHaveText('Bản công khai vẫn được giữ');
});
