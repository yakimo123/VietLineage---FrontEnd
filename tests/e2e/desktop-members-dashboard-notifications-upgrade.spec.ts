import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test.use({ viewport: { width: 1440, height: 1000 }, timezoneId: 'Asia/Bangkok' });
test.skip(({ isMobile }) => isMobile, 'Desktop module polish; mobile redesign is deferred.');

test('dashboard follows the selected recorded side and opens the personal tree focus', async ({
  page,
}, testInfo) => {
  await signInAccount(page);
  const lineage = page.locator('.dashboard-lineage');
  await expect(lineage.locator('strong')).toHaveText([
    'Nguyễn Đình Minh',
    'Nguyễn Đình Hùng',
    'Nguyễn Đình An',
  ]);
  await page.getByRole('button', { name: 'Bên ngoại', exact: true }).click();
  await expect(lineage.locator('strong')).toHaveText(['Lê Thị Mai', 'Nguyễn Đình An']);
  await expect(page.getByRole('button', { name: 'Bên ngoại', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(
    page.getByRole('link', { name: 'Xem trên cây gia phả', exact: true }),
  ).toHaveAttribute('href', '/tree?focus=an');
  await page.locator('.dashboard-memory-preview').scrollIntoViewIfNeeded();
  await page.locator('.dashboard-memory-preview img').evaluateAll(async (images) => {
    await Promise.all(
      images.map((image) => (image instanceof HTMLImageElement ? image.decode() : undefined)),
    );
  });
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  for (const width of [1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({
      path: testInfo.outputPath(`dashboard-maternal-${width}.png`),
      fullPage: true,
      animations: 'disabled',
    });
  }
});

test('notification summary clears hidden restrictions and updates the remaining unread result', async ({
  page,
}, testInfo) => {
  await signInAccount(page);
  await page.goto('/notifications');
  await page
    .getByRole('combobox', { name: 'Dòng họ đang xem', exact: true })
    .selectOption('system');
  await page.getByRole('textbox', { name: 'Tìm thông báo', exact: true }).fill('không tồn tại');
  await expect(page.getByRole('heading', { name: 'Không có thông báo phù hợp' })).toBeVisible();
  const summary = page.locator('.notification-summary-row').filter({ hasText: 'Chưa đọc' });
  await summary.click();
  await expect(page.getByRole('textbox', { name: 'Tìm thông báo', exact: true })).toHaveValue('');
  await expect(page.getByRole('combobox', { name: 'Dòng họ đang xem', exact: true })).toHaveValue(
    'all',
  );
  await expect(page.locator('.notification-item')).toHaveCount(4);
  await expect(page.locator('.notification-read-state')).toHaveCount(4);
  await page.getByRole('button', { name: 'Đánh dấu đã đọc', exact: true }).first().click();
  await expect(page.locator('.notification-item')).toHaveCount(3);
  await expect(page.locator('.notification-results')).toHaveText(
    'Hiển thị 3 trong 3 thông báo phù hợp',
  );
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const transition = await page
    .locator('.notification-preference input')
    .first()
    .evaluate((element) => getComputedStyle(element, '::after').transitionDuration);
  expect(Number.parseFloat(transition)).toBeLessThanOrEqual(0.001);
  for (const width of [1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({
      path: testInfo.outputPath(`notifications-unread-${width}.png`),
      fullPage: true,
      animations: 'disabled',
    });
  }
});

test('personal profile focuses an invalid reason and clears stale success after a new edit', async ({
  page,
}, testInfo) => {
  await signInAccount(page, 'member@example.test');
  await page.goto('/members/hung');
  const form = page.locator('.member-personal-form');
  await form
    .getByRole('textbox', { name: 'Họ và tên *', exact: true })
    .fill('Nguyễn Đình Hùng Mới');
  await form.getByRole('button', { name: 'Gửi đề xuất cập nhật', exact: true }).click();
  const reason = form.getByRole('textbox', { name: 'Lý do cập nhật *', exact: true });
  await expect(reason).toBeFocused();
  await expect(reason).toHaveAttribute('aria-describedby', 'personal-reason-error');
  await reason.fill('Đối chiếu họ tên với bản ghi trong gia đình.');
  await expect(form.locator('#personal-reason-error')).toHaveCount(0);
  await form.getByRole('button', { name: 'Gửi đề xuất cập nhật', exact: true }).click();
  await expect(form.getByRole('status')).toContainText('Thông tin trên gia phả chưa thay đổi');
  await expect(page.locator('.member-profile-title h1')).toHaveText('Nguyễn Đình Hùng');
  await form.getByRole('textbox', { name: 'Giới thiệu ngắn', exact: true }).fill('Câu chuyện mới');
  await expect(form.getByRole('status')).toHaveCount(0);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.screenshot({
    path: testInfo.outputPath('personal-profile-review-1440.png'),
    fullPage: true,
    animations: 'disabled',
  });
});

test('member filters keep list and grid results consistent and recover from no matches', async ({
  page,
}, testInfo) => {
  await signInAccount(page);
  await page.goto('/members');
  await page.getByRole('combobox', { name: 'Lọc theo đời', exact: true }).selectOption('3');
  await expect(page.locator('.members-table tbody tr')).toHaveCount(3);
  await expect(page.locator('.members-filter-status')).toHaveText('1 điều kiện đang áp dụng');
  for (const width of [1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({
      path: testInfo.outputPath(`members-list-${width}.png`),
      fullPage: true,
      animations: 'disabled',
    });
  }
  await page.getByRole('button', { name: 'Hiển thị dạng lưới', exact: true }).click();
  await expect(page.locator('.member-card')).toHaveCount(3);
  await page.screenshot({
    path: testInfo.outputPath('members-grid-1920.png'),
    fullPage: true,
    animations: 'disabled',
  });
  await page.getByRole('textbox', { name: 'Tìm thành viên', exact: true }).fill('không có hồ sơ');
  await expect(
    page.getByRole('heading', { name: 'Chưa tìm thấy thành viên', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Xóa bộ lọc', exact: true }).click();
  await expect(page.locator('.member-card')).toHaveCount(9);
  await expect(page.getByRole('button', { name: 'Đặt lại bộ lọc', exact: true })).toBeDisabled();
});

test('QR confirmation keeps padding clicks inside the dialog and restores keyboard focus', async ({
  page,
}) => {
  await signInAccount(page);
  await page.goto('/members/an/qr');
  const opener = page.getByRole('button', { name: 'Vô hiệu hóa mã QR', exact: true });
  await opener.click();
  const dialog = page.getByRole('dialog', { name: 'Vô hiệu hóa mã QR?', exact: true });
  await expect(dialog).toBeVisible();
  await dialog.click({ position: { x: 8, y: 8 } });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(opener).toBeFocused();
});

test('personal profile locks a paused proposal and preserves submitted values on reconnect', async ({
  page,
  context,
}) => {
  await signInAccount(page, 'member@example.test');
  await page.goto('/members/hung');
  const form = page.locator('.member-personal-form');
  const name = form.getByRole('textbox', { name: 'Họ và tên *', exact: true });
  const reason = form.getByRole('textbox', { name: 'Lý do cập nhật *', exact: true });
  const submittedName = 'Nguyễn Đình Hùng Đối Chiếu';
  const submittedReason = 'Đối chiếu thông tin họ tên với bản ghi của gia đình.';
  await name.fill(submittedName);
  await reason.fill(submittedReason);
  try {
    // TanStack pauses online-mode mutations; this exercises a real pending state in production.
    await context.setOffline(true);
    await page.waitForFunction(() => !navigator.onLine);
    await form.getByRole('button', { name: 'Gửi đề xuất cập nhật', exact: true }).click();
    await expect(form).toHaveAttribute('aria-busy', 'true');
    await expect(name).toBeDisabled();
    await expect(reason).toBeDisabled();
    for (const field of await form.locator('input, select, textarea').all()) {
      await expect(field).toBeDisabled();
    }
    await expect(form.getByRole('button', { name: 'Đang gửi…', exact: true })).toBeDisabled();
    await expect(form.getByRole('button', { name: 'Hủy thay đổi', exact: true })).toBeDisabled();
  } finally {
    await context.setOffline(false);
  }
  await expect(form.getByRole('status')).toContainText('Thông tin trên gia phả chưa thay đổi');
  await expect(name).toBeEnabled();
  await expect(reason).toBeEnabled();
  await expect(name).toHaveValue(submittedName);
  await expect(reason).toHaveValue(submittedReason);
  await expect(page.locator('.member-profile-title h1')).toHaveText('Nguyễn Đình Hùng');
  await page.reload();
  await expect(page.locator('.member-profile-title h1')).toHaveText('Nguyễn Đình Hùng');
  await expect(
    page.locator('.member-personal-form').getByRole('textbox', {
      name: 'Họ và tên *',
      exact: true,
    }),
  ).toHaveValue('Nguyễn Đình Hùng');
});
