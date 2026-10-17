import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test('desktop participant form rejects a stale save and explicitly reloads newer responses', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signInAccount(page);
  await page.goto('/events/gio-to-2026/participants');
  await page.getByLabel('Thành viên cần mời', { exact: true }).selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Thêm người được mời', exact: true }).click();
  await page.getByRole('button', { name: 'Lưu danh sách', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Đã lưu danh sách tham dự.');

  const otherTab = await context.newPage();
  await signInAccount(otherTab);
  await otherTab.goto('/events/gio-to-2026/participants');
  await otherTab.getByLabel('Thành viên cần mời', { exact: true }).selectOption({ index: 1 });
  await otherTab.getByRole('button', { name: 'Thêm người được mời', exact: true }).click();
  await otherTab.getByRole('button', { name: 'Lưu danh sách', exact: true }).click();
  await expect(otherTab.getByRole('status')).toHaveText('Đã lưu danh sách tham dự.');

  await page
    .getByRole('combobox', { name: /^Phản hồi của / })
    .first()
    .selectOption('attending');
  await page.getByRole('button', { name: 'Lưu danh sách', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Chưa ghi đè dữ liệu');
  await expect(page.getByRole('combobox', { name: /^Phản hồi của / })).toHaveCount(1);
  // Rejecting the save keeps the user's local edit until they explicitly choose to discard it.
  await expect(page.getByRole('combobox', { name: /^Phản hồi của / }).first()).toHaveValue(
    'attending',
  );
  await page
    .getByRole('button', { name: 'Tải danh sách mới và bỏ thay đổi chưa lưu', exact: true })
    .click();
  const discard = page.getByRole('dialog', { name: 'Bỏ thay đổi chưa lưu?', exact: true });
  await expect(discard).toBeVisible();
  await discard.getByRole('button', { name: 'Tiếp tục chỉnh sửa', exact: true }).click();
  await expect(page.getByRole('combobox', { name: /^Phản hồi của / })).toHaveCount(1);
  await expect(page.getByRole('combobox', { name: /^Phản hồi của / }).first()).toHaveValue(
    'attending',
  );
  await page
    .getByRole('button', { name: 'Tải danh sách mới và bỏ thay đổi chưa lưu', exact: true })
    .click();
  await discard.getByRole('button', { name: 'Bỏ thay đổi', exact: true }).click();
  await expect(page.getByRole('combobox', { name: /^Phản hồi của / })).toHaveCount(2);
  await expect(page.getByRole('combobox', { name: /^Phản hồi của / }).first()).toHaveValue(
    'pending',
  );
  await expect(page.getByRole('button', { name: 'Lưu danh sách', exact: true })).toBeDisabled();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.screenshot({
    path: test.info().outputPath('participants-refreshed-1440.png'),
    fullPage: true,
  });
  await otherTab.close();
});

test('desktop event, heritage and restoration reject corrupt images without broken previews', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signInAccount(page);
  const brokenImage = {
    name: 'anh-hong.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from('This is not a JPEG image.'),
  };

  await page.goto('/events/new');
  await page
    .getByLabel('Chọn tư liệu sự kiện từ thiết bị', { exact: true })
    .setInputFiles(brokenImage);
  await expect(page.getByRole('alert')).toContainText(/không phải ảnh|bị hỏng/);
  await expect(page.locator('.event-upload-list li')).toHaveCount(0);

  await page.goto('/heritage');
  await expect(page.getByRole('status')).toHaveCount(0);
  await page
    .getByLabel('Chọn ảnh hoặc tài liệu từ thiết bị', { exact: true })
    .setInputFiles(brokenImage);
  await expect(page.getByRole('alert')).toContainText(/không phải ảnh|bị hỏng/);
  await expect(page.locator('.heritage-card')).toHaveCount(3);

  await page.goto('/heritage/restore');
  await page.getByLabel('Tải ảnh cần phục hồi', { exact: true }).setInputFiles(brokenImage);
  await expect(page.getByRole('alert')).toContainText(/không phải ảnh|bị hỏng/);
  await expect(page.locator('.restoration-selected')).toHaveCount(0);
  await expect(page.locator('.restoration-original')).toContainText('Chưa chọn ảnh');
  await page.screenshot({
    path: test.info().outputPath('restoration-invalid-image-1440.png'),
    fullPage: true,
  });
});

test('desktop pending material upload does not restore a file removed during decoding', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signInAccount(page);
  await page.goto('/events/new');
  const picker = page.getByLabel('Chọn tư liệu sự kiện từ thiết bị', { exact: true });
  await picker.setInputFiles('public/assets/stitch-logo.png');
  await expect(
    page.getByRole('button', { name: 'Bỏ tệp stitch-logo.png', exact: true }),
  ).toBeVisible();
  await page.evaluate(() => {
    const original = FileReader.prototype.readAsDataURL;
    FileReader.prototype.readAsDataURL = function (blob) {
      window.setTimeout(() => original.call(this, blob), 800);
    };
  });
  await picker.setInputFiles('public/assets/ceremony-01.jpg');
  await expect(picker).toBeDisabled();
  await page.getByRole('button', { name: 'Bỏ tệp stitch-logo.png', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Bỏ tệp ceremony-01.jpg', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Bỏ tệp stitch-logo.png', exact: true }),
  ).toHaveCount(0);
  await expect(page.locator('.event-upload-list li')).toHaveCount(1);
});

test('desktop unreadable stored materials finish loading and show a recoverable error', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signInAccount(page);
  await page.goto('/events/new');
  await page
    .getByLabel('Tên sự kiện *', { exact: true })
    .fill('Buổi gặp có tài liệu trên thiết bị');
  await page.getByLabel('Tên địa điểm *', { exact: true }).fill('Nhà sinh hoạt gia đình');
  await page
    .getByLabel('Chọn tư liệu sự kiện từ thiết bị', { exact: true })
    .setInputFiles('public/assets/stitch-logo.png');
  await expect(
    page.getByRole('button', { name: 'Bỏ tệp stitch-logo.png', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Tạo sự kiện', exact: true }).click();
  await expect(page).toHaveURL(/\/events\/event-[^/]+$/);
  await page.addInitScript(() => {
    indexedDB.open = () => {
      throw new DOMException('Thiết bị đang chặn đọc tư liệu.', 'SecurityError');
    };
  });
  await page.reload();
  const materials = page.locator('.event-materials-section');
  await expect(materials.getByRole('alert')).toContainText('Thiết bị đang chặn đọc tư liệu.');
  await expect(materials).toContainText('Không đọc được tệp; thử tải lại trang');
  await expect(materials).not.toContainText('Đang đọc tệp…');
  await expect(materials.getByRole('link', { name: 'Tải xuống', exact: true })).toHaveCount(0);
  await page.screenshot({
    path: test.info().outputPath('event-material-read-failure-1440.png'),
    fullPage: true,
  });
});
