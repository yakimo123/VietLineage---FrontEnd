import { expect, test, type Page } from '@playwright/test';
import { registerAccount } from './auth-helpers';

test.use({ viewport: { width: 1440, height: 1000 } });
test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'Desktop-first join draft audit');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await registerAccount(page, `join-draft-${info.testId.replace(/[^a-z0-9]/gi, '')}@example.test`);
});

async function editCreation(page: Page) {
  await page.getByRole('button', { name: 'Tạo dòng họ mới', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Đề nghị khởi tạo dòng họ', exact: true });
  await dialog.getByLabel('Tên dòng họ', { exact: true }).fill('Dòng họ bản nhập cần giữ');
  await dialog.getByLabel('Quê quán (tùy chọn)', { exact: true }).fill('Quảng Nam');
  return dialog;
}

async function fillJoinRequest(page: Page) {
  await page.getByLabel('Tìm kiếm dòng họ', { exact: true }).fill('Nguyễn Đình');
  await page.getByRole('button', { name: 'Tìm kiếm dòng họ', exact: true }).click();
  await page
    .getByRole('region', { name: 'Dòng họ tìm thấy' })
    .getByRole('link', { name: 'Gửi yêu cầu tham gia', exact: true })
    .click();
  await page.getByLabel('Ngày sinh *', { exact: true }).fill('2000-04-02');
  await page.getByLabel('Số điện thoại *', { exact: true }).fill('0901234567');
  await page.getByLabel('Quan hệ với người thân *', { exact: true }).fill('Cháu nội');
  await page
    .getByLabel('Thông tin tổ tiên hoặc gia đình có thể đối chiếu *', { exact: true })
    .fill('Gia đình có nguồn tư liệu ghi tên ông bà và quê quán Quảng Nam.');
  for (const checkbox of await page.getByRole('checkbox').all()) await checkbox.check();
}

test('creation X and Escape confirm loss, Stay retains the draft and Discard clears it', async ({
  page,
}, info) => {
  const dialog = await editCreation(page);
  const close = dialog.getByRole('button', { name: 'Đóng hộp thoại' });
  await close.click();
  const guard = page.getByRole('dialog', { name: 'Bỏ thay đổi chưa lưu?', exact: true });
  await expect(guard).toBeVisible();
  await expect(guard.getByRole('button', { name: 'Tiếp tục chỉnh sửa' })).toBeFocused();
  await page.screenshot({ path: info.outputPath('join-creation-stacked-guard-1440.png') });
  await page.keyboard.press('Escape');
  await expect(guard).not.toBeVisible();
  await expect(dialog).toBeVisible();
  await expect(close).toBeFocused();
  await expect(dialog.getByLabel('Tên dòng họ', { exact: true })).toHaveValue(
    'Dòng họ bản nhập cần giữ',
  );
  await page.keyboard.press('Escape');
  await expect(guard).toBeVisible();
  await guard.getByRole('button', { name: 'Bỏ thay đổi', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByRole('button', { name: 'Tạo dòng họ mới', exact: true })).toBeFocused();
  await page.getByRole('button', { name: 'Tạo dòng họ mới', exact: true }).click();
  await expect(dialog.getByLabel('Tên dòng họ', { exact: true })).toHaveValue('');
  expect(
    await page.evaluate(() =>
      window.dispatchEvent(new Event('beforeunload', { cancelable: true })),
    ),
  ).toBe(true);
});

test('invitation consent is protected and cleared only after confirmed discard', async ({
  page,
}) => {
  await page.getByLabel('Mã mời tham gia', { exact: true }).fill('NGUYENDINH-2026');
  await page.getByRole('button', { name: 'Kiểm tra mã mời', exact: true }).click();
  const result = page.getByRole('region', { name: 'Dòng họ tìm thấy' });
  await expect(result).toBeFocused();
  await result.getByRole('button', { name: 'Tham gia dòng họ', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Xác nhận tham gia dòng họ', exact: true });
  await dialog.getByRole('checkbox').check();
  await page.keyboard.press('Escape');
  const guard = page.getByRole('dialog', { name: 'Bỏ thay đổi chưa lưu?', exact: true });
  await expect(guard).toBeVisible();
  await guard.getByRole('button', { name: 'Tiếp tục chỉnh sửa' }).click();
  await expect(dialog.getByRole('checkbox')).toBeChecked();
  await dialog.getByRole('button', { name: 'Đóng hộp thoại' }).click();
  await guard.getByRole('button', { name: 'Bỏ thay đổi', exact: true }).click();
  await result.getByRole('button', { name: 'Tham gia dòng họ', exact: true }).click();
  await expect(dialog.getByRole('checkbox')).not.toBeChecked();
});

test('passive search has no draft warning and successful lookups focus the result', async ({
  page,
}) => {
  await page.getByLabel('Tìm kiếm dòng họ', { exact: true }).fill('nguyen dinh');
  await page.getByRole('button', { name: 'Tìm kiếm dòng họ', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Dòng họ tìm thấy' })).toBeFocused();
  await page.getByRole('button', { name: 'Tìm kiếm dòng họ', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Dòng họ tìm thấy' })).toBeFocused();
  expect(
    await page.evaluate(() =>
      window.dispatchEvent(new Event('beforeunload', { cancelable: true })),
    ),
  ).toBe(true);
  await page.getByRole('link', { name: 'Điều khoản sử dụng', exact: true }).click();
  await expect(page).toHaveURL(/\/legal\/terms$/);
  await expect(page.locator('.unsaved-changes-dialog')).not.toBeVisible();
});

test('a detailed join request protects values and selected evidence across Cancel, Back and reload', async ({
  page,
}) => {
  await fillJoinRequest(page);
  await page.locator('input[type="file"]').setInputFiles({
    name: 'gia-pha.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.7 test'),
  });
  expect(
    await page.evaluate(() =>
      window.dispatchEvent(new Event('beforeunload', { cancelable: true })),
    ),
  ).toBe(false);
  await page.getByRole('link', { name: 'Hủy', exact: true }).click();
  const guard = page.getByRole('dialog', { name: 'Rời trang khi chưa lưu?', exact: true });
  await expect(guard).toBeVisible();
  await guard.getByRole('button', { name: 'Tiếp tục chỉnh sửa' }).click();
  await expect(page.getByLabel('Quan hệ với người thân *', { exact: true })).toHaveValue(
    'Cháu nội',
  );
  await expect(page.locator('.clan-file-list')).toContainText('gia-pha.pdf');
  await page.evaluate(() => window.history.back());
  await expect(guard).toBeVisible();
  await guard.getByRole('button', { name: 'Tiếp tục chỉnh sửa' }).click();
  await expect(page).toHaveURL(/\/families\/nguyen-dinh\/join$/);
  await page.getByRole('link', { name: 'Hủy', exact: true }).click();
  await guard.getByRole('button', { name: 'Bỏ thay đổi', exact: true }).click();
  await expect(page).toHaveURL(/\/families\/nguyen-dinh$/);
  await page.getByRole('link', { name: 'Tham gia dòng họ', exact: true }).first().click();
  await expect(page.getByLabel('Quan hệ với người thân *', { exact: true })).toHaveValue('');
  await expect(page.locator('.clan-file-list')).toHaveCount(0);
});

test('failed creation retains its snapshot, successful retry focuses pending requests and releases protection', async ({
  page,
}) => {
  const dialog = await editCreation(page);
  await dialog.getByRole('checkbox').check();
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.includes('.onboarding:') && document.documentElement.dataset.failJoinWrite === '1')
        throw new DOMException('Quota', 'QuotaExceededError');
      return original.call(this, key, value);
    };
    document.documentElement.dataset.failJoinWrite = '1';
  });
  await dialog.getByRole('button', { name: 'Lưu đề nghị khởi tạo' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Chưa lưu được yêu cầu');
  await expect(dialog.getByLabel('Tên dòng họ', { exact: true })).toHaveValue(
    'Dòng họ bản nhập cần giữ',
  );
  expect(
    await page.evaluate(() =>
      window.dispatchEvent(new Event('beforeunload', { cancelable: true })),
    ),
  ).toBe(false);
  await page.evaluate(() => {
    document.documentElement.dataset.failJoinWrite = '0';
  });
  await dialog.getByRole('button', { name: 'Lưu đề nghị khởi tạo' }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByRole('region', { name: 'Yêu cầu của bạn' })).toBeFocused();
  expect(
    await page.evaluate(() =>
      window.dispatchEvent(new Event('beforeunload', { cancelable: true })),
    ),
  ).toBe(true);
});

test('offline detailed request locks inputs and navigation, then focuses success and releases the guard', async ({
  page,
  context,
}) => {
  await fillJoinRequest(page);
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Gửi yêu cầu tham gia', exact: true }).click();
  await expect(page.getByLabel('Quan hệ với người thân *', { exact: true })).toBeDisabled();
  await expect(page.locator('input[type="file"]')).toBeDisabled();
  await page
    .locator('.clan-header')
    .getByRole('link', { name: 'Trang dòng họ', exact: true })
    .click();
  const pending = page.getByRole('dialog', { name: 'Đang lưu thay đổi', exact: true });
  await expect(pending).toBeVisible();
  await expect(pending.getByRole('button', { name: 'Bỏ thay đổi', exact: true })).toHaveCount(0);
  await pending.getByRole('button', { name: 'Tiếp tục chỉnh sửa' }).click();
  await context.setOffline(false);
  await expect(
    page.getByRole('heading', { name: 'Yêu cầu đang chờ xác minh', exact: true }),
  ).toBeVisible();
  await expect(page.locator('.clan-join-success')).toBeFocused();
  expect(
    await page.evaluate(() =>
      window.dispatchEvent(new Event('beforeunload', { cancelable: true })),
    ),
  ).toBe(true);
});

test('a pending creation snapshot locks its dialog and Escape cannot discard it', async ({
  page,
  context,
}) => {
  const dialog = await editCreation(page);
  await dialog.getByRole('checkbox').check();
  await context.setOffline(true);
  await dialog.getByRole('button', { name: 'Lưu đề nghị khởi tạo' }).click();
  await expect(dialog).toHaveAttribute('aria-busy', 'true');
  await expect(dialog.getByLabel('Tên dòng họ', { exact: true })).toBeDisabled();
  await expect(dialog.getByRole('checkbox')).toBeDisabled();
  await expect(dialog.getByRole('button', { name: 'Đóng hộp thoại' })).toBeDisabled();
  await page.keyboard.press('Escape');
  const pending = page.getByRole('dialog', { name: 'Đang lưu thay đổi', exact: true });
  await expect(pending).toBeVisible();
  await expect(pending.getByRole('button', { name: 'Bỏ thay đổi', exact: true })).toHaveCount(0);
  await context.setOffline(false);
  await expect(dialog).not.toBeVisible();
  await expect(pending).not.toBeVisible();
  await expect(page.getByRole('region', { name: 'Yêu cầu của bạn' })).toContainText(
    'Dòng họ bản nhập cần giữ',
  );
  await expect(page.getByRole('region', { name: 'Yêu cầu của bạn' })).toBeFocused();
});

test('a detailed request storage failure preserves entered values and evidence for retry', async ({
  page,
}) => {
  await fillJoinRequest(page);
  await page.locator('input[type="file"]').setInputFiles({
    name: 'minh-chung.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.7 test'),
  });
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.includes('.onboarding:') && document.documentElement.dataset.failJoinWrite === '1')
        throw new DOMException('Quota', 'QuotaExceededError');
      return original.call(this, key, value);
    };
    document.documentElement.dataset.failJoinWrite = '1';
  });
  await page.getByRole('button', { name: 'Gửi yêu cầu tham gia', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Chưa lưu được yêu cầu');
  await expect(page.getByLabel('Quan hệ với người thân *', { exact: true })).toHaveValue(
    'Cháu nội',
  );
  await expect(page.locator('.clan-file-list')).toContainText('minh-chung.pdf');
  await page.getByRole('link', { name: 'Hủy', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Rời trang khi chưa lưu?' })
    .getByRole('button', { name: 'Tiếp tục chỉnh sửa' })
    .click();
  await page.evaluate(() => {
    document.documentElement.dataset.failJoinWrite = '0';
  });
  await page.getByRole('button', { name: 'Gửi yêu cầu tham gia', exact: true }).click();
  await expect(page.locator('.clan-join-success')).toBeFocused();
});

test('session expiry removes a queued detailed request and never writes it after reconnect', async ({
  page,
  context,
}) => {
  await fillJoinRequest(page);
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Gửi yêu cầu tham gia', exact: true }).click();
  await expect(page.getByLabel('Quan hệ với người thân *', { exact: true })).toBeDisabled();
  await page.evaluate(() => {
    sessionStorage.removeItem('vietlineage.local.session.v1');
    localStorage.removeItem('vietlineage.local.session.v1');
    window.dispatchEvent(new Event('vietlineage:local-auth-changed'));
  });
  await context.setOffline(false);
  await expect(page).toHaveURL(/\/login\?returnTo=/);
  await expect(page.locator('.unsaved-changes-dialog')).not.toBeVisible();
  expect(
    await page.evaluate(() =>
      Object.keys(localStorage).filter((key) => key.includes('.onboarding:')),
    ),
  ).toEqual([]);
});

test('a queued creation is never replayed for an account switched through another product login', async ({
  page,
  context,
}) => {
  const another = await context.newPage();
  await registerAccount(another, 'join-pending-switch-b@example.test');
  await another.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await another.goto('/login');
  await another
    .getByLabel('Địa chỉ email', { exact: true })
    .fill('join-pending-switch-b@example.test');
  await another.getByLabel('Mật khẩu', { exact: true }).fill('OnlyTestPass123');
  await another.getByRole('checkbox', { name: 'Ghi nhớ đăng nhập' }).check();
  const dialog = await editCreation(page);
  await dialog.getByRole('checkbox').check();
  // Pause this tab's query transport while another tab remains online to sign in.
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await dialog.getByRole('button', { name: 'Lưu đề nghị khởi tạo' }).click();
  await expect(dialog.getByLabel('Tên dòng họ', { exact: true })).toBeDisabled();
  await another.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByRole('button', { name: 'Tạo dòng họ mới', exact: true })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.locator('.join-requests')).toHaveCount(0);
  expect(
    await page.evaluate(() =>
      Object.keys(localStorage).filter((key) => key.includes('.onboarding:')),
    ),
  ).toEqual([]);
  await another.close();
});

test('confirmed invitation completes membership and releases navigation protection after reconnect', async ({
  page,
  context,
}) => {
  await page.getByLabel('Mã mời tham gia', { exact: true }).fill('NGUYENDINH-2026');
  await page.getByRole('button', { name: 'Kiểm tra mã mời', exact: true }).click();
  await page
    .getByRole('region', { name: 'Dòng họ tìm thấy' })
    .getByRole('button', { name: 'Tham gia dòng họ', exact: true })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Xác nhận tham gia dòng họ', exact: true });
  await dialog.getByRole('checkbox').check();
  await context.setOffline(true);
  await dialog.getByRole('button', { name: 'Xác nhận tham gia', exact: true }).click();
  await expect(dialog.getByRole('checkbox')).toBeDisabled();
  await expect(dialog.getByRole('button', { name: 'Đóng hộp thoại' })).toBeDisabled();
  await context.setOffline(false);
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator('.unsaved-changes-dialog')).not.toBeVisible();
  expect(
    await page.evaluate(() =>
      window.dispatchEvent(new Event('beforeunload', { cancelable: true })),
    ),
  ).toBe(true);
  const user = await page.evaluate(() => {
    const id = JSON.parse(sessionStorage.getItem('vietlineage.local.session.v1')!).accountId;
    return JSON.parse(localStorage.getItem('vietlineage.local.accounts.v1')!).accounts.find(
      (account: { user: { id: string } }) => account.user.id === id,
    ).user;
  });
  expect(user.role).toBe('member');
  expect(user.clanId).toBe('nguyen-dinh');
  expect(user.memberId).toBeUndefined();
});
