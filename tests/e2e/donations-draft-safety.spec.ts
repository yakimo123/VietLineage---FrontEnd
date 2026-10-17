import { expect, test, type Page } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test.use({ viewport: { width: 1440, height: 1000 } });
test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'Desktop donation draft protection');
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

async function reloadIsAllowed(page: Page) {
  return page.evaluate(() => window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
}

test('untouched create and prefilled report dialogs close without false discard warnings', async ({
  page,
}) => {
  await signInAccount(page, 'contributor@example.test');
  await page.goto('/donations');
  const launcher = page.getByRole('button', { name: 'Đăng ký đóng góp', exact: true });
  await launcher.click();
  const create = page.getByRole('dialog', { name: 'Gửi một lời chung tay', exact: true });
  await expect(create).toBeVisible();
  expect(await reloadIsAllowed(page)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(create).not.toBeVisible();
  await expect(page.locator('.unsaved-changes-dialog')).not.toBeVisible();
  await expect(launcher).toBeFocused();

  await page
    .getByRole('row')
    .filter({ hasText: '300.000' })
    .getByRole('button', { name: 'Gửi đối chiếu', exact: true })
    .click();
  const report = page.getByRole('dialog', { name: 'Bổ sung thông tin đối chiếu', exact: true });
  await expect(report.getByRole('textbox', { name: 'Lời nhắn (tùy chọn)' })).not.toHaveValue('');
  expect(await reloadIsAllowed(page)).toBe(true);
  await report.getByRole('button', { name: 'Đóng biểu mẫu', exact: true }).click();
  await expect(report).not.toBeVisible();
  await expect(page.locator('.unsaved-changes-dialog')).not.toBeVisible();
});

test('edited pledge survives Escape, nested guard focus and Back until explicitly discarded', async ({
  page,
}) => {
  await signInAccount(page, 'member@example.test');
  await page.getByRole('link', { name: 'Đóng góp dòng họ', exact: true }).click();
  await page.getByRole('button', { name: 'Đăng ký đóng góp', exact: true }).click();
  const create = page.getByRole('dialog', { name: 'Gửi một lời chung tay', exact: true });
  await create.getByLabel('Số tiền minh họa (VNĐ)', { exact: true }).fill('875000');
  const note = create.getByRole('textbox', { name: 'Lời nhắn (tùy chọn)' });
  await note.fill('Bản nhập đóng góp cần được giữ lại.');
  expect(await reloadIsAllowed(page)).toBe(false);
  await page.keyboard.press('Escape');
  const localGuard = page.getByRole('dialog', { name: 'Bỏ thay đổi chưa lưu?', exact: true });
  await expect(localGuard).toBeVisible();
  await expect(
    localGuard.getByRole('button', { name: 'Tiếp tục chỉnh sửa', exact: true }),
  ).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(localGuard.getByRole('button', { name: 'Bỏ thay đổi', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(localGuard).not.toBeVisible();
  await expect(note).toBeFocused();
  await expect(note).toHaveValue('Bản nhập đóng góp cần được giữ lại.');
  await expect(create.getByLabel('Số tiền minh họa (VNĐ)', { exact: true })).toHaveValue('875000');

  await page.evaluate(() => window.history.back());
  const routeGuard = page.getByRole('dialog', { name: 'Rời trang khi chưa lưu?', exact: true });
  await expect(routeGuard).toBeVisible();
  await routeGuard.getByRole('button', { name: 'Tiếp tục chỉnh sửa', exact: true }).click();
  await expect(page).toHaveURL(/\/donations$/);
  await expect(note).toHaveValue('Bản nhập đóng góp cần được giữ lại.');
  await create.getByRole('button', { name: 'Để sau', exact: true }).click();
  await expect(localGuard).toBeVisible();
  await localGuard.getByRole('button', { name: 'Bỏ thay đổi', exact: true }).click();
  await expect(create).not.toBeVisible();
  expect(await reloadIsAllowed(page)).toBe(true);
  await page.getByRole('button', { name: 'Đăng ký đóng góp', exact: true }).click();
  await expect(create.getByLabel('Số tiền minh họa (VNĐ)', { exact: true })).toHaveValue('500000');
  await expect(create.getByRole('textbox', { name: 'Lời nhắn (tùy chọn)' })).toHaveValue('');
});

test('decision reason is guarded and successful review releases the blocker', async ({ page }) => {
  await signInAccount(page);
  await page.goto('/donations');
  const row = page.getByRole('row').filter({ hasText: '500.000' });
  await row.getByRole('button', { name: 'Yêu cầu bổ sung', exact: true }).click();
  const decision = page.getByRole('dialog', { name: 'Yêu cầu bổ sung thông tin', exact: true });
  const reason = decision.getByRole('textbox', { name: 'Ghi chú / lý do (bắt buộc)', exact: true });
  await reason.fill('Kiểm tra lại mã tham chiếu minh họa.');
  await decision.getByRole('button', { name: 'Quay lại', exact: true }).click();
  const guard = page.getByRole('dialog', { name: 'Bỏ thay đổi chưa lưu?', exact: true });
  await expect(guard).toBeVisible();
  await guard.getByRole('button', { name: 'Tiếp tục chỉnh sửa', exact: true }).click();
  await expect(reason).toHaveValue('Kiểm tra lại mã tham chiếu minh họa.');
  expect(await reloadIsAllowed(page)).toBe(false);
  await decision.getByRole('button', { name: 'Yêu cầu bổ sung thông tin', exact: true }).click();
  await expect(decision).not.toBeVisible();
  await expect(row).toContainText('Cần bổ sung');
  expect(await reloadIsAllowed(page)).toBe(true);
  await page.getByRole('link', { name: 'Bảng điều khiển', exact: true }).first().click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator('.unsaved-changes-dialog')).not.toBeVisible();
});

test('report consent and edits remain protected after failed storage, then save cleanly on retry', async ({
  page,
}) => {
  await signInAccount(page, 'contributor@example.test');
  await page.goto('/donations');
  const row = page.getByRole('row').filter({ hasText: '300.000' });
  await row.getByRole('button', { name: 'Gửi đối chiếu', exact: true }).click();
  const report = page.getByRole('dialog', { name: 'Bổ sung thông tin đối chiếu', exact: true });
  const reference = report.getByLabel('Mã tham chiếu minh họa', { exact: true });
  await reference.fill('MINHHOA-DRAFT-300');
  await report.getByRole('checkbox').check();
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Object.defineProperty(window, '__donationDraftRestoreStorage', {
      configurable: true,
      value: () => {
        Storage.prototype.setItem = original;
      },
    });
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key.startsWith('vietlineage.local.donations.v1.'))
        throw new DOMException('Test quota', 'QuotaExceededError');
      return original.call(this, key, value);
    };
  });
  await report.getByRole('button', { name: 'Gửi đối chiếu lại', exact: true }).click();
  await expect(report.getByRole('alert')).toContainText('Không thể lưu');
  await expect(reference).toHaveValue('MINHHOA-DRAFT-300');
  await expect(report.getByRole('checkbox')).toBeChecked();
  expect(await reloadIsAllowed(page)).toBe(false);
  await page.keyboard.press('Escape');
  const guard = page.getByRole('dialog', { name: 'Bỏ thay đổi chưa lưu?', exact: true });
  await guard.getByRole('button', { name: 'Tiếp tục chỉnh sửa', exact: true }).click();
  await page.evaluate(() => {
    const restore = (window as Window & { __donationDraftRestoreStorage?: () => void })
      .__donationDraftRestoreStorage;
    restore?.();
  });
  await report.getByRole('button', { name: 'Gửi đối chiếu lại', exact: true }).click();
  await expect(report).not.toBeVisible();
  await expect(row).toContainText('Chờ đối chiếu');
  expect(await reloadIsAllowed(page)).toBe(true);
  await page.reload();
  await expect(row).toContainText('MINHHOA-DRAFT-300');
});
