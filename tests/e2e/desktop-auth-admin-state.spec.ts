import { expect, test, type Page } from '@playwright/test';
import { registerAccount, signInAccount } from './auth-helpers';

test.use({ viewport: { width: 1440, height: 1000 }, timezoneId: 'Asia/Bangkok' });

async function signInNewAccount(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill('OnlyTestPass123');
  await page.getByRole('checkbox', { name: 'Ghi nhớ đăng nhập' }).check();
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/join$/);
}

test('join invalidates changed lookup results and requires fresh invitation consent', async ({
  page,
}) => {
  await registerAccount(page, 'join-state@example.test');
  const result = page.getByRole('region', { name: 'Dòng họ tìm thấy' });
  const code = page.getByLabel('Mã mời tham gia', { exact: true });
  await code.fill('NGUYENDINH-2026');
  await page.getByRole('button', { name: 'Kiểm tra mã mời', exact: true }).click();
  await expect(result).toBeVisible();
  await code.fill('NOT-THE-SAME-CODE');
  await expect(result).toHaveCount(0);
  await expect(page.getByText('Mã mời hợp lệ.', { exact: false })).toHaveCount(0);
  await code.fill('NGUYENDINH-2026');
  await page.getByRole('button', { name: 'Kiểm tra mã mời', exact: true }).click();
  await result.getByRole('button', { name: 'Tham gia dòng họ', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Xác nhận tham gia dòng họ' });
  await dialog.getByRole('checkbox').check();
  await page.keyboard.press('Escape');
  await page
    .getByRole('dialog', { name: 'Bỏ thay đổi chưa lưu?', exact: true })
    .getByRole('button', { name: 'Bỏ thay đổi', exact: true })
    .click();
  await result.getByRole('button', { name: 'Tham gia dòng họ', exact: true }).click();
  await expect(dialog.getByRole('checkbox')).not.toBeChecked();
  const close = dialog.getByRole('button', { name: 'Đóng hộp thoại' });
  await close.focus();
  await page.keyboard.press('Shift+Tab');
  await expect(
    dialog.getByRole('button', { name: 'Xác nhận tham gia', exact: true }),
  ).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  await page.keyboard.press('Escape');
  const search = page.getByLabel('Tìm kiếm dòng họ', { exact: true });
  await search.fill('Nguyễn Đình');
  await page.getByRole('button', { name: 'Tìm kiếm dòng họ', exact: true }).click();
  await expect(result).toBeVisible();
  await page.getByLabel('Tỉnh hoặc thành phố (tùy chọn)', { exact: true }).fill('Hà Nội');
  await expect(result).toHaveCount(0);
  await page.getByRole('button', { name: 'Tìm kiếm dòng họ', exact: true }).click();
  await expect(page.locator('.join-search-form').getByRole('status')).toContainText(
    'Không tìm thấy dòng họ phù hợp',
  );
});

test('remembered account changes do not reveal the previous account pending requests', async ({
  page,
  context,
}) => {
  await registerAccount(page, 'join-account-b@example.test');
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await registerAccount(page, 'join-account-a@example.test');
  await page.getByRole('button', { name: 'Tạo dòng họ mới', exact: true }).click();
  const createDialog = page.getByRole('dialog', { name: 'Đề nghị khởi tạo dòng họ' });
  await createDialog
    .getByLabel('Tên dòng họ', { exact: true })
    .fill('Dòng họ riêng của tài khoản A');
  await createDialog.getByRole('checkbox').check();
  await createDialog.getByRole('button', { name: 'Lưu đề nghị khởi tạo', exact: true }).click();
  await expect(page.locator('.join-requests')).toContainText('Dòng họ riêng của tài khoản A');
  await page.getByLabel('Mã mời tham gia', { exact: true }).fill('NGUYENDINH-2026');
  await page.getByRole('button', { name: 'Kiểm tra mã mời', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Dòng họ tìm thấy' })).toBeVisible();
  const otherTab = await context.newPage();
  await signInNewAccount(otherTab, 'join-account-b@example.test');
  // Both sessions were created through product forms. The new remembered session
  // reaches the existing tab via the browser storage event, without reloading it.
  await expect(page.locator('.join-requests')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Dòng họ tìm thấy' })).toHaveCount(0);
  await expect(page.getByLabel('Mã mời tham gia', { exact: true })).toHaveValue('');
  await expect(page).toHaveURL(/\/join$/);
  await otherTab.close();
});

test('copy and QR share the applied slug until the new draft is explicitly applied', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          document.documentElement.dataset.copiedText = value;
        },
      },
    });
  });
  await signInAccount(page);
  await page.goto('/administration/public-page');
  const slug = page.getByRole('textbox', { name: 'Định danh trang dòng họ', exact: true });
  await slug.fill('dong-ho-moi-chua-ap-dung');
  await expect(page.getByText('Đường dẫn bản nháp chưa áp dụng:', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Sao chép liên kết', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute(
    'data-copied-text',
    /\/families\/nguyen-dinh$/,
  );
  await page.getByRole('button', { name: 'Lưu bản nháp', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Hủy thay đổi', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Tạo mã QR', exact: true }).click();
  const qr = page.getByRole('dialog', { name: 'QR liên kết trang dòng họ', exact: true });
  await expect(qr.locator('code')).toHaveText(/\/families\/nguyen-dinh$/);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Áp dụng xem trước', exact: true }).click();
  await page.getByRole('button', { name: 'Xác nhận áp dụng', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Áp dụng xem trước', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Sao chép liên kết', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute(
    'data-copied-text',
    /\/families\/dong-ho-moi-chua-ap-dung$/,
  );
  await page.getByRole('button', { name: 'Tạo mã QR', exact: true }).click();
  await expect(qr.locator('code')).toHaveText(/\/families\/dong-ho-moi-chua-ap-dung$/);
});

test('public section edit cancellation preserves the saved draft and dialog keyboard boundary', async ({
  page,
}, testInfo) => {
  await signInAccount(page);
  await page.goto('/administration/public-page');
  const opener = page.getByRole('button', { name: 'Chỉnh sửa nội dung', exact: true }).first();
  await opener.click();
  const dialog = page.getByRole('dialog', { name: 'Chỉnh sửa: Thông báo quan trọng', exact: true });
  const content = dialog.getByRole('textbox', { name: 'Nội dung công khai' });
  const savedContent = await content.inputValue();
  await content.fill('Nội dung sửa tạm nhưng người dùng chọn hủy.');
  const close = dialog.getByRole('button', { name: 'Đóng hộp thoại' });
  await close.focus();
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByRole('button', { name: 'Cập nhật bản nháp' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  await page.screenshot({ path: testInfo.outputPath('public-section-draft-dialog-1440.png') });
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused();
  await opener.click();
  await expect(content).toHaveValue(savedContent);
  await dialog.getByRole('button', { name: 'Hủy', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Hủy thay đổi', exact: true })).toBeDisabled();
});

test('clan join invalid fields expose linked errors and no duplicated radio IDs', async ({
  page,
}, testInfo) => {
  await registerAccount(page, 'join-validation@example.test');
  await page.goto('/families/nguyen-dinh/join');
  await page.getByRole('button', { name: 'Gửi yêu cầu tham gia', exact: true }).click();
  const birthDate = page.locator('input[name="birthDate"]');
  await expect(birthDate).toHaveAttribute('aria-invalid', 'true');
  await expect(birthDate).toHaveAttribute('aria-describedby', 'clan-join-birthDate-error');
  await expect(page.locator('#clan-join-birthDate-error')).toBeVisible();
  await expect(page.locator('input[name="phone"]')).toHaveAttribute(
    'aria-describedby',
    'clan-join-phone-error',
  );
  const duplicateIds = await page.locator('[id]').evaluateAll((elements) => {
    const seen = new Set<string>();
    return elements.flatMap((element) => {
      if (seen.has(element.id)) return [element.id];
      seen.add(element.id);
      return [];
    });
  });
  expect(duplicateIds).toEqual([]);
  await page.screenshot({
    path: testInfo.outputPath('clan-join-invalid-1440.png'),
    fullPage: true,
  });
});

test('clan join accepts the local current birth date just after midnight UTC+7', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-10-12T17:30:00Z') });
  await registerAccount(page, 'join-local-date@example.test');
  await page.goto('/families/nguyen-dinh/join');
  const birthDate = page.locator('input[name="birthDate"]');
  await expect(birthDate).toHaveAttribute('max', '2026-10-13');
  await birthDate.fill('2026-10-13');
  await page.getByRole('button', { name: 'Gửi yêu cầu tham gia', exact: true }).click();
  await expect(birthDate).toHaveAttribute('aria-invalid', 'false');
  await birthDate.fill('2026-10-14');
  await page.getByRole('button', { name: 'Gửi yêu cầu tham gia', exact: true }).click();
  await expect(birthDate).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#clan-join-birthDate-error')).toContainText('tương lai');
});
