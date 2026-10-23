import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'Desktop events and heritage audit.');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signInAccount(page);
});

test('restoration validation and local settings feedback stay beside their actions', async ({
  page,
}) => {
  await page.goto('/heritage/restore');
  const rights = page.getByRole('region', { name: 'Quyền sử dụng và xử lý', exact: true });
  const privacy = page.getByRole('region', {
    name: 'Quyền riêng tư bản phục hồi',
    exact: true,
  });
  await rights.getByRole('button', { name: 'Bắt đầu phục hồi', exact: true }).click();
  await expect(rights.getByRole('alert')).toContainText('Chọn một ảnh');
  await expect(rights.getByRole('button')).toBeFocused();
  await privacy.getByRole('button', { name: 'Lưu tùy chọn', exact: true }).click();
  await expect(privacy.getByRole('status')).toContainText('Không lưu hoặc tải lên nội dung ảnh');
  await expect(page.getByRole('alert')).toHaveCount(0);

  await privacy
    .getByRole('combobox', { name: 'Ai được xem bản phục hồi?', exact: true })
    .selectOption('public');
  await privacy.getByRole('button', { name: 'Lưu tùy chọn', exact: true }).click();
  await expect(privacy.getByRole('alert')).toContainText(/đồng ý|chia sẻ/);
  await expect(privacy.getByRole('status')).toHaveCount(0);

  await page.getByRole('button', { name: 'Chọn từ thư viện', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Chọn ảnh từ thư viện', exact: true })
    .getByRole('button', { name: /Khoảnh khắc dâng lễ/ })
    .click();
  await privacy
    .getByRole('combobox', { name: 'Ai được xem bản phục hồi?', exact: true })
    .selectOption('private');
  await rights.getByRole('checkbox').nth(0).check();
  await rights.getByRole('checkbox').nth(1).check();
  await rights.getByRole('button', { name: 'Bắt đầu phục hồi', exact: true }).click();
  await expect(rights.getByRole('alert')).toContainText('Dịch vụ phục hồi AI chưa được kết nối');
  await expect(page.getByRole('button', { name: 'Lưu vào thư viện', exact: true })).toBeDisabled();
  await page.getByRole('checkbox', { name: 'Giảm nhiễu', exact: true }).uncheck();
  await expect(rights.getByRole('alert')).toHaveCount(0);
  await page.screenshot({
    path: test.info().outputPath('restoration-action-feedback-1440.png'),
    fullPage: true,
    animations: 'disabled',
  });
});

test('heritage uploads become visible when the previous type filter excludes the new file', async ({
  page,
}) => {
  await page.goto('/heritage');
  await expect(page.getByRole('button', { name: 'Tải tư liệu lên', exact: true })).toBeEnabled();
  await page.getByLabel('Lọc loại tư liệu', { exact: true }).selectOption('document');
  await expect(
    page.getByRole('heading', { name: 'Không tìm thấy tư liệu', exact: true }),
  ).toBeVisible();
  await page
    .getByLabel('Chọn ảnh hoặc tài liệu từ thiết bị', { exact: true })
    .setInputFiles('public/assets/stitch-logo.png');
  await expect(page.getByLabel('Lọc loại tư liệu', { exact: true })).toHaveValue('all');
  const uploaded = page.getByRole('article').filter({ hasText: 'stitch-logo' });
  await expect(uploaded).toBeVisible();
  await expect(uploaded).toContainText('Chỉ mình tôi');
});

test('heritage deletion failure keeps the confirmation and supports a successful retry', async ({
  page,
}) => {
  await page.goto('/heritage');
  await expect(page.getByRole('button', { name: 'Tải tư liệu lên', exact: true })).toBeEnabled();
  await page
    .getByLabel('Chọn ảnh hoặc tài liệu từ thiết bị', { exact: true })
    .setInputFiles('public/assets/stitch-logo.png');
  await page.getByRole('button', { name: 'Xóa tư liệu stitch-logo', exact: true }).click();
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.delete;
    IDBObjectStore.prototype.delete = function () {
      IDBObjectStore.prototype.delete = original;
      throw new DOMException('Chưa xóa được tệp trên thiết bị. Thử lại.', 'InvalidStateError');
    };
  });
  const confirmation = page.getByRole('dialog', { name: 'Xóa tư liệu cá nhân?', exact: true });
  await confirmation.getByRole('button', { name: 'Xóa khỏi thư viện', exact: true }).click();
  await expect(confirmation).toBeVisible();
  await expect(confirmation.getByRole('alert')).toContainText('Thử lại');
  await expect(page.getByRole('article').filter({ hasText: 'stitch-logo' })).toHaveCount(1);
  await confirmation.getByRole('button', { name: 'Xóa khỏi thư viện', exact: true }).click();
  await expect(confirmation).not.toBeVisible();
  await expect(page.getByRole('article').filter({ hasText: 'stitch-logo' })).toHaveCount(0);
});

test('participant empty states recover filters without dropping unsaved invitations', async ({
  page,
}) => {
  await page.goto('/events/gio-to-2026/participants');
  await page.getByRole('button', { name: 'Chọn thành viên để mời', exact: true }).click();
  await expect(page.getByLabel('Thành viên cần mời', { exact: true })).toBeFocused();
  await page.getByLabel('Thành viên cần mời', { exact: true }).selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Thêm người được mời', exact: true }).click();
  await page.getByLabel('Tìm người tham dự', { exact: true }).fill('Không có người này');
  await expect(page.getByRole('button', { name: 'Xuất CSV', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Xóa bộ lọc', exact: true }).click();
  await expect(page.getByRole('combobox', { name: /^Phản hồi của / })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Lưu danh sách', exact: true })).toBeEnabled();
  await expect(
    page.getByText('Hiển thị 1 / 1 người trong danh sách · Có thay đổi chưa lưu'),
  ).toBeVisible();
});

test('events and heritage desktop views preserve their layout at 1440 and 1920', async ({
  page,
}) => {
  for (const width of [1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const [name, path] of [
      ['events', '/events'],
      ['detail', '/events/gio-to-2026'],
      ['form', '/events/new'],
      ['participants', '/events/gio-to-2026/participants'],
      ['heritage', '/heritage'],
      ['restoration', '/heritage/restore'],
    ]) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(Array.from(document.images, (image) => image.decode().catch(() => {})));
      });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
      ).toBe(true);
      await page.screenshot({
        path: test.info().outputPath(`${name}-upgrade-${width}.png`),
        fullPage: true,
        animations: 'disabled',
      });
    }
  }
});

test('heritage viewer keeps inner clicks open and dialog motion preserves its position', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/heritage');
  await page.getByRole('button', { name: 'Xem ảnh Khoảnh khắc dâng lễ', exact: true }).click();
  const viewer = page.getByRole('dialog', { name: 'Xem ảnh Khoảnh khắc dâng lễ', exact: true });
  const motion = await viewer.evaluate((element) => {
    const style = getComputedStyle(element);
    return { transform: style.transform, duration: parseFloat(style.animationDuration) };
  });
  expect(motion.transform).toBe('none');
  expect(motion.duration).toBeLessThanOrEqual(0.2);
  const bounds = await viewer.boundingBox();
  expect(bounds).not.toBeNull();
  await page.mouse.click(bounds!.x + 0.5, bounds!.y + bounds!.height / 2);
  await expect(viewer).toBeVisible();
  await page.mouse.click(bounds!.x - 12, bounds!.y + bounds!.height / 2);
  await expect(viewer).not.toBeVisible();
  // The closing fade keeps running a moment after the viewer is gone; let it end before the
  // preference changes, so the check below only sees the reopening.
  await expect
    .poll(() =>
      page.locator('dialog.heritage-dialog').evaluate((dialog) => dialog.getAnimations().length),
    )
    .toBe(0);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: 'Xem ảnh Khoảnh khắc dâng lễ', exact: true }).click();
  expect(
    await viewer.evaluate((element) =>
      element
        .getAnimations()
        .every((animation) => Number(animation.effect?.getTiming().duration) <= 1),
    ),
  ).toBe(true);
});
